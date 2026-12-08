/* Self-service rights. Identity always comes from a server-side session, not a
 * submitted email/ID. The restricted appeal cookie grants only rights requests.
 * Direct account deletion is opt-in via a mailbox code; complex cases are queued.
 */
import {getSession,getOwnerId,requireAdmin,sha256,randomToken,clearSessionCookie} from '../_community.js';
import {readAppealSession} from '../_aio_appeal_session_v2.js';
import {getStatus} from '../_aio_account_access.js';
import {activeSharedHold} from '../_aio_security_journal.js';
import {ensureListInbox,sendListNoticeEmail} from '../_aio_list_notice.js';
import {sendWpSmtp,wpSmtpReady} from '../_aio_wp_smtp.js';
import {deleteAccountSafely} from '../_aio_delete_account_v1.js';
import {forgetRecovery,recoveryEnabled} from '../_aio_quota_recovery_v1.js';
import {ensureGuestDeleteProof,guestMailboxProof} from '../_aio_guest_delete_proof.js';
const HEAD={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','vary':'Cookie','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const out=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...HEAD,...extra}});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const DAY=86400000;
const directEnabled=env=>String(env?.AIO_SELF_DELETE_ENABLED||'')==='1';
const SUBJECTS={request_delete:'[RODO AIO] Wniosek o usunięcie konta',request_copy:'[RODO AIO] Wniosek o kopię danych',request_review:'[AIO] Wniosek o weryfikację ograniczenia',request_objection:'[RODO AIO] Sprzeciw wobec retencji danych'};
const sameOrigin=req=>req.headers.get('Origin')===new URL(req.url).origin&&req.headers.get('Sec-Fetch-Site')!=='cross-site';
function error(e){const status=[400,401,403,404,409,415,429,503].includes(e?.status)?e.status:500;return out({ok:false,error:status===500?'Nie udało się wykonać operacji. Skorzystaj z kontaktu RODO.':String(e.message||'Operacja niedostępna.')},status);}
async function schema(env){const db=env.COMMUNITY_DB;await db.batch([
 db.prepare(`CREATE TABLE IF NOT EXISTS aio_self_delete_challenges_v1 (
  user_id TEXT PRIMARY KEY, code_hash TEXT, expires_ms INTEGER NOT NULL, sent_ms INTEGER NOT NULL,
  day_ms INTEGER NOT NULL, sent_count INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)`),
 db.prepare(`CREATE TABLE IF NOT EXISTS aio_self_delete_media_v1 (
  user_id TEXT PRIMARY KEY, deleted_ms INTEGER NOT NULL, checked_ms INTEGER NOT NULL DEFAULT 0)`)
 ]);}
