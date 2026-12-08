/* Public latest stable AIO Panel IPK. Counts handoffs, NOT completed transfers.
 * GET redirects directly to the official GitHub asset. HEAD/info never count.
 * This route must remain explicitly exempt from the suspended-session middleware.
 */
import {latestPanelIpk} from '../_aio_panel_public_v1.js';
import {recordPublicPanelHandoff,readPublicPanelCount} from '../_aio_owner_downloads.js';
// The catalog publishes the checksum of this exact standard release.
const PREVIOUS_IPK=Object.freeze({
  version:'18.2.1', filename:'enigma2-plugin-extensions-panelaio_18.2.1_all.ipk',
  url:'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.1/enigma2-plugin-extensions-panelaio_18.2.1_all.ipk',
  published_at:'2026-11-21T17:05:20Z', size:8792694
});
const STABLE_VERSION='18.2.3';
const STABLE_REF='b5c828a2947f3b8c1022965b932de59eded755f2';
function stableAsset(format){
  const filename='enigma2-plugin-extensions-panelaio_'+STABLE_VERSION+'_all.'+format;
  const url='https://raw.githubusercontent.com/OliOli2013/PanelAIO-Plugin/'+STABLE_REF+'/release/'+filename;
  return {version:STABLE_VERSION,filename,url,published_at:'2026-12-08T19:56:20Z',
    size:format==='deb'?9819874:9820088};
}
function newerStable(version){
  if(!/^\d+\.\d+\.\d+$/.test(version||''))return false;
  const v=version.split('.').map(Number), base=STABLE_VERSION.split('.').map(Number);
  for(let i=0;i<base.length;i++)if(v[i]!==base[i])return v[i]>base[i];
  return false;
}
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...HEADERS,'content-type':'application/json; charset=utf-8'}});
export async function servePublicPanel(context,format='ipk'){
  const {request,env}=context;
  try{
    const params=new URL(request.url).searchParams;
    const version=params.get('version');
    if(format!=='ipk'&&format!=='deb')return json({ok:false},404);
    if(version!==null && version!==STABLE_VERSION && !(format==='ipk' && version===PREVIOUS_IPK.version))
      return json({ok:false,error:'Nieobsługiwana wersja pakietu AIO Panel.'},404);
    let latest=version===PREVIOUS_IPK.version?PREVIOUS_IPK:stableAsset(format);
    if(version===null&&format==='ipk'){
      const candidate=await latestPanelIpk(context).catch(()=>null);
      if(candidate&&newerStable(candidate.version))latest=candidate;
    }
    if(params.get('info')==='1'){
      const count=await readPublicPanelCount(env).catch(()=>null);
      return json({ok:true,version:latest.version,file_name:latest.filename,
        public_handoffs:count,published_at:latest.published_at,
        message:'Publiczny AIO Panel '+format.toUpperCase()+' — bez konta i bez limitu. Licznik obejmuje przekierowania do oficjalnych paczek, nie ukończone pobrania.'});
    }
    if(request.method==='HEAD')return new Response(null,{status:302,headers:{...HEADERS,Location:latest.url}});
    // Never block the download because statistics could not be written.
    const audit=recordPublicPanelHandoff(env,latest.filename).catch(e=>
      console.error('[AIO Panel public handoff]',String(e?.message||e).slice(0,120)));
    if(typeof context.waitUntil==='function')context.waitUntil(audit);else await audit;
    return new Response(null,{status:302,headers:{...HEADERS,Location:latest.url}});
  }catch(e){
    console.error('[AIO Panel public IPK]',String(e?.message||e).slice(0,140));
    return request.method==='HEAD'
      ?new Response(null,{status:503,headers:HEADERS})
      :json({ok:false,error:'Nie można teraz pobrać pakietu AIO Panel. Spróbuj ponownie lub otwórz oficjalne wydania GitHub.',
        releases:'https://github.com/OliOli2013/PanelAIO-Plugin/releases'},503);
  }
}
export const onRequestGet=context=>servePublicPanel(context);
export const onRequestHead=onRequestGet;
