const test=require('node:test');
const assert=require('node:assert/strict');
const shopping=require('../shopping-logic.js');

test('shopping categories stay in the intended Trader Joe\'s order',()=>{
  assert.deepEqual(shopping.SHOPPING_CATEGORY_ORDER,['Produce','Meat & Dairy','Pantry','Frozen','Misc']);
});

test('detailed ingredient categories collapse into shopping groups',()=>{
  assert.equal(shopping.shoppingCategory('Produce'),'Produce');
  assert.equal(shopping.shoppingCategory('Meat & Seafood'),'Meat & Dairy');
  assert.equal(shopping.shoppingCategory('Dairy & Eggs'),'Meat & Dairy');
  assert.equal(shopping.shoppingCategory('Bakery'),'Pantry');
  assert.equal(shopping.shoppingCategory('Pantry'),'Pantry');
  assert.equal(shopping.shoppingCategory('Frozen'),'Frozen');
  assert.equal(shopping.shoppingCategory('Other'),'Misc');
  assert.equal(shopping.shoppingCategory('Unknown'),'Misc');
});

test('shopping names remove preparation language without mutating recipe ingredients',()=>{
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[
    {ingredients:[{name:'Garlic, finely grated',quantity:1,unit:'clove',category:'Produce'}]},
    {ingredients:[{name:'minced garlic cloves',quantity:19,unit:'cloves',category:'Produce'}]},
    {ingredients:[{name:'Diced tomatoes',quantity:2,unit:'whole',category:'Produce'}]}
  ];
  const snapshot=structuredClone(meals);
  const groceries=shopping.consolidateGroceries(meals);
  assert.deepEqual(groceries,[
    {name:'garlic',quantity:2,unit:'bulbs',category:'Produce',source_key:'garlic::garlic-count'},
    {name:'tomato',quantity:2,unit:'whole',category:'Produce',source_key:'tomato::count'}
  ]);
  assert.deepEqual(meals,snapshot);
  assert.equal(meals[2].ingredients[0].name,'Diced tomatoes');
});

test('preparation wording and produce sizes combine into one count without changing recipes',()=>{
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[
    {ingredients:[{name:'Diced onions',quantity:1,unit:'large',category:'Produce'}]},
    {ingredients:[{name:'sliced onion',quantity:1,unit:'medium',category:'Produce'}]}
  ];
  const snapshot=structuredClone(meals);
  assert.deepEqual(shopping.consolidateGroceries(meals),[
    {name:'onion',quantity:2,unit:'whole',category:'Produce',source_key:'onion::count'}
  ]);
  assert.deepEqual(meals,snapshot);
});

test('compatible volume and weight units combine across recipes',()=>{
  const groceries=shopping.consolidateGroceries([
    {ingredients:[{name:'olive oil',quantity:1,unit:'tbsp',category:'Pantry'},{name:'chicken breast',quantity:8,unit:'oz',category:'Meat & Seafood'}]},
    {ingredients:[{name:'Olive oil',quantity:3,unit:'tsp',category:'Pantry'},{name:'chicken breasts',quantity:1,unit:'lb',category:'Meat & Seafood'}]}
  ]);
  assert.deepEqual(groceries,[
    {name:'olive oil',quantity:2,unit:'tbsp',category:'Pantry',source_key:'olive oil::volume'},
    {name:'chicken breast',quantity:1.5,unit:'lb',category:'Meat & Seafood',source_key:'chicken breast::weight'}
  ]);
});

test('incompatible package units remain separate and unknown quantities do not undercount',()=>{
  const groceries=shopping.consolidateGroceries([
    {ingredients:[{name:'black beans',quantity:2,unit:'cans',category:'Pantry'},{name:'cilantro, chopped',quantity:null,unit:null,category:'Produce'}]},
    {ingredients:[{name:'black bean',quantity:1,unit:'bag',category:'Pantry'},{name:'fresh cilantro',quantity:1,unit:null,category:'Produce'}]}
  ]);
  assert.deepEqual(groceries,[
    {name:'black beans',quantity:2,unit:'15-oz can',category:'Pantry',source_key:'black bean::package:can'},
    {name:'cilantro',quantity:null,unit:'bunch',category:'Produce',source_key:'cilantro::package:bunch'},
    {name:'black bean',quantity:1,unit:'bag',category:'Pantry',source_key:'black bean::bag'}
  ]);
});

