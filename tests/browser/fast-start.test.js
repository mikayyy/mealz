import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const sdk=`window.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'fast@test.com',email:'fast@test.com'},access_token:'fast@test.com'}}}},async signOut(){return {error:null}}}})};`;

test('a returning visit shows its cached dashboard at once and loads the rest side by side',async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const weekStart='2026-12-07';
  let title='Lemon chicken',delay=0;const log=[];
  const meals=()=>[{id:'m1',day:'Monday',title,emoji:null,total_minutes:30}];
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname.startsWith('fonts.'))return route.fulfill({status:204,body:''});
    if(url.pathname.startsWith('/api/')){
      log.push({path:url.pathname,at:Date.now(),phase:'start'});
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://auth.test',publishableKey:'public'}});
      if(delay)await wait(delay);
      log.push({path:url.pathname,at:Date.now(),phase:'end'});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home'},role:'owner'}});
      if(url.pathname==='/api/profile')return route.fulfill({json:{profile:{adults:2,children:1,dietTags:[],equipment:[]}}});
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:{weekStart,mealCount:1,meals:meals()},next:null,past:[]}});
      if(url.pathname==='/api/plan')return route.fulfill({json:{plan:null,meals:[],groceryItems:[]}});
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  try{
    // First visit: nothing cached, so the household is confirmed before any data call.
    await page.goto('https://mealz.test');
    await page.getByText('Lemon chicken',{exact:false}).waitFor();
    const household=log.find(x=>x.path==='/api/household'&&x.phase==='end');
    assert.ok(log.filter(x=>x.phase==='start'&&['/api/profile','/api/plan','/api/weeks'].includes(x.path)).every(x=>x.at>=household.at));

    // Returning visit: the cached dashboard appears before any API call answers.
    title='Fresh salmon';delay=1500;log.length=0;
    await page.reload();
    await page.getByText('Lemon chicken',{exact:false}).waitFor({timeout:1000});
    assert.equal(log.filter(x=>x.phase==='end').length,0,'drawn from the cache, not the network');
    // Data calls start together instead of one after another.
    const starts=log.filter(x=>x.phase==='start'&&x.path!=='/api/auth-config').map(x=>x.path);
    for(const path of ['/api/household','/api/profile','/api/plan','/api/weeks'])assert.ok(starts.includes(path),`${path} started early`);
    await page.getByText('Fresh salmon',{exact:false}).waitFor({timeout:4000});
    assert.ok(Date.now()-log[0].at<4000,'all calls finished in about one round of waiting');

    // Opening a week while start-up is still loading is never undone by it.
    log.length=0;await page.reload();
    await page.getByText('Fresh salmon',{exact:false}).waitFor({timeout:1000});
    await page.locator('[data-week-action="edit-profile"]').click();
    await page.locator('#profileDone').waitFor();
    await wait(2500);
    assert.equal(await page.locator('#profileDone').count(),1,'still on the profile screen');
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close()}
});
