/* AIO Unified Security Center V1: read-only owner analytics + explicit incident acknowledgement.
 * D1 logs are NOT Cloudflare WAF telemetry. Never infer identity from one IP fingerprint.
 */
import {requireAdmin,moderationLog} from '../_community.js';
import {ensureAnonymousShield} from '../_aio_anon_shield_v1.js';
import {ensureDistributedMonitor} from '../_aio_distributed_monitor_v1.js';
import {ensureV6} from '../_aio_security_v6.js';
import {ensureIpPolicy} from '../_aio_ip_one_account_v7.js';
import {ensureSecurityJournal} from '../_aio_security_journal.js';
/* AIO_SECURITY_CENTER_V2_20261112 — isolated read-only security sources */
const HEAD={'cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Cookie'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...HEAD,'content-type':'application/json; charset=utf-8'}});
const cut=v=>String(v??'').slice(0,160);
const cell=v=>{let s=String(v??'');if(/^\s*[=+@\-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
async function ready(env){await Promise.all([ensureAnonymousShield(env),ensureDistributedMonitor(env),ensureV6(env),ensureIpPolicy(env),ensureSecurityJournal(env)]);}
const sources=(cutoff,now,ownerId)=>({
  // Compare only explicit guest denials, not orphaned records after deletion.
  // Count matching network hashes once, even if requests or successes repeat.
  // Index lookups are bounded to 15 minutes after each individual refusal.
  guest_activity:{sql:`WITH denied AS (
    SELECT ip_fingerprint,created_at,detail FROM aio_security_journal
    WHERE event='download_denied' AND user_id IS NULL AND created_at>=? AND created_at<=?
      AND (detail GLOB 'Bez sesji*' OR detail LIKE '[AIO:verified-bot] Bez sesji%')
  ), networks AS (
    SELECT d.ip_fingerprint,COUNT(*) n,SUM(d.detail GLOB '* • fala 429') limited,
      SUM(d.detail GLOB '* • HEAD*') heads,
      MAX(EXISTS(SELECT 1 FROM aio_security_journal j
        WHERE j.ip_fingerprint=d.ip_fingerprint AND j.event='login_ok'
        AND j.created_at>d.created_at AND j.created_at<=?
        AND j.created_at<=strftime('%Y-%m-%dT%H:%M:%fZ',d.created_at,'+15 minutes'))) signed_in,
      MAX(EXISTS(SELECT 1 FROM aio_security_journal j
        WHERE j.ip_fingerprint=d.ip_fingerprint
        AND j.event IN ('download_issued','external_link_handoff','post_link_handoff')
        AND j.created_at>d.created_at AND j.created_at<=?
        AND j.created_at<=strftime('%Y-%m-%dT%H:%M:%fZ',d.created_at,'+15 minutes'))) issued
    FROM denied d GROUP BY d.ip_fingerprint
  ) SELECT COALESCE(SUM(n),0) denied,COUNT(ip_fingerprint) ips,
    COALESCE(SUM(CASE WHEN ip_fingerprint IS NULL THEN n ELSE 0 END),0) missing_ip,
    COALESCE(SUM(limited),0) limited,COALESCE(SUM(heads),0) heads,
    COALESCE(SUM(signed_in),0) signed_in,COALESCE(SUM(issued),0) issued
    FROM networks`,args:[new Date(Date.parse(now)-86400000).toISOString(),now,now,now]},
  kinds:{sql:'SELECT event,COUNT(*) n FROM aio_security_journal WHERE created_at>=? GROUP BY event ORDER BY n DESC LIMIT 35',args:[cutoff]},
  network_denials:{sql:`SELECT event,CASE
      WHEN detail IN ('network:vpn','social network:vpn') THEN 'vpn'
      WHEN detail IN ('network:proxy','social network:proxy') THEN 'proxy'
      WHEN detail IN ('network:tor','social network:tor') THEN 'tor'
      WHEN detail IN ('network:relay','social network:relay') THEN 'relay'
      ELSE 'unknown' END kind,COUNT(*) n
    FROM aio_security_journal WHERE event IN ('login_vpn_restricted','session_vpn_restricted')
      AND created_at>=? AND created_at<=? GROUP BY event,kind`,args:[cutoff,now]},
  pending_reviews:{sql:`SELECT COUNT(*) n FROM aio_multikonta_reviews_v2 WHERE status='pending'`,args:[]},
  fingerprint_patterns:{sql:`SELECT substr(j.ip_fingerprint,1,12) network,COUNT(*) requests,
      COUNT(DISTINCT j.user_id) accounts,
      SUM(CASE WHEN j.event='download_denied' THEN 1 ELSE 0 END) denied,
      SUM(CASE WHEN j.event='login_failed' THEN 1 ELSE 0 END) failed,
      SUM(CASE WHEN j.event='login_throttled' THEN 1 ELSE 0 END) throttled,
      MIN(j.created_at) first_seen,MAX(j.created_at) last_seen
      FROM aio_security_journal j WHERE j.created_at>=? AND j.ip_fingerprint IS NOT NULL
      AND (j.user_id IS NULL OR j.user_id<>?)
      GROUP BY j.ip_fingerprint HAVING COUNT(*)>=12 OR failed>=5 OR throttled>=1
      ORDER BY requests DESC LIMIT 25`,args:[cutoff,ownerId]},
  incidents:{sql:`SELECT id,substr(fingerprint,1,12) network,created_at,blocked_until,hits_10s,hits_60s,reviewed_at
      FROM aio_anon_shield_incidents ORDER BY created_at DESC LIMIT 100`,args:[]},
  v6:{sql:`SELECT b.user_id,p.display_name name,b.origin,b.reason,b.created_at,b.expires_at,b.reviewed_at
      FROM aio_v6_blocks b LEFT JOIN community_profiles p ON p.id=b.user_id
      WHERE b.status='active' AND b.expires_at>? ORDER BY b.created_at DESC LIMIT 80`,args:[now]},
  ip:{sql:`SELECT h.user_id,p.display_name name,h.created_at,h.status,h.reason,
      CASE WHEN r.user_id IS NULL THEN 0 ELSE 1 END reviewed
      FROM aio_ip_policy_holds_v8 h LEFT JOIN community_profiles p ON p.id=h.user_id
      LEFT JOIN aio_ip_policy_hold_reviews_v9 r ON r.user_id=h.user_id AND r.ip_key=h.ip_key AND r.hold_created_at=h.created_at
      WHERE h.status='active' AND h.user_id<>? ORDER BY h.created_at DESC LIMIT 80`,args:[ownerId]},
  shared_holds:{sql:`SELECT h.user_id,p.display_name name,h.created_at,h.expires_at
      FROM aio_security_shared_holds h LEFT JOIN community_profiles p ON p.id=h.user_id
      WHERE h.status='active' AND h.expires_at>? ORDER BY h.created_at DESC LIMIT 80`,args:[now]},
  paid_holds:{sql:`SELECT h.user_id,p.display_name name,h.created_at,h.expires_at
      FROM aio_security_paid_holds h LEFT JOIN community_profiles p ON p.id=h.user_id
      WHERE h.status='active' AND h.expires_at>? ORDER BY h.created_at DESC LIMIT 80`,args:[now]},
  strict_v4:{sql:`SELECT h.user_id,p.display_name name,h.primary_user_id,h.reason,h.created_at
      FROM aio_strict_ip_holds_v4 h LEFT JOIN community_profiles p ON p.id=h.user_id
      WHERE h.status='active' ORDER BY h.created_at DESC LIMIT 150`,args:[]},
  strict_v4_count:{sql:`SELECT COUNT(DISTINCT user_id) n FROM aio_strict_ip_holds_v4 WHERE status='active'`,args:[]},
  active_anonymous:{sql:'SELECT COUNT(*) n FROM aio_anon_shield_bans WHERE blocked_until_ms>?',args:[Date.now()]},
  distributed_incidents:{sql:`SELECT id,created_at,requests,networks,window_seconds,reviewed_at
    FROM aio_distributed_file_incidents_v1 ORDER BY created_ms DESC LIMIT 100`,args:[]},
  unread_distributed:{sql:'SELECT COUNT(*) n FROM aio_distributed_file_incidents_v1 WHERE reviewed_at IS NULL',args:[]},
  unread_anonymous:{sql:'SELECT COUNT(*) n FROM aio_anon_shield_incidents WHERE reviewed_at IS NULL',args:[]}
});
export async function onRequestGet({request,env}){
  try{
    const auth=await requireAdmin(request,env,true);await ready(env);
    const query=new URL(request.url).searchParams;
    const now=new Date().toISOString(),cutoff=new Date(Date.now()-7*86400000).toISOString();
    const defs=sources(cutoff,now,auth.user.id),db=env.COMMUNITY_DB,info={},unavailable=[];
    const rows=await Promise.allSettled(Object.entries(defs).map(async([name,spec])=>{
      const stmt=db.prepare(spec.sql);const rs=await (spec.args.length?stmt.bind(...spec.args):stmt).all();return [name,rs.results||[]];
    }));
    Object.keys(defs).forEach((name,i)=>{if(rows[i].status==='fulfilled')info[name]=rows[i].value[1];else {unavailable.push(name);console.error('[AIO Security Center V2] failed source '+name+':',String(rows[i].reason?.message||rows[i].reason||'SQL error').slice(0,200));}});
    // AIO_SECURITY_CENTER_V2_1_UNIQUE_FIX: each distinct-ID read is independent.
    // A failure of ANY source means the aggregate must be unavailable, never a false zero.
    const uniqueQueries=[
      ['strict_v4',`SELECT DISTINCT user_id FROM aio_strict_ip_holds_v4 WHERE status='active'`,[]],
      ['ip_v8',`SELECT DISTINCT user_id FROM aio_ip_policy_holds_v8 WHERE status='active'`,[]],
      ['v6',`SELECT DISTINCT user_id FROM aio_v6_blocks WHERE status='active' AND expires_at>?`,[now]],
      ['shared',`SELECT DISTINCT user_id FROM aio_security_shared_holds WHERE status='active' AND expires_at>?`,[now]],
      ['paid',`SELECT DISTINCT user_id FROM aio_security_paid_holds WHERE status='active' AND expires_at>?`,[now]],
      ['profiles',`SELECT DISTINCT id AS user_id FROM community_profiles WHERE banned_until>?`,[now]]
    ];
    const uniqueResults=await Promise.allSettled(uniqueQueries.map(async ([name,sql,args])=>{
      const statement=db.prepare(sql);
      const result=await (args.length?statement.bind(...args):statement).all();
      return result.results||[];
    }));
    if(uniqueResults.every(result=>result.status==='fulfilled')){
      const ids=new Set();
      for(const result of uniqueResults){
        for(const record of result.value){if(record.user_id)ids.add(String(record.user_id));}
      }
      info.restricted_unique=[{n:ids.size}];
    }else{
      unavailable.push('restricted_unique');
      uniqueResults.forEach((result,i)=>{
        if(result.status!=='rejected')return;
        console.error('[AIO Security Center V2.1] restricted_unique / '+uniqueQueries[i][0]+':',
          String(result.reason?.message||result.reason||'SQL error').slice(0,220));
      });
    }

    if(query.get('format')==='csv'){
      if(unavailable.length)return reply({ok:false,error:'Niepełne dane. Spróbuj ponownie po odświeżeniu panelu.',unavailable},503);
      const all=[['Sekcja','Data','Konto/Źródło','Typ','Status','Informacja']];
      for(const r of info.guest_activity||[])all.push(['Odmowy bez sesji / 24 h',now,'Goście','Pobrania','Skróty IP w ciągu 15 min',
        'Odmowy '+r.denied+' • HEAD '+r.heads+' • IP '+r.ips+' • bez IP '+r.missing_ip+' • fala 429 '+r.limited+' • IP z logowaniem '+r.signed_in+' • IP z wydaniem '+r.issued]);
      for(const r of info.network_denials||[])all.push(['Ochrona sieci / 7 dni',now,r.kind,r.event,'ograniczenie','Liczba zdarzeń '+r.n]);
      for(const r of info.v6||[])all.push(['V6',r.created_at,r.name||r.user_id,r.origin,'aktywna',r.reason]);
      for(const r of info.ip||[])all.push(['IP V8.2',r.created_at,r.name||r.user_id,'blokada',r.reviewed?'przejrzana':'do przejrzenia',r.reason]);
      for(const r of info.shared_holds||[])all.push(['Starsze: wspólne IP',r.created_at,r.name||r.user_id,'czasowe','aktywna','Ważność: '+r.expires_at]);
      for(const r of info.paid_holds||[])all.push(['Dostęp VIP',r.created_at,r.name||r.user_id,'czasowe','aktywna','Ważność: '+r.expires_at]);
      for(const r of info.strict_v4||[])all.push(['Multikonta V4',r.created_at,r.name||r.user_id,'globalna','aktywna',r.reason]);
      for(const r of info.incidents||[])all.push(['Anonim',r.created_at,r.network,'anonimowa fala',r.reviewed_at?'przejrzana':'do przejrzenia','10s: '+r.hits_10s+', 60s: '+r.hits_60s]);
      for(const r of info.distributed_incidents||[])all.push(['Rozproszony ruch',r.created_at,'Wiele sieci','zbiorcza fala',r.reviewed_at?'przejrzana':'do przejrzenia',r.requests+' odmów / maks. '+r.window_seconds+' s, '+r.networks+' skrótów sieci; bez blokady globalnej']);
      const body='\ufeff'+all.map(row=>row.map(cell).join(',')).join('\r\n');
      return new Response(body,{status:200,headers:{...HEAD,'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="AIO-security-center-'+now.slice(0,10)+'.csv"'}});
    }
    return reply({ok:true,checked_at:now,window_hours:168,data:info,unavailable,complete:!unavailable.length,
      note:'To wybrane dane D1, bez logów Cloudflare WAF. Skrót IP jest sygnałem sieciowym, nie identyfikuje osoby.'});
  }catch(e){const c=e?.status===401?401:e?.status===403?403:500;return reply({ok:false,error:c===500?'Nie udało się odczytać Centrum Bezpieczeństwa.':'Brak dostępu właściciela.'},c);}
}
export async function onRequestPost({request,env}){
  if(request.headers.get('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin)return reply({ok:false,error:'Niedozwolone źródło.'},403);
  if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({ok:false,error:'Niedozwolone żądanie.'},403);
  if(!String(request.headers.get('Content-Type')||'').includes('application/json'))return reply({ok:false,error:'Wymagany JSON.'},415);
  try{
    const owner=await requireAdmin(request,env,true);await Promise.all([ensureAnonymousShield(env),ensureDistributedMonitor(env)]);
    const body=await request.json();
    if(!['review_anonymous','review_all_anonymous','review_distributed','review_all_distributed'].includes(body.action))
      return reply({ok:false,error:'Nieznane działanie.'},400);
    if(body.confirm!==true)return reply({ok:false,error:'Potwierdź operację.'},400);
    const at=new Date().toISOString();let result;
    const distributed=['review_distributed','review_all_distributed'].includes(body.action);
    const table=distributed?'aio_distributed_file_incidents_v1':'aio_anon_shield_incidents';
    if(body.action==='review_anonymous'||body.action==='review_distributed'){
      if(!/^[0-9a-f-]{36}$/i.test(String(body.id||'')))return reply({ok:false,error:'Niepoprawne ID.'},400);
      result=await env.COMMUNITY_DB.prepare('UPDATE '+table+' SET reviewed_at=?,reviewed_by=? WHERE id=? AND reviewed_at IS NULL')
        .bind(at,owner.user.id,String(body.id)).run();
    }else{
      result=await env.COMMUNITY_DB.prepare('UPDATE '+table+' SET reviewed_at=?,reviewed_by=? WHERE reviewed_at IS NULL')
        .bind(at,owner.user.id).run();
    }
    const reviewed=Math.max(0,Number(result.meta?.changes||0));
    if(reviewed)await moderationLog(env,owner.user.id,{targetType:'user',targetId:owner.user.id,action:distributed?'distributed_wave_reviewed':'anon_shield_incidents_reviewed',reason:'Przejrzano '+reviewed+' zagregowanych zdarzeń. Nie cofnięto ograniczeń.'});
    return reply({ok:true,reviewed,message:'Przejrzano '+reviewed+' zdarzeń. Automatyczne ograniczenia pozostają niezależne.'});
  }catch(e){const c=e?.status===401?401:e?.status===403?403:500;return reply({ok:false,error:c===500?'Nie można zapisać potwierdzenia.':'Brak dostępu.'},c);}
}
