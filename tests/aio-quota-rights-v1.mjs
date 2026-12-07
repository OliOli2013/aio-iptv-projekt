import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const quota=await import(pathToFileURL(path.join(ROOT,'functions/_aio_quota_recovery_v1.js')));
const policy=await import(pathToFileURL(path.join(ROOT,'functions/_aio_registration_policy_v1.js')));
const DAY=86400000,NOW=Date.UTC(2026,11,3,1),owner='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002',fresh='00000000-0000-4000-8000-000000000003',other='00000000-0000-4000-8000-000000000004';
const RESET=Date.parse('2026-12-31T23:00:00Z');
const {quotaMonth}=await import('../functions/_aio_month_boundary_v1.js');
registerHooks({resolve(spec,ctx,next){if(spec==='cloudflare:sockets')return {url:'data:text/javascript,export function connect(){throw Error("Network not allowed in quota fixture");}',shortCircuit:true};return next(spec,ctx);}});
const {monthlyStatus,consumeMonthly}=await import('../functions/_aio_monthly_access.js');
const email='test@example.invalid';
function fixture(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role TEXT,display_name TEXT,banned_until TEXT,avatar_key TEXT);
 CREATE TABLE community_auth(user_id TEXT PRIMARY KEY,email TEXT,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE aio_email_verifications(user_id TEXT PRIMARY KEY,verified_at TEXT,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE community_sessions(user_id TEXT,expires_at TEXT,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE aio_appeal_sessions_v2(user_id TEXT,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE aio_list_inbox(id TEXT PRIMARY KEY,sender_id TEXT,kind TEXT,subject TEXT,body TEXT,status TEXT,created_at TEXT,email_status TEXT,replied_at TEXT,admin_reply TEXT,FOREIGN KEY(sender_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE aio_multikonta_quota_groups_v2(group_id TEXT PRIMARY KEY,started_ms INTEGER,used INTEGER,third_ms INTEGER,resets_ms INTEGER);
 CREATE TABLE aio_multikonta_quota_members_v2(user_id TEXT PRIMARY KEY,group_id TEXT,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE);
 CREATE TABLE community_posts(author_id TEXT);
 `);
 const prepare=(sql)=>{let args=[];const stmt=()=>sqlite.prepare(sql);return {bind(...p){args=p;return this;},first:async()=>stmt().get(...args)||null,all:async()=>({results:stmt().all(...args)}),run:async()=>({success:true,meta:{changes:Number(stmt().run(...args).changes)}}),execute(){if(stmt().columns().length)return {success:true,results:stmt().all(...args)};return {success:true,meta:{changes:Number(stmt().run(...args).changes)}}}}};
 const db={prepare,async batch(steps){sqlite.exec('BEGIN');try{const results=steps.map(s=>s.execute());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={COMMUNITY_DB:db,AIO_QUOTA_RECOVERY_ENABLED:'1',AIO_QUOTA_RECOVERY_SECRET:'test-secret-not-for-production-1234567890',AIO_SELF_DELETE_ENABLED:'1',COMMUNITY_MEDIA:{list:async()=>({objects:[],truncated:false}),delete:async()=>{}}};
 function add(uid,mail,verified=true,role='user'){sqlite.prepare('INSERT INTO community_profiles VALUES(?,?,?,?,?)').run(uid,role,role==='admin'?'Owner':'Test',null,null);sqlite.prepare('INSERT INTO community_auth VALUES(?,?)').run(uid,mail);sqlite.prepare('INSERT INTO aio_email_verifications VALUES(?,?)').run(uid,verified?new Date(NOW).toISOString():null);}
 const catalog=()=>new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
 return {sqlite,db,env,add,catalog};}
const cycle=(sqlite,uid,used,third=0,reset=0)=>sqlite.prepare('INSERT INTO aio_access_monthly_cycles VALUES(?,?,?,?,?,?,?)').run(uid,NOW-DAY,used,third,reset,'test',new Date(NOW).toISOString());
const state=(sqlite,uid)=>sqlite.prepare('SELECT * FROM aio_access_monthly_cycles WHERE user_id=?').get(uid);
const retained=sqlite=>sqlite.prepare('SELECT * FROM aio_quota_recovery_v1').all();
const erase=async(f,uid,now=NOW)=>{const a=await quota.quotaDeletionStatements(f.env,uid,f.catalog(),now);await f.db.batch([...a,f.db.prepare('DELETE FROM community_profiles WHERE id=?').bind(uid)]);};
const restore=async(f,uid,mail,now=NOW)=>f.db.batch(await quota.restoreQuotaStatements(f.env,uid,mail,now));

test('same verified mailbox, 1/2/3 used, same-month expiry, no raw email or IP',async()=>{
 for(const used of [1,2,3]){const f=fixture();f.add(id,email);await quota.ensureRecoverySchema(f.env);cycle(f.sqlite,id,used,used===3?NOW-DAY:0,used===3?NOW+29*DAY:0);await erase(f,id);
  assert.equal(state(f.sqlite,id),undefined);assert.equal(retained(f.sqlite).length,1);const r=retained(f.sqlite)[0];assert.equal(r.used,used);assert.equal(r.email_key.length,64);assert.ok(!JSON.stringify(r).includes(email));assert.equal(r.expires_ms,RESET);
  f.add(fresh,email,false);await restore(f,fresh,email.toUpperCase());assert.equal(state(f.sqlite,fresh).used,used);assert.equal(state(f.sqlite,fresh).resets_ms,used===3?RESET:0);
  f.add(other,'different@example.invalid');await restore(f,other,'different@example.invalid');assert.equal(state(f.sqlite,other),undefined);f.sqlite.close();}
});
test('exhausted expired / no downloads / unverified / disabled / mismatched key do not restore',async()=>{
 const f=fixture();await quota.ensureRecoverySchema(f.env);f.add(id,email);cycle(f.sqlite,id,3,NOW-32*DAY,NOW-DAY);await erase(f,id);assert.equal(retained(f.sqlite).length,0);
 f.add(fresh,email,false);cycle(f.sqlite,fresh,1);await erase(f,fresh);assert.equal(retained(f.sqlite).length,0);
 f.add(other,email);cycle(f.sqlite,other,0);await erase(f,other);assert.equal(retained(f.sqlite).length,0);
 assert.deepEqual(await quota.restoreQuotaStatements({...f.env,AIO_QUOTA_RECOVERY_ENABLED:'0'},id,email),[]);
 assert.notEqual(await quota.emailRecoveryKey(f.env,email),await quota.emailRecoveryKey({...f.env,AIO_QUOTA_RECOVERY_SECRET:'other-test-key-with-at-least-32-characters'},email));
 await assert.rejects(quota.emailRecoveryKey({...f.env,AIO_QUOTA_RECOVERY_SECRET:'bad'},email));f.sqlite.close();
});
test('group quota is captured inside delete batch; rollback cannot leave retained copy',async()=>{
 const f=fixture();f.add(id,email);await quota.ensureRecoverySchema(f.env);cycle(f.sqlite,id,1);f.sqlite.prepare('INSERT INTO aio_multikonta_quota_groups_v2 VALUES(?,?,?,?,?)').run('group',NOW-DAY,2,0,0);f.sqlite.prepare('INSERT INTO aio_multikonta_quota_members_v2 VALUES(?,?)').run(id,'group');
 const statements=await quota.quotaDeletionStatements(f.env,id,f.catalog(),NOW);f.sqlite.prepare('UPDATE aio_multikonta_quota_groups_v2 SET used=3,third_ms=?,resets_ms=? WHERE group_id=?').run(NOW,NOW+31*DAY,'group');
 await assert.rejects(f.db.batch([...statements,f.db.prepare("SELECT json_extract('guard denied','$')")]));assert.equal(retained(f.sqlite).length,0);assert.equal(state(f.sqlite,id).used,1);
 await erase(f,id);assert.equal(retained(f.sqlite)[0].used,3);assert.equal(retained(f.sqlite)[0].resets_ms,RESET);
 f.add(fresh,email);await restore(f,fresh,email,RESET);assert.equal(state(f.sqlite,fresh),undefined);assert.equal(retained(f.sqlite).length,0);f.sqlite.close();
});
test('unverified deletion cannot erase earlier retained quota; owner erasure explicit',async()=>{
 const f=fixture();f.add(id,email);await quota.ensureRecoverySchema(f.env);cycle(f.sqlite,id,2);await erase(f,id);f.add(fresh,email,false);await restore(f,fresh,email);await erase(f,fresh,NOW+DAY);assert.equal(retained(f.sqlite)[0].used,2);assert.equal(retained(f.sqlite)[0].expires_ms,RESET);assert.equal(await quota.forgetRecovery(f.env,email),1);assert.equal(retained(f.sqlite).length,0);f.sqlite.close();
});
test('calendar boundary is the first day in Warsaw, including summer and year rollover',()=>{
 assert.equal(quotaMonth(Date.parse('2026-06-30T21:59:59.999Z')).end,Date.parse('2026-06-30T22:00:00Z'));
 assert.equal(quotaMonth(Date.parse('2026-06-30T22:00:00Z')).end,Date.parse('2026-07-31T22:00:00Z'));
 assert.equal(quotaMonth(RESET-1).end,RESET);
 assert.equal(quotaMonth(RESET).start,RESET);
});
test('own and shared quotas reset after a partial or full month; at most three admitted',async()=>{
 for(const shared of [false,true]){
  const f=fixture();f.add(id,email);f.add(fresh,'other@example.invalid');await quota.ensureRecoverySchema(f.env);
  if(shared){
   f.sqlite.prepare('INSERT INTO aio_multikonta_quota_groups_v2 VALUES(?,?,?,?,?)').run('group',NOW-DAY,2,0,0);
   f.sqlite.prepare('INSERT INTO aio_multikonta_quota_members_v2 VALUES(?,?)').run(id,'group');
   f.sqlite.prepare('INSERT INTO aio_multikonta_quota_members_v2 VALUES(?,?)').run(fresh,'group');
  }else cycle(f.sqlite,id,2);
  assert.equal((await monthlyStatus(f.env,id,RESET-1)).free_remaining,1);
  assert.equal((await monthlyStatus(f.env,id,RESET)).free_remaining,3);
  assert.equal((await consumeMonthly(f.env,id,'one',RESET)).allowed,true);
  assert.equal((await consumeMonthly(f.env,shared?fresh:id,'two',RESET+1)).allowed,true);
  assert.equal((await consumeMonthly(f.env,id,'three',RESET+2)).allowed,true);
  assert.equal((await consumeMonthly(f.env,id,'four',RESET+3)).allowed,false);
  const feb=quotaMonth(RESET).end;
  assert.equal((await monthlyStatus(f.env,id,feb-1)).free_remaining,0);
  assert.equal((await monthlyStatus(f.env,id,feb)).free_remaining,3);
  f.sqlite.close();
 }
});
test('versioned acceptance required for password and OAuth, one-use state, atomic receipt',async()=>{
 const f=fixture();for(const invalid of [{},{acceptedRules:true},{acceptedRules:'true',rulesVersion:policy.RULES_VERSION},{acceptedRules:true,rulesVersion:'old'}])assert.throws(()=>policy.requireRules(invalid));
 const at=policy.requireRules({acceptedRules:true,rulesVersion:policy.RULES_VERSION});f.add(id,email);await f.db.batch(await policy.registrationPolicyStatements(f.env,id,email,at,'password'));const row=f.sqlite.prepare('SELECT * FROM aio_registration_policy_v1').get();assert.equal(row.version,policy.RULES_VERSION);assert.equal(row.method,'password');
 await policy.rememberOAuthRules(f.env,'state',at);assert.equal(await policy.consumeOAuthRules(f.env,'state'),at);await assert.rejects(policy.consumeOAuthRules(f.env,'state'));await assert.rejects(policy.consumeOAuthRules(f.env,'missing'));f.sqlite.close();
});
// Import rights endpoint using explicit isolated dependencies (no SMTP or Cloudflare calls).
const source=await fs.readFile(path.join(ROOT,'functions/api/aio-account-rights-v1.js'),'utf8');
const imports=["import {getSession,getOwnerId,requireAdmin,sha256,randomToken,clearSessionCookie} from '../_community.js';","import {readAppealSession} from '../_aio_appeal_session_v2.js';","import {getStatus} from '../_aio_account_access.js';","import {activeSharedHold} from '../_aio_security_journal.js';","import {ensureListInbox,sendListNoticeEmail} from '../_aio_list_notice.js';","import {sendWpSmtp,wpSmtpReady} from '../_aio_wp_smtp.js';","import {deleteAccountSafely} from '../_aio_delete_account_v1.js';","import {forgetRecovery,recoveryEnabled} from '../_aio_quota_recovery_v1.js';"];
let stub=source;for(const imp of imports){assert.ok(stub.includes(imp));stub=stub.replace(imp,imp.replace('import ','const ').replace(/ from .*;$/,'=globalThis.__AIO_RIGHTS_TEST;'));}
let sent='';const secretCode='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
globalThis.__AIO_RIGHTS_TEST={getSession:async req=>{const uid=req.headers.get('x-test-user');return uid?{user:{id:uid}}:null;},getOwnerId:async()=>owner,requireAdmin:async req=>{if(req.headers.get('x-test-user')!==owner)throw Object.assign(Error('no admin'),{status:403});},sha256:async s=>createHash('sha256').update(s).digest('hex'),randomToken:()=>secretCode,clearSessionCookie:()=> 'aio_community_session=; Path=/; Max-Age=0',readAppealSession:async req=>req.headers.get('x-test-appeal')?{id:req.headers.get('x-test-appeal')}:null,getStatus:async()=>({email_verified:true,active:false,free_remaining:2}),activeSharedHold:async()=>null,ensureListInbox:async()=>{},sendListNoticeEmail:async()=> 'disabled',sendWpSmtp:async(env,o)=>{if(env.TEST_SMTP_FAIL)throw Error('SMTP_TEST_FAILURE');sent=o.text;return {accepted:true};},wpSmtpReady:()=>true,forgetRecovery:quota.forgetRecovery,recoveryEnabled:quota.recoveryEnabled,deleteAccountSafely:async(env,uid,opts)=>{const db=env.COMMUNITY_DB;const tables=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(x=>x.name));await db.batch([opts.guardStatement,...opts.preDeleteStatements,...await quota.quotaDeletionStatements(env,uid,tables),db.prepare('DELETE FROM community_profiles WHERE id=?').bind(uid)]);}};
const rights=await import('data:text/javascript;base64,'+Buffer.from(stub).toString('base64'));
function req(user,body=null,origin='https://aio.example',appeal=null){const headers={Origin:origin,'Content-Type':'application/json'};if(user){headers['x-test-user']=user;headers.Cookie='aio_community_session=test';}if(appeal){headers['x-test-appeal']=appeal;headers.Cookie=(headers.Cookie?headers.Cookie+'; ':'')+'aio_appeal_session=test';}return new Request('https://aio.example/api/aio-account-rights-v1',{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})});}
const post=(f,user,action,more={},origin,appeal)=>rights.onRequestPost({request:req(user,{action,confirm:true,...more},origin,appeal),env:f.env});
test('rights requests are session-bound, origin protected, appeal works, no cross-account logout',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');f.sqlite.prepare('INSERT INTO community_sessions VALUES(?,?)').run(id,'9999-12-31');f.sqlite.prepare('INSERT INTO community_sessions VALUES(?,?)').run(other,'9999-12-31');
 assert.equal((await post(f,null,'request_delete')).status,401);assert.equal((await post(f,id,'request_delete',{},'https://evil.example')).status,403);assert.equal((await post(f,owner,'request_delete')).status,403);assert.equal((await post(f,id,'forget_quota',{email})).status,403);
 assert.equal((await post(f,other,'request_delete',{},undefined,id)).status,409);
 assert.equal((await rights.onRequestGet({request:req(other,null,undefined,id),env:f.env})).status,409);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM aio_list_inbox').get().n,0);
 assert.equal((await post(f,null,'request_delete',{user_id:other},undefined,id)).status,200);assert.equal(f.sqlite.prepare('SELECT sender_id FROM aio_list_inbox').get().sender_id,id);
 await post(f,id,'request_delete');assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM aio_list_inbox').get().n,1);
 const own=await (await rights.onRequestGet({request:req(id),env:f.env})).json();assert.equal(own.items.length,1);assert.equal(own.sessions,1);const unrelated=await (await rights.onRequestGet({request:req(other),env:f.env})).json();assert.equal(unrelated.items.length,0);
 await post(f,id,'logout_all',{user_id:other});assert.equal(f.sqlite.prepare('SELECT user_id FROM community_sessions').get().user_id,other);f.sqlite.close();
});
test('one-time email code: basic account deletion retains quota, complex case goes to inbox',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');await quota.ensureRecoverySchema(f.env);cycle(f.sqlite,id,2);assert.equal((await post(f,owner,'send_delete_code')).status,403);assert.equal((await post(f,id,'send_delete_code')).status,200);assert.ok(sent.includes(secretCode));assert.equal((await post(f,id,'send_delete_code')).status,429);assert.equal((await post(f,id,'confirm_delete',{code:'wrong'.repeat(10)})).status,400);
 const r=await post(f,id,'confirm_delete',{code:secretCode});assert.equal(r.status,200);const result=await r.json();assert.equal(result.deleted,true);assert.equal(result.mail_sent,true);assert.match(sent,/Konto AIO TunerHub zostało usunięte/);assert.equal(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id),undefined);assert.equal(retained(f.sqlite)[0].used,2);assert.equal((await post(f,id,'confirm_delete',{code:secretCode})).status,401);
 f.sqlite.prepare('INSERT INTO community_posts VALUES(?)').run(other);assert.equal((await post(f,other,'send_delete_code')).status,200);const complex=await (await post(f,other,'confirm_delete',{code:secretCode})).json();assert.equal(complex.queued,true);assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(other));assert.match(f.sqlite.prepare('SELECT body FROM aio_list_inbox WHERE sender_id=?').get(other).body,/Potwierdził/);assert.equal((await post(f,other,'confirm_delete',{code:secretCode})).status,400);f.sqlite.close();
});

test('owner approval: only pending own-account request, protects owner and other accounts; sends after delete',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');await quota.ensureRecoverySchema(f.env);cycle(f.sqlite,id,2);
 await post(f,id,'request_delete');const request=f.sqlite.prepare('SELECT id FROM aio_list_inbox WHERE sender_id=?').get(id).id;
 const args={request_id:request,expected_name:'Test',verified_identity:true};
 assert.equal((await post(f,other,'approve_delete_request',args)).status,403);
 assert.equal((await post(f,owner,'approve_delete_request',{...args,verified_identity:false})).status,400);
 assert.equal((await post(f,owner,'approve_delete_request',{...args,expected_name:'Wrong'})).status,409);
 assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id));
 f.sqlite.exec('CREATE TABLE aio_list_submissions(user_id TEXT,status TEXT)');f.sqlite.prepare('INSERT INTO aio_list_submissions VALUES(?,?)').run(id,'published');
 assert.equal((await post(f,owner,'approve_delete_request',args)).status,409);
 f.sqlite.exec('DELETE FROM aio_list_submissions');
 const result=await (await post(f,owner,'approve_delete_request',args)).json();assert.equal(result.deleted,true);assert.equal(result.mail_sent,true);assert.equal(result.confirmation_email,undefined);
 assert.equal(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id),undefined);assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(other));assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(owner));assert.equal(retained(f.sqlite)[0].used,2);
 assert.match(sent,/Konto AIO TunerHub zostało usunięte/);assert.equal((await post(f,owner,'approve_delete_request',args)).status,409);f.sqlite.close();
});
test('owner approval: SMTP failure does not falsely report mail delivery or undo deletion',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);await post(f,id,'request_delete');const request=f.sqlite.prepare('SELECT id FROM aio_list_inbox').get().id;f.env.TEST_SMTP_FAIL=true;
 const result=await (await post(f,owner,'approve_delete_request',{request_id:request,expected_name:'Test',verified_identity:true})).json();assert.equal(result.deleted,true);assert.equal(result.mail_sent,false);assert.equal(result.confirmation_email,email);assert.equal(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id),undefined);f.sqlite.close();
});
