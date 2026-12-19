import {logSecurity} from '../_aio_security_journal.js';
import {guestDownloadResponse} from '../_aio_guest_download_v1.js';
import {trackDelivery} from '../_aio_delivery_audit_v2.js';
import {HEADERS,deny,fixedTarget,listRows,EDIT_IDS,protectedCatalogGate,catalogDeny,recordCatalogHandoff,fetchWithDeadline} from '../_aio_catalog_downloads_v2.js';
import {queuePublicPackageHandoff} from '../_aio_owner_downloads.js';
async function handle(context){
  const {request}=context;
  const url=new URL(request.url),id=url.searchParams.get('id')||'';
  const editor=url.searchParams.get('editor')==='1';
  if(url.searchParams.getAll('id').length!==1)return deny(404,'Nie ma takiego materiału.');
  const fixed=fixedTarget(id), list=/^list-[a-f0-9]{32}$/.test(id);
  if(!fixed&&!list || editor&&!list)return deny(404,'Nie ma takiego materiału.');
  // Public author release: only this pinned file bypasses paid membership.
  if(id==='skin-aiohd-500'&&fixed){
    const res=new Response(null,{status:302,headers:{...HEADERS,Location:fixed}});
    queuePublicPackageHandoff(context,res,'enigma2-plugin-skins-aiohd-next_5.0.0-r0_all.ipk');
    return res;
  }
  try{
    const gate=await protectedCatalogGate(context);
    if(!gate.user){
      if(gate.http===401){
        const response=await guestDownloadResponse(context,'catalog');
        if(response)return response;
      }
      return catalogDeny(request,gate,{inline:editor,label:list?'Lista kanałów':id.startsWith('multi-')?'System Multi-Click':'Skórka AIOHD NEXT'});
    }
    if(request.method==='HEAD')return new Response(null,{status:204,headers:HEADERS});
    if(fixed){
      await recordCatalogHandoff(context,gate,id.startsWith('multi-')?'System Multi-Click':'Skórka AIOHD NEXT',id);
      return new Response(null,{status:302,headers:{...HEADERS,Location:fixed}});
    }
    const selected=(await listRows()).find(x=>x.key===id);
    if(!selected)return deny(404,'Lista nie jest już dostępna w katalogu.');
    if(editor){
      if(!EDIT_IDS.has(selected.row.id)||selected.row.author!=='AIO Team')return deny(404,'Ta lista nie jest dostępna do edycji.');
      const upstream=await fetchWithDeadline(fetch,selected.item.href,{redirect:'manual',headers:{'User-Agent':'AIO-TunerHub-List-Editor'}},12000);
      const size=Number(upstream.headers.get('Content-Length'));
      if(upstream.status!==200||upstream.headers.has("content-range")||!upstream.body||!Number.isSafeInteger(size)||size<=0||size>38*1024*1024){
        await upstream.body?.cancel().catch(()=>{});
        return deny(502,'Nie można odczytać archiwum listy.');
      }
      const res=new Response(upstream.body,{headers:{...HEADERS,'Content-Type':'application/zip','Content-Length':String(size)}});
      const access=gate.state?.owner?'owner':gate.state?.vip?'vip':'grant';
      const intent=[request.headers.get('sec-purpose'),request.headers.get('purpose')].join(' ');
      if(!/prefetch|prerender/i.test(intent))
        await logSecurity(context.env,request,'download_issued',gate.user.id,'Edytor list • '+access);
      return trackDelivery(context,res,{file:selected.item.filename||id,access,userId:gate.user.id});
    }
    await recordCatalogHandoff(context,gate,'Lista kanałów',selected.item.filename||id);
    return new Response(null,{status:302,headers:{...HEADERS,Location:selected.item.href}});
  }catch(error){console.error('[AIO member downloads]',String(error?.message||error).slice(0,140));return deny(503,'Materiał lub weryfikacja dostępu chwilowo niedostępne.');}
}
export const onRequestGet=handle;
export const onRequestHead=handle;
export const onRequest=context=>['GET','HEAD'].includes(context.request.method)?handle(context):deny(405,'Wymagany GET lub HEAD.');
