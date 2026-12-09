import {enc} from './supabase.js';
import {ruleList,DEFAULT_NEVER_USE,DEFAULT_AVOID,DEFAULT_STORES} from './profile.js';
import type { ProfileInput, Profile, ProfileContext, ProfileResult } from '../../types.js';

export const PROFILE_KEY='default';
function normalizeProfile(input: ProfileInput = {}): Profile{
  const count = (value: unknown): number => Math.max(0,Math.min(20,Math.floor(Number(value)||0)));
  const adults=count(input.adults),children=count(input.children);
  const list = (value: unknown): string[] => Array.isArray(value)?value.filter(x=>typeof x==='string').slice(0,30).map(x=>x.slice(0,100)):[];
  return {adults,children,householdSize:Math.max(1,adults+children),dietTags:list(input.dietTags),equipment:list(input.equipment),neverUse:ruleList(input.neverUse,DEFAULT_NEVER_USE),avoid:ruleList(input.avoid,DEFAULT_AVOID),stores:ruleList(input.stores,DEFAULT_STORES)};
}
function requireScope(context: ProfileContext | null | undefined){
  if(!context?.db||!context.householdId)throw new Error('Your account is not linked to a household yet.');
}
export async function readProfile(context: ProfileContext): Promise<ProfileResult>{
  requireScope(context);
  const rows=await context.db(`profiles?select=*&household_id=eq.${enc(context.householdId)}&profile_key=eq.${enc(PROFILE_KEY)}&limit=1`);
  const row=rows?.[0];
  return {profile:row?normalizeProfile({adults:row.adults,children:row.children,dietTags:row.diet_tags,equipment:row.equipment,neverUse:row.never_use,avoid:row.avoid,stores:row.stores}):null,id:row?.id||null,source:'profiles'};
}
export async function writeProfile(input: ProfileInput, context: ProfileContext): Promise<ProfileResult>{
  requireScope(context);
  const {db,householdId,userId}=context;
  const p=normalizeProfile(input);
  const row: Record<string, any>={profile_key:PROFILE_KEY,adults:p.adults,children:p.children,household_size:p.householdSize,diet_tags:p.dietTags,equipment:p.equipment,updated_at:new Date().toISOString()};
  // A client that predates the food-rule fields sends none of them; leave the
  // stored rules alone instead of resetting them to defaults.
  if(input.neverUse!=null)row.never_use=p.neverUse;
  if(input.avoid!=null)row.avoid=p.avoid;
  if(input.stores!=null)row.stores=p.stores;
  row.household_id=householdId;
  if(userId)row.owner_user_id=userId;
  // Atomic upsert handles two household members completing setup together.
  const rows=await db('profiles?on_conflict=household_id,profile_key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify([row])});
  const saved=rows?.[0];
  const profile=saved?normalizeProfile({adults:saved.adults,children:saved.children,dietTags:saved.diet_tags,equipment:saved.equipment,neverUse:saved.never_use,avoid:saved.avoid,stores:saved.stores}):p;
  return {profile,id:saved?.id||null,source:'profiles'};
}
