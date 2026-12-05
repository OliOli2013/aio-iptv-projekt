import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { testEditionIds } from '../functions/_aio_test_editions.mjs';

const helper = `
  export const cookieValue = request => request.headers.get('cookie');
  export const isoNow = () => new Date().toISOString();
  export const json = (data,status=200) => Response.json(data,{status,headers:{'cache-control':'no-store'}});
  export const errorResponse = error => json({error:error.message},error.status || 500);
  export async function getSession(request) {
    const id = request.headers.get('cookie')?.split('=')[1];
    if (id === 'blocked') return {banned:true,user:{id}};
    return ['member','second','owner'].includes(id) ? {user:{id}} : null;
  }
  export async function requireUser(request) {
    const session = await getSession(request);
    if (!session || session.banned) throw Object.assign(new Error('Unauthorized'),{status:session ? 403 : 401});
    return session;
  }
  export async function requireAdmin(request) {
    const session = await requireUser(request);
    if (session.user.id !== 'owner') throw Object.assign(new Error('Forbidden'),{status:403});
    return session;
  }
`;
registerHooks({ resolve(specifier,context,next) {
  if (specifier.endsWith('/_community.js') && /\/aio-(?:tuner-(?:tests|preferences)|solved-guides)\.js$/.test(context.parentURL || '')) {
    return { url:'data:text/javascript,'+encodeURIComponent(helper),shortCircuit:true };
  }
  return next(specifier,context);
}});

