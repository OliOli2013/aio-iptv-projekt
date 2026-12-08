/* One-use, session-bound download ticket. No GET to arbitrary supplied URLs. */
import {canOpenPostLink} from '../_aio_post_link_projection.js';
import {initAccess,sessionUser,getStatus} from '../_aio_account_access.js';
import {coreAdmitDownload} from '../_aio_security_core_v1.js';
import {reviewPaidSessionSharing,logSecurity} from '../_aio_security_journal.js';
import {monitorDownload} from '../_aio_security_v6.js';
import {ensurePostLinkSchema,safePostFileName,paidFileMessage} from '../_aio_post_links_v5.js';
import {readTicket,takeTicket,verifyTicketSource} from '../_aio_external_speed_v1.js';
const headers={'Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(msg,status=403)=>new Response(msg,{status,headers});
const denied=p=>fail(p.reason==='limit'?'Wykorzystano limit darmowych pobrań.': 'Dostęp do pobierania jest obecnie ograniczony.',p.reason==='limit'?429:403);
async function record(env,uid,t,reason){
 // Historical accounting retains the same table as original post link handoffs.
 try{
  const u=new URL(t.href),db=env.COMMUNITY_DB;
  if(t.source==='post'){
   await ensurePostLinkSchema(env);
   await db.prepare(`INSERT INTO aio_post_link_handoffs(id,user_id,post_id,host,file_name,reason,created_at,kind) VALUES(?,?,?,?,?,?,?,'external')`).bind(crypto.randomUUID(),uid,t.source_id,u.hostname.slice(0,160),safePostFileName(t.href),reason,new Date().toISOString()).run();
   await db.prepare('DELETE FROM aio_post_link_handoffs WHERE created_at<?').bind(new Date(Date.now()-90*86400000).toISOString()).run();
  }else await db.prepare(`INSERT INTO aio_link_events_v1(id,user_id,source,source_id,event,host,file_name,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(),uid,t.source,t.source_id,'external_handoff',u.hostname.slice(0,160),safePostFileName(t.href),reason,new Date().toISOString()).run();
 }catch(e){console.error('[AIO external audit]',String(e?.message||e).slice(0,100));}
}
export async function onRequestGet(context){
 const {request,env}=context;
 try{
  const h=request.headers,site=h.get('Sec-Fetch-Site');
  const notice='Otwórz ponownie link w poście i wybierz „Otwórz w nowej karcie”.';
  if(/prefetch|prerender/i.test((h.get('Sec-Purpose')||'')+' '+(h.get('Purpose')||'')))return fail(notice);
  const externalContext=site==='cross-site';
  // Android may hand an explicit new-tab navigation to another browser context.
  // Limit this to a user-activated top-level document, never a fetch/iframe, and
  // require a normal, session-bound, current post ticket before permitting it.
  const ref=h.get('Referer');
  let ownRef=!ref;
  if(ref){try{ownRef=new URL(ref).origin===new URL(request.url).origin;}catch(_){ownRef=false;}}
  if(externalContext&&(!ownRef||h.get('Sec-Fetch-Mode')!=='navigate'||
      h.get('Sec-Fetch-Dest')!=='document'||h.get('Sec-Fetch-User')!=='?1'))return fail(notice);
  if(request.headers.has('Range'))return fail('Ten transfer nie obsługuje wznawiania. Otwórz ponownie link w poście.',416);
  const url=new URL(request.url),token=url.searchParams.get('t')||'';
  if(!/^[a-f0-9-]{36}$/i.test(token))return fail('Nieprawidłowy bilet pobrania.',400);
  await initAccess(env);const user=await sessionUser(request,env);if(!user)return fail('Zaloguj się do AIO.',401);
  const t=await readTicket(env,token,user.id);if(!t)return fail('Bilet wygasł lub został użyty. Otwórz ponownie link w poście.',410);
  if(externalContext&&t.source!=='post')return fail(notice);
  if(!await verifyTicketSource(env,t,url.origin))return fail('Link nie jest już dostępny w opublikowanej treści.');
  const state=await getStatus(env,user.id);
  if(!canOpenPostLink(state))return fail(paidFileMessage(t.href),403);
  const admission=await coreAdmitDownload(env,request,user.id,state);if(!admission.allowed)return denied(admission);
  if(await reviewPaidSessionSharing(env,request,user.id,state.owner!==true))return fail('Dostęp do pobierania jest ograniczony.');
  const burst=await monitorDownload(env,request,user.id);if(burst.blocked)return fail('Dostęp do pobierania jest ograniczony.');
  if(!await takeTicket(env,token,user.id))return fail('Bilet został już użyty.',410);
  const fresh=await getStatus(env,user.id);
  if(!canOpenPostLink(fresh))return fail(paidFileMessage(t.href),403);
  const freshAdmission=await coreAdmitDownload(env,request,user.id,fresh);if(!freshAdmission.allowed)return denied(freshAdmission);
  const reason=fresh.owner?'owner':fresh.vip?'vip':'grant';
  await record(env,user.id,t,reason);
  await logSecurity(env,request,'external_link_handoff',user.id,'Zewnętrzne źródło – dostęp aktywny').catch(()=>{});
  return new Response(null,{status:302,headers:{'Location':t.href,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
 }catch(e){console.error('[AIO external download]',String(e?.message||e).slice(0,120));return fail('Nie udało się przygotować pobierania. Spróbuj ponownie.',503);}
}
export const onRequestHead=()=>fail('Wymagane pobieranie GET.',405);
export const onRequest=context=>context.request.method==='GET'?onRequestGet(context):fail('Wymagane pobieranie GET.',405);
