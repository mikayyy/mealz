import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const sdk=`window.supabase={createClient:()=>{return {auth:{
  onAuthStateChange(){},
  async getSession(){return {data:{session:{user:{id:'shopper@test.com',email:'shopper@test.com'},access_token:'shopper@test.com'}}}},
  async signOut(){return {error:null}}
}};}};`;

test('saved grocery list supports tap-to-check, edit mode with undo, and staples without changing recipes',async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const weekStart='2026-09-21';let plan={id:'plan-1',week_start:weekStart,cooking_days:['Monday'],use_up:null,notes:null};
  const meals=[{id:'meal-1',day:'Monday',title:'Tomato pasta',description:'A fast pasta.',servings:4,total_minutes:20,difficulty:'Easy',tags:[],kid_note:null,ingredients:[{name:'Diced tomatoes',quantity:2,unit:'cans',category:'Pantry',optional:false},{name:'Long-grain white rice',quantity:1,unit:'cup',category:'Pantry',optional:false},{name:'Kosher salt',quantity:1,unit:'tsp',category:'Pantry',optional:false},{name:'Extra-virgin olive oil',quantity:2,unit:'tbsp',category:'Pantry',optional:false},{name:'Water',quantity:4,unit:'cups',category:'Other',optional:false}],steps:['Cook the pasta.']}];
  let groceries=[
    {id:'g-1',weekly_plan_id:plan.id,name:'tomato',quantity:2,unit:'cans',category:'Pantry',checked:false,needed_this_week:false,source:'generated',source_key:'tomato::cans',user_modified:false,deleted:false},
    {id:'g-rice',weekly_plan_id:plan.id,name:'long-grain white rice',quantity:1,unit:'cup',category:'Pantry',checked:false,needed_this_week:false,source:'generated',source_key:'long-grain white rice::volume',user_modified:false,deleted:false},
    {id:'g-salt',weekly_plan_id:plan.id,name:'kosher salt',quantity:1,unit:'tsp',category:'Pantry',checked:false,needed_this_week:false,source:'generated',source_key:'kosher salt::volume',user_modified:false,deleted:false},
    {id:'g-oil',weekly_plan_id:plan.id,name:'extra-virgin olive oil',quantity:2,unit:'tbsp',category:'Pantry',checked:false,needed_this_week:false,source:'generated',source_key:'extra-virgin olive oil::volume',user_modified:false,deleted:false},
    {id:'g-water',weekly_plan_id:plan.id,name:'water',quantity:1,unit:'quart',category:'Other',checked:false,needed_this_week:false,source:'generated',source_key:'water::quart',user_modified:false,deleted:false}
  ];
  let failNeeded=false;
  const requests=[];
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
    if(url.hostname==='fonts.gstatic.com')return route.fulfill({status:204,body:''});
    assert.equal(url.hostname,'mealz.test');
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://auth.test',publishableKey:'public'}});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home',role:'owner'},role:'owner'}});
      if(url.pathname==='/api/profile')return route.fulfill({json:{profile:{adults:2,children:2,dietTags:[],equipment:[]}}});
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:{weekStart,mealCount:1,meals},next:null,past:[]}});
      if(url.pathname==='/api/plan'){
        requests.push({method:request.method(),body:request.postDataJSON?.()});
        if(request.method()==='GET')return route.fulfill({json:{plan,meals,groceryItems:groceries.filter(item=>!item.deleted)}});
        if(request.method()==='POST'){
          assert.equal(request.postDataJSON().weekStart,weekStart);
          assert.equal(request.postDataJSON().meals[0].ingredients[1].name,'Long-grain white rice');
          plan={...plan,id:'plan-rebuilt'};
          groceries=groceries.filter(item=>!item.deleted).map((item,index)=>({...item,id:`rebuilt-${index}`,weekly_plan_id:plan.id}));
          return route.fulfill({json:{planId:plan.id,groceryItems:groceries}});
        }
        const body=request.postDataJSON();
        if(request.method()==='PUT'){
          const item={...body,id:`g-${groceries.length+1}`,weekly_plan_id:plan.id,checked:false,needed_this_week:body.name==='cumin',source:'manual',source_key:null,user_modified:true,deleted:false};groceries.push(item);return route.fulfill({status:201,json:{item}});
        }
        if(request.method()==='PATCH'){
          if(body.action==='set_needed'&&failNeeded){failNeeded=false;return route.fulfill({status:500,json:{error:'Temporary sync failure'}})}
          const index=groceries.findIndex(item=>item.id===body.itemId);groceries[index]={...groceries[index],...(body.action==='toggle'?{checked:body.checked}:body.action==='set_needed'?{needed_this_week:body.needed,...(body.needed?{}:{checked:false})}:{name:body.name,quantity:body.quantity,unit:body.unit,category:body.category,user_modified:true})};return route.fulfill({json:{item:groceries[index]}});
        }
        if(request.method()==='DELETE'){groceries.find(item=>item.id===body.itemId).deleted=true;return route.fulfill({json:{ok:true}})}
      }
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  try{
    await page.goto('https://mealz.test');
    try{await page.locator('[data-week-action="edit-profile"]').waitFor()}
    catch(error){throw new Error(`mealz did not boot: ${JSON.stringify({errors,body:await page.locator('body').innerText(),html:await page.locator('#app').innerHTML()})}`,{cause:error})}
    await page.evaluate(()=>view('groceries'));
    await page.getByText('2 cans tomato',{exact:true}).waitFor();
    assert.equal(await page.locator('.grocery-row [data-grocery-action="delete"], .grocery-text-button').count(),0,'no edit or delete links repeat on every row');
    const staples=page.locator('.grocery-staples'),staplesToggle=staples.locator('[data-grocery-action="toggle-staples"]');
    assert.equal(await staplesToggle.getAttribute('aria-expanded'),'false');
    assert.match(await staplesToggle.innerText(),/2 used in recipes/);
    assert.equal(await page.locator('.grocery-row').filter({hasText:/kosher salt|water|rice|olive oil/i}).count(),0,'water and salt stay recipe-only; staples stay off the list');
    assert.equal(await page.locator('.category').last().evaluate(el=>el.classList.contains('grocery-staples')),true,'staples sit at the bottom');
    await staplesToggle.click();
    const riceStaple=staples.locator('.grocery-staple').filter({hasText:'long-grain white rice'});
    failNeeded=true;
    await riceStaple.locator('[data-grocery-action="add-staple"]').click();
    await page.getByText('Temporary sync failure').waitFor();
    assert.equal(await page.locator('.grocery-row').filter({hasText:'long-grain white rice'}).count(),0);
    await riceStaple.locator('[data-grocery-action="add-staple"]').click();
    const rice=page.locator('.grocery-row').filter({hasText:'long-grain white rice'});
    await rice.waitFor();
    assert.equal(await rice.locator('.grocery-tag').innerText(),'staple');
    assert.match(await staplesToggle.innerText(),/1 used in recipes/);
    await rice.click();
    await page.waitForFunction(()=>[...document.querySelectorAll('.grocery-row')].some(el=>el.textContent.includes('rice')&&el.getAttribute('aria-checked')==='true'));
    assert.equal(groceries.find(item=>item.id==='g-rice').checked,true);
    await page.locator('[data-grocery-action="edit-mode"]').click();
    await rice.click();
    await page.locator('.grocery-edit-form [data-grocery-action="delete"]',{hasText:'back to staples'}).click();
    await page.locator('.grocery-toast').filter({hasText:'moved back to staples'}).waitFor();
    await page.waitForFunction(()=>![...document.querySelectorAll('.grocery-row')].some(el=>el.textContent.includes('rice')));
    assert.equal(groceries.find(item=>item.id==='g-rice').needed_this_week,false);
    assert.equal(groceries.find(item=>item.id==='g-rice').checked,false);
    await page.locator('.grocery-toast [data-grocery-action="undo"]').click();
    await rice.waitFor();
    assert.equal(groceries.find(item=>item.id==='g-rice').needed_this_week,true);
    await page.reload();
    await page.locator('[data-week-action="edit-profile"]').waitFor();
    await page.evaluate(()=>view('groceries'));
    await rice.waitFor();
    assert.equal(await page.locator('.grocery-staples [data-grocery-action="toggle-staples"]').getAttribute('aria-expanded'),'false');
    await page.getByRole('checkbox',{name:'2 cans tomato'}).click();
    assert.equal(requests.at(-1).body.itemId,'g-1');
    await page.locator('[data-grocery-action="edit-mode"]').click();
    await page.getByRole('button',{name:'edit 2 cans tomato'}).click();
    await page.locator('.grocery-edit-form input[name="name"]').fill('tomatoes for salsa');
    await page.locator('.grocery-edit-form button[type="submit"]').click();
    await page.getByText('2 cans tomatoes for salsa',{exact:true}).waitFor();
    await page.locator('[data-grocery-action="show-add"]').click();
    await page.locator('.grocery-add-form input[name="name"]').fill('sparkling water');
    await page.locator('.grocery-add-form input[name="quantity"]').fill('2');
    await page.locator('.grocery-add-form input[name="unit"]').fill('packs');
    await page.locator('.grocery-add-form select[name="category"]').selectOption({label:'Other'});
    await page.locator('.grocery-add-form button[type="submit"]').click();
    await page.getByText('2 packs sparkling water',{exact:true}).waitFor();
    await page.locator('[data-grocery-action="show-add"]').click();
    await page.locator('.grocery-add-form input[name="name"]').fill('cumin');
    await page.locator('.grocery-add-form button[type="submit"]').click();
    await page.locator('.grocery-row').filter({hasText:'cumin'}).waitFor();
    assert.equal(await page.locator('.grocery-row').filter({hasText:'cumin'}).locator('.grocery-tag').count(),1,'a staple added by hand goes straight onto the list');
    const sparkling=page.locator('.grocery-row').filter({hasText:'sparkling water'});
    await sparkling.click();
    await page.locator('.grocery-edit-form [data-grocery-action="delete"]').click();
    await page.locator('.grocery-toast').filter({hasText:'deleted sparkling water'}).waitFor();
    assert.equal(await sparkling.count(),0);
    await page.locator('.grocery-toast [data-grocery-action="undo"]').click();
    await sparkling.waitFor();
    assert.equal(requests.some(request=>request.method==='DELETE'),false,'undo means the delete is never sent');
    await sparkling.click();
    await page.locator('.grocery-edit-form [data-grocery-action="delete"]').click();
    await page.locator('.grocery-toast').waitFor();
    await page.evaluate(()=>view('meals'));
    await page.waitForTimeout(200);
    assert.equal(groceries.find(item=>item.name==='sparkling water').deleted,true,'leaving the list sends the waiting delete');
    await page.evaluate(()=>syncPlan('2026-09-21'));
    await page.evaluate(()=>view('groceries'));
    await rice.waitFor();
    assert.equal(groceries.find(item=>item.name==='long-grain white rice').needed_this_week,true);
    await page.evaluate(()=>{applyWeekData('2026-09-28',{plan:{id:'another-week',week_start:'2026-09-28',cooking_days:['Monday']},meals:s.meals,groceryItems:[{id:'other-rice',weekly_plan_id:'another-week',name:'long-grain white rice',quantity:1,unit:'cup',category:'Pantry',checked:false,needed_this_week:false,source:'generated',source_key:'long-grain white rice::volume',user_modified:false,deleted:false}]});view('groceries')});
    assert.equal(await page.locator('.grocery-staples [data-grocery-action="toggle-staples"]').getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('.grocery-row').filter({hasText:'rice'}).count(),0);
    await page.evaluate(()=>view('meals'));
    await page.locator('.view-recipe').click();
    assert.match(await page.locator('.recipe-list').textContent(),/2 cans Diced tomatoes/);
    assert.match(await page.locator('.recipe-list').textContent(),/Long-grain white rice/);
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close()}
});

