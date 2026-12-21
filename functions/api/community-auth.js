import {paidPasswordProof} from '../_aio_paid_login_v1.js';
import {rememberSignupBrowser} from '../_aio_signup_browser_v1.js';
import {registrationPreflight,registrationReviewStatement} from '../_aio_multikonta_guard_v2.js';
import {requireRules,registrationPolicyStatements} from '../_aio_registration_policy_v1.js';
import {ensureUsernamePolicy,checkUsername,claimUsernameStatement,usernameRenameReview,consumeLegacyLogin} from '../_aio_username_policy_v1.js'; // AIO_USERNAME_PROTECTION_V1_20261118
import {checkVpnAtRegistration,checkVpnAtLogin,vpnReply} from '../_aio_vpn_guard_v1.js';
import {consumeWindowLimit} from '../_aio_auth_window.js';
import {strictSessionGate,strictGlobalHold} from '../_aio_strict_ip_v4.js'; // V4.2 GLOBAL
import {ACCOUNT_RESTRICTED,REGISTRATION_RESTRICTED} from '../_aio_public_notices_v1.js';
import {issueAppealSession} from '../_aio_appeal_session_v2.js'; // AIO_BLOCKED_APPEAL_V2
import {checkProtectedSessionNetwork} from '../_aio_session_network_v1.js';
import {ensureRelatedReviewV1,isRelatedReviewTarget} from '../_aio_related_review_v1.js';
/* aioSameOriginWrite: reject cross-site browser mutation requests. */
function aioSameOriginWrite(request) {
  const origin=request.headers.get('Origin');
  if (origin) {
    try { if (origin !== new URL(request.url).origin) return false; }
    catch (_) { return false; }
  }
  const site=request.headers.get('Sec-Fetch-Site');
  return site!=='cross-site';
}

import {
  json, ensureSchema, hashPassword, safeEqual, randomToken, sha256,
  cleanEmail, cleanText, sessionCookie, clearSessionCookie,
  clientIp, isoNow, addDays, getSession, cookieValue, publicProfile, errorResponse, recordIp, isOwnerId
} from "../_community.js";
import {emailSendingReady,sendVerificationEmail,emailVerificationStatus,ensureEmailVerificationSchema} from "../_aio_email_verification.js";
import {automaticResetEnabled,verifyResetChallenge,sendAutomaticPasswordReset,queueManualPasswordReset} from '../_aio_password_reset_auto_v1.js'; // AIO_AUTO_RESET_WP_V1
import {sessionGuard,logSecurity,reviewSharedIpAtLogin,activeSharedHold,reviewPaidSessionSharing} from "../_aio_security_journal.js";
import {reserveRegistrationIp,rollbackRegistrationIp,permitRegistrationStatement,checkAfterValidLogin,NOTICE as IP_POLICY_NOTICE} from '../_aio_ip_one_account_v7.js';
import {getStatus} from "../_aio_account_access.js";

