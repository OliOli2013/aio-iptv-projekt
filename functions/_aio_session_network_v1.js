/* AIO Session Network V1 — transient, session-scoped network revalidation.
 * Blocks explicit VPN/proxy/Tor detections; enforce additionally requires a verdict. Every network, including the original IP,
 * reuses only a bounded decision. No permanent profile ban and no raw IP in D1.
 */
import {logSecurity} from './_aio_security_journal.js';
import {sha256} from './_community.js';
import {publicNetworkIp,checkVpnAtLogin,vpnGuardConfig,cloudflareTor} from './_aio_vpn_guard_v1.js';

const TTL_MS=5*60*1000;
const DENIED_MESSAGE='Połączenie rozpoznano jako VPN, proxy, Tor lub prywatny przekaźnik. Wyłącz tę usługę i spróbuj ponownie. Jeśli to pomyłka, skontaktuj się z administracją.';
const RETRY_MESSAGE='Nie można obecnie zweryfikować sieci. Spróbuj ponownie później. Konto nie zostało zablokowane.';

export function accessNetworkDecision(kind){
  if(kind==='vpn'||kind==='proxy'||kind==='tor'||kind==='relay')return {allowed:false,status:403,code:'AIO_VPN_CONNECTION',error:DENIED_MESSAGE};
  if(!['clean','mobile','datacenter'].includes(kind))return {allowed:false,status:503,code:'AIO_NETWORK_RETRY',error:RETRY_MESSAGE};
  return {allowed:true,status:200,code:'AIO_NETWORK_OK'};
}

export async function checkProtectedSessionNetwork(env,request,session){
  const config=vpnGuardConfig(env),enforce=config.login_mode==='enforce';
  if(!session?.user||session.user.is_owner===true)return {allowed:true,status:200};
  if(!session.tokenHash||session.blocked||session.banned)return {allowed:false,status:403,code:'AIO_ACCESS_RESTRICTED',error:'Dostęp do konta wymaga wyjaśnienia.'};
  const db=env.COMMUNITY_DB;
  const rejectSession=async verdict=>{
    const result=await db.prepare('DELETE FROM community_sessions WHERE token_hash=? AND user_id=?')
      .bind(session.tokenHash,session.user.id).run();
    if(result?.meta?.changes)await logSecurity(env,request,'session_vpn_restricted',session.user.id,'network:'+verdict).catch(()=>{});
  };
  // Check before both caches, even if the vendor is unavailable. Revoke only this session.
  if(cloudflareTor(request)){
    await rejectSession('tor');
    return {...accessNetworkDecision('tor'),source:'cloudflare'};
  }
  if(!config.ready&&!enforce)return {allowed:true,status:200};
  // Use the same trusted Cloudflare header as VPN Guard.
  // Never authorize a protected session using untrusted X-Forwarded-For.
  const ip=publicNetworkIp(request.headers.get('CF-Connecting-IP'));
  if(!ip)return enforce?accessNetworkDecision('unknown'):{allowed:true,status:200};
  const original=await db.prepare('SELECT ip_address FROM community_sessions WHERE token_hash=? AND user_id=? AND datetime(expires_at)>datetime(\'now\') LIMIT 1')
    .bind(session.tokenHash,session.user.id).first();
  if(!original)return {allowed:false,status:401,code:'AIO_SESSION_EXPIRED',error:'Sesja wygasła. Zaloguj się ponownie.'};
  // AIO_ANTI_ABUSE_V1: even unchanged IPs require a bounded decision.
  // Namespace V3 invalidates earlier session decisions without deleting sessions.
  const networkKey=await sha256('aio-session-network-v4:'+session.tokenHash+':'+ip+':'+(enforce?'strict':'confirmed'));
  const ms=Date.now();
  if(Math.random()<0.02)await db.prepare('DELETE FROM aio_session_network_checks_v1 WHERE expires_ms<?')
    .bind(ms).run().catch(()=>{});
  const lookup=()=>db.prepare(`SELECT verdict FROM aio_session_network_checks_v1
    WHERE session_hash=? AND network_key=? AND expires_ms>? LIMIT 1`)
    .bind(session.tokenHash,networkKey,ms).first();
  const cached=await lookup().catch(async error=>{
    if(!/no such table: (?:main\.)?aio_session_network_checks_v1/i.test(String(error?.message)))throw error;
    await db.batch([db.prepare(`CREATE TABLE IF NOT EXISTS aio_session_network_checks_v1 (
  session_hash TEXT NOT NULL,
  network_key TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK(verdict IN ('clean','mobile','datacenter','relay','vpn','proxy','tor')),
  expires_ms INTEGER NOT NULL,
  checked_at TEXT NOT NULL,
  PRIMARY KEY (session_hash, network_key)
)`),db.prepare('CREATE INDEX IF NOT EXISTS idx_aio_session_network_exp_v1 ON aio_session_network_checks_v1(expires_ms)')]);
    return null;
  });
  if(cached&&accessNetworkDecision(cached.verdict).code==='AIO_VPN_CONNECTION')await rejectSession(cached.verdict);
  if(cached)return {...(cached.verdict==='unknown'&&!enforce?{allowed:true,status:200}:accessNetworkDecision(cached.verdict)),source:'session_cache'};
  const checked=await checkVpnAtLogin(env,request);
  const unknown=checked.kind==='unknown';
  const decision=unknown&&!enforce?{allowed:true,status:200}:accessNetworkDecision(checked.kind);
  if(unknown)return decision; // unknown is not a verdict in the deployed CHECK constraint
  if(decision.code==='AIO_VPN_CONNECTION')await rejectSession(checked.kind);
  const verdict=checked.kind;
  await db.prepare(`INSERT INTO aio_session_network_checks_v1
    (session_hash,network_key,verdict,expires_ms,checked_at)
    VALUES(?,?,?,?,?) ON CONFLICT(session_hash,network_key) DO UPDATE SET
    verdict=excluded.verdict,expires_ms=excluded.expires_ms,checked_at=excluded.checked_at`)
    .bind(session.tokenHash,networkKey,verdict,ms+TTL_MS,new Date(ms).toISOString()).run();
  return {...decision,source:'verified'};
}
