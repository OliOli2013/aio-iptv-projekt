/* Presentation metadata only. Never creates download links or grants access. */
const previews=Object.freeze({
  "plugin-opencamview.html": ["pliki/opencamview-2.0.2-screen.jpg","OpenCamView 2.0.2 — interfejs kamer"],
  "plugin-aio-napisy-pl.html": [
    "assets/img/aio-napisy-pl-2.0.0/panel-hd.png",
    "Panel AIO Napisy PL"
  ],
  "plugin-neoradio.html": [
    "assets/img/neoradio-3.3.0/studio-hd.jpg",
    "NeoRadio — motyw Studio"
  ],
  "plugin-e2-doctor.html": [
    "assets/img/e2-doctor-3.1.1/dashboard-preview-3.1.1.png",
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
  ],
  "plugin-e2-security.html": ["assets/img/aio-team/preview/security.webp", "E2 Security — ustawienia ochrony"],
  "plugin-iptv-dream.html": ["assets/img/aio-team/preview/iptv.webp", "Menu IPTV Dream"],
  "plugin-pp-channel-sync.html": ["assets/img/aio-team/preview/sync.webp", "PP Channel Sync — synchronizacja list"],
  "app-aio-panel-remote.html": ["assets/img/aio-team/preview/remote.webp", "Pilot na ekranie AIO Panel Remote"],
  "app-cambridge-android.html": ["assets/img/aio-team/preview/cambridge-android.webp", "CamBridge PL na Androidzie"],
  "windows-apps.html": ["assets/img/aio-team/preview/cambridge-windows.webp", "CamBridge PL w systemie Windows"],
  "plugin-myupdater.html": ["assets/img/myupdater-5.3/menu-preview-5.3.png", "MyUpdater 5.3 — podgląd menu list kanałów"],
  "plugin-picon-updater.html": ["assets/img/aio-team/thumb/picons.webp", "Ilustracja zestawu ikon kanałów"],
  "plugin-nagrania-on-demand.html": ["assets/img/aio-team/preview/recordings.webp", "Nagrania On Demand — biblioteka"],
  "plugin-dreamosatx-signal.html": ["assets/img/aio-team/preview/signal.webp", "DreamosatX Signal — pomiar sygnału"],
  "channel-lists.html": ["assets/img/aio-team/thumb/channels.webp", "Odbiór kanałów telewizyjnych z satelity"],
  "app-aio-channel-editor.html": ["assets/img/aio-team/preview/editor.webp", "Edycja listy w AIO Channel Editor"],
  "aio-hub-radio.html": ["assets/img/aio-radio-rc3/triple-watch-thumb.webp", "AIO HUB Radio — Triple Watch"]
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
