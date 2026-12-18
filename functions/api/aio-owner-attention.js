import {SESSION_BELL_SQL} from '../_aio_session_controls_v1.js';
/* AIO Owner Attention V1 — read-only, owner-only aggregated pending queue.
 * No payout is marked verified by this endpoint; it does not alter business status.
 */
import {requireAdmin} from '../_community.js';
import {ensureV6} from '../_aio_security_v6.js';
import {ensureIpPolicy,historicalPendingIpSummary} from '../_aio_ip_one_account_v7.js';
import {ensureAnonymousShield} from '../_aio_anon_shield_v1.js';
import {ensureDistributedMonitor} from '../_aio_distributed_monitor_v1.js';

const HEADERS = {
  'content-type':'application/json; charset=utf-8',
  'cache-control':'private, no-store',
  'x-content-type-options':'nosniff',
  'vary':'Cookie'
};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});

// Never accept SQL, links, or identity from the browser. All queries are static.
const DEFINITIONS = [
  {
    id:'session-alerts',title:'Sesje i korzystanie z płatnego dostępu',
    detail:'Zobacz konta z dużą liczbą sesji, częstymi logowaniami lub wydaniami plików z różnych IP.',
    href:'/aio-owner-cleanup-once#alerty',icon:'⛨',priority:'high',sql:SESSION_BELL_SQL
  },
  {
    id:'reported-support', title:'Wpłaty zgłoszone do weryfikacji',
    detail:'Deklaracje użytkowników — sprawdź wpłatę przed zatwierdzeniem.',
    href:'/owner-support-intents.html', icon:'♡', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(reported_at) latest FROM aio_support_intents WHERE status='reported'"
  },
  {
    id:'access-approvals', title:'Zgłoszenia dostępu 7 dni',
    detail:'Wnioski oczekujące na decyzję; samo zgłoszenie nie potwierdza płatności.',
    href:'/owner-hub#panel=approvals', icon:'◷', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_access_approval_requests WHERE status='pending'"
  },
  {
    id:'deletion-requests', title:'Wnioski o usunięcie konta',
    detail:'Wymagają Twojej decyzji również po odczytaniu wiadomości.',
    href:'/owner-hub#panel=inbox', icon:'✉', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_list_inbox WHERE subject='[RODO AIO] Wniosek o usunięcie konta' AND status IN ('new','read')"
  },
  {
    id:'messages', title:'Nowe wiadomości użytkowników',
    detail:'Nieprzeczytane wiadomości ze Skrzynki AIO.',
    href:'/owner-hub#panel=inbox', icon:'✉', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_list_inbox WHERE status='new' AND COALESCE(subject,'')<>'[RODO AIO] Wniosek o usunięcie konta'"
  },
  {
    id:'posts', title:'Posty do zatwierdzenia',
    detail:'Wpisy oczekujące na moderację.',
    href:'/owner-hub#panel=pending', icon:'▤', priority:'normal',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM community_posts WHERE status='pending'"
  },
  {
    id:'reports', title:'Zgłoszenia naruszeń',
    detail:'Otwarte zgłoszenia dotyczące treści lub użytkowników.',
    href:'/owner-hub#panel=reports', icon:'⚑', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM community_reports WHERE status='open'"
  },
  {
    id:'resets', title:'Prośby o reset hasła',
    detail:'Nierozpatrzone prośby o przywrócenie dostępu.',
    href:'/owner-hub#panel=resets', icon:'⚿', priority:'normal',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM community_password_reset_requests WHERE status='pending'"
  },
  {
    id:'lists', title:'Listy kanałów do moderacji',
    detail:'Wnioski o publikację lub aktualizację list ZIP.',
    href:'/aio-list-upload.html#aluAdmin', icon:'▦', priority:'normal',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_list_submissions WHERE status='pending'"
  },
  {
    id:'list-errors', title:'Błędy publikacji list ZIP',
    detail:'Publikacja nie powiodła się — wymaga wyjaśnienia lub ponowienia.',
    href:'/aio-list-upload.html#aluAdmin', icon:'!', priority:'high',
    sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_list_submissions WHERE status='publish_failed'"
  },
  {
    id:'security-holds', title:'Aktywne blokady bezpieczeństwa',
    detail:'Sprawdź ograniczenia pobierania i ewentualne odwołania.',
    href:'/owner-hub#panel=security-journal', icon:'⛨', priority:'normal',
    sql:`SELECT
      (SELECT COUNT(*) FROM aio_security_shared_holds WHERE status='active' AND expires_at>?) +
      (SELECT COUNT(*) FROM aio_security_paid_holds WHERE status='active' AND expires_at>?) AS n,
      (SELECT MAX(created_at) FROM (
        SELECT created_at FROM aio_security_shared_holds WHERE status='active' AND expires_at>?
        UNION ALL SELECT created_at FROM aio_security_paid_holds WHERE status='active' AND expires_at>?
      )) AS latest`, params:now=>[now,now,now,now]
  }
];

