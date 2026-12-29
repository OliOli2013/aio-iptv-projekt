// Route-level unit tests: in-memory R2 and synthetic policy state, no external requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const fake='data:text/javascript,'+encodeURIComponent([
  'export const initAccess=async e=>{e.auth++;},sessionUser=async(r,e)=>e.user,getStatus=async e=>e.stateSequence?.length?e.stateSequence.shift():e.state;',
  'export const coreAdmitDownload=async e=>({allowed:e.admit!==false});',
  'export const recordPaidCompletion=async(e,r,u)=>{e.completions?.push(u)};',
  'export const activeSharedHold=async(e)=>e.hold||null,logSecurity=async(e,r,t,u,d)=>{e.audit?.push([t,u,d])},reviewPaidSessionSharing=async(e)=>e.sharing||null;',
  'export const monitorDownload=async(e)=>({blocked:!!e.blocked}),queueIssuedFileAudit=(_c,_u,_a,res)=>res,queuePublicPackageHandoff=()=>{};',
  'export const checkAnonymousFileBurst=async()=>({blocked:false}),anonymousDeniedResponse=()=>new Response(null,{status:429}),recordDistributedAnonymousDenied=async()=>{};',
  'export const authorizeRange=async(_e,_r,_u,_k,consume)=>consume();'
].join('\n'));
const fakes=/(?:_aio_account_access|_aio_security_core_v1|_aio_owner_downloads|_aio_security_journal|_aio_security_v6|_aio_anon_shield_v1|_aio_distributed_monitor_v1|_aio_range_issue_v1)\.js$/;
registerHooks({resolve(s,c,next){if(c.parentURL?.includes('/functions/')&&fakes.test(s))return {url:fake,shortCircuit:true};return next(s,c);}});
const {onRequest}=await import('../functions/pliki/[[path]].js');
const {onRequest:member}=await import('../functions/api/aio-member-download.js');
const {publicPluginKey,publicPluginLink}=await import('../functions/_aio_free_plugins_v1.js');
const {listRows,normalizeListUrl}=await import('../functions/_aio_catalog_downloads_v2.js');
const ORIGIN='https://fixture.invalid';
const path='/pliki/test-fixture.zip';
const access={active:true,email_verified:true};
const base=()=>({user:{id:'fixture',role:'user'},state:{...access},auth:0,reads:0,
  AIO_DOWNLOAD_STORAGE_MODE:'r2',AIO_PRIVATE_FILES:{head:async()=>({size:7}),get:async()=>({body:'fixture'})},admit:true});
