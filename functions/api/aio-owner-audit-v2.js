/* Read-only owner view. Missing sources are reported, never collapsed to zero. */
import {requireAdmin} from '../_community.js';
import {ensureDeliveryAudit} from '../_aio_delivery_audit_v2.js';
import {ensureDeletionAudit} from '../_aio_delete_account_v1.js';
import {vpnGuardConfig} from '../_aio_vpn_guard_v1.js';
const headers={'cache-control':'private, no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff'};
const out=(o,status=200)=>new Response(JSON.stringify(o),{status,headers});
export async function onRequestGet({request,env}){
 try{
  await requireAdmin(request,env,true);
  const db=env.COMMUNITY_DB;
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const raw=new URL(request.url).searchParams.get('days');
  const days=[1,7,30,90].includes(Number(raw))?Number(raw):7;
  const since=new Date(Date.now()-days*86400000).toISOString(),now=new Date().toISOString();
  await Promise.allSettled([ensureDeliveryAudit(env),ensureDeletionAudit(env)]);
  const q=(sql,args=[])=>{const s=db.prepare(sql);return (args.length?s.bind(...args):s).all().then(r=>r.results||[])};
  const queries={
   delivery:()=>q(`SELECT event,access,source,COUNT(*) n,SUM(bytes) bytes FROM aio_delivery_audit_v2 WHERE created_at>=? GROUP BY event,access,source ORDER BY event,access,source`,[since]),
   packages:()=>q(`SELECT file,project,version,event,COUNT(*) n,SUM(bytes) bytes FROM aio_delivery_audit_v2 WHERE created_at>=? AND project<>'' GROUP BY file,project,version,event ORDER BY n DESC LIMIT 200`,[since]),
   legacy_downloads:()=>q(`SELECT audience,access_reason,status_code,COUNT(*) n,SUM(declared_bytes) declared_bytes FROM aio_owner_downloads WHERE created_at>=? GROUP BY audience,access_reason,status_code`,[since]),
   post_clicks:()=>q(`SELECT 'post_external_click' event,COUNT(*) n FROM aio_post_file_clicks_v1 WHERE created_at>=? AND kind='external'`,[since]),
   catalog_clicks:()=>q(`SELECT 'catalog_external_click' event,COUNT(*) n FROM aio_link_events_v1 WHERE created_at>=? AND source='catalog' AND event='click' AND reason='external'`,[since]),
   logins:()=>q(`SELECT event,COUNT(*) n FROM aio_security_journal WHERE created_at>=? GROUP BY event ORDER BY n DESC`,[since]),
   deletions:()=>q(`SELECT account_id,account_name,source,reason,deleted_at FROM aio_account_deletions_v2 WHERE deleted_at>=? ORDER BY deleted_at DESC LIMIT 200`,[since]),
   deletion_requests:()=>q(`SELECT m.id,p.id account_id,p.display_name account_name,m.created_at,m.status FROM aio_list_inbox m JOIN community_profiles p ON p.id=m.sender_id WHERE m.subject='[RODO AIO] Wniosek o usunięcie konta' AND m.status IN ('new','read') ORDER BY m.created_at DESC LIMIT 200`),
   orphan_strict:()=>q(`SELECT c.user_id,c.source,c.created_at FROM aio_strict_ip_claims_v4 c LEFT JOIN community_profiles p ON p.id=c.user_id WHERE p.id IS NULL ORDER BY c.created_at DESC LIMIT 500`),
   orphan_ip:()=>q(`SELECT c.user_id,c.source,c.created_at FROM aio_ip_policy_claims c LEFT JOIN community_profiles p ON p.id=c.user_id WHERE p.id IS NULL ORDER BY c.created_at DESC LIMIT 500`),
   profile:()=>q(`SELECT id user_id,display_name name,ban_reason reason FROM community_profiles WHERE banned_until>?`,[now]),
   strict:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_strict_ip_holds_v4 h LEFT JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active'`),
   ip:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_ip_policy_holds_v8 h LEFT JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active'`),
   v6:()=>q(`SELECT h.user_id,p.display_name name,h.reason FROM aio_v6_blocks h LEFT JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   paid:()=>q(`SELECT h.user_id,p.display_name name,'Współdzielenie płatnego dostępu' reason FROM aio_security_paid_holds h LEFT JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   shared:()=>q(`SELECT h.user_id,p.display_name name,'Wspólna sieć' reason FROM aio_security_shared_holds h LEFT JOIN community_profiles p ON p.id=h.user_id WHERE h.status='active' AND h.expires_at>?`,[now]),
   vpn_history:()=>q(`SELECT r.user_id,p.display_name name,r.verdict,r.checked_at FROM aio_vpn_guard_reviews_v1 r JOIN community_profiles p ON p.id=r.user_id WHERE r.verdict IN ('vpn','proxy','tor','relay','datacenter') ORDER BY r.checked_at DESC LIMIT 500`),
   current_network_denials:()=>q(`SELECT j.user_id,p.display_name name,j.event,j.created_at,j.detail FROM aio_security_journal j LEFT JOIN community_profiles p ON p.id=j.user_id WHERE j.event='login_vpn_restricted' AND j.created_at>=? ORDER BY j.created_at DESC LIMIT 200`,[since])
  };
  const keys=Object.keys(queries),results=await Promise.allSettled(keys.map(async k=>queries[k]()));
  const data={},unavailable=[];keys.forEach((k,i)=>{if(results[i].status==='fulfilled')data[k]=results[i].value;else unavailable.push(k)});
  const combined=new Map();
  for(const kind of ['profile','strict','ip','v6','paid','shared'])for(const item of data[kind]||[]){
    if(!item.user_id)continue;
    const row=combined.get(item.user_id)||{user_id:item.user_id,name:item.name||'Brak powiązania',modules:[]};
    row.modules.push({kind,reason:item.reason||''});combined.set(item.user_id,row);
  }
  const cfg=vpnGuardConfig(env);
  return out({ok:true,day,days,since,data,unavailable,blocks:[...combined.values()],vpn:{mode:cfg.mode,login_mode:cfg.login_mode,ready:cfg.ready},
    note:'Okno kroczące; nowe transfery od wdrożenia. 302 to przekazanie, 206 to fragment. Klient tunera rozpoznany po User-Agent, nie dowód aktualizacji. Historyczny VPN nie jest aktywnym połączeniem. Osierocone rekordy wymagają ręcznej decyzji. Nie sumuj nowej telemetrii z historią wydań.'});
 }catch(e){return out({ok:false,error:'Nie można odczytać audytu właściciela.'},[401,403].includes(e?.status)?e.status:503);}
}
