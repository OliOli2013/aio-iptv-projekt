import {editionAsset} from './_aio_plugin_posts_20261229.js';
import {singleSessionSchema} from './_aio_session_controls_v1.js';
import {observePaidActivity} from './_aio_paid_transfer_v1.js';
import {ensureRelatedReviewV1} from './_aio_related_review_v1.js';
import {usernameRenameReview} from './_aio_username_policy_v1.js'; // AIO_USERNAME_PROTECTION_V1_20261118

import {emailVerificationStatus} from './_aio_email_verification.js';
import {activeIpHold} from './_aio_ip_one_account_v7.js';
import {strictGlobalHold} from './_aio_strict_ip_v4.js'; // V4.2 GLOBAL
import {ACCOUNT_RESTRICTED} from './_aio_public_notices_v1.js';
const enc = new TextEncoder();
let __aioCFReady_schemaReadyPromise = false;

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}

export async function ensureSchema(env) {
  // AIO_CF_PROMISE_LOGIN_FIX_V1_20261119: request-bound D1 Promise is NEVER cached between HTTP requests.
  if (__aioCFReady_schemaReadyPromise) return true;
  let schemaReadyPromise = null;

  const db = env.COMMUNITY_DB;
  if (!db) throw new Error("Brak bindingu COMMUNITY_DB.");
  const sql = [
    // A mailbox read and an explicit acknowledgement are different events.
    // One immutable receipt per message, tied to the original private delivery.
    `CREATE TABLE IF NOT EXISTS aio_owner_message_ack_v1 (
      message_id TEXT PRIMARY KEY REFERENCES aio_owner_messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL, required_at TEXT NOT NULL, confirmed_at TEXT, cancelled_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_owner_ack_pending_v1
      ON aio_owner_message_ack_v1(user_id,required_at,message_id)
      WHERE confirmed_at IS NULL AND cancelled_at IS NULL`,
    `CREATE TABLE IF NOT EXISTS community_auth (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_iterations INTEGER NOT NULL DEFAULT 100000,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at TEXT,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS community_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ip_address TEXT,
      user_agent TEXT,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON community_sessions(user_id, expires_at)`,
    ...singleSessionSchema,
    `CREATE INDEX IF NOT EXISTS idx_auth_email ON community_auth(email)`,
    `CREATE TABLE IF NOT EXISTS community_login_attempts (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      first_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      blocked_until TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS community_password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      requested_ip TEXT,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_password_resets_user ON community_password_resets(user_id, expires_at)`,
    `CREATE TABLE IF NOT EXISTS community_password_reset_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email_snapshot TEXT NOT NULL,
      requested_ip TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      code_hash TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      approved_at TEXT,
      approved_by TEXT,
      used_at TEXT,
      cancelled_at TEXT,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_password_reset_requests_status ON community_password_reset_requests(status, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_password_reset_requests_user ON community_password_reset_requests(user_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS community_chat_messages (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      attachments TEXT NOT NULL DEFAULT '[]',
      reply_to TEXT,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      edited_at TEXT,
      deleted_at TEXT,
      deleted_by TEXT,
      FOREIGN KEY(author_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON community_chat_messages(created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_chat_messages_author ON community_chat_messages(author_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS community_chat_reactions (
      message_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(message_id,user_id,type),
      FOREIGN KEY(message_id) REFERENCES community_chat_messages(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_reactions_message ON community_chat_reactions(message_id)`,
    `CREATE TABLE IF NOT EXISTS community_chat_presence (
      user_id TEXT PRIMARY KEY,
      last_seen_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_presence_seen ON community_chat_presence(last_seen_at)`,
    `CREATE TABLE IF NOT EXISTS aio_site_page_views (
      day TEXT NOT NULL,
      path TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(day,path)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_site_page_views_day ON aio_site_page_views(day)`,
    `CREATE TABLE IF NOT EXISTS aio_site_visitors (
      day TEXT NOT NULL,
      visitor_hash TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      PRIMARY KEY(day,visitor_hash)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_site_visitors_day ON aio_site_visitors(day)`,
    `CREATE TABLE IF NOT EXISTS aio_access_events (
      id TEXT PRIMARY KEY, event_type TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'download', target TEXT, path TEXT, method TEXT, visitor_hash TEXT, user_id TEXT, day TEXT NOT NULL, created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE SET NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_access_events_day ON aio_access_events(day,event_type)`,
    `CREATE INDEX IF NOT EXISTS idx_access_events_created ON aio_access_events(created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_access_events_target ON aio_access_events(target)`
  ];
  if (!schemaReadyPromise) {
    schemaReadyPromise = db.batch(sql.map(q => db.prepare(q))).catch(error => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  await schemaReadyPromise;
  __aioCFReady_schemaReadyPromise = true; // AIO_CF_PROMISE_LOGIN_FIX_V1_20261119
}

function b64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const raw = atob(s);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64(a);
}
export async function sha256(value) {
  const data = typeof value === "string" ? enc.encode(value) : value;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return b64(digest);
}
export async function hashPassword(password, saltB64 = null, iterations = 100000) {
  // Cloudflare Workers WebCrypto currently accepts PBKDF2 up to 100000 iterations.
  // Clamp defensively so a stale database value or future config typo cannot crash auth.
  iterations = Math.max(1, Math.min(100000, Number(iterations || 100000)));
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256
  ));
  return { hash: b64(bits), salt: b64(salt), iterations };
}
export function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i=0;i<a.length;i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function cookieValue(request, name) {
  const cookie = request.headers.get("cookie") || "";
  const parts = cookie.split(";").map(x => x.trim());
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return "";
}
export function sessionCookie(token, maxAge = 2592000) {
  return `aio_community_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export function clearSessionCookie() {
  return "aio_community_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
export function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
}

export function cleanEmail(value) {
  return String(value || "").trim().toLowerCase().slice(0, 254);
}
export function cleanText(value, max = 50000) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
}
export function boolInt(value) {
  return value ? 1 : 0;
}
export function isoNow() { return new Date().toISOString(); }
export function addDays(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

export async function getSession(request, env, {touch=true,allowUnverified=false,allowRename=false} = {}) {
  await ensureSchema(env);
  await ensureRelatedReviewV1(env);
  const token = cookieValue(request, "aio_community_session");
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.COMMUNITY_DB.prepare(`
    SELECT s.token_hash, s.user_id, s.expires_at,
           (SELECT message_id FROM aio_owner_message_ack_v1
             WHERE user_id=s.user_id AND confirmed_at IS NULL AND cancelled_at IS NULL
             ORDER BY required_at,message_id LIMIT 1) AS pending_message_id,
           s.last_seen_at AS session_last_seen_at,
           p.id, p.display_name, p.avatar_url, p.avatar_key,
           p.tuner_model, p.system_name, p.system_version, p.python_version,
           p.bio, p.role, p.trusted, p.banned_until, p.ban_reason,
           p.created_at, p.updated_at
    FROM community_sessions s
    JOIN community_profiles p ON p.id = s.user_id
    WHERE s.token_hash = ? AND datetime(s.expires_at) > datetime('now')
    LIMIT 1
  `).bind(tokenHash).first();
  if (!row) return null;

  const profile = publicProfile(row);
  profile.is_owner = await isOwnerId(env, profile.id, profile.role);
  // Hide internal ban reasons from the user's session/profile API. Owner-only
  // security reports continue reading the full reason directly from D1.
  if(!profile.is_owner && profile.ban_reason)profile.ban_reason=ACCOUNT_RESTRICTED;
  if(!profile.is_owner){
    // V4.2: enforce persistent account hold regardless of the current IP.
    const strict=await strictGlobalHold(env,profile.id);
    if(strict){profile.ban_reason=ACCOUNT_RESTRICTED;return {banned:true,tokenHash,user:profile,strict_v42:true};}
    const ipHold=await activeIpHold(env,profile.id,request);
    if(ipHold){profile.ban_reason=ACCOUNT_RESTRICTED;return {banned:true,tokenHash,user:profile,ip_policy:true};}
  }
  if(!allowUnverified){
    const ev=await emailVerificationStatus(env,profile.id);
    if(ev.required)return null; // pending account cannot authorize community operations
  }

  const ip = clientIp(request);
  // The server-verified owner must not lose their own administration session
  // because their current network has a user-facing IP block.
  if (ip && !profile.is_owner) {
    const block = await env.COMMUNITY_DB.prepare(`
      SELECT id, reason, permanent, expires_at
      FROM community_ip_blocks
      WHERE ip_address = ? AND active = 1
        AND (permanent = 1 OR expires_at IS NULL OR datetime(expires_at) > datetime('now'))
      LIMIT 1
    `).bind(ip).first();
    if (block) return { blocked: true, block, tokenHash, user: profile };
  }
  if (!profile.is_owner && row.banned_until && Date.parse(row.banned_until) > Date.now()) {
    return { banned: true, tokenHash, user: profile };
  }
  // Legacy account may access only /api/aio-username-policy until it changes its name.
  if(!allowRename && !profile.is_owner){
    const pending=await usernameRenameReview(env,profile.id,profile.display_name,profile.role);
    if(pending)return {banned:true,rename_required:true,tokenHash,user:profile};
  }

  const touchAcceptedSession=async()=>{
    const lastSeen = Date.parse(row.session_last_seen_at || "");
    const shouldTouch = !Number.isFinite(lastSeen) || (Date.now() - lastSeen >= 5 * 60 * 1000);
    if (shouldTouch) {
      await Promise.allSettled([
        env.COMMUNITY_DB.prepare(`UPDATE community_sessions SET last_seen_at=CURRENT_TIMESTAMP WHERE token_hash=?`)
          .bind(tokenHash).run(),
        recordIp(env, row.user_id, ip, "access"),
        // At most once per touch interval. Ordinary browsing only warns.
        profile.role==='user'&&observePaidActivity(env.COMMUNITY_DB,request,row.user_id,tokenHash)
      ]);
    }
  };
  if(touch)await touchAcceptedSession();
  return { tokenHash, user:profile, touch:touchAcceptedSession,
    pendingMessageId:profile.is_owner?null:row.pending_message_id||null };
}

export function publicProfile(row) {
  if (!row) return null;
  return {
    id: row.id || row.user_id,
    display_name: row.display_name || "Użytkownik",
    avatar_url: row.avatar_key ? `/api/community-media?key=${encodeURIComponent(row.avatar_key)}` : (row.avatar_url || ""),
    avatar_key: row.avatar_key || "",
    tuner_model: row.tuner_model || "",
    system_name: row.system_name || "",
    system_version: row.system_version || "",
    python_version: row.python_version || "",
    bio: row.bio || "",
    role: row.role || "user",
    trusted: Boolean(row.trusted),
    banned_until: row.banned_until || null,
    ban_reason: row.ban_reason || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null
  };
}
export async function getOwnerId(env) {
  const configured = String(env?.COMMUNITY_OWNER_USER_ID || "").trim();
  if (configured) return configured;
  const row = await env.COMMUNITY_DB.prepare(`
    SELECT id FROM community_profiles
    WHERE role='admin'
    ORDER BY datetime(created_at) ASC
    LIMIT 1
  `).first();
  return String(row?.id || "");
}
export async function isOwnerId(env, userId, role = "") {
  if (!userId || String(role || "") !== "admin") return false;
  const ownerId = await getOwnerId(env);
  return Boolean(ownerId && ownerId === String(userId));
}
export function isAdmin(session) {
  return Boolean(session && session.user && session.user.is_owner === true);
}
export function isFullAdmin(session) {
  return isAdmin(session);
}
export async function requireUser(request, env) {
  const session = await getSession(request, env);
  if (!session) throw Object.assign(new Error("Zaloguj się do Społeczności AIO."), {status:401});
  if (session.blocked) throw Object.assign(new Error(ACCOUNT_RESTRICTED), {status:403});
  if (session.banned) throw Object.assign(new Error("Konto jest zablokowane."), {status:403});
  if (session.pendingMessageId) throw Object.assign(new Error("Potwierdź ostrzeżenie w zakładce Moje konto."), {status:428});
  return session;
}
export async function requireAdmin(request, env, full = false) {
  const s = await requireUser(request, env);
  if (!isAdmin(s)) {
    throw Object.assign(new Error("Panel właściciela jest dostępny wyłącznie dla właściciela AIO."), {status:403});
  }
  return s;
}

export async function recordIp(env, userId, ip, event = "access") {
  if (!ip || !userId) return;
  await env.COMMUNITY_DB.prepare(`
    INSERT INTO community_user_ips
      (id,user_id,ip_address,first_seen_at,last_seen_at,event_count,last_event)
    VALUES (?,?,?,?,?,1,?)
    ON CONFLICT(user_id,ip_address) DO UPDATE SET
      last_seen_at=excluded.last_seen_at,
      event_count=community_user_ips.event_count+1,
      last_event=excluded.last_event
  `).bind(crypto.randomUUID(), userId, ip, isoNow(), isoNow(), event).run();
}

export function parseAttachments(text) {
  try {
    const arr = Array.isArray(text) ? text : JSON.parse(text || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (_) { return []; }
}
export function decorateAttachment(item) {
  if (!item || typeof item !== "object") return null;
  const key = String(item.key || item.path || "");
  if (!key) return null;
  const edition = editionAsset(key);
  if (edition) return {key, path:key, ...edition};
  return {
    key,
    path: key,
    name: cleanText(item.name || "obraz", 180),
    type: cleanText(item.type || "image/jpeg", 80),
    size: Number(item.size || 0),
    url: `/api/community-media?key=${encodeURIComponent(key)}`
  };
}
export function decoratePost(row) {
  if (!row) return null;
  const attachments = parseAttachments(row.attachments).map(decorateAttachment).filter(Boolean);
  return {
    ...row,
    pinned: Boolean(row.pinned),
    featured: Boolean(row.featured),
    locked: Boolean(row.locked),
    solved: Boolean(row.solved),
    comment_count: Number(row.comment_count || 0),
    reaction_count: Number(row.reaction_count || 0),
    attachments,
    author: row.author_display_name ? {
      id: row.author_id,
      display_name: row.author_display_name,
      avatar_url: row.author_avatar_key ? `/api/community-media?key=${encodeURIComponent(row.author_avatar_key)}` : (row.author_avatar_url || ""),
      avatar_key: row.author_avatar_key || "",
      tuner_model: row.author_tuner_model || "",
      system_name: row.author_system_name || "",
      role: row.author_role || "user"
    } : undefined
  };
}

export async function bodyJson(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) throw Object.assign(new Error("Oczekiwano danych JSON."), {status:400});
  try { return await request.json(); }
  catch { throw Object.assign(new Error("Nieprawidłowy JSON."), {status:400}); }
}

export function errorResponse(error) {
  const status = Number(error && error.status || 500);
  // Avoid exposing stack traces, SQL details and Cloudflare binding names to visitors.
  const safeStatus = status >= 400 && status <= 599 ? status : 500;
  const raw = String(error && error.message || '');
  const hiddenDetail = /Cloudflare|Supabase|\bD1\b|\bR2\b|SQL|binding|stack|TypeError|ReferenceError|\/api\/|\bHTTP\s*[45]\d\d|\/contact\.html|AIO Security V\d/i.test(raw);
  const message = safeStatus >= 500 ? "Ta funkcja jest chwilowo niedostępna. Spróbuj ponownie później." :
    (hiddenDetail ? "Nie można wykonać operacji. Spróbuj ponownie lub skontaktuj się z nami." : (raw || "Nie można wykonać operacji."));
  if (safeStatus >= 500) console.error('[AIO community] Internal error:',error);
  return json({ok:false,error:message}, safeStatus);
}

export function allowedCategory(v) {
  return ["pomoc","aio-panel","iptv","kanaly","picony","oscam","systemy","wtyczki","skorki","aplikacje","testy","inne","backupy","porady","gielda"].includes(v) ? v : "inne";
}
export function allowedPostType(v) {
  return ["problem","information","update","guide","discussion"].includes(v) ? v : "problem";
}
export function allowedReaction(v) {
  return ["helpful","works","thanks"].includes(v) ? v : "";
}
export function allowedTargetType(v) {
  return ["post","comment","profile"].includes(v) ? v : "";
}

export async function countRows(env, sql, ...params) {
  const row = await env.COMMUNITY_DB.prepare(sql).bind(...params).first();
  return Number(row?.n || 0);
}

export async function moderationLog(env, actorId, data = {}) {
  await env.COMMUNITY_DB.prepare(`
    INSERT INTO community_moderation_log
      (id,actor_id,target_user_id,target_type,target_id,action,reason,ip_address,metadata,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `).bind(
    crypto.randomUUID(), actorId || null, data.targetUserId || null, data.targetType || "user",
    data.targetId || null, data.action || "action", data.reason || null, data.ip || null,
    JSON.stringify(data.metadata || {}), isoNow()
  ).run();
}