const preferences = await import('../functions/api/aio-tuner-preferences.js');
const tests = await import('../functions/api/aio-tuner-tests.js');
const guides = await import('../functions/api/aio-solved-guides.js');
const raw = new DatabaseSync(':memory:');
raw.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE community_profiles(id TEXT PRIMARY KEY);
  INSERT INTO community_profiles VALUES ('member'),('second'),('owner');
  CREATE TABLE community_posts(id TEXT PRIMARY KEY, title TEXT, content TEXT, status TEXT, solved INTEGER,
    post_type TEXT, solved_at TEXT, best_comment_id TEXT);
  CREATE TABLE community_comments(id TEXT PRIMARY KEY, post_id TEXT, content TEXT, status TEXT);
  INSERT INTO community_posts VALUES ('problem-1','Brak EPG','Opis objawu','published',1,'problem','2026-01-03','answer-1');
  INSERT INTO community_comments VALUES ('answer-1','problem-1','Rozwiązanie z dyskusji','published');`);

const db = {
  prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      first() { return raw.prepare(sql).get(...args) || null; },
      all() { return { results:raw.prepare(sql).all(...args) }; },
      run() { return raw.prepare(sql).run(...args); }
    };
  },
  batch(statements) {
    raw.exec('BEGIN');
    try { const result = statements.map(stmt => stmt.all()); raw.exec('COMMIT'); return result; }
    catch (error) { raw.exec('ROLLBACK'); throw error; }
  }
};

async function call(route, { user, body, query = '', origin = 'https://fixture.invalid', status = 200 } = {}) {
  const headers = { origin,'content-type':'application/json' };
  if (user) headers.cookie = `aio_community_session=${user}`;
  const request = new Request('https://fixture.invalid/api/feature'+query,
    body ? { method:'POST', headers, body:JSON.stringify(body) } : { headers });
  const response = await (body ? route.onRequestPost : route.onRequestGet)({ request,env:{ COMMUNITY_DB:db } });
  const data = await response.json();
  assert.equal(response.status,status,JSON.stringify(data));
  assert.equal(response.headers.get('cache-control'),'no-store');
  return data;
}

test('katalog odróżnia warianty, wydania testowe i archiwum', () => {
  const catalog = JSON.parse(readFileSync(new URL('../data/aio-catalog-v1.json',import.meta.url),'utf8'));
  const standard = catalog.editions.find(item => item.id === 'aio-panel--18-2-1');
  const hd = catalog.editions.find(item => item.id === 'aio-panel--18-2-1-hds2');
  assert.equal(standard.track,'stable');
  assert.deepEqual(standard.files.map(file => file.kind).sort(),['DEB','IPK']);
  assert.match(standard.files.find(file => file.moving).exact_href,/\/18\.2\.1\//);
  assert.equal(hd.track,'hd-satelit');
  assert.equal(hd.installation,'plugin-aio-panel.html#hd-satelit');
  assert.equal(catalog.editions.find(item => item.id === 'aio-panel--18-0-0').track,'archive');
  assert.equal(catalog.editions.find(item => item.project_id === 'simple-iptv-epg').track,'testing');
  assert.deepEqual([...testEditionIds],catalog.editions.filter(item => item.tuner_tests).map(item => item.id));
});

test('synchronizacja jest opcjonalna i chroni dane między kontami i urządzeniami', async () => {
  const read = user => call(preferences,{ user });
  const write = (user,body,status = 200) => call(preferences,{ user,body,status });
  assert.equal((await read()).authenticated,false);
  assert.equal((await read('blocked')).enabled,false);
  const old = { name:'AIO Panel', installed:'18.0.0', seen:'18.2.1' };
  const enable = { action:'enable',account:'member',profile:{ model:'Tuner A',unrelated:'ignored' },watches:{ 'aio-panel':old } };
  await write(null,enable,401);
  await write('second',enable,409);
  await call(preferences,{ user:'member',body:enable,origin:'https://other.invalid',status:403 });
  assert.equal((await read('member')).enabled,false);
  const { preferences:{ key,profileRevision } } = await write('member',enable);
  assert.deepEqual((await read('member')).preferences.profile,{ model:'Tuner A' });
  assert.equal((await read('second')).preferences,null);
  await write('second',{ action:'disable',key },409);
  await write('member',{ action:'profile',key,profileRevision,profile:{ model:'Tuner B' } });
  await write('member',{ action:'profile',key,profileRevision,profile:{ model:'Nieaktualny zapis' } },409);
  const watch = { action:'watch',key,projectId:'aio-panel',expected:old,entry:{ ...old,installed:'18.2.1' } };
  await Promise.all([write('member',watch),write('member',{ ...watch,projectId:'iptv-dream',expected:null })]);
  await write('member',{ ...watch,entry:null },409);
  await write('member',{ ...watch,expected:watch.entry,entry:null });
  assert.deepEqual(Object.keys((await read('member')).preferences.watches),['iptv-dream']);
  await write('member',{ action:'disable',key });
  assert.equal((await read('member')).enabled,false);
  await write('member',enable);
  await write('member',{ action:'disable',key },409);
});

test('test tunera jest przypisany do dokładnego wydania i wymaga decyzji właściciela', async () => {
  const standard = 'aio-panel--18-2-1', hd = 'aio-panel--18-2-1-hds2';
  const submit = { action:'submit', edition:hd, model:'Tuner B', image:'HD Satelit', imageVersion:'8.1.2',
    testedOn:'2026-01-03', outcome:'partial', notes:'Sprawdzono uruchamianie.', permission:true };
  await call(tests,{ user:'member',body:{...submit,edition:'nieistniejace'},status:400 });
  await call(tests,{ user:'member',body:{...submit,testedOn:'2026-02-30'},status:400 });
  await call(tests,{ user:'member',body:{...submit,permission:false},status:400 });
  await call(tests,{ user:'member',body:submit,status:201 });
  assert.equal((await call(tests,{ user:'member',body:submit })).duplicate,true);
  await call(tests,{ user:'member',query:'?queue=pending',status:403 });
  const publicTests = edition => call(tests,{ query:`?edition=${edition}` });
  assert.deepEqual((await publicTests(hd)).tests,[]);
  const { tests:[report] } = await call(tests,{ user:'owner',query:'?queue=pending' });
  const review = { action:'review',id:report.id,status:'approved' };
  await call(tests,{ user:'member',body:review,status:403 });
  await call(tests,{ user:'owner',body:review });
  const { tests:[visible] } = await publicTests(hd);
  assert.equal(visible.image_version,'8.1.2');
  assert.equal(visible.author_id,undefined);
  assert.deepEqual((await publicTests(standard)).tests,[]);
  await call(tests,{ user:'owner',body:{ ...review,status:'rejected' } });
  assert.deepEqual((await publicTests(hd)).tests,[]);
});

test('szkic ze Społeczności wymaga przeglądu, a otwarcie sprawy ukrywa poradnik', async () => {
  const start = { action:'draft',postId:'problem-1' };
  await call(guides,{ user:'member',body:start,status:403 });
  const write = (body,status = 200) => call(guides,{ user:'owner',body,status });
  const { guide } = await write(start);
  assert.equal(guide.solution,'Rozwiązanie z dyskusji');
  assert.equal((await write(start)).guide.revision,guide.revision);
  assert.deepEqual((await call(guides)).guides,[]);
  const publish = { ...start, action:'publish', revision:guide.revision, title:'Brak EPG', symptom:'Brak danych', solution:'Uzupełnij źródło.' };
  await write({ ...publish,solution:'' },400);
  await write(publish);
  assert.equal((await call(guides)).guides[0].post_id,'problem-1');
  await write(publish,409);
  raw.exec("UPDATE community_posts SET solved=0 WHERE id='problem-1'");
  assert.deepEqual((await call(guides)).guides,[]);
  await write(start,409);
  raw.exec("UPDATE community_posts SET solved=1,solved_at='2026-01-04' WHERE id='problem-1'");
  assert.deepEqual((await call(guides)).guides,[]);
  assert.equal((await write(start)).guide.state,'draft');
  raw.exec("DELETE FROM community_posts WHERE id='problem-1'; DELETE FROM community_profiles WHERE id='member';");
  for (const table of ['aio_solved_guides','aio_tuner_preferences','aio_tuner_tests']) {
    assert.equal(raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,0);
  }
});
