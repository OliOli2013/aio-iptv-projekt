// Real password handler, D1 transactions, cookie hashing and session guard.
// No external requests or messages. Unrelated account policy uses fixtures.
import test from 'node:test';
import {strict as assert} from 'node:assert';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
const modules={
 '_aio_wp_smtp.js':'export const wpSmtpReady=env=>true,sendWpSmtp=(env,m)=>env.mail(m)',
 '_aio_account_access.js':'export const initAccess=()=>{},getStatus=(env,uid)=>({active:uid==="paid"})',
 '_aio_signup_browser_v1.js':'export const rememberSignupBrowser=()=>null',
 '_aio_email_verification.js':'export const emailSendingReady=()=>true,emailVerificationStatus=()=>({verified:true,required:false}),sendVerificationEmail=()=>{},ensureEmailVerificationSchema=()=>{}',
 '_aio_password_reset_auto_v1.js':'export const automaticResetEnabled=()=>false,verifyResetChallenge=()=>{},sendAutomaticPasswordReset=()=>{},queueManualPasswordReset=()=>{}',
 '_aio_registration_policy_v1.js':'export const requireRules=()=>{},registrationPolicyStatements=()=>{}',
 '_aio_multikonta_guard_v2.js':'export const registrationPreflight=()=>{},registrationReviewStatement=()=>{}',
 '_aio_username_policy_v1.js':'export const usernameRenameReview=()=>null,ensureUsernamePolicy=()=>{},consumeLegacyLogin=()=>{},checkUsername=()=>{},claimUsernameStatement=()=>{}',
 '_aio_related_review_v1.js':'export const ensureRelatedReviewV1=()=>{},isRelatedReviewTarget=()=>false',
 '_aio_account_similarity_v1.js':'export const scanSimilarityForUser=()=>{}',
 '_aio_email_blocks.js':'export const emailIsBlocked=()=>false',
 '_aio_session_network_v1.js':'export const checkProtectedSessionNetwork=()=>({allowed:true})',
 '_aio_strict_ip_v4.js':'export const strictGlobalHold=()=>null,strictSessionGate=env=>{env.gates++;return null}',
 '_aio_ip_one_account_v7.js':'export const reserveRegistrationIp=()=>{},rollbackRegistrationIp=()=>{},permitRegistrationStatement=()=>{},checkAfterValidLogin=()=>null,activeIpHold=()=>null,isApprovedOnCurrentIp=()=>false,NOTICE="ip"',
 '_aio_appeal_session_v2.js':'export const issueAppealSession=()=>{}',
 '_aio_vpn_guard_v1.js':'export const checkVpnAtRegistration=()=>{},checkVpnAtLogin=()=>({kind:"clean"}),vpnReply=()=>null'
};
const hooks=registerHooks({resolve(spec,c,next){
 const stub=modules[spec.split('/').pop()];
 return stub?{shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)}:next(spec,c);
}});
const {onRequestPost,onRequestGet}=await import('../functions/api/community-auth.js');
const {ensureSchema,hashPassword,sha256}=await import('../functions/_community.js');
const {SESSION_DETAILS_SQL}=await import('../functions/_aio_session_controls_v1.js');
hooks.deregister();
const db=new DatabaseSync(':memory:');
const d1={
 prepare(sql){
  let args=[];const q=()=>db.prepare(sql);
  return {bind(...values){args=values;return this;},all(){return {results:q().all(...args)};},
    async first(){return q().get(...args);},async run(){return {meta:q().run(...args)};}};
 },
 async batch(stmts){
   db.exec('BEGIN');try{const results=stmts.map(s=>s.all());db.exec('COMMIT');return results;}
   catch(e){db.exec('ROLLBACK');throw e;}
 }
};
const messages=[];
const env={COMMUNITY_DB:d1,COMMUNITY_OWNER_USER_ID:'owner',gates:0,mail:m=>messages.push(m)};
db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role,display_name,banned_until);
 CREATE TABLE community_user_ips(id,user_id,ip_address,first_seen_at,last_seen_at,event_count,last_event,UNIQUE(user_id,ip_address));
 CREATE TABLE community_ip_blocks(id,ip_address,active,permanent,expires_at);
 CREATE TABLE aio_owner_messages(id TEXT PRIMARY KEY);
 CREATE TABLE aio_vip_grants(user_id,status,issued_at,expires_at);
 CREATE TABLE aio_access_account_grants(user_id,source,issued_at,expires_at);
 INSERT INTO aio_vip_grants VALUES('paid','active','2020-01-01','2099-01-01');`);
await ensureSchema(env);
const password='offline-fixture',pw=await hashPassword(password);
for(const uid of ['free','paid','owner']){
 db.prepare('INSERT INTO community_profiles VALUES(?,?,?,NULL)').run(uid,uid==='owner'?'admin':'user',uid);
 db.prepare('INSERT INTO community_auth(user_id,email,password_hash,password_salt) VALUES(?,?,?,?)')
    .run(uid,uid+'@test.invalid',pw.hash,pw.salt);
}
const url='https://test.invalid/api/community-auth';
const count=uid=>db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(uid).n;
const live=async cookie=>(await (await onRequestGet({env,request:new Request(url+'?session=presence',{headers:{cookie}})})).json()).present;
async function login(uid,body={},cookie='',ip='192.0.2.1',ua='Windows Chrome/142'){
 const request=new Request(url,{method:'POST',headers:{cookie,origin:'https://test.invalid','CF-Connecting-IP':ip,'user-agent':ua},
   body:JSON.stringify({action:'login',email:uid+'@test.invalid',password,...body})});
 const response=await onRequestPost({request,env});
 const data=await response.json();
 const pick=name=>response.headers.getSetCookie().find(s=>s.startsWith(name+'='))?.split(';')[0];
 return {...data,session:pick('aio_community_session'),proof:pick('__Host-aio_login_proof'),browser:pick('__Host-aio_paid_browser'),
   headers:response.headers.getSetCookie(),status:response.status};
}
const old='old'.repeat(14)+'x',prior='aio_community_session='+old;
db.prepare("INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,'paid','2099-01-01')").run(await sha256(old));
const lastCode=()=>messages.at(-1).text.split('\n')[1];

test('Free accounts rotate immediately. Failed password preserves old login. Admin policy stays separate',async t=>{
 // D1 returns a promise also during the occasional cleanup in failedLogin.
 // Exercise that branch on every run instead of relying on its 3% sampling.
 t.mock.method(Math,'random',()=>0);
 db.exec("INSERT INTO community_login_attempts(key,attempts,first_at,last_at) VALUES('stale-fixture',1,'2020-01-01','2020-01-01')");
 const first=await login('free');assert.ok(first.authenticated);assert.ok(await live(first.session));
 const failed=await login('free',{password:'invalid-fixture'});assert.equal(failed.status,401);
 assert.equal(db.prepare("SELECT count(*) n FROM community_login_attempts WHERE key='stale-fixture'").get().n,0);
 assert.ok(await live(first.session));const next=await login('free',{},prior);
 assert.ok(!await live(first.session));assert.ok(await live(next.session));assert.equal(count('free'),1);
 assert.ok(await live(prior));assert.equal(messages.length,0);
 await login('owner');await login('owner');assert.equal(count('owner'),2);
});
test('Unknown paid browser cannot eject the current session, claim IP, send silently or replay proof from another browser',async()=>{
 const before=env.gates;
 const initial=await login('paid');assert.equal(initial.code,'AIO_LOGIN_CODE_REQUIRED');assert.equal(messages.length,0);
 const sent=await login('paid',{sendLoginCode:true});
 assert.equal(sent.code,'AIO_LOGIN_CODE_SENT');assert.match(sent.headers[0],/Secure; HttpOnly; SameSite=Lax/);
 assert.equal(messages.length,1);const code=lastCode();assert.match(code,/^\d{8}$/);
 assert.ok(!JSON.stringify(sent).includes('\\n'+code));
 assert.notEqual(db.prepare('SELECT code_hash FROM aio_login_proof_v1').get().code_hash,code);
 assert.equal((await login('paid',{},sent.proof)).code,'AIO_LOGIN_CODE_SENT');
 assert.equal((await login('paid',{sendLoginCode:true})).status,429);
 assert.equal((await login('paid',{loginCode:code})).code,'AIO_LOGIN_CODE_REQUIRED');
 assert.equal((await login('paid',{loginCode:code==='00000000'?'11111111':'00000000'},sent.proof)).code,'AIO_LOGIN_CODE_RETRY');
 assert.equal(before,env.gates);assert.ok(await live(prior));
 const attempts=await Promise.all([1,2].map(()=>login('paid',{loginCode:code,rememberLogin:true},sent.proof)));
 const accepted=attempts.filter(x=>x.authenticated);assert.equal(accepted.length,1);
 assert.equal(count('paid'),1);assert.ok(!await live(prior));assert.ok(await live(accepted[0].session));
 assert.ok(accepted[0].browser);assert.equal((await login('paid',{loginCode:code},sent.proof)).authenticated,undefined);
 const moved=await login('paid',{},accepted[0].browser,'198.51.100.10');
 assert.ok(moved.authenticated);assert.ok(!await live(accepted[0].session));assert.ok(await live(moved.session));
 assert.equal(db.prepare(SESSION_DETAILS_SQL).all().filter(x=>x.switches).length,0);
 const other=await login('paid',{},accepted[0].browser,'203.0.113.1','Android Chrome/145');
 assert.ok(other.authenticated);assert.equal(db.prepare(SESSION_DETAILS_SQL).get().switches,1);
 assert.equal(count('paid'),1);
 const changed=await hashPassword(password);
 db.prepare("UPDATE community_auth SET password_hash=?,password_salt=? WHERE user_id='paid'").run(changed.hash,changed.salt);
 assert.equal((await login('paid',{},accepted[0].browser)).code,'AIO_LOGIN_CODE_REQUIRED');
});
test('Expired proof, exhausted attempts, dispatch limits and SMTP errors preserve the last valid session',async()=>{
 const before=db.prepare("SELECT token_hash FROM community_sessions WHERE user_id='paid'").get().token_hash;
 db.exec("UPDATE aio_login_proof_v1 SET issued_ms=issued_ms-120000");
 const expired=await login('paid',{sendLoginCode:true});
 db.exec("UPDATE aio_login_proof_v1 SET issued_ms=issued_ms-610000");
 assert.equal((await login('paid',{loginCode:lastCode()},expired.proof)).code,'AIO_LOGIN_CODE_REQUIRED');
 const sent=await login('paid',{sendLoginCode:true});
 const wrong=lastCode()==='00000000'?'11111111':'00000000';
 for(let i=0;i<5;i++)await login('paid',{loginCode:wrong},sent.proof);
 assert.equal((await login('paid',{loginCode:lastCode()},sent.proof)).code,'AIO_LOGIN_CODE_REQUIRED');
 assert.equal(db.prepare(SESSION_DETAILS_SQL).get().challenges,1);
 db.exec("UPDATE aio_login_proof_v1 SET issued_ms=issued_ms-120000");
 assert.equal((await login('paid',{sendLoginCode:true})).status,429);
 db.exec("UPDATE aio_login_proof_v1 SET issued_ms=issued_ms-3600001");
 env.mail=()=>{throw Error('offline');};
 assert.equal((await login('paid',{sendLoginCode:true})).status,503);
 assert.equal(db.prepare("SELECT token_hash FROM community_sessions WHERE user_id='paid'").get().token_hash,before);
 assert.equal(db.prepare("SELECT count(*) n FROM aio_security_paid_holds").get().n,0);
});
