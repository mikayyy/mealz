import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// v0.23.4 layout: slim top bar with an account menu, a week bar with a
// meals | groceries switch, a pinned grocery count bar, and a dashboard that
// puts the week that matters today first.
const sdk=`window.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'layout@test.com',email:'layout@test.com'},access_token:'layout@test.com'}}}},async signOut(){return {error:null}}}})};`;
const monday=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+(x.getDay()===0?-6:1-x.getDay()));return x};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

async function fixture(now){
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(now);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const thisMonday=monday(now),nextMonday=new Date(thisMonday);nextMonday.setDate(nextMonday.getDate()+7);
  const thisWeek=iso(thisMonday),nextWeek=iso(nextMonday);
  const names=['lemon','avocado','red onion','cilantro','ginger','spinach','black beans','chickpeas','coconut milk','marinara','corn tortillas','feta','greek yogurt','chicken thighs','ground turkey','sub rolls'];
  const groceryItems=names.map((name,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,weekly_plan_id:'p-this',name,quantity:i===0?3:i===1?2:1,unit:i<2?null:'bag',category:i<6?'Produce':i<10?'Pantry':'Other',checked:false,needed_this_week:false,source:'generated',source_key:name,user_modified:false,deleted:false}));
  const meal=(day,title)=>({id:`m-${day}`,day,title,description:'Dinner.',servings:4,total_minutes:20,tags:[],ingredients:[],steps:['Cook.']});
  const thisData={plan:{id:'p-this',week_start:thisWeek,cooking_days:['Monday','Tuesday'],revision:3},meals:[meal('Monday','Taco night'),meal('Tuesday','Curry night')],groceryItems};
  const nextData={plan:{id:'p-next',week_start:nextWeek,cooking_days:['Monday'],revision:1},meals:[meal('Monday','Soup night')],groceryItems:[]};
  const summary=(start,d)=>({weekStart:start,mealCount:d.meals.length,meals:d.meals});
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname.startsWith('fonts.'))return route.fulfill({status:204,body:''});
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://auth.test',publishableKey:'public'}});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home'},role:'owner'}});
      if(url.pathname==='/api/profile')return route.fulfill({json:{profile:{adults:2,children:1,dietTags:[],equipment:[]}}});
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:summary(thisWeek,thisData),next:summary(nextWeek,nextData),past:[]}});
      if(url.pathname==='/api/plan'){
        const start=url.searchParams.get('week_start');
        if(request.method()==='GET')return route.fulfill({json:start===thisWeek?thisData:start===nextWeek?nextData:{plan:null,meals:[],groceryItems:[]}});
        if(request.method()==='PATCH'){const body=request.postDataJSON();const item=groceryItems.find(x=>x.id===body.itemId);Object.assign(item,{checked:body.checked});return route.fulfill({json:{item,revision:4}})}
      }
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  await page.goto('https://mealz.test');
  await page.locator('[data-week-action="edit-profile"]').waitFor();
  return {page,errors,close:async()=>{await context.close();await browser.close()}};
}

test('the grocery list starts near the top of an iPhone screen and its count bar stays pinned',async()=>{
  const f=await fixture(new Date(2026,11,8,12)),p=f.page;
  try{
    assert.equal(await p.locator('.week-card h2').first().textContent(),'this week · Dec 7–13','Tuesday: this week comes first');
    assert.equal(await p.locator('.week-card').first().locator('[data-week-action]').first().textContent(),'groceries','groceries is the main button');
    await p.locator('.week-card').first().locator('[data-week-action="view-groceries"]').click();await p.locator('.grocery-row').first().waitFor();
    const top=await p.locator('.grocery-row').first().evaluate(el=>el.getBoundingClientRect().top);
    assert.ok(top<250,`first item is ${top}px down`);
    assert.equal(await p.locator('.week-bar-label').textContent(),'Dec 7–13');
    assert.equal(await p.locator('.week-switch [aria-pressed="true"]').textContent(),'groceries');
    assert.match(await p.locator('.grocery-count').textContent(),/16 to buy · 0 in cart/);
    assert.equal(await p.getByText('saved.',{exact:true}).count(),0,'no saved bar while everything is fine');
    assert.equal(await p.locator('.grocery-row',{hasText:'3 lemons'}).count(),1);
    assert.equal(await p.locator('.grocery-row',{hasText:'2 avocados'}).count(),1);
    await p.evaluate(()=>window.scrollTo(0,600));
    const pinned=await p.locator('.grocery-toolbar').evaluate(el=>el.getBoundingClientRect().top);
    assert.ok(Math.abs(pinned)<1,`count bar is ${pinned}px from the top after scrolling`);
    await p.locator('.grocery-row',{hasText:'feta'}).click();await p.locator('.grocery-row.checked',{hasText:'feta'}).waitFor();
    assert.match(await p.locator('.grocery-count').textContent(),/15 to buy · 1 in cart/);
    assert.equal(await p.locator('.week-bar').count(),1);
    await p.locator('.week-switch [data-week-view="meals"]').click();await p.getByText('Taco night').waitFor();
    assert.equal(await p.locator('.week-switch [aria-pressed="true"]').textContent(),'meals');
    assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});

test('account and sign out live in one menu, and sign out asks first',async()=>{
  const f=await fixture(new Date(2026,11,8,12)),p=f.page;
  try{
    assert.equal(await p.locator('#accountMenu').isVisible(),false);
    await p.locator('#accountMenuButton').click();
    assert.equal(await p.locator('#accountMenuButton').getAttribute('aria-expanded'),'true');
    assert.match(await p.locator('#accountMenuWho').textContent(),/layout@test\.com · Test home/);
    p.once('dialog',dialog=>dialog.dismiss());
    await p.locator('#signOut').click();
    await p.waitForTimeout(100);
    assert.equal(await p.locator('[data-week-action="edit-profile"]').count(),1,'still signed in after cancelling');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#accountMenu').isVisible(),false);
    await p.locator('#accountMenuButton').click();await p.mouse.click(30,700);
    assert.equal(await p.locator('#accountMenu').isVisible(),false,'a tap outside closes the menu');
    assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});

test('Friday to Sunday the dashboard puts next week first',async()=>{
  const f=await fixture(new Date(2026,11,11,12)),p=f.page;
  try{
    assert.equal(await p.locator('.week-card h2').first().textContent(),'next week · Dec 14–20');
    assert.equal(await p.locator('.week-card h2').nth(1).textContent(),'this week · Dec 7–13');
    assert.match(await p.locator('.week-card .week-meals li').first().textContent(),/Soup night/);
    assert.equal(await p.locator('.week-eyebrow').count(),0,'no repeated eyebrow label');
    assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});
