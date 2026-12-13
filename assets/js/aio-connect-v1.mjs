/* AIO Connect UI. Explicit server actions, private snapshots, no automatic upload. */
import {LOCAL,PROFILE,JOURNEY,WATCH,PROJECTS,FAVORITES,snapshot,report} from './aio-connect-core.mjs?v=20261213-connect1';
import {catalogProjects,watchStatus} from './aio-my-updates.mjs?v=20261213-connect1';
const q=(s,r=document)=>r.querySelector(s),el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const a=(href,txt)=>{const n=el('a',txt);n.href=href;return n;};
const button=(txt,fn)=>{const n=el('button',txt);n.type='button';n.addEventListener('click',fn);return n;};
const status=(sel,msg)=>{const n=q(sel);if(n)n.textContent=msg;};
const labels={works:'Działa',partial:'Częściowo działa',fails:'Nie działa',pending:'Oczekuje',approved:'Opublikowano',rejected:'Odrzucono'};
const names={'downloads.html':'Pobieranie','guides.html':'Akademia','projects-aio.html':'Projekty','channel-lists.html':'Listy kanałów','community.html':'Społeczność','compatibility.html':'Zgodność','start-here.html':'Plan tunera','my-tuner.html':'Mój tuner','news.html':'Aktualności'};
const read=(key,fallback)=>{const value=localStorage.getItem(key);if(!value)return fallback;try{return JSON.parse(value);}catch{return fallback;}};
function watched(){const out={};for(const id of PROJECTS){const x=read(WATCH+id,null);if(x)out[id]=x;}return out;}
function current(){return {profile:read(PROFILE,{}),journey:read(JOURNEY,{}),watch:watched()};}
function hasCurrent(c){return Boolean(Object.values(c.profile||{}).some(Boolean)||c.journey?.plans?.length||Object.keys(c.watch).length);}
let state,storageOK=true;
try{state=snapshot(read(LOCAL,{}));}catch{storageOK=false;state=snapshot({});}
function capture(){
 const c=current(),next=snapshot(state);
 if(next.active){const t=next.tuners.find(x=>x.id===next.active);Object.assign(t,c);}
 else if(hasCurrent(c)){const id=crypto.randomUUID();next.active=id;next.tuners.push({id,label:c.profile?.model||'Mój tuner',...c});}
 return snapshot(next);
}
// All changed keys are backed up; a failed write attempts rollback. No unrelated keys touched.
function apply(next){
 const clean=snapshot(next),active=clean.tuners.find(x=>x.id===clean.active);
 const entries=[[LOCAL,JSON.stringify(clean)],[PROFILE,active?JSON.stringify(active.profile):null],[JOURNEY,active?JSON.stringify(active.journey):null],...PROJECTS.map(id=>[WATCH+id,active?.watch[id]?JSON.stringify(active.watch[id]):null])];
 const before=entries.map(([key])=>[key,localStorage.getItem(key)]);
 try{for(const [key,value] of entries){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}}
 catch(e){for(const [key,value] of before){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}}throw e;}
 state=clean;renderLocal();renderUpdates();
}
function localAction(fn){try{if(!storageOK)throw Error();fn();status('[data-connect-local-status]','Zapisano lokalnie.');}catch{status('[data-connect-local-status]','Przeglądarka nie pozwala zapisać ustawień. Nie zmieniaj danych na tym urządzeniu, dopóki zapis nie działa.');}}
function renderLocal(){
 const root=q('[data-connect-tuners]');if(!root)return;
 let s;try{s=capture();}catch{s=state;storageOK=false;}
 root.replaceChildren();
 if(!s.tuners.length)root.append(el('p','Nie zapisano odbiornika. Dodaj go lub uzupełnij Mój tuner.'));
 for(const t of s.tuners){
  const card=el('article',undefined,'aio-connect-tuner'),copy=el('div'),tools=el('div',undefined,'aio-connect-actions');
  copy.append(el('strong',t.label+(t.id===s.active?' · aktywny':'')),el('p',[t.profile.model,t.profile.system,t.profile.systemVersion].filter(Boolean).join(' · ')||'Uzupełnij dane odbiornika.'));
  if(t.id!==s.active)tools.append(button('Aktywuj',()=>localAction(()=>{const n=capture();n.active=t.id;apply(n);})));
  else tools.append(a('my-tuner.html','Edytuj profil'));
  tools.append(button('Zmień nazwę',()=>{const name=prompt('Nazwa odbiornika (bez danych osobowych)',t.label);if(name===null)return;localAction(()=>{const n=capture();n.tuners.find(x=>x.id===t.id).label=name;apply(n);});}));
  tools.append(button('Usuń lokalnie',()=>{if(!confirm('Usunąć ten profil, jego plan i obserwowane wersje z tej przeglądarki? Kopia na koncie nie zmieni się automatycznie.'))return;localAction(()=>{const n=capture();n.tuners=n.tuners.filter(x=>x.id!==t.id);if(n.active===t.id)n.active=n.tuners[0]?.id||'';apply(n);});}));
  card.append(copy,tools);root.append(card);
 }
 q('[data-connect-add]').disabled=!storageOK||s.tuners.length>=8;
 const f=q('[data-connect-favorites]'),links=q('[data-connect-favorite-links]');f.replaceChildren();links.replaceChildren();
 for(const url of FAVORITES){
  const label=el('label',undefined,'aio-connect-check'),check=el('input');check.type='checkbox';check.checked=s.favorites.includes(url);check.disabled=!storageOK;
  check.addEventListener('change',()=>localAction(()=>{const n=capture();n.favorites=check.checked?[...n.favorites,url]:n.favorites.filter(x=>x!==url);apply(n);}));
  label.append(check,el('span',names[url]));f.append(label);
  if(s.favorites.includes(url))links.append(a(url,names[url]));
 }
}
q('[data-connect-add]')?.addEventListener('click',()=>localAction(()=>{const n=capture();if(n.tuners.length>=8)return;const id=crypto.randomUUID();n.tuners.push({id,label:'Odbiornik '+(n.tuners.length+1),profile:{},journey:{},watch:{}});n.active=id;apply(n);location.href='my-tuner.html';}));
let cloud=null,community=null,owner=false,projects=[],allReleases=[],busy=false;
async function request(action,body){
 const res=await fetch('/api/aio-connect-v1?action='+encodeURIComponent(action),{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 let d;try{d=await res.json();}catch{throw Error('Moduł chwilowo niedostępny.');}
 if(!res.ok||!d.ok)throw Object.assign(Error(d.error||'Nie udało się wykonać operacji.'),{status:res.status});
 return d;
}
function syncControls(){
 const ready=!!cloud&&!busy&&storageOK;
 for(const [sel,disabled] of [['[data-connect-save]',!ready],['[data-connect-restore]',!ready||!cloud?.state],['[data-connect-clear]',!ready||!cloud?.state],['[data-connect-refresh]',busy]])q(sel).disabled=disabled;
}
async function refresh(){
 if(busy)return;busy=true;syncControls();
 try{cloud=await request('state');owner=cloud.owner===true;status('[data-connect-sync-info]',cloud.state?'Kopia na koncie: '+(cloud.updated_at||'')+' · wersja '+cloud.revision:'Brak kopii na koncie.');await refreshCommunity();void loadNotices();if(owner){q('[data-connect-owner]').hidden=false;await refreshOwner();}}
 catch(e){cloud=null;owner=false;q('[data-connect-owner]').hidden=true;q('[data-connect-report]').hidden=true;status('[data-connect-sync-info]',e.status===401?'Zaloguj się, aby użyć prywatnej kopii.':e.message);status('[data-connect-notices]',e.status===401?'Zaloguj się, aby zobaczyć odpowiedzi.':e.message);status('[data-connect-poll]',e.status===401?'Zaloguj się, aby zagłosować.':e.message);status('[data-connect-reports]',e.status===401?'Zaloguj się, aby zobaczyć wyniki.':e.message);q('[data-connect-mine]').replaceChildren();q('[data-connect-mark]').hidden=true;}
 finally{busy=false;syncControls();}
}
q('[data-connect-refresh]')?.addEventListener('click',()=>void refresh());
async function syncAction(action){
 if(!cloud||busy)return;
 if(action==='restore'){if(!cloud.state||!confirm('Zastąpić lokalne profile, plany, obserwowane wersje i ulubione kopią z konta?'))return;busy=true;syncControls();try{const latest=await request('state');if(latest.account!==cloud.account||latest.revision!==cloud.revision||!latest.state)throw Error('Konto lub zapis zmieniły się. Sprawdź stan ponownie.');localAction(()=>apply(latest.state));}catch(e){cloud=null;status('[data-connect-sync-status]',e.message);}finally{busy=false;syncControls();}return;}
 if(!confirm(action==='clear'?'Usunąć kopię z konta? Lokalne ustawienia pozostaną.':'Zapisać aktualne lokalne profile, plany i obserwowane wersje na tym koncie? Zastąpi to poprzednią kopię.'))return;
 busy=true;syncControls();
 try{const r=await request('state',{action,account:cloud.account,revision:cloud.revision,...(action==='save'?{state:capture()}:{})});cloud.revision=r.revision;status('[data-connect-sync-status]',action==='save'?'Kopia zapisana.':'Kopia usunięta.');busy=false;await refresh();}
 catch(e){if(e.status===409)cloud=null;status('[data-connect-sync-status]',e.message);}
 finally{busy=false;syncControls();}
}
for(const [s,act] of [['[data-connect-save]','save'],['[data-connect-clear]','clear'],['[data-connect-restore]','restore']])q(s)?.addEventListener('click',()=>void syncAction(act));
function renderUpdates(){
 const root=q('[data-connect-updates]');if(!root)return;root.replaceChildren();
 let w;try{const s=capture();w=s.tuners.find(t=>t.id===s.active)?.watch||{};}catch{w={};}
 if(!projects.length){root.append(el('p','Katalog jest niedostępny lub jeszcze się ładuje.'));return;}
 const rows=projects.filter(p=>w[p.id]&&['newer','changed'].includes(watchStatus(w[p.id],p.version)));
 if(!rows.length){root.append(el('p','Brak nowych wersji w obserwowanych projektach aktywnego tunera.'));return;}
 for(const p of rows){const row=el('p');row.append(a(p.page,p.name+' · '+p.version),el('span',' — sprawdź wydanie i wymagania'));root.append(row);}
}
async function loadNotices(){
 const root=q('[data-connect-notices]');root.textContent='Wczytywanie…';
 try{const r=await fetch('/api/community?action=notifications',{credentials:'same-origin',cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok||!Array.isArray(d.rows))throw Error();root.replaceChildren();q('[data-connect-mark]').hidden=!d.rows.some(n=>!n.read_at);
 if(!d.rows.length)root.append(el('p','Nie masz powiadomień.'));
 for(const n of d.rows.slice(0,30)){const row=el('article',undefined,'aio-connect-row');row.append(el('strong',(n.read_at?'':'Nowe · ')+String(n.message||n.post_title||'Powiadomienie').slice(0,250)),el('small',String(n.created_at||'').slice(0,24)));if(typeof n.post_id==='string'&&n.post_id.length<=150)row.append(a('post.html?id='+encodeURIComponent(n.post_id),'Otwórz wpis'));root.append(row);}
 }catch{root.textContent='Nie udało się odczytać powiadomień społeczności.';}
}
q('[data-connect-mark]')?.addEventListener('click',async()=>{if(!confirm('Oznaczyć wszystkie powiadomienia społeczności jako odczytane?'))return;try{const r=await fetch('/api/community',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mark_notifications'})});if(!r.ok||!(await r.json()).ok)throw Error();await loadNotices();}catch{status('[data-connect-notices]','Nie udało się oznaczyć powiadomień.');}});
function pollView(root,p,allowVote){
 root.replaceChildren();if(!p){root.append(el('p','Nie ma aktywnej ankiety.'));return;}
 root.append(el('h3',p.question));const total=p.options.reduce((n,x)=>n+Number(x.count||0),0);
 for(const [i,x] of p.options.entries()){
  const row=el('div',undefined,'aio-connect-poll-row'),info=el('div');info.append(el('span',x.label+(p.choice===i?' · Twój głos':'')),el('strong',x.count+' / '+total));
  const bar=el('progress');bar.max=total||1;bar.value=x.count;bar.setAttribute('aria-label',x.label+': '+x.count+' głosów');row.append(info,bar);
  if(allowVote&&p.active&&p.choice===null)row.append(button('Głosuj',async()=>{if(!confirm('Oddać głos na: '+x.label+'? Głos jest nieodwołalny.'))return;try{await request('community',{action:'vote',poll:p.id,choice:i});await refreshCommunity();}catch(e){row.append(el('p',e.message));}}));
  root.append(row);
 }root.append(el('p',(p.active?'Ankieta otwarta':'Ankieta zakończona')+' · Łącznie '+total+' głosów.'));
}
const desc=r=>[r.project,r.release,r.model,r.system,r.image].join(' · ');
async function refreshCommunity(){
 try{community=await request('community');pollView(q('[data-connect-poll]'),community.poll,true);
 const root=q('[data-connect-reports]');root.replaceChildren();const rows=community.reports||[];
 if(!rows.length)root.append(el('p','Brak zatwierdzonych wyników. Dodaj pierwszy test.'));
 if(rows.length){const filter=el('select');filter.setAttribute('aria-label','Filtr projektu');filter.append(new Option('Wszystkie projekty',''));for(const id of [...new Set(rows.map(r=>r.project))])filter.append(new Option(id,id));const list=el('div');const draw=()=>{list.replaceChildren();for(const r of rows.filter(r=>!filter.value||r.project===filter.value)){const row=el('article',undefined,'aio-connect-row');row.append(el('strong',desc(r)),el('span',labels[r.result]+' · '+r.n+' zgłoszeń'));list.append(row);}};filter.addEventListener('change',draw);root.append(filter,list);draw();}
 const mine=q('[data-connect-mine]');mine.replaceChildren();for(const r of community.mine||[]){const row=el('article',undefined,'aio-connect-row');row.append(el('strong',desc(r)),el('span',labels[r.result]+' · '+labels[r.status]),button('Wycofaj',async()=>{if(!confirm('Wycofać ten wynik?'))return;try{await request('community',{action:'withdraw',id:r.id});await refreshCommunity();}catch(e){row.append(el('p',e.message));}}));mine.append(row);}
 if(!mine.childElementCount)mine.append(el('p','Nie masz zgłoszeń.'));
 const form=q('[data-connect-report]');form.hidden=false;try{const p=current().profile;for(const [k,v] of [['model',p.model],['system',p.system],['image',p.systemVersion]])if(!form.elements[k].value)form.elements[k].value=v||'';}catch{}
 }catch(e){status('[data-connect-poll]',e.message);status('[data-connect-reports]',e.message);}
}
q('[data-connect-report]')?.addEventListener('submit',async e=>{e.preventDefault();const p=report(Object.fromEntries(new FormData(e.target)));if(!p){status('[data-connect-report-status]','Sprawdź pola techniczne.');return;}const submit=q('button[type="submit"]',e.target);submit.disabled=true;try{await request('community',{action:'report',report:p});status('[data-connect-report-status]','Wysłano do moderacji.');await refreshCommunity();}catch(e){status('[data-connect-report-status]',e.message);}finally{submit.disabled=false;}});
async function refreshOwner(){
 if(!owner)return;try{const d=await request('owner'),root=q('[data-connect-owner-poll]');pollView(root,d.poll,false);
 if(d.poll?.active)root.append(button('Zamknij ankietę',async()=>{if(!confirm('Zakończyć głosowanie?'))return;try{await request('owner',{action:'poll_close',id:d.poll.id});await refreshOwner();await refreshCommunity();}catch(e){status('[data-connect-owner-status]',e.message);}}));
 q('[data-connect-owner-create]').hidden=!!d.poll?.active;const list=q('[data-connect-owner-reports]');list.replaceChildren();for(const r of d.pending||[]){const row=el('article',undefined,'aio-connect-row');row.append(el('strong',desc(r)),el('span',labels[r.result]));for(const [label,result] of [['Zatwierdź','approved'],['Odrzuć','rejected']])row.append(button(label,async()=>{if(!confirm(label+' zgłoszenie?'))return;try{await request('owner',{action:'review',id:r.id,status:result});await refreshOwner();await refreshCommunity();}catch(e){status('[data-connect-owner-status]',e.message);}}));list.append(row);}if(!list.childElementCount)list.append(el('p','Brak oczekujących zgłoszeń.'));
 }catch(e){status('[data-connect-owner-status]',e.message);}
}
q('[data-connect-owner-create]')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);if(!confirm('Opublikować nową ankietę?'))return;try{await request('owner',{action:'poll_create',question:f.get('question'),options:String(f.get('options')).split('\n')});await refreshOwner();await refreshCommunity();}catch(e){status('[data-connect-owner-status]',e.message);}});
let galleryPage=0,galleryBusy=false;
async function gallery(page){
 if(galleryBusy)return;galleryBusy=true;const root=q('[data-connect-gallery]'),prev=q('[data-connect-gallery-prev]'),next=q('[data-connect-gallery-next]');prev.disabled=true;next.disabled=true;
 try{const r=await fetch('/api/community?action=feed&mode=latest&category=skorki&search=AIO%20GALERIA&pageSize=12&page='+page,{credentials:'same-origin',cache:'no-store'}),d=await r.json();if(!r.ok||!d.ok||!Array.isArray(d.rows))throw Error();
 const posts=d.rows.filter(p=>p&&!p.teaser&&p.category==='skorki'&&/^AIO GALERIA\b/i.test(String(p.title||''))&&typeof p.id==='string'&&Array.isArray(p.attachments));root.replaceChildren();
 for(const p of posts){const image=p.attachments.map(x=>x?.url).find(x=>typeof x==='string'&&/^\/api\/community-media\?key=/.test(x));if(!image)continue;const link=a('post.html?id='+encodeURIComponent(p.id),undefined);const img=el('img');img.src=image;img.alt=String(p.title).slice(0,120);img.loading='lazy';img.width=320;img.height=180;link.append(img,el('strong',String(p.title).slice(0,120)));root.append(link);}
 if(!root.childElementCount)root.append(el('p','Brak dostępnych zdjęć na tej stronie.'));galleryPage=page;prev.disabled=page===0;next.disabled=d.rows.length<12;status('[data-connect-gallery-status]','Strona '+(page+1)+'.');
 }catch{status('[data-connect-gallery-status]','Nie udało się odczytać galerii. Otwórz wpisy społeczności.');prev.disabled=galleryPage===0;}
 finally{galleryBusy=false;}
}
q('[data-connect-gallery-prev]')?.addEventListener('click',()=>void gallery(Math.max(0,galleryPage-1)));q('[data-connect-gallery-next]')?.addEventListener('click',()=>void gallery(galleryPage+1));
q('[data-connect-gallery-add]')?.addEventListener('click',()=>{try{sessionStorage.setItem('aio:community-problem-draft:v1',JSON.stringify({title:'AIO GALERIA — mój tuner',content:'Model odbiornika: \nImage i wersja: \nSkin i ciekawe funkcje: \nDodaj zdjęcia bez danych prywatnych.',category:'skorki',postType:'discussion'}));}catch{}});
try{state=capture();if(state.active)localStorage.setItem(LOCAL,JSON.stringify(state));}catch{storageOK=false;}
renderLocal();syncControls();
window.addEventListener('storage',e=>{if(e.key===null||e.key===LOCAL){try{state=snapshot(read(LOCAL,{}));renderLocal();renderUpdates();}catch{storageOK=false;}}});
fetch('/data/aio-catalog-v1.json',{cache:'default'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{projects=catalogProjects(data);allReleases=Array.isArray(data.releases)?data.releases:[];const select=q('[data-connect-report] select[name="project"]');for(const p of data.projects||[])if(PROJECTS.includes(p.id)&&p.id!=='aio-hub-radio'&&p.category!=='Radio')select.append(new Option(p.name,p.id));renderUpdates();}).catch(()=>status('[data-connect-updates]','Katalog chwilowo niedostępny.'));
void refresh();const gr=q('[data-connect-gallery]');if('IntersectionObserver'in window){const obs=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){obs.disconnect();void gallery(0);}},{rootMargin:'150px'});obs.observe(gr);}else void gallery(0);

q('[data-connect-scan]')?.addEventListener('click',async()=>{
 if(!owner)return;const b=q('[data-connect-scan]'),root=q('[data-connect-candidates]');b.disabled=true;root.textContent='Sprawdzanie publicznych repozytoriów…';
 const normal=v=>String(v||'').trim().toLowerCase().replace(/^v/,'').replace(/ stable$/,'').replace(/\s+/g,'');
 try{const d=await request('release_candidates');root.replaceChildren();
 for(const source of d.sources||[]){const block=el('article',undefined,'aio-connect-row');block.append(el('strong',source.repo));if(source.error){block.append(el('p',source.error));root.append(block);continue;}
 const known=new Set(allReleases.filter(r=>r.project_id===source.project).map(r=>normal(r.version)));const latest=projects.find(p=>p.id===source.project);if(latest)known.add(normal(latest.version));
 const rows=(source.rows||[]).filter(r=>!known.has(normal(r.tag)));
 if(!rows.length)block.append(el('p','Brak nowych kandydatów w odczytanym zakresie.'));
 for(const r of rows){const detail=el('details');detail.append(el('summary',r.tag+' · '+r.date+' · '+(r.test?'Testy':'Do weryfikacji')),el('p',r.assets.map(x=>x.name).join(' · ')),el('p',r.notes||'Brak opisu wydania.'),a('https://github.com/OliOli2013/'+source.repo+'/releases/tag/'+encodeURIComponent(r.tag),'Otwórz wydanie i sprawdź pakiety'));block.append(detail);}
 root.append(block);
 }root.append(el('p','To propozycje, nie opublikowane pakiety. Zatwierdzenie wymaga sprawdzenia sum i istniejącego mechanizmu publikacji.'));
 }catch(e){root.textContent=e.message;}finally{b.disabled=false;}
});
