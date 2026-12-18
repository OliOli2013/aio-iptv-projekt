/* AIO Access — server-side account entitlements. No entitlement is inferred from an IP or an unsigned browser cookie. */
import {pendingMultikontaReview} from './_aio_multikonta_guard_v2.js';
import {getSession,ensureSchema,sha256,isOwnerId} from './_community.js';
import {createListNotice} from './_aio_list_notice.js';
import {getVipStatus} from './_aio_vip.js';
import {emailVerificationStatus} from './_aio_email_verification.js';
export const SUPPORT_MS = 7 * 24 * 60 * 60 * 1000;
export const ROLLOUT = '2026-10-14T21:42:50.000Z';
/* Immutable upper boundary for historical browser-flow events. No future client-submitted event can manufacture a legacy grant. */
export const LEGACY_END = '2026-10-16T07:15:00.000Z';
let __aioCFReady_schemaInit = false;
export function response(data,status=200) {return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});}
export function fail(status,message){return Object.assign(new Error(message),{status});}
export async function initAccess(env){
  // AIO_CF_PROMISE_LOGIN_FIX_V1_20261119: request-bound D1 Promise is NEVER cached between HTTP requests.
  if (__aioCFReady_schemaInit) return true;
  let schemaInit = null;

  await ensureSchema(env);
  if(!schemaInit) schemaInit=(async()=>env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_access_account_grants (
      user_id TEXT PRIMARY KEY, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      source TEXT NOT NULL, reference TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_access_account_flows (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, method TEXT NOT NULL,
      created_ms INTEGER NOT NULL, opened_ms INTEGER NOT NULL DEFAULT 0,
      completed_ms INTEGER NOT NULL DEFAULT 0)`),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_access_receipts (
      email_hash TEXT NOT NULL, paid_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'buycoffee', reference TEXT NOT NULL,
      created_at TEXT NOT NULL, PRIMARY KEY(email_hash,paid_at))`),
    env.COMMUNITY_DB.prepare(`CREATE INDEX IF NOT EXISTS idx_aio_access_flows_user ON aio_access_account_flows(user_id,created_ms)`),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_access_approval_requests (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, method TEXT NOT NULL,
      flow_id TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL, priority_message TEXT, priority_sent_at TEXT,
      reviewed_by TEXT, reviewed_at TEXT, review_reason TEXT,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_access_approvals_queue ON aio_access_approval_requests(status,created_at)'),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_access_approvals_user ON aio_access_approval_requests(user_id,created_at)'),
  ]))().catch(e=>{schemaInit=null;throw e;});
  await schemaInit;
  __aioCFReady_schemaInit = true; // AIO_CF_PROMISE_LOGIN_FIX_V1_20261119
}
export function warsawDay(date=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const m=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${m.year}-${m.month}-${m.day}`;
}
export async function sessionUser(request,env){
  // A missing session cookie can only select the guest path. Presence alone
  // never grants anything. Avoid schema setup for cookie-less traffic.
  if(!(request.headers.get('Cookie')||'').split(';').some(x=>x.trim().startsWith('aio_community_session=')))return null;
  const s=await getSession(request,env,{touch:false,allowUnverified:true});
  return s && !s.blocked && !s.banned ? s.user : null;
}
async function userEmailHash(env,userId){
  const row=await env.COMMUNITY_DB.prepare('SELECT email FROM community_auth WHERE user_id=? LIMIT 1').bind(userId).first();
  return row?.email?await sha256(String(row.email).trim().toLowerCase()):null;
}
async function putGrant(env,userId,startedAt,source,reference=''){
  const t=Date.parse(startedAt);if(!Number.isFinite(t))throw fail(400,'Niepoprawna data odblokowania.');
  const issued=new Date(t).toISOString(),expires=new Date(t+SUPPORT_MS).toISOString();
  await env.COMMUNITY_DB.prepare(`INSERT INTO aio_access_account_grants(user_id,issued_at,expires_at,source,reference,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
    issued_at=excluded.issued_at, expires_at=excluded.expires_at,
    source=excluded.source, reference=excluded.reference,updated_at=excluded.updated_at
    WHERE excluded.expires_at > aio_access_account_grants.expires_at`)
    .bind(userId,issued,expires,source,String(reference).slice(0,160),new Date().toISOString()).run();
  return {expires_at:expires};
}
export async function recoverForUser(env,userId){
  // Only a verified BuyCoffee receipt imported by the OWNER may restore an entitlement.
  // Historical browser events ('access_unlocked') are not proof of payment and must
  // NEVER mint or renew a grant. Keep the events in D1 for owner's manual review.
  const h=await userEmailHash(env,userId);
  if(h){
    const receipt=await env.COMMUNITY_DB.prepare(`SELECT paid_at,reference FROM aio_access_receipts WHERE email_hash=? ORDER BY expires_at DESC LIMIT 1`).bind(h).first();
    if(receipt) await putGrant(env,userId,receipt.paid_at,'verified_receipt',receipt.reference);
  }
}
/* Sole site owner: derive both account role and owner ID from server-side D1/config.
 * Never trust email, display name, browser flags or a generic moderator role.
 */
async function isDownloadOwner(env,userId){
  const record=await env.COMMUNITY_DB.prepare('SELECT role FROM community_profiles WHERE id=? LIMIT 1').bind(userId).first();
  return record?.role==='admin' && await isOwnerId(env,userId,record.role);
}
export async function getStatus(env,userId){
  await initAccess(env);
  const ev=await emailVerificationStatus(env,userId);
  if(ev.required) return {authenticated:true,email_verified:false,email_verification_required:true,
    active:false,vip:false,expires_at:null,source:null};
  // Owner access has no expiry.
  // Email verification above remains mandatory for the owner too.
  if(await isDownloadOwner(env,userId))return {
    authenticated:true,email_verified:true,email_verification_required:false,
    owner:true,unlimited:true,active:true,vip:false,expires_at:null,source:'site_owner'
  };
  await recoverForUser(env,userId);
  const netReview=await pendingMultikontaReview(env,userId);
  const vip=await getVipStatus(env,userId);
  if(vip.active)return {authenticated:true,email_verified:true,active:true,vip:true,expires_at:vip.expires_at,
    source:'owner_vip'};
  const grant=await env.COMMUNITY_DB.prepare('SELECT expires_at,source FROM aio_access_account_grants WHERE user_id=?').bind(userId).first();
  const trusted=['verified_receipt','owner_verified_support','owner_manual_grant'].includes(String(grant?.source||''));
  const active=!!grant&&trusted&&Date.parse(grant.expires_at)>Date.now();
  return {authenticated:true,email_verified:true,active,vip:false,expires_at:active?grant.expires_at:null,
    source:active?grant.source:null,review_pending:!active&&!!netReview};
}
export async function startFlow(env,userId,method){
  if(!['buycoffee','revolut','kofi'].includes(method))throw fail(400,'Nieprawidłowa metoda wsparcia.');
  const id=crypto.randomUUID(),now=Date.now();
  await env.COMMUNITY_DB.prepare('INSERT INTO aio_access_account_flows(id,user_id,method,created_ms) VALUES(?,?,?,?)').bind(id,userId,method,now).run();
  return {flow_id:id};
}
export async function flowOpened(env,userId,id){
  const now=Date.now();
  const r=await env.COMMUNITY_DB.prepare(`UPDATE aio_access_account_flows SET opened_ms=?
    WHERE id=? AND user_id=? AND opened_ms=0 AND completed_ms=0 AND created_ms>=?`).bind(now,id,userId,now-900000).run();
  if(!r.meta?.changes)throw fail(409,'Ta sesja wsparcia nie istnieje lub wygasła.');
  return {ok:true};
}
export async function flowComplete(env,userId,id,payerMethod,payerIdentifier){
  // Identyfikator przekazany przez wspierającego służy TYLKO do ręcznej weryfikacji.
  // Nie jest potwierdzeniem wpłaty, a zakończenie procesu nie nadaje grantu.
  const selected=String(payerMethod||'').trim().toLowerCase();
  const identity=String(payerIdentifier||'').trim().replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,160);
  if(!['buycoffee','revolut','kofi'].includes(selected))throw fail(400,'Wybierz metodę faktycznie wykonanej wpłaty.');
  if(identity.length<3)throw fail(400,'Podaj e-mail lub nazwę użyte przy wpłacie (minimum 3 znaki).');
  if(/(?:\b\d[ -]?){13,19}\b/.test(identity))throw fail(400,'Nie wpisuj numerów kart ani danych finansowych. Podaj nazwę lub e-mail.');

  const now=Date.now();
  const r=await env.COMMUNITY_DB.prepare(`UPDATE aio_access_account_flows SET completed_ms=?
    WHERE id=? AND user_id=? AND completed_ms=0 AND opened_ms>0 AND opened_ms<=? AND created_ms>=?`)
    .bind(now,id,userId,now,now-900000).run();
  if(!r.meta?.changes)throw fail(409,'Nie otwarto strony wsparcia albo sesja wygasła. Rozpocznij ponownie.');
  // Sam powrót ze strony wsparcia NIE potwierdza przelewu.
  // Twórz tylko jeden aktywny wniosek dla danego konta; nie zalewaj panelu spamem.
  const flow=await env.COMMUNITY_DB.prepare('SELECT method FROM aio_access_account_flows WHERE id=? AND user_id=?').bind(id,userId).first();
  const requestId=crypto.randomUUID();
  const createdAt=new Date(now).toISOString();
  const paymentNote='DANE DO WERYFIKACJI WPŁATY\nMetoda: '+({buycoffee:'BuyCoffee',revolut:'Revolut',kofi:'Ko-fi'})[selected]
    +'\nE-mail lub nazwa użyte przy wpłacie: '+identity+'\nŹródło: oświadczenie użytkownika; wpłata wymaga ręcznego potwierdzenia.';
  const queued=await env.COMMUNITY_DB.prepare(`INSERT INTO aio_access_approval_requests
    (id,user_id,method,flow_id,status,created_at,priority_message)
    SELECT ?,?,?,?,'pending',?,?
    WHERE NOT EXISTS (SELECT 1 FROM aio_access_approval_requests WHERE user_id=? AND status='pending')`)
    .bind(requestId,userId,selected,id,createdAt,paymentNote,userId).run();
  let entryId=requestId;
  if(Number(queued.meta?.changes||0)===1){
    try { await createListNotice(env,{senderId:userId,kind:'contact',
      subject:'Nowe zgłoszenie wsparcia — AIO Access',
      body:'Użytkownik zakończył ścieżkę wsparcia. Do sprawdzenia faktyczna wpłata. Metoda: '+(flow?.method||'nieznana')+'. Numer zgłoszenia: '+requestId}); }
    catch(e){ console.error('AIO Access: zgłoszenie zapisane, ale powiadomienie skrzynki niedostępne',String(e?.message||e)); }
  }else{
    const existing=await env.COMMUNITY_DB.prepare("SELECT id FROM aio_access_approval_requests WHERE user_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1").bind(userId).first();
    if(existing)entryId=existing.id;
  }
  return {ok:true,pending_confirmation:true,request_id:entryId,
    message:'Zgłoszenie przekazano do weryfikacji. Standardowo rozpatrujemy wpłaty w 1–2 h, gdy administrator jest dostępny; nie jest to automatyczne odblokowanie.'};
}
export async function registerReceipt(env,email,paidAt,reference){
  const value=String(email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw fail(400,'Podaj adres e-mail wskazany w potwierdzeniu wpłaty.');
  const t=Date.parse(paidAt);if(!Number.isFinite(t) || t>Date.now()+120000 || t<Date.parse(ROLLOUT))throw fail(400,'Data wpłaty jest nieprawidłowa albo wcześniejsza od wdrożenia.');
  const issued=new Date(t).toISOString(), expires=new Date(t+SUPPORT_MS).toISOString();
  const h=await sha256(value);
  await env.COMMUNITY_DB.prepare(`INSERT INTO aio_access_receipts(email_hash,paid_at,expires_at,method,reference,created_at)
    VALUES(?,?,?,'buycoffee',?,?) ON CONFLICT(email_hash,paid_at) DO NOTHING`)
    .bind(h,issued,expires,String(reference||'Potwierdzenie BuyCoffee').slice(0,160),new Date().toISOString()).run();
  const user=await env.COMMUNITY_DB.prepare('SELECT user_id FROM community_auth WHERE lower(email)=? LIMIT 1').bind(value).first();
  if(user?.user_id){
    await putGrant(env,user.user_id,issued,'verified_receipt',reference||'BuyCoffee');
    await env.COMMUNITY_DB.prepare(`UPDATE aio_access_approval_requests
      SET status='approved',reviewed_at=?,review_reason='Zweryfikowane potwierdzenie BuyCoffee'
      WHERE user_id=? AND status='pending'`).bind(new Date().toISOString(),user.user_id).run();
  }
  return {ok:true,matched_account:!!user?.user_id,expires_at:expires};
}
