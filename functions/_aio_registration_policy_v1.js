import {restoreQuotaStatements} from './_aio_quota_recovery_v1.js';
export const RULES_VERSION='2026-12-03-v1';
const fail=()=>Object.assign(new Error('Przeczytaj i zaakceptuj aktualny regulamin oraz potwierdź zapoznanie się z informacją o przetwarzaniu danych.'),{status:400,code:'AIO_RULES_REQUIRED'});
export function requireRules(body){
  if(body?.acceptedRules!==true||body?.rulesVersion!==RULES_VERSION)throw fail();
  return new Date().toISOString();
}
async function schema(env){
  const db=env.COMMUNITY_DB;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_registration_policy_v1 (
      user_id TEXT PRIMARY KEY,version TEXT NOT NULL,accepted_at TEXT NOT NULL,method TEXT NOT NULL CHECK(method IN ('password','google','facebook')),
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_registration_policy_flows_v1 (
      state_hash TEXT PRIMARY KEY,version TEXT NOT NULL,accepted_at TEXT NOT NULL,expires_at TEXT NOT NULL)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_aio_registration_policy_flow_expiry ON aio_registration_policy_flows_v1(expires_at)')
  ]);
}
export async function registrationPolicyStatements(env,id,email,acceptedAt,method){
  if(!acceptedAt||!['password','google','facebook'].includes(method))throw fail();
  await schema(env);
  return [env.COMMUNITY_DB.prepare('INSERT INTO aio_registration_policy_v1(user_id,version,accepted_at,method) VALUES(?,?,?,?)')
    .bind(id,RULES_VERSION,acceptedAt,method),...await restoreQuotaStatements(env,id,email)];
}
export async function rememberOAuthRules(env,stateHash,acceptedAt){
  if(!acceptedAt)throw fail();
  await schema(env);
  const db=env.COMMUNITY_DB,now=new Date().toISOString();
  await db.batch([db.prepare('DELETE FROM aio_registration_policy_flows_v1 WHERE expires_at<=?').bind(now),
    db.prepare('INSERT INTO aio_registration_policy_flows_v1(state_hash,version,accepted_at,expires_at) VALUES(?,?,?,?)')
      .bind(stateHash,RULES_VERSION,acceptedAt,new Date(Date.now()+10*60000).toISOString())]);
}
export async function consumeOAuthRules(env,stateHash){
  await schema(env);
  const row=await env.COMMUNITY_DB.prepare(`DELETE FROM aio_registration_policy_flows_v1 WHERE state_hash=? AND version=? AND expires_at>?
    RETURNING accepted_at`).bind(stateHash,RULES_VERSION,new Date().toISOString()).first();
  if(!row?.accepted_at)throw fail();
  return row.accepted_at;
}
