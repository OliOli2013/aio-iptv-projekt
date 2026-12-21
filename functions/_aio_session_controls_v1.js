/* Password, linked-provider login and registration issue a new token and run
 * these statements in one D1 batch. No cookie supplied by a caller can select
 * the account to revoke. Administrator sessions keep their own policy. */
export const SESSION_RULES=Object.freeze({warn:2,max:1,day:5,week:10,minutes:15,burst:12,burstMinutes:10});
const {warn,day,week,minutes,burst,burstMinutes}=SESSION_RULES;
const live="datetime(expires_at)>datetime('now')";
const cutoff7="strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')";
const cutoff1="strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')";
const cutoff15="strftime('%Y-%m-%dT%H:%M:%fZ','now','-"+minutes+" minutes')";
const now="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const issued=`EXISTS(SELECT 1 FROM community_sessions s JOIN community_profiles p ON p.id=s.user_id
 WHERE s.user_id=? AND s.token_hash=? AND p.role='user' AND datetime(s.expires_at)>datetime('now'))`;

// One atomic, repeatable transition for sessions that predate this policy.
// Session creation time, not a background page refresh, selects the survivor.
export const singleSessionSchema=[
 `CREATE TABLE IF NOT EXISTS aio_session_policy_v2(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`,
 `DELETE FROM community_sessions WHERE rowid IN (
    SELECT rid FROM (SELECT s.rowid rid,row_number() OVER (PARTITION BY s.user_id
      ORDER BY julianday(s.created_at) DESC,s.rowid DESC) pos
      FROM community_sessions s JOIN community_profiles p ON p.id=s.user_id AND p.role='user'
      WHERE NOT EXISTS(SELECT 1 FROM aio_session_policy_v2 WHERE version=1)
      AND datetime(s.expires_at)>datetime('now')) WHERE pos>1)`,
 `INSERT OR IGNORE INTO aio_session_policy_v2 VALUES(1,${now})`,
 `CREATE TABLE IF NOT EXISTS aio_signin_context_v1(
    user_id TEXT PRIMARY KEY REFERENCES community_profiles(id) ON DELETE CASCADE,
    seen_at TEXT NOT NULL, network_key TEXT NOT NULL, family INTEGER NOT NULL, asn_key TEXT, device TEXT NOT NULL)`,
 'CREATE INDEX IF NOT EXISTS idx_signin_ctx_age ON aio_signin_context_v1(seen_at)'
];

export function sessionSteps(db,userId,current,context=null,isLogin=true){
 const steps=[],args=[userId,current];
 // Routine replacements are counted in the profile. They do not revive a
 // reviewed alert. Only fresh risk signals feed the owner's bell.
 steps.push(db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
   SELECT ?,'session_replaced',?,${now},?,'Zakończone poprzednie sesje • '||n
   FROM (SELECT count(*) n FROM community_sessions WHERE user_id=? AND token_hash<>? AND ${live})
   WHERE n>0 AND ${issued}`).bind(crypto.randomUUID(),userId,context?.device||'',...args,...args));
 if(isLogin){
  steps.push(db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
   SELECT ?,'session_attention',?,${now},?,'Logowania w 24 h • '||d||' • w 7 dni • '||w
   FROM (SELECT coalesce(sum(created_at>=${cutoff1}),0)+1 d,count(*)+1 w
     FROM aio_security_journal WHERE event='login_ok' AND user_id=? AND created_at>=${cutoff7})
   WHERE (d>=${day} OR w>=${week}) AND ${issued}`)
   .bind(crypto.randomUUID(),userId,context?.device||'',userId,...args));
 }
 // Compare successive successful sign-ins, even if an explicit logout
 // happened in between. IPv4/IPv6 switches need independent ASN evidence.
 if(context?.network && context.device){
  const {network,family,asn,device}=context;
  steps.push(db.prepare(`DELETE FROM aio_signin_context_v1 WHERE seen_at<${cutoff15}`));
  steps.push(db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
    SELECT ?,'signin_switch_attention',user_id,${now},?,'Zmiana sieci i środowiska w 15 min • '||device||' → '||?
    FROM aio_signin_context_v1 WHERE user_id=? AND seen_at>=${cutoff15} AND device<>?
    AND ((family=? AND network_key<>?) OR (family<>? AND asn_key<>?))
    AND ${issued} AND NOT EXISTS(SELECT 1 FROM aio_security_journal
      WHERE user_id=? AND event='signin_switch_attention' AND created_at>=${cutoff15})`)
    .bind(crypto.randomUUID(),device,device,userId,device,family,network,family,asn,...args,userId));
  steps.push(db.prepare(`INSERT INTO aio_signin_context_v1(user_id,seen_at,network_key,family,asn_key,device)
    SELECT ?,${now},?,?,?,? WHERE ${issued} ON CONFLICT(user_id) DO UPDATE SET
    seen_at=excluded.seen_at,network_key=excluded.network_key,family=excluded.family,
    asn_key=excluded.asn_key,device=excluded.device`).bind(userId,network,family,asn,device,...args));
 }
 steps.push(db.prepare(`DELETE FROM community_sessions WHERE user_id=? AND token_hash<>? AND ${live}
   AND ${issued}`).bind(...args,...args));
 return steps;
}

