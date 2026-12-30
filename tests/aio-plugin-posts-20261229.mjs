import test from 'node:test';
import {editions} from '../functions/_aio_auto_editions.js';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,statSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {releases,editionCover} from '../functions/_aio_plugin_posts_20261229.js';
import {projectPostText} from '../functions/_aio_post_link_projection.js';
registerHooks({resolve(s,c,next){
 if(s==='cloudflare:sockets')return {url:'data:text/javascript,export const connect=()=>{throw new Error("offline")}',shortCircuit:true};
 return next(s,c);
}});
const {publishDecemberEditions}=await import('../functions/_aio_plugin_posts_migration_20261229.js');
const {syncEditions}=await import('../functions/_aio_sync_editions.js');
const {decoratePost}=await import('../functions/_community.js');
const host='aio-iptv-projekt.pages.dev';
function init(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE community_profiles(id PRIMARY KEY,role,created_at);
 INSERT INTO community_profiles VALUES('admin01','admin','2026-01-02'),('member01','user','2026-01-01');
 CREATE TABLE community_posts(id TEXT PRIMARY KEY,author_id,kind,post_type,category,title,content,status,pinned,featured,locked,attachments,solved,comment_count,reaction_count,created_at,updated_at,published_at);
 CREATE TABLE aio_post_taxonomy_v4(post_id TEXT PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,subcategory,brand,model,listing_status,updated_at);`);
 const db=()=>({prepare(query){
  const stmt=sql.prepare(query);let args=[];
  return {bind(...values){args=values;return this},first(){return stmt.get(...args)},all(){return {results:stmt.all(...args)}},run(){return stmt.run(...args)}};
 },batch(list){
  sql.exec('BEGIN');try{for(const s of list)s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}
 }});
 return {sql,db,all:()=>sql.prepare('SELECT * FROM community_posts ORDER BY created_at DESC').all()};
}
test('Six individual official posts, real illustrations and no URLs in copy',async()=>{
 const {sql,db,all}=init();
 const news=readFileSync('news.html','utf8');
 await publishDecemberEditions({COMMUNITY_DB:db()},'preview.pages.dev');
 assert.equal(all().length,0);
 await Promise.all([db(),db()].map(COMMUNITY_DB=>publishDecemberEditions({COMMUNITY_DB},host)));
 assert.equal(all().length,6);
 assert.equal(sql.prepare("SELECT count(*) n FROM aio_post_taxonomy_v4 WHERE subcategory='wydania'").get().n,6);
 for(const [i,row] of all().entries()){
  // The release originally used a different illustration in production.
  const media=JSON.parse(row.attachments);
  media[0].name='previous.webp';media[0].size=99;
  const p=decoratePost({...row,attachments:media}),expected=releases[i];
  assert.equal(p.attachments[0].size,expected.size);
  assert.equal(p.attachments[0].name,expected.cover.split('/').pop());
  assert.equal(p.title,expected.title);assert.equal(p.author_id,'admin01');
  assert.equal(p.kind,'official');assert.equal(p.status,'published');
  assert.deepEqual(projectPostText(p.content,p.title).targets,[]);
  assert.doesNotMatch(p.title+p.content,/github|iptv-org|https?:|www\./i);
  assert.equal(p.attachments.length,1);
  assert.equal(p.attachments[0].url,expected.cover);
  assert.equal(statSync('.'+expected.cover).size,expected.size);
  // Only the most recent card is featured. The original post remains accessible by its own id.
  const slug=expected.cover.split('/').pop().replace(/-\d+\.\d+.*$/,'');
  const current=editions.findLast(p=>p.slug===slug) || expected;
  assert.ok(news.includes('post.html?id='+current.id));
 }
 assert.equal(editionCover('aio-releases/../other.webp'),'');
 sql.exec("UPDATE community_posts SET title='edited' WHERE category='aio-panel'; DELETE FROM community_posts WHERE title LIKE 'MyUpdater%';");
 await publishDecemberEditions({COMMUNITY_DB:db()},host);
 assert.equal(all().length,5);
 assert.ok(all().some(p=>p.title==='edited'));
});
test('Unqualified accounts cannot claim a release. A conflict rolls back the entire batch.',async()=>{
 const {sql,db,all}=init();
 await assert.rejects(publishDecemberEditions({COMMUNITY_DB:db(),COMMUNITY_OWNER_USER_ID:'member01'},host));
 assert.equal(all().length,0);
 sql.prepare('INSERT INTO community_posts (id,title) VALUES(?,?)').run(releases[2].id,'earlier');
 await assert.rejects(publishDecemberEditions({COMMUNITY_DB:db()},host));
 assert.equal(all().length,1);assert.equal(all()[0].title,'earlier');
 assert.equal(sql.prepare('SELECT count(*) n FROM aio_editorial_releases').get().n,0);
});

test('AIO VPN 1.0.0 is one official paid announcement with three tuner screenshots',async()=>{
 const {db,all}=init();
 await publishDecemberEditions({COMMUNITY_DB:db()},host);
 await syncEditions({COMMUNITY_DB:db()},host);
 await syncEditions({COMMUNITY_DB:db()},host);
 const posts=all().filter(p=>p.id==='5e1b5a66-6de7-5b8a-b447-8ec2a7cc1c74');
 assert.equal(posts.length,1);
 const post=decoratePost(posts[0]);
 assert.equal(post.kind,'official');
 assert.equal(post.category,'wtyczki');
 assert.match(post.content,/7 dni lub VIP/);
 assert.match(post.content,/AIO Team – Paweł Pawełek/);
 assert.deepEqual(post.attachments.map(a=>a.url),
   ['polaczono','profile','ustawienia'].map(n=>'/assets/img/aio-vpn-1.0.0/'+n+'.webp'));
 for(const a of post.attachments){
  assert.equal(a.type,'image/webp');
  assert.equal(a.size,statSync('.'+a.url).size);
 }
});

test('Publication manifest contains individual, link-free posts with actual media and current cards',()=>{
 const news=readFileSync('news.html','utf8');
 const projects=JSON.parse(readFileSync('data/projects.json','utf8'));
 const seen=new Set(), ids=new Set(releases.map(x=>x.id));
 for(const p of editions){
  const key=p.slug+'-'+p.version.replaceAll('.','-');
  assert(!seen.has(key) && !ids.has(p.id));
  seen.add(key);ids.add(p.id);
  assert.deepEqual(projectPostText(p.content,p.title).targets,[]);
  assert.doesNotMatch(p.title+p.content,/github|iptv-org|https?:|www\.|⟦AIO-LINK:|<\/?[a-z]/i);
  assert.equal(editionCover('aio-releases/'+p.id+'.webp'),p.cover);
  assert.equal(statSync('.'+p.cover).size,p.size);
  for(const [index,image] of (p.gallery || []).entries()){
   assert.equal(editionCover('aio-releases/'+p.id+'-'+(index+1)+'.webp'),image.cover);
   assert.equal(statSync('.'+image.cover).size,image.size);
  }
  assert.equal(new Date(p.published).toISOString(),p.published);
  if(projects.find(x=>x.id===p.slug).version===p.version){
   assert.equal(news.split('id="'+key+'" href="post.html?id='+p.id+'"').length,2);
  }
 }
});
