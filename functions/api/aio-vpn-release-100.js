// One signed transfer into private R2. Removed in the AIO VPN publication commit.
// No download route. No user-supplied filename. No overwrites. Production host only.
const publicKey={"key_ops":["verify"],"ext":true,"kty":"EC","x":"zPElOTDGKpgG-OLIw5jeTqslBEWf6wG_TCF-R3h2vQA","y":"aS-zRlNNTbcFBxMKozzvRLnj_r1nIWCk5uvpMPcVH98","crv":"P-256"};
const deadline=1798598200962;
const files=[
  ['pliki/enigma2-plugin-extensions-aiovpn_1.0.0_all.ipk',397770,'8bfd0c7c590132bda7b364f8bc910a8418a52f031318610e0f067f8d516b6dc6'],
  ['pliki/enigma2-plugin-extensions-aiovpn_1.0.0_all.deb',397708,'1c1a097433b8795dbd6716996ee5d4e6cb6cc8a076068bf104931c49e13bf0a2']
];
const reply=(status,state)=>Response.json({release:'aio-vpn-1.0.0',state},{status,headers:{
  'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function inspect(bucket,[key,size,sha]){
  const stored=await bucket.get(key);
  if(!stored)return 'new';
  if(stored.size!==size){await stored.body.cancel();return 'conflict';}
  return await digest(await stored.arrayBuffer())===sha?'verified':'conflict';
}
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  if(url.origin!=='https://aio-iptv-projekt.pages.dev'|| Date.now()>=deadline)return new Response(null,{status:404});
  if(request.method!=='POST')return reply(405,'signed-post-only');
  const signature=request.headers.get('X-AIO-Release')||'';
  if(!/^[A-Za-z0-9+/]{86}==$/.test(signature)||request.headers.has('Origin')||request.headers.has('Cookie'))return reply(403,'denied');
  const size=files[0][1]+files[1][1];
  if(request.headers.get('Content-Type')!=='application/octet-stream'||Number(request.headers.get('Content-Length'))!==size)return reply(400,'bad length');
  const raw=await request.arrayBuffer();
  const pub=await crypto.subtle.importKey('jwk',publicKey,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(raw.byteLength!==size || !await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),raw))return reply(403,'denied');
  const parts=[raw.slice(0,files[0][1]),raw.slice(files[0][1])];
  for(const [i,[,len,sha]] of files.entries()){
    if(parts[i].byteLength!==len || await digest(parts[i])!==sha)return reply(400,'digest mismatch');
  }
  const bucket=env.AIO_PRIVATE_FILES;
  if(!bucket||String(env.AIO_DOWNLOAD_STORAGE_MODE).toLowerCase()!=='r2')return reply(503,'no private storage');
  try{
    const before=await Promise.all(files.map(f=>inspect(bucket,f)));
    if(before.includes('conflict'))return reply(409,'existing object differs');
    for(const [i,[key,,sha256]] of files.entries()){
      if(before[i]==='new')await bucket.put(key,parts[i],{onlyIf:{etagDoesNotMatch:'*'},sha256,
        httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}});
    }
    const after=await Promise.all(files.map(f=>inspect(bucket,f)));
    if(after.some(s=>s!=='verified'))return reply(409,'not verified');
    return reply(200, files.map(([key,size,sha256])=>({key,size,sha256,stored:true})));
  }catch{return reply(503,'storage failure');}
}
