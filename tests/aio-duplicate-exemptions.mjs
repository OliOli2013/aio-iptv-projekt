import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==='cloudflare:sockets')return {url:'data:text/javascript,export%20const%20connect%3D()%3D%3E%7Bthrow%20new%20Error(%22SMTP%20unavailable%22)%7D',shortCircuit:true};
  return nextResolve(specifier,context);
}});
const {DUPLICATE_PROTECTED_SQL}=await import('../functions/_aio_duplicate_exemptions.js');
const read=p=>readFileSync(new URL('../functions/'+p,import.meta.url),'utf8');

test('strict collateral changes and V8 admission use the same atomic exception for real D1-shaped rows',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role TEXT,banned_until TEXT,ban_reason TEXT,banned_at TEXT,updated_at TEXT);
    CREATE TABLE community_sessions(user_id TEXT);
    CREATE TABLE aio_vip_grants(user_id TEXT,status TEXT,expires_at TEXT);
    CREATE TABLE aio_access_account_grants(user_id TEXT,expires_at TEXT);
    CREATE TABLE community_moderation_log(actor_id TEXT,target_user_id TEXT,target_type TEXT,target_id TEXT,action TEXT);
    CREATE TABLE aio_strict_ip_holds_v4(user_id TEXT PRIMARY KEY,primary_user_id TEXT,network_key TEXT,reason TEXT,created_at TEXT,status TEXT,released_at TEXT,released_by TEXT);
    CREATE TABLE aio_ip_policy_holds_v8(user_id TEXT,ip_key TEXT,status TEXT,reason TEXT,created_at TEXT,released_at TEXT,released_by TEXT,PRIMARY KEY(user_id,ip_key));
    INSERT INTO community_profiles(id,role) VALUES ('owner','user'),('mod','moderator'),('vip','user'),('week','user'),('released','user'),('oldvip','user'),('false-release','user'),('normal','user');
    INSERT INTO community_sessions SELECT id FROM community_profiles;
    INSERT INTO aio_vip_grants VALUES ('vip','active','2099-12-01'),('oldvip','active','2000-12-01');
    INSERT INTO aio_access_account_grants VALUES ('week','2099-12-01');
    INSERT INTO community_moderation_log VALUES ('owner',NULL,'user','released','unban'),('false-release','false-release','user','false-release','unban');
  `);
  const root=read('_aio_strict_ip_v4.js').split('async function markHold')[1].split('function holdView')[0];
  const sql=[...root.matchAll(/db\.prepare\(`([\s\S]+?)`\)/g)].map(m=>m[1].replaceAll('${DUPLICATE_PROTECTED_SQL}',DUPLICATE_PROTECTED_SQL));
  assert.equal(sql.length,3);
  const old=read('_aio_ip_one_account_v7.js').split('export async function imposeIpHold')[1].split('const masked')[0];
  const insert=old.match(/db\.prepare\(`([\s\S]+?)`\)/)[1].replaceAll('${DUPLICATE_PROTECTED_SQL}',DUPLICATE_PROTECTED_SQL);
  for(const {id} of db.prepare('SELECT id FROM community_profiles').all()){
    const at='2026-12-06T15:00:00Z';
    db.prepare(sql[0]).run(id,'other','key','reason',at,id,'owner','owner');
    db.prepare(sql[1]).run('reason',at,at,id,at,id,at,id,'owner','owner');
    db.prepare(sql[2]).run(id,id,at,id,'owner','owner');
    db.prepare(insert).run(id,'key','reason',at,id,'owner','owner');
  }
  const eligible=['false-release','normal','oldvip'];
  const ids=query=>db.prepare(query).all().map(row=>Object.values(row)[0]);
  assert.deepEqual(ids('SELECT user_id FROM aio_strict_ip_holds_v4 ORDER BY 1'),eligible);
  assert.deepEqual(ids('SELECT user_id FROM aio_ip_policy_holds_v8 ORDER BY 1'),eligible);
  assert.deepEqual(ids('SELECT id FROM community_profiles WHERE banned_until IS NOT NULL ORDER BY 1'),eligible);
  assert.deepEqual(ids('SELECT user_id FROM community_sessions ORDER BY 1'),['mod','owner','released','vip','week']);
  assert.match(read('_aio_account_access.js'),/review_pending:!active&&!!netReview/);
});
