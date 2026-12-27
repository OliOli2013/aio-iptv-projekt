import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {publicPluginKey} from '../functions/_aio_free_plugins_v1.js';
import {isAioPanelIpkAlias,PUBLIC_IPK_PATH,PUBLIC_DEB_PATH} from '../functions/_aio_panel_public_v1.js';
import {OWNER_STATIC_PAGES,aioDocumentName,ownerDocumentHeaders,serveOwnerDocument} from '../functions/_aio_owner_pages.js';
import {OWNER_LIST_HINT,OWNER_LIST_PANEL} from '../functions/_aio_list_owner_markup.js';
const source=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const fakeOwner=async (req)=>{
  const raw=req.headers.get('Cookie');
  if(raw?.includes('=owner'))return {user:{is_owner:true}};
  throw Object.assign(new Error('private'),{status:raw?.includes('=member')?403:401});
};
const getSession=async req=>({user:{is_owner:req.headers.get('Cookie').includes('=owner')}});
const worker=source('functions/_middleware.js').replace(/^import .*$/gm,'').replace('export async function onRequest','async function onRequest');
const scope=vm.createContext({OWNER_STATIC_PAGES,aioDocumentName,ownerDocumentHeaders,serveOwnerDocument,OWNER_LIST_HINT,OWNER_LIST_PANEL,requireAdmin:fakeOwner,getSession,checkProtectedSessionNetwork:async()=>({allowed:true}),Request,Response,Headers,URL,ACCOUNT_RESTRICTED:'Restricted',publicPluginKey,isAioPanelIpkAlias,PUBLIC_IPK_PATH,PUBLIC_DEB_PATH});
vm.runInContext(worker,scope);
async function run(path,{role,method='GET',html='Owner test: private content',status=200}={}){
 let calls=0;
 const request=new Request('https://unit.test'+path,{method,headers:role?{Cookie:'aio_community_session='+role}:{}});
 const response=await scope.onRequest({request,env:{},next:async ()=>{
   ++calls;
   return new Response(method==='HEAD'?null:html,{status,headers:{'Content-Type':'text/html','Cache-Control':'public, max-age=800','ETag':'"test"'}});
 }});
 return [response,calls,await response.text()];
}
test('every internal HTML screen is registered, Studio and public help remain outside',()=>{
 const files=readdirSync(new URL('../',import.meta.url)).filter(x=>x.endsWith('.html'));
 const marked=files.filter(x=>source(x).includes('data-orbit-family="owner"')).map(x=>x.slice(0,-5));
 assert.equal(OWNER_STATIC_PAGES.size,16);
 for(const p of [...marked,'publisher'])assert.ok(OWNER_STATIC_PAGES.has(p),p);
 assert.ok(!source('studio.html').includes('publisher.html'));
 for(const p of ['guide-terminal-openwebif','status','studio','aio-connect-report','aio-list-upload','community','konto'])
   assert.ok(!OWNER_STATIC_PAGES.has(p),p);
});
test('guest and ordinary member receive no document body for each owner page',async()=>{
 for(const page of OWNER_STATIC_PAGES)for(const suffix of ['', '.html','/']){
   for(const [role,status] of [[undefined,401],['member',403],['expired',401]]){
     const [res,calls,text]=await run('/'+page+suffix,{role});
     assert.equal(res.status,status);
     assert.equal(calls,0);
     assert.doesNotMatch(text,/private content/);
     assert.equal(res.headers.get('cache-control'),'private, no-store');
   }
 }
});
test('owner can use the document without allowing shared or indexed caching',async()=>{
 const [res,calls,text]=await run('/publisher.html',{role:'owner'});
 assert.equal(res.status,200);assert.equal(calls,1);
 assert.match(text,/private content/);
 assert.equal(res.headers.get('cache-control'),'private, no-store');
 assert.equal(res.headers.get('etag'),null);
 const [head,count,body]=await run('/publisher',{method:'HEAD'});
 assert.equal(head.status,401); assert.equal(count,0); assert.equal(body,'');
});
test('account, access and appeal pages stay accessible but are not stored or indexed',async()=>{
 const rules=source('_headers').split(/\r?\n/);
 const [home]=await run('/index.html');
 assert.equal(home.headers.get('x-robots-tag'),null);
 assert.equal(home.headers.get('cache-control'),'public, max-age=800');
 for(const name of ['konto','access','appeal'])for(const suffix of ['','.html']){
   const path='/'+name+suffix;
   const start=rules.indexOf(path);
   assert.notEqual(start,-1,path);
   const headers=rules.slice(start+1,rules.indexOf('',start+1)).map(line=>line.trim());
   assert.ok(headers.includes('Cache-Control: private, no-store'),path);
   assert.ok(headers.includes('X-Robots-Tag: noindex, nofollow'),path);
   for(const role of [undefined,'member'])for(const method of ['GET','HEAD']){
     const [res,calls,body]=await run(path,{method,role,html:'account page'});
     assert.equal(res.status,200,path);
     assert.equal(calls,1,path);
     assert.equal(body,method==='HEAD'?'':'account page',path);
     assert.equal(res.headers.get('cache-control'),'private, no-store',path);
     assert.equal(res.headers.get('etag'),null,path);
     assert.equal(res.headers.get('x-robots-tag'),'noindex, nofollow',path);
     for(const key of ['referrer-policy','content-security-policy'])
       assert.equal(res.headers.get(key),home.headers.get(key),path);
   }
 }
});
test('mixed list upload contains moderation only in a verified owner response',async()=>{
 const html=source('aio-list-upload.html');
 for(const role of [undefined,'member','owner']){
   const [res,calls,text]=await run('/aio-list-upload.html',{role,html});
   assert.equal(res.status,200);assert.equal(calls,1);
   assert.equal(text.includes('id="aluAdmin"'),role==='owner');
   assert.equal(text.includes('id="aluOwnerUnlimited"'),role==='owner');
   assert.equal(res.headers.get('cache-control'),'private, no-store');
 }
});
test('legacy internal text does not pass to static asset delivery; pages for visitors do',async()=>{
 for(const path of ['/INSTRUKCJA.txt','/tatus%20--short','/docs/private.md','/archiwum/index-v3.html']){
   const [res,calls]=await run(path);
   assert.equal(res.status,404); assert.equal(calls,0);
 }
 for(const path of ['/','/studio','/guide-terminal-openwebif','/aio-connect-report','/status','/privacy-community']){
   const [res,calls]=await run(path);
   assert.equal(res.status,200); assert.equal(calls,1);
 }
});

