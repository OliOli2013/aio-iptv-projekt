import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {TIPS,tipIndex,selectedProjects,labProjects,newReleases,galleryRows} from '../assets/js/aio-live-v1.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Editorial navigation leads to existing pages; home order and single copies of core modules',()=>{
 const h=read('index.html');
 const sections=['class="aio-v2-hero ao-home-stage"','id="najnowsze-wydania"','data-aio-home-signal','class="aio-v2-community-section"','id="centrum-tunera"','id="magazyn-aio"','id="laboratorium-aio"','id="spolecznosc-inspiracje"','AIO_HOME_V3_CATEGORIES: START'];
 const indices=sections.map(x=>h.indexOf(x));assert(indices.every((n,i)=>n>=0&&(!i||n>indices[i-1])),indices);
 const nav=h.match(/<nav class="aio-live-intents"[\s\S]*?<\/nav>/)[0];
 assert.equal([...nav.matchAll(/<a href="([^"]+)"/g)].length,4);
 for(const [,url] of nav.matchAll(/<a href="([^"]+)"/g)){const [p,id]=url.split('#');assert(existsSync(new URL('../'+p,import.meta.url)),url);if(id)assert(read(p).includes('id="'+id+'"'),url);}
 for(const key of ['data-aio-community-latest','data-aio-latest-downloads','data-journey-summary','<form data-live-survey>','data-live-gallery-draft','data-live-tip-next','data-live-projects'])assert.equal(h.split(key).length,2,key);
});
test('Daily tip links are real and deterministic',()=>{
 assert(TIPS.length>=7);
 for(const [, ,url] of TIPS){const [p,id]=url.split('#');assert(existsSync(new URL('../'+p,import.meta.url)),url);if(id)assert(read(p).includes('id="'+id+'"'),url);}
 assert.equal(tipIndex(new Date('2026-12-13T10:00:00Z')),tipIndex(new Date('2026-12-13T20:00:00Z')));
});
test('Project editions and testing state derive from catalog, no invented status',()=>{
 const catalog=JSON.parse(read('data/aio-catalog-v1.json'));
 assert(selectedProjects(catalog.projects).length>=6);
 assert(labProjects(catalog.projects).some(p=>p.id==='aio-napisy-pl'));
 assert(!labProjects(catalog.projects).some(p=>p.id==='aio-panel'));
 assert(!selectedProjects(catalog.projects).some(p=>p.id==='aio-hub-radio'));
 assert(!labProjects(catalog.projects).some(p=>p.id==='aio-hub-radio'));
 assert(selectedProjects(catalog.projects).some(p=>p.id==='neoradio'));
 assert.deepEqual(selectedProjects([{id:'aio-napisy-pl',page:'https://example.test',name:'bad'}]),[]);
});
test('Since last visit counts editions only once, excludes future, undated and same-day',()=>{
 const r={project_id:'x',version:'1',date:'2026-12-12'};
 assert.equal(newReleases([r,{...r},{...r,version:'2'},{...r,date:'2026-12-14'},{...r,date:'2026-12-01'}],'2026-12-11','2026-12-13'),2);
 assert.equal(newReleases([r],'2026-12-13','2026-12-13'),0);
 assert.equal(newReleases([r],'','2026-12-13'),0);
});
test('Gallery never displays teaser, unrelated entries or external image',()=>{
 const p={id:'a',category:'skorki',title:'AIO GALERIA — tuner',attachments:[{url:'/api/community-media?key=fixture'}]};
 assert.equal(galleryRows([p]).length,1);
 for(const x of [{...p,teaser:true},{...p,category:'testy'},{...p,title:'inny temat'},{...p,attachments:[{url:'https://evil.test/image.jpg'}]}])assert.equal(galleryRows([x]).length,0);
});
test('Participation uses existing moderated compose form; no automatic publishing or new write endpoints',()=>{
 const js=read('assets/js/aio-live-v1.mjs'),feed=read('assets/js/community-feed.js');
 assert(js.includes("sessionStorage.setItem('aio:community-problem-draft:v1'"));
 assert(!/method\s*:\s*['"](?:POST|DELETE|PUT)/.test(js));
 assert(feed.includes("requested==='discussion'"));assert(feed.includes(":'problem'"));
 assert(read('index.html').includes('nie anonimowym głosem'));
});

test('Home has complete magazine artwork and independently versioned layout rules',()=>{
 const h=read('index.html');
 const cam=JSON.parse(read('data/projects.json')).find(p=>p.id==='opencamview');
 assert(h.includes('aio-live-v1.css?v=20261213-home-layout2'));
 assert(h.includes('/assets/img/releases/opencamview-'+cam.version+'.webp'));
 assert(read('assets/css/aio-live-v1.css').includes('grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))'));
 assert(read('assets/css/aio-live-v1.css').includes('> .aio-live-story:only-child'));
});
