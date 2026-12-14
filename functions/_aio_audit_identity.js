// Render each event independently. Labels must never be used as account keys.
export const journalIdentity=`CASE
  WHEN p.id IS NOT NULL THEN p.display_name
  WHEN instr(COALESCE(j.detail,''),'[AIO:deleted]')>0 OR j.event='account_deleted' THEN 'Konto usunięte'
  WHEN j.user_id IS NOT NULL THEN 'Brak powiązania'
  WHEN instr(COALESCE(j.detail,''),'[AIO:verified-bot]')=1 THEN 'Anonimowy automat'
  WHEN j.event='login_failed' AND lower(j.detail) LIKE '%nieznane konto%' THEN 'Nieznany e-mail'
  WHEN j.event IN ('login_failed','register_ok','login_ok','logout','password_reset_ok','login_review_blocked',
    'login_vpn_restricted','session_vpn_restricted','social_link') THEN 'Brak powiązania'
  ELSE 'Gość anonimowy' END`;