function validPassword(p) {
  return typeof p === "string" && p.length >= 10 && p.length <= 200;
}
/* Owner Security V4: hashed e-mail denylist shared by sign-in and sign-up. */
import {emailIsBlocked} from '../_aio_email_blocks.js';
import {scanSimilarityForUser} from '../_aio_account_similarity_v1.js'; // AIO_SIMILARITY_V1
export async function throttle(env, key, request) {
  const row = await env.COMMUNITY_DB.prepare(
    `SELECT attempts, first_at, blocked_until FROM community_login_attempts WHERE key=?`
  ).bind(key).first();
  if (row?.blocked_until && Date.parse(row.blocked_until) > Date.now()) {
    await logSecurity(env,request,"login_throttled",null,"Limit błędnych prób");
    throw Object.assign(new Error("Za dużo prób. Spróbuj ponownie później."), {status:429,retryAfter:Math.max(1,Math.ceil((Date.parse(row.blocked_until)-Date.now())/1000))});
  }
  return Date.parse(row?.first_at)>Date.now()-900000?Number(row.attempts)||0:0;
}
async function failAttempt(env, key) {
  // Single atomic UPSERT: parallel wrong-password attempts cannot overwrite each other.
  // After 15 minutes (or an expired penalty) the counter starts at ONE, not old+1.
  const now=isoNow(),cutoff=new Date(Date.now()-15*60*1000).toISOString();
  const until=new Date(Date.now()+15*60*1000).toISOString();
  await env.COMMUNITY_DB.prepare(`
    INSERT INTO community_login_attempts(key,attempts,first_at,last_at,blocked_until)
    VALUES(?,1,?,?,NULL)
    ON CONFLICT(key) DO UPDATE SET
      attempts=CASE WHEN community_login_attempts.first_at<=? OR
        (community_login_attempts.blocked_until IS NOT NULL AND community_login_attempts.blocked_until<=?)
        THEN 1 ELSE community_login_attempts.attempts+1 END,
      first_at=CASE WHEN community_login_attempts.first_at<=? OR
        (community_login_attempts.blocked_until IS NOT NULL AND community_login_attempts.blocked_until<=?)
        THEN excluded.first_at ELSE community_login_attempts.first_at END,
      last_at=excluded.last_at,
      blocked_until=CASE WHEN community_login_attempts.first_at<=? OR
        (community_login_attempts.blocked_until IS NOT NULL AND community_login_attempts.blocked_until<=?)
        THEN NULL WHEN community_login_attempts.attempts+1>=8 THEN ? ELSE NULL END
  `).bind(key,now,now,cutoff,now,cutoff,now,cutoff,now,until).run();
}
// Independent hashed buckets also detect attempts rotating email addresses.
const attemptCookie='__Host-aio_login_try';
export async function progressiveKeys(request,email,attemptId){
  const keys=[{key:'login:v2:identifier:'+await sha256('aio-login-id:'+email),levels:[10,15,20]}];
  keys.push({key:'login:v2:session:'+await sha256('aio-login-session:'+attemptId),levels:[3,5,7]});
  const trusted=request.headers.get('CF-Connecting-IP');
  if(trusted)keys.push({key:'login:v2:network:'+await sha256('aio-login-network:'+trusted),levels:[5,8,12]});
  return keys;
}
export async function failProgressive(env,keys){
  if(!keys.length)return;
  const db=env.COMMUNITY_DB,now=isoNow(),cutoff=new Date(Date.now()-15*60000).toISOString();
  const deadlines=[30000,120000,600000].map(ms=>new Date(Date.now()+ms).toISOString());
  await db.batch(keys.map(({key,levels})=>db.prepare(`
    INSERT INTO community_login_attempts(key,attempts,first_at,last_at,blocked_until)
    VALUES(?,1,?,?,NULL)
    ON CONFLICT(key) DO UPDATE SET
      attempts=CASE WHEN first_at<=? THEN 1 ELSE attempts+1 END,
      first_at=CASE WHEN first_at<=? THEN excluded.first_at ELSE first_at END,
      last_at=excluded.last_at,
      blocked_until=CASE WHEN first_at<=? THEN NULL WHEN attempts+1>=? THEN ?
        WHEN attempts+1>=? THEN ? WHEN attempts+1>=? THEN ? ELSE NULL END
    `).bind(key,now,now,cutoff,cutoff,cutoff,levels[2],deadlines[2],levels[1],deadlines[1],levels[0],deadlines[0])));
}
async function clearAttempt(env, key) {
  await env.COMMUNITY_DB.prepare(`DELETE FROM community_login_attempts WHERE key=?`).bind(key).run();
}


