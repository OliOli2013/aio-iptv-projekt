import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {assessRecentAccountSignals,similarAccountName,recentAccountSignal} from '../functions/_aio_anti_abuse_v1.js';
registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==='cloudflare:sockets')return {url:'data:text/javascript,export%20const%20connect%3D()%3D%3E%7Bthrow%20new%20Error(%22SMTP%20unavailable%22)%7D',shortCircuit:true};
  return nextResolve(specifier,context);
}});
const {classifyVpnResponse}=await import('../functions/_aio_vpn_guard_v1.js');
const {checkProtectedSessionNetwork}=await import('../functions/_aio_session_network_v1.js');
const row=(event,name='Zkam',blocked=1,detail='')=>({user_id:'old',event,display_name:name,profile_blocked:blocked,detail});
test('blocked login + similar name is owner-review signal, not profile ban',()=>{
  assert.equal(assessRecentAccountSignals([row('login_failed')],'zkam89').score,5);
  assert.equal(assessRecentAccountSignals([row('login_review_blocked')],'zkam89').score,5);
  assert.equal(assessRecentAccountSignals([row('login_review_blocked')],'inna-nazwa').score,5);
  assert.equal(assessRecentAccountSignals([row('download_denied','Zkam',0,'Limit: link')],'zkam89').score,5);
  assert.equal(assessRecentAccountSignals([row('download_denied','Zkam',0,'Limit: link')],'inna-nazwa').score,5);
});
test('weak signals remain observations; wrong password on unblocked profile ignored',()=>{
  assert.equal(assessRecentAccountSignals([row('login_failed')],'inny').score,3);
  assert.equal(assessRecentAccountSignals([row('login_failed','Zkam',0)],'zkam89').score,0);
  assert.equal(assessRecentAccountSignals([row('download_denied','Zkam',0,'E-mail niezweryfikowany')],'zkam89').score,0);
  assert.equal(assessRecentAccountSignals([row('login_ok')],'zkam89').score,0);
  assert.equal(similarAccountName('Rob','Rob99'),false);
  assert.equal(similarAccountName('Żółw_2025','zolw2026'),true);
});
test('SQL matches exact network and time; ignores unrelated/expired attempts',async()=>{
  const raw=new DatabaseSync(':memory:');
  raw.exec(`CREATE TABLE community_profiles(id TEXT,display_name TEXT,role TEXT,banned_until TEXT);
    CREATE TABLE aio_security_journal(id TEXT,user_id TEXT,event TEXT,detail TEXT,ip_fingerprint TEXT,created_at TEXT);`);
  const now=Date.parse('2026-11-26T20:00:00Z');
  raw.prepare('INSERT INTO community_profiles VALUES(?,?,?,?)').run('old','Zkam','user','9999-12-31T23:59:59Z');
  const put=(id,ip,offset)=>raw.prepare('INSERT INTO aio_security_journal VALUES(?,?,?,?,?,?)').run(id,'old','login_failed','Błędne hasło',ip,new Date(now+offset).toISOString());
  put('a','ip',-3600000);put('b','other',-1000);put('c','ip',1000);
  const db={prepare:sql=>({bind:(...args)=>({all:async()=>({results:raw.prepare(sql).all(...args)})})})};
  assert.equal((await recentAccountSignal(db,'ip','zkam89',now)).score,0);
  put('d','ip',-5000);
  assert.equal((await recentAccountSignal(db,'ip','zkam89',now)).score,5);
  assert.equal((await recentAccountSignal(db,null,'zkam89',now)).score,0);
  raw.close();
});
test('managed egress cannot override explicit high-risk provider flags',()=>{
  const base={is_vpn:false,is_proxy:false,is_tor:false,egress_service:{type:'private_relay'}};
  assert.equal(classifyVpnResponse(base).kind,'relay');
  for(const flag of ['vpn','proxy','tor'])assert.equal(classifyVpnResponse({...base,['is_'+flag]:true}).kind,flag);
  assert.equal(classifyVpnResponse({...base,is_vpn:'false'}).kind,'relay');
  assert.equal(classifyVpnResponse({is_vpn:'false'}).kind,'unknown');
});
function fixture(verdict,flags=[]){
 const calls=[];
 const db={prepare(sql){const stmt={sql,args:[],bind(...args){this.args=args;return this;},async first(){calls.push(sql);if(sql.includes('FROM community_sessions'))return {ip_address:'8.8.8.8'};if(sql.includes('FROM aio_session_network_checks_v1'))return null;throw Error('Unexpected first: '+sql);},async all(){calls.push(sql);if(sql.includes('FROM aio_vpn_guard_cache_v1'))return {results:[{ip_key:this.args[0],verdict,flags:JSON.stringify(flags),service:'test'}]};throw Error('Unexpected all: '+sql);},async run(){calls.push(sql);return {meta:{changes:1}};}};return stmt;},async batch(stmts){return Promise.all(stmts.map(s=>s.run()));}};
 const env={COMMUNITY_DB:db,AIO_VPN_GUARD_MODE:'enforce',AIO_VPN_LOGIN_MODE:'enforce',AIO_VPN_GUARD_API_KEY:'test-key-long-enough',AIO_VPN_GUARD_HMAC_SECRET:'x'.repeat(40)};
 const req=new Request('https://fixture.invalid/api/test',{headers:{'CF-Connecting-IP':'8.8.8.8'}});
 return {env,req,calls};
}
test('same-IP old sessions get checked; corrected historical VPN cache is denied',async()=>{
 const {env,req,calls}=fixture('relay',['managed_egress','vpn']);
 const session={tokenHash:'fixture',user:{id:'u',is_owner:false}};
 const result=await checkProtectedSessionNetwork(env,req,session);
 assert.equal(result.status,403);assert.equal(result.allowed,false);
 assert.ok(calls.some(s=>s.includes('FROM aio_vpn_guard_cache_v1')));
 assert.ok(calls.some(s=>s.includes('DELETE FROM community_sessions WHERE token_hash=? AND user_id=?')));
 assert.ok(!calls.some(s=>s.includes('UPDATE community_profiles')));
});
test('ordinary unchanged-IP session is allowed; owner exempt; non-strict mode checks confirmed detections',async()=>{
 const {env,req,calls}=fixture('clean');
 const session={tokenHash:'fixture',user:{id:'u',is_owner:false}};
 assert.equal((await checkProtectedSessionNetwork(env,req,session)).allowed,true);
 const count=calls.length;
 assert.equal((await checkProtectedSessionNetwork(env,req,{user:{is_owner:true}})).allowed,true);
 assert.equal(calls.length,count);
 assert.equal((await checkProtectedSessionNetwork({...env,AIO_VPN_LOGIN_MODE:'monitor'},req,session)).allowed,true);
 const blocked=fixture('vpn',['vpn']);
 assert.equal((await checkProtectedSessionNetwork({...blocked.env,AIO_VPN_LOGIN_MODE:'monitor'},blocked.req,session)).status,403);
});
test('both registration paths still use shared preflight; old guards remain wired',()=>{
 const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const p of ['functions/api/community-auth.js','functions/_aio_social_v1.js'])assert.match(src(p),/await registrationPreflight\(/);
 assert.match(src('functions/_aio_multikonta_guard_v2.js'),/await recentAccountSignal\(/);
 assert.match(src('functions/_aio_multikonta_guard_v2.js'),/hold:mode==='enforce'&&score>=5/);
 assert.match(src('functions/_aio_session_network_v1.js'),/aio-session-network-v4:/);
 assert.doesNotMatch(src('functions/_aio_session_network_v1.js'),/if\(publicNetworkIp\(original\.ip_address\)===ip\)/);
 assert.match(src('functions/_middleware.js'),/rename_required/);
 assert.match(src('functions/_aio_security_core_v1.js'),/checkProtectedSessionNetwork/);
 const legacy=src('functions/api/aio-account-access.js');
 assert.match(legacy,/if\(action==='consume'\)return response\(\{ok:false,paid_required:true/);
 assert.doesNotMatch(legacy,/consumeFree\(/);
});
test('Cloudflare Tor restricts the current ordinary session before cached decisions',async()=>{
 const {env,req,calls}=fixture('clean');
 const session={tokenHash:'fixture',user:{id:'u',is_owner:false}};
 const request={headers:req.headers,cf:{country:'T1'}};
 assert.equal((await checkProtectedSessionNetwork(env,request,{...session,user:{is_owner:true}})).allowed,true);
 const result=await checkProtectedSessionNetwork(env,request,session);
 assert.equal(result.status,403);assert.equal(result.source,'cloudflare');
 assert.ok(calls.some(s=>s.includes('DELETE FROM community_sessions WHERE token_hash=? AND user_id=?')));
 assert.ok(!calls.some(s=>s.includes('UPDATE community_profiles')||s.includes('FROM aio_session_network_checks_v1')));
});
test('Anonymous file checks use Cloudflare address only and cache only completed setup',async()=>{
 const {checkAnonymousFileBurst,ensureAnonymousShield}=await import('../functions/_aio_anon_shield_v1.js');
 const spoofed=new Request('https://fixture.invalid/',{headers:{'X-Forwarded-For':'192.0.2.1'}});
 assert.equal((await checkAnonymousFileBurst({},spoofed)).status,503);
 const {ensureV6}=await import('../functions/_aio_security_v6.js');
 for(const ensure of [ensureV6,ensureAnonymousShield]){
   let attempts=0;
   const db={prepare:sql=>sql,batch:async()=>{if(++attempts===1)throw Error('offline')}};
   await assert.rejects(ensure({COMMUNITY_DB:db}),/offline/);
   await ensure({COMMUNITY_DB:db});await ensure({COMMUNITY_DB:db});
   assert.equal(attempts,2);
   await ensure({COMMUNITY_DB:{...db}});assert.equal(attempts,3);
 }
});
test('Initializing IP policy does not alter holds for former test accounts',async()=>{
 const {ensureIpPolicy}=await import('../functions/_aio_ip_one_account_v7.js');
 const statements=[];
 await ensureIpPolicy({COMMUNITY_DB:{prepare:sql=>sql,batch:async sql=>statements.push(...sql)}});
 assert.ok(statements.length>0);
 assert.ok(!statements.some(sql=>/UPDATE aio_ip_policy_holds_v8/i.test(sql)));
});

// Guest downloads. Test the production route and SQL offline in SQLite.
const {onRequest:file}=await import('../functions/pliki/[[path]].js');
const {onRequest:catalog}=await import('../functions/api/aio-member-download.js');
const {checkAnonymousFileBurst:check}=await import('../functions/_aio_anon_shield_v1.js');
const {ensureDistributedMonitor}=await import('../functions/_aio_distributed_monitor_v1.js');
const {ensureSecurityJournal}=await import('../functions/_aio_security_journal.js');
const guestFixture=async()=>{
 const raw=new DatabaseSync(':memory:');
 raw.exec('CREATE TABLE community_profiles(id TEXT PRIMARY KEY)');
 const calls=[];
 const db={prepare(sql){
   calls.push(sql);
   let args=[];
   return {bind(...a){args=a;return this;},
    first(){return raw.prepare(sql).get(...args)||null;},
    async run(){return {meta:raw.prepare(sql).run(...args)};},
    rows(){return {results:raw.prepare(sql).all(...args)};}};
 },async batch(statements){
   raw.exec('BEGIN');
   try{const r=statements.map(x=>x.rows());raw.exec('COMMIT');return r;}
   catch(e){raw.exec('ROLLBACK');throw e;}
 }};
 const env={COMMUNITY_DB:db};
 // Each fixture uses an independent in-memory database.
 await ensureSecurityJournal(env);
 if(!raw.prepare("SELECT name FROM sqlite_schema WHERE name='aio_security_journal'").get())
   raw.exec('CREATE TABLE aio_security_journal(id TEXT PRIMARY KEY,event,user_id,ip_fingerprint,created_at,device,detail)');
 await ensureDistributedMonitor(env);
 calls.length=0;
 return {raw,env,calls};
};
const req=(ip,headers={},method='GET',member=false)=>new Request('https://fixture.invalid'+(member?'/api/aio-member-download?id=multi-145':'/pliki/example.zip'),
 {method,headers:{'CF-Connecting-IP':'192.0.2.'+ip,...headers}});
function attempt(env,ip,headers={},method='GET',member=false){
 return (member?catalog:file)({request:req(ip,headers,method,member),env,next(){throw Error('static fallback');}});
}
test('rolling single-address windows cross old time boundaries and expire without a profile ban',async t=>{
 const {env,raw}=await guestFixture();
 let ms=Date.UTC(2026,0,1,1,1,59,700);
 t.mock.method(Date,'now',()=>ms);
 for(let i=0;i<10;i++)assert.equal((await check(env,req(1))).blocked,false);
 ms+=500;
 for(let i=0;i<10;i++)assert.equal((await check(env,req(1))).blocked,false);
 assert.equal((await check(env,req(1))).status,429);
 assert.equal((await check(env,req(2))).blocked,false);
 ms+=4000;
 assert.equal((await check(env,req(1))).retryAfter,896);
 assert.deepEqual([...raw.prepare('SELECT hits_10s,hits_60s FROM aio_anon_shield_incidents').all()].map(x=>[x.hits_10s,x.hits_60s]),[[21,21]]);
 ms+=896000;
 assert.equal((await check(env,req(1))).blocked,false);
 for(let i=0;i<60;i++){
   ms+=900;
   assert.equal((await check(env,req(3))).blocked,false);
 }
 ms+=900;
 assert.equal((await check(env,req(3))).status,429);
 assert.equal(raw.prepare('SELECT max(hits_60s) n FROM aio_anon_shield_incidents').get().n,61);
});
test('parallel attempts result in one incident and one row per second',async t=>{
 const {raw,env}=await guestFixture();
 t.mock.method(Date,'now',()=>Date.UTC(2026,1,1));
 const all=await Promise.all(Array.from({length:25},()=>check(env,req(1))));
 assert.equal(all.filter(x=>x.blocked).length,5);
 assert.equal(raw.prepare('SELECT count(*) n FROM aio_anon_shield_incidents').get().n,1);
 assert.equal(raw.prepare('SELECT count(*) n FROM aio_anon_shield_buckets').get().n,1);
});
test('distributed cooldown limits direct guest requests across catalog and files, keeps interactive login and counts denials',async t=>{
 const {raw,env,calls}=await guestFixture();
 let ms=Date.UTC(2026,0,1);
 t.mock.method(Date,'now',()=>ms);
 for(let i=1;i<=11;i++){
   const r=await attempt(env,i,{},'GET',i%2===0);
   assert.equal(r.status,302);assert.match(r.headers.get('Location'),/aio_login/);
 }
 const first=await attempt(env,12,{},'GET',true);
 assert.equal(first.status,429);assert.equal(first.headers.get('Retry-After'),'900');
 assert.equal(first.headers.get('Location'),null);
 assert.match(first.headers.get('Cache-Control'),/no-store/);
 ms+=5000;
 const sums=()=>calls.filter(x=>x.includes('slow_networks')).length;
 const baseline=sums();
 const head=await attempt(env,13,{},'HEAD');
 assert.equal(head.status,429);assert.equal(head.headers.get('Retry-After'),'895');assert.equal(await head.text(),'');
 for(const headers of [{'Sec-Fetch-Mode':'navigate'},{Accept:'text/html,application/xhtml+xml'}]){
   const r=await attempt(env,14,headers);
   assert.equal(r.status,302);assert.match(r.headers.get('Location'),/aio_login/);
 }
 assert.equal(sums(),baseline);
 assert.equal(raw.prepare('SELECT count(*) n FROM aio_distributed_file_incidents_v1').get().n,1);
 assert.equal(raw.prepare('SELECT sum(hits) n FROM aio_distributed_file_buckets_v1').get().n,12);
 assert.equal(raw.prepare("SELECT count(*) n FROM aio_security_journal WHERE event='download_denied'").get().n,15);
 assert.ok(!calls.some(s=>/community_sessions|aio_access_account_grants|CREATE TABLE IF NOT EXISTS community_auth/.test(s)));
 assert.equal(raw.prepare('SELECT count(*) n FROM aio_anon_shield_bans').get().n,0);
 ms+=895000;
 assert.equal((await attempt(env,13,{},'HEAD')).status,401);
 assert.equal((await attempt(env,13)).status,302);
 // An unavailable monitor cannot allow a protected file.
 raw.exec('DROP TABLE aio_distributed_file_buckets_v1');
 assert.equal((await attempt(env,17)).status,302);
 assert.equal((await attempt({},1)).status,503);
});
test('only constant labels and request types reach the guest journal, with no change in access',async()=>{
 const {raw,env}=await guestFixture();
 const vpn='/pliki/enigma2-plugin-extensions-aiovpn_1.0.0_all.';
 const run=async(path,method='GET',headers={})=>{
   const request=new Request('https://fixture.invalid'+path,{method,headers:{'CF-Connecting-IP':'192.0.2.1',...headers}});
   const handler=path.startsWith('/api/')?catalog:file;
   const response=await handler({request,env,next(){throw Error('static fallback')}});
   assert.equal(response.status,method==='HEAD'?401:302);
   assert.equal(await response.text(),'');
   return raw.prepare("SELECT detail FROM aio_security_journal WHERE event='download_denied' ORDER BY rowid DESC LIMIT 1").get().detail;
 };
 assert.equal(await run(vpn+'ipk?token=omit-me','GET',{Range:'bytes=0-63'}),'Bez sesji • AIO VPN 1.0.0 IPK • GET z Range');
 assert.equal(await run(vpn+'deb','HEAD'),'Bez sesji • AIO VPN 1.0.0 DEB • HEAD');
 assert.equal(await run('/pliki/omit-me%0A.zip?id=omit-me'),'Bez sesji • Nierozpoznana ścieżka • GET');
 assert.equal(await run('/pliki/other/poradnik-dane-oscam.pdf'),'Bez sesji • Nierozpoznana ścieżka • GET');
 assert.equal(await run('/api/aio-member-download?id=multi-145&extra=omit-me'),'Bez sesji • katalog • System Multi-Click • GET');
 assert.equal(await run('/api/aio-member-download?id=list-'+'a'.repeat(32)),'Bez sesji • katalog • Lista kanałów • GET');
 assert.equal(await run('/api/aio-member-download?id=list-'+'a'.repeat(32)+'&editor=1','HEAD'),'Bez sesji • katalog • Edytor list • HEAD');
 assert.equal(raw.prepare("SELECT count(*) n FROM aio_security_journal WHERE user_id IS NOT NULL OR event!='download_denied'").get().n,0);
});
test('known file labels survive both ordinary HEAD denials and a distributed wave',async t=>{
 const {raw,env}=await guestFixture();
 t.mock.method(Date,'now',()=>Date.UTC(2026,1,1));
 const files=['poradnik-dane-oscam.pdf','AIO_Channel_Editor_1.1.3_FREE_PRO.apk','enigma2-plugin-extensions-aiovpn_1.0.0_all.deb'];
 for(let i=0;i<21;i++){
   const request=new Request('https://fixture.invalid/pliki/'+files[i%3]+'?private=omit-me',{method:'HEAD',headers:{'CF-Connecting-IP':'192.0.2.'+(1+i%3)}});
   const response=await file({request,env,next(){throw Error('static fallback')}});
   assert.equal(response.status,i<19?401:429);
   const {detail}=raw.prepare("SELECT detail FROM aio_security_journal WHERE event='download_denied' ORDER BY rowid DESC LIMIT 1").get();
   assert.doesNotMatch(detail,/Nierozpoznana|omit-me|[/?]/);
   assert.match(detail,i<19?/^Bez sesji • .+ • HEAD$/:/^Bez sesji • .+ • HEAD • fala 429$/);
   assert.ok(('[AIO:verified-bot] '+detail).length<=120);
 }
 const sql=readFileSync(new URL('../functions/api/aio-security-center.js',import.meta.url),'utf8').split('guest_activity:{sql:`')[1].split('`')[0];
 const {denied,heads,limited}=raw.prepare(sql).get('2000','9999','9999','9999');
 assert.deepEqual([denied,heads,limited],[21,21,2]);
});
test('owner summary counts unique matching addresses only AFTER the refusal and within 15 minutes',async()=>{
 const {raw}=await guestFixture();
 const src=readFileSync(new URL('../functions/api/aio-security-center.js',import.meta.url),'utf8');
 const sql=src.split('guest_activity:{sql:`')[1].split('`')[0];
 const base=Date.UTC(2026,1,1),time=ms=>new Date(base+ms).toISOString();
 const entry=(event,ms,ip='guest',detail='')=>raw.prepare('INSERT INTO aio_security_journal(id,event,created_at,ip_fingerprint,detail) VALUES (?,?,?,?,?)')
   .run(crypto.randomUUID(),event,time(ms),ip,detail);
 const summary=()=>({...raw.prepare(sql).get(time(-10000),time(1000000),time(1000000),time(1000000))});
 entry('download_denied',0,'guest','Bez sesji');
 entry('download_denied',1,'guest','Bez sesji • katalog • HEAD • fala 429');
 entry('download_denied',0,'other','[AIO:verified-bot] Bez sesji');
 entry('download_denied',0,'irrelevant','Wymagany VIP');
 entry('download_denied',0,null,'Bez sesji');
 entry('login_ok',-1);entry('login_ok',900002);entry('download_issued',-500);entry('download_issued',900002);
 entry('external_link_handoff',100,'irrelevant');
 assert.deepEqual(summary(),{denied:4,ips:2,missing_ip:1,limited:1,heads:1,signed_in:0,issued:0});
 entry('login_ok',500);entry('login_ok',600);entry('external_link_handoff',900001);
 entry('post_link_handoff',900000,'other');
 assert.deepEqual(summary(),{denied:4,ips:2,missing_ip:1,limited:1,heads:1,signed_in:1,issued:2});
});
