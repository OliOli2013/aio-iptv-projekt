/* Password alone cannot replace a paid user's session in a new browser.
 * This proof is deliberately independent of registration cookies and reset
 * codes. No secrets in URLs, journal entries or JSON. The user initiates mail. */
import {cookieValue,randomToken,sha256,json} from './_community.js';
import {sendWpSmtp,wpSmtpReady} from './_aio_wp_smtp.js';

const PROOF='__Host-aio_login_proof', REMEMBER='__Host-aio_paid_browser';
const minute=60000, ttl=10*minute, rememberSeconds=30*86400;
const cookie=(key,value,max)=>key+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+max;
const read=(req,key)=>{
  try{const t=cookieValue(req,key);return /^[A-Za-z0-9_-]{43}$/.test(t)?t:null;}catch{return null;}
};
const stop=(code,error,status=409,header=null)=>({response:json({ok:false,code,error},status,header?{'Set-Cookie':header}:{})});
const expired=()=>stop('AIO_LOGIN_CODE_REQUIRED','Kod jest nieważny lub wygasł. Poproś o nowy kod w tej przeglądarce.');
function digits(){
  const n=new Uint32Array(1);
  do{crypto.getRandomValues(n);}while(n[0]>=4200000000);
  return String(n[0]%100000000).padStart(8,'0');
}
let ready=false;
export async function ensureLoginProof(db){
  if(ready)return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_login_proof_v1(
      proof_key TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES community_profiles(id) ON DELETE CASCADE,
      issued_ms INTEGER NOT NULL, code_hash TEXT, attempts INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_login_proof_user ON aio_login_proof_v1(user_id,issued_ms)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_login_proof_age ON aio_login_proof_v1(issued_ms)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_paid_browser_v1(
      user_id TEXT PRIMARY KEY REFERENCES community_profiles(id) ON DELETE CASCADE,
      browser_key TEXT NOT NULL, expires_ms INTEGER NOT NULL)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_paid_browser_age ON aio_paid_browser_v1(expires_ms)')
  ]);
  ready=true;
}

