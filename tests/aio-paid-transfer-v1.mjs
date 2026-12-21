// Real admission, stream, journal and SQLite. No production account or network.
import test,{beforeEach} from 'node:test';
import {strict as assert} from 'node:assert';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SESSION_DETAILS_SQL} from '../functions/_aio_session_controls_v1.js';
import {completedPaidTransfer} from '../functions/_aio_paid_transfer_v1.js';
import {trackDelivery} from '../functions/_aio_delivery_audit_v2.js';
import {queueIssuedFileAudit} from '../functions/_aio_owner_downloads.js';
registerHooks({resolve(s,c,next){
  if(s==='cloudflare:sockets')return {url:'data:text/javascript,export%20const%20connect%3D()%3D%3E%7Bthrow%20new%20Error()%7D',shortCircuit:true};
  return next(s,c);
}});
const {sha256}=await import('../functions/_community.js');
const {ensureSecurityJournal,reviewPaidSessionSharing,logSecurity}=await import('../functions/_aio_security_journal.js');
const db=new DatabaseSync(':memory:');
const d1={
  prepare(sql){
    let args=[];const q=()=>db.prepare(sql);
    return {bind(...values){args=values;return this;},all(){return {results:q().all(...args)};},
      first(){return q().get(...args);},async run(){return {meta:q().run(...args)};}};
  },
  async batch(stmts){
    db.exec('BEGIN');try{const results=stmts.map(s=>s.all());db.exec('COMMIT');return results;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
};
const env={COMMUNITY_DB:d1,COMMUNITY_OWNER_USER_ID:'owner'};
db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role,display_name);
  CREATE TABLE community_sessions(token_hash PRIMARY KEY,user_id,expires_at,created_at,last_seen_at,ip_address,user_agent);
  CREATE TABLE aio_vip_grants(user_id,status,issued_at,expires_at);
  CREATE TABLE aio_access_account_grants(user_id,source,issued_at,expires_at);
  INSERT INTO community_profiles VALUES('u','user','Example'),('v','user','Other');
  INSERT INTO aio_vip_grants VALUES('v','active','2020-01-01','2099-01-01');`);
await ensureSecurityJournal(env);
const a={token:'a'.repeat(43),ip:'192.0.2.11',ua:'Android Chrome/140',user:'u'};
const b={token:'b'.repeat(43),ip:'198.51.100.11',ua:'Windows OPR/120',user:'u'};
const c={...b,token:'c'.repeat(43),ua:'Android Firefox/145'};
const v={...b,token:'v'.repeat(43),user:'v'};
beforeEach(async()=>{
  db.exec(`DELETE FROM aio_paid_transfers_v1;DELETE FROM aio_security_paid_holds;
    DELETE FROM aio_security_journal;DELETE FROM community_sessions;
    DELETE FROM aio_access_account_grants;
    INSERT INTO aio_access_account_grants VALUES('u','verified_receipt','2020-01-01','2099-01-01')`);
  for(const s of [a,b,c,v])db.prepare(`INSERT INTO community_sessions VALUES(?,?,'2099-01-01',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,?,?)`)
    .run(await sha256(s.token),s.user,s.ip,s.ua);
});
function request(s,{method='GET',headers={},asn}={}){
  const r=new Request('https://site.test/pliki/file.zip',{method,headers:{cookie:'aio_community_session='+s.token,
    'user-agent':s.ua,...(s.ip?{'CF-Connecting-IP':s.ip}:{}),...headers}});
  if(asn)Object.defineProperty(r,'cf',{value:{asn}});
  return r;
}
const count=(table='aio_paid_transfers_v1')=>db.prepare('SELECT count(*) n FROM '+table).get().n;
const hold=()=>db.prepare("SELECT * FROM aio_security_paid_holds WHERE status='active'").get();
const rows=()=>db.prepare(SESSION_DETAILS_SQL).all();
const record=async(s,ms,options={})=>completedPaidTransfer(d1,request(s,options),s.user,await sha256(s.token),sha256,ms);
async function send(s,o={}){
  const tasks=[],ctx={request:request(s,o),env,waitUntil:p=>tasks.push(p)};
  const response=new Response(o.body??'abc',{status:o.status||200,headers:{
    ...(!o.noLength&&{'content-length':String(o.length??3)}),...(o.range&&{'content-range':o.range})}});
  const access=o.access||'grant';
  const res=o.local?queueIssuedFileAudit(ctx,s.user,'account_7d',response,access):
    trackDelivery(ctx,response,{access,file:'file.zip',userId:s.user});
  if(o.cancel)await res.body.cancel();else if(o.error)await assert.rejects(res.text());else await res.text();
  await Promise.all(tasks);
}

test('Activity, logins, link handoffs and issuances can only warn. Repeats keep the same read key.',async()=>{
  for(const s of [a,b,a]){
    assert.equal(await reviewPaidSessionSharing(env,request(s),s.user,true,await sha256(s.token)),null);
  }
  assert.equal(rows()[0].overlaps,1);
  const version=rows()[0].version;
  await reviewPaidSessionSharing(env,request(a),'u',true);
  assert.equal(rows()[0].version,version);
  for(const s of [a,b])for(const e of ['login_ok','download_issued','post_link_handoff','external_link_handoff']){
    assert.equal(await logSecurity(env,request(s),e,'u'),true);
  }
  assert.equal(count(),0);assert.equal(hold(),undefined);assert.equal(rows()[0].holds,0);
});
test('A legacy activity hold remains a historical signal, not a confirmed transfer',async()=>{
  await logSecurity(env,request(a),'paid_account_sharing_hold','u');
  assert.equal(rows()[0].legacy_holds,1);assert.equal(rows()[0].holds,0);assert.equal(hold(),undefined);
});
test('Only EOF after two paid transfers restricts subsequent access for 24 hours, once',async()=>{
  await send(a,{local:true});assert.equal(count(),1);assert.equal(hold(),undefined);
  await send(b,{local:true});const h=hold();assert.equal(h.user_id,'u');
  assert.match(h.evidence,/Android i Windows • odstęp \d+ s/);
  assert.equal(Date.parse(h.expires_at)-Date.parse(h.created_at),86400000);
  assert.equal((await reviewPaidSessionSharing(env,request(a),'u',true)).kind,'paid');
  await send(a);assert.deepEqual(hold(),h);assert.equal(rows()[0].holds,1);
  const stored=JSON.stringify(db.prepare('SELECT * FROM aio_paid_transfers_v1').all());
  for(const value of [a.ip,a.token,await sha256(a.token),b.ip,b.token,await sha256(b.token)])assert.ok(!stored.includes(value));
  assert.equal(count('community_sessions'),4);assert.equal(count('aio_access_account_grants'),1);
});
test('No signal from owner, public, truncated, partial, prefetch, cancelled, failed or unmeasurable responses',async()=>{
  await send(a);
  for(const o of [{method:'HEAD'},{headers:{purpose:'prefetch'}},{headers:{'sec-purpose':'prerender'}},
    {status:302},{status:403},{access:'owner'},{access:'free'},{access:'protected'},{cancel:true},
    {length:4},{length:0,body:''},{noLength:true},{status:206,range:'bytes 0-2/5'},{status:206},
    {range:'bytes 1-3/7'},{error:true,body:new ReadableStream({start(ctrl){ctrl.error(Error('interrupted'));}})}]){
    await send(b,o);
  }
  assert.equal(count(),1);assert.equal(hold(),undefined);
  await send(b,{status:206,range:'bytes 0-2/3'});assert.equal(hold().user_id,'u');
});
test('Require separate sessions, recognized OS families, trusted ingress, distinct networks and one account',async()=>{
  for(const s of [c,{...b,ip:'192.0.2.18'},{...a,ip:b.ip,ua:b.ua},{...b,ua:'unknown'},
    {...b,token:'x'.repeat(43)},{...b,ip:''},{...b,ip:'999.1.1.1'},{...v,user:'u'},v]){
    // Compare each case only against a. Two different cases may form a valid pair together.
    db.exec('DELETE FROM aio_paid_transfers_v1');await send(a);
    await send(s,{headers:{'X-Forwarded-For':b.ip}});assert.equal(hold(),undefined);
  }
  db.exec('DELETE FROM aio_access_account_grants');await send(b);assert.equal(hold(),undefined);
});
test('IPv6 rotation within a /64 and dual stack on one ASN do not constitute a second network',async()=>{
  await send({...a,ip:'2001:db8:0:1::1'},{asn:64500});
  await send({...b,ip:'2001:db8:0000:0001:1:2:3:4'},{asn:64500});
  await send(b,{asn:64500});assert.equal(hold(),undefined);
  await send({...b,ip:'2001:db8:0:2::1'},{asn:64501});assert.equal(hold().user_id,'u');
});
test('The 15-minute window includes the boundary, excludes one ms later and expires evidence',async()=>{
  const now=Date.now();await record(a,now-900001);await record(b,now);
  assert.equal(count(),1);assert.equal(hold(),undefined);
  await record(a,now+900000);assert.equal(hold().user_id,'u');
});
test('Independent VIP transfers are serialized even if both finish simultaneously',async()=>{
  db.exec(`DELETE FROM aio_access_account_grants;INSERT INTO aio_vip_grants VALUES('u','active','2020-01-01','2099-01-01')`);
  await Promise.all([a,b,a,b].map(s=>send(s,{access:'vip'})));
  assert.equal(hold().user_id,'u');assert.equal(rows()[0].holds,1);
  db.exec("DELETE FROM aio_vip_grants WHERE user_id='u'");
});
test('Owner release, grace and session expiry cannot re-arm from old evidence',async()=>{
  const now=Date.now();await record(a,now-8000);await record(b,now-6000);
  assert.ok(hold());
  db.prepare("UPDATE aio_security_paid_holds SET status='released',released_at=?,review_pause_until=?")
    .run(new Date(now-5000).toISOString(),new Date(now-3000).toISOString());
  await record(a,now-4000);await record(b,now-2000);assert.equal(hold(),undefined);
  db.prepare("UPDATE community_sessions SET expires_at='2001-01-01' WHERE token_hash=?").run(await sha256(a.token));
  await record(a,now-1000);assert.equal(hold(),undefined);
  db.exec("UPDATE community_sessions SET expires_at='2099-01-01'");
  await record(a,now);assert.equal(hold().user_id,'u');assert.equal(rows()[0].holds,2);
});

test('A complete paid transfer is still counted after the next login replaces the first session',async()=>{
  db.prepare("DELETE FROM community_sessions WHERE user_id='u' AND token_hash<>?").run(await sha256(a.token));
  await send(a);assert.equal(count(),1);assert.equal(hold(),undefined);
  const {sessionSteps}=await import('../functions/_aio_session_controls_v1.js');
  const hash=await sha256(b.token);
  await d1.batch([d1.prepare("INSERT INTO community_sessions VALUES(?,?,'2099-01-01',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,?,?)")
    .bind(hash,b.user,b.ip,b.ua),...sessionSteps(d1,b.user,hash)]);
  assert.equal(hold(),undefined);assert.equal(db.prepare("SELECT token_hash FROM community_sessions WHERE user_id='u'").get().token_hash,hash);
  await send(b);assert.equal(hold().user_id,'u');assert.equal(rows()[0].holds,1);
});
