import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {RELEASE_PACKAGES} from '../functions/_aio_release_packages_v1.js';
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
const v=RELEASE_PACKAGES.stablePanel, current=RELEASE_PACKAGES.panel[v];
const future=v.replace(/\d+$/,n=>String(Number(n)+1)), prev='18.2.1', base='https://aio-iptv-projekt.pages.dev';
const panelDir='/assets/releases/panelaio-18.2.3-aiohd/';
const filename=(ver=v,ext='ipk')=>'enigma2-plugin-extensions-panelaio_'+ver+'_all.'+ext;
const release=v=>'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/'+v+'/'+filename(v);
const asset=ext=>current[ext].url;
const url=(ext,ver=v)=>'/api/aio-panel-'+ext+(ver?'?version='+ver:'');
const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('only the two standard packages currently advertised are public, keeping the previous IPK alias',async()=>{
 const env={hits:[]},ctx={env,latest:{version:prev,filename:filename(prev),url:release(prev)}};
 const req=(ext,ver,method='HEAD',more='',extra={})=>
  (ext==='deb'?deb:ipk)[method==='HEAD'?'onRequestHead':'onRequestGet']({...ctx,...extra,request:new Request(base+url(ext,ver)+more,{method})});
 for(const ext of ['ipk','deb']){
  assert.equal((await req(ext,v)).headers.get('location'),asset(ext));
  assert.equal((await req(ext,'')).headers.get('location'),asset(ext));
  assert.equal((await req(ext,'18.2.3')).headers.get('location'),base+panelDir+filename('18.2.3',ext));
  for(const old of ['18.2.4','18.2.5','18.2.6','18.3.0'])
   assert.equal((await req(ext,old)).headers.get('location'),release(old).replace(/ipk$/,ext));
  for(const [version,formats] of Object.entries(RELEASE_PACKAGES.panel))
   assert.equal((await req(ext,version)).headers.get('location'),formats[ext].url);
  const info=await req(ext,v,'GET','&info=1');
  const obj=await info.json();assert.equal(obj.version,v);assert.equal(obj.file_name,filename(v,ext));
  assert.equal(obj.published_at,current[ext].published_at);
  for(const wrong of ['18.2.2-r10','18.2.1+hds2','999.9.9']) assert.equal((await req(ext,wrong,'GET')).status,404);
 }
 assert.equal((await req('ipk',prev)).headers.get('location'),release(prev));
 assert.equal((await req('deb',prev)).status,404);
 assert.equal((await req('ipk','', 'HEAD','',{fail:true})).headers.get('location'),asset('ipk'));
 assert.equal((await req('ipk','', 'HEAD','',{latest:{version:future,filename:filename(future),url:release(future)}})).headers.get('location'),asset('ipk'));
 assert.equal(env.hits.length,0);
 for(const ext of ['ipk','deb'])assert.equal((await req(ext,v,'GET')).headers.get('location'),asset(ext));
 assert.deepEqual(env.hits,['ipk','deb'].map(ext=>filename(v,ext)));
});

test('both checksum cards and the generated catalog expose the same exact public version',()=>{
 const sums=new Map(file('assets/releases/SHA256SUMS-'+v+'.txt').trim().split('\n').map(line=>line.split(/\s+/).reverse()));
 assert.ok(file('_redirects').includes('/assets/releases/'+filename(prev)+' '+url('ipk',prev)+' 302'));
 for(const page of ['plugin-aio-panel.html','downloads.html']){
  const html=file(page);
  if(page==='downloads.html')assert.ok(html.includes('assets/img/aio-panel-18.2.3.jpg'));
  else {
   const preview=JSON.parse(file('assets/js/aio-command-catalog.mjs').split('const previews=Object.freeze(')[1].split(');')[0])[page][0];
   assert.ok(html.includes(preview));
  }
  for(const ext of ['ipk','deb']){
   assert.ok(html.includes('href="'+url(ext)+'"'));assert.ok(html.includes(sums.get(filename(v,ext))));
  }
 }
 for(const records of [JSON.parse(file('data/downloads.json')),JSON.parse(file('data/aio-catalog-v1.json')).files]){
  for(const ext of ['ipk','deb']){
   const item=records.find(x=>x.title==='AIO Panel '+v+' — '+ext.toUpperCase());
   assert.equal(item.href,url(ext));assert.equal(item.access,'publiczny');
   assert.equal(item.sha256,sums.get(filename(v,ext)));
  }
 }
});