DEFINITIONS.push({id:'v6-blocks',title:'Nowe blokady Security V6',
  detail:'Automatyczne lub ręczne blokady wymagające przeglądu.',
  href:'/owner-hub#panel=v6-blocks',icon:'⛨',priority:'high',
  sql:"SELECT COUNT(*) n,MAX(created_at) latest FROM aio_v6_blocks WHERE status='active' AND expires_at>? AND reviewed_at IS NULL",
  params:now=>[now]});
// V8.1 IP-policy holds require explicit owner review. Merely viewing the bell does not acknowledge them.
DEFINITIONS.push({id:'ip-policy-blocks',title:'Nowe blokady — wspólny IP',
  detail:'Blokady V8.1 wymagające przejrzenia. Konta pozostają zablokowane do odrębnej decyzji.',
  href:'/owner-hub#panel=ip-policy-v7',icon:'⛨',priority:'high',
  sql:`SELECT COUNT(*) n,MAX(h.created_at) latest FROM aio_ip_policy_holds_v8 h
    WHERE h.status='active' AND h.user_id <> ? AND NOT EXISTS (
      SELECT 1 FROM aio_ip_policy_hold_reviews_v9 r
      WHERE r.user_id=h.user_id AND r.ip_key=h.ip_key AND r.hold_created_at=h.created_at)`,
  params:(now,ownerId)=>[ownerId]});
// New same-IP registration/login denials are aggregated by network and kind.
DEFINITIONS.push({id:'ip-denials',title:'Odrzucone próby — wiele kont na IP',
  detail:'Zarejestrowane odmowy rejestracji i logowania. Przejrzenie nie odblokowuje kont.',
  href:'/owner-hub#panel=ip-policy-v7',icon:'⛨',priority:'high',
  sql:'SELECT COUNT(*) n,MAX(last_at) latest FROM aio_ip_policy_denials_v10 WHERE reviewed_at IS NULL'});
// One indicator for ANY number of anonymous burst incidents — never flood the bell.
DEFINITIONS.push({id:'anonymous-bursts',title:'Anonimowe fale żądań plików',
  detail:'Jedna zbiorcza sprawa: weryfikacja nowych ograniczeń /pliki/ bez sesji.',
  href:'/aio-security-center.html',icon:'⛨',priority:'high',
  sql:`SELECT CASE WHEN EXISTS(SELECT 1 FROM aio_anon_shield_incidents WHERE reviewed_at IS NULL)
        THEN 1 ELSE 0 END n,
      (SELECT MAX(created_at) FROM aio_anon_shield_incidents WHERE reviewed_at IS NULL) latest`});
// One bell item for a whole distributed wave; never treat shared-IP timing as identity proof.
DEFINITIONS.push({id:'distributed-anonymous',title:'Rozproszone anonimowe żądania plików',
  detail:'Wykryto krótką falę odmów z wielu sieci. Wymaga oceny, bez zbiorowego blokowania.',
  href:'/aio-security-center.html',icon:'⛨',priority:'high',
  sql:`SELECT CASE WHEN EXISTS(SELECT 1 FROM aio_distributed_file_incidents_v1 WHERE reviewed_at IS NULL)
      THEN 1 ELSE 0 END n,
      (SELECT MAX(created_at) FROM aio_distributed_file_incidents_v1 WHERE reviewed_at IS NULL) latest`});
// Separate open cases from report-quality warnings; neither changes account status.
const AUDIT_SQL=`WITH report AS (
      SELECT checked_at, CASE WHEN json_valid(payload) THEN payload ELSE '{}' END payload
        FROM aio_security_intelligence_report_v1 WHERE id=1
    )
    SELECT checked_at AS latest,
      CASE WHEN datetime(checked_at) IS NULL OR datetime(checked_at)<=datetime(?,'-30 hours')
        THEN 1 ELSE 0 END stale,
      json_type(payload,'$.warnings') AS warning_type,
      json_type(payload,'$.cases') AS case_type,
      json_extract(payload,'$.warnings') AS warnings,
      (SELECT COUNT(*) FROM json_each(
          CASE WHEN json_type(payload,'$.cases')='array'
          THEN json_extract(payload,'$.cases') ELSE '[]' END) c
        WHERE c.type='object' AND json_type(c.value,'$.key')='text' AND NOT EXISTS (
          SELECT 1 FROM aio_security_intelligence_seen_v1 s WHERE s.case_key=json_extract(c.value,'$.key'))) AS n
    FROM report`;