const run=(env,method='GET',p=path,headers={},handler=onRequest)=>handler({env,request:new Request(ORIGIN+p,{method,headers}),next:()=>{throw Error('No static download');}});
test('7D, VIP and owner: protected R2 GET, HEAD and Range work, no FREE throttle',async()=>{
 for(const mode of [{},{vip:true},{owner:true}]){
  const e=base();Object.assign(e.state,mode);
  const h=await run(e,'HEAD');assert.equal(h.status,200);assert.equal(await h.text(),'');
  const ok=await run(e);assert.equal(await ok.text(),'fixture');assert.match(ok.headers.get('cache-control'),/no-store/);
  const partial=await run(e,'GET',path,{Range:'bytes=0-6'});assert.equal(partial.status,206);
  assert.equal(partial.headers.get('x-aio-download-limit-kbps'),null);
 }
});
test('Guest, FREE with remaining quota, expired, unverified and holds do not get protected bytes',async()=>{
 for(const [over,q,head] of [
   [{user:null},'aio_login',401],[{state:{active:false,email_verified:true,free_remaining:3}},'aio_paid',403],
   [{state:{active:false,email_verified:false}},'aio_verify_email',403]
 ]){
  const e={...base(),...over};e.AIO_PRIVATE_FILES={head(){throw Error('No read before authorization');}};
  const r=await run(e);assert.equal(r.status,302);assert.match(r.headers.get('location'),new RegExp(q));
  assert.equal((await run(e,'HEAD')).status,head);
 }
 for(const over of [{hold:{}},{sharing:true},{blocked:true},{admit:false}]){
  const e={...base(),...over};assert.equal((await run(e)).status,403);
 }
 const expired={...base(),stateSequence:[access,{active:false,email_verified:true}]};
 assert.match((await run(expired)).headers.get('location'),/aio_paid/);
});
test('Only exact authored packages are public, including guests with a stale session',async()=>{
 const e=base();e.user=null;
 const p='/pliki/E2-Security_1.1.1_all.ipk';
 assert.equal(publicPluginKey(p),p.slice(1));assert.equal((await run(e,'HEAD',p)).status,200);
 assert.equal(await (await run(e,'GET',p)).text(),'fixture');assert.equal(e.auth,0);
 for(const name of ['/pliki/enigma2-plugin-extensions-dreamosatxsignal_2.0+pl2_all.ipk','/pliki/enigma2-plugin-skins-aiohd-next_3.2.1-r3_all.ipk','/pliki/E2-Security_1.1.1_all.ipk.zip']){
   assert.equal(publicPluginKey(name),null);assert.match((await run(e,'GET',name)).headers.get('location'),/aio_login/);
 }
 assert.equal(publicPluginLink('https://github.com/OliOli2013/NeoRadio/releases/tag/v3.2.1',ORIGIN),'https://github.com/OliOli2013/NeoRadio/releases/tag/v3.2.1');
 assert.equal(publicPluginLink('https://github.com/other/NeoRadio/releases/tag/v3.2.1',ORIGIN),null);
 assert.equal((await run(e,'GET','/pliki/enigma2-plugin-extensions-panelaio_18.2.1_all.ipk')).headers.get('location'),'/api/aio-panel-ipk');
});
test('Missing R2 and invalid content fail closed for premium; authored fallback is pinned',async()=>{
 for(const [env,status] of [[{AIO_DOWNLOAD_STORAGE_MODE:'legacy'},503],[{AIO_PRIVATE_FILES:null},503],
   [{AIO_PRIVATE_FILES:{head:async()=>null,get:async()=>null}},404],
   [{AIO_PRIVATE_FILES:{head:async()=>({size:7,writeHttpMetadata:h=>h.set('Content-Type','text/html')}),get:async()=>({body:'fixture'})}},502]]){
  assert.equal((await run({...base(),...env})).status,status);
 }
 const e={...base(),user:null,AIO_PRIVATE_FILES:{head:async()=>null,get:async()=>null}};
 const fallback=await run(e,'HEAD','/pliki/E2-Security_1.1.1_all.ipk');
 assert.equal(fallback.status,302);
 assert.match(fallback.headers.get('location'),/^https:\/\/raw\.githubusercontent\.com\/OliOli2013\/aio-iptv-projekt\/[a-f0-9]{40}\/pliki\/E2-Security/);
});
test('Multi-Click link requires current verified VIP/7D and never reveals source to guest/FREE',async()=>{
 const target='/api/aio-member-download?id=multi-145';
 const invoke=(e,m='GET',p=target)=>run(e,m,p,{},member);
 const guest=await invoke({...base(),user:null});assert.match(guest.headers.get('location'),/aio_login/);
 const basic=await invoke({...base(),state:{active:false,email_verified:true,free_remaining:3}});assert.match(basic.headers.get('location'),/aio_paid/);
 const paid=await invoke(base());assert.equal(paid.headers.get('location'),'https://multi-click.pl/index.php?controller=attachment&id_attachment=145&bcf_download=1');
 const head=await invoke(base(),'HEAD');assert.equal(head.status,204);assert.equal(head.headers.get('location'),null);
 assert.equal((await invoke(base(),'GET','/api/aio-member-download?id=multi-666')).status,404);
});
test('Meridian exact release is FREE for guests and signed-in accounts without checking quota',async()=>{
 const route='/api/aio-member-download?id=skin-aiohd-500';
 const target='https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/download/5.0.0-r0/enigma2-plugin-skins-aiohd-next_5.0.0-r0_all.ipk';
 for(const policy of [{user:null},{state:{active:false,email_verified:true,free_remaining:0}},
   {state:{active:true,vip:true}},{state:{active:true}},{state:{active:false,email_verified:false}}]){
   const env={...base(),...policy};
   for(const method of ['GET','HEAD']){
     const ok=await run(env,method,route,{},member);
     assert.equal(ok.status,302);
     assert.equal(ok.headers.get('location'),target);
     assert.equal(ok.headers.get('x-aio-download-limit-kbps'),null);
     assert.equal(env.auth,0);
   }
 }
 const guest={...base(),user:null};
 for(const suffix of ['&id=multi-145','&editor=1']){
   assert.equal((await run(guest,'GET',route+suffix,{},member)).status,404);
 }
 assert.match((await run(guest,'GET','/api/aio-member-download?id=skin-aiohd-321',{},member)).headers.get('location'),/aio_login/);
});
test('Public list projection can only issue opaque identifiers for manifest-controlled packages',async()=>{
 const allowed='https://github.com/OliOli2013/PanelAIO-Lists/raw/main/archives/Polska_13E_AIO_Panel.zip';
 const rows=await listRows(async()=>Response.json([
   {id:'polska_13e_aio_panel',author:'AIO Team',url:allowed,description:'Opis '+allowed,extra:{url:allowed}},
   {id:'copy',url:allowed},{id:'invalid',url:'https://example.invalid/list.zip'}
 ]));
 assert.equal(rows.length,1);assert.match(rows[0].key,/^list-[a-f0-9]{32}$/);
 assert.equal(rows[0].row.description,'Opis ');assert.equal(rows[0].row.extra,undefined);assert.equal(rows[0].row.url,undefined);
});
test('E2 Doctor 3.0.0 IPK and DEB are exact publisher mirrors available without a session',async()=>{
 const stem='enigma2-plugin-extensions-e2doctor_3.0.0_all';
 const src='https://raw.githubusercontent.com/OliOli2013/E2-Doctor-Plugin/50897841f5fb78364a11cf6933ff3ddbb3cd3b4f/releases/';
 for(const ext of ['ipk','deb']){
  const pathname='/pliki/'+stem+'.'+ext;
  const env={...base(),user:null};
  for(const method of ['GET','HEAD']){
   const res=await run(env,method,pathname);
   assert.equal(res.status,302);
   assert.equal(res.headers.get('location'),src+stem+'.'+ext);
   assert.equal(res.headers.get('x-aio-download-limit-kbps'),null);
   assert.equal(env.auth,0);
  }
  assert.equal(publicPluginKey(pathname+'.zip'),null);
 }
});
test('NeoRadio 3.3.0 packages are public exact mirrors, not a filename pattern',async()=>{
 const prefix='/pliki/enigma2-plugin-extensions-neoradio_3.3.0_all';
 const origin='https://raw.githubusercontent.com/OliOli2013/NeoRadio/7998b61d4d74fc073edaca255fad99cb35f7e816/releases/';
 for (const ext of ['ipk','deb']) {
  const name=prefix+'.'+ext;
  const env={...base(),user:null};
  for (const method of ['GET','HEAD']) {
   const response=await run(env,method,name);
   assert.equal(response.status,302);
   assert.equal(response.headers.get('location'),origin+name.split('/').at(-1));
   assert.equal(response.headers.get('x-aio-download-limit-kbps'),null);
   assert.equal(env.auth,0);
  }
  assert.equal(publicPluginKey(name+'.zip'),null);
 }
});

