import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {snapshot,report,pollInput} from '../assets/js/aio-connect-core.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const core=new URL('../assets/js/aio-connect-core.mjs',import.meta.url).href;
const source=read('functions/api/aio-connect-v1.js').replace("import {requireUser,requireAdmin} from '../_community.js';", "const requireUser=async(r,e)=>{if(!e.session)throw Object.assign(Error('no session'),{status:401});if(e.session.blocked)throw Object.assign(Error('blocked'),{status:403});return e.session};const requireAdmin=async(r,e)=>{const s=await requireUser(r,e);if(!s.user.is_owner)throw Object.assign(Error('not owner'),{status:403});return s};").replace("'../../assets/js/aio-connect-core.mjs'",JSON.stringify(core));
const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',O='00000000-0000-4000-8000-000000000003';
const uid=who=>who===null?null:{user:{id:who,is_owner:who===O}};
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;CREATE TABLE community_profiles(id TEXT PRIMARY KEY)');for(const id of [A,B,O])db.prepare('INSERT INTO community_profiles VALUES(?)').run(id);
 const binding={prepare(sql){const stmt=()=>db.prepare(sql);let params=[];return {bind(...v){params=v;return this;},async first(){return stmt().get(...params)||null;},async all(){return {results:stmt().all(...params)};},async run(){return {meta:{changes:Number(stmt().run(...params).changes)}};}};},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const call=async(who,action='state',body,origin='https://test.invalid')=>{const request=new Request('https://test.invalid/api/aio-connect-v1?action='+action,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const env={COMMUNITY_DB:binding,session:uid(who)};const r=await (body?api.onRequestPost({request,env}):api.onRequestGet({request,env}));return {status:r.status,headers:r.headers,data:await r.json()};};
 return {db,call};
}
const tuner={id:'fixture-tuner-1',label:'Salon',profile:{model:'SF8008',system:'OpenATV',systemVersion:'8.0.1',python:'3',password:'secret'},journey:{plans:[{scope:'["sf8008","openatv","8.0.1"]',done:['model','bad']}]},watch:{'aio-panel':{name:'AIO Panel',seen:'18.2.3',installed:'18.2.1'}}};
const state={tuners:[tuner],active:tuner.id,favorites:['downloads.html','https://evil.invalid']};
const sample={project:'aio-panel',model:'SF8008',system:'OpenATV',image:'8.0.1',release:'18.2.3',result:'works'};
test('Contract limits, field allowlist, plan sanitization and favorites',()=>{
 const s=snapshot(state);assert.equal(s.tuners.length,1);assert.equal(s.tuners[0].profile.password,undefined);assert.deepEqual(s.tuners[0].journey.plans[0].done,['model']);assert.deepEqual(s.favorites,['downloads.html']);
 assert.equal(snapshot({tuners:Array(20).fill(tuner)}).tuners.length,1);assert.equal(report({...sample,project:'unknown'}),null);assert.equal(report({...sample,model:'user@example.invalid'}),null);
 assert.equal(pollInput({question:'Test',options:['A','a']}),null);
});
test('Authentication, CSRF, account isolation and stale revisions',async()=>{
 const {db,call}=fixture();assert.equal((await call(null)).status,401);assert.equal((await call(A,'owner')).status,403);assert.equal((await call(A,'release_candidates')).status,403);
 assert.equal((await call(A,'state',{action:'save',revision:0,account:A,state},'https://evil.invalid')).status,403);
 assert.equal((await call(A,'state',{action:'save',revision:0,account:B,state})).status,409);
 const first=await call(A,'state',{action:'save',revision:0,account:A,state});assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(first.data.revision,1);
 const a=await call(A),b=await call(B);assert.equal(a.data.state.tuners[0].label,'Salon');assert.equal(b.data.state,null);assert.equal(a.headers.get('cache-control'),'private, no-store');assert.equal(a.data.account,A);
 assert.equal((await call(A,'state',{action:'save',revision:0,account:A,state})).status,409);
 const cleared=await call(A,'state',{action:'clear',revision:1,account:A});assert.equal(cleared.status,200);assert.equal((await call(A)).data.state,null);assert.equal((await call(A)).data.revision,2);
 assert.equal((await call(A,'state',{action:'save',revision:0,account:A,state})).status,409);
 db.close();
});
test('Exactly one vote per account; owner can close and create; deletion removes votes',async()=>{
 const {db,call}=fixture();const p=(await call(A,'community')).data.poll;assert.equal(p.options.length,4);
 assert.equal((await call(A,'community',{action:'vote',poll:p.id,choice:1})).status,200);
 assert.equal((await call(A,'community',{action:'vote',poll:p.id,choice:2})).status,409);
 assert.equal((await call(B,'community',{action:'vote',poll:p.id,choice:7})).status,409);
 assert.equal((await call(B,'community',{action:'vote',poll:p.id,choice:1})).status,200);
 assert.equal((await call(A,'community')).data.poll.options[1].count,2);
 assert.equal((await call(A,'owner',{action:'poll_close',id:p.id})).status,403);
 assert.equal((await call(O,'owner',{action:'poll_create',question:'Nowa',options:['A','B']})).status,409);
 assert.equal((await call(O,'owner',{action:'poll_close',id:p.id})).status,200);
 assert.equal((await call(O,'owner',{action:'poll_create',question:'Nowa',options:['A','B']})).status,200);
 assert.equal((await call(B,'community',{action:'vote',poll:p.id,choice:0})).status,409);
 db.prepare('DELETE FROM community_profiles WHERE id=?').run(A);assert.equal(db.prepare('SELECT COUNT(*) n FROM aio_connect_votes_v1 WHERE user_id=?').get(A).n,0);db.close();
});
test('Pending reports never appear in matrix; approval and withdrawal respect authority',async()=>{
 const {db,call}=fixture();assert.equal((await call(A,'community',{action:'report',report:sample})).status,200);
 assert.equal((await call(A,'community',{action:'report',report:sample})).status,409);
 assert.deepEqual((await call(B,'community')).data.reports,[]);
 const mine=(await call(A,'community')).data.mine;assert.equal(mine.length,1);assert.equal(mine[0].status,'pending');
 assert.equal((await call(B,'community',{action:'withdraw',id:mine[0].id})).status,200);assert.equal((await call(A,'community')).data.mine.length,1);
 assert.equal((await call(A,'owner',{action:'review',id:mine[0].id,status:'approved'})).status,403);
 assert.equal((await call(O,'owner',{action:'review',id:mine[0].id,status:'approved'})).status,200);
 const row=(await call(B,'community')).data.reports[0];assert.equal(row.n,1);assert.equal(row.user_id,undefined);assert.equal(row.id,undefined);
 assert.equal((await call(A,'community',{action:'withdraw',id:mine[0].id})).status,200);assert.deepEqual((await call(B,'community')).data.reports,[]);db.close();
});
test('Account cleanup covers all new user-owned tables and release scan stays read-only',()=>{
 const del=read('functions/_aio_delete_account_v1.js');
 for(const t of ['aio_connect_state_v1','aio_connect_votes_v1','aio_connect_reports_v1'])assert(del.includes("'"+t+"'"));
 assert(read('privacy-community.html').includes('id="connect-dane"'));
 const discovery=read('.github/workflows/aio-release-discovery.yml');assert(discovery.includes('contents: read'));assert(!discovery.includes('contents: write'));assert(discovery.includes('upload-artifact'));
 assert(!read('assets/js/aio-connect-v1.mjs').includes('innerHTML'));
});
