// @ts-nocheck -- Ordered browser globals are intentionally deferred to the client architecture phase.
// Saved grocery rows are authoritative; recipe ingredients remain recipe-facing data.
(()=>{
  const shopping=globalThis.MealzShopping;
  if(!shopping)return;
  const CATEGORIES=['Produce','Meat & Seafood','Dairy & Eggs','Frozen','Bakery','Pantry','Other'];
  let editingId=null,showAdd=false,groceryUiError='',staplesWeek=null,staplesOpen=false,editMode=false;
  // A delete waits behind the Undo toast and is only sent once the toast closes, so Undo never needs a server restore.
  let toast=null,toastTimer=null;
  const pending=new Set(),hiddenKeys=new Set();

  function itemKey(item){return String(item.id||item.key||item.source_key||groceryKey(item))}
  // Rows saved before the recipe-only rules (water, salt, pepper) are hidden without a rebuild; manual rows always show.
  function currentItems(){return groceryData().filter(item=>!item.deleted&&!hiddenKeys.has(itemKey(item))&&(item.source==='manual'||!shopping.isRecipeOnly(item.name))).map(item=>({...item,key:itemKey(item),shoppingCategory:shopping.shoppingCategory(item.category),sundry:shopping.isSundry(item.name)}))}
  function formFields(item={}){
    const quantity=item.quantity==null?'':item.quantity;
    return `<div class=grocery-form-grid><label>item<input name=name required maxlength=120 value="${esc(item.name||'')}" placeholder="e.g. limes"></label><label>quantity<input name=quantity inputmode=decimal type=number min=0 max=100000 step=any value="${esc(quantity)}" placeholder="optional"></label><label>unit<input name=unit maxlength=40 value="${esc(item.unit||'')}" placeholder="e.g. bags"></label><label>section<select name=category>${CATEGORIES.map(category=>`<option ${category===(item.category||'Produce')?'selected':''}>${esc(category)}</option>`).join('')}</select></label></div>`;
  }
  // An added staple goes back to the staples section instead of being deleted.
  function returnsToStaples(item){return !!item&&item.sundry&&item.source!=='manual'}
  function groceryForm({item=null}={}){
    const action=item?'save changes':'add item';
    const removeLabel=returnsToStaples(item)?'back to staples':'delete';
    const remove=item?`<button class="grocery-delete-button" type=button data-grocery-action=delete aria-label="${esc(removeLabel)} ${esc(item.name)}">${removeLabel}</button>`:'';
    return `<form class="grocery-form ${item?'grocery-edit-form':'grocery-add-form'}" data-id="${esc(item?.id||'')}" ${item?`data-key="${esc(encodeURIComponent(item.key))}"`:''}>${formFields(item||{})}<div class=grocery-form-actions><button class=primary type=submit>${action}</button><button class=secondary type=button data-grocery-action=cancel>cancel</button></div>${remove}</form>`;
  }
  function row(item){
    if(editingId&&item.id===editingId)return groceryForm({item});
    const busy=pending.has(item.key),label=shopping.displayLabel?shopping.displayLabel(item):fmt(item),tag=item.sundry?'<span class=grocery-tag>staple</span>':'';
    const attrs=editMode
      ?`data-grocery-action=edit aria-label="edit ${esc(label)}"`
      :`data-grocery-action=toggle role=checkbox aria-checked="${item.checked?'true':'false'}" aria-label="${esc(label)}"`;
    return `<button type=button class="grocery-item grocery-row ${item.checked?'checked':''} ${editMode?'grocery-row--edit':''}" data-key="${esc(encodeURIComponent(item.key))}" ${attrs} ${busy?'disabled':''}><span class=grocery-box aria-hidden=true></span><span class=grocery-name>${esc(label)}</span>${tag}${editMode?'<span class=grocery-chevron aria-hidden=true>›</span>':''}</button>`;
  }
  function stapleRow(item){
    const busy=pending.has(item.key);
    return `<div class="grocery-staple" data-key="${esc(encodeURIComponent(item.key))}"><span class=grocery-name>${esc(shopping.shoppingName?shopping.shoppingName(item.name):item.name)}</span><button type=button class=grocery-add-staple data-grocery-action=add-staple aria-label="add ${esc(item.name)} to the list" ${busy?'disabled':''}>+ add</button></div>`;
  }
  function toastHtml(){
    if(!toast)return '';
    return `<div class=grocery-toast role=status><span>${esc(toast.message)}</span><button type=button data-grocery-action=undo>undo</button></div>`;
  }
  function render(animateKey){
    const before={};
    if(animateKey&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)document.querySelectorAll('.grocery-item[data-key]').forEach(el=>before[el.dataset.key]=el.getBoundingClientRect().top);
    if(!s.meals.length&&!s.planId){app.innerHTML='<h1>grocery list</h1><div class="status status--info">generate a plan first.</div>';return}
    const items=currentItems(),onList=items.filter(item=>!item.sundry||item.needed_this_week||item.source==='manual'),staples=items.filter(item=>!onList.includes(item));
    const week=s.viewWeekStart||s.planId||'local';
    if(staplesWeek!==week){staplesWeek=week;staplesOpen=false;editMode=false;editingId=null}
    const toBuy=onList.filter(item=>!item.checked).length;
    const categories=shopping.SHOPPING_CATEGORY_ORDER.filter(category=>onList.some(item=>item.shoppingCategory===category));
    const staplesSection=staples.length?`<section class="category grocery-staples"><button type=button class=grocery-staples-toggle data-grocery-action=toggle-staples aria-expanded="${staplesOpen}"><span><span class=grocery-staples-title>staples this week</span><span class=grocery-summary-count>${staples.length} used in recipes · probably at home</span></span><span class=grocery-staples-hint>${staplesOpen?'hide':'show'}</span></button>${staplesOpen?`<p class="small grocery-staples-note">add only what you're low on. it moves into its aisle with a staple tag.</p>${staples.sort((a,b)=>a.name.localeCompare(b.name)).map(stapleRow).join('')}`:''}</section>`:'';
    app.innerHTML=`<h1 class=sr-only>grocery list</h1><div class=grocery-toolbar><p class=grocery-count>${onList.length?`<strong>${toBuy} to buy</strong><span> · ${onList.length-toBuy} in cart</span>`:'<strong>nothing to buy yet</strong>'}</p><div class=grocery-toolbar-actions><button class="secondary ${editMode?'grocery-edit-on':''}" type=button data-grocery-action=edit-mode aria-pressed="${editMode}">${editMode?'done':'edit'}</button><button class="primary" type=button data-grocery-action=show-add aria-expanded="${showAdd}">${showAdd?'close':'+ add'}</button></div></div>${cloudNote()}${groceryUiError?`<div class="status status--error">${esc(groceryUiError)}</div>`:''}${editMode?'<p class="small grocery-edit-hint">tap an item to change or delete it.</p>':''}${showAdd?groceryForm():''}${categories.map(category=>{const rows=onList.filter(item=>item.shoppingCategory===category).sort((a,b)=>(a.checked?1:0)-(b.checked?1:0)||a.name.localeCompare(b.name));return `<section class=category><h3>${esc(category)}</h3>${rows.map(row).join('')}</section>`}).join('')}${onList.length?'':'<div class="status status--info">nothing to buy yet. add an item, or add a staple below.</div>'}${staplesSection}${toastHtml()}`;
    wire();
    if(globalThis.MealzChrome?.groceries)globalThis.MealzChrome.groceries();else if(typeof addWeekContext==='function')addWeekContext();
    if(animateKey&&Object.keys(before).length)requestAnimationFrame(()=>{
      document.querySelectorAll('.grocery-item[data-key]').forEach(el=>{const old=before[el.dataset.key];if(old==null)return;const delta=old-el.getBoundingClientRect().top;if(Math.abs(delta)>1)el.animate([{transform:`translateY(${delta}px)`},{transform:'translateY(0)'}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'})});
    });
  }
  function localizeDerivedItems(){
    if(s.planId||s.groceryItems?.length)return;
    s.groceryItems=currentItems().map((item,index)=>({...item,id:`local-generated-${index}`,checked:!!item.checked,source:'generated',user_modified:false,deleted:false}));
  }
  function formPayload(form){
    const data=new FormData(form),raw=data.get('quantity');
    return {name:String(data.get('name')||'').trim(),quantity:raw===''?null:Number(raw),unit:String(data.get('unit')||'').trim()||null,category:String(data.get('category')||'Other')};
  }
  let mutationQueue=Promise.resolve();
  // A delete names its week and item explicitly, so it is still sent after the
  // person moves to another week (keepalive lets it finish if the app closes).
  async function mutate(method,payload,{evenIfMoved=false,plan=s.planId,week=s.viewWeekStart||planningWeekStart()}={}){
    const scope=storageKey,planId=plan,start=week;
    const task=mutationQueue.then(async()=>{
      if(storageKey!==scope||(!evenIfMoved&&s.planId!==planId))return {ignored:true};
      const result=await apiJson('/api/plan',{method,keepalive:evenIfMoved,headers:{'Content-Type':'application/json'},body:JSON.stringify({planId,expectedRevision:s.weekRevisions?.[start],...payload})});
      if(storageKey!==scope)return {ignored:true};
      rememberWeekRevision(start,result);
      if(s.planId!==planId)return evenIfMoved?{...result,moved:true,start}:{ignored:true};
      return result;
    }).catch(error=>{if(storageKey!==scope||(!evenIfMoved&&s.planId!==planId))return {ignored:true};throw error});
    mutationQueue=task.catch(()=>{});return task;
  }
  async function toggle(item,checked){
    if(pending.has(item.key))return;
    if((DEV||!s.planId)&&!item.id){const key=item.key;localizeDerivedItems();item=currentItems().find(row=>row.source_key===key||row.key===key)||item}
    pending.add(item.key);
    const index=(s.groceryItems||[]).findIndex(row=>row.id===item.id);
    const before=index>=0?!!s.groceryItems[index].checked:!!item.checked,planId=s.planId,scope=storageKey;
    if(index>=0)s.groceryItems[index].checked=checked;
    item.checked=checked;s.checked[item.key]=checked;save();render(item.key);
    try{
      if(!DEV&&s.planId&&item.id){const result=await mutate('PATCH',{action:'toggle',itemId:item.id,checked});if(result.ignored)return;if(storageKey===scope&&s.planId===planId&&index>=0&&result.item)s.groceryItems[index]=result.item}
      if(storageKey===scope&&s.planId===planId)s.syncError=null;
    }catch(error){if(storageKey===scope&&s.planId===planId){if(index>=0)s.groceryItems[index].checked=before;s.checked[item.key]=before;s.syncError=friendlyClientError(error.message)}}
    finally{pending.delete(item.key);if(storageKey===scope&&s.planId===planId){save();if(app.querySelector('.grocery-toolbar'))render()}}
  }
  async function setNeeded(item,needed){
    if(pending.has(item.key))return;
    if((DEV||!s.planId)&&!item.id){const key=item.key;localizeDerivedItems();item=currentItems().find(row=>row.source_key===key||row.key===key)||item}
    pending.add(item.key);
    const index=(s.groceryItems||[]).findIndex(row=>row.id===item.id),planId=s.planId,scope=storageKey;
    const before=index>=0?{...s.groceryItems[index]}:{...item};
    if(index>=0){s.groceryItems[index].needed_this_week=needed;if(!needed)s.groceryItems[index].checked=false}
    if(!needed)s.checked[item.key]=false;
    save();render();
    try{
      if(!DEV&&s.planId&&item.id){const result=await mutate('PATCH',{action:'set_needed',itemId:item.id,needed});if(result.ignored)return;if(storageKey===scope&&s.planId===planId&&index>=0&&result.item)s.groceryItems[index]=result.item}
      if(storageKey===scope&&s.planId===planId)s.syncError=null;
    }catch(error){if(storageKey===scope&&s.planId===planId){if(index>=0)s.groceryItems[index]=before;s.checked[item.key]=!!before.checked;s.syncError=friendlyClientError(error.message)}}
    finally{pending.delete(item.key);if(storageKey===scope&&s.planId===planId){save();if(app.querySelector('.grocery-toolbar'))render()}}
  }
  async function submit(form){
    const values=formPayload(form),id=form.dataset.id,scope=storageKey;
    groceryUiError='';
    try{
      if(DEV||!s.planId){
        localizeDerivedItems();
        if(id){const index=s.groceryItems.findIndex(item=>item.id===id);if(index>=0)s.groceryItems[index]={...s.groceryItems[index],...values,user_modified:true}}
        else s.groceryItems.push({...values,id:`local-manual-${Date.now()}`,checked:false,needed_this_week:shopping.isSundry(values.name),source:'manual',source_key:null,user_modified:true,deleted:false});
      }else if(id){
        const result=await mutate('PATCH',{itemId:id,...values});if(result.ignored||storageKey!==scope)return;const index=s.groceryItems.findIndex(item=>item.id===id);if(index>=0)s.groceryItems[index]=result.item;
      }else{
        const result=await mutate('PUT',values);if(result.ignored||storageKey!==scope)return;s.groceryItems.push(result.item);
      }
      editingId=null;showAdd=false;s.syncError=null;save();render();
    }catch(error){if(storageKey!==scope)return;groceryUiError=friendlyClientError(error.message);render()}
  }
  function clearToast(){if(toastTimer)clearTimeout(toastTimer);toastTimer=null;toast=null}
  function showToast(next){
    if(toast?.commit)toast.commit();
    clearToast();toast=next;
    toastTimer=setTimeout(()=>{const closing=toast;clearToast();if(closing?.commit)closing.commit();if(app.querySelector('.grocery-toolbar'))render()},5000);
  }
  // Send a waiting delete right away, for example when the person leaves the grocery screen.
  function flushPendingDelete(){if(toast?.commit){const closing=toast;clearToast();closing.commit()}}
  async function commitDelete(item,scope,planId,start){
    try{
      if(!DEV&&planId&&item.id){
        const result=await mutate('DELETE',{itemId:item.id},{evenIfMoved:true,plan:planId,week:start});if(result.ignored||storageKey!==scope)return;
        // The week cache keeps its own list; drop the row there too so it does not come back.
        const cached=typeof weekCache!=='undefined'&&weekCache.get(start);if(cached?.groceryItems)cached.groceryItems=cached.groceryItems.filter(row=>row.id!==item.id);
        if(result.moved)return;
      }
      if(storageKey!==scope)return;
      s.groceryItems=(s.groceryItems||[]).filter(row=>row.id!==item.id);delete s.checked[item.key];s.syncError=null;save();
    }catch(error){if(storageKey!==scope)return;groceryUiError=friendlyClientError(error.message)}
    finally{hiddenKeys.delete(item.key);if(storageKey===scope&&app.querySelector('.grocery-toolbar'))render()}
  }
  function remove(item){
    const scope=storageKey,planId=s.planId,start=s.viewWeekStart||planningWeekStart();
    groceryUiError='';
    if((DEV||!s.planId)&&!item.id){const key=item.key;localizeDerivedItems();item=currentItems().find(row=>row.source_key===key||row.key===key)||item}
    editingId=null;
    if(returnsToStaples(item)){
      setNeeded(item,false);
      showToast({message:`${item.name} moved back to staples`,undo:()=>{const again=currentItems().find(row=>row.key===item.key);if(again)setNeeded(again,true)}});
      render();return;
    }
    hiddenKeys.add(item.key);
    showToast({message:`deleted ${item.name}`,undo:()=>hiddenKeys.delete(item.key),commit:()=>commitDelete(item,scope,planId,start)});
    render();
  }
  function findItem(control){const container=control.closest('[data-key]'),key=container?decodeURIComponent(container.dataset.key):'';return currentItems().find(row=>row.key===key)}
  function wire(){
    app.querySelectorAll('[data-grocery-action]').forEach(control=>{
      const action=control.dataset.groceryAction;
      if(action==='show-add')control.onclick=()=>{showAdd=!showAdd;editingId=null;groceryUiError='';render()};
      if(action==='cancel')control.onclick=()=>{showAdd=false;editingId=null;groceryUiError='';render()};
      if(action==='edit-mode')control.onclick=()=>{editMode=!editMode;editingId=null;showAdd=false;groceryUiError='';render()};
      if(action==='toggle-staples')control.onclick=()=>{staplesOpen=!staplesOpen;render()};
      if(action==='undo')control.onclick=()=>{const closing=toast;clearToast();if(closing?.undo)closing.undo();render()};
      if(['toggle','add-staple','edit','delete'].includes(action)){
        control.onclick=event=>{
          let item=findItem(control);if(!item)return;
          if(action==='toggle')toggle(item,!item.checked);
          if(action==='add-staple')setNeeded(item,true);
          if(action==='edit'){if((DEV||!s.planId)&&!item.id){const key=item.key;localizeDerivedItems();item=currentItems().find(row=>row.source_key===key||row.key===key)||item}editingId=item.id;showAdd=false;groceryUiError='';render()}
          if(action==='delete'){event.preventDefault();remove(item)}
        };
      }
    });
    app.querySelectorAll('.grocery-form').forEach(form=>form.onsubmit=event=>{event.preventDefault();submit(form)});
  }

  const baseGroceryData=groceryData;
  groceryData=function(){return baseGroceryData()};
  groceries=function(animateKey){return render(animateKey)};
  // Leaving the grocery screen sends any delete that is still waiting behind its Undo toast.
  if(typeof view==='function'){const baseView=view;view=function(v){if(v!=='groceries')flushPendingDelete();return baseView(v)}}
  window.addEventListener('pagehide',flushPendingDelete);
  // iOS often skips pagehide when an app is swiped away; hidden fires first.
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushPendingDelete()});
  globalThis.MealzGroceryFlush=flushPendingDelete;
})();
