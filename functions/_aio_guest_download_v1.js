import {checkAnonymousFileBurst,anonymousDeniedResponse} from './_aio_anon_shield_v1.js';
import {recordDistributedAnonymousDenied} from './_aio_distributed_monitor_v1.js';
import {logSecurity} from './_aio_security_journal.js';
import {r2KeyFromPath} from './_aio_private_files.js';

// Journal labels only. Never copy a path, query, list identifier or header
// supplied by a guest into the journal. No storage lookup on a denial.
const labels=new Map([
  ['enigma2-plugin-extensions-aiovpn_1.0.0_all.ipk','AIO VPN 1.0.0 IPK'],
  ['enigma2-plugin-extensions-aiovpn_1.0.0_all.deb','AIO VPN 1.0.0 DEB'],
  ['enigma2-plugin-extensions-aiotvplive_1.1.0_all.ipk','AIO TVP Live 1.1.0 IPK'],
  ['enigma2-plugin-extensions-aiotvplive_1.1.0_all.deb','AIO TVP Live 1.1.0 DEB'],
  ['AIO-Napisy-PL-Offline-3.1.0-rc3-TESTY.zip','AIO Napisy PL Offline RC3'],
  ['AIO_HUB_Radio_2.2.0_RC3_Installer_PL_20261130.zip','AIO HUB Radio RC3'],
  ['AIO_Channel_Editor_1.1.3_FREE_PRO.apk','AIO Channel Editor APK'],
  ['AIO_Channel_Editor_1.1.3_Poradnik_PL.pdf','AIO Channel Editor PDF'],
  ['AIO_Panel_Remote_1.4.6_FREE_PRO.apk','AIO Panel Remote APK'],
  ['AIO_Panel_Remote_1.4.6_Poradnik_PL.pdf','AIO Panel Remote PDF'],
  ['CamBridge_PL_Android_1.0.0.apk','CamBridge Android APK'],
  ['CamBridge_PL_Android_1.0.0_Poradnik.pdf','CamBridge Android PDF'],
  ['CamBridge_PL_Windows_1.0.0_x86.exe','CamBridge Windows x86'],
  ['CamBridge_PL_Windows_1.0.0_x64.exe','CamBridge Windows x64'],
  ['poradnik-iptv-xstremity.pdf','Poradnik Xstremity'],
  ['poradnik-terminal-openwebif.pdf','Poradnik OpenWebif'],
  ['poradnik-dane-oscam.pdf','Poradnik OSCam'],
  ['Poradnik_OpenATV_7.6_konfiguracja.pdf','Poradnik OpenATV 7.6'],
  ['powiekszenie pamieci ZGEMMA H9.S H9.2S.zip','Pamięć Zgemma H9'],
  ['OpenATV_softcam_feed_v8.0.ipk','OpenATV SoftCam Feed'],
  ['enigma2-plugin-systemplugins-serviceapp_0.5 git106 e2e47a2-r6_cortexa15hf-neon-vfpv4.ipk','ServiceApp IPK'],
  ['enigma2-plugin-extensions-streamlinkproxy_8.0.0_all.ipk','StreamlinkProxy IPK'],
  ['enigma2-plugin-extensions-dreamosatxsignal_2.0+pl2_all.ipk','DreamosatX Signal IPK']
].map(([file,label])=>['pliki/'+file,label]));

function targetLabel(request,source){
  const url=new URL(request.url);
  if(source==='catalog'){
    // The catalog route has already validated the requested ID.
    const id=url.searchParams.get('id')||'';
    if(id.startsWith('multi-'))return 'System Multi-Click';
    if(id.startsWith('list-'))return url.searchParams.get('editor')==='1'?'Edytor list':'Lista kanałów';
    return id==='skin-aiohd-321'?'AIOHD NEXT 3.2.1':'Inny materiał';
  }
  return labels.get(r2KeyFromPath(url.pathname))||'Nierozpoznana ścieżka';
}

// These client hints only choose the form of a denial. No header or monitor
// result authorizes a file, an upstream URL, a session or an account change.
function interactive(request){
  const mode=request.headers.get('Sec-Fetch-Mode');
  return mode ? mode==='navigate' : /\btext\/html\b/i.test(request.headers.get('Accept')||'');
}

// Only after authentication has returned no user. Null means the caller
// should display its regular login prompt. Never continue to file serving.
export async function guestDownloadResponse(context,source){
  const {request,env}=context;
  const anon=await checkAnonymousFileBurst(env,request);
  if(anon.blocked)return anonymousDeniedResponse(anon,request.method);
  let wave;
  try{wave=await recordDistributedAnonymousDenied(env,request);}
  catch{console.warn('[AIO] Brak odczytu monitora rozproszonych odmów.');}
  const limited=wave?.retryAfter>0&&!interactive(request);
  const head=request.method==='HEAD';
  // Keep the guest prefix, HEAD marker and 429 suffix used by owner reports.
  const method=head?'HEAD':request.headers.has('Range')?'GET z Range':'GET';
  const detail='Bez sesji'+(source==='catalog'?' • katalog':'')+' • '+targetLabel(request,source)
    +' • '+method+(limited?' • fala 429':'');
  await logSecurity(env,request,'download_denied',null,detail);
  if(limited)return anonymousDeniedResponse({status:429,retryAfter:wave.retryAfter},request.method);
  if(head)return new Response(null,{status:401,headers:{'Cache-Control':'private, no-store'}});
  return null;
}
