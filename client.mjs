import {config} from './config.js';
let session=null;
const demo=config.demo===true&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const base=(config.url||'').replace(/\/$/,'');
const key=config.publishableKey;
const ready=demo||(/^https:\/\/[^/]+$/.test(base)&&typeof key==='string'&&key.startsWith('sb_publishable_'));
// Invite tokens stay in memory. Remove the fragment from the browser URL immediately.
const fragment=new URLSearchParams(location.hash.replace(/^#/,''));
const setupToken=['invite','recovery'].includes(fragment.get('type'))?fragment.get('access_token'):null;
if(fragment.has('access_token'))history.replaceState(null,'',location.pathname+location.search);
export const hasPasswordSetup=!!setupToken&&!demo;
async function json(url,method,body,access){
 const headers={'Content-Type':'application/json'};
 if(!demo)headers.apikey=key;
 if(access)headers.Authorization='Bearer '+access;
 const r=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 const result=await r.json().catch(()=>null);
 if(!r.ok)throw Error(result?.error||result?.msg||result?.message||'無法連線，請稍後再試。');
 return result;
}
async function signIn(email,password){
 const data=await json(demo?'/demo-auth':base+'/auth/v1/token?grant_type=password','POST',{email,password});
 if(!data?.access_token||!data?.refresh_token)throw Error('登入未完成。');
 session={access:data.access_token,refresh:data.refresh_token,expires:Date.now()+(data.expires_in||3600)*1000,email};
 return {token:'signed-in',initial:false};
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
  if(demo)throw Error('本機假資料預覽不寄送郵件。');
  return (await json(base+'/functions/v1/course-api','POST',{action:'invite',payload:{email:payload.email.trim()}})).result;
 }
 if(action==='setupPassword'){
  if(!hasPasswordSetup||typeof payload.password!=='string'||payload.password.length<12)throw Error('請使用有效邀請連結並設定至少 12 碼密碼。');
  await json(base+'/auth/v1/user','PUT',{password:payload.password},setupToken);
  try{await json(base+'/auth/v1/logout?scope=local','POST',undefined,setupToken);}catch{}
  return true;
 }
 if(action==='logout'){const previous=session;session=null;if(!demo&&previous)try{await json(base+'/auth/v1/logout?scope=local','POST',undefined,previous.access);}catch{}return true;}
 if(action==='password'){
  if(demo)throw Error('假資料模式不變更帳號密碼。');
  if(!session||payload.password.length<12)throw Error('請設定至少 12 碼的新密碼。');
  await signIn(session.email,payload.old);await json(base+'/auth/v1/user','PUT',{password:payload.password},session.access);await courseCall('logout');return true;
 }
 await refresh();
 const response=await json(demo?'/demo-api':base+'/functions/v1/course-api','POST',{action,payload},session?.access);
 return response.result;
}
export const isDemo=demo;
