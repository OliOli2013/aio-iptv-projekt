// Temporary, owner-only deposit of two pinned artifacts. No public object address.
import {requireAdmin, isOwnerId} from '../_community.js';
import {privateStorageEnabled} from '../_aio_private_files.js';
const items = [
  {
    "key": "pliki/enigma2-plugin-extensions-aiotvplive_1.1.0_all.deb",
    "size": 7206,
    "sha256": "f6e18fa40ce56fd7dfdd6d64449b1bbaa5eb9d293f7fde15a0f120fee833f4a9"
  },
  {
    "key": "pliki/enigma2-plugin-extensions-aiotvplive_1.1.0_all.ipk",
    "size": 7214,
    "sha256": "f7f83a19927e61c34c5f59fb176da4d50b1cdbf5dafcd5482ac5c171d289ca3c"
  }
];
const respond=(message, code=200)=>new Response('<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AIO TVP Live · Publikacja właściciela</title><style>body{background:#12131c;color:#f5f4ff;max-width:48rem;margin:auto;padding:6vh 5vw;font:18px/1.6 system-ui;overflow-wrap:anywhere}button,input{font:inherit;margin:12px 0;max-width:100%}button{background:#ffbc83;color:#251321;padding:10px 24px;border:0;border-radius:6px;cursor:pointer}label{display:block;font-weight:600}small{color:#99e3d6}</style><main><h1>AIO TVP Live 1.1.0</h1>'+message+'</main></html>',{status:code,headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
}});
const objectKey=item=>'vip/'+item.key.slice(6);
async function matches(buffer,item){
  if(buffer.byteLength!==item.size)return false;
  const sum=await crypto.subtle.digest('SHA-256',buffer);
  return Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')===item.sha256;
}
async function inspect(bucket,item){
  const current=await bucket.get(objectKey(item));
  if(!current)return 'oczekuje na plik';
  if(current.size!==item.size){await current.body.cancel();return 'konflikt';}
  return await matches(await current.arrayBuffer(),item)?'SHA-256 zgodny':'konflikt';
}
export async function onRequest({request,env}){
  const url=new URL(request.url);
  if(!['GET','POST'].includes(request.method))return respond('Niedozwolona metoda.',405);
  if(request.method==='POST'&&(request.headers.get('Origin')!==url.origin ||
    request.headers.get('Sec-Fetch-Site')!=='same-origin' ||
    !/^multipart\/form-data;/.test(request.headers.get('content-type')||'') ||
    !(Number(request.headers.get('content-length'))>0&&Number(request.headers.get('content-length'))<42000)))return respond('Nieprawidłowe żądanie.',403);
  try{
    const s=await requireAdmin(request,env,true);
    if(!await isOwnerId(env,s.user.id,s.user.role))throw Error();
  }catch{return respond('Wymagane konto właściciela.',403);}
  const bucket=env.AIO_PRIVATE_FILES;
  if(!privateStorageEnabled(env)||!bucket)return respond('Brak magazynu prywatnego.',503);
  try{
    const states=await Promise.all(items.map(item=>inspect(bucket,item)));
    if(states.includes('konflikt'))return respond('Konflikt z istniejącym plikiem. Nie nadpisano danych.',409);
    if(request.method==='POST'){
      const form=await request.formData();
      const buffers=[];
      for(const item of items){
        const file=form.get(item.key.slice(-3));
        if(!file||file.name!==item.key.slice(6)||file.size!==item.size)return respond('Sprawdź nazwę i rozmiar pliku.',400);
        const bytes=await file.arrayBuffer();
        if(!await matches(bytes,item))return respond('Niezgodna suma pliku.',400);
        buffers.push(bytes);
      }
      for(const [i,item] of items.entries()){
        if(states[i]!=='SHA-256 zgodny')await bucket.put(objectKey(item),buffers[i],{
          onlyIf:{etagDoesNotMatch:'*'},sha256:item.sha256,
          httpMetadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'}
        });
        states[i]=await inspect(bucket,item);
      }
    }
    const ok=states.every(x=>x==='SHA-256 zgodny');
    const results=items.map((it,i)=>'<p>'+it.key.slice(6)+' · '+it.size+' B · '+states[i]+'<br><small>'+it.sha256+'</small></p>').join('');
    return respond('<h2>'+(ok?'Potwierdzono obie paczki w prywatnym R2':'Prywatny magazyn VIP · AIO TunerHub')+'</h2>'+results+(ok?'':'<form method="post" enctype="multipart/form-data"><label>Pakiet IPK <input required type="file" name="ipk" accept=".ipk"></label><label>Pakiet DEB <input required type="file" name="deb" accept=".deb"></label><button>Zapisz obie paczki w prywatnym R2 i sprawdź sumy</button></form>'));
  }catch{return respond('Nie udało się sprawdzić operacji w R2.',503);}
}
