import {requireAdmin} from '../_community.js';
import {ensureDeliveryAudit} from '../_aio_delivery_audit_v2.js';
import {ensureDeletionAudit} from '../_aio_delete_account_v1.js';
import {vpnGuardConfig} from '../_aio_vpn_guard_v1.js';
import {journalIdentity} from '../_aio_audit_identity.js';

const headers={'cache-control':'private, no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff'};
const out=(o,status=200)=>new Response(JSON.stringify(o),{status,headers});

// Fixed, server-defined predicates only. A missing dependency is never a clean bill of health.
export function orphanQuery(tables,strict){
  const rules=strict?[
    ['aio_strict_ip_holds_v4',"h.network_key=c.network_key AND h.status='active'",'aktywna blokada Strict V4']
  ]:[
    ['aio_ip_policy_holds_v8',"h.ip_key=c.ip_key AND h.status='active'",'aktywna blokada IP V8'],
    ['aio_ip_policy_cleanup_cooldowns_v1',"h.ip_key=c.ip_key AND datetime(h.expires_at)>datetime('now')",'trwa okres ochronny'],
    ['aio_ip_policy_denials_v10',"h.ip_key=c.ip_key AND h.reviewed_at IS NULL AND datetime(h.last_at)>=datetime('now','-30 days')",'niedawne odmowy do sprawdzenia'],
    ['aio_ip_policy_exceptions',"h.ip_key=c.ip_key AND EXISTS(SELECT 1 FROM community_profiles a WHERE a.id=h.user_id)",'wyjątek dla istniejącego konta'],
    ['aio_ip_policy_signup_permits','h.ip_key=c.ip_key AND h.remaining>0','niewykorzystana zgoda']
  ];
  const present=rules.filter(([t])=>tables.has(t));
  const other=present.length===rules.length?'Do weryfikacji • brak aktywnych powiązań':'Do weryfikacji • niepełne dane';
  const decision=present.length?'CASE '+present.map(([table,condition,reason])=>
    `WHEN EXISTS(SELECT 1 FROM ${table} h WHERE ${condition}) THEN 'Zachowaj • ${reason}'`).join(' ')+` ELSE '${other}' END`:`'${other}'`;
  return `SELECT c.user_id,c.source,c.created_at,substr(c.${strict?'network_key':'ip_key'},1,10) ref,
    ${decision} recommendation,COUNT(*) OVER() total
    FROM ${strict?'aio_strict_ip_claims_v4':'aio_ip_policy_claims'} c
    LEFT JOIN community_profiles p ON p.id=c.user_id WHERE p.id IS NULL
    ORDER BY c.created_at DESC,ref LIMIT 500`;
}
const blockModules=['profile','strict','ip','manual_ip','vpn','v6','multi','paid','shared'];
export function combineBlocks(data){
  const combined=new Map();
  for(const kind of blockModules)for(const item of data[kind]||[]){
    if(!item.user_id)continue;
    const row=combined.get(item.user_id)||{user_id:item.user_id,name:item.name||'Brak powiązania',modules:[]};
    row.modules.push({kind,reason:item.reason||''});combined.set(item.user_id,row);
  }
  return [...combined.values()];
}
export async function onRequestGet({request,env}){
 try{
  await requireAdmin(request,env,true);
  const db=env.COMMUNITY_DB;
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const params=new URL(request.url).searchParams;
  const raw=Number(params.get('days')),selected=params.get('day');
  const days=selected?1:[1,7,30,90].includes(raw)?raw:7;
  const now=new Date().toISOString();
  if(selected&&(!/^\d{4}-\d\d-\d\d$/.test(selected)||!Number.isFinite(Date.parse(selected))||new Date(selected).toISOString().slice(0,10)!==selected))
    return out({ok:false,error:'Niepoprawna data.'},400);
  const since=selected?selected+'T00:00:00.000Z':new Date(Date.now()-days*86400000).toISOString();
  const until=selected?new Date(Date.parse(since)+86400000).toISOString():now;
  const fromDay=selected||new Date(Date.parse(day)-(days-1)*86400000).toISOString().slice(0,10);
  await Promise.allSettled([ensureDeliveryAudit(env),ensureDeletionAudit(env)]);
  const q=(sql,args=[])=>{const s=db.prepare(sql);return (args.length?s.bind(...args):s).all().then(r=>r.results||[])};
  const tables=new Set((await q("SELECT name FROM sqlite_master WHERE type='table'")).map(x=>x.name));
  const span=[since,until];
  const queries={
   delivery:()=>q(`SELECT event,access,source,status,COUNT(*) n,SUM(bytes) bytes FROM aio_delivery_audit_v2
     WHERE created_at>=? AND created_at<? AND (event<>'plugin_update_download' OR (status=200 AND bytes IS NOT NULL)) GROUP BY event,access,source,status ORDER BY event,access,source`,span),
   packages:()=>q(`SELECT file,project,version,event,source,access,status,COUNT(*) n,SUM(bytes) bytes FROM aio_delivery_audit_v2
     WHERE created_at>=? AND created_at<? AND (event<>'plugin_update_download' OR (status=200 AND bytes IS NOT NULL)) GROUP BY file,project,version,event,source,access,status ORDER BY n DESC,file LIMIT 500`,span),
   legacy_downloads:()=>q(`SELECT audience,access_reason,status_code,COUNT(*) n,SUM(declared_bytes) declared_bytes FROM aio_owner_downloads WHERE created_at>=? AND created_at<? GROUP BY audience,access_reason,status_code`,span),
   post_clicks:()=>q(`SELECT c.post_id,COALESCE(p.title,'Brak tytułu') title,c.host,COUNT(*) n FROM aio_post_file_clicks_v1 c
     LEFT JOIN community_posts p ON p.id=c.post_id WHERE c.created_at>=? AND c.created_at<? AND c.kind='external'
     GROUP BY c.post_id,p.title,c.host ORDER BY n DESC LIMIT 200`,span),
   catalog_clicks:()=>q(`SELECT host,COUNT(*) n FROM aio_link_events_v1 WHERE created_at>=? AND created_at<? AND source='catalog'
      AND event='click' AND reason='external' GROUP BY host ORDER BY n DESC LIMIT 200`,span),
   views:()=>q(`SELECT path,SUM(views) n FROM aio_site_page_views WHERE day>=? AND day<=? GROUP BY path ORDER BY n DESC LIMIT 300`,[fromDay,selected||day]),
   logins:()=>q(`SELECT event,COUNT(*) n FROM aio_security_journal WHERE created_at>=? AND created_at<? GROUP BY event ORDER BY n DESC`,span),
   deletions:()=>q(`SELECT account_id,CASE WHEN instr(account_name,'@') THEN 'Nazwa ukryta' ELSE account_name END account_name,
      CASE WHEN source='owner_request' THEN 'Użytkownik' WHEN source LIKE 'owner_%' THEN 'Właściciel serwisu'
        WHEN source='automatic' THEN 'Automat' ELSE 'Nieustalony' END initiator,
      CASE WHEN source LIKE 'owner_%' THEN 'Właściciel serwisu' WHEN source='automatic' THEN 'Automat' ELSE 'Nieustalony' END actor,
      source,reason,deleted_at FROM aio_account_deletions_v2 WHERE deleted_at>=? AND deleted_at<? AND datetime(deleted_at)>=datetime('now','-90 days') ORDER BY deleted_at DESC LIMIT 200`,span),
   deletion_requests:()=>q(`SELECT m.id,p.id account_id,p.display_name account_name,m.created_at,m.status,m.email_status FROM aio_list_inbox m JOIN community_profiles p ON p.id=m.sender_id WHERE m.subject='[RODO AIO] Wniosek o usunięcie konta' AND m.status IN ('new','read') ORDER BY m.created_at DESC LIMIT 200`),
   orphan_strict:()=>q(orphanQuery(tables,true)),
   orphan_ip:()=>q(orphanQuery(tables,false)),
   profile:()=>q(`SELECT id user_id,display_name name,ban_reason reason FROM community_profiles WHERE datetime(banned_until)>datetime('now')`),
   strict:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_strict_ip_holds_v4 h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active'`),
   ip:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_ip_policy_holds_v8 h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active'`),
   manual_ip:()=>q(`SELECT b.target_user_id user_id,p.display_name name,b.reason FROM community_ip_blocks b JOIN community_profiles p ON p.id=b.target_user_id
     WHERE b.active=1 AND (b.permanent=1 OR b.expires_at IS NULL OR datetime(b.expires_at)>datetime('now'))`),
   v6:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_v6_blocks h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   multi:()=>q(`SELECT h.user_id,p.display_name name,'Oczekuje na weryfikację' reason FROM aio_multikonta_reviews_v2 h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='pending'`),
   paid:()=>q(`SELECT h.user_id,p.display_name name,'Czasowe ograniczenie płatnych pobrań' reason FROM aio_security_paid_holds h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   shared:()=>q(`SELECT h.user_id,p.display_name name,'Wspólna sieć' reason FROM aio_security_shared_holds h JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   anonymous:()=>q(`SELECT reason,COUNT(*) n FROM aio_anon_shield_bans WHERE blocked_until_ms>? GROUP BY reason`,[Date.now()]),
   vpn:()=>q(`SELECT DISTINCT s.user_id,p.display_name name,n.verdict reason FROM aio_session_network_checks_v1 n
     JOIN community_sessions s ON s.token_hash=n.session_hash JOIN community_profiles p ON p.id=s.user_id
     WHERE n.expires_ms>? AND datetime(s.expires_at)>datetime('now') AND n.verdict IN ('vpn','proxy','tor','relay')`,[Date.now()]),
   vpn_history:()=>q(`SELECT r.user_id,p.display_name name,r.verdict,r.checked_at FROM aio_vpn_guard_reviews_v1 r JOIN community_profiles p ON p.id=r.user_id WHERE r.verdict IN ('vpn','proxy','tor','relay','datacenter') ORDER BY r.checked_at DESC LIMIT 500`),
   current_network_denials:()=>q(`SELECT j.user_id,${journalIdentity} name,j.event,j.created_at,j.detail FROM aio_security_journal j LEFT JOIN community_profiles p ON p.id=j.user_id WHERE j.event IN ('login_vpn_restricted','session_vpn_restricted') AND j.created_at>=? AND j.created_at<? ORDER BY j.created_at DESC LIMIT 200`,span),
   accepted:()=>q(`SELECT j.user_id,${journalIdentity} name,j.event,j.created_at,j.detail FROM aio_security_journal j LEFT JOIN community_profiles p ON p.id=j.user_id WHERE j.event IN ('login_ok','register_ok') AND j.created_at>=? AND j.created_at<? ORDER BY j.created_at DESC LIMIT 200`,span)
  };
  const keys=Object.keys(queries),results=await Promise.allSettled(keys.map(async k=>queries[k]()));
  const data={},unavailable=[];keys.forEach((k,i)=>{if(results[i].status==='fulfilled')data[k]=results[i].value;else unavailable.push(k)});
  const cfg=vpnGuardConfig(env);
  return out({ok:true,day,days,since,until,data,unavailable,blocks:combineBlocks(data),
    vpn:{mode:cfg.login_mode==='enforce'?'enforce':cfg.mode,login_mode:cfg.login_mode,ready:cfg.ready},
    note:(selected?'Zdarzenia z '+selected+' (UTC). ':'Ostatnie '+days+' dni. ')+
      'Odsłony według dni w Polsce. Blokady, przypisania i wnioski pokazują stan bieżący. Pełny transfer oznacza zakończenie wysyłki przez serwer. Przekierowania i fragmenty są osobno. Tuner rozpoznajemy po nazwie klienta. Pobrania bezpośrednio u innych dostawców są poza pomiarem.'});
 }catch(e){return out({ok:false,error:'Nie można odczytać audytu właściciela.'},[401,403].includes(e?.status)?e.status:503);}
}
