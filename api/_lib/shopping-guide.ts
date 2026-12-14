// v0.24.0: one "how we shop" guide goes into every recipe request in a week,
// so recipes written in parallel agree on ingredient names, forms and package
// sizes from the start. The grocery merge rules in shopping-logic.js remain the
// safety net (docs/grocery-list-rules.md); this guide mirrors them.

export const SHOPPING_GUIDE=[
  'How this household shops (every recipe this week gets this same guide, so write ingredients the same way across the week):',
  'Name each ingredient as the one product picked up at the store. Never offer a choice such as "X or Y"; pick one. Keep preparation words (chopped, for serving) out of the name and in the steps.',
  'Use these forms: coconut milk is a 13.5 oz can of full-fat coconut milk; soy sauce, not tamari; chicken or vegetable broth by the 32 oz carton; beans and chickpeas by the 15 oz can; diced tomatoes by the 14.5 oz can and crushed tomatoes by the 28 oz can; baby spinach by the 5 oz bag; parsley, cilantro, dill, mint, basil and green onions by the bunch; ginger by the piece.',
  'Give whole produce as whole counts (2 lemons, 1 yellow onion), not cups of chopped. Use unit "can" for canned goods and "bunch" for fresh herbs and green onions.',
  'Do not list water or ice as ingredients.',
  'Always at home, so use freely in recipe-sized amounts: salt, pepper, cooking oils, butter, rice, dried herbs and spices, sugar, flour, baking soda and powder, vanilla, honey, maple syrup, cornstarch, soy sauce, rice vinegar.'
].join(' ');

const clip=(value: string,max: number)=>value.length>max?`${value.slice(0,max-1)}…`:value;

/** The week's other dinners, so a recipe can reuse what they already buy. */
export function weekContext(all: Array<{day: string;title: string;description?: string}>,index: number){
  const others=all.filter((_,i)=>i!==index).map(x=>`${x.day}: ${clip(x.title,120)}${x.description?` (${clip(x.description,160)})`:''}`);
  if(!others.length)return '';
  return `Other dinners this week: ${others.join('; ')}. When they need the same ingredient, use the same name and form, and prefer using up the rest of a package (a bunch of herbs, a can, a bag of spinach) over adding a new item.`;
}