// Called only after password, account, IP, VPN and grant checks. Browser
// tokens are random and bound to the current password and mailbox, not an IP.
export async function paidPasswordProof(env,request,auth,body){
  const db=env.COMMUNITY_DB,uid=auth.user_id,now=Date.now();
  await ensureLoginProof(db);
  const digest=(purpose,secret,code='')=>sha256(JSON.stringify([
    'aio-proof-v1',purpose,uid,auth.email,auth.password_hash,secret,code
  ]));
  const known=read(request,REMEMBER);
  if(known){
    const row=await db.prepare(`SELECT 1 ok FROM aio_paid_browser_v1
      WHERE user_id=? AND browser_key=? AND expires_ms>?`).bind(uid,await digest('browser',known),now).first();
    if(row)return {steps:[],cookies:[]};
  }
  if(body.sendLoginCode===true){
    const unavailable=()=>stop('AIO_LOGIN_CODE_UNAVAILABLE','Nie udało się wysłać kodu. Spróbuj później lub skontaktuj się z administracją. Poprzednia sesja pozostaje ważna.',503);
    if(!wpSmtpReady(env))return unavailable();
    const secret=randomToken(),key=await digest('challenge',secret),code=digits();
    // One conditional insert limits concurrent dispatches across IPs and
    // browsers. Keep spent reservations for the rolling hourly quota.
    const [,,reservation]=await db.batch([
      db.prepare('DELETE FROM aio_login_proof_v1 WHERE issued_ms<=?').bind(now-60*minute),
      db.prepare('DELETE FROM aio_paid_browser_v1 WHERE expires_ms<=?').bind(now),
      db.prepare(`INSERT INTO aio_login_proof_v1(proof_key,user_id,issued_ms,code_hash,state)
        SELECT ?,?,?,?,'sending' WHERE NOT EXISTS(
          SELECT 1 FROM aio_login_proof_v1 WHERE user_id=? AND issued_ms>?)
        AND (SELECT count(*) FROM aio_login_proof_v1 WHERE user_id=? AND issued_ms>?)<3
        RETURNING issued_ms`).bind(key,uid,now,await digest('code',secret,code),uid,now-minute,uid,now-60*minute)
    ]);
    if(!reservation.results?.length)return stop('AIO_LOGIN_CODE_LIMIT','Odczekaj minutę przed kolejną wysyłką. Na konto można wysłać do 3 kodów w godzinę.',429);
    try{
      await sendWpSmtp(env,{to:auth.email,subject:'AIO TunerHub — potwierdź logowanie',
        text:['Kod logowania do AIO TunerHub',code,'',
          'Wpisz kod w tej samej przeglądarce w ciągu 10 minut. Udane logowanie zakończy poprzednią sesję.',
          'Zachowaj kod dla siebie. Administracja nigdy o niego nie poprosi.',
          'Jeżeli to nie Ty, pomiń tę wiadomość i zmień hasło bezpośrednio w AIO TunerHub.'].join('\n')});
    }catch{
      await db.prepare("UPDATE aio_login_proof_v1 SET state='failed',code_hash=NULL WHERE proof_key=?").bind(key).run();
      return unavailable();
    }
    const sent=await db.prepare(`UPDATE aio_login_proof_v1 SET state='sent'
      WHERE proof_key=? AND state='sending' RETURNING issued_ms`).bind(key).first();
    if(!sent)return expired();
    return stop('AIO_LOGIN_CODE_SENT','Wpisz 8 cyfr z wiadomości e-mail w ciągu 10 minut.',409,cookie(PROOF,secret,ttl/1000));
  }
  const code=String(body.loginCode||'').trim(),secret=read(request,PROOF);
  if(!code&&secret){
    const pending=await db.prepare(`SELECT 1 ok FROM aio_login_proof_v1
      WHERE proof_key=? AND user_id=? AND state='sent' AND issued_ms>? AND attempts<5`)
      .bind(await digest('challenge',secret),uid,now-ttl).first();
    if(pending)return stop('AIO_LOGIN_CODE_SENT','Masz już kod z e-maila. Wpisz go w ciągu 10 minut od wysłania.');
  }
  if(!code)return stop('AIO_LOGIN_CODE_REQUIRED','Ta przeglądarka wymaga potwierdzenia. Wybierz „Wyślij kod na e-mail”. Jeśli nie widzisz przycisku, odśwież stronę.');
  if(!secret||!/^\d{8}$/.test(code))return expired();
  const key=await digest('challenge',secret),guess=await digest('code',secret,code);
  // A single atomic test and consume. Concurrent requests cannot both win,
  // and a wrong guess spends one attempt even if the request disconnects.
  const result=await db.prepare(`UPDATE aio_login_proof_v1 SET attempts=attempts+1,
    state=CASE WHEN code_hash=? THEN 'used' WHEN attempts>=4 THEN 'exhausted' ELSE 'sent' END,
    code_hash=CASE WHEN code_hash=? OR attempts>=4 THEN NULL ELSE code_hash END
    WHERE user_id=? AND proof_key=? AND state='sent' AND issued_ms>? AND attempts<5
    RETURNING state`).bind(guess,guess,uid,key,now-ttl).first();
  if(!result)return expired();
  if(result.state==='exhausted')return {...expired(),exhausted:true};
  if(result.state!=='used')return stop('AIO_LOGIN_CODE_RETRY','Niepoprawny kod. Sprawdź najnowszą wiadomość i spróbuj ponownie.');
  // Trust only the last browser explicitly remembered. Revoke older proofs
  // together with creation of the replacement session, never on a failed login.
  const steps=[
    db.prepare("UPDATE aio_login_proof_v1 SET state='cancelled',code_hash=NULL WHERE user_id=? AND state IN ('sending','sent')").bind(uid),
    db.prepare('DELETE FROM aio_paid_browser_v1 WHERE user_id=?').bind(uid)
  ];
  const cookies=[cookie(PROOF,'',0)];
  if(body.rememberLogin===true){
    const browser=randomToken();
    steps.push(db.prepare('INSERT INTO aio_paid_browser_v1(user_id,browser_key,expires_ms) VALUES(?,?,?)')
      .bind(uid,await digest('browser',browser),now+rememberSeconds*1000));
    cookies.push(cookie(REMEMBER,browser,rememberSeconds));
  }else cookies.push(cookie(REMEMBER,'',0));
  return {steps,cookies,verified:true};
}
