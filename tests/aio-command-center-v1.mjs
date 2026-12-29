import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {projectPreview,packageSummary} from '../assets/js/aio-command-catalog.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Command Center follows editorial sections, original home controls and sections remain once',()=>{
 const h=read('index.html');
 assert(h.indexOf('id="centrum-tunera"')>h.indexOf('id="najnowsze-wydania"'));
 for(const marker of ['data-journey-summary','data-start-profile','data-start-resume hidden','data-start-list-home hidden','data-my-updates-home','id="najnowsze-wydania"','class="aio-v2-community-section"','id="aio-home-legal-title"'])assert.equal(h.split(marker).length,2,marker);
 assert(h.includes('aria-label="Najważniejsze funkcje AIO"'));
});
test('Previews refer only to actual bundled assets; no arbitrary image URLs',()=>{
 const projects=JSON.parse(read('data/projects.json'));
 let count=0;
 for(const p of projects){const preview=projectPreview(p.page);if(preview){assert(existsSync(new URL('../'+preview[0],import.meta.url)),preview[0]);assert(preview[1]);count++;}}
 assert.equal(count,projects.length);
 assert.equal(new Set(projects.map(p=>projectPreview(p.page)[0])).size,projects.length);
 const cam=projects.find(p=>p.id==='opencamview');
 const [image,description]=projectPreview(cam.page);
 assert.equal(image,'assets/img/releases/opencamview-'+cam.version+'.webp');
 for(const field of [cam.name,cam.version,cam.updated])assert(description.includes(field),field);
 assert.equal(projectPreview('https://evil.example/x'),null);
 assert.equal(projectPreview('constructor'),null);
});
test('Current file metadata distinguishes mixed and unknown access, not authorship',()=>{
 const page='plugin-aio-panel.html',pub={sourcePage:page,status:'Aktualna',kind:'IPK',access:'publiczny'};
 assert.deepEqual(packageSummary([pub,{...pub,kind:'DEB'}],page),{kinds:['IPK','DEB'],access:'Publiczne pakiety',count:2});
 assert.equal(packageSummary([pub,{...pub,access:'vip'}],page).access,'Dostęp zależny od pliku');
 assert.equal(packageSummary([{...pub,access:''}],page).access,'Sprawdź dostęp w katalogu');
 assert.equal(packageSummary([{...pub,status:'Archiwalna'}],page),null);
 assert.equal(packageSummary(null,page),null);
 assert.equal(packageSummary([{...pub,sourcePage:'windows-apps.html'}],'windows-apps.html'),null);
});
test('Original access anchors and private owner gate remain; no new API in catalog/UI',()=>{
 assert(read('downloads.html').includes('id="downloadCatalog"'));
 const group=read('assets/js/aio-download-groups-v1.js');
 assert(group.includes('The ORIGINAL file anchors stay'));
 assert(!group.includes('/api/access-consume'));
 assert(read('functions/owner-hub.js').includes('requireAdmin(request,env,true)'));
 const desk=read('assets/js/aio-owner-desk-v3.js');
 assert(desk.includes('d.user?.is_owner!==true||d.email_verified!==true'));
 assert.equal(desk.split('/api/owner-downloads?days=1').length,2);
 assert(desk.includes('countOrNull(d.totals?.direct)'));
 assert(desk.includes('counts.downloadDirect=null;counts.downloadHandoffs=null'));
 assert(read('functions/_owner_hub_markup.js').includes('id="oh-app" hidden'));
});
test('Mobile shell excludes owner and embedded frames; genuine modal states, not hidden dialogs',()=>{
 const js=read('assets/js/aio-orbit.js'),css=read('assets/css/aio-orbit.css');
 assert(js.includes("embeddedOwner || family === 'owner'"));
 assert(js.includes("Szybka nawigacja mobilna"));
 assert(css.includes('.site-search-modal.open'));
 assert(css.includes('.support-gate-modal.is-open'));
 assert(css.includes('safe-area-inset-bottom'));
});

test('Seven home SVGs have intrinsic and independent hard size limits; hotfix has a new cache key',()=>{
 const h=read('index.html'),region=h.slice(h.indexOf('id="centrum-tunera"'),h.indexOf('<section class="aio-start-home"'));
 const icons=[...region.matchAll(/<svg\b[^>]*>/g)].map(m=>m[0]);
 assert.equal(icons.length,7);
 for(const icon of icons){assert.match(icon,/width="24" height="24"/);assert.match(icon,/max-width:24px!important/);assert.match(icon,/max-height:24px!important/);}
 const asset='aio-command-center-v1.css?v=20261213-dock-hotfix2';
 for(const file of ['index.html','projects-aio.html','downloads.html','my-tuner.html','smart-tuner.html','functions/_owner_hub_markup.js'])assert(read(file).includes(asset),file);
 const js=read('assets/js/aio-orbit.js');assert(js.includes(asset));assert(js.includes("nav.hidden=true;nav.style.display='none'"));assert(js.includes("sheet.addEventListener('load',reveal"));
});

