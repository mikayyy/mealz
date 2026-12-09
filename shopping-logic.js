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
    'olive oil','avocado oil','vegetable oil','canola oil','neutral cooking oil','sesame oil','toasted sesame oil',
    'salt','table salt','kosher salt','sea salt','pepper','black pepper','ground black pepper',
    'garlic powder','onion powder','cumin','ground cumin','paprika','smoked paprika','chili powder','curry powder','taco seasoning',
    'cayenne','cayenne pepper','red pepper flake','oregano','coriander','ground coriander','turmeric','cinnamon',
    'thyme','bay leaf','chili flake','italian seasoning','garlic salt','cooking spray','nonstick cooking spray',
    'sugar','granulated sugar','brown sugar','powdered sugar','flour','all-purpose flour','baking soda','baking powder',
    'vanilla extract','vanilla','honey','maple syrup','cornstarch','butter','soy sauce','rice vinegar'
  ]);
  // Spices and herbs whose "dried"/"ground" prefix is just recipe wording, not a different purchase.
  const SPICE_BASES=new Set(['oregano','thyme','basil','rosemary','sage','parsley','dill','cumin','coriander','turmeric','cinnamon',
    'ginger','nutmeg','paprika','cayenne','cayenne pepper','chili powder','garlic powder','onion powder','italian seasoning','bay leaf','clove','allspice','cardamom']);
  // Variant words the recipe engine picks arbitrarily; the shopper buys one form, so they merge.
  const VARIANT_WORDS=new Set(['reduced-fat','low-fat','full-fat','lite','light','fat-free','low-sodium','reduced-sodium','no-salt-added',
    'unsalted','salted','organic','extra-virgin','large','medium','small','extra-large','jumbo','cooked','leftover','day-old','store-bought','homemade',
    'canned','frozen','lean','raw','mild','seedless','shelled','gluten-free','plain','dry','uncooked']);
  // Words that cannot name a product alone: "Boneless, skinless chicken thighs" keeps reading past the comma.
  const NAME_MODIFIERS=new Set(['boneless','skinless','bone-in','skin-on','fresh','frozen','canned','dried','raw','large','medium','small',
    'whole','low-sodium','reduced-sodium','extra-virgin','organic','shredded','sliced','diced','chopped','cooked','lean','mild','plain']);
  // Two recipe names for one store product.
  const SYNONYMS={
    'feta cheese':'feta','scallion':'green onion','tamari':'soy sauce','neutral oil':'neutral cooking oil',
    'mexican cheese':'mexican-blend cheese','mexican blend cheese':'mexican-blend cheese','corn kernel':'corn',
    'garbanzo bean':'chickpea','basil leaf':'basil','cilantro leaf':'cilantro','mint leaf':'mint','parsley leaf':'parsley',
    'spinach':'baby spinach','sweet paprika':'paprika','pita bread':'pita','edamame bean':'edamame','romaine':'romaine lettuce',
    'romaine leaf':'romaine lettuce','romaine lettuce leaf':'romaine lettuce','cabbage':'green cabbage','jasmine white rice':'jasmine rice'
  };
  /** @typedef {{label:string,unit:string,oz?:number,tsp?:number,perCount?:number,inches?:number,can?:boolean}} StorePackage */
  // perCount: pieces per package when a recipe counts pieces (green onions, lettuce leaves).
  // Store packages: recipe amounts roll up into whole packages the household buys.
  // oz is the package's weight or fluid ounces, tsp its volume (1 cup = 48 tsp), perCount items per package.
  /** @type {Record<string, StorePackage>} */
  const PACKAGES={
    'coconut milk':{label:'full-fat coconut milk',unit:'can',oz:13.5,tsp:81,can:true},
    'chicken broth':{label:'chicken broth',unit:'carton',oz:32,tsp:192},
    'vegetable broth':{label:'vegetable broth',unit:'carton',oz:32,tsp:192},
    'canned tomato':{label:'diced tomatoes',unit:'can',oz:14.5,tsp:84,can:true},
    'canned crushed tomato':{label:'crushed tomatoes',unit:'can',oz:28,tsp:168,can:true},
    'baby spinach':{label:'baby spinach',unit:'bag',oz:5,tsp:240},
    'green cabbage':{label:'green cabbage',unit:'head',tsp:384},
    'red cabbage':{label:'red cabbage',unit:'head',tsp:384},
    'romaine lettuce':{label:'romaine lettuce',unit:'head',tsp:288,perCount:20},
    'ginger':{label:'ginger',unit:'piece',tsp:12,inches:3},
    'green onion':{label:'green onions',unit:'bunch',tsp:48,perCount:8}
  };
  for(const herb of ['parsley','cilantro','dill','mint','basil'])PACKAGES[herb]={label:herb,unit:'bunch',tsp:48};
  for(const bean of ['black bean','cannellini bean','great northern bean','kidney bean','pinto bean','navy bean','white bean','chickpea'])
    PACKAGES[bean]={label:`${bean}s`,unit:'can',oz:15,tsp:72,can:true};
  // Juice the shopper gets by buying the fruit (teaspoons of juice per fruit).
  const JUICE_FRUIT={'lemon juice':['lemon',9],'lime juice':['lime',6]};
  // Never on the grocery list: water in any form, ice, and salt/pepper in any form. Recipes still show them.
  const SALT_PEPPER_WORDS=new Set(['salt','pepper','black','ground','kosher','sea','table','flaky','coarse','fine','and','to','taste','pinch','of','a','few','dash','season','plus','more','white','peppercorn']);
  const PREPARATION_WORDS=new Set([
    'chopped','diced','minced','sliced','grated','shredded','peeled','seeded',
    'cored','cubed','julienned','crushed','drained','rinsed','thawed','softened',
    'melted','divided','finely','roughly','thinly','coarsely','fresh','freshly','deveined','trimmed','torn','halved','quartered','pressed'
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
    small:'whole',medium:'whole',large:'whole',
    egg:'whole',eggs:'whole',stalk:'whole',stalks:'whole',pepper:'whole'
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
  function normalizeUnit(unit){
    const value=String(unit||'').trim().toLowerCase().replace(/\.$/,'');
    if(UNIT_ALIASES[value])return UNIT_ALIASES[value];
    // "cup dry", "teaspoon grated": the leading word is the unit.
    const first=value.split(/\s+/)[0];
    if(value.includes(' ')&&UNIT_ALIASES[first]&&!/\bcans?\b/.test(value))return UNIT_ALIASES[first];
    return value;
  }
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
   * Choose the product a recipe line names: read past commas that only carry
   * modifiers ("Boneless, skinless chicken thighs"), drop trailing preparation
   * notes, and pick one option from "X or Y" (the first, never water).
   * @param {unknown} name
   * @returns {string}
   */
  function productPhrase(name){
    let value=String(name||'').trim().toLowerCase().replace(/\([^)]*\)/g,' ').replace(/\bfor (?:serving|garnish)\b.*$/,' ');
    const parts=value.split(',').map(part=>part.trim()).filter(Boolean);
    value=parts.shift()||'';
    while(parts.length&&value.split(/\s+/).every(word=>NAME_MODIFIERS.has(word)))value=`${value} ${parts.shift()}`;
    if(/\sor\s/.test(value)){
      const options=value.split(/\s+or\s+/).map(option=>option.trim()).filter(Boolean);
      const lastWords=(options[options.length-1]||'').split(/\s+/);
      // "white or brown rice" -> "white rice": a lone adjective borrows the last option's noun.
      const bare=(/** @type {string} */ option)=>option.split(/\s+/).filter(word=>!NAME_MODIFIERS.has(word)).length<=1;
      const full=options.map((option,i)=>i<options.length-1&&bare(option)&&lastWords.length>1?`${option} ${lastWords.slice(1).join(' ')}`:option);
      value=full.find(option=>!/\bwater\b/.test(option)&&!/^ice\b/.test(option))||full[0]||'';
    }
    return value;
  }
  /**
   * Convert recipe-facing ingredient wording into a shopping-facing name.
   * Recipe objects are never mutated; this result is used only for consolidation.
   * @param {unknown} name
   * @returns {string}
   */
  function cleanGroceryName(name){
    let value=productPhrase(name);
    const all=value.replace(/[^a-z0-9'-]+/g,' ').split(/\s+/).filter(Boolean);
    // "peeled and deveined shrimp": drop "and" when it only joined preparation words.
    const words=all.filter((word,i)=>!PREPARATION_WORDS.has(word)&&!(word==='and'&&(PREPARATION_WORDS.has(all[i-1]||'')||PREPARATION_WORDS.has(all[i+1]||''))));
    value=words.join(' ').replace(/^cloves? (?:of )?garlic$/,'garlic').replace(/^garlic cloves?$/,'garlic');
    return singularizeLastWord(value).replace(/\s+/g,' ').trim();
  }
  /**
   * Shopping identity: what the household would actually pick up at the store.
   * Merges arbitrary recipe variants ("reduced-fat coconut milk", "large eggs",
   * "extra-virgin olive oil", "dried oregano", "fire-roasted diced tomatoes")
   * into one purchasable name.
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
    const phrase=productPhrase(value);
    if(/tomato/.test(phrase)&&!/\b(?:cherry|grape|roma|plum|heirloom|sun-dried|paste|sauce|ketchup|soup)\b/.test(phrase)
      &&/\b(?:canned|crushed|fire-roasted|stewed|petite|whole peeled)\b[^,]*tomato/.test(phrase))
      return /\bcrushed\b/.test(phrase)?'canned crushed tomato':'canned tomato';
    let cleaned=cleanGroceryName(value);
    cleaned=cleaned.split(' ').filter(word=>!VARIANT_WORDS.has(word)).join(' ').trim();
    const spice=cleaned.replace(/^(?:dried|ground) /,'');
    if(spice!==cleaned&&SPICE_BASES.has(spice))cleaned=spice;
    if(cleaned==='egg white'||cleaned==='egg yolk')cleaned='egg';
    return SYNONYMS[cleaned]||cleaned;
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
    // Nobody buys half an onion.
    if(family==='count')return {quantity:Math.ceil(rounded(quantity)-0.01),unit:'whole'};
    return {quantity:rounded(quantity),unit:family==='unspecified'?null:family};
  }
  /**
   * How many store packages a recipe amount needs, or null when the unit
   * cannot be converted (the row then stays in its own unit).
   * @param {StorePackage} pack @param {number} quantity @param {unknown} rawUnit
   * @returns {{packages:number,canSize:number|null} | null}
   */
  function toPackages(pack,quantity,rawUnit){
    const raw=String(rawUnit||'').trim().toLowerCase(),unit=normalizeUnit(raw);
    if(/\bcans?\b/.test(raw)){
      const size=raw.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:ounce|oz)/);
      const oz=size?Number(size[1]):null;
      return {packages:oz&&pack.oz?quantity*oz/pack.oz:quantity,canSize:oz||pack.oz||null};
    }
    if(/\binch\b/.test(raw)&&pack.inches)return {packages:quantity/pack.inches,canSize:null};
    if(['tsp','tbsp','cup'].includes(unit)&&pack.tsp)return {packages:toBaseQuantity(quantity,'volume',unit)/pack.tsp,canSize:pack.can?pack.oz||null:null};
    if(unit==='oz'&&pack.oz)return {packages:quantity/pack.oz,canSize:pack.can?pack.oz:null};
    if(unit==='lb'&&pack.oz)return {packages:quantity*16/pack.oz,canSize:pack.can?pack.oz:null};
    if(unit==='g'&&pack.oz)return {packages:quantity/28.35/pack.oz,canSize:null};
    if(['','whole','bulb','leaf','leaves','bunches',pack.unit,`${pack.unit}s`].includes(unit))
      return {packages:pack.perCount&&['','whole','leaf','leaves'].includes(unit)?quantity/pack.perCount:quantity,canSize:pack.can?pack.oz||null:null};
    return null;
  }
  /** @param {unknown} name @returns {boolean} */
  function isSundry(name){
    const value=shoppingName(name);
    return SUNDRIES.has(value)||SUNDRIES.has(cleanGroceryName(name))||(/(?:^| )rice$/.test(value)&&!/\bwild rice$/.test(value));
  }
  /** @param {Partial<import('./types.js').Ingredient> & {source_key?:string}} item @returns {string} */
  function grocerySourceKey(item){
    if(item?.source_key)return item.source_key;
    const line=shoppingLine(item?.name,item?.unit,null,item?.category);
    return `${line.name}::${line.family}`;
  }
  /**
   * One recipe line as the shopper sees it: product name, unit family and an
   * amount in that family's base unit (or in store packages).
   * @param {unknown} rawName @param {unknown} rawUnit @param {number | null} quantity @param {unknown} [category]
   */
  function shoppingLine(rawName,rawUnit,quantity,category){
    let name=shoppingName(rawName),unit=normalizeUnit(rawUnit);
    // Plain "diced tomatoes" is canned when the recipe measures it like a can or files it in the pantry.
    if(name==='tomato'&&/^diced tomato/.test(productPhrase(rawName))&&(/\bcans?\b/.test(String(rawUnit||'').toLowerCase())||['oz','cup'].includes(unit)||category==='Pantry'))
      name='canned tomato';
    // "2 eggs", "4 scallions", "6 tortillas": a unit that just repeats the item is a count.
    const cleanedRaw=cleanGroceryName(rawName);
    const unitWord=singularizeLastWord(unit.split(/\s+/).pop()||'');
    if(unit&&unit!=='whole'&&!/\bcans?\b/.test(unit)&&(cleanedRaw.endsWith(unitWord)||name.endsWith(unitWord)))unit='whole';
    if(!unit&&quantity!==null)unit='whole';
    if(unit==='bulb'&&name!=='garlic')unit='head';
    if((unit==='g'||unit==='gram'||unit==='grams')&&quantity!==null){quantity=quantity/28.35;unit='oz'}
    if(JUICE_FRUIT[name]&&['tsp','tbsp','cup'].includes(unit)){
      const [fruit,perFruit]=JUICE_FRUIT[name];
      return {name:fruit,family:'count',base:quantity===null?null:toBaseQuantity(quantity,'volume',unit)/perFruit,canSize:null};
    }
    if(/\bcooked\b/.test(String(rawName||'').toLowerCase())&&/(?:^| )rice$/.test(name)&&quantity!==null&&['tsp','tbsp','cup'].includes(unit))
      quantity=quantity/3;
    const pack=PACKAGES[name];
    if(pack){
      if(quantity===null){
        if(unit===''||/\bcans?\b/.test(String(rawUnit||'').toLowerCase())||['tsp','tbsp','cup','oz','lb','whole',pack.unit].includes(unit))
          return {name,family:`package:${pack.unit}`,base:null,canSize:null};
      }else{
        const converted=toPackages(pack,quantity,rawUnit);
        if(converted)return {name,family:`package:${pack.unit}`,base:converted.packages,canSize:converted.canSize};
      }
    }
    const family=unitFamily(name,unit);
    return {name,family,base:quantity===null?null:toBaseQuantity(quantity,family,unit),canSize:null,unit};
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
      const rawQuantity=numericQuantity(ingredient?.quantity);
      if(rawQuantity===0)continue;
      const line=shoppingLine(ingredient?.name,ingredient?.unit,rawQuantity,ingredient?.category);
      if(!line.name)continue;
      const source_key=`${line.name}::${line.family}`;
      const existing=map.get(source_key);
      if(existing){
        existing.baseQuantity=existing.baseQuantity===null||line.base===null?null:existing.baseQuantity+line.base;
        if(line.canSize)existing.canSizes.add(line.canSize);
        if(shoppingCategory(existing.category)==='Misc'&&shoppingCategory(ingredient?.category)!=='Misc')existing.category=ingredient.category;
      }else map.set(source_key,{name:line.name,category:ingredient?.category||'Other',family:line.family,baseQuantity:line.base,source_key,canSizes:new Set(line.canSize?[line.canSize]:[])});
    }
    // "2 eggs" (no unit) and "3 whole eggs" are the same purchase: fold unitless amounts into the count row.
    const rows=[],placed=new Set();
    for(const item of map.values()){
      const count=item.family==='unspecified'?map.get(`${item.name}::count`):null;
      const row=count||item;
      if(count)count.baseQuantity=count.baseQuantity===null||item.baseQuantity===null?null:count.baseQuantity+item.baseQuantity;
      if(!placed.has(row)){placed.add(row);rows.push(row)}
    }
    return rows.map(item=>{
      const pack=item.family.startsWith('package:')?PACKAGES[item.name]:null;
      if(pack){
        // Keep the can size the recipes agreed on (four 28-oz cans stay 28-oz cans).
        const sizes=[...item.canSizes],size=sizes.length===1&&pack.oz&&sizes[0]!==pack.oz?sizes[0]:null;
        const packages=item.baseQuantity===null?null:size?item.baseQuantity*/** @type {number} */(pack.oz)/size:item.baseQuantity;
        const unit=pack.can?`${size||pack.oz}-oz ${pack.unit}`:pack.unit;
        return {name:pack.label,quantity:packages===null?null:Math.max(1,Math.ceil(packages-0.05)),unit,category:item.category,source_key:item.source_key};
      }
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
  function reconcileGroceries(previous,meals,{preserveIds=false}={}){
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
        carried.push({...item,id:active[0]?.id,checked:active.length>0&&active.every(prior=>!!prior?.checked),needed_this_week:active.some(prior=>!!prior?.needed_this_week),source:'generated',user_modified:false,deleted:false});
      }
    }
    for(const [key,group] of priorGenerated){
      if(activeKeys.has(key))continue;
      for(const item of group){
        if(!item?.user_modified||item?.deleted)continue;
        manual.push({...item,source:'manual',source_key:null,user_modified:true,deleted:false});
      }
    }
    return [...carried,...manual].map(({id,weekly_plan_id,created_at,updated_at,...item})=>preserveIds&&id?{...item,id}:item);
  }
  // Unit-less counts read as plurals on the list ("3 lemons"); the recipe keeps
  // its own wording. Mass nouns and names already plural stay as they are.
  const UNCOUNTABLE=new Set(['garlic','ginger','cilantro','parsley','basil','mint','dill','thyme','rosemary','spinach','kale','arugula','lettuce','cabbage','broccoli','cauliflower','celery','asparagus','corn','rice','pasta','bread','feta','parmesan','mozzarella','cheese','butter','milk','cream','yogurt','tofu','fish','salmon','shrimp','beef','pork','chicken','turkey','bacon','oil','flour','sugar','honey','choy']);
  function pluralName(name){
    const text=String(name||''),match=text.match(/^(.*?)([A-Za-z]+)$/);
    if(!match)return text;
    const [,head,word]=match,lower=word.toLowerCase();
    if(UNCOUNTABLE.has(lower)||/s$/.test(lower))return text;
    if(/[^aeiou]y$/.test(lower))return head+word.slice(0,-1)+'ies';
    if(/(ch|sh|x|z)$/.test(lower)||/^(tomato|potato|mango)$/.test(lower))return head+word+'es';
    return head+word+'s';
  }
  function displayLabel(item){
    const quantity=item?.quantity,unit=item?.unit||'',count=Number(quantity);
    const name=!unit&&Number.isFinite(count)&&count>1?pluralName(item?.name):item?.name;
    return `${quantity??''} ${unit} ${name||''}`.replace(/\s+/g,' ').trim();
  }
  return {SHOPPING_CATEGORY_ORDER,shoppingCategory,categoryRank,normalizeUnit,cleanGroceryName,productPhrase,shoppingName,isRecipeOnly,isSundry,grocerySourceKey,consolidateGroceries,reconcileGroceries,pluralName,displayLabel};
});
