// Only the manifest bundled at build time can supply a post. The request supplies no data.
import {editions} from './_aio_auto_editions.js';
import {editionAsset, releases} from './_aio_plugin_posts_20261229.js';
import {projectPostText} from './_aio_post_link_projection.js';
import {getOwnerId} from './_community.js';

const runs = new WeakMap();
const releaseKey = p => 'plugin:' + p.slug + ':' + p.version;

function validate(posts) {
  const ids = new Set(releases.map(p => p.id));
  const keys = new Set();
  for (const p of posts) {
    const key = releaseKey(p);
    const media = editionAsset('aio-releases/' + p.id + '.webp');
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.id) || ids.has(p.id) ||
        !/^[a-z0-9-]+$/.test(p.slug) || !/^[0-9][a-zA-Z0-9.+_-]*$/.test(p.version) || keys.has(key) ||
        !['wtyczki', 'aio-panel', 'skorki'].includes(p.category) ||
        !Number.isFinite(Date.parse(p.published)) || new Date(p.published).toISOString() !== p.published ||
        !media || media.url !== p.cover || !['image/webp', 'image/jpeg', 'image/png'].includes(media.type) ||
        !Number.isSafeInteger(media.size) || media.size < 1 ||
        !p.title?.trim() || !p.content?.trim() || projectPostText(p.content, p.title).targets.length ||
        /github|iptv-org|[a-z]+:\/\/|www\.|⟦AIO-LINK:|\]\s*\(|<\/?[a-z]/i.test(p.title + '\n' + p.content)) {
      throw new Error('Invalid or duplicate AIO release post');
    }
    ids.add(p.id);
    keys.add(key);
  }
  return JSON.stringify([...keys]);
}

async function publish(env) {
  const db = env.COMMUNITY_DB;
  const keys = validate(editions);
  await db.prepare(`CREATE TABLE IF NOT EXISTS aio_editorial_releases (
    release_id TEXT PRIMARY KEY, operation_id TEXT NOT NULL, applied_at TEXT NOT NULL
  )`).run();

  // A marker belongs to a plugin version, not a deployment. It survives manual
  // edits and deletions, even if an old deployment handles a concurrent request.
  const missing = db.prepare(`SELECT value AS release_id FROM json_each(?) v
    WHERE NOT EXISTS (SELECT 1 FROM aio_editorial_releases r WHERE r.release_id=v.value)`).bind(keys);
  const pending = new Set((await missing.all()).results.map(r => r.release_id));
  if (!pending.size) return;
  const owner = await getOwnerId(env);
  if (!owner || !await db.prepare("SELECT id FROM community_profiles WHERE id=? AND role='admin'").bind(owner).first()) {
    throw new Error('Missing editorial owner');
  }

  const rows = editions.filter(p => pending.has(releaseKey(p))).map(p => {
    const key = 'aio-releases/' + p.id + '.webp';
    const {name, type, size} = editionAsset(key);
    return {...p, release_id:releaseKey(p), media:JSON.stringify([{key, name, type, size}])};
  });
  for (let i = 0; i < rows.length; i += 10) {
    const data = JSON.stringify(rows.slice(i, i + 10));
    const operation = crypto.randomUUID();
    // Check the role inside the transaction. Only the worker that claims each
    // release inserts that post and its taxonomy. A collision rolls both back.
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO aio_editorial_releases(release_id,operation_id,applied_at)
        SELECT json_extract(v.value,'$.release_id'),?,? FROM json_each(?) v
        WHERE EXISTS (SELECT 1 FROM community_profiles WHERE id=? AND role='admin')`)
        .bind(operation,new Date().toISOString(),data,owner),
      db.prepare(`INSERT INTO community_posts
        (id,author_id,kind,post_type,category,title,content,status,pinned,featured,locked,attachments,
         solved,comment_count,reaction_count,created_at,updated_at,published_at)
        SELECT json_extract(v.value,'$.id'),?,'official','update',json_extract(v.value,'$.category'),
          json_extract(v.value,'$.title'),json_extract(v.value,'$.content'),'published',0,0,0,
          json_extract(v.value,'$.media'),0,0,0,json_extract(v.value,'$.published'),
          json_extract(v.value,'$.published'),json_extract(v.value,'$.published')
        FROM json_each(?) v JOIN aio_editorial_releases r ON r.release_id=json_extract(v.value,'$.release_id')
        WHERE r.operation_id=?`).bind(owner,data,operation),
      db.prepare(`INSERT INTO aio_post_taxonomy_v4(post_id,subcategory,brand,model,listing_status,updated_at)
        SELECT json_extract(v.value,'$.id'),'wydania','','','',json_extract(v.value,'$.published')
        FROM json_each(?) v JOIN aio_editorial_releases r ON r.release_id=json_extract(v.value,'$.release_id')
        WHERE r.operation_id=?`).bind(data,operation)
    ]);
  }
  if (await missing.first()) throw new Error('AIO release claim incomplete');
}

export async function syncEditions(env, hostname) {
  if (hostname !== 'aio-iptv-projekt.pages.dev' || !editions.length) return;
  const db = env.COMMUNITY_DB;
  if (!runs.has(db)) runs.set(db, publish(env).catch(error => {
    runs.delete(db);
    throw error;
  }));
  return runs.get(db);
}