test('sundry classification is name-based and excludes ordinary pantry purchases',()=>{
  for(const name of ['rice','white rice','brown rice','jasmine rice','basmati rice','long-grain rice','long-grain white rice','pearl couscous','Moroccan couscous','neutral cooking oil','olive oil','extra-virgin olive oil','ground cumin','dried oregano','ground cinnamon','bay leaves','chili flakes','Italian seasoning','cooking spray','sugar','all-purpose flour','baking soda','vanilla extract','honey','unsalted butter','cooked rice','soy sauce','low-sodium soy sauce or tamari','rice vinegar','toasted sesame oil','maple syrup','white or brown rice','garlic powder','smoked paprika','red pepper flakes','oregano','cinnamon'])assert.equal(shopping.isSundry(name),true,name);
  for(const name of ['black beans','pasta','canned tomatoes','broth','breadcrumbs','coconut milk','ground turkey','dried cranberries','heavy cream','wild rice','sriracha'])assert.equal(shopping.isSundry(name),false,name);
  assert.equal(shopping.isSundry('finely ground cumin'),true);
});

test('water, ice, and salt and pepper stay on the recipe but never reach the grocery list',()=>{
  for(const name of ['water','Water','cold water','boiling water','1/2 cup water','ice','ice water','reserved pasta water','salt','Kosher salt','sea salt','black pepper','freshly ground black pepper','salt and pepper','Salt and pepper to taste','salt & pepper','salt to taste','pinch of salt','kosher salt and freshly ground black pepper'])assert.equal(shopping.isRecipeOnly(name),true,name);
  for(const name of ['water chestnuts','coconut water','bell pepper','red pepper','jalapeno pepper','garlic salt','celery salt','watermelon','watercress'])assert.equal(shopping.isRecipeOnly(name),false,name);
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[{ingredients:[
    {name:'kosher salt',quantity:1,unit:'tsp',category:'Pantry'},
    {name:'black pepper',quantity:1,unit:'tsp',category:'Pantry'},
    {name:'water',quantity:2,unit:'cups',category:'Other'},
    {name:'parsley, chopped',quantity:1,unit:'bunch',category:'Produce',optional:true},
    {name:'lime',quantity:2,unit:'whole',category:'Produce'}
  ]},{ingredients:[{name:'Salt and pepper to taste',quantity:null,unit:null,category:'Pantry'}]}];
  const original=structuredClone(meals);
  assert.deepEqual(shopping.consolidateGroceries(meals),[
    {name:'lime',quantity:2,unit:'whole',category:'Produce',source_key:'lime::count'}
  ]);
  assert.deepEqual(meals,original);
});

