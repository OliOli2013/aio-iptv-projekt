/* A mailbox code can only open an owner-review request. No session or deletion authority. */
import {ensureSchema,getOwnerId,sha256,randomToken,cleanEmail} from '../_community.js';
import {ensureListInbox,sendListNoticeEmail} from '../_aio_list_notice.js';
import {sendWpSmtp,wpSmtpReady} from '../_aio_wp_smtp.js';
import {GUEST_DELETE_SUBJECT,guestMailboxProof,ensureGuestDeleteProof} from '../_aio_guest_delete_proof.js';

const HEAD={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const out=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:HEAD});
const deny=(status,error)=>out({ok:false,error},status);
const DAY=86400000,HOUR=3600000,MINUTE=60000;
const CODE_SENT='Jeśli podany adres jest przypisany do konta, sprawdź pocztę i folder Spam. Kod jest ważny 15 minut.';
const CODE_INVALID='Kod jest nieprawidłowy, wygasł lub nie pasuje do podanego e-maila.';
const BG='Wniosek złożony bez logowania. Dostęp do adresu przypisanego do wskazanego konta potwierdzono kodem jednorazowym. Nie usuwa to konta automatycznie. Sprawdź tożsamość i dokładne konto przed zatwierdzeniem.';
const sessionCookie=req=>(req.headers.get('Cookie')||'').split(';').some(x=>/^\s*aio_(?:community_session|appeal_session)=/.test(x));