test('legacy generated rows repair once and remain consolidated after reload',async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  const weekStart='2026-09-21';
  let plan={id:'legacy-plan',week_start:weekStart,cooking_days:['Monday','Thursday'],use_up:null,notes:null};
  const meals=[
    {id:'meal-1',day:'Monday',title:'Diced onion dinner',ingredients:[{name:'Diced onions',quantity:1,unit:'large',category:'Produce',optional:false}],steps:['Dice the onion.']},
    {id:'meal-2',day:'Thursday',title:'Sliced onion dinner',ingredients:[{name:'sliced onion',quantity:1,unit:'medium',category:'Produce',optional:false}],steps:['Slice the onion.']}
  ];
  const legacy=[
    {id:'old-1',weekly_plan_id:plan.id,name:'Diced onions',quantity:1,unit:'large',category:'Produce',checked:true,source:'generated',source_key:null,user_modified:false,deleted:false},
    {id:'old-2',weekly_plan_id:plan.id,name:'sliced onion',quantity:1,unit:'medium',category:'Produce',checked:false,source:'generated',source_key:null,user_modified:false,deleted:false}
  ];
  let groceryItems=legacy,repairRequests=0;
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
    if(url.hostname==='fonts.gstatic.com')return route.fulfill({status:204,body:''});
    assert.equal(url.hostname,'mealz.test');
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://auth.test',publishableKey:'public'}});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home',role:'owner'},role:'owner'}});
      if(url.pathname==='/api/profile')return route.fulfill({json:{profile:{adults:2,children:2,dietTags:[],equipment:[]}}});
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:{weekStart,mealCount:2,meals},next:null,past:[]}});
      if(url.pathname==='/api/plan'){
        if(request.method()==='GET')return route.fulfill({json:{plan,meals,groceryItems}});
        if(request.method()==='POST'){
          const body=request.postDataJSON();repairRequests++;
          assert.equal(body.weekStart,weekStart);
          assert.deepEqual(body.meals.map(meal=>meal.ingredients[0].name),['Diced onions','sliced onion']);
          plan={...plan,id:'repaired-plan'};
          groceryItems=[{id:'new-1',weekly_plan_id:plan.id,name:'onion',quantity:2,unit:'whole',category:'Produce',checked:false,source:'generated',source_key:'onion::count',user_modified:false,deleted:false}];
          return route.fulfill({json:{planId:plan.id,groceryItems}});
        }
      }
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  try{
    await page.goto('https://mealz.test');
    await page.locator('[data-week-action="edit-profile"]').waitFor();
    await page.evaluate(()=>view('groceries'));
    await page.getByText('2 whole onion',{exact:true}).waitFor();
    assert.equal(await page.locator('.grocery-item').count(),1);
    assert.equal(repairRequests,1);
    const stored=JSON.parse(await page.evaluate(()=>localStorage.getItem(Object.keys(localStorage).find(key=>key.startsWith('mealz:shopper@test.com:')))));
    assert.deepEqual(stored.meals.map(meal=>meal.ingredients[0].name),['Diced onions','sliced onion']);

    await page.reload();
    await page.locator('[data-week-action="edit-profile"]').waitFor();
    await page.evaluate(()=>view('groceries'));
    await page.getByText('2 whole onion',{exact:true}).waitFor();
    assert.equal(repairRequests,1);
  }finally{await context.close();await browser.close()}
});