test('arbitrary recipe variants merge into the one product the household buys',()=>{
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[{ingredients:[
    {name:'reduced-fat coconut milk',quantity:1,unit:'can',category:'Pantry'},
    {name:'large eggs',quantity:2,unit:null,category:'Dairy & Eggs'},
    {name:'low-sodium chicken broth',quantity:2,unit:'cups',category:'Pantry'},
    {name:'juice of 1 lemon',quantity:1,unit:'whole',category:'Produce'}
  ]},{ingredients:[
    {name:'full-fat coconut milk',quantity:1.5,unit:'cups',category:'Pantry'},
    {name:'eggs',quantity:3,unit:'whole',category:'Dairy & Eggs'},
    {name:'chicken broth',quantity:3,unit:'cups',category:'Pantry'},
    {name:'lemon, juiced',quantity:1,unit:'whole',category:'Produce'}
  ]}];
  assert.deepEqual(shopping.consolidateGroceries(meals),[
    {name:'full-fat coconut milk',quantity:2,unit:'13.5-oz can',category:'Pantry',source_key:'coconut milk::package:can'},
    {name:'egg',quantity:5,unit:'whole',category:'Dairy & Eggs',source_key:'egg::count'},
    {name:'chicken broth',quantity:2,unit:'carton',category:'Pantry',source_key:'chicken broth::package:carton'},
    {name:'lemon',quantity:2,unit:'whole',category:'Produce',source_key:'lemon::count'}
  ]);
  assert.deepEqual(shopping.consolidateGroceries([{ingredients:[{name:'eggs',quantity:3,unit:'whole'},{name:'large eggs',quantity:2,unit:null},{name:'cilantro',quantity:null,unit:null}]}]).map(item=>[item.name,item.quantity,item.unit]),[['egg',5,'whole'],['cilantro',null,'bunch']]);
  assert.equal(shopping.shoppingName('extra-virgin olive oil'),'olive oil');
  assert.equal(shopping.shoppingName('ground turkey'),'ground turkey');
  assert.equal(shopping.shoppingName('dried cranberries'),'dried cranberry');
});

test('real recipe wording from saved weeks becomes the product the household buys',()=>{
  const names=[
    ['Boneless, skinless chicken breasts','boneless skinless chicken breast'],
    ['Boneless, skinless chicken breasts or thighs','boneless skinless chicken breast'],
    ['Low-sodium soy sauce or tamari','soy sauce'],
    ['Shredded Mexican-blend or cheddar cheese','mexican-blend cheese'],
    ['Cooked white or brown rice','white rice'],
    ['Water or low-sodium chicken broth','chicken broth'],
    ['Fresh or shelf-stable udon noodles','udon noodle'],
    ['Raw peeled and deveined shrimp','shrimp'],
    ['Avocado or neutral oil','avocado oil'],
    ['Feta cheese, crumbled','feta'],
    ['Scallions, sliced','green onion'],
    ['Black beans, canned, drained and rinsed','black bean'],
    ['Fire-roasted diced tomatoes, drained','canned tomato'],
    ['Crushed tomatoes','canned crushed tomato'],
    ['Cherry tomatoes, halved','cherry tomato']
  ];
  for(const [raw,expected] of names)assert.equal(shopping.shoppingName(raw),expected,raw);
  assert.equal(shopping.isRecipeOnly('Water or low-sodium chicken broth'),false);
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[{ingredients:[
    {name:'Fire-roasted diced tomatoes',quantity:1,unit:'14.5-oz can',category:'Pantry'},
    {name:'Fire-roasted diced tomatoes',quantity:1,unit:'can (14.5 ounces)',category:'Pantry'},
    {name:'Fire-roasted diced tomatoes, drained',quantity:0.5,unit:'cup',category:'Pantry'},
    {name:'Great northern beans, canned',quantity:3,unit:'15-ounce cans',category:'Pantry'},
    {name:'Great Northern beans, canned, drained and rinsed',quantity:1,unit:'15-oz can',category:'Pantry'},
    {name:'Crushed tomatoes',quantity:2,unit:'28-ounce cans',category:'Pantry'},
    {name:'Crushed tomatoes',quantity:28,unit:'ounces',category:'Pantry'},
    {name:'Baby spinach, roughly chopped',quantity:5,unit:'cups',category:'Produce'},
    {name:'Fresh parsley, chopped',quantity:0.5,unit:'cup',category:'Produce'},
    {name:'Fresh parsley',quantity:0.25,unit:'cup',category:'Produce'},
    {name:'Red onion, finely diced',quantity:0.5,unit:'medium',category:'Produce'},
    {name:'Lemon',quantity:2,unit:'whole',category:'Produce'},
    {name:'Lemon juice',quantity:4,unit:'tablespoons',category:'Produce'},
    {name:'Bell peppers, sliced',quantity:4,unit:null,category:'Produce'},
    {name:'Fresh ginger',quantity:1,unit:'inch piece',category:'Produce'},
    {name:'Green cabbage, shredded',quantity:8,unit:'cups',category:'Produce'}
  ]}];
  assert.deepEqual(shopping.consolidateGroceries(meals).map(item=>`${item.quantity} ${item.unit} ${item.name}`),[
    '3 14.5-oz can diced tomatoes',
    '4 15-oz can great northern beans',
    '3 28-oz can crushed tomatoes',
    '1 bag baby spinach',
    '1 bunch parsley',
    '1 whole red onion',
    '4 whole lemon',
    '4 whole bell pepper',
    '1 piece ginger',
    '1 head green cabbage'
  ]);
});

