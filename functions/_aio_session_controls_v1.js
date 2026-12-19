/* AIO session limits. All account inputs are from a successful server-side
 * authentication. The insert, rotation, audit and cap share ONE db.batch.
 * No inferred device identity, raw session IDs, network bans or grant changes. */
export const SESSION_RULES=Object.freeze({warn:4,max:3,day:5,week:10,minutes:15,burst:12,burstMinutes:10});
const {warn,max,day,week,minutes,burst,burstMinutes}=SESSION_RULES;
const live="datetime(expires_at)>datetime('now')";
const cutoff7="strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')";
const cutoff1="strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')";
const cutoff15="strftime('%Y-%m-%dT%H:%M:%fZ','now','-"+minutes+" minutes')";
const ordinary="EXISTS(SELECT 1 FROM community_profiles p WHERE p.id=? AND p.role='user')";

// The new session already exists in this transaction. Count it before
// rotating a previous cookie. With three live sessions any successful
// reauthentication must end ALL the older sessions for this account.
export function sessionSteps(db,userId,current,previous,isLogin=true){
 const steps=[],auditId=crypto.randomUUID();
 const rotating=!!previous&&previous!==current;
 steps.push(db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
   SELECT ?,CASE WHEN n>${max} THEN 'session_trimmed' ELSE 'session_attention' END,
     ?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'',
     'Ważne sesje '||(CASE WHEN n>${max} THEN 1 ELSE n-rotated END)
       ||' • zakończone '||(CASE WHEN n>${max} THEN n-1 ELSE rotated END)
       ||' • logowania 24 h '||d||' • 7 dni '||w
   FROM (SELECT (SELECT count(*) FROM community_sessions WHERE user_id=? AND ${live}) AS n,
     EXISTS(SELECT 1 FROM community_sessions WHERE user_id=? AND token_hash=? AND ${live}) AS rotated,
     coalesce(sum(created_at>=${cutoff1}),0)+? AS d,count(*)+? AS w
     FROM aio_security_journal WHERE event='login_ok' AND user_id=? AND created_at>=${cutoff7})
   WHERE (n>${max} OR d>=${day} OR w>=${week}) AND ${ordinary}
   AND EXISTS(SELECT 1 FROM community_sessions WHERE user_id=? AND token_hash=? AND ${live})`)
   .bind(auditId,userId,userId,userId,rotating?previous:null,Number(isLogin),Number(isLogin),userId,userId,userId,current));
 // The audit row is private to this operation. An error rolls back insertion,
 // audit and removal together. Never act on a different account's cookie.
 steps.push(db.prepare(`DELETE FROM community_sessions WHERE user_id=? AND token_hash<>? AND ${live}
   AND ${ordinary} AND (token_hash=? OR EXISTS(SELECT 1 FROM aio_security_journal
     WHERE id=? AND user_id=? AND event='session_trimmed'))`)
   .bind(userId,current,userId,rotating?previous:null,auditId,userId));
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
   sum(event='login_ok') w, count(distinct CASE WHEN event='login_ok' THEN nullif(device,'') END) classes,
   sum(event='session_trimmed') rotations, sum(event='paid_network_attention') paid,
   sum(event='paid_burst_attention') bursts,
   sum(event='paid_activity_attention') overlaps,
   sum(event='paid_account_sharing_hold') legacy_holds,
   sum(event='paid_transfer_hold') holds, sum(event='session_attention') warnings,
   max(CASE WHEN event<>'login_ok' THEN created_at END) last_signal,
   max(created_at) last_event
 FROM aio_security_journal WHERE created_at>=${cutoff7} AND event IN
  ('login_ok','session_attention','session_trimmed','paid_network_attention','paid_burst_attention','paid_account_sharing_hold','paid_activity_attention','paid_transfer_hold')
  AND user_id IS NOT NULL GROUP BY user_id
), cases AS (
 SELECT p.id,CASE WHEN instr(p.display_name,'@') THEN 'Nazwa ukryta' ELSE substr(p.display_name,1,60) END name,
  coalesce(l.live,0) live,coalesce(l.active,0) active,coalesce(l.ips,0) ips,
  coalesce(a.d,0) d,coalesce(a.w,0) w,coalesce(a.classes,0) classes,
  coalesce(a.rotations,0) rotations,coalesce(a.paid,0) paid,coalesce(a.holds,0) holds,
  coalesce(a.overlaps,0) overlaps,coalesce(a.legacy_holds,0) legacy_holds,
  coalesce(a.warnings,0) warnings,coalesce(a.bursts,0) bursts,
  coalesce(a.last_signal,'legacy') signal_at,
  max(coalesce(l.issued,''),coalesce(a.last_event,'')) latest
 FROM community_profiles p LEFT JOIN live_rows l ON l.user_id=p.id
 LEFT JOIN activity a ON a.user_id=p.id
 WHERE p.role='user' AND (l.live>=${warn} OR a.d>=${day} OR a.w>=${week} OR a.rotations>0
   OR a.paid>0 OR a.bursts>0 OR a.holds>0 OR a.overlaps>0 OR a.legacy_holds>0 OR a.warnings>0)
)`;
// Use a real signal timestamp for read receipts. An ordinary login after
// a reset, a changed active count or a page refresh is not a new alert.
export const SESSION_NOTICE_SQL=signals+' SELECT id ref,latest,signal_at version FROM cases';
export const SESSION_BELL_SQL=signals+' SELECT count(*) n,max(latest) latest FROM cases';
export const SESSION_DETAILS_SQL=signals+` SELECT id ref,signal_at version,name,live,active,ips,d,w,classes,rotations,paid,holds,overlaps,legacy_holds,bursts,warnings,latest
 FROM cases ORDER BY holds DESC,paid DESC,bursts DESC,rotations DESC,latest DESC,id LIMIT 501`;
