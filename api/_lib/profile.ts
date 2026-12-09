/// <reference types="../../types.d.ts" />
/** @param {unknown} tags @returns {string} */
export function dietaryInstruction(tags){
  if(!Array.isArray(tags)||!tags.length)return 'No special dietary style is selected.';
  return `Household dietary preferences: ${tags.join(', ')}. Enforce restrictive tags. Vegetarian means no meat or seafood. Vegan means no animal products. Pescatarian allows seafood but no poultry or other meat. Gluten-Free, Dairy-Free and Nut-Free must exclude those ingredients. Keto and Low Carb should keep carbohydrate load appropriately low. Whole30 should remain Whole30-compatible. Low Sodium and Low Added Sugar should minimize those components. High Protein should emphasize protein. Mediterranean and Plant-Forward are style preferences unless paired with a stricter tag.`;
}
/** @param {unknown} equipment @returns {string} */
export function equipmentInstruction(equipment){
  return Array.isArray(equipment)&&equipment.length
    ?`Special equipment available: ${equipment.join(', ')}. Use only selected special appliances or tools when a recipe depends on them.`
    :'No special equipment is selected. Use ordinary broadly available kitchen methods and do not require an air fryer, pressure cooker, slow cooker, grill, sous vide, or other special appliance.';
}
/** @param {unknown} children @returns {string} */
export function kidInstruction(children){
  const count=Number(children||0);
  return count>0?`${count} child${count===1?'':'ren'} are eating, so keep meals adaptable for children without making the adult version bland.`:'No children are listed in the household.';
}
// v0.23.5: food rules live on the household profile. These defaults are the
// rules that used to be hardcoded in every prompt; they apply only when a
// caller sends no value at all (an older cached client, or a profile row read
// before the migration). An empty list is a real choice and means "none".
export const DEFAULT_NEVER_USE=['beef','pork'];
export const DEFAULT_AVOID=['mushrooms'];
export const DEFAULT_STORES=["Trader Joe's",'Wegmans'];
/** @param {unknown} value @param {string[]} fallback @returns {string[]} */
export function ruleList(value,fallback){
  if(value==null)return [...fallback];
  if(!Array.isArray(value))return [...fallback];
  const seen=new Set(),out=[];
  for(const raw of value){
    if(typeof raw!=='string')continue;
    const item=raw.replace(/\s+/g,' ').trim().slice(0,60);
    const key=item.toLowerCase();
    if(item&&!seen.has(key)){seen.add(key);out.push(item)}
    if(out.length>=20)break;
  }
  return out;
}
/** @param {string[]} items */
function orList(items){return items.length<2?items.join(''):`${items.slice(0,-1).join(', ')} or ${items[items.length-1]}`}
/** @param {{neverUse?:unknown,avoid?:unknown,stores?:unknown}} rules @returns {string} */
export function foodRulesInstruction(rules: {neverUse?: unknown, avoid?: unknown, stores?: unknown}={}){
  const neverUse=ruleList(rules.neverUse,DEFAULT_NEVER_USE),avoid=ruleList(rules.avoid,DEFAULT_AVOID),stores=ruleList(rules.stores,DEFAULT_STORES);
  const parts=[];
  if(stores.length)parts.push(stores.length===1?`The household shops at ${stores[0]}.`:`Primary store is ${stores[0]}; ${stores.slice(1).join(', ')} ${stores.length===2?'is':'are'} backup.`);
  if(neverUse.length)parts.push(`Never use ${orList(neverUse)}.`);
  if(avoid.length)parts.push(`Avoid ${orList(avoid)} when practical.`);
  return parts.join(' ');
}
