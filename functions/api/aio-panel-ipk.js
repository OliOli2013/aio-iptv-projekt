import {verifiedPublicPackage} from '../_aio_public_delivery_v3.js';
/* Public latest stable AIO Panel IPK. Counts handoffs, NOT completed transfers.
 * Serve the pinned package or fall back to a handoff. HEAD/info never count.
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
const ARCHIVE_IPK=Object.freeze({
  version:'18.0.0',filename:'enigma2-plugin-extensions-panelaio_18.0.0_all.ipk',
  url:'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.0.0/enigma2-plugin-extensions-panelaio_18.0.0_all.ipk',
  published_at:'',size:null
});
const STABLE_VERSION='18.3.0';
const PUBLIC_PANEL_DIR='/assets/releases/panelaio-18.2.3-aiohd/';
function legacyAsset(format,requestUrl){
  const version='18.2.3';
  const filename='enigma2-plugin-extensions-panelaio_'+version+'_all.'+format;
  const url=new URL(PUBLIC_PANEL_DIR+filename,requestUrl).href;
  return {version,filename,url,published_at:'2026-12-08T19:56:20Z',
    size:format==='deb'?9820044:9820062};
}
const ARCHIVE_1824=Object.freeze({"deb":{"version":"18.2.4","filename":"enigma2-plugin-extensions-panelaio_18.2.4_all.deb","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.4/enigma2-plugin-extensions-panelaio_18.2.4_all.deb","published_at":"2026-12-13T14:16:17Z","size":9807744},"ipk":{"version":"18.2.4","filename":"enigma2-plugin-extensions-panelaio_18.2.4_all.ipk","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.4/enigma2-plugin-extensions-panelaio_18.2.4_all.ipk","published_at":"2026-12-13T14:16:17Z","size":9806162}});
const ARCHIVE_1825=Object.freeze({"deb":{"version":"18.2.5","filename":"enigma2-plugin-extensions-panelaio_18.2.5_all.deb","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.5/enigma2-plugin-extensions-panelaio_18.2.5_all.deb","published_at":"2026-12-23T14:18:22Z","size":9807984},"ipk":{"version":"18.2.5","filename":"enigma2-plugin-extensions-panelaio_18.2.5_all.ipk","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.5/enigma2-plugin-extensions-panelaio_18.2.5_all.ipk","published_at":"2026-12-23T14:18:22Z","size":9807036}});
const ARCHIVE_1826=Object.freeze({"deb":{"version":"18.2.6","filename":"enigma2-plugin-extensions-panelaio_18.2.6_all.deb","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.6/enigma2-plugin-extensions-panelaio_18.2.6_all.deb","published_at":"2026-12-27T16:34:21Z","size":9811040},"ipk":{"version":"18.2.6","filename":"enigma2-plugin-extensions-panelaio_18.2.6_all.ipk","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.2.6/enigma2-plugin-extensions-panelaio_18.2.6_all.ipk","published_at":"2026-12-27T16:34:21Z","size":9809418}});
const STABLE_ASSETS=Object.freeze({"deb":{"version":"18.3.0","filename":"enigma2-plugin-extensions-panelaio_18.3.0_all.deb","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.3.0/enigma2-plugin-extensions-panelaio_18.3.0_all.deb","published_at":"2026-12-29T16:21:25Z","size":9815772},"ipk":{"version":"18.3.0","filename":"enigma2-plugin-extensions-panelaio_18.3.0_all.ipk","url":"https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/18.3.0/enigma2-plugin-extensions-panelaio_18.3.0_all.ipk","published_at":"2026-12-29T16:21:25Z","size":9814680}});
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
    const archived=version==='18.2.6'?ARCHIVE_1826[format]:
      version==='18.2.5'?ARCHIVE_1825[format]:version==='18.2.4'?ARCHIVE_1824[format]:
      version==='18.2.3'?legacyAsset(format,request.url):
      format==='ipk'?[PREVIOUS_IPK,ARCHIVE_IPK].find(x=>x.version===version):null;
    if(version!==null && version!==STABLE_VERSION && !archived)
      return json({ok:false,error:'Nieobsługiwana wersja pakietu AIO Panel.'},404);
    let latest=archived||STABLE_ASSETS[format];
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
    if(request.method!=='GET'||/prefetch|prerender/i.test((request.headers.get('Sec-Purpose')||'')+' '+(request.headers.get('Purpose')||'')))
      return new Response(null,{status:302,headers:{...HEADERS,Location:latest.url}});
    const served=await verifiedPublicPackage(context,latest.url,latest.filename);
    if(served)return served;
    // Never block the download because statistics could not be written.
    const audit=recordPublicPanelHandoff(env,latest.filename,context).catch(e=>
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
