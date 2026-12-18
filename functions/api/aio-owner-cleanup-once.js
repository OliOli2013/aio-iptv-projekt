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
async function sessionPlan(env,session,mode,time){
 const db=env.COMMUNITY_DB;
 const rows=(await db.prepare(sessionsSql).bind(session.user.id).all()).results;
 if(rows.length>1500)throw fail(409,'Lista sesji wymaga podziału.');
 const unique=[...new Set(rows.map(r=>publicNetworkIp(r.ip_address)).filter(Boolean))],cache=new Map();
 for(let i=0;i<unique.length;i+=75){
   // Zero remote calls. An expired or missing verdict is not a detection.
   const data=await lookupVpnIps(env,unique.slice(i,i+75),{maxRemote:0});
   for(const [key,value] of data.values)cache.set(key,value);
 }
 const groups=new Map();
 let evaluated=0,confirmed=0,historical=0;
 for(const row of rows){
   const flags=sessionSignals(row,cache.get(publicNetworkIp(row.ip_address)));
   if(flags.active!=='unknown')evaluated++;
   if(flags.confirmed)confirmed++;
   if(flags.flagged)historical++;
   if(!flags.confirmed&&!(mode==='reauth'&&flags.flagged))continue;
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
   const mode=b?.mode,isAccount=cohorts.includes(mode);
   if(!isAccount&&!['network','reauth'].includes(mode))throw fail(400,'Nieznany zakres.');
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
