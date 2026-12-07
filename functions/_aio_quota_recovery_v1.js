import {quotaMonth} from './_aio_month_boundary_v1.js';
/* AIO Quota Recovery V1: pseudonymous, expiring email-keyed quota, never an IP ban.
 * Opt-in only after the owner confirms the legal basis and retention notice.
 * All snapshot and restore statements are executed in the caller's D1 batch.
 */
export const QUOTA_TABLE='aio_quota_recovery_v1';
export const recoveryEnabled=env=>String(env?.AIO_QUOTA_RECOVERY_ENABLED||'')==='1';
const problem=(status,message)=>Object.assign(new Error(message),{status});
export async function emailRecoveryKey(env,email){
  const normalized=String(email||'').trim().toLowerCase();
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(normalized)||normalized.length>254)return null;
  const secret=String(env?.AIO_QUOTA_RECOVERY_SECRET||'');
  if(secret.length<32)throw problem(503,'Ochrona limitu jest chwilowo niedostępna. Skontaktuj się z administracją.');
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('aio:quota-recovery:v1:'+normalized)));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function ensureRecoverySchema(env){
  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_quota_recovery_v1 (
      email_key TEXT PRIMARY KEY,used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 3),
      started_ms INTEGER NOT NULL,third_ms INTEGER NOT NULL,resets_ms INTEGER NOT NULL,
      expires_ms INTEGER NOT NULL, CHECK(started_ms>0),
      CHECK((used<3 AND third_ms=0 AND resets_ms=0) OR (used=3 AND third_ms>0 AND resets_ms>third_ms))
    )`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_quota_recovery_expiry ON aio_quota_recovery_v1(expires_ms)'),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_access_monthly_cycles (
      user_id TEXT PRIMARY KEY, started_ms INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0, third_ms INTEGER NOT NULL DEFAULT 0,
      resets_ms INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'new',
      updated_at TEXT NOT NULL)`)
  ]);
}
export async function restoreQuotaStatements(env,userId,email,now=Date.now()){
  if(!recoveryEnabled(env))return [];
  const key=await emailRecoveryKey(env,email);if(!key)throw problem(400,'Nieprawidłowy e-mail konta.');
  await ensureRecoverySchema(env);
  const db=env.COMMUNITY_DB;
  const {start,end}=quotaMonth(now);
  return [db.prepare('DELETE FROM aio_quota_recovery_v1 WHERE expires_ms<=?').bind(now),
    db.prepare(`INSERT INTO aio_access_monthly_cycles(user_id,started_ms,used,third_ms,resets_ms,source,updated_at)
      SELECT ?,MAX(started_ms,?),used,third_ms,CASE WHEN used=3 THEN ? ELSE 0 END,'quota_recovery_v1',? FROM aio_quota_recovery_v1
      WHERE email_key=? AND expires_ms>? AND (CASE WHEN used=3 THEN third_ms ELSE started_ms END)>=? AND (CASE WHEN used=3 THEN third_ms ELSE started_ms END)<?
      ON CONFLICT(user_id) DO NOTHING`).bind(userId,start,end,new Date(now).toISOString(),key,now,start,end)];
}
// Returns SQL rather than a pre-read quota count. A simultaneous debit preceding
// the atomic delete batch is captured. Group quota is preferred to an individual cycle.
export async function quotaDeletionStatements(env,userId,tables,now=Date.now()){
  if(!recoveryEnabled(env))return [];
  // Old/unverified emails are not sufficient identity evidence. Preserve any previous
  // valid recovery record if an unverified registration is subsequently removed.
  const db=env.COMMUNITY_DB;
  const discard=tables.has('aio_access_monthly_cycles')?[db.prepare('DELETE FROM aio_access_monthly_cycles WHERE user_id=?').bind(userId)]:[];
  if(!tables.has('aio_email_verifications'))return discard;
  const account=await db.prepare(`SELECT a.email FROM community_auth a JOIN community_profiles p ON p.id=a.user_id
    JOIN aio_email_verifications e ON e.user_id=a.user_id WHERE a.user_id=? AND p.role='user'
    AND e.verified_at IS NOT NULL AND e.verified_at<>''`).bind(userId).first();
  if(!account)return discard;
  const key=await emailRecoveryKey(env,account.email);if(!key)return discard;
  await ensureRecoverySchema(env);
  const group=tables.has('aio_multikonta_quota_members_v2')&&tables.has('aio_multikonta_quota_groups_v2');
  const source=group?`SELECT g.started_ms,g.used,g.third_ms,g.resets_ms FROM aio_multikonta_quota_members_v2 m
    JOIN aio_multikonta_quota_groups_v2 g ON g.group_id=m.group_id WHERE m.user_id=?
    UNION ALL SELECT c.started_ms,c.used,c.third_ms,c.resets_ms FROM aio_access_monthly_cycles c WHERE c.user_id=?
    AND NOT EXISTS(SELECT 1 FROM aio_multikonta_quota_members_v2 m WHERE m.user_id=c.user_id)`:
    `SELECT started_ms,used,third_ms,resets_ms FROM aio_access_monthly_cycles WHERE user_id=?`;
  const {start,end}=quotaMonth(now);
  const identity=`EXISTS(SELECT 1 FROM community_auth a JOIN community_profiles p ON p.id=a.user_id
    JOIN aio_email_verifications e ON e.user_id=a.user_id WHERE a.user_id=? AND a.email=? AND p.role='user'
    AND e.verified_at IS NOT NULL AND e.verified_at<>'')`;
  return [
    db.prepare('DELETE FROM aio_quota_recovery_v1 WHERE expires_ms<=?').bind(now),
    // If an administrator intentionally reset a cycle, do not resurrect an older retained copy.
    db.prepare(`DELETE FROM aio_quota_recovery_v1 WHERE email_key=? AND ${identity}`).bind(key,userId,account.email),
    db.prepare(`INSERT INTO aio_quota_recovery_v1(email_key,used,started_ms,third_ms,resets_ms,expires_ms)
      SELECT ?,used,MAX(started_ms,?),third_ms,CASE WHEN used=3 THEN ? ELSE 0 END,?
      FROM (${source}) q WHERE used BETWEEN 1 AND 3 AND started_ms>0
      AND (CASE WHEN used=3 THEN third_ms ELSE started_ms END)>=? AND (CASE WHEN used=3 THEN third_ms ELSE started_ms END)<?
      AND ((used<3 AND third_ms=0) OR (used=3 AND third_ms>0 AND third_ms<?))
      AND ${identity}`).bind(key,start,end,end,...(group?[userId,userId]:[userId]),start,end,end,userId,account.email),
    db.prepare(`DELETE FROM aio_access_monthly_cycles WHERE user_id=? AND ${identity}`).bind(userId,userId,account.email)
  ];
}
// Owner may grant an objection / erasure request without re-creating an account.
// This does not alter current account quotas or independently required legal records.
export async function forgetRecovery(env,email){
  const key=await emailRecoveryKey(env,email);if(!key)throw problem(400,'Podaj poprawny adres e-mail.');
  await ensureRecoverySchema(env);
  return Number((await env.COMMUNITY_DB.prepare('DELETE FROM aio_quota_recovery_v1 WHERE email_key=?').bind(key).run()).meta?.changes||0);
}
