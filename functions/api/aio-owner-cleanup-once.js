import {sessionNoticeDetails} from '../_aio_notice_reads_v1.js';
import {SESSION_RULES,SESSION_DETAILS_SQL} from '../_aio_session_controls_v1.js';
/* Replaces the retired November list. The legacy delete action is intentionally rejected. */
import {requireAdmin,getOwnerId,sha256} from '../_community.js';
import {deleteAccountSafely} from '../_aio_delete_account_v1.js';
import {lookupVpnIps,publicNetworkIp} from '../_aio_vpn_guard_v1.js';
import {cohorts,accountSql,archiveReason,sessionsSql,sessionSignals} from '../_aio_owner_hygiene_v2.js';

const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const cleanName=row=>row.display_name&&!row.display_name.includes('@')?String(row.display_name).slice(0,60):'Nazwa ukryta';
const stale=()=>fail(409,'Dane zmieniły się lub minął czas podglądu. Odśwież listę.');
async function ownerSession(request,env){
 const session=await requireAdmin(request,env,true);
 if(!session.user.is_owner||session.user.role!=='admin'||session.user.id!==await getOwnerId(env)||!session.tokenHash)throw fail(403,'Tylko właściciel.');
 return session;
}
async function stamp(session,mode,time,record){
 return sha256(JSON.stringify(['aio-owner-maintenance:v2',session.tokenHash,session.user.id,mode,time,record]));
}
async function socialTable(db){
 const row=await db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='aio_social_identities_v1' COLLATE NOCASE").first();
 if(!row||![0,1].includes(row.n))throw fail(503,'Brak schematu.');
 return row.n===1;
}
async function accounts(env,session,mode,time,id,social){
 if(social===undefined)social=await socialTable(env.COMMUNITY_DB);
 const stmt=env.COMMUNITY_DB.prepare(accountSql(mode,!!id,social)+' ORDER BY p.created_at,p.id LIMIT 51');
 const rows=(await stmt.bind(session.user.id,...(id?[id]:[])).all()).results;
 if(rows.length>50)throw fail(409,'Przekroczono bezpieczną wielkość podglądu.');
 return Promise.all(rows.map(async row=>({id:row.id,name:cleanName(row),registered:row.created_at,live:row.live,
  verified:row.verified_at?'potwierdzone':mode==='empty'?'brak starszego wpisu':'niepotwierdzone',
  reason:archiveReason(mode,row),digest:await stamp(session,mode,time,[social,row])})));
}
async function closeOne(env,session,mode,time,body){
 if(!/^[a-f0-9-]{36}$/i.test(body.id||'')||body.confirm!=='USUN KONTA')throw fail(400,'Wymagane potwierdzenie.');
 const social=await socialTable(env.COMMUNITY_DB);
 const [item]=await accounts(env,session,mode,time,body.id,social);
 if(!item||item.digest!==body.digest)throw stale();
 const db=env.COMMUNITY_DB,owner=session.user.id;
 const guardStatement=db.prepare(`SELECT CASE WHEN EXISTS(${accountSql(mode,true,social)})
   AND EXISTS(SELECT 1 FROM community_profiles p JOIN community_sessions s ON s.user_id=p.id
     WHERE p.id=? AND p.role='admin' AND s.token_hash=? AND datetime(s.expires_at)>datetime('now'))
   THEN 1 ELSE json_extract('AIO_CLEANUP_STALE','$') END AS authorized`).bind(owner,item.id,owner,session.tokenHash);
 const pre=[];
 if(mode!=='empty'){
   const keys=(await db.prepare('SELECT ip_key FROM aio_ip_policy_claims WHERE user_id=?').bind(item.id).all()).results;
   const ips=(await db.prepare('SELECT ip_address FROM community_user_ips WHERE user_id=? AND datetime(last_seen_at)>=datetime(\'now\',\'-30 days\') LIMIT 101').bind(item.id).all()).results;
   const nets=new Set(keys.map(k=>k.ip_key));
   for(const row of ips)if(row.ip_address)nets.add(await sha256('aio-unique-ip-v7:'+row.ip_address.trim()));
   if(nets.size>10)throw fail(409,'Wymagana osobna ocena historii sieci.');
   const now=new Date().toISOString(),expiry=new Date(Date.now()+604800000).toISOString();
   for(const key of nets)pre.push(db.prepare(`INSERT INTO aio_ip_policy_cleanup_cooldowns_v1
     (ip_key,created_at,expires_at,reason) VALUES(?,?,?,'unverified_account_deleted')
     ON CONFLICT(ip_key) DO UPDATE SET expires_at=max(expires_at,excluded.expires_at)`).bind(key,now,expiry));
 }
 await deleteAccountSafely(env,item.id,{guardStatement,preDeleteStatements:pre,auditSource:'owner_bulk',ownerAuditReason:item.reason});
 return {ok:true,closed:1};
}
async function sessionInventory(env,session){
 const db=env.COMMUNITY_DB;
 const rows=(await db.prepare(sessionsSql).bind(session.user.id).all()).results;
 if(rows.length>1500)throw fail(409,'Lista sesji wymaga podziału.');
 const unique=[...new Set(rows.map(r=>publicNetworkIp(r.ip_address)).filter(Boolean))],cache=new Map();
 for(let i=0;i<unique.length;i+=75){
   // Zero remote calls. An expired or missing verdict is not a detection.
   const data=await lookupVpnIps(env,unique.slice(i,i+75),{maxRemote:0});
   for(const [key,value] of data.values)cache.set(key,value);
 }
 return rows.map(row=>{
   const ip=publicNetworkIp(row.ip_address);
   return {row,ip,flags:sessionSignals(row,cache.get(ip))};
 });
}
// Only the authenticated owner's preview produces network handles. Bind them to
// this exact set of unevaluated live sessions: no client-supplied IP or token.
async function scanMissing(env,session,body){
 const preview=body.action==='preview',time=preview?Date.now():body.time;
 if(!preview){
   if(body.action!=='scan'||body.confirm!=='SPRAWDZ'||!Array.isArray(body.keys)||
      !body.keys.length||body.keys.length>20||new Set(body.keys).size!==body.keys.length||
      body.keys.some(k=>typeof k!=='string'||k.length>64))throw fail(400,'Wymagany podgląd sieci.');
   if(!Number.isSafeInteger(time)||Date.now()-time>600000||time>Date.now()+5000)throw stale();
 }
 const rows=await sessionInventory(env,session);
 const groups=new Map();
 let unknown=0,unavailable=0,historical=0;
 for(const {row,ip,flags} of rows){
   if(flags.active!=='unknown')continue;
   unknown++;
   if(flags.flagged)historical++;
   if(!ip){unavailable++;continue;}
   if(!groups.has(ip))groups.set(ip,[]);
   groups.get(ip).push([row.user_id,row.token_hash,flags.flagged]);
 }
 const handles=await Promise.all([...groups].map(async([ip,tokens])=>[
   await stamp(session,'missing',time,[ip,tokens]),{ip,n:tokens.length,history:tokens.filter(t=>t[2]).length}
 ]));
 if(preview)return {ok:true,time,unknown,historical,unavailable,checked:rows.length,keys:handles.map(([key])=>key)};
 const allowed=new Map(handles);
 if(!body.keys.every(key=>allowed.has(key)))throw stale();
 const selected=body.keys.map(key=>allowed.get(key));
 // The shared scan budget, provider, HMAC, TTL and deduplication are enforced in VPN Guard.
 const result=await lookupVpnIps(env,selected.map(g=>g.ip),{maxRemote:20,purpose:'scan'});
 const counts={clean:0,mobile:0,datacenter:0,relay:0,tor:0,proxy:0,vpn:0,unknown:0};
 let extra=0;
 for(const {ip,n,history} of selected){
   const kind=result.values.get(ip)?.kind;
   counts[Object.hasOwn(counts,kind)?kind:'unknown']+=n;
   if(['vpn','proxy','tor'].includes(kind))extra+=n-history;
 }
 return {ok:true,counts,extra,remote:result.remote,reason:result.reason};
}
async function sessionPlan(env,session,mode,time){
 const rows=await sessionInventory(env,session);
 const groups=new Map();
 let evaluated=0,confirmed=0,historical=0;
 for(const {row,flags} of rows){
   if(flags.active!=='unknown')evaluated++;
   if(flags.confirmed)confirmed++;
   if(flags.flagged)historical++;
   const match=mode==='history'?flags.flagged:mode==='strict'?['vpn','proxy','tor'].includes(flags.active):
     flags.confirmed||(mode==='reauth'&&flags.flagged);
   if(!match)continue;
   if(!groups.has(row.user_id))groups.set(row.user_id,{uid:row.user_id,name:cleanName(row),history:row.history,tokens:[],hits:0});
   const group=groups.get(row.user_id);
   group.tokens.push(row.token_hash);if(flags.confirmed)group.hits++;
 }
 const plans=[...groups.values()];
 const items=await Promise.all(plans.map(async p=>({id:p.uid,name:p.name,history:p.history,hits:p.hits,live:p.tokens.length,
    digest:await stamp(session,mode,time,p)})));
 return {plans,view:{ok:true,time,items,checked:rows.length,evaluated,confirmed,historical}};
}
async function signOut(env,session,mode,time,body){
 if(body.confirm!=='WYLOGUJ')throw fail(400,'Wymagane potwierdzenie.');
 const {plans,view}=await sessionPlan(env,session,mode,time);
 const i=view.items.findIndex(r=>r.id===body.id&&r.digest===body.digest);
 if(i<0)throw stale();
 const p=plans[i],db=env.COMMUNITY_DB;
 if(!p.tokens.length||p.tokens.length>75)throw fail(409,'Wymagana osobna ocena liczby sesji.');
 const filter=`user_id=? AND token_hash IN (${p.tokens.map(()=>'?').join(',')})
  AND datetime(expires_at)>datetime('now') AND user_id<>?
  AND EXISTS(SELECT 1 FROM community_profiles x WHERE x.id=community_sessions.user_id AND x.role='user')`;
 const args=[p.uid,...p.tokens,session.user.id];
 const [guard,removed]=await db.batch([
    db.prepare(`SELECT CASE WHEN (SELECT count(*) FROM community_sessions WHERE ${filter})=?
     AND EXISTS(SELECT 1 FROM community_sessions s JOIN community_profiles p ON s.user_id=p.id WHERE s.token_hash=? AND p.role='admin' AND p.id=? AND datetime(s.expires_at)>datetime('now'))
     THEN 1 ELSE json_extract('AIO_STALE_SESSION','$') END AS authorized`).bind(...args,p.tokens.length,session.tokenHash,session.user.id),
    db.prepare(`DELETE FROM community_sessions WHERE ${filter} RETURNING user_id`).bind(...args),
    db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
       VALUES(?,'owner_session_reauth',?,?,'',?)`).bind(crypto.randomUUID(),p.uid,new Date().toISOString(),
       'scope:'+mode+';sessions:'+p.tokens.length+';confirmed:'+p.hits)
 ]);
 if(!guard.success||removed.results?.length!==p.tokens.length)throw stale();
 return {ok:true,closed:removed.results.length};
}
// Only return fixed diagnostic labels. Never include SQL, identifiers, IPs or D1 parameters.
function failureKind(error){
 const msg=String(error?.message||'')+' '+String(error?.cause?.message||'');
 for(const [re,code] of [
   [/FOREIGN KEY/i,'powiązanie tabel'],[/NOT NULL/i,'wymagane pole'],[/UNIQUE constraint/i,'konflikt wpisów'],
   [/malformed JSON/i,'zmiana warunków'],[/no such table|no such column/i,'schemat modułów'],
   [/SQLITE_AUTH|not authorized/i,'uprawnienia bazy'],[/bound|parameter|D1_TYPE|bind/i,'parametry'],
   [/expression tree|maximum depth|stack overflow/i,'głębokość zapytania'],
   [/too many api|too many subrequests/i,'liczba wywołań'],[/too many levels/i,'kaskada tabel'],
   [/too many (statements|sql statements|queries)/i,'liczba poleceń'],
   [/too many|limit exceeded|too large/i,'limit D1'],[/syntax|parser|incomplete input/i,'składnia'],
   [/weryfikacji/i,'kontrola wyniku'],[/CHECK constraint/i,'ograniczenie tabeli'],
   [/D1_ERROR/i,'wykonanie D1'],[/TypeError|undefined|not a function/i,'typ danych']
 ])if(re.test(msg))return code;
 return 'błąd przetwarzania';
}
export async function onRequestGet(){return reply({ok:false,error:'Użyj podglądu w panelu właściciela.'},405)}
export async function onRequestPost({request,env}){
 let stage='autoryzacja';
 try{
   if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw fail(403,'Nieprawidłowe źródło.');
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))throw fail(415,'Wymagane dane JSON.');
   const session=await ownerSession(request,env);
   const raw=await request.text();if(raw.length>1500)throw fail(400,'Nieprawidłowe dane.');
   let b;try{b=JSON.parse(raw)}catch{throw fail(400,'Nieprawidłowe dane.')}
   if(b?.action==='alerts'){
     stage='alerty sesji';
     const rows=(await env.COMMUNITY_DB.prepare(SESSION_DETAILS_SQL).all()).results;
     // A journal entry remains after manual release. Fetch the live status
     // separately so updating a label does not invalidate a read receipt.
     if(rows.some(row=>row.holds||row.legacy_holds)){
       const live=await env.COMMUNITY_DB.prepare(`SELECT user_id,expires_at,evidence,status FROM aio_security_paid_holds
         WHERE created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days') OR (status='active' AND expires_at>?)`).bind(new Date().toISOString()).all();
       const latest=new Map(live.results.map(r=>[r.user_id,r]));
       for(const row of rows){
         const h=latest.get(row.ref);
         row.paid_until=h?.status==='active'&&Date.parse(h.expires_at)>Date.now()?h.expires_at:null;
         if(row.holds&&h?.evidence)row.paid_evidence=h.evidence;
       }
     }
     const items=await sessionNoticeDetails(env.COMMUNITY_DB,session.user.id,rows.slice(0,500));
     return reply({ok:true,rules:SESSION_RULES,items,more:rows.length>500});
   }
   const mode=b?.mode,isAccount=cohorts.includes(mode);
   if(mode==='missing'){
     stage='ocena sesji';
     return reply(await scanMissing(env,session,b));
   }
   if(!isAccount&&!['network','reauth','history','strict'].includes(mode))throw fail(400,'Nieznany zakres.');
   stage='podgląd';
   if(b.action==='preview'){
     const time=Date.now();
     return reply(isAccount?{ok:true,time,items:await accounts(env,session,mode,time)}:(await sessionPlan(env,session,mode,time)).view);
   }
   if(b.action!=='apply'||typeof b.digest!=='string'||!Number.isSafeInteger(b.time)||Date.now()-b.time>600000||b.time>Date.now()+5000)throw stale();
   stage=isAccount?'konto':'sesja';
   return reply(await (isAccount?closeOne:signOut)(env,session,mode,b.time,b));
 }catch(e){
   if([400,401,403,409,415].includes(e.status))return reply({ok:false,error:e.message},e.status);
   return reply({ok:false,error:'Operacja wstrzymana ('+stage+', '+failureKind(e)+'). Sprawdź stan i odśwież listę.'},503);
 }
}
