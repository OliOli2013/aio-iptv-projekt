import './aio-message-ack-v1.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {digest,labelReceipts,sessionNoticeDetails} from '../functions/_aio_notice_reads_v1.js';
import {SESSION_NOTICE_SQL,SESSION_DETAILS_SQL} from '../functions/_aio_session_controls_v1.js';

function setup(){
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE community_profiles(id,display_name,role);
    CREATE TABLE aio_owner_message_ack_v1(message_id,user_id,required_at,confirmed_at,cancelled_at);
    CREATE TABLE community_sessions(user_id,created_at,last_seen_at,expires_at,ip_address);
    CREATE TABLE aio_security_journal(user_id,event,created_at,device,ip_fingerprint);
    CREATE TABLE aio_support_intents(id,reported_at,status);
    CREATE TABLE aio_access_approval_requests(id,created_at,status);
    CREATE TABLE aio_list_inbox(id,created_at,status,subject);
    CREATE TABLE community_posts(id,created_at,status);
    CREATE TABLE community_reports(id,created_at,status);
    CREATE TABLE community_password_reset_requests(id,created_at,status);
    CREATE TABLE aio_list_submissions(id,created_at,status);
    CREATE TABLE aio_security_shared_holds(id,created_at,status,expires_at);
    CREATE TABLE aio_security_paid_holds(id,created_at,status,expires_at);
    CREATE TABLE aio_v6_blocks(user_id,created_at,status,expires_at,reviewed_at);
    CREATE TABLE aio_ip_policy_holds_v8(user_id,ip_key,status,created_at);
    CREATE TABLE aio_ip_policy_hold_reviews_v9(user_id,ip_key,hold_created_at);
    CREATE TABLE aio_ip_policy_denials_v10(ip_key,kind,last_at,reviewed_at);
    CREATE TABLE aio_anon_shield_incidents(id,created_at,reviewed_at);
    CREATE TABLE aio_distributed_file_incidents_v1(id,created_at,reviewed_at);
    CREATE TABLE aio_security_intelligence_seen_v1(case_key);
    CREATE TABLE aio_security_intelligence_report_v1(id PRIMARY KEY,checked_at,payload);
    INSERT INTO community_profiles VALUES('user-1','Name1','user'),('user-2','Name2','user');
    INSERT INTO aio_security_journal(user_id,event,created_at,device) SELECT id,'session_trimmed',strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 hours'),''
      FROM community_profiles;
    INSERT INTO aio_list_inbox VALUES('msg-1',datetime('now'),'new','Message');
    INSERT INTO community_posts VALUES('post-1',datetime('now'),'pending');
    INSERT INTO aio_anon_shield_incidents VALUES('inc-1',datetime('now'),NULL),('inc-2',datetime('now'),NULL);`);
  const report=(warnings,cases)=>db.prepare("INSERT OR REPLACE INTO aio_security_intelligence_report_v1 VALUES(1,datetime('now'),?)")
    .run(JSON.stringify({warnings,cases:cases.map(key=>({key}))}));
  report(['A','B'],['case-1']);
  const env={COMMUNITY_DB:{prepare(sql){
    const query=db.prepare(sql);let params=[];
    return {bind(...values){params=values;return this;},all(){return {results:query.all(...params)};},
      first(){return query.get(...params);},run(){return query.run(...params);}};
  }}};
  const noop=async()=>{};
  const deps={digest,labelReceipts,SESSION_NOTICE_SQL,ensureIpPolicy:noop,ensureV6:noop,ensureAnonymousShield:noop,ensureDistributedMonitor:noop,
    historicalPendingIpSummary:async()=>({groups:0}),
    requireAdmin:async request=>{
      const id=request.headers.get('x-test-owner');
      if(!id)throw Object.assign(Error('no access'),{status:403});
      return {user:{id}};
    }};
  // Stub platform imports, run the real Pages handlers and every queue SQL statement.
  const source=readFileSync(new URL('../functions/api/aio-owner-attention.js',import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const handlers=new Function(...Object.keys(deps),source+'\nreturn {onRequestGet,onRequestPost}')(...Object.values(deps));
  async function call(keys,owner='owner',origin='https://owner.example'){
    const headers={'content-type':'application/json',origin,'x-test-owner':owner};
    const request=new Request('https://owner.example/api/aio-owner-attention',{headers,...(keys?{
      method:'POST',body:JSON.stringify({action:'acknowledge',keys})}:{})});
    const result=await handlers[keys?'onRequestPost':'onRequestGet']({request,env});
    return {status:result.status,...await result.json()};
  }
  return {db,call,report,env};
}
test('per-signal receipts persist, ignore normal sign-ins and leave new arrivals untouched',async()=>{
  const {db,call,report}=setup();
  const a=await call();
  assert.equal(a.complete,true);assert.equal(a.total,6);
  assert.deepEqual(a.message_ids,['msg-1']);assert.equal(a.audit_keys.length,2);
  assert.doesNotMatch(JSON.stringify(a),/user-1|Name1|case-1|inc-1/);
  const keys=[...a.audit_keys,...a.items.flatMap(x=>x.read_keys)];
  // Same clock value as an earlier task. A category timestamp alone loses this.
  db.exec("INSERT INTO community_posts SELECT 'post-2',created_at,status FROM community_posts");
  const res=await call([...keys,keys[0],'0'.repeat(64)]);
  assert.equal(res.saved,keys.length);assert.equal((await call(keys)).saved,0);
  report(['B','A'],['case-1']);
  db.exec("INSERT INTO aio_security_journal(user_id,event,created_at,device) VALUES('user-1','session_replaced',strftime('%Y-%m-%dT%H:%M:%fZ','now'), '')");
  db.exec("INSERT INTO aio_security_journal(user_id,event,created_at,device) VALUES('user-1','login_ok',strftime('%Y-%m-%dT%H:%M:%fZ','now'), '')");
  const b=await call();
  assert.deepEqual(b.audit_warnings,[]);assert.deepEqual(b.message_ids,[]);
  assert.deepEqual(b.items.map(x=>[x.id,x.count]),[['posts',1]]);
  assert.equal(db.prepare('SELECT status FROM aio_list_inbox').get().status,'new');
  assert.equal(db.prepare('SELECT count(*) n FROM aio_security_intelligence_seen_v1').get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM community_posts WHERE status='pending'").get().n,2);
  assert.equal((await call(null,'second-owner')).total,7);
  report(['B','C'],['case-1','case-2']);
  db.exec("INSERT INTO aio_security_journal(user_id,event,created_at,device) VALUES('user-2','session_trimmed',strftime('%Y-%m-%dT%H:%M:%fZ','now'), '')");
  const c=await call();
  assert.deepEqual(c.audit_warnings,['C']);
  assert.deepEqual(c.items.map(x=>[x.id,x.count]),[['session-alerts',1],['posts',1],['security-intelligence',1]]);
});
test('rejects unauthorized writes, foreign origins, invalid keys and receipts for a different owner',async()=>{
  const {call}=setup();
  const {audit_keys}=await call();
  assert.equal((await call(audit_keys,'')).status,403);
  assert.equal((await call(audit_keys,'owner','https://foreign.example')).status,403);
  assert.equal((await call(['invalid'])).status,400);
  assert.equal((await call(audit_keys,'second-owner')).saved,0);
  assert.deepEqual((await call()).audit_warnings,['A','B']);
});

test('detail view and bell share per-account keys, keeping reviewed rows available in history',async()=>{
  const {db,call,env}=setup();
  const details=()=>sessionNoticeDetails(env.COMMUNITY_DB,'owner',db.prepare(SESSION_DETAILS_SQL).all());
  const rows=await details();
  assert.equal(rows.length,2);
  assert.ok(rows.every(x=>!x.reviewed&&!('ref' in x)&&!('version' in x)));
  assert.equal((await call([rows[0].read_key])).saved,1);
  const items=await details();
  assert.deepEqual(items.map(x=>x.reviewed),[true,false]);
  const bell=(await call()).items.find(x=>x.id==='session-alerts');
  assert.equal(bell.count,1);
  assert.deepEqual(bell.read_keys,[items[1].read_key]);
});

test('the owner bell signals explicit confirmation once, never a request, withdrawal or ordinary read',async()=>{
  const {db,call}=setup();
  const notice=async()=>(await call()).items.find(x=>x.id==='message-ack');
  db.exec("INSERT INTO aio_owner_message_ack_v1 VALUES('m1','user-1','2026-01-02',NULL,NULL),('m2','user-2','2026-01-02',NULL,'2026-01-03')");
  assert.equal(await notice(),undefined);
  db.exec("UPDATE aio_owner_message_ack_v1 SET confirmed_at='2026-01-03' WHERE message_id='m1'");
  const item=await notice();
  assert.equal(item.count,1);
  assert.equal(item.href,'/owner-hub#panel=admin-messages');
  assert.equal((await call(item.read_keys)).saved,1);
  assert.equal(await notice(),undefined);
  assert.equal(db.prepare("SELECT confirmed_at FROM aio_owner_message_ack_v1 WHERE message_id='m1'").get().confirmed_at,'2026-01-03');
});
