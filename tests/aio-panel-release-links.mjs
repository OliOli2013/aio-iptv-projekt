import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const disc='data:text/javascript,'+encodeURIComponent('export const latestPanelIpk=async ctx=>{if(ctx.fail)throw new Error("metadata offline");return ctx.latest};');
const audit='data:text/javascript,'+encodeURIComponent('export const recordPublicPanelHandoff=async(env,file)=>env.hits.push(file);export const readPublicPanelCount=async env=>env.hits.length;');
registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith('/functions/api/aio-panel-ipk.js')){
  if(s==='../_aio_panel_public_v1.js')return {url:disc,shortCircuit:true};
  if(s==='../_aio_owner_downloads.js')return {url:audit,shortCircuit:true};
 }
 return next(s,c);
}});
const ipk=await import('../functions/api/aio-panel-ipk.js');
const deb=await import('../functions/api/aio-panel-deb.js');
const v='18.2.3', prev='18.2.1', base='https://aio-iptv-projekt.pages.dev';
const panelDir='/assets/releases/panelaio-18.2.3-aiohd/';
const filename=(v='18.2.3',ext='ipk')=>'enigma2-plugin-extensions-panelaio_'+v+'_all.'+ext;
const release=v=>'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/'+v+'/'+filename(v);
const asset=ext=>base+panelDir+filename(v,ext);
const url=(ext,ver=v)=>'/api/aio-panel-'+ext+(ver?'?version='+ver:'');
const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('only the two standard packages currently advertised are public, keeping the previous IPK alias',async()=>{
 const env={hits:[]},ctx={env,latest:{version:prev,filename:filename(prev),url:release(prev)}};
 const req=(ext,ver,method='HEAD',more='',extra={})=>
  (ext==='deb'?deb:ipk)[method==='HEAD'?'onRequestHead':'onRequestGet']({...ctx,...extra,request:new Request(base+url(ext,ver)+more,{method})});
 for(const ext of ['ipk','deb']){
  assert.equal((await req(ext,v)).headers.get('location'),asset(ext));
  assert.equal((await req(ext,'')).headers.get('location'),asset(ext));
  const info=await req(ext,v,'GET','&info=1');
  const obj=await info.json();assert.equal(obj.version,v);assert.equal(obj.file_name,filename(v,ext));
  for(const wrong of ['18.2.2-r10','18.2.1+hds2','999.9.9']) assert.equal((await req(ext,wrong,'GET')).status,404);
 }
 assert.equal((await req('ipk',prev)).headers.get('location'),release(prev));
 assert.equal((await req('deb',prev)).status,404);
 assert.equal((await req('ipk','', 'HEAD','',{fail:true})).headers.get('location'),asset('ipk'));
 assert.equal((await req('ipk','', 'HEAD','',{latest:{version:'18.3.0',filename:filename('18.3.0'),url:release('18.3.0')}})).headers.get('location'),release('18.3.0'));
 assert.equal(env.hits.length,0);
 for(const ext of ['ipk','deb'])assert.equal((await req(ext,v,'GET')).headers.get('location'),asset(ext));
 assert.deepEqual(env.hits,['ipk','deb'].map(ext=>filename(v,ext)));
});

test('both checksum cards and the generated catalog expose the same exact public version',()=>{
 const sums=file('assets/releases/SHA256SUMS-18.2.3.txt').trim().split('\n').map(line=>line.split(/\s+/)[0]);
 assert.ok(file('_redirects').includes('/assets/releases/'+filename(prev)+' '+url('ipk',prev)+' 302'));
 for(const page of ['plugin-aio-panel.html','downloads.html']){
  const html=file(page);assert.ok(html.includes('assets/img/aio-panel-18.2.3.jpg'));
  for(const [i,ext] of ['ipk','deb'].entries()){
   assert.ok(html.includes('href="'+url(ext)+'"'));assert.ok(html.includes(sums[i]));
  }
 }
 for(const records of [JSON.parse(file('data/downloads.json')),JSON.parse(file('data/aio-catalog-v1.json')).files]){
  for(const ext of ['ipk','deb']){
   const item=records.find(x=>x.title==='AIO Panel '+v+' — '+ext.toUpperCase());
   assert.equal(item.href,url(ext));assert.equal(item.access,'publiczny');
   const bytes=readFileSync(new URL('../'+panelDir.slice(1)+filename(v,ext),import.meta.url));
   const digest=createHash('sha256').update(bytes).digest('hex');
   assert.equal(bytes.length, ext==='deb'?9820044:9820062);
   assert.equal(item.sha256,digest);assert.ok(sums.includes(digest));
  }
 }
});
