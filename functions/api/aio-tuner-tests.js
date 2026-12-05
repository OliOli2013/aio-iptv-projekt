import { errorResponse, isoNow, json, requireAdmin, requireUser } from '../_community.js';
import { fail, shortText, tunerRequest } from '../_aio_tuner_data.mjs';
import { testEditionIds } from '../_aio_test_editions.mjs';

const outcomes = new Set(['works', 'partial', 'fails']);
let testsReady = false;

async function ensureTests(db) {
  if (testsReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_tuner_tests (
      id TEXT PRIMARY KEY, edition TEXT NOT NULL,
      author_id TEXT NOT NULL REFERENCES community_profiles(id) ON DELETE CASCADE,
      model TEXT NOT NULL COLLATE NOCASE, image_name TEXT NOT NULL COLLATE NOCASE,
      image_version TEXT NOT NULL COLLATE NOCASE, tested_on TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK(outcome IN ('works','partial','fails')),
      notes TEXT NOT NULL, submitted_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      reviewed_at TEXT,
      UNIQUE(edition,author_id,model,image_name,image_version,tested_on)
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_tuner_tests_public ON aio_tuner_tests(edition,status,tested_on DESC,id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_tuner_tests_author ON aio_tuner_tests(author_id,submitted_at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_tuner_tests_queue ON aio_tuner_tests(status,submitted_at)`)
  ]);
  testsReady = true;
}

const columns = 'id,edition,model,image_name,image_version,tested_on,outcome,notes';

export async function onRequestGet({ request, env }) {
  try {
    const params = new URL(request.url).searchParams;
    const db = env.COMMUNITY_DB;
    if (params.has('queue')) {
      await requireAdmin(request, env);
      const state = params.get('queue');
      if (!['pending','approved','rejected'].includes(state)) throw fail(400, 'Nieprawidłowy stan zgłoszenia.');
      await ensureTests(db);
      const { results } = await db.prepare(`SELECT ${columns},status FROM aio_tuner_tests
        WHERE status = ? ORDER BY submitted_at ${state === 'pending' ? 'ASC' : 'DESC'}, id LIMIT 100`).bind(state).all();
      return json({ ok:true, tests:results });
    }
    const edition = params.get('edition');
    if (!testEditionIds.has(edition)) throw fail(404, 'Wydania nie ma w katalogu testów.');
    await ensureTests(db);
    const { results } = await db.prepare(`SELECT ${columns} FROM aio_tuner_tests
      WHERE edition = ? AND status = 'approved' ORDER BY tested_on DESC, reviewed_at DESC, id LIMIT 100`).bind(edition).all();
    return json({ ok:true, tests:results });
  } catch (error) { return errorResponse(error); }
}

export async function onRequestPost({ request, env }) {
  try {
    const input = await tunerRequest(request);
    const db = env.COMMUNITY_DB;
    if (input.action === 'review') {
      await requireAdmin(request, env);
      if (!['approved','rejected'].includes(input.status) || !/^[\da-f-]{36}$/.test(input.id || '')) {
        throw fail(400, 'Nieprawidłowa decyzja.');
      }
      await ensureTests(db);
      const report = await db.prepare(`UPDATE aio_tuner_tests SET status = ?, reviewed_at = ? WHERE id = ? RETURNING id`)
        .bind(input.status, isoNow(), input.id).first();
      if (!report) throw fail(404, 'Nie można odnaleźć zgłoszenia.');
      return json({ ok:true, status:input.status });
    }
    if (input.action !== 'submit') throw fail(400, 'Nieznana operacja.');
    const { user } = await requireUser(request, env);
    const model = shortText(input.model,100), image = shortText(input.image,60), version = shortText(input.imageVersion,60);
    const tested = typeof input.testedOn === 'string' ? input.testedOn : '';
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(tested) && new Date(tested+'T00:00:00.000Z');
    if (!testEditionIds.has(input.edition) || !model || !image || !version || !outcomes.has(input.outcome) ||
      !parsedDate || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10) !== tested ||
      tested < '2000-01-01' || tested > isoNow().slice(0,10) || input.permission !== true) {
      throw fail(400, 'Podaj wydanie, model tunera, nazwę i wersję systemu, datę, wynik oraz zgodę na publikację.');
    }
    await ensureTests(db);
    const id = crypto.randomUUID();
    const saved = await db.prepare(`INSERT INTO aio_tuner_tests
      (id,edition,author_id,model,image_name,image_version,tested_on,outcome,notes,submitted_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM aio_tuner_tests WHERE author_id = ? AND submitted_at >= ?) < 30
      ON CONFLICT(edition,author_id,model,image_name,image_version,tested_on) DO NOTHING RETURNING id`)
      .bind(id,input.edition,user.id,model,image,version,tested,input.outcome,shortText(input.notes,800),isoNow(),
        user.id,new Date(Date.now()-86400000).toISOString()).first();
    if (!saved) {
      const previous = await db.prepare(`SELECT id FROM aio_tuner_tests
        WHERE edition=? AND author_id=? AND model=? AND image_name=? AND image_version=? AND tested_on=?`)
        .bind(input.edition,user.id,model,image,version,tested).first();
      if (!previous) throw fail(429, 'Wysłano już wiele testów. Spróbuj ponownie jutro.');
      return json({ ok:true, duplicate:true });
    }
    return json({ ok:true }, 201);
  } catch (error) { return errorResponse(error); }
}