test('NeoRadio 3.3.1 packages are public exact mirrors, not a filename pattern',async()=>{
 const prefix='/pliki/enigma2-plugin-extensions-neoradio_3.3.1_all';
 const origin='https://raw.githubusercontent.com/OliOli2013/NeoRadio/dd6de78247ee1c0eaa7ad965fabafef9babcebf4/releases/';
 for (const ext of ['ipk','deb']) {
  const name=prefix+'.'+ext;
  const env={...base(),user:null};
  for (const method of ['GET','HEAD']) {
   const response=await run(env,method,name);
   assert.equal(response.status,302);
   assert.equal(response.headers.get('location'),origin+name.split('/').at(-1));
   assert.equal(response.headers.get('x-aio-download-limit-kbps'),null);
   assert.equal(env.auth,0);
  }
  assert.equal(publicPluginKey(name+'.zip'),null);
 }
});

test('AIO Napisy PL exact IPK and DEB remain public, without session or FREE throttle',async()=>{
 const stem='enigma2-plugin-extensions-aionapisypl_1.0.0_all';
 const origin='https://raw.githubusercontent.com/OliOli2013/AIO-Napisy-PL/e59ea7290102c47a8960cc710a8e96a815005829/packages/';
 for(const ext of ['ipk','deb']){
  const name='/pliki/'+stem+'.'+ext;
  for(const policy of [{user:null},{state:{active:false,email_verified:true}},{state:{active:true,vip:true}},{state:{active:true}}]){
   const env={...base(),...policy};
   for(const method of ['GET','HEAD']){
    const res=await run(env,method,name);
    assert.equal(res.status,302);
    assert.equal(res.headers.get('location'),origin+stem+'.'+ext);
    assert.equal(res.headers.get('x-aio-download-limit-kbps'),null);
    assert.equal(env.auth,0);
   }
  }
  assert.equal(publicPluginKey(name+'.zip'),null);
 }
});

