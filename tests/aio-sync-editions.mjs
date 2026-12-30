import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {projectPostText} from '../functions/_aio_post_link_projection.js';

// Replace only the bundled manifest in this test process. No network or test
// route in the live worker is needed for a simulated release.
const fixture = [
  {id:'00000000-0000-5000-8000-000000000001', slug:'picon-updater', version:'2.2.0',
    title:'PiconUpdater 2.2.0', content:'Nowy podgląd piconów przed zapisem.', category:'wtyczki',
    cover:'/assets/img/releases/picon-updater-2.2.0.jpg', size:21341, mime:'image/jpeg',
    gallery:[
      {cover:'/assets/img/releases/picon-updater-list.webp', size:1834, mime:'image/webp'},
      {cover:'/assets/img/releases/picon-updater-settings.png', size:7205, mime:'image/png'}
    ],
    published:'2027-01-03T11:03:00.000Z'},
  {id:'00000000-0000-5000-8000-000000000002', slug:'aio-panel', version:'18.3.1',
    title:'AIO Panel 18.3.1', content:'Poprawiono import list.', category:'aio-panel',
    cover:'/assets/img/releases/aio-panel-18.3.1.webp', size:14271, mime:'image/webp',
    published:'2027-01-04T11:03:00.000Z'}
];
const data = 'data:text/javascript,' + encodeURIComponent('export const editions = '+JSON.stringify(fixture));
registerHooks({resolve(s,c,next) {
  if (s === 'cloudflare:sockets') return {url:'data:text/javascript,export const connect=()=>{throw new Error("offline")}',shortCircuit:true};
  if (s.endsWith('/_aio_auto_editions.js')) return {url:data,shortCircuit:true};
  return next(s,c);
}});
const {editions} = await import('../functions/_aio_auto_editions.js');
const {syncEditions} = await import('../functions/_aio_sync_editions.js');
const {editionAsset,editionCover,releases} = await import('../functions/_aio_plugin_posts_20261229.js');
const {decoratePost} = await import('../functions/_community.js');
const host = 'aio-iptv-projekt.pages.dev';

