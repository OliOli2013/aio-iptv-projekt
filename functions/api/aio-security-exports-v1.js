import {journalIdentity} from '../_aio_audit_identity.js';
/* AIO Security Exports V1 — owner-only, bounded, read-only D1 exports.
 * No raw IP, email, password, session token or provider API key is exported.
 * Missing source -> explicit error (never silently treated as empty).
 */
import {requireAdmin} from '../_community.js';

const PAGE_SIZE=400;
const MAX_PAGES=100;
// AIO_EXPORT_CONSISTENCY_V2: distinguish an actual event cutoff from a reference
// time used in a live query. None of these exports is a transactional snapshot.
const BOUNDED_EVENTS=new Set(['security-events','activity-comparison','anti-abuse-correlation']);
const JOURNAL_ORDER=' ORDER BY j.created_at DESC,j.id DESC';
const UTC_ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const JOURNAL_ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validIso=s=>typeof s==='string'&&UTC_ISO.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
export function parseJournalCursor(raw,stamp){
  if(typeof raw!=='string'||raw.length>180)return null;
  try{
    const v=JSON.parse(raw);
    if(!Array.isArray(v)||v.length!==3||!validIso(v[0])||v[0]>stamp||typeof v[1]!=='string'||!JOURNAL_ID.test(v[1])||!Number.isSafeInteger(v[2])||v[2]<0)return null;
    return {at:v[0],id:v[1],ceiling:v[2]};
  }catch{return null;}
}
export function journalPageQuery(sql,stamp,ceiling,cursor){
  if(!sql.endsWith(JOURNAL_ORDER)||!Number.isSafeInteger(ceiling)||ceiling<0)throw Error('Invalid journal pagination');
  const base=sql.slice(0,-JOURNAL_ORDER.length)+' AND j.rowid<=?';
  const args=[stamp,ceiling];
  if(cursor)args.push(cursor.at,cursor.id);
  return {sql:base+(cursor?' AND (j.created_at,j.id)<(?,?)':'')+JOURNAL_ORDER+' LIMIT ?',args:[...args,PAGE_SIZE+1]};
}
const COMMON={'cache-control':'private, no-store','vary':'Cookie','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow'};
const respond=(body,code=200,headers={})=>new Response(body,{status:code,headers:{...COMMON,...headers}});
const json=(data,code=200)=>respond(JSON.stringify(data),code,{'content-type':'application/json; charset=utf-8'});
const formulaSafe=v=>{
  const s=String(v??'').replace(/\u0000/g,'');
  // Guard against spreadsheet formula injection, including leading CR/LF/TAB.
  return /^[\s\uFEFF]*[=+@\-]/u.test(s)?"'"+s:s;
};
export const csvCell=v=>'"'+formulaSafe(v).replace(/"/g,'""')+'"';
export const toCsv=(columns,rows)=>'\ufeff'+[columns,...rows.map(r=>columns.map(c=>r[c]??'').map(csvCell))].map(r=>r.join(',')).join('\r\n')+'\r\n';

// Every query is fixed and has an explicit allowlist of columns.
export const SOURCES={
 'vpn-config':{
   title:'VPN Guard — stan konfiguracji (bez sekretów)',group:'VPN Guard',
   columns:['generated_at','mode','provider_ready','hmac_ready','configured','daily_budget'],
   sql:`SELECT ? generated_at,? mode,? provider_ready,? hmac_ready,
     ? configured,? daily_budget`,
   params:(now,env)=>{
     const key=String(env.AIO_VPN_GUARD_API_KEY||'').trim();
     const hash=String(env.AIO_VPN_GUARD_HMAC_SECRET||env.AIO_MULTIKONTA_HMAC_SECRET||'').trim();
     const mode=String(env.AIO_VPN_GUARD_MODE||'monitor').toLowerCase()==='enforce'?'enforce':'monitor';
     const max=Number(env.AIO_VPN_GUARD_DAILY_BUDGET||400);
     const limit=Number.isFinite(max)?Math.max(20,Math.min(900,Math.floor(max))):400;
     return [now,mode,key.length>=12?1:0,hash.length>=32?1:0,
       key.length>=12&&hash.length>=32?1:0,limit];
   }},
 'core-state':{
   title:'Security Core — liczniki blokad i limity',group:'Bezpieczeństwo Core',
   columns:['generated_at','blocked_profiles','strict_v4','ip_v8','v6','restricted_unique','public_aio_panel_ipk'],
   sql:`SELECT ? generated_at,
     (SELECT COUNT(*) FROM community_profiles WHERE banned_until>?) blocked_profiles,
     (SELECT COUNT(DISTINCT user_id) FROM aio_strict_ip_holds_v4 WHERE status='active') strict_v4,
     (SELECT COUNT(DISTINCT user_id) FROM aio_ip_policy_holds_v8 WHERE status='active') ip_v8,
     (SELECT COUNT(DISTINCT user_id) FROM aio_v6_blocks WHERE status='active' AND expires_at>?) v6,
     (SELECT COUNT(*) FROM (SELECT id AS user_id FROM community_profiles WHERE banned_until>?
       UNION SELECT user_id FROM aio_strict_ip_holds_v4 WHERE status='active'
       UNION SELECT user_id FROM aio_ip_policy_holds_v8 WHERE status='active'
       UNION SELECT user_id FROM aio_v6_blocks WHERE status='active' AND expires_at>?
       UNION SELECT user_id FROM aio_security_shared_holds WHERE status='active' AND expires_at>?
       UNION SELECT user_id FROM aio_security_paid_holds WHERE status='active' AND expires_at>?)) restricted_unique,
     1 public_aio_panel_ipk`,
   params:now=>[now,now,now,now,now,now,now]},
 'vpn-reviews':{
   title:'VPN Guard — wyniki skanów kont',group:'VPN Guard',
   columns:['user_id','account','kind','flags','service','samples','checked_at','reviewed_at','reviewed_by','profile_blocked'],
   sql:`SELECT r.user_id,COALESCE(p.display_name,'Brak powiązania') account,
     r.verdict kind,r.flags,r.service,r.samples,r.checked_at,r.reviewed_at,r.reviewed_by,
     CASE WHEN datetime(p.banned_until)>datetime(?) THEN 1 ELSE 0 END profile_blocked
     FROM aio_vpn_guard_reviews_v1 r LEFT JOIN community_profiles p ON p.id=r.user_id
     ORDER BY r.checked_at DESC,r.user_id DESC`,params:now=>[now]},
 'vpn-signups':{
   title:'VPN Guard — wykryte podejrzane rejestracje (30 dni)',group:'VPN Guard',
   columns:['id','kind','decision','created_at'],
   sql:`SELECT id,kind,decision,created_at FROM aio_vpn_guard_signups_v1
     ORDER BY created_at DESC,id DESC`},
 'vpn-budget':{
   title:'VPN Guard — zużycie budżetu API',group:'VPN Guard',
   columns:['day','used'],
   sql:`SELECT day,used FROM aio_vpn_guard_budget_v1 ORDER BY day DESC`},
 'vpn-cache':{
   title:'VPN Guard — anonimowa klasyfikacja IP (cache)',group:'VPN Guard',
   columns:['kind','flags','service','checked_at','expires_ms'],
   sql:`SELECT verdict kind,flags,service,checked_at,expires_ms FROM aio_vpn_guard_cache_v1
     ORDER BY checked_at DESC,ip_key DESC`},
 'profile-bans':{
   title:'Aktywne blokady profili',group:'Blokady',
   columns:['user_id','account','role','ban_reason','banned_until','updated_at'],
   sql:`SELECT id user_id,display_name account,role,ban_reason,banned_until,updated_at
     FROM community_profiles WHERE banned_until>? ORDER BY banned_until DESC,id DESC`,params:(now)=>[now]},
 'strict-v4':{
   title:'Multikonta Strict V4 — pełna historia',group:'Blokady',
   columns:['user_id','account','primary_user_id','status','reason','created_at'],
   sql:`SELECT h.user_id,COALESCE(p.display_name,'Brak powiązania') account,h.primary_user_id,
     h.status,h.reason,h.created_at
     FROM aio_strict_ip_holds_v4 h LEFT JOIN community_profiles p ON p.id=h.user_id
     ORDER BY h.created_at DESC,h.user_id DESC`},
 'ip-v8':{
   title:'IP Policy V8/V10 — blokady i zwolnienia',group:'Blokady',
   columns:['user_id','account','status','reason','created_at','released_at','released_by'],
   sql:`SELECT h.user_id,COALESCE(p.display_name,'Brak powiązania') account,h.status,h.reason,
     h.created_at,h.released_at,h.released_by
     FROM aio_ip_policy_holds_v8 h LEFT JOIN community_profiles p ON p.id=h.user_id
     ORDER BY h.created_at DESC,h.user_id DESC`},
 'ip-denials':{
   title:'IP Policy V10 — próby dodatkowych kont',group:'Blokady',
   columns:['kind','attempts','first_at','last_at','reviewed_at','activity_after_review','last_account'],
   sql:`SELECT d.kind,d.attempts,d.first_at,d.last_at,d.reviewed_at,
     CASE WHEN d.reviewed_at IS NOT NULL AND d.last_at>d.reviewed_at THEN 1 ELSE 0 END activity_after_review,
     COALESCE(p.display_name,'—') last_account
     FROM aio_ip_policy_denials_v10 d LEFT JOIN community_profiles p ON p.id=d.last_user_id
     ORDER BY d.last_at DESC,d.kind DESC`},
 'v6':{
   title:'Security V6 — blokady i historia',group:'Blokady',
   columns:['user_id','account','origin','status','reason','created_at','expires_at','reviewed_at','released_at'],
   sql:`SELECT b.user_id,COALESCE(p.display_name,'Brak powiązania') account,
     b.origin,b.status,b.reason,b.created_at,b.expires_at,b.reviewed_at,b.released_at
     FROM aio_v6_blocks b LEFT JOIN community_profiles p ON p.id=b.user_id
     ORDER BY b.created_at DESC,b.user_id DESC`},
 'multikonta':{
   title:'Multikonta V2 — ręczne weryfikacje',group:'Weryfikacja',
   columns:['user_id','account','peer_user_id','peer_account','risk_score','indicators','status','created_at','reviewed_at'],
   sql:`SELECT r.user_id,COALESCE(p.display_name,'Brak powiązania') account,
     r.peer_user_id,COALESCE(peer.display_name,'—') peer_account,r.risk_score,
     r.indicators,r.status,r.created_at,r.reviewed_at
     FROM aio_multikonta_reviews_v2 r LEFT JOIN community_profiles p ON p.id=r.user_id
     LEFT JOIN community_profiles peer ON peer.id=r.peer_user_id
     ORDER BY r.created_at DESC,r.user_id DESC`},
 'shield-incidents':{
   title:'Shield — anonimowe incydenty',group:'Monitorowanie',
   columns:['id','network_short','created_at','blocked_until','hits_10s','hits_60s','reviewed_at'],
   sql:`SELECT id,substr(fingerprint,1,12) network_short,created_at,blocked_until,
     hits_10s,hits_60s,reviewed_at
     FROM aio_anon_shield_incidents ORDER BY created_at DESC,id DESC`},
 'distributed-incidents':{
   title:'Shield — rozproszone fale anonimowe',group:'Monitorowanie',
   columns:['id','created_at','requests','networks','window_seconds','reviewed_at'],
   sql:`SELECT id,created_at,requests,networks,window_seconds,reviewed_at
     FROM aio_distributed_file_incidents_v1 ORDER BY created_at DESC,id DESC`},
 'intelligence-cases':{
   title:'Security Intelligence — sprawy z ostatniego raportu',group:'Weryfikacja',
   columns:['checked_at','key','kind','severity','user_count','at','detail','users','reviewed_at'],
   sql:`SELECT r.checked_at,json_extract(j.value,'$.key') key,json_extract(j.value,'$.kind') kind,
     json_extract(j.value,'$.severity') severity,json_extract(j.value,'$.user_count') user_count,
     json_extract(j.value,'$.at') at,json_extract(j.value,'$.detail') detail,
     json_extract(j.value,'$.users') users,s.reviewed_at
     FROM aio_security_intelligence_report_v1 r,json_each(r.payload,'$.cases') j
     LEFT JOIN aio_security_intelligence_seen_v1 s ON s.case_key=json_extract(j.value,'$.key')
     WHERE r.id=1 ORDER BY key`},
 'activity-comparison':{
   title:'Aktywność 7 / 14 / 30 dni — według rodzaju zdarzenia',group:'Monitorowanie',
   columns:['event','last_7d','previous_7d','last_14d','last_30d'],
   sql:`SELECT event,SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) last_7d,
     SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END) previous_7d,
     SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) last_14d,COUNT(*) last_30d
     FROM aio_security_journal WHERE created_at>=? AND created_at<=? GROUP BY event ORDER BY event`,
   params:now=>{const before=d=>new Date(Date.parse(now)-d*86400000).toISOString();return [before(7),before(14),before(7),before(14),before(30),now];}},
 'anti-abuse-correlation':{
   title:'Anti-Abuse V2 — powiązania odmów z blokadami profili',group:'Weryfikacja',
   columns:['peer_user_id','account','attempts','first_at','last_at','networks','profile_blocked'],
   sql:`WITH candidates AS (SELECT substr(detail,6,36) peer_user_id,created_at,ip_fingerprint
     FROM aio_security_journal WHERE event='anti_abuse_signup_denied_v2' AND created_at>=? AND created_at<=?
       AND substr(detail,1,5)='peer:' AND (substr(detail,42) IN (';event:registered_browser',';event:verified_mailbox',
         ';event:o2_alias_registration',';event:owner_ban_account_history')
         OR (substr(detail,42) LIKE ';event:_%;evidence:_%'))),
     e AS (SELECT peer_user_id,created_at,ip_fingerprint FROM candidates
       WHERE peer_user_id LIKE '________-____-____-____-____________'
       AND length(replace(peer_user_id,'-',''))=32 AND peer_user_id NOT GLOB '*[^0-9a-fA-F-]*')
     SELECT e.peer_user_id,COALESCE(p.display_name,'Brak powiązania') account,COUNT(*) attempts,MIN(e.created_at) first_at,
       MAX(e.created_at) last_at,COUNT(DISTINCT e.ip_fingerprint) networks,
       CASE WHEN datetime(p.banned_until)>datetime(?) THEN 1 ELSE 0 END profile_blocked
     FROM e LEFT JOIN community_profiles p ON p.id=e.peer_user_id GROUP BY e.peer_user_id ORDER BY last_at DESC,e.peer_user_id`,
   params:now=>[new Date(Date.parse(now)-30*86400000).toISOString(),now,now]},
 'security-events':{
   title:'Dziennik zdarzeń bezpieczeństwa',group:'Monitorowanie',
   columns:['id','created_at','event','user_id','account','device','network_short','detail'],
   sql:`SELECT j.id,j.created_at,j.event,j.user_id,
     ${journalIdentity} account,j.device,
     substr(j.ip_fingerprint,1,10) network_short,substr(j.detail,1,500) detail
     FROM aio_security_journal j LEFT JOIN community_profiles p ON p.id=j.user_id
     WHERE j.created_at<=? ORDER BY j.created_at DESC,j.id DESC`,params:now=>[now]}
};

export function getSourceManifest(){return Object.entries(SOURCES).map(([key,x])=>({kind:key,title:x.title,group:x.group}));}
export async function onRequestGet({request,env}){
 try{
  await requireAdmin(request,env,true);
  const u=new URL(request.url),format=u.searchParams.get('format')||'json',kind=u.searchParams.get('kind')||'';
  if(kind==='list')return json({ok:true,version:'AIO_SECURITY_EXPORTS_V1',sources:getSourceManifest(),page_size:PAGE_SIZE});
  if(!Object.hasOwn(SOURCES,kind)||!['json','csv'].includes(format))return json({ok:false,error:'Nieznany typ eksportu lub format.'},400);
  const raw=u.searchParams.get('page')||'1';
  if(!/^\d{1,3}$/.test(raw))return json({ok:false,error:'Niepoprawna strona.'},400);
  const page=Number(raw);
  if(!Number.isSafeInteger(page)||page<1||page>MAX_PAGES)return json({ok:false,error:'Zakres stron 1–100.'},400);
  const source=SOURCES[kind],db=env.COMMUNITY_DB;
  if(!db?.prepare)return json({ok:false,error:'Baza D1 jest niedostępna.'},503);
  const generated=new Date().toISOString(),bounded=BOUNDED_EVENTS.has(kind);
  const requestedCutoff=u.searchParams.get('cutoff'),reference=u.searchParams.get('reference_at');
  const requested=reference??requestedCutoff;
  if((reference!==null&&requestedCutoff!==null&&reference!==requestedCutoff)||
     (requested!==null&&(!validIso(requested)||requested>generated||Date.parse(generated)-Date.parse(requested)>3600000)))return json({ok:false,error:'Niepoprawny czas odniesienia eksportu.'},400);
  const stamp=requested??generated,cutoff=bounded?stamp:null;
  const journal=kind==='security-events',rawCursor=u.searchParams.get('cursor');
  const cursor=rawCursor===null?null:parseJournalCursor(rawCursor,stamp);
  if((!journal&&rawCursor!==null)||(journal&&((page===1&&rawCursor!==null)||(page>1&&(!cursor||requested===null)))))return json({ok:false,error:'Niepoprawny lub brakujący kursor dziennika. Rozpocznij eksport od strony 1.'},400);
  const args=source.params?source.params(stamp,env):[];
  let all,ceiling=null;
  try{
    if(journal){
      // Freeze the insertion high-water mark, not a transaction: new ordinary
      // rowids are excluded even when their timestamp is backdated. Deletion or
      // rowid reuse and changes in joined profiles remain possible.
      ceiling=cursor?cursor.ceiling:Number((await db.prepare('SELECT COALESCE(MAX(rowid),0) AS n FROM aio_security_journal').first())?.n);
      const q=journalPageQuery(source.sql,stamp,ceiling,cursor);
      all=await db.prepare(q.sql).bind(...q.args).all();
    }else{
      all=await db.prepare(source.sql+' LIMIT ? OFFSET ?').bind(...args,PAGE_SIZE+1,(page-1)*PAGE_SIZE).all();
    }
  }catch(e){
    console.error('[AIO Security Exports V1] '+kind,String(e?.message||e).slice(0,140));
    return json({ok:false,error:'Źródło '+kind+' jest niedostępne lub ma niezgodny schemat. Nie wyeksportowano pustego raportu.'},503);
  }
  if(!Array.isArray(all?.results))return json({ok:false,error:'Niekompletna odpowiedź D1.'},503);
  const rows=all.results,more=rows.length>PAGE_SIZE,part=rows.slice(0,PAGE_SIZE);
  let nextCursor=null;
  if(journal&&more){
    const last=part[part.length-1];nextCursor=JSON.stringify([last.created_at,last.id,ceiling]);
    if(!parseJournalCursor(nextCursor,stamp))return json({ok:false,error:'Niepoprawne klucze dziennika. Eksport przerwany.'},503);
  }
  const snapshotType=journal?'keyset; rowid and event-time bounded; live joined profiles':bounded?'event-time bounded; live non-transactional':'live non-transactional';
  if(format==='csv')return respond(toCsv(source.columns,part),200,{
    'content-type':'text/csv; charset=utf-8',
    'content-disposition':`attachment; filename="AIO-${kind}-${stamp.slice(0,10)}-p${page}.csv"`,
    'x-aio-has-more':String(more),'x-aio-rows':String(part.length),'x-aio-reference-at':stamp,
    'x-aio-snapshot-complete':'false','x-aio-pagination':journal?'keyset':'offset',
    ...(cutoff?{'x-aio-cutoff':cutoff}:{}),...(nextCursor?{'x-aio-next-cursor':nextCursor}:{})});
  return json({ok:true,version:'AIO_SECURITY_EXPORTS_V1',kind,title:source.title,
    exported_at:stamp,generated_at:generated,reference_at:stamp,cutoff,snapshot_type:snapshotType,snapshot_complete:false,
    pagination:journal?'keyset':'offset',next_cursor:nextCursor,page,page_size:PAGE_SIZE,rows:part,columns:source.columns,
    has_more:more,partial:more&&page===MAX_PAGES,
    note:'Odczyt nietransakcyjny: zmiany lub usunięcia danych podczas eksportu mogą wpływać na wynik. Wspólny IP nie jest dowodem wspólnej osoby. Brak surowych IP i kluczy API.'});
 }catch(e){
  const s=e?.status===401?401:e?.status===403?403:500;
  return json({ok:false,error:s===500?'Błąd eksportu.':'Dostęp tylko dla zweryfikowanego właściciela.'},s);
 }
}
export async function onRequestPost(){return json({ok:false,error:'Operacje zapisu są wyłączone.'},405);}
