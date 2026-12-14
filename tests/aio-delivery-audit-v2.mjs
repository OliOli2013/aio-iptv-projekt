import test from 'node:test';
import assert from 'node:assert/strict';
import {trackDelivery,deliverySource,projectVersion} from '../functions/_aio_delivery_audit_v2.js';
function fixture(method='GET'){
 const events=[],tasks=[];
 const db={prepare(sql){return {bind(...args){this.args=args;return this;},async run(){if(sql.includes('INSERT INTO aio_delivery_audit_v2'))events.push(this.args);return {success:true}}};},async batch(stmts){return Promise.all(stmts.map(s=>s.run()))}};
 const context={request:new Request('https://fixture.invalid/pliki/enigma2-plugin-extensions-panelaio_18.2.4_all.ipk',{method,headers:{'user-agent':'Enigma2'}}),env:{COMMUNITY_DB:db},waitUntil:p=>tasks.push(p)};
 return {events,tasks,context};
}
test('request and server completion use separate metrics and exact byte count',async()=>{
 const {context,events,tasks}=fixture();
 const resp=trackDelivery(context,new Response(new Uint8Array([1,2,3]),{headers:{'Content-Length':'3'}}),{file:'enigma2-plugin-extensions-panelaio_18.2.4_all.ipk',access:'free'});
 assert.deepEqual(new Uint8Array(await resp.arrayBuffer()),new Uint8Array([1,2,3]));
 await Promise.all(tasks);assert(events.some(e=>e[1]==='public_download_requested'));assert(events.some(e=>e[1]==='plugin_update_download'));
 const end=events.find(e=>e[1]==='public_download_completed');assert.equal(end[8],3);assert.equal(end[3],'panelaio');assert.equal(end[4],'18.2.4');
});
test('partial transfer does not count as complete file',async()=>{
 const {context,events,tasks}=fixture();
 const response=trackDelivery(context,new Response('abc',{status:206,headers:{'Content-Length':'3'}}),{file:'test.zip',access:'vip',rangeChunk:true});
 await response.text();await Promise.all(tasks);
 assert(events.some(e=>e[1]==='download_range_completed'));assert(!events.some(e=>e[1]==='protected_download_completed'));
});
test('HEAD and redirect are not counted as transfer',async()=>{
 const {context,events,tasks}=fixture('HEAD');
 const response=new Response(null,{status:200});assert.equal(trackDelivery(context,response,{file:'a',access:'free'}),response);
 await Promise.all(tasks);assert.equal(events.length,0);
 assert.equal(deliverySource(new Request('https://fixture.invalid',{headers:{'user-agent':'wget'}})),'unknown');
 assert.deepEqual(projectVersion('enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk'),{project:'aiohd-next',version:'5.1.0-r0'});
});
