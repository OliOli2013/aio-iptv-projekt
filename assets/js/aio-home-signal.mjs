import { fetchListManifest } from './aio-list-manifest.mjs?v=20261208-download-access-v2';

const listNames = new Map([
  ['polska_13e_aio_panel','Hot Bird 13°E'],
  ['polska_13e_19e_aio_panel','Hot Bird 13°E + Astra 19.2°E'],
  ['polska_13e_19e_16e_23e_aio_panel','13°E + 19.2°E + 16°E + 23.5°E']
]);
const guideNames = new Map([
  ['/guide-enigma2-pierwsze-kroki','Pierwsze kroki z Enigma2'],
  ['/guide-instalacja-pakietow-enigma2','Instalacja pakietów IPK i DEB'],
  ['/guide-kopie-i-serwis-enigma2','Kopie zapasowe i serwis tunera']
]);
const domain = 'https://aio-iptv-projekt.pages.dev';
const publicPluginPath = /^\/?plugin-[a-z0-9-]+\.html$/;
const publicGuidePath = /^\/guide-[a-z0-9-]+(?:\.html)?$/;
const dayInPoland = () => new Intl.DateTimeFormat('sv-SE',{
  year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Warsaw'
}).format(new Date());

export function validDate(value, today=dayInPoland()) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today) return '';
  const n = new Date(value+'T12:00:00Z');
  return !Number.isNaN(+n)&&n.toISOString().slice(0,10)===value ? value : '';
}
const shortText = (value, limit=72) => typeof value==='string' ? value.trim().slice(0,limit) : '';
const newest = (a,b) => b.date.localeCompare(a.date);

export function selectLists(items,today) {
  if(!Array.isArray(items))return null;
  const dates = new Map();
  for(const item of items) {
    if(item?.author!=='AIO Team'||!listNames.has(item.id))continue;
    const date=validDate(item.version,today);
    if(date&&(!dates.has(item.id)||dates.get(item.id)<date))dates.set(item.id,date);
  }
  if(!dates.size)return null;
  const date=[...dates.values()].sort().at(-1);
  const recent=[...listNames.keys()].filter(id=>dates.get(id)===date);
  return {date,name:'Listy kanałów AIO Team',
    href:recent.length===1 ? 'channel-lists.html#lista-'+recent[0] : 'channel-lists.html',
    detail:recent.length===1 ? listNames.get(recent[0]) : recent.length+' warianty SAT'};
}

export function selectPlugin(data,today) {
  if(!Array.isArray(data?.releases)||!Array.isArray(data?.files))return null;
  const published=new Set(data.files.filter(f=>f && ['Aktualna','Stabilna'].includes(f.status)
    && ['IPK','DEB','LINK'].includes(f.kind)).map(f=>f.release_id));
  const options=[];
  for(const r of data.releases) {
    if(!r||!['stable','legacy'].includes(r.channel)||!published.has(r.id)
      || typeof r.page!=='string'||!publicPluginPath.test(r.page))continue;
    const version=shortText(r.version,30), project=shortText(r.project_name,55);
    const date=validDate(r.published_at||r.date,today);
    // Do not call beta, RC or a dedicated HD Satelit package the latest stable standard plugin.
    if(!date||!project||!/^v?\d+(?:\.\d+){1,3}(?:[-.]?r\d+)?$/i.test(version))continue;
    options.push({date,name:/\d$/.test(project)&&project.endsWith(version) ? project : project+' '+version.replace(/^v/i,''),href:r.page});
  }
  return options.sort(newest)[0]||null;
}

export function selectGuide(rows, today, origin=domain) {
  const options=[];
  for(const row of rows) {
    const date=validDate(row?.lastmod,today);
    if(!date||typeof row?.loc!=='string') continue;
    let url;
    try{url=new URL(row.loc);}catch{continue;}
    if(![domain,origin].includes(url.origin)||!publicGuidePath.test(url.pathname)||url.search||url.hash)continue;
    const key=url.pathname.replace(/\.html$/,'');
    options.push({date,href:url.pathname,name:guideNames.get(key)||'',priority:key==='/guide-enigma2-pierwsze-kroki' ? 1 : 0});
  }
  return options.sort((a,b)=>newest(a,b)||b.priority-a.priority)[0]||null;
}

function patch(root,kind,row) {
  if(!row)return;
  const link=root.querySelector('[data-aio-signal="'+kind+'"]');
  if(!link)return;
  const time=document.createElement('time');
  time.dateTime=row.date;
  const [year,month,day]=row.date.split('-');
  time.textContent=day+'.'+month+'.'+year;
  const summary=link.querySelector('[data-aio-signal-meta]');
  link.href=row.href;
  link.querySelector('[data-aio-signal-name]').textContent=row.name;
  if(kind==='guide')link.querySelector('[data-aio-signal-label]').textContent='Zaktualizowany poradnik';
  summary.replaceChildren(time);
  if(row.detail)summary.append(' · '+row.detail);
}

function init(root) {
  async function load() {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    const get=async path=>{
      const response=await fetch(path,{signal:controller.signal});
      if(!response.ok)throw new Error('Dane chwilowo niedostępne.');
      return response;
    };
    const jobs=[
      fetchListManifest({signal:controller.signal}).then(rows=>patch(root,'lists',selectLists(rows))),
      get('/data/aio-catalog-v1.json').then(r=>r.json()).then(data=>patch(root,'plugin',selectPlugin(data))),
      get('/sitemap.xml').then(r=>r.text()).then(async text=>{
        const doc=new DOMParser().parseFromString(text,'application/xml');
        if(doc.querySelector('parsererror'))return;
        const rows=Array.from(doc.getElementsByTagNameNS('*','url'),node=>({
          loc:node.getElementsByTagNameNS('*','loc')[0]?.textContent?.trim(),
          lastmod:node.getElementsByTagNameNS('*','lastmod')[0]?.textContent?.trim()
        }));
        const guide=selectGuide(rows,undefined,location.origin);
        if(!guide)return;
        if(!guide.name){
          try{
            const r=await get(guide.href);
            const html=new DOMParser().parseFromString(await r.text(),'text/html');
            guide.name=shortText(html.querySelector('main h1')?.textContent)||'Poradnik Enigma2';
          }catch{guide.name='Poradnik Enigma2';}
        }
        patch(root,'guide',guide);
      })
    ];
    try{await Promise.allSettled(jobs);const list=root.querySelector('.aio-home-signal__items');if(list){const rows=[...list.children];rows.sort((a,b)=>(b.querySelector('time')?.dateTime||'').localeCompare(a.querySelector('time')?.dateTime||''));list.append(...rows);}}finally{clearTimeout(timeout);}
  }
  if('IntersectionObserver' in window){
    const ob=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      ob.disconnect();
      void load();
    },{rootMargin:'240px 0px'});
    ob.observe(root);
  }else void load();
}
if(typeof document!=='undefined'){
  const root=document.querySelector('[data-aio-home-signal]');
  if(root)init(root);
}