// AIO_BLOCKED_APPEAL_V2: a separate cookie; no community session or ordinary permissions.
async function blockedAppealResponse(env,request,db,userId,throttleKey,loginCategory,notice=ACCOUNT_RESTRICTED,networkKind=null){
  await clearAttempt(env,throttleKey);
  if(networkKind){
    const previous=cookieValue(request,'aio_community_session');
    if(previous)await db.prepare('DELETE FROM community_sessions WHERE token_hash=? AND user_id=?')
      .bind(await sha256(previous),userId).run();
  }
  const cookie=await issueAppealSession(env,userId,loginCategory);
  await logSecurity(env,request,notice===ACCOUNT_RESTRICTED?'login_review_blocked':'login_vpn_restricted',
    userId,networkKind?'network:'+networkKind:'Dostep wylacznie do formularza odwolania').catch(()=>{});
  const response=json({ok:false,code:'AIO_REVIEW_BLOCK',error:notice,
    contact:'/appeal.html'},403,{'Set-Cookie':cookie});
  response.headers.append('Set-Cookie',clearSessionCookie());
  return response;
}
export async function onRequestGet({request, env}) {
  try {
    await ensureSchema(env);
    // UI liveness only. No account data, activity touch, network lookup or
    // cookie mutation. All protected actions still authorize independently.
    if(new URL(request.url).searchParams.get('session')==='presence'){
      const token=cookieValue(request,'aio_community_session');
      const live=token&&await env.COMMUNITY_DB.prepare(
        "SELECT 1 ok FROM community_sessions WHERE token_hash=? AND datetime(expires_at)>datetime('now')"
      ).bind(await sha256(token)).first();
      return json({ok:true,present:!!live});
    }
    const session = await getSession(request, env, {touch:false,allowUnverified:true});
    if (!session || session.blocked || session.banned) {
      return json({ok:true, authenticated:false});
    }
    // Public feed guest fallback must not be re-personalized by a separate
    // session-status fetch from the same browser on a confirmed blocked VPN.
    const network=await checkProtectedSessionNetwork(env,request,session);
    if(!network.allowed)return json({ok:true,authenticated:false,code:network.code,error:network.error},200,
      network.code==='AIO_VPN_CONNECTION'?{'Set-Cookie':clearSessionCookie()}:{});
    await session.touch?.();
    const ev=await emailVerificationStatus(env,session.user.id);
    const hold=session.user.is_owner?null:await activeSharedHold(env,request,session.user.id).catch(()=>null);
    return json({ok:true, authenticated:true, user:session.user, profile:session.user, message_ack_required:!!session.pendingMessageId, email_verified:ev.verified, email_verification_required:ev.required, security_warning:hold?'Dostęp do części funkcji jest obecnie ograniczony. Skontaktuj się z nami.':null});
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPost({request, env}) {
  if (!aioSameOriginWrite(request)) return new Response(JSON.stringify({ok:false,error:"Niedozwolone źródło żądania."}),
    {status:403,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
  try {
    await ensureSchema(env);
    await ensureRelatedReviewV1(env);
    const body = await request.json().catch(()=>({}));
    const action = String(body.action || "");
    const db = env.COMMUNITY_DB;
    const ip = clientIp(request);

    if (action === "logout") {
      const session = await getSession(request, env, {touch:false,allowUnverified:true});
      if (session?.tokenHash) {
        await db.prepare(`DELETE FROM community_sessions WHERE token_hash=?`).bind(session.tokenHash).run();
      }
      await logSecurity(env,request,"logout",session?.user?.id||null);
      return json({ok:true}, 200, {"Set-Cookie": clearSessionCookie()});
    }

    if (action === "resend_verification") {
      const session=await getSession(request,env,{touch:false,allowUnverified:true});
      if(!session || session.blocked || session.banned)return json({ok:false,error:"Zaloguj się ponownie, aby potwierdzić e-mail."},401);
      const network=await checkProtectedSessionNetwork(env,request,session);
      if(!network.allowed)return json({ok:false,code:network.code,error:network.error},network.status);
      const registered=await db.prepare('SELECT email FROM community_auth WHERE user_id=? LIMIT 1').bind(session.user.id).first();
      if(!registered)return json({ok:false,error:"Nie znaleziono konta."},404);
      const sent=await sendVerificationEmail(env,session.user.id,registered.email);
      return json(sent);
    }

    if (action === "request_reset") {
      const email = cleanEmail(body.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ok:false,error:"Podaj poprawny adres e-mail."},400);
      }
      const generic='Jeśli konto istnieje, a adres e-mail został potwierdzony, otrzymasz kod do zmiany hasła. W wyjątkowych przypadkach prośba trafi do administracji.';
      // The request is rate-limited before any existence check. Never enumerate accounts.
      await consumeWindowLimit(env,`reset-ip:${ip || 'noip'}`,8,15*60*1000);
      await verifyResetChallenge(env,request,body.turnstileToken);
      const auth=await db.prepare('SELECT user_id,email FROM community_auth WHERE email=? LIMIT 1')
        .bind(email).first();
      if(!auth)return json({ok:true,message:generic});
      // Do not generate codes or owner queue entries for administratively blocked email.
      if(await emailIsBlocked(env,email))return json({ok:true,message:generic});
      // Only a proven mailbox qualifies. Reset NEVER unlocks a banned account.
      const verified=await emailVerificationStatus(env,auth.user_id);
      const profile=await db.prepare('SELECT role,banned_until FROM community_profiles WHERE id=? LIMIT 1')
        .bind(auth.user_id).first();
      const isHeld=Boolean(profile?.banned_until&&Date.parse(profile.banned_until)>Date.now()) ||
        Boolean(await strictGlobalHold(env,auth.user_id));
      const canAuto=verified.verified && !isHeld && automaticResetEnabled(env);
      // AIO_RESET_REASONS_V1_1: store an internal reason only for the owner panel.
      let manualReason=isHeld?'account_blocked':
        !verified.verified?'email_unverified':
        !automaticResetEnabled(env)?'auto_unavailable':'manual_review';
      if(canAuto){
        const outcome=await sendAutomaticPasswordReset(env,auth.user_id,auth.email);
        if(outcome.state==='sent'){
          await logSecurity(env,request,'password_reset_auto_sent',auth.user_id).catch(()=>{});
          return json({ok:true,message:generic});
        }
        // Do not queue manual requests simply because user retried during cooldown.
        if(outcome.state==='limited')return json({ok:true,message:generic});
        // Sending or code activation failed; queue an exceptional manual request.
        if(outcome.state==='delivery_failed')manualReason='delivery_failed';
      }
      await queueManualPasswordReset(env,auth.user_id,auth.email,ip,manualReason);
      return json({ok:true,message:generic});
    }

    if (action === "reset_password") {
      const code=String(body.code||'').trim();
      const password=String(body.password||'');
      if(code.length<8||code.length>80)return json({ok:false,error:'Kod resetu jest nieprawidłowy.'},400);
      if(!validPassword(password))return json({ok:false,error:password.length<10?'Nowe hasło musi mieć co najmniej 10 znaków.':'Nowe hasło jest za długie. Wybierz krótsze.'},400);
      // Limits guessing even for manually approved reset codes. No account lookup is exposed.
      await consumeWindowLimit(env,`reset-code-ip:${ip || 'noip'}`,5,15*60*1000);
      const pw=await hashPassword(password);
      const hash=await sha256(code),stamp=isoNow();
      // Atomic claim: one code can change at most one password even under concurrent requests.
      const reset=await db.prepare(`UPDATE community_password_reset_requests
        SET status='used',used_at=?
        WHERE code_hash=? AND status='approved' AND expires_at>?
        RETURNING id,user_id`).bind(stamp,hash,stamp).first();
      if(!reset)return json({ok:false,error:'Kod resetu jest nieprawidłowy albo wygasł.'},400);
      // Password and session changes are transactional. Existing bans and VIP data are untouched.
      await db.batch([
        db.prepare(`UPDATE community_auth SET password_hash=?,password_salt=?,password_iterations=?
          WHERE user_id=?`).bind(pw.hash,pw.salt,pw.iterations,reset.user_id),
        db.prepare('DELETE FROM community_sessions WHERE user_id=?').bind(reset.user_id),
        db.prepare(`UPDATE community_password_reset_requests
          SET status='cancelled',cancelled_at=?
          WHERE user_id=? AND status IN ('pending','approved') AND id<>?`)
          .bind(stamp,reset.user_id,reset.id)
      ]);
      await logSecurity(env,request,'password_reset_ok',reset.user_id).catch(()=>{});
      return json({ok:true,message:'Hasło zostało zmienione. Możesz się zalogować.'});
    }

    if (action !== "login" && action !== "register") {
      return json({ok:false,error:"Nieznana operacja logowania."}, 400);
    }

    const email = cleanEmail(body.email);
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ok:false,error:"Podaj poprawny adres e-mail."}, 400);
    }
    if (!validPassword(password)) {
      return json({ok:false,error:password.length<10?'Hasło musi mieć co najmniej 10 znaków.':'Hasło jest za długie. Wybierz krótsze.'}, 400);
    }

    const throttleKey='login:v2:pair:'+await sha256(JSON.stringify([ip||'noip',email]));
    const prevAttempt=cookieValue(request,attemptCookie);
    const attemptId=/^[a-f0-9-]{36}$/.test(prevAttempt||'')?prevAttempt:crypto.randomUUID();
    await throttle(env, throttleKey, request);
    const progressive=action==='login'?await progressiveKeys(request,email,attemptId):[];
    const prior=await Promise.all(progressive.map(bucket=>throttle(env,bucket.key,request)));
    const failedLogin=async()=>{
      await failAttempt(env,throttleKey);
      await failProgressive(env,progressive);
      if(Math.random()<0.03)await db.prepare("DELETE FROM community_login_attempts WHERE last_at<? AND (blocked_until IS NULL OR blocked_until<=?)")
        .bind(new Date(Date.now()-86400000).toISOString(),isoNow()).run().catch(()=>{});
      const delay=150*2**Math.min(3,Math.max(0,...prior));
      await new Promise(resolve=>setTimeout(resolve,delay));
      return json({ok:false,error:"Nieprawidłowy e-mail lub hasło."},401,{
        'Set-Cookie':attemptCookie+'='+attemptId+'; Path=/; Max-Age=900; Secure; HttpOnly; SameSite=Lax'});
    };
    // AIO_BLOCKED_APPEAL_V2: blocked email still requires valid credentials for an appeal.
    const emailBlocked=await emailIsBlocked(env,email);
    if(emailBlocked && action==='register'){
      await logSecurity(env,request,'login_throttled',null,'Adres zablokowany administracyjnie');
      return json({ok:false,error:'Rejestracja dla podanych danych nie jest dostępna. Jeśli masz konto, zaloguj się lub skorzystaj z odzyskiwania hasła.'},409);
    }

    if (action === "register") {
      const acceptedAt=requireRules(body);
      // No fake-email registration while outbound verification is unavailable.
      if(!emailSendingReady(env))return json({ok:false,error:"Rejestracja jest chwilowo niedostępna. Spróbuj ponownie później."},503);
      const registerIpKey = `register-ip:${ip || "noip"}`;
      await consumeWindowLimit(env, registerIpKey, 5, 30 * 60 * 1000);

      const exists = await db.prepare(`SELECT user_id FROM community_auth WHERE email=?`).bind(email).first();
      if (exists) return json({ok:false,error:"Rejestracja dla podanych danych nie jest dostępna. Jeśli masz konto, zaloguj się lub skorzystaj z odzyskiwania hasła."}, 409);

      const configuredOwnerEmail = cleanEmail(env.COMMUNITY_OWNER_EMAIL || "");
      // Public registration cannot provision privileged accounts, including in an empty D1.
      if(configuredOwnerEmail && email===configuredOwnerEmail)
        return json({ok:false,error:'Rejestracja dla podanych danych nie jest dostępna. Jeśli masz konto, zaloguj się lub skorzystaj z odzyskiwania hasła.'},409);
      const id = crypto.randomUUID();
      const displayName = cleanText(body.displayName || email.split("@")[0], 60);
      if (displayName.length < 2) return json({ok:false,error:"Nazwa użytkownika jest za krótka."}, 400);
      await ensureUsernamePolicy(env);
      const checkedName=await checkUsername(env,displayName,"",false);
      if(!checkedName.ok)return json({ok:false,code:'AIO_USERNAME_UNAVAILABLE',error:checkedName.error},409);

      // AIO_MULTIKONTA_V2: kontrola sieci/e-mail i opcjonalny Turnstile przed zapisem konta.
      const netRisk=await registrationPreflight(env,request,{email,displayName,turnstileToken:String(body.turnstileToken||'')});
      const vpnRisk=await checkVpnAtRegistration(env,request);
      const networkMessage=vpnReply(vpnRisk,'register');
      if(networkMessage)return json(networkMessage.body,networkMessage.status);
      const pw = await hashPassword(password);
      await ensureEmailVerificationSchema(env);
      const policyStatements=await registrationPolicyStatements(env,id,email,acceptedAt,'password');
      // Hard gate before creating an account: prevents multiple registrations on one IP.
      const lease = await reserveRegistrationIp(env,request,id);
      try{await db.batch([
        db.prepare(`
          INSERT INTO community_profiles
          (id,email,display_name,role,trusted,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?)
        `).bind(id,email,displayName,"user",0,isoNow(),isoNow()),
        db.prepare(`
          INSERT INTO community_auth
          (user_id,email,password_hash,password_salt,password_iterations,created_at)
          VALUES(?,?,?,?,?,?)
        `).bind(id,email,pw.hash,pw.salt,pw.iterations,isoNow()),
        // A pending verification row must exist even if SMTP fails after commit.
        db.prepare('INSERT INTO aio_email_verifications(user_id,verified_at,created_at) VALUES(?,NULL,?)').bind(id,isoNow()),
        ...policyStatements,
        claimUsernameStatement(env,id,checkedName.key),
        permitRegistrationStatement(env,lease,id),
        registrationReviewStatement(env,id,netRisk)
      ].filter(Boolean));}catch(e){await rollbackRegistrationIp(env,lease,id);throw e;}

      const token = randomToken();
      const tokenHash = await sha256(token);
      const expires = addDays(30);
      await db.batch([db.prepare(`
        INSERT INTO community_sessions(token_hash,user_id,expires_at,created_at,last_seen_at,ip_address,user_agent)
        VALUES(?,?,?,?,?,?,?)
      `).bind(tokenHash,id,expires,isoNow(),isoNow(),ip,request.headers.get("user-agent")||""),
        ...await sessionGuard(env,request,id,'user',tokenHash,false)
      ]);
      await recordIp(env,id,ip,"access");
      // Post-registration observation: never blocks account creation or changes entitlements.
      await scanSimilarityForUser(env,id).catch(e=>console.error('[AIO similarity signup]',String(e?.message||e).slice(0,120)));
      await logSecurity(env,request,"register_ok",id,"network:"+vpnRisk.kind);
      const securityHold=netRisk?.hold?{message:'Rejestracja wymaga weryfikacji. Darmowe pobieranie jest czasowo wstrzymane. Możesz skontaktować się z administratorem.'}:null;
      const profile = await db.prepare(`SELECT * FROM community_profiles WHERE id=?`).bind(id).first();
      const publicUser = publicProfile(profile);
      publicUser.is_owner = await isOwnerId(env, publicUser.id, publicUser.role);
      let emailSent=false;
      try{ await sendVerificationEmail(env,id,email); emailSent=true; }
      catch(error){ console.error('AIO registration: verification mail unavailable',Number(error?.status)||500); }
      const success=json(
        {ok:true,authenticated:true,user:publicUser,firstAccount:false,ownerAccount:false,
          email_verified:false,email_verification_required:true,verification_mail_sent:emailSent,security_warning:[securityHold?.message,vpnRisk.warning].filter(Boolean).join(' ')||null},
        201,
        {"Set-Cookie":sessionCookie(token)}
      );
      const browserCookie=await rememberSignupBrowser(env,request,id,'user');
      if(browserCookie)success.headers.append('Set-Cookie',browserCookie);
      return success;
    }

    const auth = await db.prepare(`
      SELECT a.*, p.*, EXISTS(SELECT 1 FROM aio_owner_message_ack_v1
        WHERE user_id=a.user_id AND confirmed_at IS NULL AND cancelled_at IS NULL) AS needs_ack
      FROM community_auth a JOIN community_profiles p ON p.id=a.user_id
      WHERE a.email=? LIMIT 1
    `).bind(email).first();

    if (!auth) {
      await hashPassword(password);
      await logSecurity(env,request,"login_failed",null,"Nieznane konto lub błędny adres e-mail");
      return await failedLogin();
    }
    const calc = await hashPassword(password, auth.password_salt, Number(auth.password_iterations || 100000));
    if (!safeEqual(calc.hash, auth.password_hash)) {
      await logSecurity(env,request,"login_failed",auth.user_id,"Błędne hasło");
      return await failedLogin();
    }
    // AIO_BLOCKED_APPEAL_V2: valid password, but active ban / blocked email.
    if(emailBlocked || (auth.banned_until && Date.parse(auth.banned_until)>Date.now())){
      return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,'account');
    }
    // A verified suspicious connection must not activate stateful account-collision checks.
    const vpnLogin=await isOwnerId(env,auth.user_id,auth.role)?null:await checkVpnAtLogin(env,request);
    const networkMessage=vpnReply(vpnLogin,'login');
    if(networkMessage?.body?.code==='AIO_VPN_CONNECTION')
      return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,'connection',networkMessage.body.error,vpnLogin.kind);
    if(networkMessage)return json(networkMessage.body,networkMessage.status);
    // An IP block must not grant a normal login session either.
    const activeIpBlock=ip ? await db.prepare(`SELECT id FROM community_ip_blocks
      WHERE ip_address=? AND active=1 AND
      (permanent=1 OR expires_at IS NULL OR datetime(expires_at)>datetime('now')) LIMIT 1`)
      .bind(ip).first() : null;
    // Resolve existing denials first. A password-only attempt in an unknown
    // browser must not claim a network for a paid user or trigger new holds.
    if(activeIpBlock)return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,'connection');
    if(auth.role==='user' && await strictGlobalHold(env,auth.user_id))
      return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,'account');
    // Verify mailbox possession BEFORE issuing a paid password session.
    // Social login already authenticates a separately linked provider identity.
    const access=auth.role==='user'?await getStatus(env,auth.user_id):null;
    const proof=access?.active===true && !access.owner
      ?await paidPasswordProof(env,request,{...auth,email},body):{steps:[],cookies:[]};
    if(proof.response){
      if(proof.exhausted)await logSecurity(env,request,'signin_code_attention',auth.user_id,'Wyczerpano 5 prób potwierdzenia przeglądarki');
      return proof.response;
    }
    // V4.2: correct password allows ONLY an appeal session for an IP collision.
    // Rejected signups do not suspend existing accounts; only persisted collisions do.
    const multiIpHold=await strictSessionGate(env,auth.user_id,ip);
    if(multiIpHold){
      return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,'account');
    }
    // Executed only after a valid password and the existing V6 ban check.
    const ipRestriction=await checkAfterValidLogin(env,request,auth.user_id,auth.role);
    if(ipRestriction || activeIpBlock){
      const loginCategory=ipRestriction?.global===true?'account':'connection';
      return blockedAppealResponse(env,request,db,auth.user_id,throttleKey,loginCategory);
    }
    // AIO_USERNAME_PROTECTION_V1_3_1_20261119:
    // A valid password may always create a rename-only session for a legacy duplicate.
    // Do NOT use grace_used_at as a login block: the ordinary session gate in
    // _community.js still denies all normal AIO features until the name is changed.
    // All profile / IP / VPN / ban checks above remain effective.

    const renameReview=await usernameRenameReview(env,auth.user_id,auth.display_name,auth.role,{fullScan:true,assignOnLogin:true}); // AIO_USERNAME_POLICY_V1_4_20261120
    if(renameReview) await consumeLegacyLogin(env,auth.user_id); // first-use audit only; never a refusal
    await clearAttempt(env, throttleKey);
    await Promise.all(progressive.filter(x=>!x.key.includes(':network:')).map(x=>clearAttempt(env,x.key)));
    const loginUser = publicProfile(auth);
    loginUser.is_owner = await isOwnerId(env, loginUser.id, loginUser.role);
    const verification=await emailVerificationStatus(env,loginUser.id);
    const token = randomToken();
    const tokenHash = await sha256(token);
    const expires = addDays(30);
    await db.batch([
      ...proof.steps,
      // Do not admit a password verified before a concurrent password reset.
      db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM community_auth
        WHERE user_id=? AND email=? AND password_hash=?) THEN 1 ELSE json_extract('AIO_LOGIN_CHANGED','$') END`)
        .bind(auth.user_id,email,auth.password_hash),
      db.prepare(`
        INSERT INTO community_sessions(token_hash,user_id,expires_at,created_at,last_seen_at,ip_address,user_agent)
        VALUES(?,?,?,?,?,?,?)
      `).bind(tokenHash,auth.user_id,expires,isoNow(),isoNow(),ip,request.headers.get("user-agent")||""),
      ...await sessionGuard(env,request,auth.user_id,auth.role,tokenHash),
      db.prepare(`UPDATE community_auth SET last_login_at=? WHERE user_id=?`).bind(isoNow(),auth.user_id),
      db.prepare(`DELETE FROM community_sessions WHERE datetime(expires_at) <= datetime('now')`)
    ]);
    await recordIp(env,auth.user_id,ip,"access").catch(()=>console.warn('[AIO] Pominięto wpis IP po logowaniu.'));
    await logSecurity(env,request,"login_ok",auth.user_id,vpnLogin?'network:'+vpnLogin.kind:'network:owner_exception');
    const securityHold=null; // Replaced by indefinite V7 hold and owner review.
    // Paid session overlap warns the owner. Only a pre-existing hold restricts access.
    const paidHold=renameReview||!access?.active||access.owner?null:
      await reviewPaidSessionSharing(env,request,auth.user_id,true,tokenHash).catch(e=>{console.error('AIO paid sharing review',String(e?.message||e));return null;});
    const success=json(
      {ok:true,authenticated:true,user:loginUser,email_verified:verification.verified,
        message_ack_required:!!auth.needs_ack&&!loginUser.is_owner&&!renameReview&&!verification.required,
        email_verification_required:verification.required,username_rename_required:!!renameReview,security_warning:[(paidHold||securityHold)?'Dostęp do części funkcji jest obecnie ograniczony. Skontaktuj się z nami.':null,vpnLogin?.warning].filter(Boolean).join(' ')||null},
      200,
      {"Set-Cookie":sessionCookie(token)}
    );
    for(const entry of proof.cookies)success.headers.append('Set-Cookie',entry);
    if(proof.verified)await logSecurity(env,request,'signin_browser_confirmed',auth.user_id,'Przeglądarka potwierdzona kodem logowania');
    const browserCookie=await rememberSignupBrowser(env,request,auth.user_id,auth.role);
    if(browserCookie)success.headers.append('Set-Cookie',browserCookie);
    return success;
  } catch (e) {
    if(e?.status===429&&e.retryAfter)return json({ok:false,error:e.message},429,{'Retry-After':String(e.retryAfter)});
    if(/aio_username_claims_v1|UNIQUE constraint failed: aio_username_claims_v1/i.test(String(e?.message||'')))
      return json({ok:false,code:'AIO_USERNAME_UNAVAILABLE',error:'Ten login jest już zajęty. Wybierz inny.'},409);
    // Registration denied because this IP has no free additional-account permit.
    // No profile, session or successful login is created in this branch.
    if(e?.status===409 && e?.message===IP_POLICY_NOTICE)
      return json({ok:false,code:'AIO_ACCESS_RESTRICTED',error:REGISTRATION_RESTRICTED,
        contact:'/contact.html?topic=account-security'},409);
    return errorResponse(e);
  }
}
