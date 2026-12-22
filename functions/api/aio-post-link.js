import {isVipOnly,isRetired,vipAllowed,vipFileLabel} from '../_aio_private_files.js';
import {recordDelivery} from '../_aio_delivery_audit_v2.js';
import {coreAdmitDownload} from '../_aio_security_core_v1.js';
/* AIO Access V5: verified post links with active membership for protected materials.
 * Locally served files are debited by /pliki/ only on a successful 200/206 GET.
 * For external files, a debit means URL handoff, not third-party delivery.
 */
import {json,ensureSchema} from '../_community.js';
import {sessionUser,getStatus} from '../_aio_account_access.js';
import {activeSharedHold,logSecurity,reviewPaidSessionSharing} from '../_aio_security_journal.js';
import {monitorDownload} from '../_aio_security_v6.js';
import {recordPostFileClickV1} from '../_aio_post_file_stats_v1.js';
import {linksInPost,normalizePostLink,classifyPostLink,ensurePostLinkSchema,safePostFileName} from '../_aio_post_links_v5.js';
import {prepareExternal} from '../_aio_external_speed_v1.js';
import {projectLinkText,projectPostText,canOpenPostLink} from '../_aio_post_link_projection.js';
import {isOfficialAioPanelIpkUrl,PUBLIC_IPK_PATH} from '../_aio_panel_public_v1.js'; // AIO_PUBLIC_PANEL_V1
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
function result(obj,code=200){return json(obj,code,HEADERS)}
function sameOrigin(req){const origin=req.headers.get('Origin');return (!origin||origin===new URL(req.url).origin)&&req.headers.get('Sec-Fetch-Site')!=='cross-site'}
/* V1.2: await only the independent telemetry write. A failure cannot deny a link,
 * consume a quota, change a block, or modify the existing download decision.
 * In Pages Functions a detached waitUntil reference could drop the write silently.
 */