async function auditSummary(db,now){
  const r=await db.prepare(AUDIT_SQL).bind(now).first();
  if(!r)return {warnings:['Nie ma jeszcze raportu audytu.'],item:null};
  const warnings=r.warning_type==='array' ? JSON.parse(r.warnings)
    .filter(x=>typeof x==='string'&&x.trim()).map(x=>x.slice(0,500)) : [];
  if(r.warning_type!=='array'||r.case_type!=='array')warnings.unshift('Raport audytu ma niepełne dane.');
  if(r.stale)warnings.unshift('Raport audytu jest nieaktualny lub nie ma poprawnej daty.');
  return {warnings,item:r.n>0?{
    id:'security-intelligence',title:'AIO Security Intelligence: sprawy do decyzji',
    detail:'Sprawy audytu, których nie oznaczono jeszcze jako przejrzane.',
    href:'/aio-security-intelligence.html',icon:'⛨',priority:'high',count:Number(r.n),latest:r.latest
  }:null};
}

export async function onRequestGet({request,env}){
  try{
    // Validates the CURRENT session and the configured owner ID server-side.
    const auth=await requireAdmin(request,env,true);
    await ensureV6(env);
    await ensureIpPolicy(env);
    await ensureAnonymousShield(env);
    await ensureDistributedMonitor(env);
    const db=env.COMMUNITY_DB;
    if(!db)return response({ok:false,error:'Baza danych niedostępna.'},503);
    const now=new Date().toISOString();
    const auditRead=Promise.allSettled([auditSummary(db,now)]);
    const results=await Promise.allSettled(DEFINITIONS.map(async item=>{
      const stmt=db.prepare(item.sql);
      const r=await (item.params?stmt.bind(...item.params(now,auth.user.id)):stmt).first();
      return {id:item.id,title:item.title,detail:item.detail,href:item.href,
        icon:item.icon,priority:item.priority,count:Math.max(0,Number(r?.n)||0),
        latest:r?.latest||null};
    }));
    const items=[],unavailable=[];
    results.forEach((result,index)=>{
      if(result.status==='fulfilled')items.push(result.value);
      else {
        unavailable.push(DEFINITIONS[index].title);
        console.error('[AIO owner attention] source',DEFINITIONS[index].id,String(result.reason?.message||'error').slice(0,160));
      }
    });
    try{
      const pending=await historicalPendingIpSummary(env);
      if(pending.groups>0)items.push({id:'ip-history-pending',title:'Dodatkowe konta na wspólnych IP — do decyzji',
        detail:pending.accounts+' dodatkowe konta w '+pending.groups+' sieciach; przed blokadą zweryfikuj wspólną sieć.',
        href:'/owner-hub#panel=ip-policy-v7',icon:'⛨',priority:'high',count:pending.groups,latest:pending.latest});
    }catch(e){unavailable.push('Wspólne IP — konta oczekujące na decyzję');
      console.error('[AIO owner attention] pending IP history',String(e?.message||e).slice(0,150));}
    const [audit]=await auditRead;
    const audit_warnings=audit.status==='fulfilled'?audit.value.warnings:['Nie udało się odczytać raportu audytu.'];
    if(audit.status==='fulfilled'&&audit.value.item)items.push(audit.value.item);
    if(audit.status==='rejected'){
      unavailable.push('AIO Security Intelligence');
      console.error('[AIO owner attention] audit',String(audit.reason?.message||'error').slice(0,160));
    }
    // A stable review marker: report refreshes and source ordering alone are not new warnings.
    // Send a digest so the browser does not need to store private warning text.
    const warningBytes=new TextEncoder().encode(JSON.stringify([...audit_warnings].sort()));
    const audit_revision=audit_warnings.length?Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256',warningBytes)),
      byte=>byte.toString(16).padStart(2,'0')).join(''):'';
    const total=items.reduce((n,item)=>n+item.count,0);
    return response({ok:true,total,items:items.filter(x=>x.count>0),audit_warnings,audit_revision,unavailable,
      complete:unavailable.length===0,checked_at:now,
      note:'Zdarzenia wymagające decyzji, w tym nowe blokady V6 i IP V8.1. Nie obejmuje całych logów Cloudflare.'});
  }catch(error){
    const status=error?.status===401?401:error?.status===403?403:500;
    if(status===500)console.error('[AIO owner attention] request failed',String(error?.message||error).slice(0,160));
    return response({ok:false,error:status===500?'Nie można sprawdzić powiadomień właściciela.':'Brak dostępu.'},status);
  }
}
