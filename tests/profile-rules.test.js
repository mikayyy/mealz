import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {MIGRATIONS} from '../migrations/manifest.js';
import {adaptForPGlite,makeDb} from '../migrations/pglite-fixture.js';
import {foodRulesInstruction,ruleList,DEFAULT_NEVER_USE,DEFAULT_AVOID,DEFAULT_STORES} from '../api/_lib/profile.ts';
import {readProfile,writeProfile} from '../api/_lib/profile-store.ts';
import {generationInput} from '../api/_lib/generation-validation.ts';
import {profilePrompt} from '../api/_lib/generation-routes.ts';

const require=createRequire(import.meta.url);
const logic=require('../shared-logic.js');
const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const OLD_RULES="Primary store is Trader Joe's; Wegmans is backup. Never use beef or pork. Avoid mushrooms when practical.";

test('default food rules reproduce the old hardcoded prompt text exactly',()=>{
  assert.equal(foodRulesInstruction({}),OLD_RULES);
  assert.equal(foodRulesInstruction({neverUse:DEFAULT_NEVER_USE,avoid:DEFAULT_AVOID,stores:DEFAULT_STORES}),OLD_RULES);
});

test('food rules follow the profile, and an empty list means none',()=>{
  assert.equal(foodRulesInstruction({neverUse:[],avoid:[],stores:[]}),'');
  assert.equal(foodRulesInstruction({neverUse:['shellfish'],avoid:['olives','capers','anchovies'],stores:['Wegmans']}),
    'The household shops at Wegmans. Never use shellfish. Avoid olives, capers or anchovies when practical.');
  assert.match(foodRulesInstruction({stores:['Aldi','Wegmans','Costco']}),/Primary store is Aldi; Wegmans, Costco are backup\./);
});

test('rule lists are trimmed, de-duplicated and capped',()=>{
  assert.deepEqual(ruleList(['  beef ','Beef','pork',7,''],[]),['beef','pork']);
  assert.deepEqual(ruleList(undefined,['x']),['x']);
  assert.equal(ruleList(Array.from({length:40},(_,i)=>`item ${i}`),[]).length,20);
  assert.equal(ruleList(['x'.repeat(200)],[])[0].length,60);
});

