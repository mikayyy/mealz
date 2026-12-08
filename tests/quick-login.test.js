import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const api=readFileSync(new URL('../api/quick-login.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../auth-client.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../migrations/2026-09-21_trusted_device_login.sql',import.meta.url),'utf8');

test('quick login requires a remembered device token plus a four digit PIN',()=>{
  assert.match(api,/TOKEN_BYTES=32/);
  assert.match(api,/device_token_hash/);
  assert.match(api,/PIN_RE=\/\^\\d\{4\}\$\//);
  assert.match(api,/scryptSync/);
  assert.match(api,/timingSafeEqual/);
});

test('quick login attempts are server-side rate limited',()=>{
  assert.match(api,/enforceRateLimit/);
  assert.match(api,/quick-login:/);
  assert.match(api,/,5,60\)/);
});

test('trusted device records are service-only and never browser-readable',()=>{
  assert.match(migration,/enable row level security/);
  assert.match(migration,/revoke all on public\.mealz_trusted_devices from public, anon, authenticated/);
  assert.doesNotMatch(migration,/grant select.*mealz_trusted_devices.*authenticated/i);
});

test('unlock issues a fresh Supabase session token rather than storing browser sessions',()=>{
  assert.match(api,/\/auth\/v1\/admin\/generate_link/);
  assert.match(api,/hashed_token/);
  assert.match(client,/auth\.verifyOtp\(\{token_hash:data\.tokenHash,type:'email'\}\)/);
  assert.doesNotMatch(client,/refresh_token.*localStorage/);
});

test('remembered account picker is local-only and has no global user enumeration call',()=>{
  assert.match(client,/localStorage\.getItem\(QUICK_KEY\)/);
  assert.match(client,/remembered-list/);
  assert.doesNotMatch(client,/admin\/users|listUsers|\/api\/users/);
});

test('quick-login setup and revocation require a verified signed-in user',()=>{
  assert.match(api,/\['setup','unlock','revoke'\]\.includes\(action\)/);
  assert.match(api,/const auth=await requireUser\(req\)/);
  assert.match(api,/action==='revoke'/);
  assert.ok(api.indexOf('const auth=await requireUser(req)')<api.indexOf("const pin=String(req.body?.pin||'')"));
});

// v0.23.5: review finding 18. Ten wrong codes in a row revoke the device.
test('wrong codes are counted and revoke the device at the limit',()=>{
  assert.match(api,/MAX_PIN_FAILURES=10/);
  assert.match(api,/rpc\/mealz_record_pin_failure/);
  assert.match(api,/failed_pin_attempts:0/);
  assert.match(api,/status\(423\)/);
  assert.match(api,/forget:true/);
  assert.match(client,/if\(error\?\.forget\)\{forgetRemembered\(userId\);return renderGate\('signin',error\.message\)\}/);
});

test('PIN failure counter locks after ten misses and a success resets it',async()=>{
  const {MIGRATIONS}=await import('../migrations/manifest.js');
  const {adaptForPGlite,makeDb}=await import('../migrations/pglite-fixture.js');
  const db=await makeDb();
  try{
    for(const name of MIGRATIONS)await db.exec(adaptForPGlite(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8')));
    const user='00000000-0000-4000-8000-000000000001';
    await db.exec(`insert into auth.users(id) values('${user}');
      insert into public.mealz_trusted_devices(id,user_id,email,label,device_token_hash,pin_salt,pin_hash)
      values('00000000-0000-4000-8000-0000000000d1','${user}','a@example.test','phone','${'d'.repeat(64)}','s','h')`);
    const fail=async()=>(await db.query(`select public.mealz_record_pin_failure('00000000-0000-4000-8000-0000000000d1',10) as r`)).rows[0].r;
    for(let i=1;i<=8;i++)assert.deepEqual(await fail(),{attempts:i,remaining:10-i,locked:false});
    // A correct code resets the run of misses.
    await db.exec(`update public.mealz_trusted_devices set failed_pin_attempts=0`);
    for(let i=1;i<=9;i++)assert.equal((await fail()).locked,false);
    assert.deepEqual(await fail(),{attempts:10,remaining:0,locked:true});
    const {rows}=await db.query('select revoked_at is not null as revoked from public.mealz_trusted_devices');
    assert.equal(rows[0].revoked,true);
    assert.equal((await fail()).locked,true);
    const grants=await db.query(`select has_function_privilege('authenticated','public.mealz_record_pin_failure(uuid,integer)','execute') as auth,has_function_privilege('anon','public.mealz_record_pin_failure(uuid,integer)','execute') as anon`);
    assert.deepEqual(grants.rows[0],{auth:false,anon:false});
  }finally{await db.close()}
});