// Only completed admission events, not page views, denials, HEAD requests or
// sign-ins. The second network is a review signal, not proof of account sharing.
export const DELIVERY_EVENTS=['download_issued','external_link_handoff','post_link_handoff'];
const admitted=DELIVERY_EVENTS.map(x=>"'"+x+"'").join(',');
export const NETWORK_NOTICE_SQL=`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
 SELECT ?,'paid_network_attention',j.user_id,j.created_at,'',
   'Wydania plików lub linków z różnych IP w ciągu ${minutes} min'
 FROM aio_security_journal j JOIN community_profiles p ON p.id=j.user_id
 WHERE j.id=? AND p.role='user' AND j.event IN (${admitted}) AND j.ip_fingerprint IS NOT NULL
 AND EXISTS(SELECT 1 FROM aio_security_journal b
  WHERE b.user_id=j.user_id AND b.event IN (${admitted})
  AND b.created_at>=${cutoff15} AND b.ip_fingerprint<>j.ip_fingerprint
  AND (EXISTS(SELECT 1 FROM aio_vip_grants v WHERE v.user_id=j.user_id AND v.status='active'
         AND min(j.created_at,b.created_at)>=v.issued_at AND max(j.created_at,b.created_at)<v.expires_at)
   OR EXISTS(SELECT 1 FROM aio_access_account_grants g WHERE g.user_id=j.user_id
         AND g.source IN ('verified_receipt','owner_verified_support','owner_manual_grant')
         AND min(j.created_at,b.created_at)>=g.issued_at AND max(j.created_at,b.created_at)<g.expires_at)))
 AND NOT EXISTS(SELECT 1 FROM aio_security_journal x WHERE x.user_id=j.user_id
   AND x.event='paid_network_attention' AND x.created_at>=${cutoff15})`;

// Review only. A series of admissions may be retries or a user installing
// several packages. Never revoke access, extend a hold or record destinations.
export const DELIVERY_BURST_SQL=`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
 SELECT ?,'paid_burst_attention',j.user_id,j.created_at,'',
   'Co najmniej ${burst} wydań plików lub linków w ${burstMinutes} min'
 FROM aio_security_journal j JOIN community_profiles p ON p.id=j.user_id
 WHERE j.id=? AND p.role='user' AND j.event IN (${admitted})
 AND NOT EXISTS(SELECT 1 FROM aio_security_journal h WHERE h.user_id=j.user_id
   AND h.event='paid_burst_attention' AND h.created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour'))
 AND EXISTS(SELECT 1 FROM aio_security_journal b
   WHERE b.user_id=j.user_id AND b.event IN (${admitted})
   AND b.created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-${burstMinutes} minutes')
   AND b.created_at<=j.created_at
   LIMIT 1 OFFSET ${burst-1})`;

