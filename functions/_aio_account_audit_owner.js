/* Owner audit: review bounded pages of real account records, not guesses about identity.
 * Strong candidates need independent recent exact-network evidence AND a verified Gmail
 * mailbox match, or explicit owner action on an exact o2/go2 pair linked to an active owner ban.
 * The same full local part on unrelated domains is an audit clue only. Neither
 * audit reads nor the presence of the owner action apply a sanction. */
const RELEASE_ACTIONS=[
  'unban','owner_unblock_account','owner_unblock_email','owner_unified_release_all_v1',
  'owner_multikonta_v2_release','ip_policy_exception_approved','aio_strict_v4_release',
  'v6_owner_release'
];
const releaseTables=['aio_strict_ip_holds_v4','aio_ip_policy_holds','aio_ip_policy_holds_v8',
  'aio_v6_blocks','aio_security_shared_holds','aio_security_paid_holds'];
const extraTables=[...releaseTables,'aio_multikonta_reviews_v2','aio_security_shared_allow',
  'aio_access_approval_requests','aio_support_intents'];
const mandatory=['community_profiles','community_auth','community_moderation_log',
  'community_user_ips','aio_email_verifications','aio_vip_grants','aio_access_account_grants'];
const q=s=>"'"+s+"'";
const GENERIC_LOCALS=['administrator','autorzy','biuro','billing','contact','default','developer',
  'dokumenty','example','faktury','feedback','hello','infolinia','kontakt','newsletter','noreply',
  'notification','obsluga','official','office','pomoc','postmaster','privacy','recepcja','serwis',
  'service','sklep','support','techniczny','webmaster','zespol'];
const local=e=>`substr(${e},1,instr(${e},'@')-1)`;
const domain=e=>`substr(${e},instr(${e},'@')+1)`;
const meaningfulLocal=e=>`length(${local(e)}) BETWEEN 6 AND 55 AND ${local(e)} GLOB '*[a-z]*'
  AND ${local(e)} NOT GLOB '*[^a-z0-9._-]*'
  AND replace(replace(replace(${local(e)},'.',''),'-',''),'_','') NOT IN (${GENERIC_LOCALS.map(q).join(',')})`;
const gmail=e=>`CASE WHEN ${domain(e)} IN ('gmail.com','googlemail.com')
  THEN replace(substr(${local(e)}||'+',1,instr(${local(e)}||'+','+')-1),'.','') END`;
const dated=(t,x)=>`datetime(${t})>datetime(${x})`;
const manual=(p,s)=>`EXISTS(SELECT 1 FROM community_moderation_log m
  WHERE (m.target_user_id=${p}.id OR (m.target_type='user' AND m.target_id=${p}.id))
    AND m.actor_id=${s}.owner AND
    (m.action IN (${RELEASE_ACTIONS.map(q).join(',')}) OR m.action LIKE '%owner%releas%' OR m.action LIKE '%owner%unblock%'))`;
