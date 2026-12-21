/* Session overlap is advisory. Only an authenticated, full paid response can
 * contribute a transfer. Never persist an IP, cookie or usable session hash. */
import {ipv6Prefix} from './_aio_network_prefix_v1.js';
import {SESSION_RULES} from './_aio_session_controls_v1.js';

const windowMs=SESSION_RULES.minutes*60000;
const trustedGrant=`(EXISTS(SELECT 1 FROM aio_vip_grants v WHERE v.user_id=s.user_id
  AND v.status='active' AND datetime(v.issued_at)<=datetime('now') AND datetime(v.expires_at)>datetime('now'))
 OR EXISTS(SELECT 1 FROM aio_access_account_grants g WHERE g.user_id=s.user_id
  AND g.source IN ('verified_receipt','owner_verified_support','owner_manual_grant')
  AND datetime(g.issued_at)<=datetime('now') AND datetime(g.expires_at)>datetime('now')))`;

export function deviceClass(request){
  const ua=String(request.headers.get('user-agent')||'').slice(0,500);
  const os=/Android/i.test(ua)?'Android':/iPhone|iPad|iPod|Macintosh.*Mobile\//i.test(ua)?'iOS':/Windows/i.test(ua)?'Windows':/Macintosh|Mac OS/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'Inne';
  const browser=/Edg\//.test(ua)?'Edge':/OPR\//.test(ua)?'Opera':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Inna przeglądarka';
  return os+' / '+browser;
}
const fromAgent=ua=>deviceClass({headers:{get:()=>ua}});

