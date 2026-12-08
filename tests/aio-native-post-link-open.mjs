import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../assets/js/user-premium.js',import.meta.url),'utf8');
const validate=js.slice(js.indexOf('  function showAuthorizedPostLink'),js.indexOf('  function handleCommunityLinkAccess'));
function fixture(info,{modal=true,ok=true}={}){
  const events={requests:[],children:[],programmaticClicks:0};
  const mk=(tag)=>({tag,style:{},dataset:{},children:[],on:{},setAttribute(n,v){this[n]=v;},addEventListener(n,v){this.on[n]=v;},append(...nodes){this.children.push(...nodes)},remove(){events.children=events.children.filter(e=>e!==this)},focus(){events.focus=this},click(){events.programmaticClicks++;},...(tag==='dialog'&&modal?{showModal(){this.open=true},close(){this.open=false;this.on.close?.()}}:{})});
  const owner={isConnected:true,focus(){events.focus=this},insertAdjacentElement(_,element){events.children.push(element)}};
  const doc={getElementById(id){return events.children.find(e=>e.id===id)},createElement:mk,body:{append(...nodes){events.children.push(...nodes)}}};
  const context={document:doc,location:{href:'https://fixture.invalid/post?id=public-post',origin:'https://fixture.invalid'},URL,fetch:async(url,params)=>{events.requests.push({url,params});return {ok,json:async()=>info}},window:{},alert:message=>events.alert=message,console:{error(){}},openDownloadTarget(){events.programmaticClicks++}};
  runInNewContext(validate+'\nthis.open=accountPostLink;',context);
  return {events,owner,open:()=>context.open({postId:'public-post',linkIndex:0,trigger:owner})};
}
test('first post click authorizes but does not open or close any tab; real link opens separately',async()=>{
  for(const modal of [true,false]){
    const f=fixture({ok:true,kind:'info',href:'/guides'},{modal});await f.open();
    assert.equal(f.events.requests[0].url,'/api/aio-post-link');
    assert.equal(JSON.parse(f.events.requests[0].params.body).link_index,0);
    assert.equal(f.events.programmaticClicks,0);
    const dlg=f.events.children[0],link=dlg.children.find(x=>x.tag==='a');
    assert.equal(link.href,'https://fixture.invalid/guides');
    assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener');
    assert.equal(link.dataset.supportBypass,'true');assert.equal(f.events.focus,link);
    dlg.children.find(x=>x.tag==='button').on.click();
    assert.equal(f.events.children.length,0);assert.equal(f.events.focus,f.owner);
  }
});
test('FREE denial creates no outgoing link',async()=>{
  const f=fixture({ok:false,post_paid_only:true,error:'Wymagany VIP / 7 dni'},{ok:false});await f.open();
  assert.equal(f.events.children.length,0);assert.equal(f.events.programmaticClicks,0);
  assert.match(f.events.alert,/VIP/);
});
