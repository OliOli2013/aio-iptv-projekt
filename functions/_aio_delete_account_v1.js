/* AIO Account Delete Fix V1 — authorized owner only; atomic D1 deletion.
 * Address restrictive FK dependencies from owner messages introduced after the legacy delete routine.
 * Never remove shared network signup permits; remove user-specific IP claims and exceptions.
 * Preserve SET NULL historical journal entries for accountability.
 */

const OPTIONAL_USER_TABLES = [
  'aio_owner_message_reads',
  'aio_ip_policy_claims',
  'aio_strict_ip_claims_v4',
  'aio_ip_policy_exceptions',
  'aio_ip_policy_hold_reviews_v9',
  'aio_access_account_grants',
  'aio_access_account_daily',
  'aio_access_monthly_cycles',
  'aio_access_account_flows',
  'aio_access_account_file_retries',
  'aio_access_free_events',
  'aio_access_free_windows',
  'community_user_ips',
  'aio_v6_rate',
  'aio_connect_state_v1',
  'aio_connect_votes_v1',
  'aio_connect_reports_v1'
];

export async function ensureDeletionAudit(env) {
  await env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_account_deletions_v2 (
    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, account_name TEXT NOT NULL,
    source TEXT NOT NULL, reason TEXT NOT NULL, deleted_at TEXT NOT NULL
  )`).run();
  // Retention also runs on owner review even when no further accounts are removed.
  await env.COMMUNITY_DB.prepare('DELETE FROM aio_account_deletions_v2 WHERE deleted_at<?')
    .bind(new Date(Date.now()-90*86400000).toISOString()).run();
}
export async function deleteAccountSafely(env, userId, options = {}) {
  const source=options.auditSource;
  if(!['owner_request','owner_direct','owner_cleanup','owner_bulk'].includes(source))
    throw Object.assign(new Error('Brak źródła decyzji właściciela.'),{status:403});
  const db = env.COMMUNITY_DB;
  if (!db || !/^[0-9a-f-]{36}$/i.test(String(userId || ''))) {
    throw Object.assign(new Error('Nieprawidłowe ID konta lub brak bazy danych.'), {status:400});
  }
  // Query the schema before changing anything. Optional modules may not have initialized yet.
  const catalog = await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const existing = new Set((catalog.results || []).map(x => x.name));
  await ensureDeletionAudit(env);
  const steps = [];
  // Optional strict transaction guard: stale verification status aborts the WHOLE D1 batch.
  if (options.guardStatement) steps.push(options.guardStatement);
  // Insert temporary hashed-IP cooldown records before deleting the account.
  for (const statement of (options.preDeleteStatements || [])) steps.push(statement);
  const directReasons=new Map([['duplicate','Duplikat konta'],['abuse','Naruszenie zasad'],['test','Konto testowe'],
    ['inactive','Nieaktywne konto'],['other','Inna decyzja właściciela']]);
  const reason={
    owner_request:'Wniosek użytkownika zatwierdzony przez właściciela',
    owner_cleanup:'Brak weryfikacji e-maila po 7 dniach',
    owner_bulk:String(options.ownerAuditReason||'Zatwierdzone zbiorcze porządkowanie kont').slice(0,180),
    owner_direct:directReasons.get(options.reasonCode)||'Ręczna decyzja właściciela'
  }[source]||'Brak informacji o przyczynie';
  const at=new Date().toISOString();
  steps.push(db.prepare(`INSERT INTO aio_account_deletions_v2(id,account_id,account_name,source,reason,deleted_at)
    SELECT ?,id,CASE WHEN instr(display_name,'@')>0 THEN 'Nazwa ukryta' ELSE substr(COALESCE(display_name,''),1,60) END,?,?,? FROM community_profiles WHERE id=?`)
    .bind(crypto.randomUUID(),source,reason,at,userId));
  if(existing.has('aio_security_journal')){
    steps.push(db.prepare("UPDATE aio_security_journal SET detail=COALESCE(detail,'')||' [AIO:deleted]' WHERE user_id=?").bind(userId));
    steps.push(db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
      SELECT ?,'account_deleted',NULL,?,'',? FROM community_profiles WHERE id=?`).bind(crypto.randomUUID(),at,source+' [AIO:deleted]',userId));
  }
  for (const table of OPTIONAL_USER_TABLES) {
    if (existing.has(table)) {
      // Table names are static internal constants, never taken from request parameters.
      steps.push(db.prepare(`DELETE FROM ${table} WHERE user_id=?`).bind(userId));
    }
  }
  if (existing.has('aio_owner_messages')) {
    // These FKs are NO ACTION. The old deletion failed for recipients of AIO owner messages.
    // Message reads on those messages are removed by ON DELETE CASCADE.
    steps.push(db.prepare('DELETE FROM aio_owner_messages WHERE recipient_user_id=? OR sender_user_id=?').bind(userId, userId));
  }
  // FIX V2: preserve the historical moderation log while detaching deleted users.
  // Production D1 schema: actor_id and target_user_id are restrictive FKs (NO ACTION).
  if (existing.has('community_moderation_log')) {
    steps.push(db.prepare('UPDATE community_moderation_log SET target_user_id=NULL WHERE target_user_id=?').bind(userId));
    steps.push(db.prepare('UPDATE community_moderation_log SET actor_id=NULL WHERE actor_id=?').bind(userId));
  }
  // Keep active network rules but detach references to the removed account.
  if (existing.has('community_ip_blocks')) {
    steps.push(db.prepare('UPDATE community_ip_blocks SET target_user_id=NULL WHERE target_user_id=?').bind(userId));
    steps.push(db.prepare('UPDATE community_ip_blocks SET created_by=NULL WHERE created_by=?').bind(userId));
  }
  // Reports filed by this account require deletion (reporter_id is NOT NULL),
  // while reviewed reports from other users must retain their decision history.
  if (existing.has('community_reports')) {
    steps.push(db.prepare('UPDATE community_reports SET reviewed_by=NULL WHERE reviewed_by=?').bind(userId));
    steps.push(db.prepare('DELETE FROM community_reports WHERE reporter_id=?').bind(userId));
  }
  steps.push(
    db.prepare('DELETE FROM community_sessions WHERE user_id=?').bind(userId),
    db.prepare('DELETE FROM community_auth WHERE user_id=?').bind(userId),
    db.prepare('DELETE FROM community_comments WHERE author_id=?').bind(userId),
    db.prepare('DELETE FROM community_reactions WHERE user_id=?').bind(userId),
    db.prepare('DELETE FROM community_subscriptions WHERE user_id=?').bind(userId),
    db.prepare('DELETE FROM community_posts WHERE author_id=?').bind(userId),
    // RETURNING confirms the exact deleted profile, independently of D1 meta.changes.
    // meta.changes is not a reliable per-row assertion when FK cascades/batch changes occur.
    db.prepare('DELETE FROM community_profiles WHERE id=? RETURNING id').bind(userId)
  );
  // D1 .batch() is atomic: the eligibility guard, cooldowns and removal commit together.
  const results = await db.batch(steps);
  const last = results[results.length - 1];
  const removed = Array.isArray(last?.results) ? last.results : [];
  if (last?.success !== true || removed.length !== 1 || removed[0]?.id !== userId) {
    throw new Error('Błąd weryfikacji DELETE RETURNING: nie usunięto dokładnie jednego wskazanego konta.');
  }
  const remains = await db.prepare('SELECT id FROM community_profiles WHERE id=?').bind(userId).first();
  if (remains) throw new Error('Błąd weryfikacji usunięcia konta.');
  return {deleted:true, cleaned_statements:steps.length};
}
