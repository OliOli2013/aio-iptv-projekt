import {RELEASE_PACKAGES} from './_aio_release_packages_v1.js';
import {verifiedPublicPackage} from './_aio_public_delivery_v3.js';
// Exact inventory of public publisher packages. Do not infer this from filename/category.
import {r2KeyFromPath,privateStorageEnabled,readPrivateFile} from './_aio_private_files.js';
import {queueIssuedFileAudit,queuePublicPackageHandoff} from './_aio_owner_downloads.js';
const PUBLIC=new Set([
  "pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.deb",
  "pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.deb",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.deb",
  "pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.ipk",
  "pliki/enigma2-plugin-extensions-myupdater_5.4_all.deb",
  "pliki/enigma2-plugin-extensions-myupdater_5.4_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.deb",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.deb",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.deb",
  "pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.deb",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.deb",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.deb",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.deb",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.ipk",
  "pliki/enigma2-plugin-extensions-myupdater_5.2_all.deb",
  "pliki/enigma2-plugin-extensions-myupdater_5.3_all.deb",
  "pliki/enigma2-plugin-extensions-myupdater_5.2_all.ipk",
  "pliki/enigma2-plugin-extensions-myupdater_5.3_all.ipk",
  "pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.deb",
  "pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.ipk",
  "pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.deb",
  "pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.ipk",
  "pliki/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk",
  "pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.deb",
  "pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.deb",
  "pliki/E2-Security_1.1.1_all.ipk",
  "pliki/enigma2-plugin-extensions-e2doctor_2.3_all.ipk",
  "pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.ipk",
  "pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.ipk",
  "pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb",
  "pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.deb",
  "pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.deb",
  "pliki/enigma2-plugin-extensions-iptvdream_6.4_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_6.5.1_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_6.5_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_8.0.1_all.ipk",
  "pliki/enigma2-plugin-extensions-iptvdream_9.0.0_all.deb",
  "pliki/enigma2-plugin-extensions-iptvdream_9.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-myupdater_5.1_all.ipk",
  "pliki/enigma2-plugin-extensions-nagraniaondemand_3.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-neoradio_3.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.ipk",
  "pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.ipk",
  "pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.deb",
  "pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.deb",
  "pliki/enigma2-plugin-extensions-opencamview_1.3_all.ipk",
  "pliki/enigma2-plugin-extensions-opencamview_2.0.2_all.deb",
  "pliki/enigma2-plugin-extensions-opencamview_2.0.2_all.ipk",
  "pliki/enigma2-plugin-extensions-panelaio_17.0.0_all.ipk",
  "pliki/enigma2-plugin-extensions-panelaio_17.0.1_all.deb",
  "pliki/enigma2-plugin-extensions-panelaio_17.0.1_all.ipk",
  "pliki/enigma2-plugin-extensions-panelaio_17.0.3_all.deb",
  "pliki/enigma2-plugin-extensions-panelaio_17.0.3_all.ipk",
  "pliki/enigma2-plugin-extensions-panelaio_9.2_all.ipk",
  "pliki/enigma2-plugin-extensions-piconupdater_1.2_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_1.0.17_all.ipk",
  "pliki/enigma2-plugin-extensions-ppchannelsync_2.1.1_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_3.1.0-r1_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_3.2.6-rc11.1_all.ipk",
  "pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.0-r1_all.ipk"
]);
const OFFICIAL_RELEASES=new Set(['PPChannelSync-Plugin','IPTV-Dream-Plugin','E2-Doctor-Plugin','MyUpdater-Plugin','AIOHD-NEXT-Skin','NeoRadio','PiconUpdater','OpenCamView-Plugin','SimpleIPTV_EPG','AIO-Napisy-PL']);
const MIRRORS=new Map(['ipk','deb'].map(ext=>{
  const name='enigma2-plugin-extensions-iptvdream_9.0.0_all.'+ext;
  return ['pliki/'+name,'https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.0.0/'+name];
}));
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.0-r1_all.ipk","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.0/enigma2-plugin-extensions-simpleiptvepg_4.0.0-r1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.ipk","https://raw.githubusercontent.com/OliOli2013/E2-Doctor-Plugin/50897841f5fb78364a11cf6933ff3ddbb3cd3b4f/releases/enigma2-plugin-extensions-e2doctor_3.0.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb","https://raw.githubusercontent.com/OliOli2013/E2-Doctor-Plugin/50897841f5fb78364a11cf6933ff3ddbb3cd3b4f/releases/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.ipk","https://raw.githubusercontent.com/OliOli2013/NeoRadio/dd6de78247ee1c0eaa7ad965fabafef9babcebf4/releases/enigma2-plugin-extensions-neoradio_3.3.1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.ipk","https://raw.githubusercontent.com/OliOli2013/NeoRadio/7998b61d4d74fc073edaca255fad99cb35f7e816/releases/enigma2-plugin-extensions-neoradio_3.3.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.deb","https://raw.githubusercontent.com/OliOli2013/NeoRadio/dd6de78247ee1c0eaa7ad965fabafef9babcebf4/releases/enigma2-plugin-extensions-neoradio_3.3.1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.deb","https://raw.githubusercontent.com/OliOli2013/NeoRadio/7998b61d4d74fc073edaca255fad99cb35f7e816/releases/enigma2-plugin-extensions-neoradio_3.3.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.deb","https://github.com/OliOli2013/AIO-Napisy-PL/releases/download/v2.0.0/enigma2-plugin-extensions-aionapisypl_2.0.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.deb","https://raw.githubusercontent.com/OliOli2013/AIO-Napisy-PL/e59ea7290102c47a8960cc710a8e96a815005829/packages/enigma2-plugin-extensions-aionapisypl_1.0.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.ipk","https://github.com/OliOli2013/AIO-Napisy-PL/releases/download/v2.0.0/enigma2-plugin-extensions-aionapisypl_2.0.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk","https://raw.githubusercontent.com/OliOli2013/AIO-Napisy-PL/e59ea7290102c47a8960cc710a8e96a815005829/packages/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.deb","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.3/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.deb","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.1/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.3/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.ipk","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.1/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.2_all.deb","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.2/enigma2-plugin-extensions-myupdater_5.2_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.2_all.ipk","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.2/enigma2-plugin-extensions-myupdater_5.2_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.deb","https://github.com/OliOli2013/PiconUpdater/releases/download/v2.0.2/enigma2-plugin-extensions-piconupdater_2.0.2_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.ipk","https://github.com/OliOli2013/PiconUpdater/releases/download/v2.0.2/enigma2-plugin-extensions-piconupdater_2.0.2_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.deb","https://github.com/OliOli2013/OpenCamView-Plugin/releases/download/v2.0.3/enigma2-plugin-extensions-opencamview_2.0.3_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.ipk","https://github.com/OliOli2013/OpenCamView-Plugin/releases/download/v2.0.3/enigma2-plugin-extensions-opencamview_2.0.3_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk","https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/download/5.1.0-r0/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.ipk","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.2/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.deb","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.2/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.ipk","https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.1/enigma2-plugin-extensions-e2doctor_3.1.1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.ipk","https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.0/enigma2-plugin-extensions-e2doctor_3.1.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.deb","https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.1/enigma2-plugin-extensions-e2doctor_3.1.1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.deb","https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.0/enigma2-plugin-extensions-e2doctor_3.1.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.3_all.ipk","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.3/enigma2-plugin-extensions-myupdater_5.3_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.3_all.deb","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.3/enigma2-plugin-extensions-myupdater_5.3_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.deb","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.4/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.ipk","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.4/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.deb","https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.0.1/enigma2-plugin-extensions-iptvdream_9.0.1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.ipk","https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.0.1/enigma2-plugin-extensions-iptvdream_9.0.1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.deb","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.3/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.ipk","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.3/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.deb","https://github.com/OliOli2013/PiconUpdater/releases/download/v2.1.0/enigma2-plugin-extensions-piconupdater_2.1.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.ipk","https://github.com/OliOli2013/PiconUpdater/releases/download/v2.1.0/enigma2-plugin-extensions-piconupdater_2.1.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.deb","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.1.0/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.ipk","https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.1.0/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.deb","https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.1.0/enigma2-plugin-extensions-iptvdream_9.1.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.ipk","https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.1.0/enigma2-plugin-extensions-iptvdream_9.1.0_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.4_all.deb","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.4/enigma2-plugin-extensions-myupdater_5.4_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-myupdater_5.4_all.ipk","https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.4/enigma2-plugin-extensions-myupdater_5.4_all.ipk");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.deb","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.2.0/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.deb");
MIRRORS.set("pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.ipk","https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.2.0/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.ipk");
// Explicit, version-pinned public routes only. Older links keep their original destinations.
for(const [key,url] of Object.entries(RELEASE_PACKAGES.mirrors)){
  if(PUBLIC.has(key))throw new Error('Duplicate public package route');
  PUBLIC.add(key);
  MIRRORS.set(key,url);
}
export function publicPluginKey(pathname){
  const key=r2KeyFromPath(pathname);
  return PUBLIC.has(key)?key:null;
}
export function publicPluginLink(href,origin){
  const url=new URL(href,origin);
  if(url.origin===origin)return publicPluginKey(url.pathname)?url.href:null;
  if(url.origin!=='https://github.com'||url.username||url.password||url.search)return null;
  const [owner,repo,...rest]=url.pathname.slice(1).split('/');
  if(owner!=='OliOli2013'||!OFFICIAL_RELEASES.has(repo))return null;
  const release=rest.length===3&&rest[0]==='releases'&&rest[1]==='tag'&&/^[v\d][\w.-]*$/.test(rest[2]);
  return (release || (!rest.length&&repo==='PiconUpdater'&&url.hash==='#readme'))?url.href:null;
}
export async function servePublicPlugin(context,key){
  const {request,env}=context;
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(!PUBLIC.has(key))return new Response(null,{status:404,headers});
  const mirror=MIRRORS.get(key);
  if(mirror){
    const served=await verifiedPublicPackage(context,mirror,key.split('/').pop());
    if(served)return served;
    const res=new Response(null,{status:302,headers:{...headers,Location:mirror}});
    queuePublicPackageHandoff(context,res,key.split('/').pop());
    return res;
  }
  const res=privateStorageEnabled(env)?await readPrivateFile(request,env):null;
  // Only inventoried packages whose exact bytes were already committed here.
  // Never look up or redirect a private file based on untrusted input.
  if(!res||res.status===404||res.status===503){
    await res?.body?.cancel().catch(()=>{});
    const snapshot='fa047f0e97cd407941eb2f5f0251f70081a43504';
    const target='https://raw.githubusercontent.com/OliOli2013/aio-iptv-projekt/'+snapshot+'/'+key.split('/').map(encodeURIComponent).join('/');
    const served=await verifiedPublicPackage(context,target,key.split('/').pop());
    if(served)return served;
    const redirect=new Response(null,{status:302,headers:{...headers,Location:target}});
    queuePublicPackageHandoff(context,redirect,key.split('/').pop());
    return redirect;
  }
  if(/^text\/html/i.test(res.headers.get('Content-Type')||'')){
    await res.body?.cancel().catch(()=>{});
    return new Response('Nieprawidłowy plik.',{status:502,headers});
  }
  if(request.method==='GET' && [200,206].includes(res.status))return queueIssuedFileAudit(context,null,'guest',res,'public_author_plugin')||res;
  return res;
}
