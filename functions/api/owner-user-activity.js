/* AIO TunerHub — Owner Last Activity V1 (2026-11-19)
 * Read-only, owner-only view of login, IP activity and unexpired sessions.
 * Session token hashes and complete User-Agent headers are NEVER returned.
 */
import {requireAdmin, json} from '../_community.js';

const respond = (body, status = 200) => json(body, status, {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff'
});

// D1 timestamps may be ISO UTC or SQLite UTC (YYYY-MM-DD HH:MM:SS).
function utc(value) {
  let s = String(value || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?$/.test(s)) s += 'Z';
  const time = Date.parse(s);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function device(userAgent) {
  const ua = String(userAgent || '');
  const os = /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Windows/i.test(ua) ? 'Windows'
    : /Macintosh|Mac OS/i.test(ua) ? 'macOS'
    : /Linux/i.test(ua) ? 'Linux' : 'Nieustalone';
  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Chrome\//i.test(ua) ? 'Chrome'
    : /Safari\//i.test(ua) ? 'Safari' : 'Nieustalona przeglądarka';
  return os + ' / ' + browser;
}

// A change of address during a session is not a new sign-in. Count each
// source separately and return only aggregates, never journal fingerprints.
export const activityPeriodsSQL=`WITH
  periods(days,cutoff) AS (VALUES (1,julianday('now','-1 day')),(7,julianday('now','-7 days')),
    (30,julianday('now','-30 days')),(0,0)),
  addresses AS (
    SELECT d.days,COUNT(DISTINCT NULLIF(i.ip_address,'')) AS observed,
      count(CASE WHEN julianday(i.first_seen_at)>=d.cutoff AND i.ip_address<>'' THEN 1 END) AS new_ips,
      count(CASE WHEN instr(i.ip_address,':')>0 THEN 1 END) AS ipv6
    FROM periods d LEFT JOIN community_user_ips i ON i.user_id=? AND julianday(i.last_seen_at)>=d.cutoff
    GROUP BY d.days
  ), events AS (
    SELECT d.days,
      count(CASE WHEN j.event='login_ok' THEN 1 END) AS logins,
      count(DISTINCT CASE WHEN j.event='login_ok' THEN nullif(j.ip_fingerprint,'') END) AS login_ips,
      count(DISTINCT CASE WHEN j.event='login_ok' THEN nullif(j.device,'') END) AS clients,
      count(CASE WHEN j.event='session_trimmed' THEN 1 END) AS resets,
      count(CASE WHEN j.event='session_replaced' THEN 1 END) AS replacements,
      count(CASE WHEN j.event='signin_switch_attention' THEN 1 END) AS switches,
      count(CASE WHEN j.event='signin_code_attention' THEN 1 END) AS exhausted,
      count(CASE WHEN j.event='signin_browser_confirmed' THEN 1 END) AS confirmations,
      count(CASE WHEN j.event='paid_transfer_hold' THEN 1 END) AS transfer_holds
    FROM periods d LEFT JOIN aio_security_journal j ON j.user_id=?
      AND j.event IN ('login_ok','session_trimmed','session_replaced','paid_transfer_hold',
        'signin_switch_attention','signin_code_attention','signin_browser_confirmed') AND julianday(j.created_at)>=d.cutoff
    GROUP BY d.days
  ) SELECT * FROM addresses JOIN events USING(days) ORDER BY (days=0),days`;

export async function onRequestGet({request, env}) {
  try {
    // Must be checked before any account data is queried.
    await requireAdmin(request, env, true);
    const id = new URL(request.url).searchParams.get('user_id') || '';
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(id)) {
      return respond({ok: false, error: 'Niepoprawne ID użytkownika.'}, 400);
    }
    const db = env.COMMUNITY_DB;
    if (!db) return respond({ok: false, error: 'Brak połączenia z bazą.'}, 503);

    const [person, lastIp, lastSession, count, active, periods] = await Promise.all([
      db.prepare('SELECT a.last_login_at FROM community_auth a WHERE a.user_id=? LIMIT 1').bind(id).first(),
      db.prepare(`SELECT ip_address,first_seen_at,last_seen_at,event_count
        FROM community_user_ips WHERE user_id=?
        ORDER BY julianday(last_seen_at) DESC LIMIT 1`).bind(id).first(),
      db.prepare(`SELECT last_seen_at FROM community_sessions WHERE user_id=?
        ORDER BY julianday(last_seen_at) DESC LIMIT 1`).bind(id).first(),
      db.prepare(`SELECT COUNT(*) AS n, count(DISTINCT nullif(ip_address,'')) AS ips,
        count(CASE WHEN julianday(last_seen_at)>=julianday('now','-15 minutes') THEN 1 END) AS recent FROM community_sessions
        WHERE user_id=? AND julianday(expires_at)>julianday('now')`).bind(id).first(),
      db.prepare(`SELECT created_at,last_seen_at,expires_at,ip_address,user_agent
        FROM community_sessions WHERE user_id=? AND julianday(expires_at)>julianday('now')
        ORDER BY julianday(last_seen_at) DESC LIMIT 20`).bind(id).all(),
      db.prepare(activityPeriodsSQL).bind(id,id).all().catch(()=>null)
    ]);
    if (!person) return respond({ok: false, error: 'Konto nie istnieje.'}, 404);
    const login = utc(person.last_login_at);
    const ipSeen = utc(lastIp?.last_seen_at);
    const sessionSeen = utc(lastSession?.last_seen_at);
    const observed = [login, ipSeen, sessionSeen].filter(Boolean).sort();
    const sessions = (active.results || []).map(s => ({
      created_at: utc(s.created_at),
      last_seen_at: utc(s.last_seen_at),
      expires_at: utc(s.expires_at),
      ip_address: s.ip_address || null,
      device: device(s.user_agent)
    }));
    return respond({
      ok: true,
      last_login_at: login,
      last_activity_at: observed.length ? observed[observed.length - 1] : null,
      last_ip: lastIp ? {address: lastIp.ip_address, seen_at: ipSeen} : null,
      last_session_activity_at: sessionSeen,
      active_sessions: Number(count?.n || 0),
      recent_sessions: Number(count?.recent || 0),
      session_ips: Number(count?.ips || 0),
      periods: periods?.results || null,
      sessions,
      sessions_truncated: Number(count?.n || 0) > sessions.length
    });
  } catch (error) {
    // No raw D1 diagnostics, URLs or authentication details in the response.
    const status = [401, 403].includes(error?.status) ? error.status : 500;
    return respond({ok: false, error: status === 500
      ? 'Nie udało się odczytać aktywności konta.'
      : 'Brak uprawnień do odczytu aktywności.'}, status);
  }
}
