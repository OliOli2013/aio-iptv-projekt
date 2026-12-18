#!/usr/bin/env node
/* AIO Topics V4 — offline contract tests, no production D1/R2 requests. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import '../scripts/aio_topic_catalog.mjs';
import './aio-image-install.mjs';
const root=resolve(process.argv[2]||'.');
const get=p=>readFileSync(resolve(root,p),'utf8');
const dataModule=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const taxonomyUrl=pathToFileURL(resolve(root,'functions/_aio_post_taxonomy_v4.js')).href;
const module=await import(taxonomyUrl);
const config=JSON.parse(get('data/community_config.json'));
let checks=0;
function check(name,fn){fn();console.log('OK '+(++checks)+': '+name)}
check('Nowe działy i dotychczasowe kategorie zachowane',()=>{
  const ids=new Set(config.categories.map(x=>x.id));
  for(const id of ['pomoc','wtyczki','systemy','backupy','porady','gielda','inne'])assert.ok(ids.has(id),id);
});
check('Definicje kategorii i podkategorii zgodne z API',()=>{
  for(const [cat,subs] of Object.entries(config.topicHierarchy.subcategories)){
    for(const s of subs)assert.equal(module.parseTopicV4(cat,{subcategory:s.id}).subcategory,s.id);
  }
});
check('Model należy do wybranej marki, nie do dowolnej marki',()=>{
  assert.equal(module.parseTopicV4('backupy',{deviceBrand:'zgemma',deviceModel:'H7S'}).model,'H7S');
  assert.throws(()=>module.parseTopicV4('backupy',{deviceBrand:'octagon',deviceModel:'H7S'}));
  assert.equal(module.parseTopicV4('wtyczki',{deviceBrand:'zgemma',deviceModel:'H7S'}).brand,'');
});
check('Cały katalog modeli działa przy tworzeniu, zmianie i filtrowaniu postów',()=>{
  let total=0;
  for(const [brand,{models}] of Object.entries(config.topicHierarchy.brands)){
    assert.equal(new Set(models).size,models.length);
    for(const model of models){
      total++;
      for(const category of ['systemy','backupy']){
        assert.equal(module.parseTopicV4(category,{deviceBrand:brand,deviceModel:model}).model,model);
        assert.equal(module.validTopicFilterV4(category,'model',model,brand),model);
      }
    }
  }
  assert.ok(total>=380);
  assert.equal(module.validTopicFilterV4('systemy','model','H9S SE','octagon'),null);
  for(const brand of ['inne','__proto__','zgemma','constructor','']){
    assert.throws(()=>module.parseTopicV4('backupy',{deviceBrand:brand,deviceModel:'własny model'}));
  }
});
check('Dział ogłoszeń wymaga legalnego statusu',()=>{
  assert.equal(module.parseTopicV4('gielda',{}).listing,'dostepne');
  assert.throws(()=>module.parseTopicV4('gielda',{listingStatus:'rozdane-za-darmo-scam'}));
  assert.equal(module.parseTopicV4('porady',{listingStatus:'sprzedane'}).listing,'');
});
check('Nieprawidłowe podkategorie i marki są odrzucane',()=>{
  assert.throws(()=>module.parseTopicV4('wtyczki',{subcategory:'admin'}));
  assert.throws(()=>module.parseTopicV4('backupy',{deviceBrand:'unknown'}));
  assert.equal(module.validTopicFilterV4('backupy','brand','zgemma'),'zgemma');
  assert.equal(module.validTopicFilterV4('gielda','brand','zgemma'),null);
});
check('Feed ma filtry serwerowe, a edycja i tworzenie zapisują klasyfikację atomowo',()=>{
  const api=get('functions/api/community.js'),edit=get('functions/api/community-edit.js');
  for(const s of ['topicWriteV4(db,id','t.${column}=?','topic_counts','aio_post_taxonomy_v4'])assert.ok(api.includes(s),s);
  assert.match(api,/await db\.batch\(\[db\.prepare\(`/);
  assert.match(edit,/await env\.COMMUNITY_DB\.batch\(/);
  assert.match(edit,/topicWriteV4\(env\.COMMUNITY_DB/);
});
check('Pola w publikacji i edycji, bez zmiany archiwalnych identyfikatorów',()=>{
  for(const path of ['assets/js/community-feed.js','assets/js/community-post.js','assets/js/community-admin.js'])
    assert.ok(get(path).includes('AIOTopicsV4'),path);
  assert.ok(get('community.html').includes('aio-community-topics-v4.js'));
  assert.ok(get('post.html').includes('aio-community-topics-v4.js'));
});
check('Statystyka działów liczy wyłącznie opublikowane wpisy',()=>{
  assert.match(get('functions/api/community.js'),/WHERE status='published' AND \(\?=0 OR kind='official'\) GROUP BY category/);
});
const {archivedPostTopics,reviewedPostTopics}=await import(dataModule(get('functions/_aio_post_topics_archive_v1.js')));
check('Każdy wpis z archiwum ma poprawny i niepowtarzalny temat',()=>{
  assert.equal(archivedPostTopics.length,new Set(archivedPostTopics.map(row=>row[0])).size);
  assert.equal(archivedPostTopics.length,109);
  for(const [id,digest,,[category,postType,subcategory,deviceBrand,deviceModel]] of archivedPostTopics){
    assert.match(id,/^[a-f0-9-]+$/);
    assert.match(digest,/^[a-f0-9]{64}$/);
    assert.ok(config.postTypes.some(type=>type.id===postType));
    assert.equal(module.parseTopicV4(category,{subcategory,deviceBrand,deviceModel}).subcategory,subcategory);
  }
  assert.equal(reviewedPostTopics.length,9);
  for(const [id,,before] of reviewedPostTopics){
    assert.ok(archivedPostTopics.some(row=>row[0]===id));
    assert.ok(before[2]);
  }
});

const title='Wydanie testowej skórki';
const digest=createHash('sha256').update(title).digest('hex');
const fixture=['published','hidden','changed','manual','edited','reviewed'].map(id=>[
  id,digest,['pomoc','problem',null],['skorki','update','wydania','',''],
]);
const correction=[['reviewed',digest,['pomoc','problem','awarie'],['skorki','update','wydania','','']]];
const fixtureUrl=dataModule('export const archivedPostTopics='+JSON.stringify(fixture)+
  ';export const reviewedPostTopics='+JSON.stringify(correction));
const migrationUrl=dataModule(get('functions/_aio_post_topics_migration_v1.js')
  .replace("'./_aio_post_topics_archive_v1.js'",JSON.stringify(fixtureUrl))
  .replace("'./_aio_post_taxonomy_v4.js'",JSON.stringify(taxonomyUrl)));
const {applyPublishedPostTopics}=await import(migrationUrl);
const sql=new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE community_posts (id TEXT PRIMARY KEY,title TEXT,category TEXT,post_type TEXT,status TEXT,content TEXT);
  CREATE TABLE aio_post_taxonomy_v4 (post_id TEXT PRIMARY KEY,subcategory TEXT,brand TEXT,model TEXT,listing_status TEXT,updated_at TEXT)`);
const insert=sql.prepare('INSERT INTO community_posts VALUES(?,?,?,?,?,?)');
for(const [id] of fixture)insert.run(id,id==='edited'?'Tytuł po edycji':title,'pomoc','problem',id==='hidden'?'pending':'published','Treść wpisu');
sql.exec("UPDATE community_posts SET category='porady' WHERE id='changed'");
sql.prepare('INSERT INTO aio_post_taxonomy_v4 VALUES(?,?,?,?,?,?)').run('manual','awarie','','','','2026-12-05');
sql.prepare('INSERT INTO aio_post_taxonomy_v4 VALUES(?,?,?,?,?,?)').run('reviewed','awarie','','','','2026-12-05');
const db=()=>({
  prepare(query){
    const statement=sql.prepare(query);
    let args=[];
    return {
      bind(...values){args=values;return this;},
      first(){return statement.get(...args);},
      all(){return {results:statement.all(...args)};},
      run(){return statement.run(...args);},
    };
  },
  batch(statements){
    sql.exec('BEGIN');
    try {
      for(const statement of statements)statement.run();
      sql.exec('COMMIT');
    } catch(error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  },
});
await applyPublishedPostTopics(db(),'preview.aio-iptv-projekt.pages.dev');
assert.equal(sql.prepare("SELECT category FROM community_posts WHERE id='published'").get().category,'pomoc');
await Promise.all([applyPublishedPostTopics(db(),'aio-iptv-projekt.pages.dev'),applyPublishedPostTopics(db(),'aio-iptv-projekt.pages.dev')]);
check('Porządkowanie zapisuje kopię metadanych i zostawia wpisy po ręcznych zmianach',()=>{
  const rows=sql.prepare('SELECT id,category,post_type,content FROM community_posts ORDER BY id').all();
  assert.deepEqual(rows.map(({id,category,post_type})=>[id,category,post_type]),[
    ['changed','porady','problem'],['edited','pomoc','problem'],['hidden','pomoc','problem'],['manual','pomoc','problem'],
    ['published','skorki','update'],['reviewed','skorki','update'],
  ]);
  assert.ok(rows.every(row=>row.content==='Treść wpisu'));
  const snapshots=sql.prepare('SELECT changes FROM aio_post_topic_releases ORDER BY release').all();
  const snapshot=JSON.parse(snapshots[0].changes);
  assert.deepEqual(snapshot.map(({id,before,after})=>[id,before.category,after.category]),[['published','pomoc','skorki']]);
  assert.deepEqual(JSON.parse(snapshots[1].changes).map(({id})=>id),['reviewed']);
  assert.equal(sql.prepare("SELECT subcategory FROM aio_post_taxonomy_v4 WHERE post_id='published'").get().subcategory,'wydania');
});
sql.exec("UPDATE community_posts SET category='testy' WHERE id='published'");
await applyPublishedPostTopics(db(),'aio-iptv-projekt.pages.dev');
check('Ponowne uruchomienie zachowuje późniejsze poprawki moderatora',()=>{
  assert.equal(sql.prepare("SELECT category FROM community_posts WHERE id='published'").get().category,'testy');
});
console.log(`PASS: AIO Topics V4 — ${checks} kontroli zakończonych.`);