async function principal(req,env){
 // Never let one account's restricted portal act on a different signed-in
 // account. A fresh restricted login clears an older member cookie.
 const hasNormal=(req.headers.get('Cookie')||'').split(';').some(part=>part.trim().startsWith('aio_community_session='));
 const s=hasNormal?await getSession(req,env,{touch:false,allowUnverified:true,allowRename:true}):null;
 const limited=await readAppealSession(req,env);
 if(limited?.id&&s?.user?.id&&limited.id!==s.user.id)
   throw fail(409,'W tej przeglądarce są dwie różne sesje. Zaloguj się ponownie na właściwe konto przed złożeniem wniosku.');
 const id=limited?.id||s?.user?.id;
 if(!id||!UUID.test(id))throw fail(401,'Zaloguj się na konto AIO (także zablokowane) lub skorzystaj z kontaktu RODO.');
 const p=await env.COMMUNITY_DB.prepare(`SELECT p.id,p.role,p.display_name,p.banned_until,a.email FROM community_profiles p JOIN community_auth a ON a.user_id=p.id WHERE p.id=?`).bind(id).first();
 if(!p)throw fail(401,'Konto nie istnieje.');
 const owner=id===await getOwnerId(env)||p.role!=='user';
 const restricted=!!(limited||s?.blocked||s?.banned||(p.banned_until&&Date.parse(p.banned_until)>Date.now()));
 return {id,p,owner,restricted,s};
}
function restriction(u){
 if(u.s?.strict_v42)return 'Ograniczenie związane z regułą wielu kont / wspólnej sieci. Możesz wnieść odwołanie.';
 if(u.s?.ip_policy||u.s?.blocked)return 'Ograniczenie dotyczące sieci lub adresu IP. Możesz wnieść odwołanie.';
 return 'Dostęp do konta jest ograniczony. Poproś o indywidualne uzasadnienie i ponowną weryfikację.';
}
async function queue(env,u,action,confirmed=false){
 const subject=SUBJECTS[action];if(!subject)throw fail(400,'Nieznana operacja.');
 await ensureListInbox(env);
 const db=env.COMMUNITY_DB,now=new Date().toISOString(),id=crypto.randomUUID();
 const body=action==='request_delete'?'Użytkownik rozpoczął procedurę usunięcia konta.'+(confirmed?' Potwierdził dostęp do skrzynki e-mail kodem jednorazowym.':' Przed wykonaniem potwierdź tożsamość w proporcjonalny sposób.')+' Sprawdź D1, R2, publikacje, uprawnienia, retencję i ewentualne roszczenia.':action==='request_copy'?'Użytkownik wnioskuje o kopię swoich danych. Potwierdź tożsamość i przekaż dane bez ujawniania danych innych osób.':action==='request_objection'?'Użytkownik wnosi sprzeciw wobec zachowania danych do przeciwdziałania nadużyciom. Rozpatrz indywidualnie, w tym podstawę i okres retencji.':'Użytkownik prosi o indywidualne uzasadnienie ograniczenia i ponowną weryfikację. Nie zmieniono blokady.';
 // A separate rights request is not subject to the ordinary contact-message cap.
 // One unresolved request per subject, including concurrent submissions.
 const result=await db.prepare(`INSERT INTO aio_list_inbox(id,sender_id,kind,subject,body,status,created_at,email_status)
 SELECT ?,?,'contact',?,?,'new',?,'disabled' WHERE EXISTS(SELECT 1 FROM community_profiles WHERE id=?)
 AND NOT EXISTS(SELECT 1 FROM aio_list_inbox WHERE sender_id=? AND subject=? AND status<>'replied')`)
 .bind(id,u.id,subject,body,now,u.id,u.id,subject).run();
 if(!Number(result.meta?.changes||0)){if(confirmed)await db.prepare("UPDATE aio_list_inbox SET body=? WHERE sender_id=? AND subject=? AND status<>'replied'").bind(body,u.id,subject).run();return {ok:true,queued:true,duplicate:true,message:'Wniosek już oczekuje w Skrzynce AIO.'};}
 const mail=await sendListNoticeEmail(env,{id,kind:'contact',subject,body}).catch(()=> 'error');
 await db.prepare('UPDATE aio_list_inbox SET email_status=? WHERE id=?').bind(mail,id).run().catch(()=>{});
 return {ok:true,queued:true,message:'Wniosek zapisano w Skrzynce AIO. Odpowiedź i status będą dostępne na tym koncie. Samo zgłoszenie nie usuwa konta.'};
}
async function challengeHash(u,code){return sha256('aio-self-delete:v1:'+u.id+':'+String(u.p.email).trim().toLowerCase()+':'+code);}
async function sendCode(env,u){
 if(!directEnabled(env))throw fail(409,'Automatyczne usunięcie nie jest aktywne. Złóż wniosek w tym panelu.');
 if(u.owner)throw fail(403,'Konto właściciela jest chronione przed samodzielnym usunięciem.');
 if(!wpSmtpReady(env))throw fail(503,'Wysyłka kodów niedostępna. Możesz złożyć wniosek bez kodu.');
 await schema(env);const db=env.COMMUNITY_DB,now=Date.now(),code=randomToken(32),hash=await challengeHash(u,code);
 const r=await db.prepare(`INSERT INTO aio_self_delete_challenges_v1(user_id,code_hash,expires_ms,sent_ms,day_ms,sent_count,attempts)
 VALUES(?,?,?,?,?,1,0) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_ms=excluded.expires_ms,
 sent_ms=excluded.sent_ms,day_ms=CASE WHEN day_ms<=? THEN excluded.day_ms ELSE day_ms END,
 sent_count=CASE WHEN day_ms<=? THEN 1 ELSE sent_count+1 END,attempts=0
 WHERE sent_ms<=? AND (day_ms<=? OR sent_count<3)`).bind(u.id,hash,now+15*60000,now,now,now-DAY,now-DAY,now-180000,now-DAY).run();
 if(!Number(r.meta?.changes||0))throw fail(429,'Kod można wysłać co 3 minuty, maksymalnie 3 razy w ciągu 24 godzin.');
 try{await sendWpSmtp(env,{to:u.p.email,subject:'AIO TunerHub — potwierdzenie usunięcia konta',text:'Otrzymaliśmy prośbę o usunięcie Twojego konta AIO. Kod jest ważny 15 minut. Wklej go wyłącznie w panelu Twoje prawa, aby potwierdzić operację. Nie udostępniaj kodu innym osobom. Jeżeli nie prosiłeś o usunięcie, zignoruj wiadomość.\n\n'+code});}
 catch{await db.prepare('UPDATE aio_self_delete_challenges_v1 SET code_hash=NULL,expires_ms=0 WHERE user_id=? AND code_hash=?').bind(u.id,hash).run().catch(()=>{});throw fail(503,'Nie udało się wysłać kodu. Złóż wniosek w panelu lub spróbuj później.');}
 return {ok:true,message:'Kod wysłano na e-mail przypisany do konta. Jest ważny przez 15 minut.'};
}
async function tables(db){return new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(x=>x.name));}
// All complex cases require owner review; these static table/column names never
// come from the client. A fail-closed guard rechecks them inside the delete batch.
function simpleAccountFilter(existing){
 const checks=[['community_posts','author_id'],['community_comments','author_id'],['community_chat_messages','author_id'],['aio_list_submissions','user_id'],['aio_vip_grants','user_id'],['aio_access_account_grants','user_id'],['aio_access_approval_requests','user_id'],['aio_access_account_flows','user_id']];
 return checks.filter(([t])=>existing.has(t)).map(([t,c])=>`NOT EXISTS(SELECT 1 FROM ${t} WHERE ${c}=p.id)`).join(' AND ');
}
function mediaPrefixes(uid){return [uid+'/', 'aio-list-submissions/'+uid+'/'];}
async function mediaEmpty(env,uid){
 if(!env.COMMUNITY_MEDIA?.list)return false;
 for(const prefix of mediaPrefixes(uid)){const r=await env.COMMUNITY_MEDIA.list({prefix,limit:1});if(!Array.isArray(r.objects)||r.objects.length||r.truncated)return false;}
 return true;
}
async function mediaCheck(env,uid,now=Date.now()){
 // A late upload already authorized before the D1 commit can finish afterwards.
 // Keep the marker at least one day and never claim that backups have been erased.
 if(!UUID.test(uid))throw fail(400,'Nieprawidłowy identyfikator.');
 const db=env.COMMUNITY_DB;
 const row=await db.prepare('SELECT deleted_ms FROM aio_self_delete_media_v1 WHERE user_id=?').bind(uid).first();
 if(!row||await db.prepare('SELECT id FROM community_profiles WHERE id=?').bind(uid).first())throw fail(409,'Nie potwierdzono usunięcia konta.');
 if(!env.COMMUNITY_MEDIA?.list||!env.COMMUNITY_MEDIA?.delete)throw fail(503,'Brak zasobu R2.');
 let remains=false;
 for(const prefix of mediaPrefixes(uid)){
  const r=await env.COMMUNITY_MEDIA.list({prefix,limit:100});
  if(!Array.isArray(r.objects))throw fail(503,'Niepełna odpowiedź R2.');
  const keys=r.objects.map(o=>o.key);
  if(keys.some(k=>typeof k!=='string'||!k.startsWith(prefix)))throw fail(503,'Nieoczekiwany klucz R2.');
  if(keys.length)await env.COMMUNITY_MEDIA.delete(keys);
  if(r.truncated||keys.length)remains=true;
 }
 if(!remains&&now-Number(row.deleted_ms)>=DAY)await db.prepare('DELETE FROM aio_self_delete_media_v1 WHERE user_id=?').bind(uid).run();
 else await db.prepare('UPDATE aio_self_delete_media_v1 SET checked_ms=? WHERE user_id=?').bind(now,uid).run();
 return !remains;
}
// AIO Delete Confirmation V1: send only after the central D1 transaction succeeds.
async function finishDeleted(env,uid,email,ownerAction=false){
 let mailSent=false;
 try{
  if(wpSmtpReady(env)){
   const result=await sendWpSmtp(env,{to:email,subject:'AIO TunerHub — konto zostało usunięte',text:'Konto AIO TunerHub zostało usunięte na Twoją prośbę. Dostęp do konta i aktywne sesje zostały zakończone. Jeżeli niektóre dane muszą być jeszcze przechowywane zgodnie z prawem lub w kopiach zapasowych, podlegają odrębnym zasadom.\n\nAIO TunerHub'});
   mailSent=result?.accepted===true;
  }
 }catch{/* Deletion is already committed. Do not retry the destructive operation. */}
 let mediaOK=false;try{mediaOK=await mediaCheck(env,uid);}catch{}
 const message='Konto i sesje usunięto.'+(mailSent?' Potwierdzenie przyjął serwer pocztowy.':' Nie udało się potwierdzić wysyłki e-mail.')+(ownerAction?' Kontrola R2 pozostaje w kolejce.':'');
 return {ok:true,deleted:true,mail_sent:mailSent,media_cleanup_pending:true,media_check_ok:mediaOK,message,...(ownerAction&&!mailSent?{confirmation_email:email}:{})};
}
async function approveDeleteRequest(env,body){
 if(body.confirm!==true||body.verified_identity!==true||!UUID.test(String(body.request_id||''))||typeof body.expected_name!=='string')throw fail(400,'Potwierdź tożsamość wnioskodawcy, adres e-mail i usunięcie konta.');
 await ensureListInbox(env);await schema(env);
 const db=env.COMMUNITY_DB,owner=await getOwnerId(env);
 if(!owner)throw fail(503,'Nie potwierdzono konfiguracji właściciela.');
 await ensureGuestDeleteProof(db);
 const row=await db.prepare(`SELECT m.id request_id,m.body,p.id,p.role,p.display_name,a.email,g.mailbox_hash,g.user_id as proof_user
 FROM aio_list_inbox m JOIN community_profiles p ON p.id=m.sender_id JOIN community_auth a ON a.user_id=p.id
 LEFT JOIN aio_guest_delete_proofs_v1 g ON g.request_id=m.id
 WHERE m.id=? AND m.kind='contact' AND m.subject=? AND m.status IN ('new','read')`).bind(body.request_id,SUBJECTS.request_delete).first();
 if(!row||!UUID.test(row.id)||row.id===owner||row.role!=='user')throw fail(409,'Wniosek nie jest aktywny lub konto jest chronione.');
 if(row.display_name!==body.expected_name)throw fail(409,'Dane konta zmieniły się. Odśwież skrzynkę.');
 if(row.mailbox_hash&&(row.proof_user!==row.id||row.mailbox_hash!==await guestMailboxProof(row.id,row.email)))
  throw fail(409,'Adres konta zmienił się po złożeniu wniosku. Poproś o nowy wniosek.');
 // The ordinary contact endpoint can submit the same subject. Require explicit owner
 // verification of identity and mailbox, never treat message text as proof of OTP.
 const existing=await tables(db);
 const listFilter=existing.has('aio_list_submissions')?" AND NOT EXISTS(SELECT 1 FROM aio_list_submissions l WHERE l.user_id=p.id AND l.status IN ('published','publishing','removing','editing','applied'))":'';
 if(listFilter&&!await db.prepare(`SELECT p.id FROM community_profiles p WHERE p.id=?${listFilter}`).bind(row.id).first())throw fail(409,'Konto ma opublikowaną lub przetwarzaną listę. Najpierw zakończ jej moderację i rozlicz publikację.');
 // Check request, owner exclusion, role, name and current mailbox again in the
 // SAME transaction as deletion, quota preservation and the R2 cleanup marker.
 const guard=db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM community_profiles p JOIN community_auth a ON a.user_id=p.id JOIN aio_list_inbox m ON m.sender_id=p.id
 WHERE p.id=? AND p.id<>? AND p.role='user' AND p.display_name=? AND a.email=?
 AND m.id=? AND m.kind='contact' AND m.subject=? AND m.status IN ('new','read') AND m.body=?${listFilter})
 THEN 1 ELSE json_extract('AIO_OWNER_DELETE_REQUEST_GUARD_DENIED','$') END AS authorized`).bind(row.id,owner,row.display_name,row.email,row.request_id,SUBJECTS.request_delete,row.body);
 const marker=db.prepare('INSERT INTO aio_self_delete_media_v1(user_id,deleted_ms) VALUES(?,?)').bind(row.id,Date.now());
 await deleteAccountSafely(env,row.id,{guardStatement:guard,preDeleteStatements:[marker]});
 return finishDeleted(env,row.id,row.email,true);
}

async function confirmDelete(env,u,code){
 if(!directEnabled(env))throw fail(409,'Automatyczne usunięcie nie jest aktywne. Złóż wniosek.');
 if(u.owner)throw fail(403,'Konto właściciela jest chronione.');
 if(typeof code!=='string'||code.length<32||code.length>128||!/^[A-Za-z0-9_+\/=\-]+$/.test(code))throw fail(400,'Wklej cały kod z wiadomości e-mail.');
 await schema(env);const db=env.COMMUNITY_DB,now=Date.now(),hash=await challengeHash(u,code);
 const valid=await db.prepare('SELECT user_id FROM aio_self_delete_challenges_v1 WHERE user_id=? AND code_hash=? AND expires_ms>? AND attempts<5').bind(u.id,hash,now).first();
 if(!valid){await db.prepare('UPDATE aio_self_delete_challenges_v1 SET attempts=attempts+1 WHERE user_id=? AND expires_ms>? AND attempts<5').bind(u.id,now).run();throw fail(400,'Kod jest nieprawidłowy, wygasł lub przekroczono limit prób.');}
 const existing=await tables(db),filter=simpleAccountFilter(existing);
 // Reconcile any live paid receipt before allowing a simple deletion. If the
 // account is blocked or unverified, use owner review rather than bypass it.
 let state=null;try{state=!u.restricted?await getStatus(env,u.id):null;}catch{}
 const verified=existing.has('aio_email_verifications')&&await db.prepare("SELECT 1 yes FROM aio_email_verifications WHERE user_id=? AND verified_at IS NOT NULL AND verified_at<>''").bind(u.id).first();
 const simple=verified&&state&&state.email_verified===true&&!state.active&&state.owner!==true&&state.review_pending!==true&&await db.prepare(`SELECT p.id FROM community_profiles p WHERE p.id=? AND p.role='user' AND COALESCE(p.avatar_key,'')=''${filter?' AND '+filter:''}`).bind(u.id).first();
 let empty=false;try{empty=!!simple&&await mediaEmpty(env,u.id);}catch{}
 if(!empty){const res=await queue(env,u,'request_delete',true);await db.prepare('UPDATE aio_self_delete_challenges_v1 SET code_hash=NULL,expires_ms=0 WHERE user_id=? AND code_hash=?').bind(u.id,hash).run();return res;}
 const owner=await getOwnerId(env),currentTables=await tables(db),guardFilter=simpleAccountFilter(currentTables);
 if(!owner)throw fail(503,'Nie potwierdzono konfiguracji właściciela. Złóż wniosek.');
 const guard=db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM community_profiles p JOIN community_auth a ON a.user_id=p.id JOIN aio_self_delete_challenges_v1 c ON c.user_id=p.id
 WHERE p.id=? AND p.id<>? AND p.role='user' AND a.email=? AND COALESCE(p.avatar_key,'')='' AND c.code_hash=? AND c.expires_ms>? AND c.attempts<5${guardFilter?' AND '+guardFilter:''})
 THEN 1 ELSE json_extract('AIO_SELF_DELETE_GUARD_DENIED','$') END AS authorized`).bind(u.id,owner,u.p.email,hash,Date.now());
 const marker=db.prepare('INSERT INTO aio_self_delete_media_v1(user_id,deleted_ms) VALUES(?,?)').bind(u.id,Date.now());
 await deleteAccountSafely(env,u.id,{guardStatement:guard,preDeleteStatements:[marker]});
 return finishDeleted(env,u.id,u.p.email);
}
export async function onRequestGet({request,env}){try{
 const u=await principal(request,env),db=env.COMMUNITY_DB;await ensureListInbox(env);
 const items=await db.prepare(`SELECT subject,status,created_at,replied_at,admin_reply FROM aio_list_inbox WHERE sender_id=? AND subject IN (?,?,?,?) ORDER BY created_at DESC LIMIT 20`).bind(u.id,...Object.values(SUBJECTS)).all();
 let status=null,hold=null;
 if(!u.restricted){try{status=await getStatus(env,u.id);if(!u.owner)hold=await activeSharedHold(env,request,u.id);}catch{status=null;}}
 const reason=u.restricted?restriction(u):hold?'Pobieranie wstrzymane do weryfikacji współdzielenia konta lub połączenia.':status?.review_pending?'Oczekiwanie na weryfikację konta.':status?.email_verification_required?'Wymagane potwierdzenie e-maila.':status?'Brak wykrytego ograniczenia konta w tym odczycie.':'Status dostępu chwilowo niedostępny.';
 const sessions=await db.prepare("SELECT COUNT(*) n FROM community_sessions WHERE user_id=? AND datetime(expires_at)>datetime('now')").bind(u.id).first();
 return out({ok:true,account:u.p.display_name,owner:u.owner,restricted:u.restricted||!!hold||!!status?.review_pending||!!status?.email_verification_required,reason,sessions:Number(sessions?.n||0),free_remaining:u.restricted||hold||status?.review_pending?null:status?.free_remaining??null,free_resets_at:status?.free_resets_at??null,items:items.results||[],direct_delete:directEnabled(env)&&!u.owner,quota_recovery:recoveryEnabled(env)});
 }catch(e){return error(e);}}
