// @ts-nocheck -- Ordered browser globals are intentionally deferred to the client architecture phase.
// Coordinate account/household readiness before loading any meal data.
(()=>{
  let home=null;
  let inviteCode='';
  function status(message){const node=document.querySelector('#accountStatus');if(node)node.textContent=message}
  async function householdRequest(body){
    return apiJson('/api/household',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  }
  // One menu button keeps the top bar slim. Sign out asks first because it is
  // one tap away from every screen.
  function accountControls(){
    let nav=document.querySelector('#accountControls');
    if(!nav){nav=document.createElement('div');nav.id='accountControls';nav.className='account-controls';document.querySelector('.topbar').appendChild(nav)}
    nav.innerHTML='<button class="account-menu-button" id="accountMenuButton" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="accountMenu" aria-label="menu: account and sign out"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><div class="account-menu" id="accountMenu" hidden><p class="account-menu-who" id="accountMenuWho"></p><button type="button" id="accountSettings">account</button><button type="button" id="signOut">sign out…</button></div>';
    const toggle=nav.querySelector('#accountMenuButton'),menu=nav.querySelector('#accountMenu');
    const setOpen=open=>{menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open){const who=[MealzAuth.user?.email,home?.household?.name].filter(Boolean).join(' · ');nav.querySelector('#accountMenuWho').textContent=who?`signed in as ${who}`:''}};
    toggle.onclick=event=>{event.stopPropagation();setOpen(menu.hidden)};
    nav.closeMenu=()=>setOpen(false);
    if(!document.documentElement.dataset.accountMenuWired){
      document.documentElement.dataset.accountMenuWired='true';
      document.addEventListener('click',event=>{const open=document.querySelector('#accountControls');if(open&&!open.contains(event.target))open.closeMenu?.()});
      document.addEventListener('keydown',event=>{const open=document.querySelector('#accountControls');if(event.key==='Escape'&&open&&!open.querySelector('#accountMenu').hidden){open.closeMenu();open.querySelector('#accountMenuButton').focus()}});
    }
    nav.querySelector('#accountSettings').onclick=()=>{setOpen(false);home?.linked?settings():chooseHousehold()};
    nav.querySelector('#signOut').onclick=async()=>{
      const button=nav.querySelector('#signOut');
      if(!confirm('Sign out of mealz on this device?'))return;
      button.disabled=true;
      try{await MealzAuth.signOut()}catch(error){button.disabled=false;status(error.message);alert('Could not sign out. Please check your connection and try again.')}
    };
  }
  function chooseHousehold(mode='choose'){
    app.innerHTML=`<h1>who are you cooking with?</h1><p class="subtle">create a household for your family, or join one to share its preferences, meals, and groceries.</p><div class="card account-card">${mode==='choose'?'<button class="primary" id="createHousehold">create a household</button><button class="secondary" id="joinHousehold">join a household</button>':`<form id="householdForm"><label class="label" for="householdInput">${mode==='create'?'household name':'invitation code'}</label><input id="householdInput" required ${mode==='create'?'maxlength="60" autocomplete="organization" placeholder="e.g. Munoz Family"':'maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345"'}><button class="primary" type="submit">${mode==='create'?'create household':'join household'}</button></form><button class="secondary" id="householdBack">back</button>`}<p id="accountStatus" role="status" aria-live="polite"></p></div>`;
    document.querySelector('#createHousehold')?.addEventListener('click',()=>chooseHousehold('create'));
    document.querySelector('#joinHousehold')?.addEventListener('click',()=>chooseHousehold('join'));
    document.querySelector('#householdBack')?.addEventListener('click',()=>chooseHousehold());
    const form=document.querySelector('#householdForm');
    if(form)form.onsubmit=async event=>{
      event.preventDefault();
      const button=form.querySelector('button');button.disabled=true;status('connecting your household…');
      const value=document.querySelector('#householdInput').value.trim();
      try{
        const result=await householdRequest({action:mode,...(mode==='create'?{name:value}:{code:value})});
        inviteCode=result.joinCode||'';
        await start();
        if(inviteCode)showInvite();
      }catch(error){status(error.message);button.disabled=false}
    };
  }
  function showInvite(){
    const box=document.createElement('div');box.className='status status--success invite-notice';
    box.innerHTML=`<b>invitation code ready.</b><p class="invite-code">${esc(inviteCode)}</p><p>share this code privately with the person you want to invite. save it now; mealz stores only a protected version. you can replace it in account.</p>`;
    app.prepend(box);
  }
  function settings(){
    cancelTransientNavigation();
    app.innerHTML=`<button class="secondary" id="accountBack">← weeks</button><h1>account</h1><p class="subtle">${esc(MealzAuth.user?.email||'')}</p><div class="card account-card"><h2>${esc(home.household.name)}</h2><p>you are a household ${esc(home.role)}.</p>${home.role==='owner'?'<button class="secondary" id="replaceInvite">create a new invitation code</button><p class="small">replaces the previous code. existing members stay connected.</p>':'<p>ask your household owner for an invitation code to share.</p>'}<button class="secondary" id="setPassword">set or change password</button><div class="account-divider"></div><h2>quick login</h2><p class="small">${MealzAuth.quickLoginEnabled?'this account is remembered on this browser.':'this browser does not remember this account yet.'}</p><button class="secondary" id="quickLoginSettings">${MealzAuth.quickLoginEnabled?'update quick login':'set up quick login'}</button>${MealzAuth.quickLoginEnabled?'<button class="secondary" id="forgetQuickLogin">forget this account on this device</button>':''}<p id="accountStatus" role="status"></p></div>`;
    document.querySelector('#accountBack').onclick=backToWeeks;
    document.querySelector('#setPassword').onclick=()=>MealzAuth.changePassword();
    document.querySelector('#quickLoginSettings').onclick=()=>MealzAuth.setupQuickLogin();
    document.querySelector('#forgetQuickLogin')?.addEventListener('click',async()=>{await MealzAuth.forgetQuickLogin();settings()});
    document.querySelector('#replaceInvite')?.addEventListener('click',async event=>{
      if(!confirm('Replace the invitation code? The previous code will stop working. Existing members will stay connected.'))return;
      event.target.disabled=true;
      try{const result=await householdRequest({action:'rotate'});inviteCode=result.joinCode;document.querySelector('.invite-notice')?.remove();showInvite()}
      catch(error){status(error.message)}finally{event.target.disabled=false}
    });
  }
  // The last confirmed household is remembered per user so a returning visit can
  // draw its cached dashboard at once while the server confirms everything.
  const homeKey=()=>`mealz:${MealzAuth.user.id}:last-home`;
  function cachedHome(){
    try{const value=JSON.parse(localStorage.getItem(homeKey())||'null');return value?.linked&&value.household?.id?value:null}catch{return null}
  }
  function rememberHome(value){try{if(value?.linked)localStorage.setItem(homeKey(),JSON.stringify(value));else localStorage.removeItem(homeKey())}catch{}}
  function openScope(value){
    // Fresh state is hydrated from this household only. Never import prototype
    // localStorage data into a new account or upload it during onboarding.
    storageKey=`mealz:${MealzAuth.user.id}:${value.household.id}`;
    localStorage.removeItem('mealz');
    s=structuredClone(DEFAULT_STATE);weeklyDraft={days:[],useUp:'',notes:''};readyIdeas=null;
    let cached=null;
    try{cached=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{}
    // Restore only pending drafts and display caches for this user/household.
    // Saved cloud data still hydrates normally; cached data never uploads itself.
    if(cached?.pendingPlanSave?.scope===storageKey)s.pendingPlanSave=cached.pendingPlanSave;
    if(cached?.conflictedDraft?.scope===storageKey)s.conflictedDraft=cached.conflictedDraft;
    if(cached?.dashboardCache?.weeks)s.dashboardCache=cached.dashboardCache;
    weeksOverview=null;weekCache.clear();cancelTransientNavigation();
    return cached;
  }
  function showCachedDashboard(cached){
    if(!cached?.dashboardCache?.weeks)return false;
    const p=cached.dashboardCache.profile||{};
    if(Number.isFinite(p.adults))s.adults=p.adults;
    if(Number.isFinite(p.children))s.children=p.children;
    if(Array.isArray(p.dietTags))s.dietTags=p.dietTags;
    if(Array.isArray(p.eq))s.eq=p.eq;
    for(const k of ['neverUse','avoid','stores'])if(Array.isArray(p[k]))s[k]=p[k];
    s.size=householdTotal();
    weeksOverview=cached.dashboardCache.weeks;
    dashboard();
    return true;
  }
  async function start(){
    const remembered=cachedHome();
    let shown=false;
    if(remembered)shown=showCachedDashboard(openScope(remembered));
    if(!shown)app.innerHTML='<h1>opening your household…</h1><p role="status">loading your preferences and meals.</p>';
    // With a remembered household, the data calls run alongside the household
    // check. Each API call still verifies membership on the server.
    const early=remembered?boot({keepNavigation:true}).then(()=>null,error=>error):null;
    home=await householdRequest();
    if(!home.linked){rememberHome(null);await early;storageKey=null;s=structuredClone(DEFAULT_STATE);weeksOverview=null;weekCache.clear();chooseHousehold();return}
    if(remembered&&remembered.household.id===home.household.id){
      rememberHome(home);
      const error=await early;if(error)throw error;
    }else{
      if(remembered){rememberHome(home);location.reload();return}
      openScope(home);
      await boot();
      rememberHome(home);
    }
    if(home.needsProfile)profile();
  }
  MealzAuth.ready.then(async()=>{
    if(!MealzAuth.session||MealzAuth.recovering)return;
    accountControls();
    try{await start()}
    catch(error){
      app.innerHTML=`<h1>Could not open your household</h1><p role="alert">${esc(error.message)}</p><button class="primary" id="retryHousehold">Try again</button>`;
      document.querySelector('#retryHousehold').onclick=()=>location.reload();
    }
  });
})();
