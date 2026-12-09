import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// v0.23.5: food rules on the profile, escaped profile text, and the CSP header
// from vercel.json applied to the page so any blocked resource fails the test.
const sdk=`window.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'rules@test.com',email:'rules@test.com'},access_token:'rules@test.com'}}}},async signOut(){return {error:null}}}})};`;
const vercel=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
const securityHeaders=Object.fromEntries(vercel.headers.find(h=>h.source==='/(.*)').headers.map(h=>[h.key,h.value]));

async function fixture(profile){
  const browser=await chromium.launch({headless:true,...(process.env.MEALZ_CHROME_PATH?{executablePath:process.env.MEALZ_CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  page.setDefaultTimeout(5000);
  const errors=[],violations=[],posts=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(/Content Security Policy/i.test(msg.text()))violations.push(msg.text())});
  await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>console.error(`Content Security Policy violation: ${e.violatedDirective} ${e.blockedURI}`)));
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:sdk});
    if(url.hostname.startsWith('fonts.'))return route.fulfill({status:204,body:''});
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth-config')return route.fulfill({json:{enabled:true,supabaseUrl:'https://example.supabase.co',publishableKey:'public'}});
      if(url.pathname==='/api/household')return route.fulfill({json:{linked:true,household:{id:'home-1',name:'Test home'},role:'owner'}});
      if(url.pathname==='/api/profile'){
        if(request.method()==='POST'){const body=request.postDataJSON();posts.push(body);Object.assign(profile,body);return route.fulfill({json:{ok:true,profile}})}
        return route.fulfill({json:{profile}});
      }
      if(url.pathname==='/api/pregenerated-ideas')return route.fulfill({json:{ideas:[]}});
      if(url.pathname==='/api/weeks')return route.fulfill({json:{current:null,next:null,past:[]}});
      return route.fulfill({json:{}});
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',headers:securityHeaders,body:readFileSync(new URL('../../'+file,import.meta.url))});
  });
  await page.goto('https://mealz.test');
  await page.locator('[data-week-action="edit-profile"]').waitFor();
  return {page,errors,violations,posts,close:async()=>{await context.close();await browser.close()}};
}

test('the profile shows the food rules, saves edits, and the plan screen warns about them',async()=>{
  const f=await fixture({adults:2,children:1,dietTags:[],equipment:[],neverUse:['beef','pork'],avoid:['mushrooms'],stores:["Trader Joe's",'Wegmans']}),p=f.page;
  try{
    await p.locator('[data-week-action="edit-profile"]').click();
    await p.locator('#neverUse').waitFor();
    assert.equal(await p.locator('#neverUse').inputValue(),'beef, pork');
    assert.equal(await p.locator('#avoidFoods').inputValue(),'mushrooms');
    assert.equal(await p.locator('#storeList').inputValue(),"Trader Joe's, Wegmans");
    const size=await p.locator('#neverUse').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    assert.ok(size>=16,`inputs must be 16px or more so iOS does not zoom (got ${size})`);
    await p.locator('#neverUse').fill('beef, pork, Lamb, lamb');
    await p.locator('#avoidFoods').fill('');
    await p.locator('#adultPlus').click(); // re-renders the screen; typed rules must survive
    assert.equal(await p.locator('#neverUse').inputValue(),'beef, pork, Lamb');
    assert.equal(await p.locator('#avoidFoods').inputValue(),'');
    await p.locator('#profileDone').click();
    await p.locator('[data-week-action="edit-profile"]').waitFor();
    await p.locator('[data-week-action="plan-current"]').click();
    await p.locator('#useUp').waitFor();
    assert.equal(f.posts.length,1);
    assert.deepEqual(f.posts[0].neverUse,['beef','pork','Lamb']);
    assert.deepEqual(f.posts[0].avoid,[]);
    assert.deepEqual(f.posts[0].stores,["Trader Joe's",'Wegmans']);
    assert.match(await p.locator('.household-summary p').textContent(),/never beef, pork, Lamb/);
    await p.locator('#useUp').fill('ground lamb, rice');
    await p.locator('#notes').click();
    await p.locator('#constraintWarning').waitFor();
    assert.match(await p.locator('#constraintWarning').textContent(),/Lamb does not fit your never-use list/);
    assert.deepEqual(f.errors,[]);
    assert.deepEqual(f.violations,[]);
  }finally{await f.close()}
});

test('profile text from the server is shown as text, not markup',async()=>{
  const f=await fixture({adults:2,children:0,dietTags:['<img src=x onerror=window.__x=1>'],equipment:[],neverUse:['<b>beef</b>'],avoid:[],stores:['"><script>window.__y=1</script>']}),p=f.page;
  try{
    await p.locator('[data-week-action="edit-profile"]').click();
    await p.locator('#storeList').waitFor();
    assert.equal(await p.locator('#storeList').inputValue(),'"><script>window.__y=1</script>');
    assert.equal(await p.locator('#neverUse').inputValue(),'<b>beef</b>');
    await p.locator('#profileDone').click();
    await p.locator('[data-week-action="edit-profile"]').waitFor();
    assert.match(await p.locator('.profile-row').textContent(),/<img src=x onerror=window.__x=1>/);
    await p.locator('[data-week-action="plan-current"]').click();
    await p.locator('.household-summary').waitFor();
    assert.match(await p.locator('.household-summary p').textContent(),/<img src=x onerror=window.__x=1>/);
    assert.equal(await p.locator('.household-summary img, .household-summary b').count(),0);
    assert.equal(await p.evaluate(()=>Reflect.get(window,'__x')||Reflect.get(window,'__y')||0),0);
    assert.deepEqual(f.violations,[]);
  }finally{await f.close()}
});

test('the CSP header allows exactly what the page loads',()=>{
  const csp=securityHeaders['Content-Security-Policy'];
  assert.ok(csp,'vercel.json sets a Content-Security-Policy');
  assert.match(csp,/script-src 'self' https:\/\/cdn\.jsdelivr\.net(;|$)/);
  assert.doesNotMatch(csp,/script-src[^;]*'unsafe-(inline|eval)'/);
  assert.match(csp,/connect-src 'self' https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
  assert.match(csp,/frame-ancestors 'none'/);
  assert.match(csp,/object-src 'none'/);
  assert.equal(securityHeaders['X-Content-Type-Options'],'nosniff');
});
