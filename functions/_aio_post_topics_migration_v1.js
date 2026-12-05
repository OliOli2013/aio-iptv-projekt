import { archivedPostTopics, reviewedPostTopics } from './_aio_post_topics_archive_v1.js';
import { parseTopicV4 } from './_aio_post_taxonomy_v4.js';

const production = 'aio-iptv-projekt.pages.dev';
const releases = [
  ['catalogue-2026-12-05',archivedPostTopics],
  ['catalogue-2026-12-05-reviewed',reviewedPostTopics],
];
const runs = new WeakMap();

async function titleHash(title) {
  const bytes = new TextEncoder().encode(String(title).replace(/\u0000/g, '').trim().slice(0, 140));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function prepareChange(row, archive) {
  const [, digest, previous, proposed] = archive;
  const [category, postType, subcategory, suggestedBrand, suggestedModel] = proposed;
  const before = {
    category: row.category, postType: row.post_type, subcategory: row.subcategory || '',
    brand: row.brand || '', model: row.model || '', listing: row.listing_status || '',
    revision: row.topic_revision || '',
  };
  if (before.category !== previous[0] || before.postType !== previous[1] ||
      await titleHash(row.title) !== digest) return null;

  const manuallyTagged = before.subcategory && before.subcategory !== previous[2];
  if (manuallyTagged && before.category !== category) return null;

  const after = {
    category, postType,
    ...parseTopicV4(category, {
      subcategory: manuallyTagged ? before.subcategory : subcategory,
      deviceBrand: before.brand || suggestedBrand,
      deviceModel: before.model || (!before.brand || before.brand === suggestedBrand ? suggestedModel : ''),
      listingStatus: before.listing,
    }),
  };
  if (Object.entries(after).every(([key, value]) => before[key] === value)) return null;
  return { id: row.id, title: row.title, before, after };
}

async function apply(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS aio_post_topic_releases (
    release TEXT PRIMARY KEY, operation_id TEXT NOT NULL,
    applied_at TEXT NOT NULL, changes TEXT NOT NULL
  )`).run();
  for (const [release, topics] of releases) await applyRelease(db,release,topics);
}

async function applyRelease(db,release,topics) {
  const applied = await db.prepare('SELECT release FROM aio_post_topic_releases WHERE release=?').bind(release).first();
  if (applied) return;

  const archives = new Map(topics.map(record=>[record[0],record]));
  const { results = [] } = await db.prepare(`SELECT p.id,p.title,p.category,p.post_type,
    t.subcategory,t.brand,t.model,t.listing_status,t.updated_at AS topic_revision
    FROM community_posts p JOIN json_each(?) ids ON p.id=ids.value
    LEFT JOIN aio_post_taxonomy_v4 t ON t.post_id=p.id
    WHERE p.status='published'`).bind(JSON.stringify([...archives.keys()])).all();
  const changes = (await Promise.all(results.map(row=>prepareChange(row,archives.get(row.id))))).filter(Boolean);
  const operation = crypto.randomUUID();
  const now = new Date().toISOString();

  // The snapshot records the exact labels replaced in the same D1 transaction.
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO aio_post_topic_releases(release,operation_id,applied_at,changes)
      SELECT ?,?,?,json_group_array(json_object('id',p.id,
        'before',json_extract(candidate.value,'$.before'),'after',json_extract(candidate.value,'$.after')))
      FROM json_each(?) candidate JOIN community_posts p ON p.id=json_extract(candidate.value,'$.id')
      LEFT JOIN aio_post_taxonomy_v4 t ON t.post_id=p.id
      WHERE p.status='published' AND p.title=json_extract(candidate.value,'$.title')
        AND p.category=json_extract(candidate.value,'$.before.category')
        AND p.post_type=json_extract(candidate.value,'$.before.postType')
        AND COALESCE(t.updated_at,'')=json_extract(candidate.value,'$.before.revision')`)
      .bind(release,operation,now,JSON.stringify(changes)),
    db.prepare(`WITH approved AS (
      SELECT json_extract(change.value,'$.id') AS id,
        json_extract(change.value,'$.after.category') AS category,
        json_extract(change.value,'$.after.postType') AS post_type
      FROM aio_post_topic_releases r, json_each(r.changes) change
      WHERE r.release=? AND r.operation_id=?
    )
    UPDATE community_posts AS p SET category=approved.category,post_type=approved.post_type
      FROM approved WHERE p.id=approved.id`).bind(release,operation),
    db.prepare(`INSERT INTO aio_post_taxonomy_v4(post_id,subcategory,brand,model,listing_status,updated_at)
      SELECT json_extract(change.value,'$.id'),json_extract(change.value,'$.after.subcategory'),
        json_extract(change.value,'$.after.brand'),json_extract(change.value,'$.after.model'),
        json_extract(change.value,'$.after.listing'),?
      FROM aio_post_topic_releases r, json_each(r.changes) change
      WHERE r.release=? AND r.operation_id=?
      ON CONFLICT(post_id) DO UPDATE SET subcategory=excluded.subcategory,brand=excluded.brand,
        model=excluded.model,listing_status=excluded.listing_status,updated_at=excluded.updated_at`)
      .bind(now,release,operation),
  ]);
}

export async function applyPublishedPostTopics(db, hostname) {
  if (hostname !== production) return;
  if (!runs.has(db)) runs.set(db,apply(db).catch(error => {
    runs.delete(db);
    throw error;
  }));
  await runs.get(db);
}