async function recordClickSafely(env,data){
  try{
    await recordPostFileClickV1(env,data);
    return true;
  }catch(err){
    console.error('AIO Post File Stats write failed:',String(err?.message||err).slice(0,180));
    return false;
  }
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return result({ok:false,error:'Niedozwolone źródło żądania.'},403);
  if(!(request.headers.get('content-type')||'').toLowerCase().includes('application/json'))return result({ok:false,error:'Wymagany JSON.'},415);
  try{
    await ensureSchema(env);
    const body=await request.json().catch(()=>({}));
    const postId=String(body.post_id||'');
    const commentId=String(body.comment_id||'');
    const input=String(body.href||'');
    if(postId.length<8||postId.length>100||commentId.length>100||input.length>2000)return result({ok:false,error:'Nieprawidłowy link posta.'},400);
    const user=await sessionUser(request,env);
    if(!user)return result({ok:false,login_required:true,error:'Zaloguj się, aby otworzyć link. Wymagany aktywny VIP lub dostęp 7 dni.'},401);
    const status=await getStatus(env,user.id);
    if(status.email_verified!==true)return result({ok:false,email_verification_required:true,error:'Najpierw potwierdź e-mail.'},403);
    if(!canOpenPostLink(status))return result({ok:false,post_paid_only:true,
      error:'Linki w postach są dostępne tylko z aktywnym VIP lub dostępem 7 dni.'},403);
    const post=await env.COMMUNITY_DB.prepare(`SELECT id,title,content,status,kind FROM community_posts WHERE id=? AND status='published' LIMIT 1`).bind(postId).first();
    if(!post)return result({ok:false,error:'Nie znaleziono opublikowanego posta.'},404);
    // Fail closed: verify the current published post OR an approved comment under it.
    let sourceContent=post.content;
    if(commentId){
      const comment=await env.COMMUNITY_DB.prepare("SELECT content FROM community_comments WHERE id=? AND post_id=? AND status='published' LIMIT 1").bind(commentId,postId).first();
      if(!comment)return result({ok:false,error:'Nie znaleziono opublikowanego komentarza.'},404);
      sourceContent=comment.content;
    }
    let targets=[];
    if(commentId)projectLinkText(sourceContent,{targets});
    else targets=projectPostText(sourceContent,post.title).targets;
    const index=body.link_index;
    const hasIndex=Number.isInteger(index)&&index>=0&&index<10000;
    const target=hasIndex?targets[index]:input;
    const clicked=normalizePostLink(target);
    if(!clicked || /^ftp:/i.test(target||'') || (!hasIndex&&!linksInPost(sourceContent).includes(clicked.href)))
      return result({ok:false,error:'Link nie występuje już w aktualnej treści posta.'},404);
    if(clicked.origin===new URL(request.url).origin&&isVipOnly(clicked.pathname)){
      if(isRetired(clicked.pathname))return result({ok:false,retired:true,error:'Wydanie zostało wycofane.'},410);
      if(!vipAllowed(status))return result({ok:false,vip_required:true,error:vipFileLabel(clicked.pathname)+' wymaga aktywnego VIP.'},403);
    }
    const classified=classifyPostLink(clicked.href,new URL(request.url).origin);
    if(classified.kind==='invalid')return result({ok:false,error:'Nieprawidłowy link.'},400);
    // AIO_PUBLIC_PANEL_V1: only a verified link in a published post/comment to
    // the official standard AIO Panel IPK is exempt; count at destination GET.
    if(isOfficialAioPanelIpkUrl(clicked.href,new URL(request.url).origin)){
      const recorded=await recordClickSafely(env,{postId,userId:user.id,kind:classified.kind,url:clicked.href});
      return result({ok:true,kind:'public',href:PUBLIC_IPK_PATH,counted:false,stats_recorded:recorded,
        note:'Przekazanie do oficjalnego instalatora.'});
    }
    // Editorial links are gated above; opening them never spends download quota.
    if(classified.kind==='info'){
      const statsRecorded=await recordClickSafely(env,{postId,userId:user.id,kind:'info',url:clicked.href});
      return result({ok:true,kind:'info',href:clicked.href,counted:false,stats_recorded:statsRecorded});
    }
    const statsRecorded=await recordClickSafely(env,{postId,userId:user.id,kind:classified.kind,url:clicked.href});
    if(classified.kind==='external'){
      await recordDelivery({env},{event:'post_external_click',file:'post-'+postId,source:commentId?'comment':'post',
        access:status.owner?'owner':status.vip?'vip':'grant',status:0});
    }
    // External-file handoffs also count toward the V6 authenticated burst threshold.
    const burst=await monitorDownload(env,request,user.id);
    if(burst.blocked)return result({ok:false,restricted:true,error:'Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.'},403);
    const hold=(user.is_owner===true&&user.role==='admin')?null:await activeSharedHold(env,request,user.id);
    if(hold)return result({ok:false,restricted:true,error:'Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.'},403);
    const paidHold=await reviewPaidSessionSharing(env,request,user.id,status.active===true && status.owner!==true);
    if(paidHold)return result({ok:false,restricted:true,error:'Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.'},403);
    // AIO_MULTIKONTA_V2 — zablokowany jest również zewnętrzny darmowy link.
    if(status.review_pending&&!status.active)return result({ok:false,restricted:true,error:'Dostęp do tej funkcji jest obecnie ograniczony. Skontaktuj się z administracją.'},403);
    if(classified.kind==='local'){
      // No debit here: the actual Cloudflare /pliki/ handler validates and debits on GET.
      const local=new URL(classified.url);local.searchParams.set('aio_post',postId);
      if(commentId)local.searchParams.set('aio_comment',commentId); // already verified above
      return result({ok:true,kind:'local',href:local.href,counted:false,accounted_by:'file_server',stats_recorded:statsRecorded});
    }
    const managed=await prepareExternal(env,user,status,{source:'post',sourceId:postId,commentId,href:clicked.href});
    if(managed)return result(managed.data,managed.status);
    const current=await getStatus(env,user.id);
    if(!canOpenPostLink(current))return result({ok:false,post_paid_only:true,error:'Wymagany aktywny VIP lub dostęp 7 dni.'},403);
    const admission=await coreAdmitDownload(env,request,user.id,current);
    if(!admission.allowed)return result({ok:false,restricted:true,error:'Dostęp do pobierania jest obecnie ograniczony.'},403);
    const permit={reason:current.owner===true?'owner':current.vip===true?'vip':'grant'};
    try {await ensurePostLinkSchema(env);
    await env.COMMUNITY_DB.prepare(`INSERT INTO aio_post_link_handoffs
      (id,user_id,post_id,host,file_name,reason,created_at,kind)
      VALUES(?,?,?,?,?,?,?,'external')`).bind(
        crypto.randomUUID(),user.id,postId,clicked.hostname.slice(0,160),
        safePostFileName(clicked.href),String(permit.reason||'free').slice(0,24),new Date().toISOString()
      ).run();
    await env.COMMUNITY_DB.prepare('DELETE FROM aio_post_link_handoffs WHERE created_at<?')
      .bind(new Date(Date.now()-90*86400000).toISOString()).run();
    }catch(auditError){console.error('AIO post link audit:',String(auditError?.message||auditError).slice(0,130));}
    await logSecurity(env,request,'post_link_handoff',user.id,'Przekazano plik z posta do zewnętrznego serwera');
    return result({ok:true,kind:'external',href:clicked.href,counted:permit.reason==='free',reason:permit.reason,
      stats_recorded:statsRecorded,
      note:'Otwarcie linku zewnętrznego; AIO nie potwierdza ukończenia pobierania.'});
  }catch(e){
    console.error('AIO post link V5',String(e?.message||e).slice(0,200));
    return result({ok:false,error:'Nie udało się zweryfikować linku z posta.'},503);
  }
}
export async function onRequestGet(){return result({ok:false,error:'Wymagane żądanie POST.'},405)}
