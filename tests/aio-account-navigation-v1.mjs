import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>fs.readFileSync(root+p,'utf8');
const source=read('assets/js/aio-owner-messages-badge-v1.js');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const listeners={},wlisteners={},pending=[];
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.hidden=false;this.parent=null;}
  append(...nodes){for(const node of nodes)this.insertBefore(node,null);}
  insertBefore(node,ref){node.remove();const i=ref?this.children.indexOf(ref):this.children.length;assert.ok(i>=0);this.children.splice(i,0,node);node.parent=this;}
  remove(){if(this.parent){const i=this.parent.children.indexOf(this);this.parent.children.splice(i,1);this.parent=null;}}
  contains(n){return this.children.includes(n)||this.children.some(c=>c.contains(n));}
  querySelector(){return this.children.find(n=>n.className==='aio-topbar-account')||null;}
  setAttribute(k,v){this.attrs[k]=v;}
 }
 const bar=new Element('div'),head=new Element('head'),account=new Element('a');account.className='aio-topbar-account';bar.append(account);
 const document={head,hidden:false,readyState:'complete',createElement:t=>new Element(t),querySelector:()=>bar,addEventListener:(k,fn)=>listeners[k]=fn};
 const window={addEventListener:(k,fn)=>wlisteners[k]=fn,setInterval:()=>1};
 vm.runInNewContext(source,{document,window,fetch:(url,opts)=>new Promise(resolve=>pending.push({url,opts,resolve}))});
 const answer=async(n,status=200)=>{const req=pending.shift();assert.ok(req);assert.equal(req.opts.credentials,'include');req.resolve({ok:status===200,status,json:async()=>({ok:true,unread:n})});await tick();};
 return {bar,account,listeners,wlisteners,pending,answer,mail:()=>bar.children.find(n=>n.className==='aio-topbar-messages')};
}
test('messages are independent, zero remains accessible, unread count is in normal markup',async()=>{
 const f=fixture();await f.answer(7);let a=f.mail();assert.ok(a);assert.equal(a.href,'/konto.html?widok=konto#aio-messages');assert.equal(a.children[2].textContent,'7');assert.equal(a.children[2].hidden,false);assert.equal(f.bar.children[1],f.account);assert.match(a.attrs['aria-label'],/7 nieprzeczytanych/);
 f.listeners['aio-owner-messages-updated']();await f.answer(0);assert.equal(f.mail(),a);assert.equal(a.children[2].hidden,true);
 f.listeners['aio-owner-messages-updated']();await f.answer(125);assert.equal(a.children[2].textContent,'99+');assert.match(a.attrs['aria-label'],/125/);
});
test('session switch invalidates pending response and clears previous counter',async()=>{
 const f=fixture();await f.answer(8);f.listeners['aio-owner-messages-updated']();f.listeners['aio-community-auth']();assert.equal(f.mail(),undefined);await f.answer(8);assert.equal(f.mail(),undefined);assert.equal(f.pending.length,1);await f.answer(1);assert.equal(f.mail().children[2].textContent,'1');f.listeners['aio-community-auth']();await f.answer(0,401);assert.equal(f.mail(),undefined);
});
test('ordinary unauthorized visitor never receives a private mailbox count',async()=>{const f=fixture();await f.answer(0,403);assert.equal(f.mail(),undefined);assert.equal(f.bar.children.length,1);});
test('no automatic owner redirect and no auth request from compatibility module',()=>{vm.runInNewContext(read('assets/js/aio-owner-account-entry-v1.js'),{}, {timeout:1000});});
test('administrative panel mounts only when explicit mode requested',()=>{
 const code=read('assets/js/aio-owner-dashboard-v3.js');
 vm.runInNewContext(code,{URLSearchParams,location:{search:'',hash:'#aio-messages'}},{timeout:1000});
 vm.runInNewContext(code,{URLSearchParams,location:{search:'?widok=konto',hash:''}},{timeout:1000});
});
test('personal settings and owner alert navigation have separate routes',()=>{
 const html=read('konto.html'),bell=read('assets/js/aio-owner-bell-v1.js'),css=read('assets/css/aio-owner-dashboard-v3.css'),mailCss=read('assets/css/aio-owner-messages-v1.css');
 assert.ok(!html.includes('aio-owner-account-entry-v1.js'));
 assert.ok(html.includes('class="aio-account-secondary a2-owner-only" href="/owner-hub"'));
 assert.ok(html.includes('data-account-profile'));
 assert.ok(html.includes('data-community-logout'));
 assert.ok(bell.includes('?widok=administracja#aio-owner-attention-panel'));
 assert.ok(!css.includes('aio-owner-clean #aio-messages'));
 assert.ok(mailCss.includes('.aom1-nav-count{position:static;'));
 assert.ok(!mailCss.includes('.aom1-envelope{display:flex;position:absolute;'));
});
