import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {journalIdentity} from '../functions/_aio_audit_identity.js';
import {verifiedPublicPackage} from '../functions/_aio_public_delivery_v3.js';
import {trackDelivery} from '../functions/_aio_delivery_audit_v2.js';
import {ensureDeletionAudit,deleteAccountSafely} from '../functions/_aio_delete_account_v1.js';
registerHooks({resolve(s,c,next){
 if(s==='cloudflare:sockets')return {url:'data:text/javascript,export function connect(){throw Error()}',shortCircuit:true};
 if(s==='../_community.js'&&c.parentURL.endsWith('/api/aio-owner-audit-v2.js')){
   const code='export async function requireAdmin(r,e,full){if(!full||!e.owner)throw Object.assign(Error(),{status:403})}';
   return {url:'data:text/javascript,'+encodeURIComponent(code),shortCircuit:true};
 }
 return next(s,c);
}});
const {progressiveKeys,failProgressive,throttle,onRequestGet:sessionStatus,onRequestPost:auth}=await import('../functions/api/community-auth.js');
const {onRequestGet}=await import('../functions/api/aio-owner-audit-v2.js');
function fixture(){
 const raw=new DatabaseSync(':memory:');
 const db={prepare(sql){
   return {sql,args:[],bind(...args){this.args=args;return this;},
    async first(){return raw.prepare(sql).get(...this.args)},
    async all(){return {results:raw.prepare(sql).all(...this.args)}},
    async run(){return {meta:raw.prepare(sql).run(...this.args)}}};
 },async batch(items){
   raw.exec('BEGIN');
   try{
     const result=items.map(s=>({success:true,results:raw.prepare(s.sql).all(...s.args)}));
     raw.exec('COMMIT');return result;
   }catch(e){raw.exec('ROLLBACK');throw e;}
 }};
 const tasks=[],env={COMMUNITY_DB:db},request=new Request('https://aio.invalid/api/aio-owner-audit-v2?days=7');
 return {raw,env,request,waitUntil:p=>tasks.push(p),tasks};
}
test('network, session and identifier are independent and contain no raw identifiers',async()=>{
 const {env,raw}=fixture();
 raw.exec('CREATE TABLE community_login_attempts(key TEXT PRIMARY KEY, attempts INTEGER,first_at TEXT,last_at TEXT,blocked_until TEXT)');
 const req=new Request('https://test.invalid/',{headers:{'CF-Connecting-IP':'192.0.2.3'}});
 const a=await progressiveKeys(req,'user@example.invalid','session-aa');
 const b=await progressiveKeys(req,'other@example.invalid','session-aa');
 assert.equal(a.length,3);assert.notEqual(a[0].key,b[0].key);
 assert.equal(a[1].key,b[1].key);assert.equal(a[2].key,b[2].key);
 assert.doesNotMatch(JSON.stringify(a),/user@|session-aa|192\.0\.2/);
 for(let i=0;i<3;i++)await failProgressive(env,a);
 assert.equal(await throttle(env,a[0].key,req),3);
 assert.equal(await throttle(env,a[2].key,req),3);
 const row=raw.prepare('SELECT * FROM community_login_attempts WHERE key=?').get(a[1].key);
 assert.equal(row.attempts,3);assert.ok(Date.parse(row.blocked_until)>Date.now());
});
test('session GET is free, a failed login reports the delay immediately, one 429 for overlapping limits',async()=>{
 const {raw,env}=fixture();
 raw.exec('CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role TEXT,display_name TEXT,created_at TEXT)');
 const url='https://test.invalid/api/community-auth';
 const headers={'CF-Connecting-IP':'192.0.2.4','Content-Type':'application/json'};
 const read=()=>sessionStatus({env,request:new Request(url,{headers})});
 const login=(email)=>auth({env,request:new Request(url,{method:'POST',headers,
   body:JSON.stringify({action:'login',email,password:'fixture-only-123'})})});
 const snapshot=()=>raw.prepare('SELECT * FROM community_login_attempts ORDER BY key').all();
 assert.equal((await (await read()).json()).authenticated,false);
 assert.equal((await login('format-error')).status,400);
 assert.deepEqual(snapshot(),[]);
 const first=await login('alex@example.invalid');
 assert.equal(first.status,401);
 assert.equal(first.headers.has('Retry-After'),false);
 headers.Cookie=first.headers.get('set-cookie').split(';')[0];
 const second=await login('alex@example.invalid');
 assert.equal(second.status,401);
 assert.equal(second.headers.has('Retry-After'),false);
 const third=await login('alex@example.invalid');
 assert.equal(third.status,401);
 assert.deepEqual(await third.json(),await first.json());
 assert.ok(Number(third.headers.get('Retry-After'))>=28&&Number(third.headers.get('Retry-After'))<=30);
 // Simulate overlapping network and browser penalties. Read only the longest.
 raw.prepare("UPDATE community_login_attempts SET blocked_until=? WHERE key LIKE 'login:v2:network:%'").run(new Date(Date.now()+120000).toISOString());
 const before=snapshot();
 assert.equal(before.length,4);
 assert.equal((await read()).status,200);
 const denied=await login('alex@example.invalid');
 assert.equal(denied.status,429);
 assert.ok(Number(denied.headers.get('Retry-After'))>=118);
 assert.deepEqual(snapshot(),before);
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM aio_security_journal WHERE event='login_throttled'").get().n,1);
 assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM community_sessions').get().n,0);
});
test('journal differentiates anonymous, proven bot, lost FK, unknown login and deletion',()=>{
 const {raw}=fixture();
 raw.exec(`CREATE TABLE community_profiles(id,display_name);CREATE TABLE journal(event,user_id,detail);
 INSERT INTO journal VALUES ('anonymous_burst_blocked',NULL,''),('visit',NULL,'[AIO:verified-bot]'),
 ('login_failed',NULL,'Błędne hasło'),('login_failed',NULL,'Nieznane konto lub błędny adres e-mail'),
 ('login_ok',NULL,'[AIO:deleted]'),('other','missing','')`);
 assert.deepEqual(raw.prepare(`SELECT ${journalIdentity} label FROM journal j LEFT JOIN community_profiles p ON j.user_id=p.id`).all().map(r=>r.label),
   ['Gość anonimowy','Anonimowy automat','Brak powiązania','Nieznany e-mail','Konto usunięte','Brak powiązania']);
});
test('old deletion expires and a verified request never becomes an automatic deletion',async()=>{
 const {raw,env}=fixture();await ensureDeletionAudit(env);
 raw.exec(`INSERT INTO aio_account_deletions_v2 VALUES ('old','acct','display','owner_direct','why','2020-01-01');
 CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name);
 INSERT INTO community_profiles VALUES ('00000000-0000-0000-0000-000000000001','fixture@example.invalid');
 CREATE TABLE community_sessions(user_id);CREATE TABLE community_auth(user_id);CREATE TABLE community_comments(author_id);
 CREATE TABLE community_reactions(user_id);CREATE TABLE community_subscriptions(user_id);CREATE TABLE community_posts(author_id)`);
 await ensureDeletionAudit(env);
 assert.equal(raw.prepare('SELECT COUNT(*) n FROM aio_account_deletions_v2').get().n,0);
 const id='00000000-0000-0000-0000-000000000001';
 await assert.rejects(deleteAccountSafely(env,id,{auditSource:'automatic'}),{status:403});
 assert.equal(raw.prepare('SELECT COUNT(*) n FROM community_profiles').get().n,1);
 await deleteAccountSafely(env,id,{auditSource:'owner_direct',reasonCode:'test'});
 const row=raw.prepare('SELECT * FROM aio_account_deletions_v2').get();
 assert.equal(row.reason,'Konto testowe');assert.equal(row.account_name,'Nazwa ukryta');
 assert.equal(row.account_id,id);
});
test('owner report runs each query and separates stale VPN scans, active holds and orphans',async()=>{
 const c=fixture(),{raw,env}=c;
 assert.equal((await onRequestGet(c)).status,403);env.owner=true;
 raw.exec(`CREATE TABLE community_profiles(id,display_name,ban_reason,banned_until);
 INSERT INTO community_profiles VALUES('u','Konto','ok',NULL);
 CREATE TABLE aio_owner_downloads(audience,access_reason,status_code,declared_bytes,created_at);
 CREATE TABLE aio_post_file_clicks_v1(post_id,host,created_at,kind); CREATE TABLE community_posts(id,title);
 CREATE TABLE aio_link_events_v1(host,created_at,source,event,reason); CREATE TABLE aio_site_page_views(path,views,day);
 CREATE TABLE aio_security_journal(user_id,event,created_at,detail);
 CREATE TABLE aio_list_inbox(id,sender_id,subject,created_at,status,email_status);
 INSERT INTO aio_list_inbox VALUES ('r','u','[RODO AIO] Wniosek o usunięcie konta','2020','read','sent');
 CREATE TABLE aio_strict_ip_claims_v4(user_id,source,created_at,network_key);
 CREATE TABLE aio_ip_policy_claims(user_id,source,created_at,ip_key);
 INSERT INTO aio_ip_policy_claims VALUES ('gone','test','2024','1234567890-private'),('other','test','2023','other-key');
 CREATE TABLE aio_strict_ip_holds_v4(user_id,reason,status,network_key);
 CREATE TABLE aio_ip_policy_holds_v8(user_id,reason,status,ip_key);
 INSERT INTO aio_ip_policy_holds_v8 VALUES ('u','hold','active','1234567890-private');
 CREATE TABLE aio_ip_policy_cleanup_cooldowns_v1(ip_key,expires_at);
 CREATE TABLE aio_ip_policy_denials_v10(ip_key,reviewed_at,last_at);
 CREATE TABLE aio_ip_policy_exceptions(user_id,ip_key);CREATE TABLE aio_ip_policy_signup_permits(ip_key,remaining);
 CREATE TABLE community_ip_blocks(target_user_id,reason,active,permanent,expires_at);
 CREATE TABLE aio_v6_blocks(user_id,status,reason,expires_at);CREATE TABLE aio_multikonta_reviews_v2(user_id,status);
 CREATE TABLE aio_security_paid_holds(user_id,status,expires_at);
 INSERT INTO aio_security_paid_holds VALUES ('u','active','2099-01-01');
 CREATE TABLE aio_security_shared_holds(user_id,status,expires_at);
 CREATE TABLE aio_anon_shield_bans(reason,blocked_until_ms);
 CREATE TABLE aio_session_network_checks_v1(session_hash,verdict,expires_ms);
 CREATE TABLE community_sessions(token_hash,user_id,expires_at);
 CREATE TABLE aio_vpn_guard_reviews_v1(user_id,verdict,checked_at);
 INSERT INTO aio_vpn_guard_reviews_v1 VALUES ('u','vpn','2020-02-02');`);
 const d=await (await onRequestGet(c)).json();
 assert.deepEqual(d.unavailable,[]);
 assert.equal(d.blocks.length,1);assert.deepEqual(d.blocks[0].modules.map(m=>m.kind),['ip','paid']);
 assert.equal(d.data.vpn_history.length,1);assert.equal(d.data.deletion_requests.length,1);
 assert.equal(d.data.orphan_ip.length,2);
 assert.match(d.data.orphan_ip[0].recommendation,/Zachowaj/);
 assert.match(d.data.orphan_ip[1].recommendation,/Do weryfikacji/);
 assert.ok(!JSON.stringify(d).includes('1234567890-private'));
 assert.equal(raw.prepare('SELECT COUNT(*) n FROM aio_ip_policy_claims').get().n,2);
});
test('public package is pinned, credentials stay local, digest fails closed and only a full GET counts',async t=>{
 const c=fixture(),file='enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk';
 const target='https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.3/'+file;
 const bytes=new TextEncoder().encode('abc');
 const sha256='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
 c.request=new Request('https://test.invalid/pliki/'+file,{headers:{cookie:'secret=never','User-Agent':'Enigma2-SimpleIPTVEPG/4.0.3'}});
 c.env.ASSETS={fetch:async r=>{
   assert.equal(r.headers.get('cookie'),null);
   return Response.json([{href:'pliki/'+file,access:'publiczny',sha256}]);
 }};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   assert.equal(url,target);assert.equal(new Headers(opts.headers).get('cookie'),null);
   return new Response(bytes,{headers:{'Content-Length':'3'}});
 });
 assert.equal(await verifiedPublicPackage(c,'https://other.invalid/'+file,file),null);
 const res=await verifiedPublicPackage(c,target,file);
 assert.equal(res.status,200);assert.equal(await res.text(),'abc');
 await Promise.all(c.tasks);
 const rows=c.raw.prepare('SELECT * FROM aio_delivery_audit_v2').all();
 assert.equal(rows.length,3);
 assert.equal(rows.find(r=>r.event==='public_download_completed').access,'free_anon');
 assert.equal(rows.find(r=>r.event==='plugin_update_download').source,'tuner_client');
 assert.equal(rows.reduce((n,x)=>n+(x.bytes||0),0),3);
 bytes[0]=1;assert.equal((await verifiedPublicPackage(c,target,file)).status,502);
});
test('cancelled, prefetched and short responses cannot become tuner completions',async()=>{
 const c=fixture(),meta={file:'enigma2-plugin-extensions-test_1.2_all.ipk',access:'free'};
 c.request=new Request('https://test.invalid/file',{headers:{'User-Agent':'opkg'}});
 await trackDelivery(c,new Response('abc'),meta).body.cancel();
 await trackDelivery(c,new Response('abc',{headers:{'Content-Length':'8'}}),meta).text();
 c.request=new Request(c.request,{headers:{purpose:'prefetch'}});
 await trackDelivery(c,new Response('abc'),meta).text();
 await Promise.all(c.tasks);
 const events=c.raw.prepare('SELECT event FROM aio_delivery_audit_v2').all().map(row=>row.event);
 assert.equal(events.filter(x=>x==='download_interrupted').length,2);
 assert.equal(events.length,4);assert.ok(!events.includes('plugin_update_download'));
});
