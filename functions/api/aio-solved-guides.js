import { errorResponse, isoNow, json, requireAdmin } from '../_community.js';
import { fail, shortText, tunerRequest } from '../_aio_tuner_data.mjs';

const postId = /^[a-z0-9_-]{8,100}$/i;
let guidesReady = false;

async function ensureGuides(db) {
  if (guidesReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_solved_guides (
      post_id TEXT PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
      title TEXT NOT NULL, symptom TEXT NOT NULL, solution TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published')),
      revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, published_at TEXT,
      source_solved_at TEXT
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_solved_guides_public ON aio_solved_guides(state,published_at DESC)`)
  ]);
  guidesReady = true;
}

const solved = "p.status = 'published' AND p.solved = 1 AND p.post_type = 'problem'";

export async function onRequestGet({ env }) {
  try {
    const db = env.COMMUNITY_DB;
    await ensureGuides(db);
    const { results } = await db.prepare(`SELECT g.post_id,g.title,g.symptom,g.solution,g.published_at
      FROM aio_solved_guides g JOIN community_posts p ON p.id = g.post_id
      WHERE ${solved} AND g.state = 'published' AND p.solved_at IS g.source_solved_at
      ORDER BY g.published_at DESC,g.post_id LIMIT 100`).all();
    return json({ ok:true, guides:results });
  } catch (error) { return errorResponse(error); }
}

export async function onRequestPost({ request, env }) {
  try {
    const input = await tunerRequest(request, 32768);
    await requireAdmin(request, env);
    if (typeof input.postId !== 'string' || !postId.test(input.postId)) throw fail(400, 'Nieprawidłowy identyfikator wpisu.');
    const db = env.COMMUNITY_DB;
    await ensureGuides(db);
    const source = await db.prepare(`SELECT p.title,p.content,p.solved_at,c.content AS best_answer
      FROM community_posts p LEFT JOIN community_comments c
        ON c.id=p.best_comment_id AND c.post_id=p.id AND c.status='published'
      WHERE p.id=? AND ${solved}`).bind(input.postId).first();
    if (!source) throw fail(409, 'Wątek musi być opublikowany i oznaczony jako rozwiązany.');
    if (input.action === 'draft') {
      await db.prepare(`INSERT INTO aio_solved_guides (post_id,title,symptom,solution,updated_at)
        VALUES (?,?,?,?,?) ON CONFLICT(post_id) DO NOTHING`)
        .bind(input.postId,shortText(source.title,160),shortText(source.content,1600),shortText(source.best_answer,5000),isoNow()).run();
    } else if (['save','publish','withdraw'].includes(input.action)) {
      if (!Number.isSafeInteger(input.revision) || input.revision < 0) throw fail(400, 'Otwórz aktualny szkic.');
      const state = input.action === 'publish' ? 'published' : 'draft';
      const title = shortText(input.title,160), symptom = shortText(input.symptom,1600), solution = shortText(input.solution,5000);
      if (state === 'published' && (!title || !symptom || !solution)) {
        throw fail(400, 'Uzupełnij tytuł, objaw i rozwiązanie przed publikacją.');
      }
      const update = await db.prepare(`UPDATE aio_solved_guides SET title=?,symptom=?,solution=?,state=?,
        revision=revision+1,updated_at=?,published_at=?,source_solved_at=?
        WHERE post_id=? AND revision=? AND EXISTS (SELECT 1 FROM community_posts p WHERE p.id=? AND ${solved} AND p.solved_at IS ?)
        RETURNING post_id`)
        .bind(title,symptom,solution,state,isoNow(),state === 'published' ? isoNow() : null,source.solved_at,
          input.postId,input.revision,input.postId,source.solved_at).first();
      if (!update) throw fail(409, 'Wątek lub szkic się zmienił. Otwórz poradnik ponownie.');
    } else {
      throw fail(400, 'Nieznana operacja.');
    }
    const guide = await db.prepare('SELECT * FROM aio_solved_guides WHERE post_id=?').bind(input.postId).first();
    if (guide?.state === 'published' && guide.source_solved_at !== source.solved_at) guide.state = 'draft';
    return json({ ok:true, guide });
  } catch (error) { return errorResponse(error); }
}