// The page-touch path is throttled by getSession. Repeated observations of
// the same overlap within the window must not bring a read alert back.
export async function observePaidActivity(db,request,userId,tokenHash){
  const ip=request.headers.get('CF-Connecting-IP'),here=deviceClass(request);
  if(!ip||!userId||!tokenHash||here.startsWith('Inne /'))return;
  const peers=await db.prepare(`SELECT b.user_agent FROM community_sessions s
    JOIN community_profiles p ON p.id=s.user_id AND p.role='user'
    JOIN community_sessions b ON b.user_id=s.user_id AND b.token_hash<>s.token_hash
    WHERE s.token_hash=? AND s.user_id=? AND datetime(s.expires_at)>datetime('now')
      AND datetime(b.expires_at)>datetime('now') AND datetime(b.last_seen_at)>=datetime('now','-${SESSION_RULES.minutes} minutes')
      AND b.ip_address<>'' AND b.ip_address<>? AND b.user_agent<>'' AND ${trustedGrant}
    LIMIT 40`).bind(tokenHash,userId,ip).all();
  if(!(peers.results||[]).some(row=>fromAgent(row.user_agent)!==here))return;
  const now=Date.now();
  await db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
    SELECT ?,'paid_activity_attention',?,?,?,'Aktywność różnych sesji w ciągu 15 min. Tylko ostrzeżenie.'
    WHERE NOT EXISTS(SELECT 1 FROM aio_security_journal WHERE user_id=? AND event='paid_activity_attention'
      AND created_at>=?)`).bind(crypto.randomUUID(),userId,new Date(now).toISOString(),here,userId,new Date(now-windowMs).toISOString()).run();
}

export function paidTransferSchema(db){
  return [
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_paid_transfers_v1(
      id TEXT PRIMARY KEY,user_id TEXT NOT NULL,completed_at TEXT NOT NULL,
      session_key TEXT NOT NULL,network_key TEXT NOT NULL,family INTEGER NOT NULL,
      asn_key TEXT,device TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_paid_transfer_user ON aio_paid_transfers_v1(user_id,completed_at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_paid_transfer_time ON aio_paid_transfers_v1(completed_at)')
  ];
}
export function purgeTransfers(db,ms=Date.now()){
  return db.prepare('DELETE FROM aio_paid_transfers_v1 WHERE completed_at<?').bind(new Date(ms-windowMs).toISOString());
}
export function prefix(ip){
  if(!ip)return null;
  if(ip.includes(':'))return ipv6Prefix(ip,64);
  const parts=ip.split('.');
  if(parts.length!==4||!parts.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&Number(x)<=255))return null;
  return parts.slice(0,3).join('.')+'.0/24';
}

// Caller has already classified the file and measured EOF and Content-Length.
// A browser name, a new tab or an unknown UA cannot establish a second device.
// Different address families can share a router. In that case also require
// distinct ASNs supplied by the edge. Never consult forwarding headers.
export async function completedPaidTransfer(db,request,userId,tokenHash,sha256,ms=Date.now()){
  const net=prefix(request.headers.get('CF-Connecting-IP'));
  const device=deviceClass(request).split(' / ')[0];
  if(!net||!userId||!tokenHash||device==='Inne')return;
  const session=await db.prepare(`SELECT user_agent FROM community_sessions WHERE user_id=? AND token_hash=?
    AND datetime(expires_at)>datetime('now')`).bind(userId,tokenHash).first();
  if(!session||fromAgent(session.user_agent).split(' / ')[0]!==device)return;
  const asn=Number(request.cf?.asn);
  const key=(kind,value)=>sha256('aio-paid-v1:'+kind+':'+userId+':'+value);
  const [sessionKey,networkKey,asnKey]=await Promise.all([
    key('session',tokenHash),key('network',net),Number.isSafeInteger(asn)&&asn>0?key('asn',asn):null
  ]);
  const time=new Date(ms).toISOString(),until=new Date(ms+86400000).toISOString();
  const id=crypto.randomUUID(),hold=crypto.randomUUID();
  const reason='Dwa pełne transfery płatnych plików z różnych sesji i sieci w 15 min';
  // D1 serializes the whole batch. A concurrent completion sees the earlier
  // row. Revalidate session and entitlement at insertion, respect manual
  // releases, never renew an active restriction and journal each hold once.
  await db.batch([
    purgeTransfers(db,ms),
    db.prepare(`INSERT INTO aio_paid_transfers_v1(id,user_id,completed_at,session_key,network_key,family,asn_key,device)
      SELECT ?,s.user_id,?,?,?,?,?,? FROM community_sessions s
      JOIN community_profiles p ON p.id=s.user_id AND p.role='user'
      WHERE s.user_id=? AND s.token_hash=? AND datetime(s.expires_at)>datetime('now')
        AND ${trustedGrant}
        AND NOT EXISTS(SELECT 1 FROM aio_security_paid_holds h WHERE h.user_id=s.user_id
          AND ((h.status='active' AND h.expires_at>?) OR h.review_pause_until>? OR h.released_at>=?))`)
      .bind(id,time,sessionKey,networkKey,net.includes(':')?6:4,asnKey,device,userId,tokenHash,time,time,time),
    db.prepare(`INSERT INTO aio_security_paid_holds(user_id,id,created_at,expires_at,status,evidence)
      SELECT a.user_id,?,?,?,'active',?||' • '||b.device||' i '||a.device||' • odstęp '||
        CAST(round(abs(julianday(a.completed_at)-julianday(b.completed_at))*86400) AS INTEGER)||' s'
      FROM aio_paid_transfers_v1 a JOIN aio_paid_transfers_v1 b ON b.user_id=a.user_id
      WHERE a.id=? AND b.completed_at BETWEEN ? AND ?
          AND b.session_key<>a.session_key AND b.device<>a.device AND b.network_key<>a.network_key
          AND (b.family=a.family OR b.asn_key<>a.asn_key)
          AND NOT EXISTS(SELECT 1 FROM aio_security_paid_holds h WHERE h.user_id=a.user_id
            AND (h.released_at>=b.completed_at OR h.review_pause_until>b.completed_at OR
              (h.status='active' AND h.expires_at>b.completed_at)))
      ORDER BY b.completed_at DESC,b.id LIMIT 1
      ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,created_at=excluded.created_at,
        expires_at=excluded.expires_at,status='active',evidence=excluded.evidence,
        released_at=NULL,released_by=NULL,review_pause_until=NULL
      WHERE (aio_security_paid_holds.status='active' AND aio_security_paid_holds.expires_at<=excluded.created_at)
        OR (aio_security_paid_holds.status='released' AND coalesce(aio_security_paid_holds.review_pause_until,'')<=excluded.created_at)`)
      .bind(hold,time,until,reason,id,new Date(ms-windowMs).toISOString(),new Date(ms+windowMs).toISOString()),
    db.prepare(`INSERT INTO aio_security_journal(id,event,user_id,created_at,device,detail)
      SELECT ?,'paid_transfer_hold',user_id,created_at,?,evidence FROM aio_security_paid_holds
      WHERE user_id=? AND id=? AND status='active'`).bind(crypto.randomUUID(),device,userId,hold)
  ]);
}
