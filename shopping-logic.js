(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MealzShopping=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  /** @type {import('./types.js').ShoppingCategory[]} */
  const SHOPPING_CATEGORY_ORDER=['Produce','Meat & Dairy','Pantry','Frozen','Misc'];
  /** @type {Record<string, import('./types.js').ShoppingCategory>} */
  const CATEGORY_MAP={
    'Produce':'Produce',
    'Meat & Seafood':'Meat & Dairy',
    'Dairy & Eggs':'Meat & Dairy',
    'Meat & Dairy':'Meat & Dairy',
    'Bakery':'Pantry',
    'Pantry':'Pantry',
    'Frozen':'Frozen',
    'Other':'Misc',
    'Misc':'Misc'
  };
  const SUNDRIES=new Set([
    'rice','white rice','brown rice','jasmine rice','basmati rice','long-grain rice','long-grain white rice','long-grain brown rice',
    'couscous','regular couscous','pearl couscous','moroccan couscous',
    'olive oil','avocado oil','vegetable oil','canola oil','neutral cooking oil',
    'salt','table salt','kosher salt','sea salt','pepper','black pepper','ground black pepper',
    'garlic powder','onion powder','cumin','ground cumin','paprika','smoked paprika','chili powder',
    'cayenne','cayenne pepper','red pepper flake','oregano','coriander','ground coriander','turmeric','cinnamon',
    'thyme','bay leaf','chili flake','italian seasoning','garlic salt','cooking spray','nonstick cooking spray',
    'sugar','granulated sugar','brown sugar','powdered sugar','flour','all-purpose flour','baking soda','baking powder',
    'vanilla extract','vanilla','honey','cornstarch','butter'
  ]);
  // Spices and herbs whose "dried"/"ground" prefix is just recipe wording, not a different purchase.
  const SPICE_BASES=new Set(['oregano','thyme','basil','rosemary','sage','parsley','dill','cumin','coriander','turmeric','cinnamon',
    'ginger','nutmeg','paprika','cayenne','cayenne pepper','chili powder','garlic powder','onion powder','italian seasoning','bay leaf','clove','allspice','cardamom']);
  // Variant words the recipe engine picks arbitrarily; the shopper buys one form, so they merge.
  const VARIANT_WORDS=new Set(['reduced-fat','low-fat','full-fat','lite','light','fat-free','low-sodium','reduced-sodium','no-salt-added',
    'unsalted','salted','organic','extra-virgin','large','medium','small','extra-large','jumbo','cooked','leftover','day-old','store-bought','homemade']);
  // Items with a known store package: recipe volumes roll up into whole packages.
  // perPackageTsp is the package's volume in teaspoons (1 cup = 48 tsp, 1 fl oz = 6 tsp).
  const PURCHASE_UNITS={
    'coconut milk':{name:'full-fat coconut milk',unit:'can',perPackageTsp:81,aliases:['can','cans']},
    'chicken broth':{name:'chicken broth',unit:'carton',perPackageTsp:192,aliases:['carton','cartons','box','boxes']},
    'vegetable broth':{name:'vegetable broth',unit:'carton',perPackageTsp:192,aliases:['carton','cartons','box','boxes']}
  };
  // Never on the grocery list: water in any form, ice, and salt/pepper in any form. Recipes still show them.
  const SALT_PEPPER_WORDS=new Set(['salt','pepper','black','ground','kosher','sea','table','flaky','coarse','fine','and','to','taste','pinch','of','a','few','dash','season','plus','more','white','peppercorn']);
  const PREPARATION_WORDS=new Set([
    'chopped','diced','minced','sliced','grated','shredded','peeled','seeded',
    'cored','cubed','julienned','crushed','drained','rinsed','thawed','softened',
    'melted','divided','finely','roughly','thinly','coarsely','fresh','freshly'
  ]);
  const UNIT_ALIASES={
    teaspoon:'tsp',teaspoons:'tsp',tsp:'tsp',
    tablespoon:'tbsp',tablespoons:'tbsp',tbsp:'tbsp',tbsps:'tbsp',
    cup:'cup',cups:'cup',
    ounce:'oz',ounces:'oz',oz:'oz',
    pound:'lb',pounds:'lb',lb:'lb',lbs:'lb',
    clove:'clove',cloves:'clove',
    bulb:'bulb',bulbs:'bulb',head:'bulb',heads:'bulb',
    whole:'whole',each:'whole',count:'whole',piece:'whole',pieces:'whole',
    small:'whole',medium:'whole',large:'whole'
  };
  /** @param {unknown} category @returns {import('./types.js').ShoppingCategory} */
  function shoppingCategory(category){return CATEGORY_MAP[String(category||'Other')]||'Misc'}
  /** @param {unknown} category @returns {number} */
  function categoryRank(category){const i=SHOPPING_CATEGORY_ORDER.indexOf(shoppingCategory(category));return i<0?SHOPPING_CATEGORY_ORDER.length:i}
  /** @param {unknown} value @returns {number | null} */
  function numericQuantity(value){const n=Number(value);return value===null||value===undefined||value===''||!Number.isFinite(n)?null:n}
  /** @param {unknown} value @returns {number} */
  function rounded(value){return Math.round(Number(value)*100)/100}
  /** @param {unknown} unit @returns {string} */
  function normalizeUnit(unit){const value=String(unit||'').trim().toLowerCase().replace(/\.$/,'');return UNIT_ALIASES[value]||value}
  /** @param {string} value @returns {string} */
  function singularizeLastWord(value){
    const parts=value.split(' '),last=parts.pop()||'';
    const irregular={tomatoes:'tomato',potatoes:'potato',berries:'berry',cherries:'cherry',loaves:'loaf',leaves:'leaf',knives:'knife'};
    let word=irregular[last]||last;
    if(!irregular[last]){
      if(word.endsWith('ies')&&word.length>4)word=word.slice(0,-3)+'y';
      else if(word.endsWith('oes')&&word.length>4)word=word.slice(0,-2);
      else if(word.endsWith('s')&&!word.endsWith('ss')&&!word.endsWith('us')&&word.length>3)word=word.slice(0,-1);
    }
    return [...parts,word].join(' ').trim();
  }
  /**
   * Convert recipe-facing ingredient wording into a shopping-facing name.
   * Recipe objects are never mutated; this result is used only for consolidation.
   * @param {unknown} name
   * @returns {string}
   */
  function cleanGroceryName(name){
    let value=String(name||'').trim().toLowerCase();
    value=value.replace(/\([^)]*\)/g,' ').replace(/,.*$/,' ').replace(/\bfor (?:serving|garnish)\b.*$/,' ');
    const words=value.replace(/[^a-z0-9'-]+/g,' ').split(/\s+/).filter(Boolean).filter(word=>!PREPARATION_WORDS.has(word));
    value=words.join(' ').replace(/^cloves? (?:of )?garlic$/,'garlic').replace(/^garlic cloves?$/,'garlic');
    return singularizeLastWord(value).replace(/\s+/g,' ').trim();
  }
  /**
   * Shopping identity: what the household would actually pick up at the store.
   * Merges arbitrary recipe variants ("reduced-fat coconut milk", "large eggs",
   * "extra-virgin olive oil", "dried oregano") into one purchasable name.
   * @param {unknown} name
   * @returns {string}
   */
  function shoppingName(name){
    let value=String(name||'').trim().toLowerCase();
    value=value.replace(/\bextra[ -]virgin\b/g,'extra-virgin').replace(/\b(reduced|low|full|no)[ -](fat|sodium)\b/g,'$1-$2')
      .replace(/\bno[ -]salt[ -]added\b/g,'no-salt-added').replace(/\bfat[ -]free\b/g,'fat-free').replace(/\bextra[ -]large\b/g,'extra-large')
      .replace(/\bto taste\b/g,' ').replace(/^(?:a )?(?:pinch|dash|splash|squeeze) of /,'')
      .replace(/^(?:juice|zest) (?:and (?:juice|zest) )?of (?:\d+(?:\/\d+)? |an? |one |half (?:an? )?)?/,'')
      .replace(/\b\d+(?:\/\d+)?\b/g,' ');
    let cleaned=cleanGroceryName(value);
    cleaned=cleaned.split(' ').filter(word=>!VARIANT_WORDS.has(word)).join(' ').trim();
    const spice=cleaned.replace(/^(?:dried|ground) /,'');
    if(spice!==cleaned&&SPICE_BASES.has(spice))cleaned=spice;
    if(cleaned==='egg white'||cleaned==='egg yolk')cleaned='egg';
    return cleaned;
  }
  /** @param {unknown} name @returns {boolean} */
  function isRecipeOnly(name){
    const value=shoppingName(name);
    if(!value)return false;
    if(/\bwater\b/.test(value)&&!/\b(?:chestnut|coconut water|sparkling|seltzer|tonic|soda)\b/.test(value))return true;
    if(/^(?:crushed )?ice(?: cube)?$/.test(value))return true;
    const words=value.replace(/&/g,' and ').split(/\s+/).filter(Boolean);
    return words.some(word=>word==='salt'||word==='pepper'||word==='peppercorn')&&words.every(word=>SALT_PEPPER_WORDS.has(word));
  }
  /** @param {string} name @param {string} unit @returns {string} */
  function unitFamily(name,unit){
    if(name==='garlic'&&(unit==='clove'||unit==='bulb'))return 'garlic-count';
    if(['tsp','tbsp','cup'].includes(unit))return 'volume';
    if(['oz','lb'].includes(unit))return 'weight';
    if(unit==='whole')return 'count';
    return unit||'unspecified';
  }
  /** @param {number} quantity @param {string} family @param {string} unit @returns {number} */
  function toBaseQuantity(quantity,family,unit){
    if(family==='volume')return quantity*({tsp:1,tbsp:3,cup:48}[unit]||1);
    if(family==='weight')return quantity*(unit==='lb'?16:1);
    if(family==='garlic-count')return quantity*(unit==='bulb'?10:1);
    return quantity;
  }
  /** @param {number | null} quantity @param {string} family @returns {{quantity:number | null,unit:string | null}} */
  function shopperQuantity(quantity,family){
    if(quantity===null)return {quantity:null,unit:family==='unspecified'?null:family};
    if(family==='volume'){
      if(quantity>=48)return {quantity:rounded(quantity/48),unit:'cup'};
      if(quantity>=3)return {quantity:rounded(quantity/3),unit:'tbsp'};
      return {quantity:rounded(quantity),unit:'tsp'};
    }
    if(family==='weight')return quantity>=16?{quantity:rounded(quantity/16),unit:'lb'}:{quantity:rounded(quantity),unit:'oz'};
    if(family==='garlic-count')return quantity>=10?{quantity:Math.ceil(quantity/10),unit:'bulbs'}:{quantity:rounded(quantity),unit:'cloves'};
    if(family==='count')return {quantity:rounded(quantity),unit:'whole'};
    return {quantity:rounded(quantity),unit:family==='unspecified'?null:family};
  }
  /**
   * Packaged items roll volume and package units into one family so two recipes
   * asking for "1 can" and "1.5 cups" become one row of whole packages.
   * @param {string} name @param {string} unit @returns {string}
   */
  function purchaseFamily(name,unit){
    const pack=PURCHASE_UNITS[name];
    if(pack&&(unit===''||pack.aliases.includes(unit)||['tsp','tbsp','cup','oz'].includes(unit)))return `package:${pack.unit}`;
    return unitFamily(name,unit);
  }
  /** @param {number} quantity @param {string} name @param {string} unit @returns {number} */
  function packageBaseQuantity(quantity,name,unit){
    const pack=PURCHASE_UNITS[name];
    if(unit===''||pack.aliases.includes(unit))return quantity*pack.perPackageTsp;
    if(unit==='oz')return quantity*6;
    return toBaseQuantity(quantity,'volume',unit);
  }
  /** @param {unknown} name @returns {boolean} */
  function isSundry(name){const value=shoppingName(name);return SUNDRIES.has(value)||SUNDRIES.has(cleanGroceryName(name))}
  /** @param {Partial<import('./types.js').Ingredient> & {source_key?:string}} item @returns {string} */
  function grocerySourceKey(item){
    const name=shoppingName(item?.name),unit=normalizeUnit(item?.unit),family=purchaseFamily(name,unit);
    return item?.source_key||`${name}::${family}`;
  }
  /**
   * Consolidate ingredients across recipes without changing recipe-facing data.
   * @param {Array<{ingredients?: Array<Partial<import('./types.js').Ingredient>>}> | null | undefined} meals
   * @returns {Array<Partial<import('./types.js').GroceryItem> & {source_key:string}>}
   */
  function consolidateGroceries(meals){
    const map=new Map();
    for(const meal of meals||[])for(const ingredient of meal?.ingredients||[]){
      if(ingredient?.optional||isRecipeOnly(ingredient?.name))continue;
      const name=shoppingName(ingredient?.name);if(!name)continue;
      const unit=normalizeUnit(ingredient?.unit),family=purchaseFamily(name,unit),source_key=`${name}::${family}`;
      const rawQuantity=numericQuantity(ingredient?.quantity);
      const baseQuantity=rawQuantity===null?null:family.startsWith('package:')?packageBaseQuantity(rawQuantity,name,unit):toBaseQuantity(rawQuantity,family,unit);
      const existing=map.get(source_key);
      if(existing){
        existing.baseQuantity=existing.baseQuantity===null||baseQuantity===null?null:existing.baseQuantity+baseQuantity;
        if(shoppingCategory(existing.category)==='Misc'&&shoppingCategory(ingredient?.category)!=='Misc')existing.category=ingredient.category;
      }else map.set(source_key,{name,category:ingredient?.category||'Other',family,baseQuantity,source_key});
    }
    // "2 eggs" (no unit) and "3 whole eggs" are the same purchase: fold unitless amounts into the count row.
    const rows=[],placed=new Set();
    for(const item of map.values()){
      const count=item.family==='unspecified'&&item.baseQuantity!==null?map.get(`${item.name}::count`):null;
      const row=count||item;
      if(count)count.baseQuantity=count.baseQuantity===null?null:count.baseQuantity+item.baseQuantity;
      if(!placed.has(row)){placed.add(row);rows.push(row)}
    }
    return rows.map(item=>{
      const pack=item.family.startsWith('package:')?PURCHASE_UNITS[item.name]:null;
      if(pack)return {name:pack.name,quantity:item.baseQuantity===null?null:Math.max(1,Math.ceil(item.baseQuantity/pack.perPackageTsp-0.05)),unit:pack.unit,category:item.category,source_key:item.source_key};
      const amount=shopperQuantity(item.baseQuantity,item.family);
      return {name:item.name,quantity:amount.quantity,unit:amount.unit,category:item.category,source_key:item.source_key};
    });
  }
  /**
   * Carry household grocery-list choices into a rebuilt plan. Generated amounts
   * refresh unless a household member edited them; manual rows and generated
   * deletion markers survive. Recipe ingredient objects remain untouched.
   * @param {Array<Partial<import('./types.js').GroceryItem> & {source?:string,source_key?:string,user_modified?:boolean,deleted?:boolean}> | null | undefined} previous
   * @param {Array<{ingredients?: Array<Partial<import('./types.js').Ingredient>>}> | null | undefined} meals
   */
  function reconcileGroceries(previous,meals){
    const generated=consolidateGroceries(meals);
    const priorGenerated=new Map();
    const carried=[],manual=[];
    for(const item of previous||[]){
      if(item?.source==='manual'){
        if(!item.deleted)manual.push({...item,source:'manual',source_key:null,user_modified:true,deleted:false});
        continue;
      }
      const key=grocerySourceKey(item),group=priorGenerated.get(key)||[];
      group.push(item);priorGenerated.set(key,group);
    }
    const activeKeys=new Set(generated.map(item=>item.source_key));
    for(const item of generated){
      const group=priorGenerated.get(item.source_key)||[];
      const active=group.filter(prior=>!prior?.deleted);
      const modified=active.filter(prior=>prior?.user_modified);
      if(modified.length){
        const [primary,...extras]=modified;
        carried.push({...primary,source:'generated',source_key:item.source_key,deleted:false});
        for(const extra of extras)manual.push({...extra,source:'manual',source_key:null,user_modified:true,deleted:false});
      }else if(group.length&&active.length===0){
        carried.push({...group[0],source:'generated',source_key:item.source_key,deleted:true});
      }else{
        carried.push({...item,checked:active.length>0&&active.every(prior=>!!prior?.checked),needed_this_week:active.some(prior=>!!prior?.needed_this_week),source:'generated',user_modified:false,deleted:false});
      }
    }
    for(const [key,group] of priorGenerated){
      if(activeKeys.has(key))continue;
      for(const item of group){
        if(!item?.user_modified||item?.deleted)continue;
        manual.push({...item,source:'manual',source_key:null,user_modified:true,deleted:false});
      }
    }
    return [...carried,...manual].map(({id,weekly_plan_id,created_at,updated_at,...item})=>item);
  }
  return {SHOPPING_CATEGORY_ORDER,shoppingCategory,categoryRank,normalizeUnit,cleanGroceryName,shoppingName,isRecipeOnly,isSundry,grocerySourceKey,consolidateGroceries,reconcileGroceries};
});
