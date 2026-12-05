import {config} from './config.js';
let session=null;
const demo=config.demo===true&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const base=(config.url||'').replace(/\/$/,'');
const key=config.publishableKey;
const ready=demo||(/^https:\/\/[^/]+$/.test(base)&&typeof key==='string'&&key.startsWith('sb_publishable_'));
// Invite tokens stay in memory. Remove the fragment from the browser URL immediately.
const setupTypes=new Set(['invite','recovery']);
export function readPasswordCallback(url){
 const search=new URLSearchParams(url.search),hash=new URLSearchParams(url.hash.replace(/^#/,''));
 if(search.has('error')||hash.has('error')||search.has('error_code')||hash.has('error_code'))return {invalid:true};
 const type=hash.get('type'),access=hash.get('access_token');
 if(setupTypes.has(type)&&access)return {access};
 const proof=search.get('token_hash'),proofType=search.get('type');
 if(setupTypes.has(proofType)&&/^[A-Za-z0-9_-]{16,256}$/.test(proof||''))return {proof,type:proofType};
 if(search.has('code')||search.has('token_hash')||hash.has('access_token')||setupTypes.has(type))return {invalid:true};
 return null;
}
const callback=readPasswordCallback(new URL(location.href));
let setupToken=callback?.access||null, setupProof=callback?.proof?{token_hash:callback.proof,type:callback.type}:null;
export let hasPasswordSetup=!!(setupToken||setupProof)&&!demo;
export const invalidPasswordCallback=!!callback?.invalid&&!demo;
if(callback){const clean=new URL(location.href);for(const k of ['code','token_hash','type','error','error_code','error_description'])clean.searchParams.delete(k);clean.hash='';history.replaceState(null,'',clean.pathname+clean.search);}
async function json(url,method,body,access){
 const headers={'Content-Type':'application/json'};
 if(!demo)headers.apikey=key;
 if(access)headers.Authorization='Bearer '+access;
 const r=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 const result=await r.json().catch(()=>null);
 if(!r.ok){const code=result?.error_code||result?.code||'';if(['otp_expired','bad_jwt','session_not_found','refresh_token_not_found'].includes(code))throw Error('驗證連結已失效或已使用，請重新寄送忘記密碼郵件。');if(code==='invalid_credentials')throw Error('帳號或密碼不正確。校內帳號請聯絡教導處。');if(code==='over_email_send_rate_limit'||r.status===429)throw Error('寄送過於頻繁，請稍候再試。');throw Error(result?.error_description||result?.msg||result?.message||result?.error||'無法連線，請稍後再試。');}
 return result;
}
async function signIn(email,password){
 email=loginAddress(email);
 const data=await json(demo?'/demo-auth':base+'/auth/v1/token?grant_type=password','POST',{email,password});
 if(!data?.access_token||!data?.refresh_token)throw Error('登入未完成。');
 session={access:data.access_token,refresh:data.refresh_token,expires:Date.now()+(data.expires_in||3600)*1000,email};
 return {token:'signed-in',initial:false};
}
const schoolDomain='@course.aimen.invalid';
export function loginAddress(value){
 const account=String(value||'').trim().toLowerCase();
 if(account.includes('@'))return account;
 if(!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(account))throw Error('請輸入校內帳號或行政電子郵件。');
 return account+schoolDomain;
}
async function refresh(){
 if(!session||session.expires>Date.now()+60000)return;
 try{const data=await json(base+'/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh});session={...session,access:data.access_token,refresh:data.refresh_token,expires:Date.now()+(data.expires_in||3600)*1000};}
 catch{session=null;throw Error('登入已過期，請重新登入。');}
}
export async function courseCall(action,payload={}){
 if(!ready)throw Error('尚未設定課務專用 Supabase。請使用本機假資料預覽或設定正式網址與公開金鑰。');
 if(action==='login')return signIn(payload.email.trim(),payload.password);
 if(action==='invite'){
  if(!payload.email.includes('@')||payload.email.toLowerCase().endsWith(schoolDomain))throw Error('校內帳號不需 Email 啟用，請聯絡教導處。');
  if(demo)throw Error('本機假資料預覽不寄送郵件。');
  return (await json(base+'/functions/v1/course-api','POST',{action:'invite',payload:{email:payload.email.trim()}})).result;
 }
 if(action==='recover'){
  if(!payload.email.includes('@')||payload.email.toLowerCase().endsWith(schoolDomain))throw Error('校內帳號請洽教導處重設密碼，不寄送電子郵件。');
  if(demo)throw Error('本機假資料不寄送郵件。');
  const redirect=location.origin+location.pathname;
  await json(base+'/auth/v1/recover?redirect_to='+encodeURIComponent(redirect),'POST',{email:payload.email.trim()});
  return '若帳號已啟用，請查收最新的重設密碼郵件。連結只能使用一次。';
 }
 if(action==='setupPassword'){
  if(!hasPasswordSetup||typeof payload.password!=='string'||payload.password.length<12)throw Error('請使用有效邀請連結並設定至少 12 碼密碼。');
  if(!setupToken&&setupProof){const data=await json(base+'/auth/v1/verify','POST',setupProof);setupToken=data?.access_token||null;setupProof=null;}
  if(!setupToken)throw Error('驗證連結無效，請重新寄送重設密碼郵件。');
  const changed=await json(base+'/auth/v1/user','PUT',{password:payload.password},setupToken);
  const previous=setupToken;setupToken=null;hasPasswordSetup=false;
  try{await json(base+'/auth/v1/logout?scope=local','POST',undefined,previous);}catch{}
  if(changed?.email){try{await signIn(changed.email,payload.password);return {signedIn:true};}catch{}}
  return {signedIn:false};
 }
 if(action==='logout'){const previous=session;session=null;if(!demo&&previous)try{await json(base+'/auth/v1/logout?scope=local','POST',undefined,previous.access);}catch{}return true;}
 if(action==='password'){
  if(demo)throw Error('假資料模式不變更帳號密碼。');
  if(!session||payload.password.length<12)throw Error('請設定至少 12 碼的新密碼。');
  if(session.email.endsWith(schoolDomain)){await json(base+'/functions/v1/course-api','POST',{action:'schoolPassword',payload:{old:payload.old,password:payload.password}},session.access);await courseCall('logout');return true;}
  await signIn(session.email,payload.old);await json(base+'/auth/v1/user','PUT',{password:payload.password},session.access);await courseCall('logout');return true;
 }
 await refresh();
 const response=await json(demo?'/demo-api':base+'/functions/v1/course-api','POST',{action,payload},session?.access);
 return response.result;
}
export const isDemo=demo;
