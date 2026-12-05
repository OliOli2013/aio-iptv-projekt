import { cookieValue, errorResponse, getSession, json, requireUser } from '../_community.js';
import { fail, shortText, tunerRequest } from '../_aio_tuner_data.mjs';

const MAX_WATCHES = 64;
const PROJECT_ID = /^[a-z0-9][a-z0-9-]{0,109}$/;
const PROFILE_FIELDS = { model:100, system:60, systemVersion:60, python:30, satellites:150, connection:50 };
let preferencesReady = false;

async function ensurePreferences(db) {
  if (preferencesReady) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS aio_tuner_preferences (
    user_id TEXT PRIMARY KEY REFERENCES community_profiles(id) ON DELETE CASCADE,
    sync_key TEXT NOT NULL,
    profile TEXT NOT NULL DEFAULT '{}',
    watches TEXT NOT NULL DEFAULT '{}',
    profile_revision INTEGER NOT NULL DEFAULT 0
  )`).run();
  preferencesReady = true;
}

function profileValue(raw) {
  const fields = Object.entries(PROFILE_FIELDS).map(([key, max]) => [key, shortText(raw?.[key], max)]);
  return Object.fromEntries(fields.filter(([, value]) => value));
}

function watchValue(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const entry = { name:shortText(raw.name,100), installed:shortText(raw.installed,64), seen:shortText(raw.seen,64) };
  return entry.name && entry.seen ? entry : null;
}

function startingWatches(raw) {
  const entries = [];
  for (const [id, value] of Object.entries(raw || {})) {
    const watch = watchValue(value);
    if (PROJECT_ID.test(id) && watch) entries.push([id, watch]);
  }
  if (entries.length > MAX_WATCHES) throw fail(400, `Można synchronizować do ${MAX_WATCHES} obserwowanych projektów.`);
  return Object.fromEntries(entries);
}

function send(row, account) {
  return json({ ok:true, authenticated:true, account, enabled:!!row, preferences:row ? {
    key:row.sync_key, profile:JSON.parse(row.profile), watches:JSON.parse(row.watches),
    profileRevision:row.profile_revision
  } : null });
}

export async function onRequestGet({ request, env }) {
  try {
    if (!cookieValue(request, 'aio_community_session')) return json({ ok:true, authenticated:false, enabled:false });
    const session = await getSession(request, env, { touch:false });
    if (!session || session.banned || session.blocked) return json({ ok:true, authenticated:false, enabled:false });
    const db = env.COMMUNITY_DB;
    await ensurePreferences(db);
    return send(await db.prepare('SELECT * FROM aio_tuner_preferences WHERE user_id = ?').bind(session.user.id).first(), session.user.id);
  } catch (error) { return errorResponse(error); }
}

export async function onRequestPost({ request, env }) {
  try {
    const input = await tunerRequest(request, 32768);
    const { user } = await requireUser(request, env);
    const db = env.COMMUNITY_DB;
    await ensurePreferences(db);
    if (input.action === 'enable') {
      if (input.account !== user.id) throw fail(409, 'Konto zmieniło się. Odśwież formularz.');
      await db.prepare(`INSERT INTO aio_tuner_preferences (user_id,sync_key,profile,watches)
        VALUES (?,?,?,?) ON CONFLICT(user_id) DO NOTHING`)
        .bind(user.id, crypto.randomUUID(), JSON.stringify(profileValue(input.profile)), JSON.stringify(startingWatches(input.watches))).run();
      return send(await db.prepare('SELECT * FROM aio_tuner_preferences WHERE user_id = ?').bind(user.id).first(), user.id);
    }
    const key = shortText(input.key, 36);
    if (!/^[\da-f-]{36}$/.test(key)) throw fail(400, 'Brak aktywnej synchronizacji.');
    if (input.action === 'disable') {
      const deleted = await db.prepare('DELETE FROM aio_tuner_preferences WHERE user_id = ? AND sync_key = ? RETURNING user_id')
        .bind(user.id, key).first();
      if (deleted) return send(null, user.id);
    }
    if (input.action === 'profile') {
      if (!Number.isSafeInteger(input.profileRevision) || input.profileRevision < 0) throw fail(400, 'Nieprawidłowa wersja profilu.');
      const row = await db.prepare(`UPDATE aio_tuner_preferences SET profile = ?, profile_revision = profile_revision + 1
        WHERE user_id = ? AND sync_key = ? AND profile_revision = ? RETURNING *`)
        .bind(JSON.stringify(profileValue(input.profile)), user.id, key, input.profileRevision).first();
      if (row) return send(row, user.id);
    }
    if (input.action === 'watch') {
      if (typeof input.projectId !== 'string' || !PROJECT_ID.test(input.projectId)) throw fail(400, 'Nieprawidłowy projekt.');
      const path = '$.' + input.projectId;
      const value = watchValue(input.entry);
      if (input.entry !== null && !value) throw fail(400, 'Uzupełnij dane obserwowanego wydania.');
      const expected = watchValue(input.expected);
      const previous = expected ? JSON.stringify(expected) : 'null';
      const row = value
        ? await db.prepare(`UPDATE aio_tuner_preferences SET watches = json_set(watches, ?, json(?))
            WHERE user_id = ? AND sync_key = ? AND coalesce(json_extract(watches, ?), 'null') = ?
              AND (json_type(watches, ?) IS NOT NULL OR (SELECT COUNT(*) FROM json_each(watches)) < ?)
            RETURNING *`).bind(path, JSON.stringify(value), user.id, key, path, previous, path, MAX_WATCHES).first()
        : await db.prepare(`UPDATE aio_tuner_preferences SET watches = json_remove(watches, ?)
            WHERE user_id = ? AND sync_key = ? AND coalesce(json_extract(watches, ?), 'null') = ?
            RETURNING *`).bind(path, user.id, key, path, previous).first();
      if (row) return send(row, user.id);
      const latest = await db.prepare('SELECT watches FROM aio_tuner_preferences WHERE user_id = ? AND sync_key = ?')
        .bind(user.id,key).first();
      if (latest && value) {
        const watches = JSON.parse(latest.watches);
        if (!Object.hasOwn(watches,input.projectId) && Object.keys(watches).length >= MAX_WATCHES) {
          throw fail(400, `Można synchronizować do ${MAX_WATCHES} obserwowanych projektów.`);
        }
      }
    }
    if (!['disable','profile','watch'].includes(input.action)) throw fail(400, 'Nieznana operacja.');
    throw fail(409, 'Dane zmieniły się na innym urządzeniu. Sprawdź najnowszy zapis i spróbuj ponownie.');
  } catch (error) { return errorResponse(error); }
}