test('Retired Azman bouquets never enter website catalog or resolve old GET links',async()=>{
 const upstream='https://raw.githubusercontent.com/azman26/azmanIPTVsettings/main/userbouquet.kamery-toya-rysiek_52.tv';
 const zip='https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/archives/';
 const fixture=[
  {name:'Bukiet Azman - Kamery Toya',author:'Azman',url:upstream},
  {name:'Other label',url:upstream},
  {name:'Bukiet Azman - mirror',url:zip+'mirror.zip'},
  {name:'Old mirror',author:' AZMAN ',url:zip+'other.zip'},
  {id:'polska_13e_aio_panel',name:'Polska 13E AIO Panel',author:'AIO Team',url:zip+'Polska_13E_AIO_Panel.zip'},
  {name:'JakiTaki 13E',author:'JakiTaki',url:zip+'jakitaki.zip'}
 ];
 assert.equal(normalizeListUrl(upstream),null);
 const rows=await listRows(async()=>Response.json(fixture));
 assert.deepEqual(rows.map(x=>x.row.author),['AIO Team','JakiTaki']);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(upstream));
 const id='list-'+[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json(fixture);
  const old=await run(base(),'GET','/api/aio-member-download?id='+id,{},member);
  assert.equal(old.status,404);
  assert.equal(old.headers.get('location'),null);
  const remaining=await run(base(),'GET','/api/aio-member-download?id='+rows[0].key,{},member);
  assert.equal(remaining.status,302);
  assert.equal(remaining.headers.get('location'),zip+'Polska_13E_AIO_Panel.zip');
 }finally{globalThis.fetch=original;}
});

test('post-audit publisher packages use only exact public release handoffs',async()=>{
 const entries=[
  ['PiconUpdater','v2.0.2','enigma2-plugin-extensions-piconupdater_2.0.2_all',['ipk','deb']],
  ['MyUpdater-Plugin','v5.2','enigma2-plugin-extensions-myupdater_5.2_all',['ipk','deb']],
  ['MyUpdater-Plugin','v5.3','enigma2-plugin-extensions-myupdater_5.3_all',['ipk','deb']],
  ['E2-Doctor-Plugin','3.1.1','enigma2-plugin-extensions-e2doctor_3.1.1_all',['ipk','deb']],
  ['AIO-Napisy-PL','v2.0.0','enigma2-plugin-extensions-aionapisypl_2.0.0_all',['ipk','deb']],
  ['E2-Doctor-Plugin','3.1.0','enigma2-plugin-extensions-e2doctor_3.1.0_all',['ipk','deb']],
  ['IPTV-Dream-Plugin','9.0.1','enigma2-plugin-extensions-iptvdream_9.0.1_all',['ipk','deb']],
  ['PPChannelSync-Plugin','2.1.3','enigma2-plugin-extensions-ppchannelsync_2.1.3_all',['ipk','deb']],
  ['SimpleIPTV_EPG','4.0.4','enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all',['ipk','deb']],
  ['SimpleIPTV_EPG','4.0.3','enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all',['ipk','deb']],
  ['OpenCamView-Plugin','v2.0.3','enigma2-plugin-extensions-opencamview_2.0.3_all',['ipk','deb']],
  ['AIOHD-NEXT-Skin','5.1.0-r0','enigma2-plugin-skins-aiohd-next_5.1.0-r0_all',['ipk']],
 ];
 const env={...base(),user:null};
 for(const [repo,tag,stem,formats] of entries)for(const ext of formats){
  const filename=stem+'.'+ext;const path='/pliki/'+filename;
  assert.equal(publicPluginKey(path),path.slice(1));
  assert.equal(publicPluginKey(path+'.zip'),null);
  const response=await run(env,'GET',path);
  assert.equal(response.status,302);
  assert.equal(response.headers.get('location'),'https://github.com/OliOli2013/'+repo+'/releases/download/'+tag+'/'+filename);
 }
 assert.equal(publicPluginKey('/pliki/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.deb'),null);
 assert.equal(env.auth,0);
});

