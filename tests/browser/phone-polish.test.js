import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const sdk=`window.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'phone@test.com',email:'phone@test.com'},access_token:'phone@test.com'}}}},async signOut(){return {error:null}}}})};`;
const monday=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+(x.getDay()===0?-6:1-x.getDay()));return x};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

async function fixture({current=true}={}){
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  const errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
  const thisWeek=iso(monday(new Date())),lastMonday=monday(new Date());lastMonday.setDate(lastMonday.getDate()-7);const lastWeek=iso(lastMonday);
  const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
  const weekData=(start,planId,title,items)=>({planId,revision:3,plan:{id:planId,week_start:start,cooking_days:['Monday'],revision:3},
    meals:[{id:`${planId}-m`,day:'Monday',title,description:'Dinner.',servings:4,total_minutes:20,tags:[],ingredients:[{name:'limes',quantity:2,unit:null,category:'Produce'}],steps:['Cook.']}],
    groceryItems:items.map((name,i)=>({id:uuid(planId==='p-this'?i+1:i+50),weekly_plan_id:planId,name,quantity:1,unit:'bag',category:'Produce',checked:false,needed_this_week:false,source:'generated',source_key:name,user_modified:false,deleted:false}))});
  const weeks={[thisWeek]:weekData(thisWeek,'p-this','Taco night',['spinach','limes','cilantro']),[lastWeek]:weekData(lastWeek,'p-last','Soup night',['carrots'])};
  const summary=start=>({weekStart:start,mealCount:1,meals:weeks[start].meals});
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname.startsWith('fonts.'))return route.fulfill({status:204,body:''});
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://auth.test',publishableKey:'public'}});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home'},role:'owner'}});
      if(url.pathname==='/api/profile')return route.fulfill({json:{profile:{adults:2,children:1,dietTags:[],equipment:[]}}});
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:current?summary(thisWeek):null,next:null,past:[summary(lastWeek)]}});
      if(url.pathname==='/api/plan'){
        requests.push({method:request.method(),body:request.method()==='GET'?null:request.postDataJSON()});
        if(request.method()==='GET'){const start=url.searchParams.get('week_start');return route.fulfill({json:start?weeks[start]||{plan:null,meals:[],groceryItems:[]}:{plan:null,meals:[],groceryItems:[]}})}
        if(request.method()==='PATCH'){const body=request.postDataJSON();const week=Object.values(weeks).find(w=>w.planId===body.planId);const item=week.groceryItems.find(x=>x.id===body.itemId);Object.assign(item,{checked:body.checked});return route.fulfill({json:{item,revision:4}})}
        if(request.method()==='DELETE'){const body=request.postDataJSON();const week=Object.values(weeks).find(w=>w.planId===body.planId);week.groceryItems=week.groceryItems.filter(x=>x.id!==body.itemId);return route.fulfill({json:{ok:true,revision:5}})}
      }
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  await page.goto('https://mealz.test');
  await page.locator('[data-week-action="edit-profile"]').waitFor();
  return {page,errors,requests,thisWeek,lastWeek,close:async()=>{await context.close();await browser.close()}};
}

test('phone Back moves between Mealz screens and never leaves the app',async()=>{
  const f=await fixture(),p=f.page;
  try{
    await p.locator('[data-week-action="view-meals"]').first().click();await p.getByText('Taco night').waitFor();
    await p.locator('.view-recipe').first().click();await p.locator('h1',{hasText:'Taco night'}).waitFor();
    await p.goBack();await p.locator('.meal-card').first().waitFor();
    assert.equal(await p.locator('.breadcrumb-current').textContent(),'meals');
    await p.locator('.week-view-switch').click();await p.locator('.grocery-row').first().waitFor();
    await p.goBack();await p.locator('.meal-card').first().waitFor();
    await p.goBack();await p.locator('[data-week-action="edit-profile"]').waitFor();
    assert.equal(new URL(p.url()).hostname,'mealz.test','still inside Mealz');
    await p.goForward();await p.locator('.meal-card').first().waitFor();
    // Back into a past week loads that week, not whichever week was last on screen.
    await p.goBack();await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.locator('.week-card',{hasText:'Soup night'}).locator('[data-week-action="view-groceries"]').click();await p.getByText('1 bag carrots').waitFor();
    await p.locator('.breadcrumb-link',{hasText:'weeks'}).click();await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.locator('[data-week-action="view-meals"]').first().click();await p.getByText('Taco night').waitFor();
    await p.goBack();await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.goBack();await p.getByText('1 bag carrots').waitFor();
    assert.equal(await p.evaluate(()=>selectedWeekStart),f.lastWeek);
    await p.goForward();await p.goForward();await p.getByText('Taco night').waitFor();
    assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});

test('the grocery header stays the same after a tap and text fields are 16px',async()=>{
  const f=await fixture(),p=f.page;
  try{
    await p.locator('[data-week-action="view-groceries"]').first().click();await p.locator('.grocery-row').first().waitFor();
    assert.equal(await p.locator('.breadcrumb-shell').count(),1);
    await p.locator('.grocery-row',{hasText:'spinach'}).click();
    await p.locator('.grocery-row.checked',{hasText:'spinach'}).waitFor();
    assert.equal(await p.locator('.breadcrumb-shell').count(),1,'breadcrumbs survive the re-render');
    assert.equal(await p.locator('.week-context').count(),0,'no older boxed header');
    await p.locator('[data-grocery-action="show-add"]').click();
    const sizes=await p.locator('.grocery-form input, .grocery-form select').evaluateAll(els=>els.map(e=>getComputedStyle(e).fontSize));
    assert.ok(sizes.length&&sizes.every(x=>parseFloat(x)>=16),`inputs are ${sizes}`);
  }finally{await f.close()}
});

test('a delete waiting behind Undo is still sent after moving to another week, and does not come back',async()=>{
  const f=await fixture(),p=f.page;
  try{
    await p.locator('[data-week-action="view-groceries"]').first().click();await p.locator('.grocery-row').first().waitFor();
    await p.locator('[data-grocery-action="edit-mode"]').click();
    await p.locator('.grocery-row',{hasText:'cilantro'}).click();
    await p.locator('[data-grocery-action="delete"]').click();await p.locator('.grocery-toast').waitFor();
    await p.locator('.breadcrumb-link',{hasText:'weeks'}).click();await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.locator('.week-card',{hasText:'Soup night'}).locator('[data-week-action="view-groceries"]').click();await p.getByText('1 bag carrots').waitFor();
    await p.waitForTimeout(300);
    const deletes=f.requests.filter(r=>r.method==='DELETE');
    assert.equal(deletes.length,1);assert.equal(deletes[0].body.planId,'p-this');
    await p.goBack();await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.goBack();await p.locator('.grocery-row').first().waitFor();
    assert.equal(await p.locator('.grocery-row',{hasText:'cilantro'}).count(),0);
    assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});

test('an unplanned current week can be planned from the dashboard',async()=>{
  const f=await fixture({current:false}),p=f.page;
  try{
    await p.locator('[data-week-action="plan-current"]').click();
    await p.locator('h1',{hasText:'plan this week'}).waitFor();
    assert.equal(await p.locator('.breadcrumb-context').first().textContent(),'this week');
    assert.equal(await p.evaluate(()=>planningWeekStart()),f.thisWeek);
    await p.goBack();await p.locator('[data-week-action="plan-current"]').waitFor();
  }finally{await f.close()}
});
