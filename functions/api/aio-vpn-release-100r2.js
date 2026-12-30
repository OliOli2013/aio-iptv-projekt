// Short-lived deployment helper. Only a fixed, signed pair may replace the
// two exact predecessor objects in the production private bucket. Never GET.
const key={"key_ops":["verify"],"ext":true,"kty":"EC","x":"_XuRZ3vaOGR-fsiOpvMr3E_qUwuC3HS_dywFFi65FPA","y":"I_gLzl8czKuMbdHsIy_m1XBdsdLr_QQttCfThluQtNU","crv":"P-256"};
const expires=1798600582528;
const items=[{"key":"pliki/enigma2-plugin-extensions-aiovpn_1.0.0_all.ipk","oldSize":397770,"oldHash":"8bfd0c7c590132bda7b364f8bc910a8418a52f031318610e0f067f8d516b6dc6","size":405584,"sha256":"a23df8fc2d4ffe579a4ecf74a639a5961348a8eda69a506df3616a5a1e57b636"},{"key":"pliki/enigma2-plugin-extensions-aiovpn_1.0.0_all.deb","oldSize":397708,"oldHash":"1c1a097433b8795dbd6716996ee5d4e6cb6cc8a076068bf104931c49e13bf0a2","size":405512,"sha256":"0eb08de53c03cedefbb1619d5dabb19a721d252653328619c3b2cae40629ec5d"}];
const release='aio-vpn-1.0.0-r2';
const reply=(status,state)=>Response.json({release,expires,state},{status,headers:{
  'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),c=>c.toString(16).padStart(2,'0')).join('');
}
async function inspect(bucket,f){
  const item=await bucket.get(f.key);
  if(!item)return null;
  if(item.size!==f.size && item.size!==f.oldSize){
    await item.body.cancel();
    return null;
  }
  const bytes=await item.arrayBuffer();
  const sha=await digest(bytes);
  if(bytes.byteLength===f.size && sha===f.sha256)return {current:true};
  if(bytes.byteLength===f.oldSize && sha===f.oldHash && item.etag)
    return {current:false,etag:item.etag};
  return null;
}
export async function onRequest({request,env}){
  const url=new URL(request.url);
  if(url.origin!=='https://aio-iptv-projekt.pages.dev'||url.pathname!=='/api/aio-vpn-release-100r2'||Date.now()>=expires)
    return new Response(null,{status:404});
  if(request.method!=='POST')return reply(405,'signed-post-only');
  const signature=request.headers.get('X-AIO-Release')||'';
  if(!/^[A-Za-z0-9+/]{86}==$/.test(signature)||request.headers.has('Origin')||request.headers.has('Cookie'))
    return reply(403,'denied');
  const size=items[0].size+items[1].size;
  if(request.headers.get('Content-Type')!=='application/octet-stream'||Number(request.headers.get('Content-Length'))!==size)
    return reply(400,'bad length');
  const body=await request.arrayBuffer();
  const pub=await crypto.subtle.importKey('jwk',key,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(body.byteLength!==size || !await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),body))
    return reply(403,'denied');
  const parts=[body.slice(0,items[0].size),body.slice(items[0].size)];
  for(const [i,f] of items.entries())
    if(parts[i].byteLength!==f.size||await digest(parts[i])!==f.sha256)return reply(400,'digest mismatch');
  const bucket=env.AIO_PRIVATE_FILES;
  if(!bucket||String(env.AIO_DOWNLOAD_STORAGE_MODE).toLowerCase()!=='r2')return reply(503,'no private storage');
  try{
    // Reject the whole pair before any writes if either starting state is unknown.
    const before=await Promise.all(items.map(f=>inspect(bucket,f)));
    if(before.some(x=>!x))return reply(409,'existing object differs or is missing');
    for(const [i,f] of items.entries()){
      if(before[i].current)continue;
      if(Date.now()>=expires)return reply(410,'expired');
      const result=await bucket.put(f.key,parts[i],{
        onlyIf:{etagMatches:before[i].etag},sha256:f.sha256,
        httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}});
      if(!result && !(await inspect(bucket,f))?.current)return reply(409,'object changed during transfer');
    }
    const after=await Promise.all(items.map(f=>inspect(bucket,f)));
    if(!after.every(x=>x?.current))return reply(409,'not verified');
    return reply(200,items.map(({key,size,sha256})=>({key,size,sha256,stored:true})));
  }catch{return reply(503,'storage failure');}
}
