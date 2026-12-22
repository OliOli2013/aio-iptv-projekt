#!/usr/bin/env node
/* AIO Post Links V2 — isolated regression tests (no production network/D1/R2 calls). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const root=resolve(process.argv[2]||'.');
const src=(path)=>readFileSync(resolve(root,path),'utf8');
const moduleUrl=(js)=>'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
const linksUrl=moduleUrl(src('functions/_aio_post_links_v5.js'));
// The public AIO Panel module is an additional dependency of aio-post-link.
const projectionUrl=moduleUrl(src('functions/_aio_post_link_projection.js'));
const {projectPostText,projectLinkText}=await import(projectionUrl);
const panelUrl=moduleUrl(src('functions/_aio_panel_public_v1.js'));
const links=await import(linksUrl);
const ORIGIN='https://aio-iptv-projekt.pages.dev';
let count=0;
async function check(name,fn){await fn();console.log('OK '+(++count)+': '+name)}

await check('Megawrzuta: short file share is a metered external handoff',()=>{
 assert.equal(links.classifyPostLink('https://megawrzuta.pl/pi4s7axl',ORIGIN).kind,'external');
 assert.equal(links.classifyPostLink('https://www.megawrzuta.pl/mg3hctne',ORIGIN).kind,'external');
});
await check('Known share routes without extensions are file handoffs',()=>{
 const good=['https://www.mediafire.com/file/abcdefghijkl/plugin',
 'https://www.mediafire.com/file_premium/gm7x6ndj0q2rpwm/backup',
 'https://mega.nz/file/ABCDEFGH#key','https://gofile.io/d/abcdEFGH',
 'https://pixeldrain.com/u/abcde123','https://krakenfiles.com/view/abcde123/file.html',
 'https://www.dropbox.com/s/abcdefghi/plik',
 'https://www.dropbox.com/scl/fi/abcde123/plik?dl=0',
 'https://drive.google.com/file/d/abcde123456/view',
 'https://drive.google.com/uc?id=abcde123456',
 'https://we.tl/t-abcdef123','https://1fichier.com/?abcdef123'];
 for(const url of good) assert.equal(links.classifyPostLink(url,ORIGIN).kind,'external',url);
});
await check('Provider landing pages and spoofed hosts never become file shares',()=>{
 const info=['https://megawrzuta.pl/','https://megawrzuta.pl/info','https://megawrzuta.pl/regulamin',
 'https://evil-megawrzuta.pl/pi4s7axl','https://megawrzuta.pl.evil.example/pi4s7axl',
 'https://www.mediafire.com/','https://www.mediafire.com/about',
 'https://mega.nz/','https://mega.nz/blog','https://drive.google.com/drive/u/0/my-drive',
 'https://www.dropbox.com/home','https://megawrzuta.pl/i.jpg'];
 for(const url of info) assert.equal(links.classifyPostLink(url,ORIGIN).kind,'info',url);
});
await check('Existing local and explicit-file behavior preserved',()=>{
 assert.equal(links.classifyPostLink(ORIGIN+'/pliki/plik.ipk',ORIGIN).kind,'local');
 assert.equal(links.classifyPostLink('https://external.example/download/a.zip',ORIGIN).kind,'external');
 assert.equal(links.classifyPostLink('https://github.com/example/repository',ORIGIN).kind,'info');
 assert.equal(links.classifyPostLink('javascript:alert(1)',ORIGIN).kind,'invalid');
});
await check('Share URL normalization still validates against exact published text',()=>{
 const url='https://megawrzuta.pl/pi4s7axl';
 assert.ok(links.linksInPost('Oto plik: '+url+'.').includes(url));
 assert.ok(!links.linksInPost('Oto plik: https://megawrzuta.pl/other').includes(url));
});

// Test actual API dispatch with mocked account and D1 modules. No remote calls.
const events={clicks:[],handoffs:[],debits:0};
const postId='post-123456789';const commentId='comment-12345678';
const file=ORIGIN+'/pliki/example.zip';
let post={id:postId,content:'Link '+file+'\nhttps://megawrzuta.pl/pi4s7axl\nhttps://example.org/downloads/example.zip',kind:'community',status:'published'};
let comment={content:'Plik komentarza: '+file};
const env={COMMUNITY_DB:{
 async batch(){return [];},
 prepare(sql){return {
   bind(...args){return {
     async first(){
       if(sql.includes('FROM community_posts'))return args[0]===postId?post:null;
       if(sql.includes('FROM community_comments'))return args[0]===commentId&&args[1]===postId?comment:null;
       return null;
     },
     async run(){if(sql.includes('INSERT INTO aio_post_link_handoffs'))events.handoffs.push(args);return {meta:{changes:1}};},
     async all(){return {results:[]}}
   }}
 }}
}};
const stub=moduleUrl(`
export function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})}
export async function ensureSchema(){}
export async function sha256(s){return String(s).slice(0,30)}
export async function initAccess(){}
export async function sessionUser(request){return request.headers.get('x-test-user')==='member'?{id:'user-123'}:null}
export async function getStatus(){return globalThis.__aio_tests.status}
export async function coreAdmitDownload(){return {allowed:true,reason:'access'}}
export async function activeSharedHold(){return null}
export async function logSecurity(){}
export async function reviewPaidSessionSharing(){return null}
export async function monitorDownload(){return {blocked:false}}
export async function checkAnonymousFileBurst(){return {blocked:false}}
export async function recordPostFileClickV1(env,params){globalThis.__aio_tests.clicks.push(params)}
`);
// Tests only: use a shared in-memory fixture for synthetic quota and audit events.
globalThis.__aio_tests=events;
let apiText=src('functions/api/aio-post-link.js');
for(const path of ['../_community.js','../_aio_account_access.js','../_aio_security_journal.js','../_aio_security_v6.js','../_aio_security_core_v1.js','../_aio_post_file_stats_v1.js']){
 const quoted="from '"+path+"'";
 assert.ok(apiText.includes(quoted),path);
 apiText=apiText.replaceAll(quoted,'from '+JSON.stringify(stub));
}
assert.ok(apiText.includes("from '../_aio_post_links_v5.js'"));
apiText=apiText.replaceAll("from '../_aio_post_links_v5.js'",'from '+JSON.stringify(linksUrl));
assert.ok(apiText.includes("from '../_aio_panel_public_v1.js'"));
apiText=apiText.replaceAll("from '../_aio_panel_public_v1.js'",'from '+JSON.stringify(panelUrl));
const externalDisabled=moduleUrl('export async function prepareExternal(){return null}');
apiText=apiText.replaceAll("from '../_aio_external_speed_v1.js'",'from '+JSON.stringify(externalDisabled));
apiText=apiText.replaceAll("from '../_aio_post_link_projection.js'",'from '+JSON.stringify(projectionUrl));
apiText=apiText.replaceAll("from '../_aio_delivery_audit_v2.js'",'from '+JSON.stringify(moduleUrl('export async function recordDelivery(){}')));
apiText=apiText.replaceAll("from '../_aio_private_files.js'",'from '+JSON.stringify(moduleUrl(src('functions/_aio_private_files.js'))));
const api=await import(moduleUrl(apiText));
async function openPostLink(input,{member=true,commentRef='',active=false,vip=false,verified=true,owner=false}={}){
 events.status={email_verified:verified,active,vip,owner};
 const selection=typeof input==='number'?{link_index:input}:{href:input};
 const request=new Request(ORIGIN+'/api/aio-post-link',{
  method:'POST',headers:{'Content-Type':'application/json','x-test-user':member?'member':'guest',Origin:ORIGIN},
  body:JSON.stringify({post_id:postId,comment_id:commentRef,...selection})});
 const response=await api.onRequestPost({request,env});
 return {status:response.status,json:await response.json()};
}
await check('Read projection only includes slots and masks titles, not destinations',()=>{
 const p=projectPostText('Porada: https://example.test/guide?q=private, bare example.pl/abc i ⟦AIO-LINK:999⟧.','Tytuł https://example.org/ref');
 assert.equal(p.targets.length,3);assert.match(p.content,/⟦AIO-LINK:0⟧,/);
 assert.match(p.content,/⟦AIO-LINK:2⟧/);assert.doesNotMatch(p.content+p.title,/private|example|999/);
 assert.equal(projectLinkText('https://example.test/guide'),'[link dla VIP / 7 dni]');
});
post.content+='\nhttps://example.org/guide\n'+ORIGIN+'/api/aio-panel-ipk';
await check('Guest and FREE get no destination for any published link class',async()=>{
 for(const idx of [0,1,2,3,4]){
   const guest=await openPostLink(idx,{member:false});assert.equal(guest.status,401);assert.equal(guest.json.href,undefined);
   const free=await openPostLink(idx);assert.equal(free.status,403);assert.equal(free.json.post_paid_only,true);assert.equal(free.json.href,undefined);
 }
 const unverified=await openPostLink(3,{active:true,verified:false});assert.equal(unverified.status,403);assert.equal(unverified.json.href,undefined);
 assert.equal(events.handoffs.length,0);
});
await check('7D and VIP: external and editorial URLs are issued without FREE debits',async()=>{
 for(const vip of [false,true]){
   const a=await openPostLink(2,{active:true,vip});assert.equal(a.status,200);assert.equal(a.json.kind,'external');assert.equal(a.json.counted,false);
   const b=await openPostLink(3,{active:true,vip});assert.equal(b.json.kind,'info');assert.equal(b.json.counted,false);
 }
 assert.equal(events.handoffs.length,2);
});
await check('Owner may review link; public installer outside posts is not changed',async()=>{
 const target=await openPostLink(4,{active:true,owner:true});assert.equal(target.json.kind,'public');
});
await check('Local comment link requires paid access and attributes the approved post/comment',async()=>{
 const blocked=await openPostLink(0,{commentRef:commentId});assert.equal(blocked.status,403);
 const r=await openPostLink(0,{active:true,commentRef:commentId});assert.equal(r.status,200);assert.equal(r.json.kind,'local');
 const url=new URL(r.json.href);assert.equal(url.searchParams.get('aio_post'),postId);assert.equal(url.searchParams.get('aio_comment'),commentId);
});

await check('TVP Live published comment: no 7-day handoff and VIP resolves a local URL',async()=>{
 const original=comment.content;
 try {
  comment.content='https://aio-iptv-projekt.pages.dev/pliki/enigma2-plugin-extensions-aiotvplive_1.1.0_all.deb';
  const seven=await openPostLink(0,{active:true,commentRef:commentId});
  assert.equal(seven.status,403);assert.equal(seven.json.vip_required,true);
  const vip=await openPostLink(0,{active:true,vip:true,commentRef:commentId});
  assert.equal(vip.status,200);assert.equal(vip.json.kind,'local');
 }finally{comment.content=original;}
});

await check('Napisy RC3 release post: only verified VIP and owner can resolve the local ZIP',async()=>{
 const original=post.content;
 try {
  const zip=ORIGIN+'/pliki/AIO-Napisy-PL-Offline-3.1.0-rc3-TESTY.zip';
  post.content='**Pobierz paczkę ZIP • tylko VIP**\n'+zip;
  for(const [status,code] of [[{member:false},401],[{},403],[{active:true},403],[{active:true,vip:true,verified:false},403]]){
   const denied=await openPostLink(0,status);
   assert.equal(denied.status,code);
   assert.equal(denied.json.href,undefined);
   if(status.active&&!status.vip){assert.equal(denied.json.vip_required,true);assert.match(denied.json.error,/Napisy/);}
  }
  for(const status of [{active:true,vip:true},{active:true,owner:true}]){
   const result=await openPostLink(0,status);
   assert.equal(result.status,200);assert.equal(result.json.kind,'local');
   assert.equal(new URL(result.json.href).pathname,new URL(zip).pathname);
  }
 }finally{post.content=original;}
});

// The real issued-file journal must attribute a local GET from a verified comment.
let ownerText=src('functions/_aio_owner_downloads.js');
assert.ok(ownerText.includes("from './_aio_post_links_v5.js'"));
ownerText=ownerText.replace("from './_aio_post_links_v5.js'",'from '+JSON.stringify(linksUrl));
const deliveryUrl=moduleUrl(src('functions/_aio_delivery_audit_v2.js'));
ownerText=ownerText.replaceAll("from './_aio_delivery_audit_v2.js'",'from '+JSON.stringify(deliveryUrl));
const owner=await import(moduleUrl(ownerText));
const auditEnv={COMMUNITY_DB:{
 async batch(){return []},
 prepare(sql){return {
   bind(...args){return {
     async first(){
       if(sql.includes('FROM community_posts'))return args[0]===postId?post:null;
       if(sql.includes('FROM community_comments'))return args[0]===commentId&&args[1]===postId?comment:null;
       return null;
     },
     async run(){if(sql.includes('INSERT INTO aio_owner_downloads'))events.issued.push(args);return {meta:{changes:1}};}
   }},
   async all(){if(sql.startsWith('PRAGMA'))return {results:[{name:'access_reason'},{name:'source_post_id'}]};return {results:[]}}
 }}
}};
events.issued=[];
async function issue(url){
 const req=new Request(url,{method:'GET'});
 const resp=new Response('test',{status:200,headers:{'Content-Length':'4'}});
 await owner.recordIssuedFile(auditEnv,req,'user-123','account_free',resp,'free');
 return events.issued.at(-1);
}
await check('Verified published comment: local HTTP 200 attributed to correct post',async()=>{
 post.content='This post has no link';
 const row=await issue(file+'?aio_post='+postId+'&aio_comment='+commentId);
 assert.equal(row.at(-1),postId);
});
await check('Unpublished/forged comment: cannot attribute a download to a post',async()=>{
 comment=null;
 const row=await issue(file+'?aio_post='+postId+'&aio_comment='+commentId);
 assert.equal(row.at(-1),'');
});
await check('Published post body link: original attribution still works',async()=>{
 post.content='Link '+file;
 const row=await issue(file+'?aio_post='+postId);
 assert.equal(row.at(-1),postId);
});
console.log(`AIO POST LINKS V2: ${count}/${count} testów OK.`);