// Both the owner's bell and the detail panel use exactly the same scope.
// Recent warning events stay visible for seven days even after a sign-out.
const signals=`WITH live_rows AS (
 SELECT user_id,count(*) AS live,count(distinct nullif(ip_address,'')) AS ips,
   sum(datetime(last_seen_at)>=datetime('now','-${minutes} minutes')) AS active,
   max(created_at) AS issued FROM community_sessions WHERE ${live} GROUP BY user_id
), activity AS (
 SELECT user_id, sum(event='login_ok' AND created_at>=${cutoff1}) d,
   count(distinct CASE WHEN event='login_ok' THEN nullif(ip_fingerprint,'') END) login_ips,
   sum(event='login_ok') w, count(distinct CASE WHEN event='login_ok' THEN nullif(device,'') END) classes,
   sum(event='signin_switch_attention') switches,
   sum(event='signin_code_attention') challenges,
   sum(event='session_trimmed') rotations, sum(event='paid_network_attention') paid,
   sum(event='paid_burst_attention') bursts,
   sum(event='paid_activity_attention') overlaps,
   sum(event='paid_account_sharing_hold') legacy_holds,
   sum(event='paid_transfer_hold') holds, sum(event='session_attention') warnings,
   max(CASE WHEN event<>'login_ok' THEN created_at END) last_signal,
   max(created_at) last_event
 FROM aio_security_journal WHERE created_at>=${cutoff7} AND event IN
  ('login_ok','session_attention','session_trimmed','signin_switch_attention','signin_code_attention','paid_network_attention','paid_burst_attention','paid_account_sharing_hold','paid_activity_attention','paid_transfer_hold')
  AND user_id IS NOT NULL GROUP BY user_id
), cases AS (
 SELECT p.id,CASE WHEN instr(p.display_name,'@') THEN 'Nazwa ukryta' ELSE substr(p.display_name,1,60) END name,
  coalesce(l.live,0) live,coalesce(l.active,0) active,coalesce(l.ips,0) ips,
  coalesce(a.d,0) d,coalesce(a.w,0) w,coalesce(a.classes,0) classes,coalesce(a.login_ips,0) login_ips,
  coalesce(a.switches,0) switches,coalesce(a.challenges,0) challenges,
  coalesce(a.rotations,0) rotations,coalesce(a.paid,0) paid,coalesce(a.holds,0) holds,
  coalesce(a.overlaps,0) overlaps,coalesce(a.legacy_holds,0) legacy_holds,
  coalesce(a.warnings,0) warnings,coalesce(a.bursts,0) bursts,
  coalesce(a.last_signal,'legacy') signal_at,
  max(coalesce(l.issued,''),coalesce(a.last_event,'')) latest
 FROM community_profiles p LEFT JOIN live_rows l ON l.user_id=p.id
 LEFT JOIN activity a ON a.user_id=p.id
 WHERE p.role='user' AND (l.live>=${warn} OR a.d>=${day} OR a.w>=${week} OR a.rotations>0 OR a.switches>0 OR a.challenges>0
   OR a.paid>0 OR a.bursts>0 OR a.holds>0 OR a.overlaps>0 OR a.legacy_holds>0 OR a.warnings>0)
)`;
// Use a real signal timestamp for read receipts. An ordinary login after
// a reset, a changed active count or a page refresh is not a new alert.
export const SESSION_NOTICE_SQL=signals+' SELECT id ref,latest,signal_at version FROM cases';
export const SESSION_BELL_SQL=signals+' SELECT count(*) n,max(latest) latest FROM cases';
export const SESSION_DETAILS_SQL=signals+` SELECT id ref,signal_at version,name,live,active,ips,d,w,classes,login_ips,switches,challenges,rotations,paid,holds,overlaps,legacy_holds,bursts,warnings,latest
 FROM cases ORDER BY holds DESC,switches DESC,challenges DESC,paid DESC,bursts DESC,rotations DESC,latest DESC,id LIMIT 501`;
