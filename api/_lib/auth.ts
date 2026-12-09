import {createHash} from 'node:crypto';
import {abortable,requestTimeout} from './deadline.js';
const PUBLIC_KEY=()=>process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||'';

export class AuthError extends Error{
  status: number;
  retryAfter?: number;
  constructor(message='Authentication required.',status=401){super(message);this.name='AuthError';this.status=status}
}

export function authConfigured(){return !!(process.env.SUPABASE_URL&&PUBLIC_KEY())}
export function bearerToken(req: any){
  const raw=String(req?.headers?.authorization||req?.headers?.Authorization||'');
  const match=raw.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim()||'';
}

export async function requireUser(req: any,{signal}: {signal?: AbortSignal}={}){
  if(!authConfigured()){
    throw new AuthError('Authentication is not configured.',503);
  }
  const token=bearerToken(req);
  if(!token)throw new AuthError();
  const key=createHash('sha256').update(token).digest('hex');
  const known=verifiedTokens.get(key);
  if(known&&known.until>Date.now())return {...known.user,token};
  const timeout=requestTimeout(8000,signal);
  try{
    timeout.signal.throwIfAborted();
    const response=await abortable(fetch(`${process.env.SUPABASE_URL}/auth/v1/user`,{
      signal:timeout.signal,
      headers:{apikey:PUBLIC_KEY(),Authorization:`Bearer ${token}`}
    }),timeout.signal);
    if(!response.ok)throw new AuthError('Your session has expired. Please sign in again.',401);
    const user=await abortable(response.json(),timeout.signal);
    if(!user?.id)throw new AuthError();
    rememberVerified(key,token,{id:user.id,email:user.email||null,mode:'authenticated'});
    return {id:user.id,email:user.email||null,token,mode:'authenticated'};
  }catch(error){
    if(signal?.aborted)throw signal.reason;
    if(error instanceof AuthError)throw error;
    if(error?.name==='AbortError')throw new AuthError('Authentication check timed out. Please try again.',503);
    throw new AuthError('Could not verify your session. Please try again.',503);
  }finally{timeout.dispose()}
}

// A warm function instance remembers a verified token briefly, so a page that
// opens with several API calls checks the session with Supabase once instead of
// once per call. Every database query still runs with the user's own token, so
// row-level security keeps enforcing expiry and access on its own.
const VERIFIED_TTL_MS=60_000;
const verifiedTokens=new Map<string,{until:number;user:{id:string;email:string|null;mode:string}}>();
function tokenExpiry(token: string){
  try{const exp=JSON.parse(Buffer.from(token.split('.')[1]||'','base64url').toString('utf8'))?.exp;return Number.isFinite(exp)?exp*1000:0}catch{return 0}
}
function rememberVerified(key: string,token: string,user: {id:string;email:string|null;mode:string}){
  const until=Math.min(Date.now()+VERIFIED_TTL_MS,tokenExpiry(token)||0);
  if(until<=Date.now())return;
  if(verifiedTokens.size>=500)verifiedTokens.delete(verifiedTokens.keys().next().value!);
  verifiedTokens.set(key,{until,user});
}
export function forgetVerifiedTokens(){verifiedTokens.clear()}

export function respondAuthError(res: any, error: any){
  if(!(error instanceof AuthError))return false;
  const retryAfter = error.retryAfter;
  if(retryAfter)res.setHeader('Retry-After',String(retryAfter));
  res.status(error.status||401).json({error:error.message,code:error.status===429?'RATE_LIMITED':error.status===403?'HOUSEHOLD_REQUIRED':'AUTH_REQUIRED'});
  return true;
}

export function publicAuthConfig(){
  const key=PUBLIC_KEY();
  return {enabled:!!(process.env.SUPABASE_URL&&key),supabaseUrl:process.env.SUPABASE_URL||null,publishableKey:key||null};
}