test('a new generated sundry starts inactive while the same-week source key carries intent',()=>{
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[{ingredients:[{name:'Olive oil',quantity:2,unit:'tbsp',category:'Pantry'}]}];
  assert.equal(shopping.reconcileGroceries([],meals)[0].needed_this_week,false);
  assert.deepEqual(shopping.reconcileGroceries([{name:'olive oil',quantity:1,unit:'tbsp',category:'Pantry',source:'generated',source_key:'olive oil::volume',checked:true,needed_this_week:true,user_modified:false,deleted:false}],meals),[
    {name:'olive oil',quantity:2,unit:'tbsp',category:'Pantry',source_key:'olive oil::volume',checked:true,needed_this_week:true,source:'generated',user_modified:false,deleted:false}
  ]);
});

test('modified rows, manual intent, and deleted generated sundries survive reconciliation',()=>{
  /** @type {Array<Partial<import('../types.js').GroceryItem> & {source:'generated'|'manual',source_key:string|null,user_modified:boolean,deleted:boolean}>} */
  const prior=[
    {name:'oil for roast',quantity:4,unit:'tbsp',category:'Pantry',source:'generated',source_key:'olive oil::volume',checked:false,needed_this_week:true,user_modified:true,deleted:false},
    {name:'cumin',quantity:1,unit:'tsp',category:'Pantry',source:'generated',source_key:'cumin::volume',checked:false,needed_this_week:false,user_modified:false,deleted:true},
    {name:'cumin',quantity:1,unit:'jar',category:'Pantry',source:'manual',source_key:null,checked:true,needed_this_week:true,user_modified:true,deleted:false}
  ];
  /** @type {Array<{ingredients:Array<Partial<import('../types.js').Ingredient>>}>} */
  const meals=[{ingredients:[{name:'olive oil',quantity:1,unit:'tbsp',category:'Pantry'},{name:'ground cumin',quantity:2,unit:'tsp',category:'Pantry'}]}];
  assert.deepEqual(shopping.reconcileGroceries(prior,meals),prior);
});

test('optional sundries stay off the grocery list',()=>{
  assert.deepEqual(shopping.consolidateGroceries([{ingredients:[
    {name:'kosher salt',quantity:1,unit:'tsp',category:'Pantry',optional:true},
    {name:'black pepper',quantity:1,unit:'tsp',category:'Pantry',optional:true},
    {name:'parsley, chopped',quantity:1,unit:'bunch',category:'Produce',optional:true}
  ]}]),[]);
});

test('plan rebuild refreshes generated amounts while preserving checked state',()=>{
  const groceries=shopping.reconcileGroceries([{
    id:'old',weekly_plan_id:'old-plan',name:'tomato',quantity:2,unit:'whole',category:'Produce',
    checked:true,source:'generated',source_key:'tomato::count',user_modified:false,deleted:false
  }],[{ingredients:[{name:'Diced tomatoes',quantity:3,unit:'whole',category:'Produce'}]}]);
  assert.deepEqual(groceries,[{
    name:'tomato',quantity:3,unit:'whole',category:'Produce',source_key:'tomato::count',
    checked:true,needed_this_week:false,source:'generated',user_modified:false,deleted:false
  }]);
});

