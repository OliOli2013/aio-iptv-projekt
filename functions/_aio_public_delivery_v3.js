/* Only immutable publisher URLs selected in the server inventory. Never forward a
 * user's headers. Legacy mirrors and range clients retain the original handoff. */
import {queueIssuedFileAudit} from './_aio_owner_downloads.js';

const MAX=12*1024*1024;
const invalid=()=>new Response('Paczka nie zgadza się z sumą SHA-256 wydawcy.',{status:502,headers:{'Cache-Control':'no-store'}});
export async function verifiedPublicPackage(context,url,file){
  const {request,env}=context;
  if(!env.ASSETS?.fetch || request.method!=='GET'||request.headers.has('Range')||
    /prefetch|prerender/i.test([request.headers.get('Sec-Purpose'),request.headers.get('Purpose')].join(' ')))return null;
  // NeoRadio release assets omit the version. Keep it in the local filename and checksum key.
  const radio=/^enigma2-plugin-extensions-neoradio_([0-9.]+(?:-r[0-9]+)?)_all\.(ipk|deb)$/.exec(file);
  const radioAsset=radio&&['','v'].some(prefix=>url==='https://github.com/OliOli2013/NeoRadio/releases/download/'+prefix+radio[1]+'/enigma2-plugin-extensions-neoradio_all.'+radio[2]);
  if(!/^[a-z0-9._+-]+\.(ipk|deb)$/i.test(file)||
    !/^https:\/\/(?:github\.com\/OliOli2013\/[\w.-]+\/releases\/download\/[\w.-]+|raw\.githubusercontent\.com\/OliOli2013\/NeoRadio\/[a-f0-9]{40}\/releases|raw\.githubusercontent\.com\/OliOli2013\/aio-iptv-projekt\/[a-f0-9]{40}\/pliki|raw\.githubusercontent\.com\/OliOli2013\/PanelAIO-Lists\/57960a4a9837fb2729b48de49f9a4fbf0c4595bd\/addons\/aio-tvp-live\/packages)\//.test(url)||
    (!url.endsWith('/'+file)&&!radioAsset))return null;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
    const catalog=await env.ASSETS.fetch(new Request(new URL('/data/downloads.json',request.url)));
    if(!catalog.ok)return null;
    const panel=/^enigma2-plugin-extensions-panelaio_([\d.]+)_all\.(ipk|deb)$/.exec(file);
    const href=panel?'/api/aio-panel-'+panel[2]+'?version='+panel[1]:'pliki/'+file;
    const row=(await catalog.json()).find(x=>x.href===href&&x.access==='publiczny');
    if(!/^[a-f0-9]{64}$/i.test(row?.sha256||''))return null;
    const upstream=await fetch(url,{headers:{'User-Agent':'AIO-TunerHub/3','Accept-Encoding':'identity'},signal:controller.signal});
    const size=Number(upstream.headers.get('Content-Length'));
    if(upstream.status!==200||!upstream.body||!Number.isSafeInteger(size)||size<=0||size>MAX){
      await upstream.body?.cancel();
      return null;
    }
    const reader=upstream.body.getReader(),data=new Uint8Array(size);
    let offset=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if(offset+value.length>size){await reader.cancel();return invalid();}
      data.set(value,offset);offset+=value.length;
    }
    if(offset!==size)return invalid();
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
    const hash=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
    if(hash!==row.sha256.toLowerCase())return invalid();
    const res=new Response(data,{headers:{'Content-Type':'application/octet-stream',
      'Content-Length':String(size),'Content-Disposition':'attachment; filename="'+file+'"',
      'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    return queueIssuedFileAudit(context,null,'guest',res,'public_author_plugin',false,file);
  }catch{return null;}finally{clearTimeout(timer);}
}