test('DreamosatX preserves the protected storage key but uses the actual control version on download',async()=>{
 const path='/pliki/enigma2-plugin-extensions-dreamosatxsignal_2.0+pl2_all.ipk';
 const env=base();
 const original=env.AIO_PRIVATE_FILES;
 env.AIO_PRIVATE_FILES={...original,head:async key=>{
   assert.equal(key,path.slice(1));
   return original.head(key);
 }};
 for(const method of ['GET','HEAD']){
   const res=await run(env,method,path);
   assert.equal(res.status,200);
   assert.match(res.headers.get('content-disposition'),/dreamosatxsignal_2\.0%2Bpl1_all\.ipk$/);
 }
});
test('VIP-only refusal is counted once for GET and never for HEAD',async()=>{
 const e={...base(),audit:[]};
 const url='/pliki/enigma2-plugin-extensions-aiotvplive_1.1.0_all.deb';
 for(const method of ['HEAD','GET'])assert.equal((await run(e,method,url)).status,403);
 assert.deepEqual(e.audit,[['download_denied','fixture','Wymagany VIP — AIO TVP Live']]);
});
test('TVP Live and Napisy RC3 require VIP or owner including HEAD, encoded names and ranges',async()=>{
 for(const name of ['enigma2-plugin-extensions-aiotvplive_1.1.0_all.ipk',
                    'enigma2-plugin-extensions-aiotvplive_1.1.0_all.deb',
                    'AIO-Napisy-PL-Offline-3.1.0-rc3-TESTY.zip']){
  const url='/pliki/'+name;
  for(const p of [url,url.replace('aiotvp','%61iotvp').replace('Napisy','%4Eapisy')+'?aio_post=123']){
   assert.equal(publicPluginKey(new URL(ORIGIN+p).pathname),null);
   assert.equal(publicPluginLink(p,ORIGIN),null);
   const retired=p.replace('1.1.0','1.0.0');
   if(retired!==p){
    assert.equal((await run(base(),'GET',retired)).status,410);
    assert.equal((await run(base(),'HEAD',retired)).status,410);
   }
   for(const [changes,expected] of [
    [{user:null},401],[{state:{...access,active:false}},403],[{state:{...access,vip:true,email_verified:false}},403],
    [{state:{...access,vip:true,active:false}},403],[{},403],[{state:{...access,vip:true},hold:{}},403]
   ]){
    const env={...base(),...changes};
    let reads=0;
    env.AIO_PRIVATE_FILES={head:async()=>{reads++;return null},get:async()=>{reads++;return null}};
    assert.equal((await run(env,'HEAD',p)).status,expected);
    for(const headers of [{},{Range:'bytes=0-6'}]){
     const res=await run(env,'GET',p,headers);
     assert.ok([302,403].includes(res.status));assert.doesNotMatch(res.headers.get('Location')||'',/github|^https?:\/\/[^/]+\/pliki\//i);
    }
    assert.equal(reads,0);
   }
   for(const status of [{vip:true},{owner:true}]){
    const e=base();Object.assign(e.state,status);
    const keys=[];
    e.AIO_PRIVATE_FILES={head:async key=>{keys.push(key);return {size:7}},get:async key=>{keys.push(key);return {body:'fixture'}}};
    assert.equal((await run(e,'HEAD',p)).status,200);
    const ok=await run(e,'GET',p);assert.equal(ok.status,200);assert.equal(await ok.text(),'fixture');
    assert.match(ok.headers.get('cache-control'),/no-store/);
    const range=await run(e,'GET',p,{Range:'bytes=0-6'});assert.equal(range.status,206);
    assert.deepEqual([...new Set(keys)],['vip/'+name]);
    e.stateSequence=[e.state,access];
    assert.equal((await run(e,'GET',p,{Range:'bytes=0-6'})).status,403);
   }
  }
 }
});

test('synchronized mirrors keep exact anonymous HEAD downloads',async()=>{
 const {RELEASE_PACKAGES}=await import('../functions/_aio_release_packages_v1.js');
 for(const [key,url] of Object.entries(RELEASE_PACKAGES.mirrors)){
  const env={...base(),user:null};
  assert.equal(publicPluginKey('/'+key),key);
  assert.equal((await run(env,'HEAD','/'+key)).headers.get('location'),url);
  assert.equal(publicPluginKey('/'+key+'.private'),null);
  assert.equal(env.auth,0);
 }
});

test('NeoRadio upstream name may omit only the exact version pinned in the URL',async()=>{
 const {verifiedPublicPackage}=await import('../functions/_aio_public_delivery_v3.js');
 const file='enigma2-plugin-extensions-neoradio_8.0.0_all.deb', href='pliki/'+file;
 const url='https://github.com/OliOli2013/NeoRadio/releases/download/v8.0.0/enigma2-plugin-extensions-neoradio_all.deb';
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('abc'))).toString('hex');
 const env={...base(),user:null,ASSETS:{fetch:async()=>Response.json([{href,access:'publiczny',sha256:hash}])}};
 const ctx={env,request:new Request(ORIGIN+'/'+href)};
 const previous=globalThis.fetch;
 try{
  for(const body of ['abc','bad']){
   globalThis.fetch=async()=>new Response(body,{headers:{'Content-Length':'3'}});
   const res=await verifiedPublicPackage(ctx,url,file);
   assert.equal(res.status,body==='abc'?200:502);
   if(res.ok)assert.equal(res.headers.get('Content-Disposition'),'attachment; filename="'+file+'"');
  }
  for(const bad of [url.replace('8.0.0','8.0.1'),url.replace('NeoRadio','Other'),url.replace('.deb','.ipk')])
   assert.equal(await verifiedPublicPackage(ctx,bad,file),null);
 }finally{globalThis.fetch=previous;}
});

