import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cohorts,accountSql,sessionSignals,archiveReason,sessionsSql} from '../functions/_aio_owner_hygiene_v2.js';
import {deleteAccountSafely} from '../functions/_aio_delete_account_v1.js';

const owner='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002';
const db=new DatabaseSync(':memory:');
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name,role,created_at,updated_at,avatar_key,avatar_url,bio,tuner_model,system_name,system_version,python_version,banned_until,trusted);
CREATE TABLE community_auth(user_id,last_login_at);
CREATE TABLE community_sessions(user_id,token_hash,ip_address,created_at,expires_at);
CREATE TABLE aio_email_verifications(user_id,verified_at,sent_at);
CREATE TABLE aio_vpn_guard_reviews_v1(user_id,verdict);
CREATE TABLE aio_session_network_checks_v1(session_hash,verdict,expires_ms,checked_at);
CREATE TABLE community_user_ips(user_id,event_count,last_seen_at);
CREATE TABLE aio_security_journal(id,event,user_id REFERENCES community_profiles(id) ON DELETE SET NULL,created_at,device,detail);
CREATE TABLE aio_multikonta_reviews_v2(user_id,peer_user_id,status);
CREATE TABLE community_ip_blocks(target_user_id,created_by);
CREATE TABLE aio_ip_policy_cleanup_cooldowns_v1(ip_key TEXT PRIMARY KEY,created_at,expires_at,reason);
CREATE TABLE aio_ip_policy_claims(user_id,ip_key);
INSERT INTO community_profiles(id,display_name,role,created_at) VALUES('${owner}','Admin','admin',datetime('now','-50 days')),('${id}','Fixture','user',datetime('now','-40 days'));
INSERT INTO community_sessions VALUES('${owner}','owner_fixture','192.0.2.10',datetime('now'),datetime('now','+1 day'));
INSERT INTO community_auth VALUES('${id}',NULL);
INSERT INTO aio_email_verifications VALUES('${id}',datetime('now','-40 days'),datetime('now','-40 days'));
INSERT INTO community_user_ips VALUES('${id}',1,datetime('now','-40 days'));
INSERT INTO aio_security_journal VALUES('1','register_ok','${id}',datetime('now','-40 days'),'','');`);
for(const match of accountSql('empty').matchAll(/FROM (\w+) x WHERE ([^)]+)/g)){
 const columns=Array.from(match[2].matchAll(/x\.(\w+)=p.id/g),m=>m[1]);
 db.exec('CREATE TABLE IF NOT EXISTS '+match[1]+'('+columns.join(',')+')');
}
const rowset=mode=>db.prepare(accountSql(mode)).all(owner);
const d1={
 prepare(sql){
  let args=[];const q=db.prepare(sql);
  return {bind(...values){args=values;return this;},all(){return {success:true,results:q.all(...args)};},first(){return q.get(...args);},run(){return q.run(...args);}};
 },
 batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>s.all());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}
};
test('Old empty account only, excluding later use, benefits, content, owner and re-verification',()=>{
 assert.equal(rowset('empty').length,1);
 assert.equal(db.prepare(accountSql('empty')).all(id).length,0);
 assert.equal(rowset('pending').length,0);
 assert.throws(()=>rowset('recent'));
 assert.throws(()=>accountSql('delete'));
 for(const sql of [
  "UPDATE community_auth SET last_login_at=datetime('now')",
  "UPDATE community_profiles SET role='admin'",
  "UPDATE community_profiles SET banned_until='2099-12-31'",
  "UPDATE community_user_ips SET event_count=2",
  "UPDATE community_user_ips SET last_seen_at=datetime('now')",
  "UPDATE community_profiles SET created_at=datetime('now','-25 days')",
  "UPDATE aio_email_verifications SET verified_at=NULL",
  "UPDATE aio_security_journal SET event='login_ok'",
  "INSERT INTO aio_vip_grants(user_id) VALUES(?)",
  "INSERT INTO aio_owner_downloads(user_id) VALUES(?)",
  "INSERT INTO aio_connect_reports_v1(user_id) VALUES(?)",
  "INSERT INTO aio_access_free_events(user_id) VALUES(?)",
  "INSERT INTO aio_list_inbox(sender_id) VALUES(?)",
  "INSERT INTO community_posts(author_id) VALUES(?)",
  "INSERT INTO aio_multikonta_reviews_v2(peer_user_id,status) VALUES(?,'pending')",
  "INSERT INTO community_sessions(user_id,expires_at) VALUES(?,datetime('now','+1 day'))"
 ]){
  db.exec('SAVEPOINT t');db.prepare(sql).run(...(sql.includes('?')?[id]:[]));
  assert.equal(rowset('empty').length,0,sql);db.exec('ROLLBACK TO t; RELEASE t');
 }
});
test('Every protected relation blocks the nested transactional guard',()=>{
 const guard=db.prepare("SELECT EXISTS("+accountSql('empty',true)+") allowed");
 assert.equal(guard.get(owner,id).allowed,1);
 let n=0;
 for(const [,table,body] of accountSql('empty').matchAll(/FROM (\w+) x WHERE ([^)]+)/g)){
  if(table==='aio_multikonta_reviews_v2')continue;
  for(const [,column] of body.matchAll(/x\.(\w+)=p.id/g)){
   db.exec('SAVEPOINT protected');
   db.prepare('INSERT INTO '+table+'('+column+') VALUES(?)').run(id);
   assert.equal(guard.get(owner,id).allowed,0,table+'.'+column);
   db.exec('ROLLBACK TO protected; RELEASE protected');n++;
  }
 }
 assert.ok(n>=32);
});
test('Absent social module cannot silently bypass a newly added identity table',()=>{
 db.exec('SAVEPOINT social; DROP TABLE aio_social_identities_v1');
 const without=accountSql('empty',false,false);
 assert.equal(db.prepare(without).all(owner).length,1);
 db.exec('CREATE TABLE aio_social_identities_v1(user_id)');
 assert.equal(db.prepare(without).all(owner).length,0);
 db.prepare('INSERT INTO aio_social_identities_v1 VALUES(?)').run(id);
 assert.equal(rowset('empty').length,0);
 db.exec('ROLLBACK TO social; RELEASE social');
});
test('Unconfirmed requires a pending record. A resend closes the 7-day path',()=>{
 db.exec('SAVEPOINT u; UPDATE aio_email_verifications SET verified_at=NULL');
 assert.equal(rowset('pending').length,1);
 db.exec("UPDATE aio_email_verifications SET sent_at=datetime('now')");
 assert.equal(rowset('pending').length,0);
 db.exec("DELETE FROM aio_email_verifications");
 assert.equal(rowset('pending').length,0);assert.throws(()=>rowset('recent'));
 db.exec('ROLLBACK TO u; RELEASE u');
});
test('Live signal, historic flag and stale verdicts remain separate',()=>{
 assert.equal(db.prepare(sessionsSql).all(owner).length,0);
 assert.deepEqual(sessionSignals({history:'proxy',current_kind:'clean'},{kind:'vpn'}),{active:'clean',confirmed:false,flagged:true});
 for(const v of ['vpn','tor','proxy','relay'])assert.equal(sessionSignals({},{kind:v}).confirmed,true);
 for(const v of ['datacenter','mobile','unknown','clean'])assert.equal(sessionSignals({history:v},{kind:v}).flagged,false);
 assert.equal(sessionSignals({history:'vpn'}).confirmed,false);
});
test('Server endpoint enforces origin, scope, signature, TTL, user role and exact session list',async()=>{
 const api=readFileSync(new URL('../functions/api/aio-owner-cleanup-once.js',import.meta.url),'utf8');
 const deps={accountSql,sessionSignals,archiveReason,sessionsSql,cohorts,deleteAccountSafely,
  publicNetworkIp:x=>x,getOwnerId:async()=>owner,requireAdmin:async()=>({tokenHash:'owner_fixture',user:{role:'admin',id:owner,is_owner:true}}),
  sha256:async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('base64url'),
  lookupVpnIps:async(e,ips,opts)=>{assert.equal(opts.maxRemote,0);return {values:new Map()};}};
 const call=new Function(...Object.keys(deps),api.replace(/^import .+;$/gm,'').replaceAll('export async function','async function')+'\nreturn onRequestPost;')(...Object.values(deps));
 const post=async(b,origin='https://owner.example')=>{const res=await call({env:{COMMUNITY_DB:d1},request:new Request('https://owner.example/api/aio-owner-cleanup-once',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(b)})});return {status:res.status,...await res.json()};};
 const preview=mode=>post({action:'preview',mode});
 assert.equal((await post({action:'preview',mode:'empty'},'https://cross.example')).status,403);
 assert.equal((await post({action:'delete'})).status,400);
 assert.equal((await preview('recent')).status,400);
 db.exec(`INSERT INTO community_sessions VALUES('${id}','fixture','192.0.2.20','2026-01-01',datetime('now','+1 day'));
 INSERT INTO aio_vpn_guard_reviews_v1 VALUES('${id}','relay');`);
 const net=await preview('network');assert.equal(net.items.length,0);
 const reauth=await preview('reauth');assert.equal(reauth.items.length,1);assert.ok(!JSON.stringify(reauth).includes('192.0.2.'));
 const act={...reauth.items[0],time:reauth.time,mode:'reauth',confirm:'WYLOGUJ',action:'apply'};
 assert.equal((await post({...act,digest:'fake'})).status,409);
 assert.equal((await post({...act,time:1})).status,409);
 assert.equal((await post(act)).closed,1);
 assert.equal((await post(act)).status,409);
 assert.equal(db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(owner).n,1);
 db.exec("DELETE FROM aio_security_journal WHERE event='owner_session_reauth'");
 const data=await preview('empty');assert.equal(data.items.length,1);
 const remove={...data.items[0],action:'apply',mode:'empty',time:data.time,confirm:'USUN KONTA'};
 db.exec("UPDATE community_auth SET last_login_at=datetime('now')");
 assert.equal((await post(remove)).status,409);
 db.exec("UPDATE community_auth SET last_login_at=NULL");
 // A last-second change after preview and after the API recheck must roll back
 // the archive insert and all deletes, even if the request has a valid digest.
 const savedBatch=d1.batch;
 d1.batch=statements=>{
   db.prepare('INSERT INTO aio_vip_grants(user_id) VALUES(?)').run(id);
   return savedBatch(statements);
 };
 assert.equal((await post(remove)).ok,false);
 assert.equal(db.prepare('SELECT count(*) n FROM community_profiles WHERE id=?').get(id).n,1);
 assert.equal(db.prepare('SELECT count(*) n FROM aio_account_deletions_v2').get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM aio_security_journal WHERE event='account_deleted'").get().n,0);
 d1.batch=savedBatch;
 db.prepare('DELETE FROM aio_vip_grants WHERE user_id=?').run(id);
 assert.equal((await post(remove)).closed,1);
 assert.equal(db.prepare('SELECT count(*) n FROM community_profiles').get().n,1);
 assert.match(db.prepare('SELECT reason FROM aio_account_deletions_v2').get().reason,/Puste konto/);
 assert.equal(db.prepare("SELECT count(*) n FROM aio_security_journal WHERE user_id IS NULL").get().n,2);
});
test('Verification, concurrent use and a failed archive stop the pending-account flow',async()=>{
 db.exec(`INSERT INTO community_profiles(id,display_name,role,created_at) VALUES('${id}','Fixture2','user',datetime('now','-9 days'));
 INSERT INTO community_auth VALUES('${id}',NULL);
 DELETE FROM aio_email_verifications WHERE user_id='${id}';
 INSERT INTO aio_email_verifications VALUES('${id}',NULL,datetime('now','-9 days'));
 INSERT INTO community_sessions VALUES('${id}','test_session','192.0.2.9',datetime('now'),datetime('now','+1 day'));`);
 const guardStatement=d1.prepare("SELECT CASE WHEN EXISTS("+accountSql('pending',true)+") THEN 1 ELSE json_extract('STALE','$') END AS authorized").bind(owner,id);
 const preDeleteStatements=[d1.prepare("INSERT INTO aio_ip_policy_cleanup_cooldowns_v1 VALUES('test_key',datetime('now'),datetime('now','+7 days'),'unverified_account_deleted')")];
 const opts={guardStatement,preDeleteStatements,auditSource:'owner_bulk',ownerAuditReason:archiveReason('pending',rowset('pending')[0])};
 const remove=()=>deleteAccountSafely({COMMUNITY_DB:d1},id,opts);
 for(const sql of [
  "UPDATE aio_email_verifications SET verified_at=datetime('now')",
  "INSERT INTO community_posts(author_id) VALUES('"+id+"')",
  "CREATE TRIGGER broken_history BEFORE INSERT ON aio_account_deletions_v2 BEGIN SELECT RAISE(ABORT,'archive unavailable'); END"
 ]){
  db.exec(sql);
  await assert.rejects(remove);
  assert.equal(db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(id).n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM aio_ip_policy_cleanup_cooldowns_v1').get().n,0);
  db.exec("UPDATE aio_email_verifications SET verified_at=NULL; DELETE FROM community_posts; DROP TRIGGER IF EXISTS broken_history");
 }
 assert.equal((await remove()).deleted,true);
 assert.equal(db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(id).n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM aio_ip_policy_cleanup_cooldowns_v1').get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM aio_account_deletions_v2 WHERE reason LIKE 'Niepotwierdzone%'").get().n,1);
});
test('Session-only IP checks use a frozen missing set and exclude admins, known IPs, expired sessions and duplicate requests',async()=>{
 const api=readFileSync(new URL('../functions/api/aio-owner-cleanup-once.js',import.meta.url),'utf8');
 const user2='00000000-0000-4000-8000-000000000003', user3='00000000-0000-4000-8000-000000000004';
 db.exec(`DELETE FROM aio_vpn_guard_reviews_v1;DELETE FROM community_sessions WHERE user_id<>'${owner}';
 INSERT INTO community_profiles(id,display_name,role) VALUES ('${id}','History','user'),('${user2}','Other','user'),('${user3}','Relay','user');
 INSERT INTO aio_vpn_guard_reviews_v1 VALUES ('${id}','relay');`);
 const add=(uid,t,ip,life='+1 hour')=>db.prepare("INSERT INTO community_sessions VALUES(?,?,?,datetime('now'),datetime('now',?))").run(uid,t,'192.0.2.'+ip,life);
 add(id,'token1',1);add(id,'token2',2);add(user2,'token3',1);add(user2,'token4',3);
 add(user2,'token5',4,'-1 day');add(user2,'token6',5);add(user3,'token7',6);
 db.exec("INSERT INTO aio_session_network_checks_v1 VALUES('token6','clean',(unixepoch('now')+50)*1000,datetime('now'))");
 const cache=new Map([['192.0.2.2',{kind:'mobile'}]]);
 const requests=[];
 const deps={accountSql,sessionSignals,archiveReason,sessionsSql,cohorts,deleteAccountSafely,
  publicNetworkIp:x=>x,getOwnerId:async()=>owner,requireAdmin:async()=>({tokenHash:'owner_fixture',user:{role:'admin',id:owner,is_owner:true}}),
  sha256:async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('base64url'),
  lookupVpnIps:async(e,ips,opts)=>{
   if(opts.maxRemote){
    assert.equal(opts.purpose,'scan');assert.ok(ips.length<=20);requests.push(ips);
    for(const ip of ips)cache.set(ip,{kind:ip.endsWith('.1')?'vpn':ip.endsWith('.6')?'relay':'clean'});
   }
   return {values:new Map(ips.filter(ip=>cache.has(ip)).map(ip=>[ip,cache.get(ip)])),reason:'ok',remote:opts.maxRemote?ips.length:0};
  }};
 const call=new Function(...Object.keys(deps),api.replace(/^import .+;$/gm,'').replaceAll('export async function','async function')+'\nreturn onRequestPost;')(...Object.values(deps));
 const post=async(b,origin='https://owner.example')=>{const res=await call({env:{COMMUNITY_DB:d1},request:new Request('https://owner.example/api/aio-owner-cleanup-once',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(b)})});return {status:res.status,...await res.json()};};
 const preview=mode=>post({action:'preview',mode});
 const before=await preview('missing');
 assert.equal(before.unknown,4);assert.equal(before.historical,1);assert.equal(before.keys.length,3);
 assert.doesNotMatch(JSON.stringify(before),/192\.0\.2\.|token[0-9]|owner_fixture|History/);
 const task={mode:'missing',action:'scan',confirm:'SPRAWDZ',time:before.time,keys:before.keys};
 assert.equal((await post(task,'https://other.example')).status,403);
 assert.equal((await post({...task,confirm:'WYLOGUJ'})).status,400);
 assert.equal((await post({...task,time:0})).status,409);
 assert.equal((await post({...task,keys:['192.0.2.1']})).status,409);
 assert.equal((await post({...task,keys:before.keys.concat(before.keys)})).status,400);
 add(user2,'newer',1);
 assert.equal((await post(task)).status,409);
 db.exec("DELETE FROM community_sessions WHERE token_hash='newer'");
 assert.equal(requests.length,0);
 const scanned=await post(task);
 assert.deepEqual(requests,[['192.0.2.1','192.0.2.3','192.0.2.6']]);
 assert.equal(scanned.remote,3);
 assert.equal(scanned.counts.vpn,2);assert.equal(scanned.counts.relay,1);assert.equal(scanned.counts.clean,1);assert.equal(scanned.extra,1);
 assert.equal((await post(task)).status,409);
 assert.equal(requests.length,1);assert.equal((await preview('missing')).unknown,0);
 const apply=(p,mode)=>post({action:'apply',mode,time:p.time,...p.items[0],confirm:'WYLOGUJ'});
 const history=await preview('history');
 assert.equal(history.items.length,1);assert.equal(history.items[0].live,2);
 assert.equal((await apply(history,'strict')).status,409);
 assert.equal((await apply(history,'history')).closed,2);
 const strict=await preview('strict');
 assert.equal(strict.items.length,1);assert.equal(strict.items[0].id,user2);
 assert.equal((await apply(strict,'strict')).closed,1);
 assert.equal((await preview('strict')).items.length,0);
 assert.equal((await preview('network')).items[0].id,user3);
 assert.equal(db.prepare("SELECT count(*) n FROM community_sessions WHERE user_id=?").get(owner).n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM community_profiles WHERE role='user'").get().n,3);
});
