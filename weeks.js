// @ts-nocheck -- Ordered browser globals are intentionally deferred to the client architecture phase.
// Week-first navigation: Monday-Sunday is the canonical Mealz week.
let weekScreenMode='dashboard';
let selectedWeekStart=null;
let weeksOverview=null;
let weeksOverviewPromise=null;
const weekLoadPromises=new Map();
const weekPrefetchPromises=new Map();
let activeSwapEpoch=null;
let navigationEpoch=0;
const weekCache=new Map();
const basePlanEditor=plan;
const baseSyncPlan=syncPlan;
const baseMealsView=meals;
const baseGroceriesView=groceries;
const baseRecipeView=recipe;
const baseProfileView=profile;
const baseIdeaPicker=ideaPicker;
const baseBuildSelectedWeek=buildSelectedWeek;
const baseSwapMeal=swapMeal;
const baseShowSwapChoices=showSwapChoices;
const weekLogic=globalThis.MealzLogic;

function currentWeekStart(){return weekLogic.currentWeekStart()}
function nextWeekStart(){return weekLogic.nextWeekStart()}
function parseLocalDate(iso){const [y,m,d]=String(iso).split('-').map(Number);return new Date(y,m-1,d)}
function weekLabel(start){const a=parseLocalDate(start),b=weekLogic.addDays(a,6);const sameMonth=a.getMonth()===b.getMonth();const monthA=a.toLocaleDateString(undefined,{month:'short'});const monthB=b.toLocaleDateString(undefined,{month:'short'});return sameMonth?`${monthA} ${a.getDate()}–${b.getDate()}`:`${monthA} ${a.getDate()} – ${monthB} ${b.getDate()}`}
function weekKind(start){if(start===currentWeekStart())return 'this week';if(start===nextWeekStart())return 'next week';return 'past week'}
function mealPreview(w){if(!w?.meals?.length)return 'no meals planned yet.';return w.meals.slice(0,3).map(m=>esc(m.title)).join(' · ')+(w.meals.length>3?` · +${w.meals.length-3} more`:'')}
// A week card names its week once ("this week · Dec 7–13") and lists its
// dinners by day. Past weeks keep the shorter one-line preview.
function weekMealList(w){return `<ul class=week-meals>${w.meals.slice(0,7).map(m=>`<li><span class=week-meal-day>${esc(String(m.day||'').slice(0,3))}</span><span>${esc(m.title)}</span></li>`).join('')}</ul>`}
function weekCard(title,w,{actions=[],emptyText,start=w?.weekStart,compact=false}={}){
  const buttons=actions.map((a,i)=>`<button class=${i===0?'primary':'secondary'} data-week-action="${esc(a.action)}" ${w?.weekStart?`data-week="${esc(w.weekStart)}"`:''}>${esc(a.label)}</button>`).join('');
  const heading=[title,start?weekLabel(start):''].filter(Boolean).join(' · ');
  const count=w?`<span class=week-count>${w.mealCount||0} dinner${Number(w.mealCount||0)===1?'':'s'}</span>`:'';
  const body=!w?`<p class=week-preview>${esc(emptyText||'nothing planned yet.')}</p>`:compact||!w.meals?.length?`<p class=week-preview>${mealPreview(w)}</p>`:weekMealList(w);
  return `<div class="card week-card ${w?'has-plan':'empty-week'}"><div class=week-card-top><h2>${esc(heading)}</h2>${count}</div>${body}<div class=week-actions>${buttons}</div></div>`
}
function profileCard(){
  const diet=(s.dietTags||[]).length?` · ${s.dietTags.join(' · ')}`:'';
  return `<button type=button class=profile-row data-week-action="edit-profile"><span><b>profile</b><span class=profile-row-detail> · ${s.adults} adult${s.adults===1?'':'s'} · ${s.children} child${s.children===1?'':'ren'}${esc(diet)}</span></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
}
// Monday to Thursday the week you are cooking comes first; Friday to Sunday,
// planning next week matters more.
function nextWeekFirst(now=new Date()){return [5,6,0].includes(now.getDay())}
function weeksOverviewUrl(){return `/api/weeks?current_start=${encodeURIComponent(currentWeekStart())}&next_start=${encodeURIComponent(nextWeekStart())}`}
async function loadWeeksOverview(force=false,prefetched=null){if(DEV){weeksOverview={current:null,next:null,past:[]};return weeksOverview}if(weeksOverview&&!force)return weeksOverview;if(weeksOverviewPromise&&!force)return weeksOverviewPromise;const pending=(prefetched||apiJson(weeksOverviewUrl())).then(result=>{weeksOverview=result;s.dashboardCache={weeks:result};clearSyncError();save();return result}).catch(e=>{s.syncError=e.message;save();weeksOverview={current:null,next:null,past:[]};return weeksOverview}).finally(()=>{if(weeksOverviewPromise===pending)weeksOverviewPromise=null});weeksOverviewPromise=pending;return pending}
function applyWeekData(start,d){if(!d?.plan)return false;selectedWeekStart=start;s.viewWeekStart=start;rememberWeekRevision(start,d);s.meals=sortMealsByDay(d.meals||[]);s.groceryItems=d.groceryItems||[];s.planId=d.plan.id;s.days=d.plan.cooking_days||[];s.useUp=d.plan.use_up||'';s.notes=d.plan.notes||'';s.checked={};for(const i of s.groceryItems)s.checked[i.id||groceryKey(i)]=!!i.checked;clearSyncError();save();return true}
function cacheCurrentState(start){if(!start||!s.planId)return;weekCache.set(start,{plan:{id:s.planId,revision:s.weekRevisions?.[start],cooking_days:s.days||[],use_up:s.useUp||'',notes:s.notes||''},meals:sortMealsByDay(s.meals||[]),groceryItems:(s.groceryItems||[]).map(i=>({...i}))})}
async function hydrateWeek(start,{force=false}={}){
  if(!start)return false;
  // The selected week is navigation state, even when the data is already hydrated.
  selectedWeekStart=start;
  if(!force&&weekCache.has(start))return applyWeekData(start,weekCache.get(start));
  if(!force&&s.viewWeekStart===start&&s.planId&&(s.meals||[]).length){cacheCurrentState(start);return true}
  if(!force&&weekPrefetchPromises.has(start)){
    await weekPrefetchPromises.get(start);
    if(weekCache.has(start))return applyWeekData(start,weekCache.get(start));
  }
  let pending=!force?weekLoadPromises.get(start):null;
  if(!pending){
    pending=apiJson(`/api/plan?week_start=${encodeURIComponent(start)}`).finally(()=>{if(weekLoadPromises.get(start)===pending)weekLoadPromises.delete(start)});
    weekLoadPromises.set(start,pending);
  }
  try{const d=await pending;clearSyncError();save();if(!d?.plan)return false;weekCache.set(start,d);return applyWeekData(start,d)}catch(e){s.syncError=e.message;save();return false}
}
function prefetchWeek(start){
  if(DEV||!start||weekCache.has(start)||weekLoadPromises.has(start)||weekPrefetchPromises.has(start))return;
  let pending=apiJson(`/api/plan?week_start=${encodeURIComponent(start)}`).then(d=>{if(d?.plan)weekCache.set(start,d);return d}).catch(()=>null).finally(()=>{if(weekPrefetchPromises.get(start)===pending)weekPrefetchPromises.delete(start)});
  weekPrefetchPromises.set(start,pending);
}
function scheduleDashboardPrefetch(o){
  const starts=[o?.next?.weekStart,o?.current?.weekStart].filter(Boolean);
  if(!starts.length)return;
  const run=()=>starts.forEach(prefetchWeek);
  if('requestIdleCallback'in window)requestIdleCallback(run,{timeout:1200});else setTimeout(run,0);
}
function cancelTransientNavigation(){cancelGeneration();activeSwapEpoch=null;navigationEpoch++}
function backToWeeks(){cancelTransientNavigation();weekScreenMode='dashboard';selectedWeekStart=null;dashboard()}
function addWeekContext(){
  if(!selectedWeekStart||app.querySelector('.week-context'))return;
  const h1=app.querySelector('h1');if(!h1)return;
  const context=document.createElement('div');context.className='week-context';context.innerHTML=`<button class="secondary week-back" type="button">← weeks</button><div><b>${esc(weekKind(selectedWeekStart))}</b><span>${esc(weekLabel(selectedWeekStart))}</span></div>`;
  h1.before(context);context.querySelector('.week-back').onclick=backToWeeks;
}
function addEditorBack(){
  if(app.querySelector('.week-context'))return;
  const h1=app.querySelector('h1');if(!h1)return;
  const context=document.createElement('div');context.className='week-context';const start=selectedWeekStart||nextWeekStart();context.innerHTML=`<button class="secondary week-back" type="button">← weeks</button><div><b>${esc(weekKind(start))}</b><span>${esc(weekLabel(start))}</span></div>`;
  h1.before(context);context.querySelector('.week-back').onclick=backToWeeks;
}
function addProfileBack(){
  if(app.querySelector('.week-context'))return;
  const h1=app.querySelector('h1');if(!h1)return;
  const fromEditor=weekScreenMode==='editor';
  const context=document.createElement('div');context.className='week-context';context.innerHTML=`<button class="secondary week-back" type="button">← ${fromEditor?'plan':'weeks'}</button><div><b>profile</b><span>${fromEditor?'return to next week planning':'meal preferences and settings'}</span></div>`;
  h1.before(context);context.querySelector('.week-back').onclick=()=>{cancelTransientNavigation();plan()};
}
async function startNextWeekPlanning(prefill=false,start=nextWeekStart()){cancelTransientNavigation();weekScreenMode='editor';selectedWeekStart=start;s.viewWeekStart=selectedWeekStart;s.error=null;if(prefill){const ok=await hydrateWeek(selectedWeekStart);if(ok)weeklyDraft={days:sortDays(s.days||[]),useUp:s.useUp||'',notes:s.notes||''};else weeklyDraft={days:[],useUp:'',notes:''}}else{weeklyDraft={days:[],useUp:'',notes:''}}plan()}
async function openWeekMeals(start){cancelTransientNavigation();const ok=await hydrateWeek(start);if(ok){weekScreenMode='dashboard';view('meals')}else{weeksOverview=null;dashboard()}}
async function openWeekGroceries(start){cancelTransientNavigation();const ok=await hydrateWeek(start);if(ok){weekScreenMode='dashboard';view('groceries')}else{weeksOverview=null;dashboard()}}

async function handleWeekAction(button){
  const action=button?.dataset?.weekAction,start=button?.dataset?.week;
  if(!action||button.disabled)return;
  const originalLabel=button.textContent;
  const waitsForData=['replan-next','view-meals','view-groceries'].includes(action);
  if(waitsForData){button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='opening…'}
  try{
    if(action==='plan-next')return startNextWeekPlanning(false);
    if(action==='plan-current')return startNextWeekPlanning(false,currentWeekStart());
    if(action==='replan-next')return await startNextWeekPlanning(true);
    if(action==='view-meals')return await openWeekMeals(start);
    if(action==='view-groceries')return await openWeekGroceries(start);
    if(action==='edit-profile'){cancelTransientNavigation();weekScreenMode='dashboard';return profile()}
  }finally{
    if(waitsForData&&button.isConnected){button.disabled=false;button.removeAttribute('aria-busy');button.textContent=originalLabel}
  }
}

// Dashboard content is replaced wholesale on every render. A single delegated handler
// on the stable #app root survives those replacements and avoids losing navigation
// when auth/startup work causes an additional render after the dashboard first appears.
function wireWeekActions(){
  if(app.dataset.weekActionsWired==='true')return;
  app.dataset.weekActionsWired='true';
  app.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-week-action]');
    if(!button||!app.contains(button))return;
    event.preventDefault();
    handleWeekAction(button).catch?.(error=>{console.error('mealz week navigation failed',error)});
  });
}

async function dashboard(){weekScreenMode='dashboard';selectedWeekStart=null;wireWeekActions();if(weeksOverview){renderDashboard(weeksOverview);return}app.innerHTML='<h1>your weeks</h1><p class=subtle>mealz weeks run Monday through Sunday.</p><div class="dashboard-loading" role="status" aria-live="polite"><span class="sr-only">loading your meal plans…</span><div class="skeleton-line skeleton-title"></div><div class="skeleton-card"></div><div class="skeleton-line"></div><div class="skeleton-card"></div></div>';const o=await loadWeeksOverview();renderDashboard(o)}
function renderDashboard(o){
  const next=o?.next,current=o?.current,past=o?.past||[];
  const shopping=[{label:'groceries',action:'view-groceries'},{label:'meals',action:'view-meals'}];
  const nextCard=weekCard('next week',next,{start:nextWeekStart(),actions:next?[...shopping,{label:'replan',action:'replan-next'}]:[{label:'plan next week',action:'plan-next'}],emptyText:'not planned yet. fresh ideas arrive on Friday, or start now.'});
  const currentCard=weekCard('this week',current,{start:currentWeekStart(),actions:current?shopping:[{label:'plan this week',action:'plan-current'}],emptyText:'no saved meal plan for this Monday–Sunday week yet.'});
  const pastSection=`<section class=week-section><div class=week-section-heading><h3>past weeks</h3><span class=small>${past.length?`${past.length} recent`:'no history yet'}</span></div>${past.length?past.map(w=>weekCard('',w,{actions:[{label:'meals',action:'view-meals'},{label:'groceries',action:'view-groceries'}],compact:true})).join(''):'<div class="card empty-history"><p>past weeks will collect here as you use mealz.</p></div>'}</section>`;
  app.innerHTML=`<h1>your weeks</h1>${cloudNote()}<div class=week-cards>${nextWeekFirst()?nextCard+currentCard:currentCard+nextCard}</div>${profileCard()}${pastSection}`;
  scheduleDashboardPrefetch(o);
}

planningWeekStart=function(){return selectedWeekStart||nextWeekStart()};
plan=function(){cancelGeneration();if(weekScreenMode==='editor'){basePlanEditor();addEditorBack();return}return dashboard()};
profile=function(){cancelGeneration();baseProfileView();addProfileBack()};
ideaPicker=function(){cancelGeneration();baseIdeaPicker();addWeekContext()};
meals=function(){cancelGeneration();activeSwapEpoch=null;baseMealsView();addWeekContext()};
groceries=function(){cancelGeneration();activeSwapEpoch=null;baseGroceriesView();addWeekContext()};
recipe=function(id){cancelGeneration();baseRecipeView(id);if(selectedWeekStart){const back=app.querySelector('#back');if(back)back.textContent='← Meals';addWeekContext()}};
buildSelectedWeek=async function(){const result=await baseBuildSelectedWeek();addWeekContext();return result};
swapMeal=async function(id){
  const epoch=++navigationEpoch;
  activeSwapEpoch=epoch;
  const pending=baseSwapMeal(id);
  // The loading state already has a Back control. The week context provides a direct
  // dashboard escape, and showSwapChoices is guarded so a canceled request cannot
  // unexpectedly pull the user forward again when the response arrives.
  addWeekContext();
  const result=await pending;
  if(activeSwapEpoch===epoch)addWeekContext();
  return result;
};
showSwapChoices=function(original,alts){if(activeSwapEpoch==null)return;baseShowSwapChoices(original,alts);addWeekContext()};
syncPlan=async function(weekStart=planningWeekStart(),retryPayload=null){const result=await baseSyncPlan(weekStart,retryPayload);if(result?.ignored)return result;weeksOverview=null;weekCache.delete(weekStart);cacheCurrentState(weekStart);return result};

app.addEventListener('click',async event=>{
  const button=event.target.closest('[data-save-action]');
  if(!button||button.disabled)return;
  const scope=storageKey,selection=planningWeekStart(),draft=s.conflictedDraft||s.pendingPlanSave;
  const start=draft?.weekStart||s.viewWeekStart||planningWeekStart();
  button.disabled=true;button.setAttribute('aria-busy','true');
  try{
    if(button.dataset.saveAction==='reload'){
      const data=await apiJson(`/api/plan?week_start=${encodeURIComponent(start)}`);
      if(storageKey!==scope||planningWeekStart()!==selection)return;
      if(!data.plan)throw new Error('There is no saved week to reload yet.');
      applyWeekData(start,data);weekCache.set(start,data);weeksOverview=null;
      if(s.conflictedDraft){s.conflictedDraft.reviewReady=true;s.pendingPlanSave=null}
      save();view('meals');
    }else if(button.dataset.saveAction==='review'&&draft){
      selectedWeekStart=start;s.viewWeekStart=start;s.meals=sortMealsByDay(draft.payload.meals);s.days=draft.payload.days;s.useUp=draft.payload.useUp;s.notes=draft.payload.notes;
      s.pendingPlanSave={...draft,expectedRevision:s.weekRevisions?.[start]||0,requestKey:crypto.randomUUID()};s.conflictedDraft=null;s.syncError=null;save();view('meals');
    }else if(button.dataset.saveAction==='retry'&&draft){
      selectedWeekStart=start;s.viewWeekStart=start;
      const result=await syncPlan(start,draft.payload);if(!result?.ignored)view('meals');
    }
  }catch(error){if(storageKey===scope){s.syncError=friendlyClientError(error.message);save();view('meals')}}
  finally{if(button.isConnected){button.disabled=false;button.removeAttribute('aria-busy')}}
});

// The wordmark is a persistent escape hatch back to the week dashboard on every screen.
const brandHome=document.querySelector('.brand');
if(brandHome){
  brandHome.setAttribute('role','button');
  brandHome.setAttribute('tabindex','0');
  brandHome.setAttribute('aria-label','mealz — go to weeks dashboard');
  brandHome.setAttribute('title','go to weeks dashboard');
  brandHome.onclick=backToWeeks;
  brandHome.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();backToWeeks()}};
}
