import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

const revision=warnings=>createHash('sha256').update(JSON.stringify([...warnings].sort())).digest('hex');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

class El {
  constructor(tag=''){Object.assign(this,{tag,children:[],dataset:{},style:{},hidden:false,textContent:'',classList:{add(){},remove(){},toggle(){}}});}
  append(...items){this.children.push(...items);}
  after(item){this.append(item);}
  replaceChildren(...items){this.children=items;}
  remove(){}
  setAttribute(name,value){this[name]=value;}
  addEventListener(name,fn){(this.events??={})[name]=fn;}
  click(){if(!this.disabled)this.events?.click?.();}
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
async function fixture(items,audit_warnings=[],complete=true,authorized=true,storage=new Map(),id='test-owner',server=null){
  const total=items.reduce((sum,item)=>sum+item.count,0);
  const a={ok:true,total,items,audit_warnings,complete,audit_revision:audit_warnings.length?revision(audit_warnings):''};
  if(server)Object.assign(a,{server_reads:true,audit_keys:server.keys||[],message_ids:[]});
  const known={
    '/api/community-auth':{authenticated:authorized,email_verified:true,user:{is_owner:authorized,id}},
    '/api/aio-owner-attention':a,
    '/api/list-inbox?scope=admin':{ok:true,items:[],unread:0},
    '/api/aio-health':{ok:true}
  };
  const host=new El('main'),notice=new El('p'),bar=new El('nav');
  host.append(notice);
  const events=new EventTarget(),winEvents=new EventTarget();
  const document={body:host,head:new El('head'),readyState:'complete',createElement:tag=>new El(tag),
    addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),
    querySelector(s){
      return ({'.aio-account-main':host,'.aio-account-notice':notice,'.portal-topbar .portal-topbar-links':bar})[s]||null;
    }};
  const calls=[];
  const context={window:{setInterval(){},setTimeout,clearTimeout,addEventListener:winEvents.addEventListener.bind(winEvents)},
    document,location:{search:'?widok=administracja',hash:'#aio-owner-attention-panel'},URLSearchParams,AbortController,setTimeout,clearTimeout,
    requestAnimationFrame:fn=>fn(),Event,localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},fetch:async(url,options)=>{
      if(options?.method==='POST'){
        const res=server.save(JSON.parse(options.body),a);
        return {ok:res.ok,status:res.ok?200:500,json:async()=>res};
      }
      calls.push(url);assert.ok(Object.hasOwn(known,url),url);return {ok:true,status:200,json:async()=>known[url]};
    }};
  for(const name of ['aio-owner-dashboard-v3.js','aio-owner-bell-v1.js'])vm.runInNewContext(read('assets/js/'+name),context);
  await tick();
  return {host,bar,calls,winEvents};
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

