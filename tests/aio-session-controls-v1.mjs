import './aio-paid-login-v1.mjs';
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {singleSessionSchema,sessionSteps,NETWORK_NOTICE_SQL,DELIVERY_BURST_SQL,SESSION_DETAILS_SQL,SESSION_BELL_SQL} from '../functions/_aio_session_controls_v1.js';

function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT,role TEXT);
 CREATE TABLE community_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at TEXT,created_at TEXT,last_seen_at TEXT,ip_address TEXT);
 CREATE TABLE aio_security_journal(id TEXT PRIMARY KEY,user_id TEXT,event TEXT,created_at TEXT,device TEXT,ip_fingerprint TEXT,detail TEXT);
 CREATE TABLE aio_vip_grants(user_id,status,issued_at,expires_at);
 CREATE TABLE aio_access_account_grants(user_id,source,issued_at,expires_at);
 INSERT INTO community_profiles VALUES('a','Sample','user'),('b','test@example.org','user'),('x','Owner','admin');
 INSERT INTO aio_vip_grants VALUES('a','active',datetime('now','-3 days'),datetime('now','+1 day'));`);
 for(const sql of singleSessionSchema)db.exec(sql);
 const d1={prepare(sql){return Object.assign(()=>db.prepare(sql).run(),{bind(...args){return ()=>db.prepare(sql).run(...args);}})}};
 function insert(id,token,when='-1 minute',expiry='+1 day'){
   db.prepare("INSERT INTO community_sessions VALUES(?,?,datetime('now',?),datetime('now',?),datetime('now',?),'192.0.2.1')").run(token,id,expiry,when,when);
 }
 function issue(uid,token,context=null){
   db.exec('BEGIN');try{
    insert(uid,token,'0 minutes');
    for(const stmt of sessionSteps(d1,uid,token,context))stmt();
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
 }
 function event(id,uid,kind,ip='net-a',offset='0 seconds'){
  db.prepare("INSERT INTO aio_security_journal VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now',?),'Example',?,'')").run(id,uid,kind,offset,ip);
 }
 const notice=id=>db.prepare(NETWORK_NOTICE_SQL).run(crypto.randomUUID(),id).changes;
 const current=uid=>db.prepare("SELECT token_hash FROM community_sessions WHERE user_id=? AND datetime(expires_at)>datetime('now') ORDER BY token_hash").all(uid).map(x=>x.token_hash);
 const alerts=()=>{const rows=db.prepare(SESSION_DETAILS_SQL).all();assert.equal(db.prepare(SESSION_BELL_SQL).get().n,rows.length);return rows;};
 return {db,d1,issue,insert,current,alerts,notice,event};
}
test('One-time rollout keeps the latest valid login even if an old tab was active, skips admins and expired records',()=>{
 const {db,insert,current}=setup();
 db.exec('DELETE FROM aio_session_policy_v2');
 insert('a','old','-4 hours');insert('a','new','-2 hours');insert('a','expired','-10 minutes','-1 minute');
 db.exec("UPDATE community_sessions SET last_seen_at=datetime('now') WHERE token_hash='old'");
 insert('b','one');insert('b','two');insert('x','owner');insert('x','also-owner');
 for(let i=0;i<2;i++)for(const sql of singleSessionSchema)db.exec(sql);
 assert.deepEqual(current('a'),['new']);assert.deepEqual(current('b'),['two']);assert.equal(current('x').length,2);
 assert.equal(db.prepare('SELECT count(*) n FROM community_sessions').get().n,5);
 db.exec("DELETE FROM community_sessions WHERE token_hash='new'");
 assert.deepEqual(current('a'),[]);
});
test('Every login replaces ALL prior valid sessions, even from the same IP. No spurious sharing alert',()=>{
 for(const size of [1,2,3,4,24]){
   const {db,issue,insert,current,alerts}=setup();
   insert('b','other');insert('a','expired','-2 days','-1 hour');
   for(let i=0;i<size;i++)insert('a','prior'+i);
   issue('a','fresh');
   assert.deepEqual(current('a'),['fresh']);assert.deepEqual(current('b'),['other']);
   assert.deepEqual(alerts(),[]);
   const detail=db.prepare("SELECT detail FROM aio_security_journal WHERE event='session_replaced'").get().detail;
   assert.equal(detail,'Zakończone poprzednie sesje • '+size);
   assert.equal(db.prepare('SELECT status FROM aio_vip_grants').get().status,'active');
   for(let i=0;i<10;i++){issue('a','next'+i);assert.deepEqual(current('a'),['next'+i]);}
 }
});
test('Without this exact new live token for this account, no existing session can be revoked',()=>{
 const {insert,d1,current,alerts}=setup();
 insert('a','keep');insert('b','another');insert('a','expired','-2 days','-1 minute');
 for(const t of ['absent','another','expired'])for(const q of sessionSteps(d1,'a',t))q();
 assert.deepEqual(current('a'),['keep']);assert.deepEqual(current('b'),['another']);assert.deepEqual(alerts(),[]);
});
test('Only a combined network and device-class change in 15 min warns, even after logout. No ban or raw keys',()=>{
 const {db,issue,current,alerts}=setup();
 const a={device:'iOS / Safari',network:'net_key1',family:6,asn:'as1'};
 const b={device:'Windows / Chrome',network:'net_key2',family:6,asn:'as1'};
 issue('a','one',a);issue('a','two',{...a,network:b.network});issue('a','three',b);
 issue('a','four',{...a,family:4});assert.deepEqual(alerts(),[]);
 db.exec("DELETE FROM community_sessions WHERE user_id='a'");
 issue('a','five',{...b,asn:'as2'});
 assert.equal(alerts().length,1);assert.equal(alerts()[0].switches,1);
 issue('a','six',a);assert.equal(alerts()[0].switches,1);assert.deepEqual(current('a'),['six']);
 assert.doesNotMatch(JSON.stringify(alerts()),/net_key|as1|as2|six|192\.0/);
 db.exec("UPDATE aio_signin_context_v1 SET seen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-16 minutes')");
 db.exec("DELETE FROM aio_security_journal WHERE event='signin_switch_attention'");
 issue('a','seven',b);assert.deepEqual(alerts(),[]);
});
test('Failed audit rolls back rotation as well as insertion, admins are excluded',()=>{
 const {db,insert,issue,current,alerts}=setup();
 for(let i=0;i<6;i++)issue('x','admin'+i);
 assert.equal(current('x').length,6);assert.deepEqual(alerts(),[]);
 for(let i=0;i<4;i++)insert('a','prior'+i);
 db.exec("CREATE TRIGGER broken BEFORE INSERT ON aio_security_journal BEGIN SELECT RAISE(ABORT,'no audit'); END");
 assert.throws(()=>issue('a','fresh'),/no audit/);
 assert.deepEqual(current('a'),['prior0','prior1','prior2','prior3']);
});
test('Frequent logins without active sessions trigger alerts. Count each account only once',()=>{
 const {event,alerts}=setup();
 for(let i=0;i<9;i++)event('w'+i,'a','login_ok','net-b','-5 days');
 for(let i=0;i<4;i++)event('d'+i,'b','login_ok');
 event('historic','a','login_ok','net-c','-8 days');event('denied','a','login_failed');
 assert.equal(alerts().length,0);
 event('w9','a','login_ok');event('d4','b','login_ok');
 const rows=alerts();assert.equal(rows.length,2);
 assert.equal(rows.find(x=>x.name==='Sample').w,10);
 assert.equal(rows.find(x=>x.name==='Nazwa ukryta').d,5);
 assert.equal(rows[0].live,0);
});
test('Paid alerts require two admissions in the same grant, different IPs and at most 15 minutes. Do not ban or spam',()=>{
 const {event,notice,alerts,db}=setup();
 event('login','a','login_ok','another');event('denied','a','download_denied','another');
 event('early','a','download_issued','net-b','-16 minutes');
 event('one','a','external_link_handoff','net-a');assert.equal(notice('one'),0);
 event('two','a','post_link_handoff','net-a');assert.equal(notice('two'),0);
 event('three','a','download_issued','net-b');assert.equal(notice('three'),1);
 event('four','a','download_issued','net-b');assert.equal(notice('four'),0);
 event('five','b','download_issued','net-a');event('six','b','external_link_handoff','net-b');assert.equal(notice('six'),0);
 assert.equal(alerts().length,1);assert.equal(alerts()[0].paid,1);
 db.exec("INSERT INTO aio_access_account_grants VALUES('b','owner_manual_grant',datetime('now','-4 hours'),datetime('now','+3 days'))");
 event('seven','b','external_link_handoff','net-c');assert.equal(notice('seven'),1);
 assert.equal(alerts().length,2);
});
test('Both sign-in methods and registration include session enforcement before commit',()=>{
 for(const [path,expected] of [['api/community-auth.js',2],['_aio_social_v1.js',1]]){
  const text=readFileSync(new URL('../functions/'+path,import.meta.url),'utf8');
  assert.equal(text.match(/INSERT INTO community_sessions/g).length,expected);
  assert.equal(text.match(/INSERT INTO community_sessions[^;]+?\.\.\.await sessionGuard\(/g).length,expected);
 }
});

test('A delivery burst is scoped to one user, deduplicated for an hour and never revokes sessions',()=>{
 const {event,db,alerts,insert,current}=setup();
 const burst=id=>db.prepare(DELIVERY_BURST_SQL).run(crypto.randomUUID(),id).changes;
 insert('a','keep');
 event('old','a','download_issued','net-a','-11 minutes');
 event('denied','a','download_denied');event('different','b','download_issued');
 for(let i=0;i<11;i++){
   event('p'+i,'a',i%2?'external_link_handoff':'post_link_handoff');
   assert.equal(burst('p'+i),0);
 }
 assert.equal(alerts().length,0);
 event('zip','a','download_issued');assert.equal(burst('zip'),1);
 event('more','a','download_issued');assert.equal(burst('more'),0);
 assert.equal(burst('denied'),0);assert.equal(alerts()[0].bursts,1);
 for(let i=0;i<14;i++){event('x'+i,'x','download_issued');assert.equal(burst('x'+i),0);}
 db.exec("UPDATE aio_security_journal SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-61 minutes') WHERE event='paid_burst_attention'");
 event('again','a','post_link_handoff');assert.equal(burst('again'),1);
 assert.equal(alerts().length,1);assert.equal(alerts()[0].bursts,2);
 assert.deepEqual(current('a'),['keep']);
});
