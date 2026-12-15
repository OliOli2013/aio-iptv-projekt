import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const policy=await import(pathToFileURL(path.join(ROOT,'functions/_aio_registration_policy_v1.js')));
const NOW=Date.UTC(2026,11,3,1),owner='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002',fresh='00000000-0000-4000-8000-000000000003',other='00000000-0000-4000-8000-000000000004';
registerHooks({resolve(spec,ctx,next){if(spec==='cloudflare:sockets')return {url:'data:text/javascript,export function connect(){throw Error("Network not allowed in quota fixture");}',shortCircuit:true};return next(spec,ctx);}});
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
test('versioned acceptance required for password and OAuth, one-use state, atomic receipt',async()=>{
 const f=fixture();for(const invalid of [{},{acceptedRules:true},{acceptedRules:'true',rulesVersion:policy.RULES_VERSION},{acceptedRules:true,rulesVersion:'old'}])assert.throws(()=>policy.requireRules(invalid));
 const at=policy.requireRules({acceptedRules:true,rulesVersion:policy.RULES_VERSION});f.add(id,email);await f.db.batch(await policy.registrationPolicyStatements(f.env,id,email,at,'password'));const row=f.sqlite.prepare('SELECT * FROM aio_registration_policy_v1').get();assert.equal(row.version,policy.RULES_VERSION);assert.equal(row.method,'password');
 await policy.rememberOAuthRules(f.env,'state',at);assert.equal(await policy.consumeOAuthRules(f.env,'state'),at);await assert.rejects(policy.consumeOAuthRules(f.env,'state'));await assert.rejects(policy.consumeOAuthRules(f.env,'missing'));f.sqlite.close();
});
// Import rights endpoint using explicit isolated dependencies (no SMTP or Cloudflare calls).
const source=await fs.readFile(path.join(ROOT,'functions/api/aio-account-rights-v1.js'),'utf8');
const imports=["import {getSession,getOwnerId,requireAdmin,sha256,randomToken,clearSessionCookie} from '../_community.js';","import {readAppealSession} from '../_aio_appeal_session_v2.js';","import {getStatus} from '../_aio_account_access.js';","import {activeSharedHold} from '../_aio_security_journal.js';","import {ensureListInbox,sendListNoticeEmail} from '../_aio_list_notice.js';","import {sendWpSmtp,wpSmtpReady} from '../_aio_wp_smtp.js';","import {deleteAccountSafely} from '../_aio_delete_account_v1.js';"];
let stub=source;for(const imp of imports){assert.ok(stub.includes(imp));stub=stub.replace(imp,imp.replace('import ','const ').replace(/ from .*;$/,'=globalThis.__AIO_RIGHTS_TEST;'));}
stub=stub.replace("'../_aio_guest_delete_proof.js'",JSON.stringify(pathToFileURL(path.join(ROOT,'functions/_aio_guest_delete_proof.js')).href))
 .replace("import {notifyDeleteRequest} from '../_aio_delete_notice.js';","const notifyDeleteRequest=async()=>{globalThis.deleteNotifications++};");
