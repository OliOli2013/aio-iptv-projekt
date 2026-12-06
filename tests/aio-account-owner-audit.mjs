import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {auditTables,auditPageSql,auditGuardSql,auditCandidate} from '../functions/_aio_account_audit_owner.js';

const now='2026-12-06T15:00:00Z', until='2026-12-20T15:00:00Z';
const owner='owner',oldDate='2026-10-01',newDate='2026-11-01';
const ip='198.51.100.22';
function fixture(t) {
  const d=new DatabaseSync(':memory:');t.after(()=>d.close());
  d.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role TEXT,display_name TEXT,created_at TEXT,banned_by TEXT,banned_until TEXT);
    CREATE TABLE community_auth(user_id TEXT PRIMARY KEY,email TEXT);
    CREATE TABLE aio_email_verifications(user_id TEXT PRIMARY KEY,verified_at TEXT);
    CREATE TABLE community_user_ips(user_id TEXT,ip_address TEXT,last_seen_at TEXT);
    CREATE TABLE community_moderation_log(actor_id TEXT,target_user_id TEXT,target_type TEXT,target_id TEXT,action TEXT);
    CREATE TABLE aio_vip_grants(user_id TEXT,status TEXT,expires_at TEXT);
    CREATE TABLE aio_access_account_grants(user_id TEXT,expires_at TEXT);
    CREATE TABLE aio_strict_ip_holds_v4(user_id TEXT,released_at TEXT,released_by TEXT);`);
  const seed=(id,email,{verified=true,name=id,date=newDate,banned=false,role='user',network='',seen=now}={})=>{
    d.prepare('INSERT INTO community_profiles VALUES(?,?,?,?,?,?)').run(id,role,name,date,banned?owner:null,banned?until:null);
    if(email)d.prepare('INSERT INTO community_auth VALUES(?,?)').run(id,email);
    if(verified)d.prepare('INSERT INTO aio_email_verifications VALUES(?,?)').run(id,oldDate);
    if(network)d.prepare('INSERT INTO community_user_ips VALUES(?,?,?)').run(id,network,seen);
  };
  const db={prepare:sql=>({all:async()=>({results:d.prepare(sql).all()})})};
  const page=async (cursor='',n=41)=>
    d.prepare(auditPageSql(await auditTables(db))).all(owner,now,cursor,'',n);
  const guard=async(id='b',peer='a')=>
    d.prepare(auditGuardSql(await auditTables(db))).get(owner,now,id,peer,1);
  return {d,db,seed,page,guard};
}
function pair(seed,props={}){
  seed('a','s.y.g.n.a.l+old@googlemail.com',{date:oldDate,banned:true,network:ip});
  seed('b','sygnal+new@gmail.com',{network:ip,...props});
}
test('keyset pages cover every ordinary profile, including rows without auth; owner and roles excluded',async t=>{
  const {seed,page}=fixture(t);
  seed(owner,'o@o2.pl');seed('admin','admin@o2.pl',{role:'admin'});seed('a','a@o2.pl');
  seed('b','');seed('c','c@o2.pl');seed('d','d@o2.pl');
  const first=await page('',2),next=await page(first.at(-1).id,2);
  assert.deepEqual([...first,...next].map(x=>x.id),['a','b','c','d']);
  assert.ok([...first,...next].every(x=>!auditCandidate(x)));
});
test('o2/go2 matches without an older owner ban are review only, even with exact IP',async t=>{
  const {seed,page,guard}=fixture(t);
  seed('a','odbiorca-85@o2.pl',{date:oldDate,network:ip});
  seed('b','odbiorca-85@go2.pl',{network:ip});
  seed('c','inny-odbiorca@another.example');
  const rows=(await page()).map(auditCandidate).filter(Boolean);
  assert.equal(rows.length,1);assert.equal(rows[0].id,'b');
  assert.equal(rows[0].evidence.length,2);assert.equal(rows[0].can_block,false);
  assert.doesNotMatch(JSON.stringify(rows),/198\.51\.100\.22|@go2\.pl|@o2\.pl/);
  await assert.rejects(guard(),/malformed JSON/);
});
test('exact O2 pair can be acted on only when the older account is manually banned and the target has no protected access',async t=>{
  const {seed,d,guard,page}=fixture(t);
  seed('a','odbiorca-85@o2.pl',{date:oldDate,banned:true});
  seed('b','odbiorca-85@go2.pl');
  assert.equal((await page()).map(auditCandidate).filter(Boolean)[0].can_block,true);
  assert.equal((await guard()).safe,1);
  d.exec("INSERT INTO aio_access_account_grants VALUES('b','2099-01-01')");
  await assert.rejects(guard(),/malformed JSON/);
});
test('full distinctive local under unrelated domains is an owner-only clue, never a sanction',async t=>{
  const {seed,page,guard}=fixture(t);
  seed('a','stary-sygnal381@o2.pl',{date:oldDate,banned:true,network:ip});
  seed('b','STARY-SYGNAL381@another.example',{network:ip});
  seed('c','stary-sygnal381+inna@other.example');
  seed('d','stary-sygnal382@other.example');
  seed('e','serwis@another.example',{date:oldDate,banned:true});
  seed('f','serwis@other.example');
  const results=(await page()).map(auditCandidate).filter(Boolean);
  assert.deepEqual(results.map(r=>r.id),['b']);
  assert.equal(results[0].peer_id,'a');
  assert.match(results[0].evidence[0],/różnych domenach/);
  assert.equal(results[0].can_block,false);
  assert.doesNotMatch(JSON.stringify(results),/stary-sygnal381|@another\.example|198\.51\.100\.22/i);
  await assert.rejects(guard(),/malformed JSON/);
});
test('a weak matching handle cannot obscure the stronger same verified mailbox and exact IP',async t=>{
  const {seed,page,guard}=fixture(t);
  seed('a','s.y.g.n.a.l+old@googlemail.com',{date:oldDate,banned:true,network:ip});
  seed('b','sygnal@gmail.com',{network:ip});
  seed('0','sygnal@unrelated.example',{date:oldDate,banned:true,network:ip});
  const result=(await page()).map(auditCandidate).filter(Boolean).find(x=>x.id==='b');
  assert.equal(result.peer_id,'a');assert.equal(result.can_block,true);
  await assert.rejects(guard('b','0'),/malformed JSON/);
});
test('verified Gmail and recent shared full IP can qualify; action excludes the older account',async t=>{
  const {seed,page,guard}=fixture(t);pair(seed);
  const result=(await page()).map(auditCandidate).filter(Boolean);
  assert.equal(result.length,1);assert.equal(result[0].can_block,true);
  assert.equal((await guard()).safe,1);
  await assert.rejects(guard('a','b'),/malformed JSON/);
});
test('matching nickname/IP/Mail alone, stale IP, or unverified mail cannot permit a ban',async t=>{
  const {seed,d,guard}=fixture(t);pair(seed,{verified:false});
  await assert.rejects(guard(),/malformed JSON/);
  d.prepare('INSERT INTO aio_email_verifications VALUES(?,?)').run('b',oldDate);
  d.exec("UPDATE community_user_ips SET last_seen_at='2025-01-01' WHERE user_id='b'");
  await assert.rejects(guard(),/malformed JSON/);
  d.exec("UPDATE community_user_ips SET ip_address='198.51.100.99' WHERE user_id='b'");
  await assert.rejects(guard(),/malformed JSON/);
});
test('VIP, 7 Days, owner unban, and legacy recorded release each stop a previously eligible action',async t=>{
  const {seed,d,guard,page}=fixture(t);pair(seed);
  for(const [add,del] of [
    ["INSERT INTO aio_vip_grants VALUES('b','active','2099-01-01')",'DELETE FROM aio_vip_grants'],
    ["INSERT INTO aio_access_account_grants VALUES('b','2099-01-01')",'DELETE FROM aio_access_account_grants'],
    ["INSERT INTO community_moderation_log VALUES('owner',NULL,'user','b','unban')",'DELETE FROM community_moderation_log'],
    ["INSERT INTO aio_strict_ip_holds_v4 VALUES('b','2026-01-01','AIO_V42_OWNER')",'DELETE FROM aio_strict_ip_holds_v4']
  ]){
    assert.equal((await guard()).safe,1);
    d.exec(add);assert.equal((await page()).map(auditCandidate).filter(Boolean)[0].protected,true);
    await assert.rejects(guard(),/malformed JSON/);d.exec(del);
  }
  d.exec("UPDATE community_profiles SET banned_until=NULL WHERE id='a'");
  await assert.rejects(guard(),/malformed JSON/);
});
test('fails closed if safeguards schema is not available; guarded write precedes update and audit',async t=>{
  const {db,d}=fixture(t);
  d.exec('DROP TABLE aio_vip_grants');
  await assert.rejects(auditTables(db),/Missing audit safeguards/);
  const src=readFileSync(new URL('../functions/api/aio-account-owner-audit.js',import.meta.url),'utf8');
  assert.match(src,/await db\.batch\(\[\s*db\.prepare\(auditGuardSql/);
  assert.match(src,/owner_account_audit_block_v1/);
  assert.match(src,/private, no-store/);
});
