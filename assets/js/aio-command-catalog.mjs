/* Presentation metadata only. Never creates download links or grants access. */
const previews=Object.freeze({
  "plugin-opencamview.html": ["pliki/opencamview-2.0.2-screen.jpg","OpenCamView 2.0.2 — interfejs kamer"],
  "plugin-aio-napisy-pl.html": [
    "assets/img/aio-napisy-pl-1.0.0/panel-hd.png",
    "Panel AIO Napisy PL"
  ],
  "plugin-neoradio.html": [
    "assets/img/neoradio-3.3.0/studio-hd.jpg",
    "NeoRadio — motyw Studio"
  ],
  "plugin-e2-doctor.html": [
    "assets/img/e2-doctor-3.0.0/dashboard-preview-3.0.0.png",
    "Pulpit diagnostyczny E2 Doctor"
  ],
  "skin-aiohd-next.html": [
    "assets/img/aiohd-meridian-5/channel-list.jpg",
    "AIOHD NEXT — lista kanałów"
  ],
  "plugin-aio-panel.html": [
    "assets/img/aio-panel-18.2.3.jpg",
    "AIO Panel — listy kanałów"
  ],
  "plugin-simple-iptv-epg.html": [
    "pliki/simple-iptv-epg-4.0.0-menu.png",
    "Simple IPTV EPG — wybór źródła"
  ]
});
export function projectPreview(page){const key=String(page||'').split('#')[0];return Object.hasOwn(previews,key)?previews[key]:null;}
export function packageSummary(rows,page){
 if(!Array.isArray(rows)||typeof page!=='string'||!/^(?:plugin|skin|app)-[a-z0-9-]+\.html$/.test(page))return null;
 // Shared landing pages can list unrelated packages; do not infer project-specific facts.
 const matches=rows.filter(x=>x&&x.sourcePage===page&&x.status==='Aktualna');
 if(!matches.length)return null;
 const kinds=[...new Set(matches.map(x=>typeof x.kind==='string'?x.kind.trim().slice(0,24):'').filter(Boolean))];
 const publicCount=matches.filter(x=>x.access==='publiczny').length;
 const access=publicCount===matches.length?'Publiczne pakiety':publicCount?'Dostęp zależny od pliku':'Sprawdź dostęp w katalogu';
 return {kinds,access,count:matches.length};
}
export function previewNode(page){
 const p=projectPreview(page);if(!p)return null;
 const img=document.createElement('img');img.className='aio-command-project-preview';img.src='/'+p[0];img.alt=p[1];img.loading='lazy';img.decoding='async';img.width=640;img.height=360;
 return img;
}
