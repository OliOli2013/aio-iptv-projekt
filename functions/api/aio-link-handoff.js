import {isVipOnly,isRetired,vipAllowed,vipFileLabel} from '../_aio_private_files.js';
import {recordDelivery} from '../_aio_delivery_audit_v2.js';
import {publicPluginLink} from '../_aio_free_plugins_v1.js';
import {canOpenPostLink} from '../_aio_post_link_projection.js';
import {coreAdmitDownload} from '../_aio_security_core_v1.js';
import {json} from '../_community.js';
import {initAccess,sessionUser,getStatus} from '../_aio_account_access.js';
import {activeSharedHold,logSecurity,reviewPaidSessionSharing} from '../_aio_security_journal.js';
import {monitorDownload} from '../_aio_security_v6.js';
import {checkAnonymousFileBurst} from '../_aio_anon_shield_v1.js';
import {linksInPost,normalizePostLink,classifyPostLink,safePostFileName} from '../_aio_post_links_v5.js';
import {prepareExternal} from '../_aio_external_speed_v1.js';
import {paidFileMessage} from '../_aio_post_links_v5.js';
import {isOfficialAioPanelIpkUrl,PUBLIC_IPK_PATH} from '../_aio_panel_public_v1.js';

const EXTRA={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>json(data,status,EXTRA);
function sameOrigin(req){const origin=req.headers.get('Origin');return (!origin||origin===new URL(req.url).origin)&&req.headers.get('Sec-Fetch-Site')!=='cross-site';}
async function event(env,source,sourceId,userId,kind,url,reason=''){
  // Telemetry must not block or debit a user. Do not save raw IP or URL.
  try{
    await env.COMMUNITY_DB.prepare(`INSERT INTO aio_link_events_v1
      (id,user_id,source,source_id,event,host,file_name,reason,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).bind(
        crypto.randomUUID(),userId||null,source,sourceId||'',kind,
        url.hostname.toLowerCase().slice(0,160),safePostFileName(url.href),
        String(reason||'').slice(0,28),new Date().toISOString()).run();
    if(Math.random()<0.02)await env.COMMUNITY_DB.prepare('DELETE FROM aio_link_events_v1 WHERE created_at<?')
      .bind(new Date(Date.now()-90*86400000).toISOString()).run().catch(()=>{});
  }catch(e){console.error('[AIO link click telemetry]',String(e?.message||e).slice(0,120));}
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return reply({ok:false,error:'Niedozwolone źródło żądania.'},403);
  if(!(request.headers.get('content-type')||'').toLowerCase().includes('application/json'))return reply({ok:false,error:'Wymagany JSON.'},415);
  try{
    const body=await request.json().catch(()=>({}));
    const source=String(body.source||'');
    if(!['catalog','chat'].includes(source))return reply({ok:false,error:'Nieprawidłowe źródło linku.'},400);
    const messageId=String(body.message_id||'');
    const clicked=normalizePostLink(body.href);
    if(!clicked)return reply({ok:false,error:'Nieprawidłowy adres URL.'},400);
    const site=new URL(request.url).origin;
    const vipFile=clicked.origin===site&&isVipOnly(clicked.pathname);
    if(vipFile&&isRetired(clicked.pathname))return reply({ok:false,retired:true,error:'Wydanie zostało wycofane.'},410);
    if(source==='catalog'&&!vipFile){
      const publicLink=publicPluginLink(clicked.href,site);
      if(publicLink){await event(env,source,messageId,null,'click',clicked,'public');return reply({ok:true,kind:'public',href:publicLink,counted:false});}
    }
    await initAccess(env);
    const user=await sessionUser(request,env);
    if(source==='chat'){
      if(!user)return reply({ok:false,login_required:true,error:'Zaloguj się, aby otworzyć link z czatu.'},401);
      if(messageId.length<8||messageId.length>100)return reply({ok:false,error:'Nieprawidłowa wiadomość.'},400);
      const msg=await env.COMMUNITY_DB.prepare(`SELECT content FROM community_chat_messages
        WHERE id=? AND status='published' LIMIT 1`).bind(messageId).first();
      if(!msg || !linksInPost(msg.content).includes(clicked.href))
        return reply({ok:false,error:'Link nie występuje w aktualnej wiadomości.'},403);
    }
    if(isOfficialAioPanelIpkUrl(clicked.href,site)){
      await event(env,source,messageId,null,'click',clicked,'public_panel');
      return reply({ok:true,kind:'public',href:PUBLIC_IPK_PATH,counted:false});
    }
    const classified=classifyPostLink(clicked.href,site);
    if(classified.kind==='invalid')return reply({ok:false,error:'Nieprawidłowy adres URL.'},400);
    // Catalog actions originate from download-labelled buttons: an external
    // handoff still counts if the provider URL has no recognizable extension.
    let kind=classified.kind;
    if(source==='catalog' && clicked.origin!==site && kind==='info')kind='external';
    // Do not create an authenticated redirect to arbitrary internal endpoints.
    if(vipFile)kind='local';
    if(clicked.origin===site && kind==='info'){
      await event(env,source,messageId,user?.id||null,'click',clicked,'info');
      return reply({ok:true,kind:'info',href:clicked.href,counted:false});
    }
    await event(env,source,messageId,user?.id||null,'click',clicked,kind);
    if(source==='catalog'&&kind==='external'){
      // Group the same destination without persisting external links or credentials.
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(clicked.origin+clicked.pathname));
      const key=Array.from(new Uint8Array(digest,0,10),b=>b.toString(16).padStart(2,'0')).join('');
      await recordDelivery({env},{event:'catalog_external_click',file:'catalog-'+key,source:'catalog',access:'protected',status:0});
    }
    if(kind==='info')return reply({ok:true,kind:'info',href:clicked.href,counted:false});
    if(!user){
      const anon=await checkAnonymousFileBurst(env,request);
      if(anon.blocked)return reply({ok:false,restricted:true,error:'Zbyt wiele prób. Spróbuj ponownie później.'},anon.status||429);
      return reply({ok:false,login_required:true,error:'Pobieranie wymaga zalogowania do AIO.'},401);
    }
    const status=await getStatus(env,user.id);
    if(status.email_verified===false)return reply({ok:false,email_verification_required:true,error:'Najpierw potwierdź e-mail.'},403);
    if(vipFile&&!vipAllowed(status))return reply({ok:false,vip_required:true,error:vipFileLabel(clicked.pathname)+' wymaga aktywnego VIP.'},403);
    if(!canOpenPostLink(status))return reply({ok:false,paid_required:true,external_unavailable:true,error:paidFileMessage(),support_url:'/support.html#wesprzyj-projekt'},403);
    const admitted=await coreAdmitDownload(env,request,user.id,status);
    if(!admitted.allowed)return reply({ok:false,restricted:true,error:'Dostęp do pobierania jest ograniczony.'},403);
    if(status.review_pending && !status.active)return reply({ok:false,restricted:true,error:'Dostęp do pobierania został wstrzymany.'},403);
    if(await activeSharedHold(env,request,user.id))return reply({ok:false,restricted:true,error:'Dostęp do pobierania jest ograniczony.'},403);
    const paid=await reviewPaidSessionSharing(env,request,user.id,status.active===true && status.owner!==true);
    if(paid)return reply({ok:false,restricted:true,error:'Dostęp do pobierania jest ograniczony.'},403);
    if(kind==='local'){
      const local=new URL(classified.url);
      return reply({ok:true,kind:'local',href:local.href,counted:false,accounted_by:'file_server'});
    }
    const burst=await monitorDownload(env,request,user.id);
    if(burst.blocked)return reply({ok:false,restricted:true,error:'Dostęp do pobierania jest ograniczony.'},403);
    const managed=await prepareExternal(env,user,status,{source,sourceId:messageId,href:clicked.href});
    if(managed)return reply(managed.data,managed.status);
    const fresh=await getStatus(env,user.id);
    if(!canOpenPostLink(fresh))return reply({ok:false,paid_required:true,external_unavailable:true,error:paidFileMessage(),support_url:'/support.html#wesprzyj-projekt'},403);
    const permit=await coreAdmitDownload(env,request,user.id,fresh);
    if(!permit.allowed)return reply({ok:false,restricted:true,error:'Dostęp do pobierania jest ograniczony.'},403);
    const reason=fresh.owner?'owner':fresh.vip?'vip':'grant';
    await event(env,source,messageId,user.id,'external_handoff',clicked,reason);
    await logSecurity(env,request,'external_link_handoff',user.id,source);
    return reply({ok:true,kind:'external',href:clicked.href,counted:false,reason});
  }catch(e){
    console.error('[AIO Unified Link Handoff]',String(e?.message||e).slice(0,200));
    return reply({ok:false,error:'Nie udało się zweryfikować linku.'},503);
  }
}
export async function onRequestGet(){return reply({ok:false,error:'Wymagany POST.'},405);}
