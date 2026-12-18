import {checkAnonymousFileBurst,anonymousDeniedResponse} from './_aio_anon_shield_v1.js';
import {recordDistributedAnonymousDenied} from './_aio_distributed_monitor_v1.js';
import {logSecurity} from './_aio_security_journal.js';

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
  const detail='Bez sesji'+(source==='catalog'?' • katalog':'')+(head?' • HEAD':'')+(limited?' • fala 429':'');
  await logSecurity(env,request,'download_denied',null,detail);
  if(limited)return anonymousDeniedResponse({status:429,retryAfter:wave.retryAfter},request.method);
  if(head)return new Response(null,{status:401,headers:{'Cache-Control':'private, no-store'}});
  return null;
}
