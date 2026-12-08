// @ts-nocheck -- Ordered browser globals are intentionally deferred to the client architecture phase.
// Browser history for each screen, so the phone's Back gesture moves between
// Mealz screens instead of leaving the app. URLs stay the same: auth recovery
// links use the address bar, and a reload always opens the weeks dashboard.
(()=>{
  let restoring=false;
  const same=(a,b)=>a&&b&&a.screen===b.screen&&(a.week||null)===(b.week||null)&&(a.arg||null)===(b.arg||null);
  function record(screen,{week=null,arg=null,replace=false}={}){
    if(restoring)return;
    if(screen!=='groceries')globalThis.MealzGroceryFlush?.();
    const next={mealz:true,screen,week,arg};
    const current=history.state;
    if(same(current,next))return;
    // The first screen, and a fresh week replacing its idea picker, take over the current entry.
    if(replace||!current?.mealz)history.replaceState(next,'');
    else history.pushState(next,'');
  }
  const wrap=(name,screen,details=()=>({}))=>{
    const base=globalThis[name];if(typeof base!=='function')return;
    globalThis[name]=function(...args){
      const result=base.apply(this,args);
      const settle=()=>{if(app.querySelector('h1'))record(screen,details(...args))};
      if(result&&typeof result.then==='function')result.then(settle,()=>{});else settle();
      return result;
    };
  };
  const weekOf=()=>({week:selectedWeekStart||s.viewWeekStart||null});
  wrap('dashboard','weeks');
  wrap('meals','meals',()=>({...weekOf(),replace:history.state?.screen==='ideas'}));
  wrap('groceries','groceries',weekOf);
  wrap('recipe','recipe',id=>({...weekOf(),arg:id}));
  wrap('profile','profile');
  wrap('ideaPicker','ideas',weekOf);
  const basePlan=plan;
  plan=function(...args){const result=basePlan.apply(this,args);if(weekScreenMode==='editor')record('plan',weekOf());return result};

  async function openWeek(week){
    if(!week)return false;
    if(selectedWeekStart===week&&s.planId)return true;
    return hydrateWeek(week);
  }
  window.addEventListener('popstate',async event=>{
    const state=event.state;
    restoring=true;
    try{
      globalThis.MealzGroceryFlush?.();
      cancelTransientNavigation();
      if(!state?.mealz||state.screen==='weeks'){backToWeeks();return}
      if(state.screen==='profile'){weekScreenMode='dashboard';profile();return}
      if(state.screen==='plan'||state.screen==='ideas'){
        weekScreenMode='editor';selectedWeekStart=state.week||nextWeekStart();s.viewWeekStart=selectedWeekStart;
        if(state.screen==='ideas'&&(s.ideas||[]).length)ideaPicker();else plan();
        return;
      }
      if(!await openWeek(state.week)){backToWeeks();return}
      weekScreenMode='dashboard';
      if(state.screen==='groceries')groceries();
      else if(state.screen==='recipe'&&s.meals.some(m=>m.id===state.arg))recipe(state.arg);
      else meals();
    }finally{restoring=false}
  });
})();
