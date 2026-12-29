// One production content migration. The dataset is frozen at deployment.
// A deployment marker survives edits or removal of any individual post.
import { releases } from './_aio_plugin_posts_20261229.js';
import { getOwnerId } from './_community.js';

const batchId = 'plugin-releases-2026-12-29';
const runs = new WeakMap();

async function publish(env) {
  const db = env.COMMUNITY_DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS aio_editorial_releases (
    release_id TEXT PRIMARY KEY, operation_id TEXT NOT NULL, applied_at TEXT NOT NULL
  )`).run();
  if (await db.prepare('SELECT release_id FROM aio_editorial_releases WHERE release_id=?').bind(batchId).first()) return;
  const owner = await getOwnerId(env);
  if (!owner || !await db.prepare("SELECT id FROM community_profiles WHERE id=? AND role='admin'").bind(owner).first()) {
    throw new Error('Missing editorial owner');
  }
  const op = crypto.randomUUID();
  const time = Date.now();
  const rows = releases.map((p, index) => ({
    ...p, published: new Date(time - index).toISOString(),
    media: JSON.stringify([{key:'aio-releases/'+p.id+'.webp', name:p.cover.split('/').pop(),
      type:'image/webp', size:p.size}])
  }));
  const dataset = JSON.stringify(rows);
  // D1 batch is atomic. Only the worker that claims this release inserts rows.
  // Never update a pre-existing post, its taxonomy, or the user's own changes.
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO aio_editorial_releases(release_id,operation_id,applied_at)
      SELECT ?,?,? FROM community_profiles WHERE id=? AND role='admin'`)
      .bind(batchId,op,new Date(time).toISOString(),owner),
    db.prepare(`INSERT INTO community_posts
      (id,author_id,kind,post_type,category,title,content,status,pinned,featured,locked,attachments,
       solved,comment_count,reaction_count,created_at,updated_at,published_at)
      SELECT json_extract(v.value,'$.id'),?,'official','update',json_extract(v.value,'$.category'),
        json_extract(v.value,'$.title'),json_extract(v.value,'$.content'),'published',0,0,0,
        json_extract(v.value,'$.media'),0,0,0,json_extract(v.value,'$.published'),
        json_extract(v.value,'$.published'),json_extract(v.value,'$.published')
      FROM aio_editorial_releases r, json_each(?) v
      WHERE r.release_id=? AND r.operation_id=?`).bind(owner,dataset,batchId,op),
    db.prepare(`INSERT INTO aio_post_taxonomy_v4(post_id,subcategory,brand,model,listing_status,updated_at)
      SELECT json_extract(v.value,'$.id'),'wydania','','','',json_extract(v.value,'$.published')
      FROM aio_editorial_releases r, json_each(?) v
      WHERE r.release_id=? AND r.operation_id=?`).bind(dataset,batchId,op)
  ]);
}

export async function publishDecemberEditions(env,hostname) {
  if (hostname !== 'aio-iptv-projekt.pages.dev') return;
  const db = env.COMMUNITY_DB;
  if (!runs.has(db)) runs.set(db, publish(env).catch(error => {
    runs.delete(db);
    throw error;
  }));
  return runs.get(db);
}
