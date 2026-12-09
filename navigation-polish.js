// @ts-nocheck -- Ordered browser globals are intentionally deferred to the client architecture phase.
// Directory-style navigation keeps week hierarchy visible while preserving flexible paths.
(()=>{
  function crumbButton(label,onClick){const b=document.createElement('button');b.type='button';b.className='breadcrumb-link';b.textContent=label;b.onclick=onClick;return b}
  function crumbText(label,kind='current'){const s=document.createElement('span');s.className=kind==='context'?'breadcrumb-context':'breadcrumb-current';s.textContent=label;return s}
  function sep(){const s=document.createElement('span');s.className='breadcrumb-sep';s.textContent='/';s.setAttribute('aria-hidden','true');return s}
  function installCrumbs(parts,{switchTo=null}={}){
    app.querySelector('.week-context')?.remove();app.querySelector('.week-bar')?.remove();app.querySelector('.breadcrumb-shell')?.remove();app.querySelector('.breadcrumb-row')?.remove();app.querySelector('.breadcrumb-nav')?.remove();
    const h1=app.querySelector('h1');if(!h1)return;
    const shell=document.createElement('div');shell.className='breadcrumb-shell';
    const row=document.createElement('div');row.className='breadcrumb-row';
    const nav=document.createElement('nav');nav.className='breadcrumb-nav';nav.setAttribute('aria-label','breadcrumb');
    parts.forEach((part,i)=>{if(i)nav.appendChild(sep());if(part.action)nav.appendChild(crumbButton(part.label,part.action));else nav.appendChild(crumbText(part.label,part.kind||(i===parts.length-1?'current':'context')))});
    row.appendChild(nav);
    if(switchTo){const button=document.createElement('button');button.type='button';button.className='secondary week-view-switch';button.textContent=switchTo.label;button.setAttribute('aria-label',switchTo.ariaLabel||`Switch to ${switchTo.label}`);button.onclick=switchTo.action;row.appendChild(button)}
    shell.appendChild(row);h1.before(shell);
  }
  // Meals and groceries share one compact week bar: back to weeks, the week's
  // dates, and a meals | groceries switch. It replaces breadcrumbs + a switch
  // button so the list starts higher on a phone.
  function installWeekBar(current){
    app.querySelector('.week-context')?.remove();app.querySelector('.breadcrumb-shell')?.remove();app.querySelector('.week-bar')?.remove();
    const h1=app.querySelector('h1');if(!h1)return;
    const start=selectedWeekStart;
    const bar=document.createElement('nav');bar.className='week-bar';bar.setAttribute('aria-label','week');
    const back=document.createElement('button');back.type='button';back.className='week-bar-back';back.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span>weeks</span>';back.setAttribute('aria-label','back to weeks');back.onclick=backToWeeks;
    const label=document.createElement('span');label.className='week-bar-label';label.textContent=start?weekLabel(start):'this week';if(start)label.title=weekKind(start);
    const group=document.createElement('div');group.className='week-switch';group.setAttribute('role','group');group.setAttribute('aria-label',`${start?weekKind(start):'this week'}: meals or groceries`);
    for(const name of ['meals','groceries']){
      const b=document.createElement('button');b.type='button';b.textContent=name;b.dataset.weekView=name;
      const on=name===current;b.setAttribute('aria-pressed',String(on));if(on)b.className='active';else b.onclick=()=>name==='meals'?meals():groceries();
      group.appendChild(b);
    }
    bar.append(back,label,group);h1.before(bar);
  }
  function weekParts(section,{sectionAction=null}={}){if(!selectedWeekStart)return [{label:'weeks',action:backToWeeks},{label:section,action:sectionAction||null}];return [{label:'weeks',action:backToWeeks},{label:weekKind(selectedWeekStart),kind:'context'},{label:section,action:sectionAction||null}]}
  function planningParts(current){return [{label:'weeks',action:backToWeeks},{label:weekKind(selectedWeekStart||nextWeekStart()),kind:'context'},{label:'plan',action:current==='Plan'?null:plan},{label:current}]}

  const basePlan=plan;plan=function(){const result=basePlan();if(weekScreenMode==='editor'){installCrumbs([{label:'weeks',action:backToWeeks},{label:weekKind(selectedWeekStart||nextWeekStart()),kind:'context'},{label:'plan'}]);const h1=app.querySelector('h1');if(h1)h1.textContent=`plan ${weekKind(selectedWeekStart||nextWeekStart())}`};return result};
  const baseProfile=profile;profile=function(){const fromEditor=weekScreenMode==='editor';const result=baseProfile();installCrumbs(fromEditor?planningParts('profile'):[{label:'weeks',action:backToWeeks},{label:'profile'}]);return result};
  const baseIdeas=ideaPicker;ideaPicker=function(){const result=baseIdeas();installCrumbs(planningParts('meal ideas'));return result};
  const baseMeals=meals;meals=function(){const result=baseMeals();installWeekBar('meals');return result};
  // Screens that re-render themselves (the grocery list after a tap) install the
  // same breadcrumbs through this hook instead of an older header style.
  globalThis.MealzChrome={groceries:()=>installWeekBar('groceries')};
  const baseGroceries=groceries;groceries=function(animateKey){const result=baseGroceries(animateKey);installWeekBar('groceries');return result};
  const baseRecipe=recipe;recipe=function(id){const result=baseRecipe(id);app.querySelector('#back')?.remove();installCrumbs([...weekParts('meals',{sectionAction:()=>meals()}),{label:'recipe'}]);return result};
  const baseSwap=swapMeal;swapMeal=function(id){const pending=baseSwap(id);installCrumbs([...weekParts('meals',{sectionAction:()=>meals()}),{label:'swap'}]);return pending};
  const baseChoices=showSwapChoices;showSwapChoices=function(original,alts){
    // weeks.js cancels activeSwapEpoch when the user leaves the swap flow. Respect that
    // cancellation here too, otherwise a late AI response can repaint stale Swap crumbs
    // over the Weeks dashboard after the user has already navigated away.
    if(activeSwapEpoch==null)return;
    const result=baseChoices(original,alts);
    if(activeSwapEpoch==null||!selectedWeekStart)return result;
    installCrumbs([...weekParts('meals',{sectionAction:()=>meals()}),{label:'swap'}]);
    return result;
  };
})();