globalThis.deleteNotifications=0;
let sent='';const secretCode='abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
globalThis.__AIO_RIGHTS_TEST={getSession:async req=>{const uid=req.headers.get('x-test-user');return uid?{user:{id:uid}}:null;},getOwnerId:async()=>owner,requireAdmin:async req=>{if(req.headers.get('x-test-user')!==owner)throw Object.assign(Error('no admin'),{status:403});},sha256:async s=>createHash('sha256').update(s).digest('hex'),randomToken:()=>secretCode,clearSessionCookie:()=> 'aio_community_session=; Path=/; Max-Age=0',readAppealSession:async req=>req.headers.get('x-test-appeal')?{id:req.headers.get('x-test-appeal')}:null,getStatus:async()=>({email_verified:true,active:false}),activeSharedHold:async()=>null,ensureListInbox:async()=>{},sendListNoticeEmail:async()=> 'disabled',sendWpSmtp:async(env,o)=>{if(env.TEST_SMTP_FAIL)throw Error('SMTP_TEST_FAILURE');sent=o.text;return {accepted:true};},wpSmtpReady:()=>true,deleteAccountSafely:async(env,uid,opts)=>{const db=env.COMMUNITY_DB;const tables=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(x=>x.name));await db.batch([opts.guardStatement,...opts.preDeleteStatements,db.prepare('DELETE FROM community_profiles WHERE id=?').bind(uid)]);}};
const rights=await import('data:text/javascript;base64,'+Buffer.from(stub).toString('base64'));
function req(user,body=null,origin='https://aio.example',appeal=null){const headers={Origin:origin,'Content-Type':'application/json'};if(user){headers['x-test-user']=user;headers.Cookie='aio_community_session=test';}if(appeal){headers['x-test-appeal']=appeal;headers.Cookie=(headers.Cookie?headers.Cookie+'; ':'')+'aio_appeal_session=test';}return new Request('https://aio.example/api/aio-account-rights-v1',{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})});}
const post=(f,user,action,more={},origin,appeal)=>rights.onRequestPost({request:req(user,{action,confirm:true,...more},origin,appeal),env:f.env});
test('rights requests are session-bound, origin protected, appeal works, no cross-account logout',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');f.sqlite.prepare('INSERT INTO community_sessions VALUES(?,?)').run(id,'9999-12-31');f.sqlite.prepare('INSERT INTO community_sessions VALUES(?,?)').run(other,'9999-12-31');
 assert.equal((await post(f,null,'request_delete')).status,401);assert.equal((await post(f,id,'request_delete',{},'https://evil.example')).status,403);assert.equal((await post(f,owner,'request_delete')).status,403);assert.equal((await post(f,id,'forget_quota',{email})).status,400);
 assert.equal((await post(f,other,'request_delete',{},undefined,id)).status,409);
 assert.equal((await rights.onRequestGet({request:req(other,null,undefined,id),env:f.env})).status,409);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM aio_list_inbox').get().n,0);
 assert.equal((await post(f,null,'request_delete',{user_id:other},undefined,id)).status,200);assert.equal(f.sqlite.prepare('SELECT sender_id FROM aio_list_inbox').get().sender_id,id);
 await post(f,id,'request_delete');assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM aio_list_inbox').get().n,1);
 assert.equal(globalThis.deleteNotifications,1);
 const own=await (await rights.onRequestGet({request:req(id),env:f.env})).json();assert.equal(own.items.length,1);assert.equal(own.sessions,1);assert.equal(Object.hasOwn(own,'free_remaining'),false);const unrelated=await (await rights.onRequestGet({request:req(other),env:f.env})).json();assert.equal(unrelated.items.length,0);
 await post(f,id,'logout_all',{user_id:other});assert.equal(f.sqlite.prepare('SELECT user_id FROM community_sessions').get().user_id,other);f.sqlite.close();
});
test('one-time email code queues both basic and complex cases without deleting the account',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');assert.equal((await post(f,owner,'send_delete_code')).status,403);assert.equal((await post(f,id,'send_delete_code')).status,200);assert.ok(sent.includes(secretCode));assert.equal((await post(f,id,'send_delete_code')).status,429);assert.equal((await post(f,id,'confirm_delete',{code:'wrong'.repeat(10)})).status,400);
 const r=await post(f,id,'confirm_delete',{code:secretCode});assert.equal(r.status,200);const result=await r.json();assert.equal(result.queued,true);assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id));assert.equal((await post(f,id,'confirm_delete',{code:secretCode})).status,400);
 f.sqlite.prepare('INSERT INTO community_posts VALUES(?)').run(other);assert.equal((await post(f,other,'send_delete_code')).status,200);const complex=await (await post(f,other,'confirm_delete',{code:secretCode})).json();assert.equal(complex.queued,true);assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(other));assert.match(f.sqlite.prepare('SELECT body FROM aio_list_inbox WHERE sender_id=?').get(other).body,/Potwierdził/);assert.equal((await post(f,other,'confirm_delete',{code:secretCode})).status,400);f.sqlite.close();
});

test('owner approval: only pending own-account request, protects owner and other accounts; sends after delete',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);f.add(other,'other@example.invalid');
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
 assert.equal(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id),undefined);assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(other));assert.ok(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(owner));
 assert.match(sent,/Konto AIO TunerHub zostało usunięte/);assert.equal((await post(f,owner,'approve_delete_request',args)).status,409);f.sqlite.close();
});
test('owner approval: SMTP failure does not falsely report mail delivery or undo deletion',async()=>{
 const f=fixture();f.add(owner,'owner@example.invalid',true,'admin');f.add(id,email);await post(f,id,'request_delete');const request=f.sqlite.prepare('SELECT id FROM aio_list_inbox').get().id;f.env.TEST_SMTP_FAIL=true;
 const result=await (await post(f,owner,'approve_delete_request',{request_id:request,expected_name:'Test',verified_identity:true})).json();assert.equal(result.deleted,true);assert.equal(result.mail_sent,false);assert.equal(result.confirmation_email,email);assert.equal(f.sqlite.prepare('SELECT id FROM community_profiles WHERE id=?').get(id),undefined);f.sqlite.close();
});