test('Mobile navigation opens only after actual hotfix CSS is applied',()=>{assert(read('assets/js/aio-orbit.js').includes("getPropertyValue('--aio-command-css-ready')"));assert(read('assets/css/aio-command-center-v1.css').includes('--aio-command-css-ready:1'));assert(!read('assets/css/aio-orbit.css').includes('--aio-command-css-ready:1'));});

test('Floating share and mascot reserve the rendered mobile dock height',()=>{
 const js=read('assets/js/aio-orbit.js');assert(js.includes('ResizeObserver(measureDock)'));assert(js.includes('Math.ceil(h+12)'));
 for(const path of ['assets/css/aio-orbit.css','assets/css/aio-command-center-v1.css']){
  const css=read(path);assert(css.includes(':is(.aio-share-fab,.aio-mascot-widget)'));assert(css.includes('bottom:var(--aio-mobile-dock-clearance'));assert(css.includes('@layer ao-repair {\n/* Mobile dock clearance'));
 }
});
test('Cards without a photo use bundled artwork for configured topics only',()=>{
 const context={window:{}};
 runInNewContext(read('assets/js/aio-topic-art.js'),context);
 const {thumbnail}=context.window.AIOTopicArt;
 const {categories,topicHierarchy}=JSON.parse(read('data/community_config.json'));
 for(const {id:category} of categories){
   for(const {id:subcategory} of [{},...(topicHierarchy.subcategories[category]||[])]){
     const path=thumbnail({category,subcategory});
     assert.match(path,/^\/assets\/img\/aio-team\/(thumb|preview)\/[a-z-]+\.webp$/);
     assert(existsSync(new URL('..'+path,import.meta.url)),path);
   }
 }
 assert.equal(thumbnail({category:'pomoc',subcategory:'sieci'}),'/assets/img/aio-team/thumb/terminal.webp');
 assert.equal(thumbnail({category:'constructor'}),'/assets/img/aio-team/thumb/community.webp');
 assert.equal(thumbnail({category:'https://example.com/image.jpg',kind:'official'}),'/assets/img/aio-team/thumb/news.webp');
});

test('Release information is visible in the static plugin grid, app cards and compatibility view',()=>{
 const projects=JSON.parse(read('data/projects.json'));
 const grid=read('plugins.html').split('<!-- aio-tiles -->')[1].split('<!-- /aio-tiles -->')[0];
 for(const p of projects){
   assert.match(p.updated,/^\d{2}\.\d{2}\.\d{4}$/,p.name);
   assert.ok(p.version&&!/manifest online/.test(p.version),p.name);
   if(/Enigma2/.test(p.category)){
     const cards=grid.split('\n').filter(line=>line.includes('href="'+p.page+'"'));
     assert.equal(cards.length,1,p.name);
     for(const value of [p.version,p.updated,projectPreview(p.page)[0]])assert(cards[0].includes(value),p.name+' '+value);
   }
   if(['Android','Windows'].includes(p.category)){
     const card=read(p.category.toLowerCase()+'-apps.html').split('data-release-id="'+p.id+'"')[1].split('</span>')[0];
     assert(card.includes(p.updated)&&card.includes(p.version));
   }
   const compatibility=read('compatibility.html');
   if(compatibility.includes('data-aio-project-version="'+p.id+'"'))assert(compatibility.includes('data-release-date="'+p.id+'" datetime="'+p.updated.split('.').reverse().join('-')+'"'));
 }
});
test('Newer channel-list dates require all three matching AIO editions',async()=>{
 const {currentLists}=await import('../assets/js/aio-command-catalog.mjs');
 const row={version:'2026-12-17',updated:'17.12.2026'};
 const manifest=['polska_13e_aio_panel','polska_13e_19e_aio_panel','polska_13e_19e_16e_23e_aio_panel'].map(id=>({id,version:'2026-12-18'}));
 assert.equal(currentLists(row,manifest).updated,'18.12.2026');
 assert.equal(currentLists(row,manifest.slice(1)),row);
 assert.equal(currentLists(row,manifest.map(x=>({...x,version:'2027-02-31'}))),row);
 assert.equal(currentLists(row,manifest.map(x=>({...x,version:'2026-12-16'}))),row);
});