test('no prompt hardcodes the household food rules any more',()=>{
  for(const file of ['api/_lib/generation-routes.ts','api/prep-next-week.ts']){
    const source=read(file);
    assert.doesNotMatch(source,/Never use beef or pork/,file);
    assert.doesNotMatch(source,/Primary store is Trader Joe/,file);
    assert.match(source,/foodRulesInstruction\(/,file);
  }
  assert.match(read('api/prep-next-week.ts'),/never_use,avoid,stores/);
});

test('generation input keeps "not sent" apart from "cleared"',()=>{
  const old=generationInput({householdSize:4});
  assert.equal(old.neverUse,undefined);
  assert.match(profilePrompt(old),/Never use beef or pork\./);
  const cleared=generationInput({householdSize:4,neverUse:[],avoid:[],stores:['Wegmans']});
  const prompt=profilePrompt(cleared);
  assert.doesNotMatch(prompt,/Never use/);
  assert.doesNotMatch(prompt,/Avoid .* when practical/);
  assert.match(prompt,/The household shops at Wegmans\./);
  assert.throws(()=>generationInput({neverUse:'beef'}),/Never use is invalid/);
});

function fakeDb(stored){
  const calls=[];
  const db=async(path,options={})=>{
    calls.push({path,options});
    if(options.method==='POST'){const [row]=JSON.parse(options.body);Object.assign(stored,row);return [{id:'p1',...stored}]}
    return [{id:'p1',...stored}];
  };
  return {db,calls};
}

test('profile store reads and writes the food rules',async()=>{
  const stored={adults:2,children:1,diet_tags:[],equipment:[],never_use:['beef','pork'],avoid:['mushrooms'],stores:["Trader Joe's",'Wegmans']};
  const {db,calls}=fakeDb(stored);
  const context={db,householdId:'h1',userId:'u1'};
  const before=await readProfile(context);
  assert.deepEqual(before.profile.neverUse,['beef','pork']);
  assert.deepEqual(before.profile.avoid,['mushrooms']);
  const saved=await writeProfile({adults:2,children:1,neverUse:['beef','pork','lamb'],avoid:[],stores:['Wegmans']},context);
  const body=JSON.parse(calls.at(-1).options.body)[0];
  assert.deepEqual(body.never_use,['beef','pork','lamb']);
  assert.deepEqual(body.avoid,[]);
  assert.deepEqual(body.stores,['Wegmans']);
  assert.deepEqual(saved.profile.avoid,[]);
});

test('an older client that sends no food rules leaves the stored rules alone',async()=>{
  const stored={adults:2,children:0,diet_tags:[],equipment:[],never_use:['shellfish'],avoid:[],stores:['Aldi']};
  const {db,calls}=fakeDb(stored);
  const result=await writeProfile({adults:3,children:0,dietTags:[],equipment:[]},{db,householdId:'h1'});
  const body=JSON.parse(calls.at(-1).options.body)[0];
  assert.equal('never_use' in body,false);
  assert.equal('avoid' in body,false);
  assert.equal('stores' in body,false);
  assert.deepEqual(result.profile.neverUse,['shellfish']);
  assert.deepEqual(result.profile.stores,['Aldi']);
});

test('the use-up warning also checks never-use and avoid lists',()=>{
  const conflicts=logic.householdUseUpConflicts('ground beef, spinach, mushrooms',[],{neverUse:['beef','pork'],avoid:['mushrooms']});
  assert.deepEqual(conflicts.map(c=>[c.preference,c.matches]),[['your never-use list',['beef']],['your avoid list',['mushrooms']]]);
  assert.deepEqual(logic.householdUseUpConflicts('beefsteak tomatoes',[],{neverUse:['beef']}),[]);
  assert.deepEqual(logic.householdUseUpConflicts('chicken',[]),[]);
});

test('profile screen has the food rules card and escapes what it shows',()=>{
  const app=read('app.js');
  assert.match(app,/id=neverUse/);
  assert.match(app,/id=avoidFoods/);
  assert.match(app,/id=storeList/);
  assert.match(app,/value="\$\{esc\(ruleText\(s\.neverUse\)\)\}"/);
  // Review finding 17: profile tags were injected unescaped in plan().
  assert.match(app,/esc\(s\.dietTags\.join\(' · '\)\)/);
  assert.doesNotMatch(app,/\?s\.dietTags\.join\(' · '\):/);
});

test('migration backfills the old rules once and never overwrites later edits',async()=>{
  const db=await makeDb();
  const migration=name=>adaptForPGlite(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'));
  try{
    const last=MIGRATIONS.indexOf('20261208190000_profile_food_rules.sql');
    assert.ok(last>0);
    for(const name of MIGRATIONS.slice(0,last))await db.exec(migration(name));
    await db.exec(`insert into auth.users(id) values('00000000-0000-4000-8000-000000000001');
      insert into public.households(id,name,created_by,join_code_hash) values('00000000-0000-4000-8000-0000000000aa','home','00000000-0000-4000-8000-000000000001','${'a'.repeat(64)}');
      insert into public.profiles(household_id,profile_key,adults,children,household_size) values('00000000-0000-4000-8000-0000000000aa','default',2,1,3)`);
    await db.exec(migration('20261208190000_profile_food_rules.sql'));
    let {rows}=await db.query('select never_use,avoid,stores from public.profiles');
    assert.deepEqual(rows[0],{never_use:['beef','pork'],avoid:['mushrooms'],stores:["Trader Joe's",'Wegmans']});
    await db.exec(`update public.profiles set never_use='{}',avoid=array['olives']`);
    await db.exec(migration('20261208190000_profile_food_rules.sql'));
    ({rows}=await db.query('select never_use,avoid from public.profiles'));
    assert.deepEqual(rows[0],{never_use:[],avoid:['olives']});
    await db.exec(`insert into public.profiles(household_id,profile_key,adults,children,household_size) values('00000000-0000-4000-8000-0000000000aa','other',1,0,1)`);
    ({rows}=await db.query(`select never_use,avoid from public.profiles where profile_key='other'`));
    assert.deepEqual(rows[0],{never_use:[],avoid:[]});
  }finally{await db.close()}
});