test('owner can review audit-only alert; bell and dashboard clear together',async()=>{
  const reason='Jedna odmowa rejestracji bez odnośnika do konta.';
  const {host,bar}=await fixture([],[reason]);
  const button=host.querySelector('.aod3-audit-button');
  assert.equal(button.disabled,false);
  button.click();
  assert.equal(bar.querySelector('.aob1-audit').hidden,true);
  await tick();
  assert.equal(bar.querySelector('.aob1-audit').hidden,true);
  assert.equal(host.querySelector('.aod3-audit').hidden,true);
  assert.equal(host.querySelector('[data-aod-audit-count]').hidden,true);
  assert.ok(!host.descendants().some(node=>node.tag==='li'&&node.textContent===reason));
});
test('review does not clear unrelated cases or the partial read indicator',async()=>{
  const {host,bar}=await fixture([{id:'posts',count:3}],['Raport niepełny'],false);
  host.querySelector('.aod3-audit-button').click();
  await tick();
  assert.equal(bar.querySelector('.aob1-audit').hidden,true);
  assert.equal(bar.querySelector('.aob1-count').textContent,'3');
  assert.equal(bar.querySelector('.aio-owner-bell').dataset.aobPartial,'1');
});
test('same warnings stay reviewed after reload; changed warnings and other owner IDs remain visible',async()=>{
  const storage=new Map();
  const first=await fixture([],['A','B'],true,true,storage);
  first.host.querySelector('.aod3-audit-button').click();
  assert.deepEqual([...storage.values()],[revision(['A','B'])]);
  const reload=await fixture([],['B','A'],true,true,storage);
  assert.equal(reload.bar.querySelector('.aob1-audit').hidden,true);
  const updated=await fixture([],['A','C'],true,true,storage);
  assert.equal(updated.bar.querySelector('.aob1-audit').hidden,false);
  const owner=await fixture([],['A','B'],true,true,storage,'another-owner');
  assert.equal(owner.bar.querySelector('.aob1-audit').hidden,false);
});
test('another open tab updates when the audit is reviewed',async()=>{
  const storage=new Map();
  const first=await fixture([],['A'],true,true,storage);
  const other=await fixture([],['A'],true,true,storage);
  first.host.querySelector('.aod3-audit-button').click();
  const event=new Event('storage');
  event.key='aio_owner_audit_read_v1:test-owner';
  other.winEvents.dispatchEvent(event);
  assert.equal(other.bar.querySelector('.aob1-audit').hidden,true);
  assert.equal(other.host.querySelector('.aod3-audit-button').disabled,true);
});
test('session alerts count as security items and open only the owner session panel',async()=>{
  const href='/aio-owner-cleanup-once#alerty';
  const {host,bar}=await fixture([{id:'session-alerts',count:3,href,latest:'2026-01-01T10:00:00Z'}]);
  assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'3');
  assert.equal(bar.querySelector('.aob1-count').textContent,'3');
  assert.ok(host.descendants().some(node=>node.tag==='a'&&node.href===href));
});
test('dashboard hides acknowledged notifications even after reload with an old browser receipt',async()=>{
  const storage=new Map(),items=[{id:'session-alerts',count:12,latest:'2026-01-03T00:00:00Z',title:'Old alert'}];
  const first=await fixture(items,[],true,true,storage);
  first.host.descendants().find(x=>x.tag==='button'&&x.textContent.includes('Zapoznano')).click();
  for(const {host,bar} of [first,await fixture(items,[],true,true,storage)]){
    assert.equal(host.querySelector('[data-aod-count="all"]').textContent,'0');
    assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'0');
    assert.ok(!host.descendants().some(x=>x.textContent==='Old alert'));
    assert.equal(bar.querySelector('.aob1-count').hidden,true);
  }
});
test('account write clears only the selected notifications and refreshes the bell',async()=>{
  const items=[{id:'session-alerts',count:2,title:'Old alert',read_keys:['a','b']}];
  const writes=[];
  const server={keys:['w'],save(body,a){
    writes.push(body);
    if(body.keys.includes('w'))Object.assign(a,{audit_warnings:[],audit_revision:'',audit_keys:[]});
    else Object.assign(a,{items:[],total:0});
    return {ok:true,complete:true};
  }};
  const {host,bar}=await fixture(items,['warning'],true,true,new Map(),'owner',server);
  host.querySelector('.aod3-audit-button').click();await tick();
  assert.equal(host.querySelector('.aod3-audit').hidden,true);
  assert.equal(bar.querySelector('.aob1-count').textContent,'2');
  host.descendants().find(x=>x.tag==='button'&&x.textContent.includes('Zapoznano')).click();await tick();
  assert.deepEqual(writes,[{action:'acknowledge',keys:['w']},{action:'acknowledge',keys:['a','b']}]);
  assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'0');
  assert.equal(bar.querySelector('.aob1-count').hidden,true);
});
test('migrates only an exact old warning receipt and shows a failed write',async()=>{
  const writes=[],server={keys:['w'],save(body,a){
    writes.push(body.keys);
    if(writes.length>1)return {ok:false};
    Object.assign(a,{audit_warnings:[],audit_revision:'',audit_keys:[]});
    return {ok:true};
  }};
  const storage=new Map([['aio_owner_audit_read_v1:owner',revision(['warning'])]]);
  const items=[{id:'session-alerts',count:12,title:'Sessions',read_keys:['s']}];
  const {host}=await fixture(items,['warning'],true,true,storage,'owner',server);
  assert.deepEqual(writes,[['w']]);
  assert.equal(host.querySelector('.aod3-audit').hidden,true);
  host.descendants().find(x=>x.tag==='button'&&x.textContent.includes('Zapoznano')).click();await tick();
  assert.equal(host.querySelector('[data-aod-count="security"]').textContent,'12');
  assert.match(host.querySelector('.aod3-state').textContent,/Nie potwierdzono/);
});