const activeProtected=(tables,p,s)=>[
  `EXISTS(SELECT 1 FROM aio_vip_grants v WHERE v.user_id=${p}.id AND v.status='active' AND ${dated('v.expires_at',s+'.at')})`,
  `EXISTS(SELECT 1 FROM aio_access_account_grants g WHERE g.user_id=${p}.id AND ${dated('g.expires_at',s+'.at')})`,
  manual(p,s),
  ...releaseTables.filter(t=>tables.has(t)).map(t=>`EXISTS(SELECT 1 FROM ${t} h
    WHERE h.user_id=${p}.id AND h.released_at IS NOT NULL AND h.released_by IN (${s}.owner,'AIO_V42_OWNER'))`),
  ...(tables.has('aio_multikonta_reviews_v2')?[`EXISTS(SELECT 1 FROM aio_multikonta_reviews_v2 r WHERE r.user_id=${p}.id AND r.status='released' AND r.reviewed_by=${s}.owner)`]:[]),
  ...(tables.has('aio_security_shared_allow')?[`EXISTS(SELECT 1 FROM aio_security_shared_allow a WHERE a.user_id=${p}.id AND ${dated('a.expires_at',s+'.at')})`]:[]),
  ...(tables.has('aio_access_approval_requests')?[`EXISTS(SELECT 1 FROM aio_access_approval_requests a WHERE a.user_id=${p}.id AND a.status='pending')`]:[]),
  ...(tables.has('aio_support_intents')?[`EXISTS(SELECT 1 FROM aio_support_intents a WHERE a.user_id=${p}.id AND a.status IN ('started','reported'))`]:[])
].join(' OR ');
export async function auditTables(db){
  const found=await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const names=new Set((found.results||[]).map(r=>r.name));
  if(!mandatory.every(x=>names.has(x)))throw new Error('Missing audit safeguards');
  return new Set(extraTables.filter(x=>names.has(x)));
}
function ctes(tables,targeted){
  return `WITH settings(owner,at,cursor,peer_id,page_size) AS (VALUES(?,?,?,?,?)),
  roster AS (
    SELECT p.id,p.display_name,p.created_at,p.banned_by,p.banned_until,
      lower(trim(COALESCE(a.email,''))) AS email, v.verified_at
    FROM community_profiles p CROSS JOIN settings s
    LEFT JOIN community_auth a ON a.user_id=p.id
    LEFT JOIN aio_email_verifications v ON v.user_id=p.id
    WHERE p.role='user' AND p.id<>s.owner
  ),
  pages AS (
    SELECT a.* FROM roster a CROSS JOIN settings s
    WHERE a.id ${targeted?'=':'>'} s.cursor
    ORDER BY a.id ASC LIMIT (SELECT page_size FROM settings)
  ),
  emails AS (
    SELECT a.id,i.id peer_id,
      CASE WHEN a.verified_at IS NOT NULL AND i.verified_at IS NOT NULL
        AND length(${gmail('a.email')}) BETWEEN 2 AND 40 AND ${gmail('a.email')} NOT GLOB '*[^a-z0-9]*'
        AND ${gmail('a.email')}=${gmail('i.email')} THEN 1 ELSE 0 END verified_gmail,
      CASE WHEN ${domain('a.email')} IN ('o2.pl','go2.pl') AND ${domain('i.email')} IN ('o2.pl','go2.pl')
        AND ${domain('a.email')}<>${domain('i.email')} AND ${local('a.email')}=${local('i.email')}
        AND length(${local('a.email')})>=3 THEN 1 ELSE 0 END matching_o2,
      CASE WHEN ${meaningfulLocal('a.email')} AND ${local('a.email')}=${local('i.email')}
        AND ${domain('a.email')} GLOB '*.*' AND ${domain('i.email')} GLOB '*.*'
        AND ${domain('a.email')}<>${domain('i.email')}
        AND NOT (${domain('a.email')} IN ('gmail.com','googlemail.com') AND ${domain('i.email')} IN ('gmail.com','googlemail.com'))
        AND NOT (${domain('a.email')} IN ('o2.pl','go2.pl') AND ${domain('i.email')} IN ('o2.pl','go2.pl'))
        THEN 1 ELSE 0 END unrelated_local
    FROM pages a JOIN roster i ON
      (datetime(i.created_at)<datetime(a.created_at) OR (datetime(i.created_at)=datetime(a.created_at) AND i.id<a.id))
    CROSS JOIN settings s WHERE s.peer_id='' OR i.id=s.peer_id
  ),
  networks AS (
    SELECT a.id,y.user_id peer_id,MAX(CASE
      WHEN datetime(x.last_seen_at) BETWEEN datetime(s.at,'-180 days') AND datetime(s.at)
       AND datetime(y.last_seen_at) BETWEEN datetime(s.at,'-180 days') AND datetime(s.at)
       AND ABS(julianday(x.last_seen_at)-julianday(y.last_seen_at))<=90 THEN 1 ELSE 0 END) recent_ip
    FROM pages a JOIN community_user_ips x ON x.user_id=a.id
    JOIN community_user_ips y ON y.ip_address=x.ip_address AND y.user_id<>x.user_id
    JOIN roster i ON i.id=y.user_id
      AND (datetime(i.created_at)<datetime(a.created_at) OR (datetime(i.created_at)=datetime(a.created_at) AND i.id<a.id))
    CROSS JOIN settings s
    WHERE length(x.ip_address) BETWEEN 7 AND 45 AND (s.peer_id='' OR i.id=s.peer_id)
    GROUP BY a.id,y.user_id
  ),
  signals AS (
    SELECT id,peer_id,MAX(verified_gmail) verified_gmail,MAX(matching_o2) matching_o2,
      MAX(unrelated_local) unrelated_local,MAX(exact_ip) exact_ip,MAX(recent_ip) recent_ip FROM (
      SELECT id,peer_id,verified_gmail,matching_o2,unrelated_local,0 exact_ip,0 recent_ip
      FROM emails WHERE verified_gmail=1 OR matching_o2=1 OR unrelated_local=1
      UNION ALL SELECT id,peer_id,0,0,0,1,recent_ip FROM networks
    ) GROUP BY id,peer_id
  ),
  relevant AS (
    SELECT a.id,a.display_name AS account_name,i.id AS peer_id,i.display_name AS peer_name,
      x.verified_gmail,x.matching_o2,x.unrelated_local,x.exact_ip,x.recent_ip,
      CASE WHEN ${activeProtected(tables,'a','s')} THEN 1 ELSE 0 END protected,
      CASE WHEN ${dated('a.banned_until','s.at')} THEN 1 ELSE 0 END already_blocked,
      CASE WHEN i.banned_by=s.owner AND ${dated('i.banned_until','s.at')} THEN 1 ELSE 0 END peer_owner_blocked
    FROM signals x JOIN roster a ON a.id=x.id JOIN roster i ON i.id=x.peer_id CROSS JOIN settings s
  ),
  ranked AS (
    SELECT *,ROW_NUMBER() OVER(PARTITION BY id ORDER BY
      (peer_owner_blocked AND ((verified_gmail AND recent_ip) OR matching_o2)) DESC,
      (CASE WHEN verified_gmail AND recent_ip THEN 40
        WHEN matching_o2 AND exact_ip THEN 35 WHEN verified_gmail THEN 30
        WHEN unrelated_local AND exact_ip THEN 25 WHEN matching_o2 THEN 22
        WHEN exact_ip THEN 12 WHEN unrelated_local THEN 6 ELSE 0 END) DESC,
      peer_owner_blocked DESC,peer_id ASC) AS rank
    FROM relevant
  )`;
}
export function auditPageSql(tables){
  return ctes(tables,false)+` SELECT p.id,r.account_name,r.peer_id,r.peer_name,r.verified_gmail,r.matching_o2,r.unrelated_local,r.exact_ip,r.recent_ip,
    r.protected,r.already_blocked,r.peer_owner_blocked
    FROM pages p LEFT JOIN ranked r ON r.id=p.id AND r.rank=1 ORDER BY p.id ASC`;
}
export function auditGuardSql(tables){
  return ctes(tables,true)+` SELECT CASE WHEN EXISTS(
    SELECT 1 FROM ranked WHERE ((verified_gmail=1 AND recent_ip=1) OR matching_o2=1)
      AND peer_owner_blocked=1 AND protected=0 AND already_blocked=0
  ) THEN 1 ELSE json_extract('AIO_ACCOUNT_AUDIT_GUARD_DENIED','$') END AS safe`;
}
export function auditCandidate(row){
  if(!row.peer_id)return null;
  const evidence=[];
  if(row.verified_gmail)evidence.push('Ta sama skrzynka Gmail; oba adresy potwierdzone.');
  if(row.matching_o2)evidence.push('Ten sam login w o2.pl i go2.pl; możliwy alias, nie dowód.');
  if(row.unrelated_local)evidence.push('Identyczny pełny login e-mail w różnych domenach; tylko wskazówka do sprawdzenia.');
  if(row.exact_ip)evidence.push(row.recent_ip?'Wspólny pełny adres IP w niedawnej historii.':'Wspólny pełny adres IP w starszej historii.');
  return {id:row.id,name:row.account_name,peer_id:row.peer_id,peer_name:row.peer_name,evidence,
    protected:Boolean(row.protected),already_blocked:Boolean(row.already_blocked),peer_owner_blocked:Boolean(row.peer_owner_blocked),
    can_block:Boolean(((row.verified_gmail&&row.recent_ip)||row.matching_o2)&&row.peer_owner_blocked&&!row.protected&&!row.already_blocked)};
}