test('plan rebuild consolidates duplicate legacy rows with no source keys',()=>{
  /** @type {Array<Partial<import('../types.js').GroceryItem> & {source:string,source_key:string|null,user_modified:boolean,deleted:boolean}>} */
  const previous=[
    {name:'Fresh garlic, grated',quantity:2,unit:'cloves',category:'Produce',checked:true,source:'generated',source_key:null,user_modified:false,deleted:false},
    {name:'Garlic',quantity:3,unit:'cloves',category:'Produce',checked:true,source:'generated',source_key:null,user_modified:false,deleted:false},
    {name:'Garlic, minced',quantity:13,unit:'cloves',category:'Produce',checked:false,source:'generated',source_key:null,user_modified:false,deleted:false}
  ];
  const groceries=shopping.reconcileGroceries(previous,[{ingredients:[
    {name:'Fresh garlic, grated',quantity:2,unit:'cloves',category:'Produce'},
    {name:'Garlic',quantity:3,unit:'cloves',category:'Produce'},
    {name:'Garlic, minced',quantity:13,unit:'cloves',category:'Produce'}
  ]}]);
  assert.deepEqual(groceries,[{
    name:'garlic',quantity:2,unit:'bulbs',category:'Produce',source_key:'garlic::garlic-count',
    checked:false,needed_this_week:false,source:'generated',user_modified:false,deleted:false
  }]);
});

test('plan rebuild keeps edits, manual additions, and deletion markers',()=>{
  /** @type {Array<Partial<import('../types.js').GroceryItem> & {source:string,source_key:string|null,user_modified:boolean,deleted:boolean}>} */
  const previous=[
    {name:'tomatoes for salsa',quantity:4,unit:'whole',category:'Produce',checked:false,source:'generated',source_key:'tomato::count',user_modified:true,deleted:false},
    {name:'olive oil',quantity:2,unit:'tbsp',category:'Pantry',checked:false,source:'generated',source_key:'olive oil::volume',user_modified:false,deleted:true},
    {name:'sparkling water',quantity:2,unit:'packs',category:'Other',checked:true,source:'manual',source_key:null,user_modified:true,deleted:false}
  ];
  const groceries=shopping.reconcileGroceries(previous,[{ingredients:[
    {name:'Diced tomatoes',quantity:2,unit:'whole',category:'Produce'},
    {name:'olive oil',quantity:1,unit:'tbsp',category:'Pantry'}
  ]}]);
  assert.deepEqual(groceries,previous);
});

test('edited generated item becomes manual if its recipe ingredient disappears',()=>{
  const groceries=shopping.reconcileGroceries([{
    name:'extra limes',quantity:6,unit:'whole',category:'Produce',checked:false,
    source:'generated',source_key:'lime::count',user_modified:true,deleted:false
  }],[]);
  assert.deepEqual(groceries,[{
    name:'extra limes',quantity:6,unit:'whole',category:'Produce',checked:false,
    source:'manual',source_key:null,user_modified:true,deleted:false
  }]);
});

test('unit-less counts read as plurals on the list; mass nouns and units stay as written',()=>{
  const {displayLabel}=shopping;
  assert.equal(displayLabel({quantity:3,unit:null,name:'lemon'}),'3 lemons');
  assert.equal(displayLabel({quantity:2,unit:null,name:'red onion'}),'2 red onions');
  assert.equal(displayLabel({quantity:2,unit:null,name:'sweet potato'}),'2 sweet potatoes');
  assert.equal(displayLabel({quantity:3,unit:null,name:'peach'}),'3 peaches');
  assert.equal(displayLabel({quantity:2,unit:null,name:'cherry'}),'2 cherries');
  assert.equal(displayLabel({quantity:4,unit:null,name:'sub rolls'}),'4 sub rolls');
  assert.equal(displayLabel({quantity:2,unit:null,name:'garlic'}),'2 garlic');
  assert.equal(displayLabel({quantity:1,unit:null,name:'lemon'}),'1 lemon');
  assert.equal(displayLabel({quantity:2,unit:'cans',name:'black bean'}),'2 cans black bean');
  assert.equal(displayLabel({quantity:null,unit:null,name:'cumin'}),'cumin');
});
