import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

class El {
  constructor(tag=''){Object.assign(this,{tag,children:[],dataset:{},style:{},hidden:false,textContent:'',classList:{add(){},remove(){},toggle(){}}});}
  append(...items){this.children.push(...items);}
  after(item){this.append(item);}
  replaceChildren(...items){this.children=items;}
  remove(){}
  setAttribute(name,value){this[name]=value;}
  addEventListener(){}
  scrollIntoView(){}
  descendants(){return this.children.flatMap(n=>[n,...n.descendants()]);}
  querySelector(s){
    return this.descendants().find(n=>{
      if(s==='a.aio-owner-bell')return n.tag==='a'&&n.className?.split(' ').includes('aio-owner-bell');
      if(s.startsWith('.'))return n.className?.split(' ').includes(s.slice(1));
      if(s==='[data-aod-audit-count]')return 'aodAuditCount' in n.dataset;
      const count=s.match(/^\[data-aod-count="([^"]+)"\]$/);
      return count&&n.dataset.aodCount===count[1];
    })||null;
  }
}
async function fixture(items,audit_warnings=[],complete=true,authorized=true){
  const total=items.reduce((sum,item)=>sum+item.count,0);
  const a={ok:true,total,items,audit_warnings,complete};
  const known={
    '/api/community-auth':{authenticated:authorized,email_verified:true,user:{is_owner:authorized,id:'test-owner'}},
    '/api/aio-owner-attention':a,
    '/api/list-inbox?scope=admin':{ok:true,items:[],unread:0},
    '/api/aio-health':{ok:true}
  };
  const host=new El('main'),notice=new El('p'),bar=new El('nav');
  host.append(notice);
  const document={body:host,head:new El('head'),readyState:'complete',createElement:tag=>new El(tag),addEventListener(){},
    querySelector(s){
      return ({'.aio-account-main':host,'.aio-account-notice':notice,'.portal-topbar .portal-topbar-links':bar})[s]||null;
    }};
  const calls=[];
  const context={window:{setInterval(){},setTimeout,clearTimeout,addEventListener(){}},
    document,location:{search:'?widok=administracja',hash:'#aio-owner-attention-panel'},URLSearchParams,AbortController,setTimeout,clearTimeout,
    requestAnimationFrame:fn=>fn(),localStorage:{getItem:()=>null},fetch:async(url)=>{
      calls.push(url);assert.ok(Object.hasOwn(known,url),url);return {ok:true,status:200,json:async()=>known[url]};
    }};
  for(const name of ['aio-owner-dashboard-v3.js','aio-owner-bell-v1.js'])vm.runInNewContext(read('assets/js/'+name),context);
  await new Promise(resolve=>setImmediate(resolve));
  return {host,bar,calls};
}
test('warning alone stays visible but counts as zero cases or unread items',async()=>{
  const reason='Jedna odmowa rejestracji bez odnośnika do konta.';
  const {host,bar}=await fixture([],[reason]);
  assert.equal(host.querySelector('[data-aod-count="all"]').textContent,'0');
  assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'0');
  assert.equal(host.querySelector('[data-aod-audit-count]').textContent,'Ostrzeżenia audytu: 1');
  assert.equal(host.querySelector('.aod3-audit').hidden,false);
  assert.ok(host.descendants().some(node=>node.tag==='li'&&node.textContent===reason));
  assert.equal(bar.querySelector('.aob1-count').hidden,true);
  assert.equal(bar.querySelector('.aob1-audit').textContent,'Audyt: 1');
});
test('real cases and other tasks retain their own counters alongside audit warnings',async()=>{
  const {host,bar}=await fixture([{id:'security-intelligence',count:2},{id:'distributed-anonymous',count:1},{id:'posts',count:1}],['Ostrzeżenie']);
  assert.equal(host.querySelector('[data-aod-count="all"]').textContent,'4');
  assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'3');
  assert.equal(host.querySelector('[data-aod-count="other"]').textContent,'1');
  assert.equal(bar.querySelector('.aob1-count').textContent,'4');
  assert.equal(bar.querySelector('.aob1-audit').textContent,'Audyt: 1');
});
test('clean report has no audit marker',async()=>{
  const {host,bar}=await fixture([]);
  assert.equal(host.querySelector('.aod3-audit').hidden,true);
  assert.equal(bar.querySelector('.aob1-audit').hidden,true);
});
test('incomplete source remains marked separately',async()=>{
  const {host,bar}=await fixture([],['Raport niedostępny'],false);
  assert.equal(host.querySelector('[data-aod-count="all"]').textContent,'≥ 0');
  assert.equal(bar.querySelector('.aob1-count').textContent,'!');
  assert.equal(bar.querySelector('.aob1-audit').textContent,'Audyt: 1');
});
test('non-owner cannot load the attention data or see a marker',async()=>{
  const {host,bar,calls}=await fixture([],['Prywatna treść'],true,false);
  assert.ok(!calls.includes('/api/aio-owner-attention'));
  assert.equal(host.querySelector('.aod3-audit'),null);
  assert.equal(bar.querySelector('.aob1-audit'),null);
});