test('NeoRadio 3.3.1 GET verifies the published digest before returning bytes',async()=>{
 const file='enigma2-plugin-extensions-neoradio_3.3.1_all.ipk',href='pliki/'+file;
 const previous=globalThis.fetch;
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('abc'))).toString('hex');
 const env={...base(),user:null,ASSETS:{fetch:async()=>Response.json([{href,access:'publiczny',sha256:hash}])}};
 try{
   for(const body of ['abc','bad']){
     globalThis.fetch=async()=>new Response(body,{headers:{'Content-Length':'3'}});
     const res=await run(env,'GET','/'+href);
     assert.equal(res.status,body==='abc'?200:502);
     if(res.ok)assert.equal(await res.text(),'abc');
     assert.equal(res.headers.get('Location'),null);
     assert.equal(env.auth,0);
   }
 }finally{globalThis.fetch=previous;}
});
test('Authenticated catalog denials are counted once on GET only and never admit a file',async()=>{
 for(const verified of [false,true]){
   const env={...base(),audit:[],state:{active:false,email_verified:verified}};
   for(const m of ['HEAD','GET'])await run(env,m,'/api/aio-member-download?id=multi-145',{},member);
   assert.deepEqual(env.audit.map(x=>x.slice(0,2)),[['download_denied','fixture']]);
 }
});
test('Editor ZIP is one security admission only on a successful, intentional authorized GET',async()=>{
 const original=globalThis.fetch;
 const mock=[{id:'polska_13e_aio_panel',name:'Polska',author:'AIO Team',url:'https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/archives/Polska_13E_AIO_Panel.zip'}];
 const [row]=await listRows(async()=>Response.json(mock));
 const p='/api/aio-member-download?editor=1&id='+row.key;
 const prep=()=>({bind:()=>({run:async()=>({})})});
 const env={...base(),audit:[],completions:[],COMMUNITY_DB:{prepare:prep,batch:async()=>{}},state:{...access,vip:true}};
 let ok=false;
 try{
  globalThis.fetch=async url=>String(url).endsWith('.zip')?new Response('zip',{status:ok?200:502,headers:{'Content-Length':'3'}}):Response.json(mock);
  assert.equal((await run(env,'HEAD',p,{},member)).status,204);
  assert.equal((await run(env,'GET',p,{},member)).status,502);
  ok=true;
  const speculative=await run(env,'GET',p,{purpose:'prefetch'},member);
  await speculative.text();assert.deepEqual(env.audit,[]);
  const res=await run(env,'GET',p,{},member);assert.equal(res.status,200);
  assert.deepEqual(env.completions,[]);
  assert.equal(await res.text(),'zip');assert.deepEqual(env.completions,['fixture']);
  assert.deepEqual(env.audit,[['download_issued','fixture','Edytor list • vip']]);
 }finally{globalThis.fetch=original;}
});
