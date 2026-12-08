/* Private documents, separately from the owner-only API permissions. */
export const OWNER_STATIC_PAGES=new Set([
  'aio-ip-policy','aio-jeden-ip','aio-maintenance','aio-multikonta-review',
  'aio-owner-cleanup-once','aio-security-center','aio-security-core',
  'aio-security-exports','aio-security-intelligence','aio-security-v6',
  'aio-smtp-test','aio-vpn-guard','community-admin','multikonta-audyt',
  'owner-support-intents','publisher',
]);
export function aioDocumentName(path){
  let decoded;
  try{decoded=decodeURIComponent(path);}catch{return '';}
  return decoded.replace(/\\/g,'/').replace(/^\/+|\/+$/g,'').toLowerCase().replace(/\.html$/,'');
}
export function ownerDocumentHeaders(headers){
  const copy=new Headers(headers);
  for(const name of ['ETag','Last-Modified','Age','CDN-Cache-Control','Cloudflare-CDN-Cache-Control'])copy.delete(name);
  copy.set('Cache-Control','private, no-store');
  copy.set('X-Robots-Tag','noindex, nofollow');
  return copy;
}
export async function serveOwnerDocument(context,checkOwner){
  const {request}=context;
  const reply=(status,message)=>new Response(request.method==='HEAD'?null:
    '<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIO TunerHub</title><p>'+message+'</p><p><a href="/community">Przejdź do Społeczności AIO</a></p></html>',
    {status,headers:ownerDocumentHeaders({'Content-Type':'text/html; charset=utf-8'})});
  if(request.method!=='GET'&&request.method!=='HEAD')return reply(405,'Niedozwolona metoda.');
  if(!(request.headers.get('Cookie')||'').split(';').some(c=>c.trim().startsWith('aio_community_session=')))return reply(401,'Zaloguj się na konto właściciela, aby otworzyć tę stronę.');
  try{await checkOwner(request,context.env,true);}
  catch(e){return e?.status===401?reply(401,'Zaloguj się na konto właściciela, aby otworzyć tę stronę.'):
    e?.status===403?reply(403,'Ta strona jest dostępna tylko dla właściciela.'):reply(503,'Nie można teraz sprawdzić uprawnień. Spróbuj ponownie później.');}
  const headers=new Headers(request.headers);
  for(const key of ['If-None-Match','If-Modified-Since','Range','If-Range'])headers.delete(key);
  const response=await context.next(new Request(request,{headers}));
  return new Response(response.body,{status:response.status,headers:ownerDocumentHeaders(response.headers)});
}
