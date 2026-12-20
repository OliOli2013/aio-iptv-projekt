import {initAccess,sessionUser,getStatus} from './_aio_account_access.js';
import {canOpenPostLink} from './_aio_post_link_projection.js';
import {coreAdmitDownload} from './_aio_security_core_v1.js';
import {reviewPaidSessionSharing,logSecurity} from './_aio_security_journal.js';
import {monitorDownload} from './_aio_security_v6.js';

export const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export const deny=(status,copy)=>new Response(copy,{status,headers:{...HEADERS,'Content-Type':'text/plain; charset=utf-8'}});
const SYSTEM_IDS=new Set(['123','132','145','150','152','155','156','157','158','159','160','161']);
const MANIFEST='https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/manifest.json';
export const EDIT_IDS=new Set(['polska_13e_aio_panel','polska_13e_19e_aio_panel','polska_13e_19e_16e_23e_aio_panel']);
// Keep website attribution independent of the legacy tuner menu's author suffix.
const AIO_TEAM_LIST_FILES=new Map([
  ['polska_13e_aio_panel','Polska_13E_AIO_Panel.zip'],
  ['polska_13e_19e_aio_panel','Polska_13E_19E_AIO_Panel.zip'],
  ['polska_13e_19e_16e_23e_aio_panel','Polska_13E_19E_16E_23E_AIO_Panel.zip']
]);
export function fixedTarget(id){
  if(typeof id!=='string')return null;
  if(id.startsWith('multi-')&&SYSTEM_IDS.has(id.slice(6)))
    return 'https://multi-click.pl/index.php?controller=attachment&id_attachment='+id.slice(6)+'&bcf_download=1';
  if(id==='skin-aiohd-500')return 'https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/download/5.0.0-r0/enigma2-plugin-skins-aiohd-next_5.0.0-r0_all.ipk';
  return id==='skin-aiohd-321'?'https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/download/3.2.1-r3/enigma2-plugin-skins-aiohd-next_3.2.1-r3_all.ipk':null;
}
export function normalizeListUrl(value){
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash)return null;
    const filename=decodeURIComponent(u.pathname.split('/').pop()||'');
    if(filename.length>200||/[\/\\\x00-\x1f%]/.test(filename))return null;
    if(/\.zip$/i.test(filename)&&(
      (u.hostname==='raw.githubusercontent.com'&&/^\/OliOli2013\/PanelAIO-Lists\/(?:refs\/heads\/)?main\/archives\/[^/]+$/.test(u.pathname))||
      (u.hostname==='github.com'&&/^\/OliOli2013\/PanelAIO-Lists\/raw\/(?:refs\/heads\/)?main\/archives\/[^/]+$/.test(u.pathname))
    ))return {href:'https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/archives/'+encodeURIComponent(filename),filename};
  }catch{}
  return null;
}
async function keyFor(href){
  const value=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(href));
  return 'list-'+[...new Uint8Array(value)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);
}
export async function fetchWithDeadline(fetcher,url,init={},ms=7000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  try{return await fetcher(url,{...init,signal:controller.signal});}
  finally{clearTimeout(timer);}
}
async function liveManifest(fetcher){
  const api='https://api.github.com/repos/OliOli2013/PanelAIO-Lists/contents/manifest.json?ref=main';
  let last;
  for(const [url,accept] of [[MANIFEST,'application/json'],[api,'application/vnd.github.raw+json']]){
    try{
      const res=await fetchWithDeadline(fetcher,url,{redirect:'manual',headers:{Accept:accept,'User-Agent':'AIO-TunerHub-List-Catalog'},cf:{cacheTtl:120,cacheEverything:true}});
      if(res.ok)return await res.json();
      await res.body?.cancel().catch(()=>{});
      last=Error('GitHub manifest HTTP '+res.status);
    }catch(error){last=error;}
  }
  throw last||Error('Manifest niedostępny');
}
export async function listRows(fetcher=fetch){
  const data=await liveManifest(fetcher);
  if(!Array.isArray(data)||data.length>500)throw Error('Nieprawidłowy manifest');
  const seen=new Set(),rows=[];
  for(const entry of data){
    if(!entry||typeof entry!=='object')continue;
    // Retired website provider; shared tuner manifest remains independent.
    if(String(entry.author??'').trim().toLowerCase()==='azman'||/^bukiet\s+azman\b/i.test(String(entry.name??'').trim()))continue;
    const item=normalizeListUrl(entry.url);if(!item||seen.has(item.href))continue;
    seen.add(item.href);
    const safeText=(value,n)=>String(value??'').replace(/https?:\/\/[^\s<>]+/gi,'').slice(0,n);
    const row=Object.fromEntries(['id','name','author','version','description','type','kind','bouquet_id','satellite','satellites','positions'].map(k=>[k,Array.isArray(entry[k])?entry[k].slice(0,15).map(y=>safeText(y,100)):safeText(entry[k],k==='description'?700:240)]));
    if(entry.author===''&&entry.catalog_author==='AIO Team'&&typeof entry.name==='string'&&entry.name.startsWith('AIO Team ')&&AIO_TEAM_LIST_FILES.get(entry.id)===item.filename)row.author='AIO Team';
    rows.push({row,item,key:await keyFor(item.href)});
  }
  return rows;
}
export async function protectedCatalogGate(context){
  const {request,env}=context;
  const user=await sessionUser(request,env);if(!user)return {http:401};
  await initAccess(env);
  const state=await getStatus(env,user.id);
  if(!canOpenPostLink(state)){
    const verify=state.email_verified===false;
    if(request.method==='GET')await logSecurity(env,request,'download_denied',user.id,
      verify?'Katalog • niepotwierdzony e-mail':'Katalog • wymagany VIP lub dostęp 7 dni');
    return {http:403,verify};
  }
  const permit=await coreAdmitDownload(env,request,user.id,state);
  if(!permit.allowed)return {http:403,blocked:true};
  if(request.method==='GET'){
    if(await reviewPaidSessionSharing(env,request,user.id,state.owner!==true))return {http:403,blocked:true};
    if((await monitorDownload(env,request,user.id)).blocked)return {http:403,blocked:true};
  }
  return {user,state};
}
export function catalogDeny(request,gate,{inline=false,label='Materiał AIO'}={}){
  if(!inline&&request.method==='GET'&&!gate.blocked){
    const target=new URL('/downloads.html',request.url);
    target.searchParams.set(gate.http===401?'aio_login':gate.verify?'aio_verify_email':'aio_paid','1');
    target.searchParams.set('aio_file',label);
    return new Response(null,{status:302,headers:{...HEADERS,Location:target.href}});
  }
  return deny(gate.http,gate.http===401?'Zaloguj się do AIO.':gate.verify?'Potwierdź adres e-mail.':gate.blocked?'Dostęp do pobierania jest obecnie ograniczony.':'Materiał dostępny tylko z VIP lub dostępem 7 dni.');
}
export async function recordCatalogHandoff(context,gate,provider,materialId=''){
  const {recordDelivery}=await import('./_aio_delivery_audit_v2.js');
  recordDelivery(context,{event:'catalog_external_click',file:materialId||provider,access:gate.state?.owner?'owner':gate.state?.vip?'vip':'grant',source:'catalog_handoff',status:302});
  await logSecurity(context.env,context.request,'external_link_handoff',gate.user.id,provider).catch(()=>{});
}
