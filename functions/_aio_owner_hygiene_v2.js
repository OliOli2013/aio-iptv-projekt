/* AIO owner maintenance. No eligibility based on a shared address, name or address domain.
 * Recheck the entire predicate in the deletion transaction. Missing tables fail closed. */
const protectedTables=[
 ['community_posts','author_id'],['community_comments','author_id'],['community_chat_messages','author_id'],
 ['community_reactions','user_id'],['community_subscriptions','user_id'],['aio_list_submissions','user_id'],
 ['aio_list_inbox','sender_id'],['aio_access_events','user_id'],['aio_post_link_handoffs','user_id'],
 ['aio_owner_downloads','user_id'],['aio_vip_grants','user_id'],['aio_access_account_grants','user_id'],
 ['aio_access_approval_requests','user_id'],['aio_support_intents','user_id'],['community_reports','reporter_id','reviewed_by'],
 ['community_moderation_log','actor_id','target_user_id','target_id'],['aio_owner_messages','sender_user_id','recipient_user_id'],
 ['community_password_reset_requests','user_id'],['aio_appeal_sessions_v2','user_id'],
 ['aio_related_account_review_v1','user_id'],['aio_account_similarity_reviews_v1','user_a','user_b'],
 ['aio_strict_ip_holds_v4','user_id','primary_user_id'],['aio_security_shared_holds','user_id','peer_user_id'],
 ['aio_security_paid_holds','user_id'],['aio_ip_policy_holds_v8','user_id'],['aio_v6_blocks','user_id'],
 ['aio_connect_votes_v1','user_id'],['aio_connect_state_v1','user_id'],['aio_connect_reports_v1','user_id'],
 ['aio_access_free_events','user_id'],['community_ip_blocks','target_user_id','created_by']
];
// Keep the nested transaction guard within the SQLite expression depth budget.
// All checks still run inside the same atomic batch, including the final recheck.
function allOf(terms){
 if(terms.length===1)return terms[0];
 const mid=Math.floor(terms.length/2);
 return '('+allOf(terms.slice(0,mid))+' AND '+allOf(terms.slice(mid))+')';
}
const exclude='AND '+allOf(protectedTables.map(([name,...cols])=>
 'NOT EXISTS(SELECT 1 FROM '+name+' x WHERE '+cols.map(c=>'x.'+c+'=p.id').join(' OR ')+')'));
export const cohorts=['empty','pending','recent'];
export function accountSql(mode,one=false,hasSocial=true){
 // Social sign-in creates its table lazily. A change of schema invalidates the guard.
 const social=hasSocial?'AND NOT EXISTS(SELECT 1 FROM aio_social_identities_v1 x WHERE x.user_id=p.id)':
   "AND NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name='aio_social_identities_v1' COLLATE NOCASE)";
 if(!cohorts.includes(mode))throw new Error('scope');
 const empty=mode==='empty';
 const gate=empty?`
   AND datetime(p.created_at)<datetime('now','-30 days')
   AND (v.user_id IS NULL OR v.verified_at IS NOT NULL)
   AND a.last_login_at IS NULL
   AND (p.updated_at IS NULL OR datetime(p.updated_at)<=datetime(p.created_at,'+1 minute'))
   AND NOT EXISTS(SELECT 1 FROM community_sessions s WHERE s.user_id=p.id AND datetime(s.expires_at)>datetime('now'))
   AND (SELECT coalesce(sum(u.event_count),0) FROM community_user_ips u WHERE u.user_id=p.id)<=1
   AND NOT EXISTS(SELECT 1 FROM community_user_ips u WHERE u.user_id=p.id AND
    (datetime(u.last_seen_at) IS NULL OR datetime(u.last_seen_at)>datetime(p.created_at,'+1 minute')))
   AND NOT EXISTS(SELECT 1 FROM aio_security_journal j WHERE j.user_id=p.id AND j.event<>'register_ok')`:`
   ${mode==='recent'?"AND datetime('now')<datetime('2026-12-19') AND datetime(p.created_at)<datetime('2026-12-18')":''}
   AND v.user_id IS NOT NULL AND v.verified_at IS NULL AND datetime(v.sent_at) IS NOT NULL
   AND datetime(p.created_at) IS NOT NULL
   AND max(datetime(v.sent_at),datetime(p.created_at)) ${mode==='recent'?'>=':'<'} datetime('now','-7 days')
   AND NOT EXISTS(SELECT 1 FROM aio_security_journal j WHERE j.user_id=p.id AND j.event NOT IN ('register_ok','login_ok','login_failed','logout'))`;
 return `SELECT p.id,p.display_name,p.created_at,p.updated_at,v.verified_at,v.sent_at,
    a.last_login_at, r.verdict,(SELECT count(*) FROM community_sessions s WHERE s.user_id=p.id AND datetime(s.expires_at)>datetime('now')) AS live
    FROM community_profiles p JOIN community_auth a ON a.user_id=p.id
    LEFT JOIN aio_email_verifications v ON v.user_id=p.id
    LEFT JOIN aio_vpn_guard_reviews_v1 r ON r.user_id=p.id
    WHERE p.role='user' AND p.id<>? AND p.banned_until IS NULL AND coalesce(p.trusted,0)=0
    ${one?'AND p.id=?':''}
    AND trim((coalesce(p.avatar_key,'')||coalesce(p.avatar_url,'')||coalesce(p.bio,''))||(
     coalesce(p.tuner_model,'')||coalesce(p.system_name,'')||coalesce(p.system_version,'')||coalesce(p.python_version,'')))=''
    AND NOT EXISTS(SELECT 1 FROM aio_multikonta_reviews_v2 x WHERE (x.user_id=p.id OR x.peer_user_id=p.id) AND x.status IN ('pending','released'))
    ${gate} ${social} ${exclude}`;
}
export const risk=['vpn','proxy','tor','relay'];
export const sessionsSql=`SELECT s.token_hash,s.user_id,s.created_at,s.ip_address,p.display_name,r.verdict AS history,
   (SELECT n.verdict FROM aio_session_network_checks_v1 n WHERE n.session_hash=s.token_hash
    AND n.expires_ms>unixepoch('now')*1000 ORDER BY n.checked_at DESC LIMIT 1) AS current_kind
 FROM community_sessions s JOIN community_profiles p ON p.id=s.user_id
 LEFT JOIN aio_vpn_guard_reviews_v1 r ON r.user_id=s.user_id
 WHERE p.role='user' AND s.user_id<>? AND datetime(s.expires_at)>datetime('now')
 ORDER BY s.user_id,s.token_hash LIMIT 1501`;
export function sessionSignals(row,cached){
 const active=row.current_kind||cached?.kind||'unknown';
 return {active,confirmed:risk.includes(active),flagged:risk.includes(row.history)};
}
export function archiveReason(mode,row){
 const base={empty:'Puste konto ponad 30 dni',pending:'Niepotwierdzone po 7 dniach',recent:'Niepotwierdzone przed upływem 7 dni'}[mode];
 const status=row.verified_at?'potwierdzone':mode==='empty'?'starsza rejestracja':'brak potwierdzenia';
 const verdict=['clean','mobile','datacenter',...risk].includes(row.verdict)?row.verdict:'unknown';
 return base+' • rejestracja '+String(row.created_at).slice(0,10)+' • '+status+' • sieć '+verdict;
}
