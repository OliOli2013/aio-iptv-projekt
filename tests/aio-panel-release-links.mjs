import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
const disc='data:text/javascript,'+encodeURIComponent('export const latestPanelIpk=async ctx=>{if(ctx.fail)throw new Error("metadata offline");return ctx.latest};');
const audit='data:text/javascript,'+encodeURIComponent('export const recordPublicPanelHandoff=async(env,file)=>env.hits.push(file);export const readPublicPanelCount=async env=>env.hits.length;');
registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith('/functions/api/aio-panel-ipk.js')){
  if(s==='../_aio_panel_public_v1.js')return {url:disc,shortCircuit:true};
  if(s==='../_aio_owner_downloads.js')return {url:audit,shortCircuit:true};
 }
 return next(s,c);
}});
const {onRequestGet,onRequestHead}=await import('../functions/api/aio-panel-ipk.js');
const filename=v=>'enigma2-plugin-extensions-panelaio_'+v+'_all.ipk';
const asset=v=>'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/'+v+'/'+filename(v);
const path='/api/aio-panel-ipk';
const fixed=path+'?version=18.2.1';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('18.2.1 remains pinned; latest follows stable release and fallback does not loop',async()=>{
 const env={hits:[]}, ctx={env,latest:{version:'18.3.0',filename:filename('18.3.0'),url:asset('18.3.0')}};
 const req=(url,method='HEAD',extra={})=>(method==='HEAD'?onRequestHead:onRequestGet)({...ctx,...extra,request:new Request('https://aio-iptv-projekt.pages.dev'+url,{method})});
 for(const [url,version,extra] of [[fixed,'18.2.1',{}],[path,'18.3.0',{}],[path,'18.2.1',{fail:true}]]){
  const res=await req(url,'HEAD',extra);
  assert.equal(res.status,302);
  assert.equal(res.headers.get('location'),asset(version));
 }
 const info=await req(fixed+'&info=1','GET');
 assert.equal((await info.json()).version,'18.2.1');
 assert.equal(env.hits.length,0);
 assert.equal((await req(path+'?version=18.3.0','GET')).status,404);
 assert.equal((await req(fixed,'GET')).headers.get('location'),asset('18.2.1'));
 assert.deepEqual(env.hits,[filename('18.2.1')]);
});

test('both checksum cards and the generated catalog use the pinned download',()=>{
 assert.ok(read('_redirects').includes('/assets/releases/'+filename('18.2.1')+' '+fixed+' 302'));
 for(const page of ['plugin-aio-panel.html','downloads.html']){
  const html=read(page);
  assert.ok(html.includes('href="'+fixed+'"'));
  assert.ok(html.includes('daea5a21daa8f9d7122b9ecf5bdfb76eba915aa3d791f5486eca53007af73236'));
 }
 for(const records of [JSON.parse(read('data/downloads.json')),JSON.parse(read('data/aio-catalog-v1.json')).files]){
  const item=records.find(x=>x.title==='AIO Panel 18.2.1 — IPK');
  assert.equal(item.href,fixed);
 }
});