async function ensureGuest(db){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS aio_guest_delete_limits_v1 (
    k TEXT PRIMARY KEY, period_ms INTEGER NOT NULL, n INTEGER NOT NULL)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS aio_guest_delete_codes_v1 (
    user_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_ms INTEGER NOT NULL,
    sent_ms INTEGER NOT NULL, period_ms INTEGER NOT NULL, sends INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)`)
 ]);
}
async function take(db,key,now,window,limit){
 const changed=await db.prepare(`INSERT INTO aio_guest_delete_limits_v1(k,period_ms,n) VALUES (?,?,1)
  ON CONFLICT(k) DO UPDATE SET period_ms=CASE WHEN period_ms<=? THEN excluded.period_ms ELSE period_ms END,
  n=CASE WHEN period_ms<=? THEN 1 ELSE n+1 END WHERE period_ms<=? OR n<?`)
  .bind(key,now,now-window,now-window,now-window,limit).run();
 return Number(changed.meta?.changes||0)===1;
}
const codeProof=(id,email,code)=>sha256('aio-guest-delete-code:v1:'+id+':'+cleanEmail(email)+':'+code);
export function onRequestGet({env}){return out({ok:true,email_code_available:wpSmtpReady(env)});}
export async function onRequestPost(context){
 const {request,env}=context;
 try{
  if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Sec-Fetch-Site')==='cross-site')
   return deny(403,'Niedozwolone źródło żądania.');
  if(sessionCookie(request))return deny(409,'Sprawy zalogowanego konta załatwisz w Moim koncie. Aby złożyć wniosek bez logowania, użyj prywatnego okna bez aktywnej sesji.');
  if(!request.headers.get('Content-Type')?.includes('application/json'))return deny(415,'Nieprawidłowy formularz.');
  if(Number(request.headers.get('Content-Length')||0)>1500)return deny(400,'Nieprawidłowy formularz.');
  const raw=await request.text();if(raw.length>1500)return deny(400,'Nieprawidłowy formularz.');
  let body;try{body=JSON.parse(raw);}catch{return deny(400,'Nieprawidłowy formularz.');}
  if(!body||!['send_code','submit_request'].includes(body.action)||typeof body.email!=='string'||body.email.trim().length>254)
   return deny(400,'Wpisz prawidłowy e-mail przypisany do konta.');
  const email=cleanEmail(body.email);
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))return deny(400,'Wpisz prawidłowy e-mail przypisany do konta.');
  const sending=body.action==='send_code';
  if(sending&&!wpSmtpReady(env))return deny(503,'Wysyłka kodów jest niedostępna. Napisz do administratora z e-maila przypisanego do konta.');
  if(!sending&&(typeof body.code!=='string'||!/^[A-Za-z0-9_+\/=\-]{40,88}$/.test(body.code)))return deny(400,CODE_INVALID);
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip)return deny(503,'Nie można teraz zweryfikować połączenia. Skorzystaj z kontaktu e-mail.');
  const db=env.COMMUNITY_DB,now=Date.now();
  await ensureSchema(env);await ensureGuest(db);
  const ipKey=await sha256('aio-guest-delete-network:v1:'+ip);
  if(!await take(db,(sending?'send:':'confirm:')+ipKey,now,HOUR,sending?6:20))
    return deny(429,'Za dużo prób. Spróbuj za godzinę albo napisz do administratora.');
  if(sending&&!await take(db,'all:send',now,DAY,100))
    return deny(429,'Wysyłka kodów chwilowo niedostępna. Skorzystaj z kontaktu e-mail.');
  // A single exact current mailbox can match only one account; ambiguity never selects a profile.
  const owner=await getOwnerId(env);
  if(!owner)return deny(503,'Usługa jest chwilowo niedostępna. Skorzystaj z kontaktu e-mail.');
  const found=await db.prepare(`SELECT p.id,p.display_name,p.role,a.email FROM community_auth a
   JOIN community_profiles p ON p.id=a.user_id WHERE a.email=? LIMIT 2`).bind(email).all();
  const matches=found.results||[];const u=matches.length===1?matches[0]:null;
  if(!u||u.id===owner||u.role!=='user')return sending?out({ok:true,message:CODE_SENT}):deny(400,CODE_INVALID);
  if(sending){
   const code=randomToken(32),hash=await codeProof(u.id,email,code);
   const change=await db.prepare(`INSERT INTO aio_guest_delete_codes_v1(user_id,code_hash,expires_ms,sent_ms,period_ms,sends)
     VALUES(?,?,?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_ms=excluded.expires_ms,
     sent_ms=excluded.sent_ms,period_ms=CASE WHEN period_ms<=? THEN excluded.period_ms ELSE period_ms END,
     sends=CASE WHEN period_ms<=? THEN 1 ELSE sends+1 END WHERE sent_ms<=? AND (period_ms<=? OR sends<3)`)
     .bind(u.id,hash,now+15*MINUTE,now,now,now-DAY,now-DAY,now-3*MINUTE,now-DAY).run();
   if(Number(change.meta?.changes||0)===1){
    const mail=sendWpSmtp(env,{to:u.email,subject:'AIO TunerHub — kod do wniosku o usunięcie konta',
     text:'Wniosek dotyczy tylko konta „'+u.display_name+'”. Wpisanie kodu jedynie przekazuje wniosek do administratora i nie usuwa konta. Kod jest ważny 15 minut. Nie podawaj go innym. Jeśli to nie Twoja prośba, zignoruj wiadomość.\n\n'+code})
      .catch(()=>{});
    if(context.waitUntil)context.waitUntil(mail);else await mail;
   }
   if(Math.random()<0.03)await db.batch([
    db.prepare('DELETE FROM aio_guest_delete_limits_v1 WHERE period_ms<?').bind(now-2*DAY),
    db.prepare('DELETE FROM aio_guest_delete_codes_v1 WHERE sent_ms<?').bind(now-2*DAY)
   ]).catch(()=>{});
   return out({ok:true,message:CODE_SENT});
  }
  const hash=await codeProof(u.id,email,body.code),mailbox=await guestMailboxProof(u.id,email),id=crypto.randomUUID();
  await ensureListInbox(env);await ensureGuestDeleteProof(db);
  const at=new Date(now).toISOString();
  // Check current mailbox and exact profile again inside the same transaction.
  // Proof and inbox item commit together, then the code is consumed exactly once.
  const [created,,used]=await db.batch([
   db.prepare(`INSERT INTO aio_list_inbox(id,sender_id,kind,subject,body,status,created_at,email_status)
    SELECT ?,p.id,'contact',?,?,'new',?,'disabled'
    FROM community_profiles p JOIN community_auth a ON a.user_id=p.id
    JOIN aio_guest_delete_codes_v1 c ON c.user_id=p.id
    WHERE p.id=? AND p.id<>? AND p.role='user' AND a.email=? AND c.code_hash=? AND c.expires_ms>?
    AND NOT EXISTS(SELECT 1 FROM aio_list_inbox WHERE sender_id=p.id AND subject=? AND status IN ('new','read'))`)
    .bind(id,GUEST_DELETE_SUBJECT,BG,at,u.id,owner,u.email,hash,now,GUEST_DELETE_SUBJECT),
   db.prepare(`INSERT INTO aio_guest_delete_proofs_v1(request_id,user_id,mailbox_hash)
    SELECT id,sender_id,? FROM aio_list_inbox WHERE id=?`).bind(mailbox,id),
   db.prepare(`DELETE FROM aio_guest_delete_codes_v1 WHERE user_id=? AND code_hash=? AND expires_ms>?
    AND EXISTS(SELECT 1 FROM community_auth a JOIN community_profiles p ON p.id=a.user_id
      WHERE p.id=? AND p.id<>? AND p.role='user' AND a.email=?)`).bind(u.id,hash,now,u.id,owner,u.email)
  ]);
  if(!Number(used.meta?.changes||0))return deny(400,CODE_INVALID);
  if(Number(created.meta?.changes||0)){
   const notify=sendListNoticeEmail(env,{id,kind:'contact',subject:GUEST_DELETE_SUBJECT,body:BG}).catch(()=>{});
   if(context.waitUntil)context.waitUntil(notify);else await notify;
  }
  return out({ok:true,message:'Wniosek czeka na decyzję administratora. Konto nie zostało usunięte.'});
 }catch{return deny(503,'Nie udało się obsłużyć wniosku. Spróbuj później lub skorzystaj z kontaktu e-mail.');}
}