export async function onRequestPost({request,env}){try{
 if(!sameOrigin(request))throw fail(403,'Niedozwolone źródło żądania.');
 if(!String(request.headers.get('Content-Type')||'').includes('application/json'))throw fail(415,'Wymagany JSON.');
 const body=await request.json().catch(()=>null);if(!body||typeof body.action!=='string')throw fail(400,'Nieprawidłowe żądanie.');
 const action=body.action;
 if(action==='approve_delete_request'){
  await requireAdmin(request,env,true);
  return out(await approveDeleteRequest(env,body));
 }
 if(action==='forget_quota'||action==='media_cleanup'){
  await requireAdmin(request,env,true);if(body.confirm!==true)throw fail(400,'Potwierdź operację.');
  if(action==='forget_quota')return out({ok:true,removed:await forgetRecovery(env,body.email)});
  await schema(env);const rows=await env.COMMUNITY_DB.prepare('SELECT user_id FROM aio_self_delete_media_v1 ORDER BY checked_ms,deleted_ms LIMIT 25').all();let checked=0,errors=0;
  for(const row of rows.results||[]){try{await mediaCheck(env,row.user_id);checked++;}catch{errors++;}}
  return out({ok:true,checked,errors});
 }
 const u=await principal(request,env);
 if(action==='logout_all'){
  if(body.confirm!==true)throw fail(400,'Potwierdź zakończenie sesji.');
  const db=env.COMMUNITY_DB,existing=await tables(db),steps=[db.prepare('DELETE FROM community_sessions WHERE user_id=?').bind(u.id)];
  if(existing.has('aio_appeal_sessions_v2'))steps.push(db.prepare('DELETE FROM aio_appeal_sessions_v2 WHERE user_id=?').bind(u.id));
  await db.batch(steps);const response=out({ok:true,message:'Zakończono wszystkie sesje Twojego konta.'},200,{'Set-Cookie':clearSessionCookie()});response.headers.append('Set-Cookie','aio_appeal_session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');return response;
 }
 if(action==='send_delete_code'){if(body.confirm!==true)throw fail(400,'Potwierdź zamiar usunięcia konta.');return out(await sendCode(env,u));}
 if(action==='confirm_delete'){
  if(body.confirm!==true)throw fail(400,'Potwierdź nieodwracalną operację.');
  const result=await confirmDelete(env,u,body.code);
  const response=out(result,200,result.deleted?{'Set-Cookie':clearSessionCookie()}:{});if(result.deleted)response.headers.append('Set-Cookie','aio_appeal_session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');return response;
 }
 if(!Object.hasOwn(SUBJECTS,action)||body.confirm!==true)throw fail(400,'Potwierdź żądanie.');
 if(action==='request_delete'&&u.owner)throw fail(403,'Konto właściciela jest chronione.');
 return out(await queue(env,u,action));
 }catch(e){return error(e);}}
