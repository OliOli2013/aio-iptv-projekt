import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sessionSteps,NETWORK_NOTICE_SQL,DELIVERY_BURST_SQL,SESSION_DETAILS_SQL,SESSION_BELL_SQL} from '../functions/_aio_session_controls_v1.js';

function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT,role TEXT);
 CREATE TABLE community_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at TEXT,created_at TEXT,last_seen_at TEXT,ip_address TEXT);
 CREATE TABLE aio_security_journal(id TEXT PRIMARY KEY,user_id TEXT,event TEXT,created_at TEXT,device TEXT,ip_fingerprint TEXT,detail TEXT);
 CREATE TABLE aio_vip_grants(user_id,status,issued_at,expires_at);
 CREATE TABLE aio_access_account_grants(user_id,source,issued_at,expires_at);
 INSERT INTO community_profiles VALUES('a','Sample','user'),('b','test@example.org','user'),('x','Owner','admin');
 INSERT INTO aio_vip_grants VALUES('a','active',datetime('now','-3 days'),datetime('now','+1 day'));`);
 const d1={prepare(sql){return {bind(...args){return ()=>db.prepare(sql).run(...args);}}}};
 function insert(id,token,when='-1 minute',expiry='+1 day'){
   db.prepare("INSERT INTO community_sessions VALUES(?,?,datetime('now',?),datetime('now',?),datetime('now',?),'192.0.2.1')").run(token,id,expiry,when,when);
 }
 function issue(uid,token,prior=null){
   db.exec('BEGIN');try{
    insert(uid,token,'0 minutes');
    for(const stmt of sessionSteps(d1,uid,token,prior))stmt();
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
 }
 function event(id,uid,kind,ip='net-a',offset='0 seconds'){
  db.prepare("INSERT INTO aio_security_journal VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now',?),'Example',?,'')").run(id,uid,kind,offset,ip);
 }
 const notice=id=>db.prepare(NETWORK_NOTICE_SQL).run(crypto.randomUUID(),id).changes;
 const current=uid=>db.prepare("SELECT token_hash FROM community_sessions WHERE user_id=? AND datetime(expires_at)>datetime('now') ORDER BY token_hash").all(uid).map(x=>x.token_hash);
 const alerts=()=>{const rows=db.prepare(SESSION_DETAILS_SQL).all();assert.equal(db.prepare(SESSION_BELL_SQL).get().n,rows.length);return rows;};
 return {db,issue,insert,current,alerts,notice,event};
}
test('Rotation requires a matching account, preserves the new token and never merges equal IPs',()=>{
 const {issue,insert,current,alerts}=setup();
 insert('b','other');issue('a','first','other');issue('a','second','first');issue('a','third');
 assert.deepEqual(current('a'),['second','third']);assert.deepEqual(current('b'),['other']);assert.deepEqual(alerts(),[]);
});
test('Fourth login leaves only that session, even with a matching previous cookie or legacy surplus',()=>{
 for(const prior of [null,'old']){
  for(const size of [3,4,5,24]){
   const {db,issue,insert,current,alerts}=setup();
   insert('a','old');insert('b','other');insert('a','expired','-2 days','-1 hour');
   for(let i=1;i<size;i++)insert('a','prior'+i);
   issue('a','fresh',prior);
   assert.deepEqual(current('a'),['fresh']);assert.deepEqual(current('b'),['other']);
   const r=alerts()[0];assert.equal(r.live,1);assert.equal(r.rotations,1);
   const detail=db.prepare("SELECT detail FROM aio_security_journal WHERE event='session_trimmed'").get().detail;
   assert.ok(detail.includes('Ważne sesje 1 • zakończone '+size+' •'));
   assert.equal(db.prepare('SELECT status FROM aio_vip_grants').get().status,'active');
   assert.doesNotMatch(JSON.stringify(alerts()),/192\.0\.2|fresh|@/);
  }
 }
});
test('Three are allowed, expired sessions do not count and the limit applies again after a reset',()=>{
 const {issue,insert,current,alerts}=setup();
 insert('a','expired','-2 days','-1 hour');
 for(let i=0;i<3;i++)issue('a','live'+i);
 assert.equal(current('a').length,3);assert.equal(alerts().length,0);
 for(let i=0;i<24;i++){
   issue('a','next'+i);
   assert.equal(current('a').length,1+i%3);
   assert.ok(current('a').includes('next'+i));
 }
 assert.equal(alerts()[0].rotations,8);
});
test('Failed audit rolls back rotation as well as insertion, admins are excluded',()=>{
 const {db,insert,issue,current,alerts}=setup();
 for(let i=0;i<6;i++)issue('x','admin'+i);
 assert.equal(current('x').length,6);assert.deepEqual(alerts(),[]);
 for(let i=0;i<4;i++)insert('a','prior'+i);
 db.exec("CREATE TRIGGER broken BEFORE INSERT ON aio_security_journal BEGIN SELECT RAISE(ABORT,'no audit'); END");
 assert.throws(()=>issue('a','fresh','prior1'),/no audit/);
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
