import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const weeks=readFileSync(new URL('../weeks.js',import.meta.url),'utf8');
const navigationPolish=readFileSync(new URL('../navigation-polish.js',import.meta.url),'utf8');
const polish=readFileSync(new URL('../polish.css',import.meta.url),'utf8');
const styles=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const foundation=readFileSync(new URL('../client-foundation.js',import.meta.url),'utf8');

test('week navigation sets context before using already-hydrated data',()=>{
  const hydrate=weeks.slice(weeks.indexOf('async function hydrateWeek'),weeks.indexOf('function cancelTransientNavigation'));
  assert.match(hydrate,/selectedWeekStart=start/);
  assert.ok(hydrate.indexOf('selectedWeekStart=start')<hydrate.indexOf('s.viewWeekStart===start'));
});

test('dashboard actions use one delegated handler that survives child rerenders',()=>{
  assert.match(weeks,/app\.addEventListener\('click'/);
  assert.match(weeks,/closest\?\.\('\[data-week-action\]'\)/);
  assert.match(weeks,/app\.dataset\.weekActionsWired==='true'/);
  assert.match(weeks,/handleWeekAction\(button\)/);
  assert.doesNotMatch(weeks,/querySelectorAll\('\[data-week-action\]'\)\.forEach\(b=>b\.onclick/);
});

test('all durable sub-screens have a route back toward Weeks',()=>{
  assert.match(weeks,/profile=function\(\)\{cancelGeneration\(\);baseProfileView\(\);addProfileBack\(\)\}/);
  assert.match(weeks,/ideaPicker=function\(\)\{cancelGeneration\(\);baseIdeaPicker\(\);addWeekContext\(\)\}/);
  assert.match(weeks,/meals=function\(\)\{cancelGeneration\(\);activeSwapEpoch=null;baseMealsView\(\);addWeekContext\(\)\}/);
  assert.match(weeks,/groceries=function\(\)\{cancelGeneration\(\);activeSwapEpoch=null;baseGroceriesView\(\);addWeekContext\(\)\}/);
  assert.match(weeks,/recipe=function\(id\).*addWeekContext\(\)/);
});

test('meals and groceries share one week bar with a reciprocal switch',()=>{
  assert.match(navigationPolish,/for\(const name of \['meals','groceries'\]\)/);
  assert.match(navigationPolish,/name==='meals'\?meals\(\):groceries\(\)/);
  assert.match(navigationPolish,/installWeekBar\('meals'\)/);
  assert.match(navigationPolish,/installWeekBar\('groceries'\)/);
  assert.match(navigationPolish,/groceries:\(\)=>installWeekBar\('groceries'\)/,'grocery re-renders keep the same bar');
});

test('recipe screen relies on interactive hierarchy instead of a redundant back button',()=>{
  assert.match(navigationPolish,/app\.querySelector\('#back'\)\?\.remove\(\)/);
  assert.match(navigationPolish,/weekParts\('meals',\{sectionAction:\(\)=>meals\(\)\}\)/);
  assert.doesNotMatch(navigationPolish,/Back to meals/);
});

test('non-page breadcrumb context is visually distinct from links and current page',()=>{
  assert.match(navigationPolish,/kind:'context'/);
  assert.match(polish,/\.breadcrumb-context\{/);
  assert.match(polish,/\.breadcrumb-current\{/);
  assert.match(polish,/\.breadcrumb-link\{/);
});

test('meal ideas preserve Plan as an interactive parent in the hierarchy',()=>{
  assert.match(navigationPolish,/planningParts\('meal ideas'\)/);
  assert.match(navigationPolish,/\{label:'plan',action:current==='Plan'\?null:plan\}/);
});

test('cancelled swap requests cannot navigate forward or repaint stale breadcrumbs later',()=>{
  assert.match(weeks,/activeSwapEpoch=null/);
  assert.match(weeks,/showSwapChoices=function\(original,alts\)\{if\(activeSwapEpoch==null\)return;/);
  assert.match(navigationPolish,/showSwapChoices=function\(original,alts\)\{[\s\S]*if\(activeSwapEpoch==null\)return;/);
  assert.match(navigationPolish,/if\(activeSwapEpoch==null\|\|!selectedWeekStart\)return result/);
});

test('interactive buttons expose the expected pointer cursor',()=>{
  assert.match(styles,/button:not\(:disabled\)\{cursor:pointer\}/);
  assert.match(styles,/button:disabled\{[^}]*cursor:not-allowed/);
});

test('the wordmark remains a persistent dashboard escape hatch',()=>{
  assert.match(weeks,/aria-label','mealz — go to weeks dashboard'/);
  assert.match(weeks,/brandHome\.onclick=backToWeeks/);
});

test('legacy bottom navigation stays removed',()=>{assert.doesNotMatch(index,/class="bottom-nav"/)});


test('week data loading is coalesced and likely weeks are prefetched while idle',()=>{
  assert.match(weeks,/weeksOverviewPromise/);
  assert.match(weeks,/weekLoadPromises=new Map\(\)/);
  assert.match(weeks,/if\(weeksOverviewPromise&&!force\)return weeksOverviewPromise/);
  assert.match(weeks,/weekLoadPromises\.get\(start\)/);
  assert.match(weeks,/requestIdleCallback/);
  assert.match(weeks,/scheduleDashboardPrefetch\(o\)/);
});

test('week actions expose busy feedback while data is loading',()=>{
  assert.match(weeks,/button\.setAttribute\('aria-busy','true'\)/);
  assert.match(weeks,/button\.textContent='opening…'/);
  assert.match(weeks,/button\.disabled=true/);
});

test('dashboard loading state preserves page structure instead of showing a blank screen',()=>{
  assert.match(weeks,/dashboard-loading/);
  assert.match(styles,/\.skeleton-card\{/);
  assert.match(styles,/prefers-reduced-motion/);
});


test('scroll reset keys include week context while preserving same-screen rerenders',()=>{
  assert.match(foundation,/currentScreenKey/);
  assert.match(foundation,/selectedWeekStart/);
  assert.match(foundation,/weekScreenMode/);
  assert.match(foundation,/breadcrumb-current/);
  assert.match(foundation,/key===lastScreenKey/);
});

test('prefetch failure cannot replace navigation loading state',()=>{
  assert.match(weeks,/weekPrefetchPromises=new Map\(\)/);
  assert.match(weeks,/await weekPrefetchPromises\.get\(start\)/);
  assert.match(weeks,/if\(weekCache\.has\(start\)\)return applyWeekData/);
  assert.match(weeks,/let pending=!force\?weekLoadPromises\.get\(start\):null/);
});
