import {canOpenPostLink} from '../_aio_post_link_projection.js';
import {publicPluginKey,servePublicPlugin} from '../_aio_free_plugins_v1.js';
import {coreAdmitDownload} from '../_aio_security_core_v1.js';
import {initAccess,sessionUser,getStatus} from '../_aio_account_access.js';
import {queueIssuedFileAudit} from '../_aio_owner_downloads.js';
import {activeSharedHold,logSecurity,reviewPaidSessionSharing} from '../_aio_security_journal.js';
import {monitorDownload} from '../_aio_security_v6.js';
import {checkAnonymousFileBurst,anonymousDeniedResponse} from '../_aio_anon_shield_v1.js';
import {recordDistributedAnonymousDenied} from '../_aio_distributed_monitor_v1.js';
import {privateStorageEnabled,readPrivateFile,isVipOnly,isRetired,vipAllowed} from '../_aio_private_files.js';
import {isAioPanelIpkAlias,PUBLIC_IPK_PATH} from '../_aio_panel_public_v1.js';
import {authorizeRange} from '../_aio_range_issue_v1.js'; // AIO_PUBLIC_PANEL_V1
const IMG=/\.(?:png|jpe?g|webp|gif|svg|avif)$/i;
const NO_CACHE={'Cache-Control':'private, no-store'};
function accessDenied(message,status=403){
  return new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8',...NO_CACHE}});
}
function redirectToInformation(req,kind){
  const url=new URL(req.url), destination=new URL('/downloads.html',url.origin);
  destination.searchParams.set(kind,'1');
  let filename='plik';
  try{filename=decodeURIComponent(url.pathname.split('/').pop()||'plik').slice(0,100);}
  catch(_){filename='plik';}
  destination.searchParams.set('aio_file',filename);
  return new Response(null,{status:302,headers:{Location:destination.toString(),'Cache-Control':'no-store'}});
}
function protectedFile(req){
  const url=new URL(req.url);
  let path=url.pathname;
  try{path=decodeURIComponent(path);}catch(_){return true;}
  if(!/^\/pliki\//i.test(path))return false;
  return !IMG.test(path); // logo, ikony i inne obrazy są publicznymi zasobami strony
}
async function handle(context){
  const {request,env}=context;
  // AIO_PUBLIC_PANEL_V1: standard AIO Panel IPK (also old /pliki/ aliases)
  // goes to the public counted gateway before authentication. DEB is unchanged.
  if(isAioPanelIpkAlias(new URL(request.url).pathname))
    return new Response(null,{status:302,headers:{Location:PUBLIC_IPK_PATH,'Cache-Control':'private, no-store'}});
  const path=new URL(request.url).pathname;
  if(isRetired(path))return accessDenied('Wersja 1.0.0 została wycofana. Aktualną wersję znajdziesz w dziale Listy kanałów.',410);
  const vipOnly=isVipOnly(path);
  const publicKey=vipOnly?null:publicPluginKey(new URL(request.url).pathname);
  if(publicKey){
    try{return await servePublicPlugin(context,publicKey);}
    catch(error){console.error('[AIO public author plugin]',error?.message);return accessDenied('Nie udało się odczytać publicznego pliku.',503);}
  }
  if(!protectedFile(request))return context.next();
  let speedAsset=null, handedOff=false;
  try{
    await initAccess(env);
    const user=await sessionUser(request,env);
    if(!user){
      // Rate-limit only unauthorized /pliki/ requests; never globally ban a shared IP.
      // A DB failure does NOT fall back to handing out the protected file.
      const anon=await checkAnonymousFileBurst(env,request);
      if(anon.blocked)return anonymousDeniedResponse(anon,request.method);
      // Brak "próbnego" pobrania dla gości, także po wejściu bezpośrednio w URL.
      if(request.method==='HEAD')return accessDenied('Pobieranie wymaga zalogowania w AIO.',401);
      // Best-effort distributed telemetry; a write failure never grants the file.
      await recordDistributedAnonymousDenied(env,request)
        .catch(e=>console.error('[AIO distributed monitor]',String(e?.message||e).slice(0,150)));
      await logSecurity(env,request,"download_denied",null,"Bez sesji");
      return redirectToInformation(request,'aio_login');
    }
    // V6: konto właściciela zawsze wyłączone; decyzje tylko po uwierzytelnionym ID konta.
    if(request.method==='GET'){
      const burst=await monitorDownload(env,request,user.id);
      if(burst.blocked)return accessDenied('Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.',403);
    }
    const hold=(user.is_owner===true&&user.role==='admin')?null:await activeSharedHold(env,request,user.id);
    if(hold){
      if(request.method==='GET'){
        const burst=await monitorDownload(env,request,user.id,{denied:true});
        if(burst.blocked)return accessDenied('Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.',403);
      }
      if(request.method!=="HEAD")await logSecurity(env,request,"download_hold",user.id);
      return accessDenied('Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.',403);
    }
    const state=await getStatus(env,user.id);
    if(vipOnly && state.email_verified!==false && !vipAllowed(state)){
      if(request.method==='GET')await logSecurity(env,request,'download_denied',user.id,'Wymagany VIP — AIO TVP Live');
      return accessDenied('AIO TVP Live wymaga aktywnego VIP. Dostęp 7 dni nie obejmuje tej wtyczki.',403);
    }
    if(state.email_verified!==false && !canOpenPostLink(state)){
      if(request.method==='HEAD')return accessDenied('Ten plik wymaga aktywnego VIP lub dostępu 7 dni.',403);
      await logSecurity(env,request,'download_denied',user.id,'Wymagany VIP lub dostęp 7 dni');
      return redirectToInformation(request,'aio_paid');
    }
    const admitFile=async()=>{
      const current=await getStatus(env,user.id);
      if(vipOnly&&!vipAllowed(current))return {allowed:false,reason:'vip_required'};
      if(!canOpenPostLink(current))return {allowed:false,reason:'paid_required'};
      const admission=await coreAdmitDownload(env,request,user.id,current);
      return admission.allowed?{allowed:true,reason:current.owner===true?'owner':current.vip===true?'vip':'grant'}:admission;
    };
    if(request.method==='GET' && state.active===true && state.owner!==true){
      const sharing=await reviewPaidSessionSharing(env,request,user.id,true);
      if(sharing){await logSecurity(env,request,'download_hold',user.id,'Płatne konto — współdzielenie');return accessDenied('Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.',403);}
    }
    if(state.email_verified===false){
      if(request.method==='GET'){
        const burst=await monitorDownload(env,request,user.id,{denied:true});
        if(burst.blocked)return accessDenied('Dostęp do pobierania jest obecnie ograniczony. Skontaktuj się z nami.',403);
      }
      if(request.method!=="HEAD")await logSecurity(env,request,"download_denied",user.id,"E-mail niezweryfikowany");
      if(request.method==='HEAD')return accessDenied('Najpierw potwierdź adres e-mail.',403);
      return redirectToInformation(request,'aio_verify_email');
    }
    const fileKey=new URL(request.url).pathname;
    const admitted=await coreAdmitDownload(env,request,user.id,state);
    if(!admitted.allowed)return accessDenied('Dostęp do pobierania jest obecnie ograniczony.',403);
    // Private files never delegate to the static site. Misconfiguration is a service error.
    if(!privateStorageEnabled(env))return accessDenied('Prywatny magazyn plików nie jest jeszcze gotowy.',503);
    const asset=await readPrivateFile(request,env,state);
    if(request.method==='HEAD')return asset; // HEAD zwraca jedynie metadane
    if(asset.status!==200 && asset.status!==206)return asset;
    speedAsset=asset;
    const contentType=String(asset.headers.get('content-type')||'').toLowerCase();
    if(contentType.startsWith('text/html')){
      await asset.body?.cancel().catch(()=>{});return accessDenied('Nieprawidłowy typ pliku w magazynie.',502);
    }
    // A resumed range must still be entitled now; a legacy FREE lease cannot grant access.
    const current=await admitFile();
    if(!current.allowed)return current.reason==='paid_required'?redirectToInformation(request,'aio_paid'):accessDenied('Dostęp do pobierania jest obecnie ograniczony.',403);
    const permit=asset.status===206
      ?await authorizeRange(env,request,user.id,fileKey,admitFile)
      :current;
    if(!permit.allowed){
      if(permit.reason==='range_pending')return accessDenied('Pierwszy fragment jest przetwarzany. Ponów pobieranie.',503);
      return accessDenied('Dostęp do pobierania jest obecnie ograniczony.',403);
    }
    const headers=new Headers(asset.headers);headers.set('Cache-Control','private, no-store');
    let issued=new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers});
    if(!permit.range_chunk){
      issued=queueIssuedFileAudit(context,user.id,'account_7d',issued,permit.reason)||issued;
      await logSecurity(env,request,"download_issued",user.id,permit.reason);
    }else{
      issued=queueIssuedFileAudit(context,user.id,'account_7d',issued,current.reason,true)||issued;
    }
    handedOff=true;
    return issued;
  }catch(error){
    console.error('AIO Access V4 download',error?.message);
    return accessDenied('Nie można zweryfikować dostępu. Spróbuj ponownie za chwilę.',503);
  }finally{
    if(!handedOff){
      try{await speedAsset?.body?.cancel();}catch{}
    }
  }
}
export const onRequestGet=handle;
export const onRequestHead=handle;
export const onRequest=context=>['GET','HEAD'].includes(context.request.method)?handle(context):
  new Response(null,{status:405,headers:{Allow:'GET, HEAD',...NO_CACHE}});