function init() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE community_profiles(id PRIMARY KEY,role,created_at);
    INSERT INTO community_profiles VALUES('admin01','admin','2026-01-02'),('member01','user','2026-01-01');
    CREATE TABLE community_posts(id TEXT PRIMARY KEY,author_id,kind,post_type,category,title,content,status,pinned,
      featured,locked,attachments,solved,comment_count,reaction_count,created_at,updated_at,published_at);
    CREATE TABLE aio_post_taxonomy_v4(post_id TEXT PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
      subcategory,brand,model,listing_status,updated_at);`);
  const db = () => ({
    queries:0,
    prepare(query) {
      this.queries++;
      const stmt = sql.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first() { return stmt.get(...args); },
        all() { return {results:stmt.all(...args)}; },
        run() { return stmt.run(...args); }
      };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        for (const statement of statements) statement.run();
        sql.exec('COMMIT');
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    }
  });
  return {sql,db,all:()=>sql.prepare('SELECT * FROM community_posts ORDER BY created_at').all()};
}

test('Only production publishes. Concurrent workers and repeated requests publish once.', async () => {
  const {sql,db,all} = init();
  const env = {COMMUNITY_DB:db()};
  await syncEditions(env,'preview.'+host);
  assert.equal(env.COMMUNITY_DB.queries,0);
  await Promise.all([syncEditions(env,host),syncEditions(env,host),syncEditions({COMMUNITY_DB:db()},host)]);
  const queries = env.COMMUNITY_DB.queries;
  await syncEditions(env,host);
  assert.equal(env.COMMUNITY_DB.queries,queries);
  assert.equal(all().length,2);
  assert.equal(sql.prepare("SELECT count(*) n FROM aio_post_taxonomy_v4 WHERE subcategory='wydania'").get().n,2);
  for (const [i,row] of all().entries()) {
    const expected = fixture[i];
    assert.equal(row.id,expected.id);
    assert.equal(row.title,expected.title);
    assert.equal(row.published_at,expected.published);
    assert.equal(row.author_id,'admin01');
    assert.equal(row.status,'published');
    assert.equal(row.kind,'official');
    assert.equal(row.post_type,'update');
    assert.deepEqual(projectPostText(row.content,row.title).targets,[]);
    const key = 'aio-releases/'+expected.id+'.webp';
    assert.equal(JSON.parse(row.attachments)[0].key,key);
    const pictures = [expected, ...(expected.gallery || [])];
    const saved = decoratePost(row).attachments;
    assert.deepEqual(saved.map(a=>a.url), pictures.map(p=>p.cover));
    assert.deepEqual(saved.map(a=>a.size), pictures.map(p=>p.size));
    assert.deepEqual(saved.map(a=>a.type), pictures.map(p=>p.mime));
    assert.equal(new Set(saved.map(a=>a.key)).size, pictures.length);
    assert.equal(editionCover(key),expected.cover);
    assert.equal(editionAsset(key).type,expected.mime);
    const previous = [{key, name:'previous.webp', size:99, type:'image/webp'}];
    const current = decoratePost({...row, attachments:previous}).attachments[0];
    assert.equal(current.url,expected.cover);
    assert.equal(current.size,expected.size);
    assert.equal(current.type,expected.mime);
  }
  assert.equal(editionCover('aio-releases/'+releases[0].id+'.webp'),releases[0].cover);
  assert.equal(editionCover('aio-releases/../other.webp'),'');
  sql.exec("UPDATE community_posts SET title='edited',status='hidden' WHERE category='aio-panel'; DELETE FROM community_posts WHERE category='wtyczki'");
  await syncEditions({COMMUNITY_DB:db()},host);
  assert.equal(all().length,1);
  assert.equal(all()[0].title,'edited');
  assert.equal(all()[0].status,'hidden');
  assert.equal(sql.prepare('SELECT count(*) n FROM aio_editorial_releases').get().n,2);
});

test('A malformed or external gallery prevents publication of the entire batch.', async () => {
  const {db,all} = init();
  const first = fixture[0].gallery[0];
  for (const gallery of [null, {}, Array(12).fill(first), [null], [first, first],
                         [{...first,cover:'https://example.com/image.jpg'}],
                         [{...first,size:0}], [{...first,mime:'text/html'}]]) {
    try {
      editions[0].gallery = gallery;
      await assert.rejects(syncEditions({COMMUNITY_DB:db()},host),/Invalid or duplicate/);
    } finally {
      editions[0].gallery = fixture[0].gallery;
    }
  }
  assert.equal(all().length,0);
});

test('A non-admin owner cannot publish. Role changes during a claim cannot bypass that check.', async () => {
  const {db,sql,all} = init();
  const env = {COMMUNITY_DB:db(),COMMUNITY_OWNER_USER_ID:'member01'};
  await assert.rejects(syncEditions(env,host),/Missing editorial owner/);
  env.COMMUNITY_OWNER_USER_ID = 'admin01';
  const batch = env.COMMUNITY_DB.batch;
  env.COMMUNITY_DB.batch = list => {
    sql.exec("UPDATE community_profiles SET role='user' WHERE id='admin01'");
    return batch(list);
  };
  await assert.rejects(syncEditions(env,host),/claim incomplete/);
  assert.equal(all().length,0);
  env.COMMUNITY_DB.batch = batch;
  sql.exec("UPDATE community_profiles SET role='admin' WHERE id='admin01'");
  await syncEditions(env,host);
  assert.equal(all().length,2);
});

test('An existing ID conflict rolls back the posts, claims and taxonomy.', async () => {
  const {db,sql,all} = init();
  sql.prepare('INSERT INTO community_posts (id,title) VALUES(?,?)').run(fixture[1].id,'earlier');
  await assert.rejects(syncEditions({COMMUNITY_DB:db()},host),/UNIQUE/);
  assert.equal(all().length,1);
  assert.equal(all()[0].title,'earlier');
  for (const table of ['aio_editorial_releases','aio_post_taxonomy_v4']) {
    assert.equal(sql.prepare('SELECT count(*) n FROM '+table).get().n,0);
  }
});

test('No URL, named source, duplicate plugin version or remote cover can be published.', async () => {
  const {db,all} = init();
  for (const patch of [{content:'https://example.com'}, {title:'Przykład example.pl'}, {content:'GitHub'},
                       {slug:fixture[0].slug,version:fixture[0].version}, {cover:'https://example.com/a.jpg'}]) {
    try {
      Object.assign(editions[1],patch);
      await assert.rejects(syncEditions({COMMUNITY_DB:db()},host),/Invalid or duplicate/);
    } finally {
      Object.assign(editions[1],fixture[1]);
    }
  }
  assert.equal(all().length,0);
});
