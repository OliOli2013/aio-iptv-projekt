/* Node 22+ integration-like tests without network access or real D1 mutations. */
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const ROOT=process.argv[2]?path.resolve(process.argv[2]):process.cwd();
const source=await fs.readFile(path.join(ROOT,'functions/api/aio-security-exports-v1.js'),'utf8');
// Substitute only owner-auth import for isolated module tests.
const fixture=source.replace('../_aio_audit_identity.js',pathToFileURL(path.join(ROOT,'functions/_aio_audit_identity.js')).href).replace("import {requireAdmin} from '../_community.js';",
  "const requireAdmin=async(request,env,full)=>{env.authCalls=(env.authCalls||0)+1;if(!full||!env.verified)throw Object.assign(new Error('unauthorized'),{status:403});return {user:{id:'owner-test'}};};");
assert.notEqual(fixture,source,'auth stub imported');
const api=await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'));
const request=(q='')=>new Request('https://aio.example/api/aio-security-exports-v1'+q);
const makeEnv=(rows=[],other={})=>({verified:true,authCalls:0,reads:[],COMMUNITY_DB:{prepare(sql){other.onPrepare?.(sql);
  return {bind(...args){return {all:async()=>({results:rows.slice(Number(args.at(-1)),Number(args.at(-1))+Number(args.at(-2)))})}}};}},...other});
