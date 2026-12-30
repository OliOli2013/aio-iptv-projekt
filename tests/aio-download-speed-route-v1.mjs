// Test the current entitlement policy with real file routes, mirrors and R2 adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const fake='data:text/javascript,'+encodeURIComponent([
  'export const initAccess=async()=>{},sessionUser=async(r,e)=>e.user,getStatus=async e=>e.state;',
  'export const coreAdmitDownload=async e=>({allowed:e.admit}),activeSharedHold=async()=>null,logSecurity=async()=>{},reviewPaidSessionSharing=async()=>null;',
  'export const monitorDownload=async()=>({blocked:false}),queueIssuedFileAudit=(ctx,_id,_kind,_res,reason,range)=>{if(!range)ctx.env.files.push(reason);return _res;};',
  'export const queuePublicPackageHandoff=(ctx,res,name)=>{if(ctx.request.method==="GET"&&res.status===302)ctx.env.redirects.push(name)};',
  'export const checkAnonymousFileBurst=async()=>({blocked:false}),anonymousDeniedResponse=()=>new Response(null,{status:429}),recordDistributedAnonymousDenied=async()=>{};',
  'export const authorizeRange=async(e,r,u,k,consume)=>e.resume?{allowed:true,range_chunk:true}:consume();'
].join('\n'));
registerHooks({resolve(s,c,next){
  if(c.parentURL?.endsWith('/_aio_guest_download_v1.js') && !s.endsWith('/_aio_private_files.js'))return {url:fake,shortCircuit:true};
  if(c.parentURL?.includes('/functions/pliki/') && s.startsWith('../_aio_') &&
    !['_aio_guest_download_v1','_aio_private_files','_aio_panel_public','_aio_free_plugins','_aio_post_link_projection'].some(n=>s.includes(n)))
    return {url:fake,shortCircuit:true};
  if(c.parentURL?.endsWith('/_aio_free_plugins_v1.js') && s.endsWith('/_aio_owner_downloads.js'))return {url:fake,shortCircuit:true};
  return next(s,c);
}});
const {onRequest}=await import('../functions/pliki/[[path]].js');
function fixture(){
  const env={user:{id:'fixture',role:'user'},state:{free_remaining:2,active:false,email_verified:true},
    files:[],redirects:[],reads:0,admit:true,AIO_DOWNLOAD_STORAGE_MODE:'r2',AIO_PRIVATE_FILES:{
      head:async()=>({size:10000}),
      get:async(_k,o)=>{env.reads++;return {body:new Response(new Uint8Array(o.range?.length||10000)).body};}
    }};
  return env;
}
const run=(env,{method='GET',path='/pliki/fixture.zip',headers={}}={})=>onRequest({env,request:new Request('https://fixture.invalid'+path,{method,headers}),next:()=>{throw Error('No static delivery');}});
const headers={Range:'bytes=0-99'};
test('Guests and inactive members cannot download protected files even with legacy quota or a resume lease',async()=>{
  for(const [role,reason,code] of [['guest','aio_login',401],['member','aio_paid',403],['unverified','aio_verify_email',403]]){
    const env=fixture();
    if(role==='guest')env.user=null;
    if(role==='unverified')env.state.email_verified=false;
    env.resume=true;
    for(const options of [{},{headers}]){
      const res=await run(env,options);
      assert.equal(res.status,302);
      assert.equal(new URL(res.headers.get('location')).searchParams.get(reason),'1');
    }
    assert.equal((await run(env,{method:'HEAD'})).status,code);
    assert.deepEqual(env.files,[]);
    assert.equal(env.reads,0);
  }
});
test('7-day, VIP and owner: HEAD, GET, cancel and resumed Range with no speed cap',async()=>{
  for(const reason of ['grant','vip','owner']){
    const env=fixture();
    env.state={active:true,email_verified:true,[reason]:true};
    if(reason==='owner')env.user={id:'fixture',is_owner:true,role:'admin'};
    assert.equal((await run(env,{method:'HEAD'})).status,200);
    assert.deepEqual(env.files,[]);
    const a=await run(env);
    assert.equal(a.status,200);
    assert.equal(a.headers.get('x-aio-download-limit-kbps'),null);
    await a.body.cancel();
    env.resume=true;
    const b=await run(env,{headers});
    assert.equal(b.status,206);
    assert.equal((await b.arrayBuffer()).byteLength,100);
    assert.deepEqual(env.files,[reason]);
    env.state.active=false;
    assert.equal((await run(env,{headers})).status,302);
    assert.equal(env.reads,2);
  }
});
test('Author packages bypass quotas for all roles. Public Panel and release mirrors remain distinct',async()=>{
  for(const user of [null,{id:'fixture'}]){
    const env=fixture();
    env.user=user;
    env.admit=false;
    const alias=await run(env,{path:'/pliki/enigma2-plugin-extensions-panelaio_18.2.4_all.ipk'});
    assert.equal(alias.headers.get('location'),'/api/aio-panel-ipk');
    for(const ext of ['ipk','deb']){
      const name='enigma2-plugin-extensions-ppchannelsync_2.1.2_all.'+ext;
      const path='/pliki/'+name;
      const [a,b]=await Promise.all([run(env,{path}),run(env,{path,method:'HEAD'})]);
      for(const res of [a,b]){
        assert.equal(res.status,302);
        assert.equal(res.headers.get('x-aio-download-limit-kbps'),null);
        assert.equal(res.headers.get('location'),'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.2/'+name);
      }
      assert.equal(env.redirects.filter(item=>item===name).length,1);
    }
    assert.equal(env.reads,0);
    assert.deepEqual(env.files,[]);
  }
});
test('A denied admission never issues bytes or records a download',async()=>{
  const env=fixture();
  env.state.active=true;
  env.admit=false;
  assert.equal((await run(env)).status,403);
  assert.equal(env.reads,0);
  assert.deepEqual(env.files,[]);
});