test('owner pages load only packaged scripts and preserve the embedded dashboard',async()=>{
 const dynamic={'owner-hub':'_owner_hub_markup','owner-security-guide':'owner-security-guide',
   'owner-block-search':'owner-block-search','owner-safety':'owner-safety','aio-account-cleanup':'aio-account-cleanup'};
 for(const doc of [...OWNER_STATIC_PAGES,...Object.keys(dynamic)]){
   const code=source(dynamic[doc]?'functions/'+dynamic[doc]+'.js':doc+'.html');
   assert.doesNotMatch(code,/\son(?:click|load|submit|input|change|error|keydown)\s*=['"]/i,doc);
   for(const [,attrs,body] of code.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
     assert.equal(body.trim(),'',doc);
     const src=attrs.match(/\bsrc="\/?(assets\/js\/[\w.-]+)(?:\?[^"]*)?"/);
     assert.ok(src,doc);
     assert.ok(source(src[1]).length,src[1]);
   }
   for(const suffix of ['','.html','/']){
     const [res]=await run('/'+doc+suffix,{role:'owner'});
     const csp=res.headers.get('content-security-policy');
     assert.match(csp,/script-src 'self'; script-src-attr 'none'/,doc);
     assert.match(csp,/frame-ancestors 'self'/);
     assert.match(csp,/base-uri 'none'/);
     assert.equal(res.headers.get('referrer-policy'),'strict-origin');
     assert.equal(res.headers.get('cache-control'),'private, no-store');
   }
 }
});

test('session replies keep both cookies and discard shared cache directives, ordinary assets keep their cache',async()=>{
 const headers=new Headers({'Cache-Control':'public, max-age=900','Cloudflare-CDN-Cache-Control':'public','ETag':'"test"'});
 headers.append('Set-Cookie','first=1; HttpOnly; Secure');headers.append('Set-Cookie','second=2; HttpOnly; Secure');
 const res=await scope.onRequest({request:new Request('https://unit.test/api/community-auth'),env:{},
   next:async()=>new Response(null,{status:303,headers})});
 assert.equal(res.headers.get('cache-control'),'private, no-store');
 assert.equal(res.headers.get('cloudflare-cdn-cache-control'),null);
 assert.equal(res.headers.get('etag'),null);
 assert.deepEqual(res.headers.getSetCookie(),headers.getSetCookie());
 const [pub]=await run('/index.html');
 assert.equal(pub.headers.get('cache-control'),'public, max-age=800');
});