// Named test groups match on-page manifest.
const allowed=api.getSourceManifest();assert.equal(allowed.length,18);
assert.ok(allowed.some(x=>x.kind==='vpn-reviews'));
assert.ok(allowed.some(x=>x.kind==='security-events'));
assert.ok(allowed.some(x=>x.kind==='profile-bans'));
const denied=await api.onRequestGet({request:request('?kind=list'),env:makeEnv([],{verified:false})});
assert.equal(denied.status,403);assert.match(await denied.text(),/właściciela/);
const listed=await api.onRequestGet({request:request('?kind=list'),env:makeEnv()});
assert.equal(listed.status,200);assert.equal((await listed.json()).sources.length,18);
for(const q of ['?kind=../user','?kind=vpn-reviews&format=html','?kind=vpn-reviews&page=0','?kind=vpn-reviews&page=101','?kind=vpn-reviews&page=1;DROP']){
 const ans=await api.onRequestGet({request:request(q),env:makeEnv()});assert.equal(ans.status,400,q);
}
const missingDb=await api.onRequestGet({request:request('?kind=vpn-reviews'),env:{verified:true}});
assert.equal(missingDb.status,503);
const errorDb=await api.onRequestGet({request:request('?kind=vpn-reviews'),env:{verified:true,COMMUNITY_DB:{prepare(){throw new Error('no such table')}}}});
assert.equal(errorDb.status,503);assert.match(await errorDb.text(),/Nie wyeksportowano pustego raportu/);
// Formula/CSV escaping, sensitive fields omitted from SQL.
assert.equal(api.csvCell('=HYPERLINK("evil")'),'"\'=HYPERLINK(""evil"")"');
assert.equal(api.csvCell(' \n+cmd'),'"\' \n+cmd"');
assert.equal(api.csvCell('plain'),'"plain"');
const cols=api.SOURCES['vpn-reviews'].columns;
const record=Object.fromEntries(cols.map(c=>[c,c==='account'?'=2+2':'value']));
const csvEnv=makeEnv([record]);
const csv=await api.onRequestGet({request:request('?kind=vpn-reviews&format=csv'),env:csvEnv});
assert.equal(csv.status,200);assert.match(await csv.text(),/"'=2\+2"/);
assert.equal(csv.headers.get('cache-control'),'private, no-store');
assert.ok(csv.headers.get('content-disposition')?.includes('AIO-vpn-reviews'));
// Exact pagination 400 + one lookahead.
const many=Array.from({length:803},(_,i)=>({user_id:'id'+i,account:'Acc'+i,kind:'clean',checked_at:'2026-11-15'}));
const env=makeEnv(many);
const first=await api.onRequestGet({request:request('?kind=vpn-reviews&page=1'),env});
const f=await first.json();assert.equal(f.rows.length,400);assert.equal(f.has_more,true);assert.equal(f.page,1);
const third=await api.onRequestGet({request:request('?kind=vpn-reviews&page=3'),env});
const t=await third.json();assert.equal(t.rows.length,3);assert.equal(t.has_more,false);
const badPost=await api.onRequestPost();assert.equal(badPost.status,405);
for(const [k,s] of Object.entries(api.SOURCES)){
 assert.ok(s.columns?.length>=2 && /^(SELECT |WITH )/.test(s.sql||''),k);
 assert.equal((s.sql.match(/\?/g)||[]).length,(s.params?s.params(new Date().toISOString(),{}):[]).length,k+' SQL bind count');
 assert.ok(!/SELECT \*/.test(s.sql),k);
 assert.ok(!/(password_hash|password_salt|token_hash|ip_address|api_key|community_auth)/i.test(s.sql),k);
}
// Live queries use a reference time but never claim an event cutoff.
assert.equal(f.cutoff,null);assert.equal(f.snapshot_complete,false);assert.equal(f.pagination,'offset');
assert.equal(csv.headers.get('x-aio-cutoff'),null);assert.ok(csv.headers.get('x-aio-reference-at'));
const sqlDb=new DatabaseSync(':memory:');
sqlDb.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT);
 CREATE TABLE aio_security_journal(id TEXT PRIMARY KEY,created_at TEXT,event TEXT,user_id TEXT,ip_fingerprint TEXT,device TEXT,detail TEXT)`);
const at='2025-01-01T10:00:00.000Z',older='2025-01-01T09:00:00.000Z';
const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const insert=sqlDb.prepare('INSERT INTO aio_security_journal VALUES(?,?,?,?,?,?,?)');
for(let i=1;i<=803;i++)insert.run(uid(i),at,'login_ok',null,'hash','device','');
const sqlEnv={verified:true,COMMUNITY_DB:{prepare(sql){const stmt=sqlDb.prepare(sql);return {first:async()=>stmt.get(),bind(...args){return {all:async()=>({results:stmt.all(...args)})};}};}}};
const getJournal=async(page,reference,cursor,format='json')=>{
 const p=new URLSearchParams({kind:'security-events',page:String(page),format});
 if(reference)p.set('reference_at',reference);if(cursor)p.set('cursor',cursor);
 return api.onRequestGet({request:request('?'+p),env:sqlEnv});
};
const jp1=await getJournal(1),j1=await jp1.json();assert.equal(jp1.status,200);assert.equal(j1.rows.length,400);assert.equal(j1.rows[0].id,uid(803));assert.equal(j1.rows.at(-1).id,uid(404));assert.equal(j1.pagination,'keyset');assert.equal(j1.cutoff,j1.reference_at);assert.equal(j1.snapshot_complete,false);assert.ok(j1.next_cursor);
// Insert a new record before and after the boundary. Deleting a previously seen row
// would shift OFFSET and omit an unread record; keyset is unaffected.
insert.run(uid(804),at,'login_ok',null,'hash','device','');insert.run(uid(805),older,'login_ok',null,'hash','device','');
sqlDb.prepare('DELETE FROM aio_security_journal WHERE id=?').run(uid(803));
const j2=await (await getJournal(2,j1.reference_at,j1.next_cursor)).json();assert.equal(j2.rows.length,400);assert.equal(j2.rows[0].id,uid(403));assert.equal(j2.rows.at(-1).id,uid(4));
const j3=await (await getJournal(3,j1.reference_at,j2.next_cursor)).json();assert.deepEqual(j3.rows.map(x=>x.id),[uid(3),uid(2),uid(1)]);assert.equal(j3.has_more,false);assert.equal(j3.next_cursor,null);
const allIds=[...j1.rows,...j2.rows,...j3.rows].map(x=>x.id);assert.equal(new Set(allIds).size,803);assert.ok(!allIds.includes(uid(804))&&!allIds.includes(uid(805)));
for(const bad of [null,'[]','["bad","bad",0]',JSON.stringify([at,uid(1),-1])])assert.equal((await getJournal(2,j1.reference_at,bad)).status,400);
assert.equal((await getJournal(2,null,j1.next_cursor)).status,400);
assert.equal((await getJournal(1,j1.reference_at,j1.next_cursor)).status,400);
const csvJournal=await getJournal(1,null,null,'csv');assert.equal(csvJournal.status,200);assert.ok(csvJournal.headers.get('x-aio-next-cursor'));assert.ok(csvJournal.headers.get('x-aio-cutoff'));assert.equal(csvJournal.headers.get('x-aio-snapshot-complete'),'false');
const liveRef=new Date(Date.now()-10000).toISOString();const live=await (await api.onRequestGet({request:request('?kind=vpn-reviews&reference_at='+encodeURIComponent(liveRef)),env:makeEnv()})).json();assert.equal(live.reference_at,liveRef);assert.equal(live.cutoff,null);
const liveWithCursor=await api.onRequestGet({request:request('?kind=vpn-reviews&cursor=abc'),env:makeEnv()});assert.equal(liveWithCursor.status,400);
sqlDb.close();
console.log('AIO Security Exports V2: owner policy, SQL bind counts, real SQLite keyset and export metadata OK');
