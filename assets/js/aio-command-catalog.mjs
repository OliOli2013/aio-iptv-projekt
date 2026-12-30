/* Presentation metadata only. Never creates download links or grants access. */
const previews=Object.freeze({
  "plugin-aio-vpn.html": [
    "assets/img/aio-vpn-1.0.0/polaczono.webp",
    "AIO VPN 1.0.0 · Połączenie z RiseupVPN w Paryżu, czas i transfer danych"
  ],
  "plugin-aio-tvp-live.html": [
    "assets/img/aio-tvp-live-1-1-vip.webp",
    "AIO TVP Live · TVP Stream i TVP3"
  ],
  "plugin-opencamview.html": [
    "assets/img/releases/opencamview-2.0.3.webp",
    "OpenCamView 2.0.3 · 01.11.2026"
  ],
  "plugin-aio-napisy-pl.html": [
    "assets/img/aio-napisy-pl-2.0.0/panel-hd.png",
    "Panel AIO Napisy PL"
  ],
  "plugin-neoradio.html": [
    "assets/img/neoradio-3.3.1/studio-hd.jpg",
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
    "assets/img/releases/aio-panel-18.3.0.webp",
    "AIO Panel 18.3.0 · 29.12.2026"
  ],
  "plugin-simple-iptv-epg.html": [
    "assets/img/releases/simple-iptv-epg-4.1.0-r1.webp",
    "Simple IPTV EPG 4.1.0-r1 · 29.12.2026"
  ],
  "plugin-e2-security.html": [
    "assets/img/releases/e2-security-1.1.1.webp",
    "E2 Security 1.1.1 · 05.10.2026"
  ],
  "plugin-iptv-dream.html": [
    "assets/img/releases/iptv-dream-9.1.0.webp",
    "IPTV Dream 9.1.0 · 29.12.2026"
  ],
  "plugin-pp-channel-sync.html": [
    "assets/img/releases/pp-channel-sync-2.2.0.webp",
    "PP Channel Sync 2.2.0 · 29.12.2026"
  ],
  "app-aio-panel-remote.html": [
    "assets/img/aio-team/preview/remote.webp",
    "Pilot na ekranie AIO Panel Remote"
  ],
  "app-cambridge-android.html": [
    "assets/img/aio-team/preview/cambridge-android.webp",
    "CamBridge PL na Androidzie"
  ],
  "windows-apps.html": [
    "assets/img/aio-team/preview/cambridge-windows.webp",
    "CamBridge PL w systemie Windows"
  ],
  "plugin-myupdater.html": [
    "assets/img/releases/myupdater-5.4.webp",
    "MyUpdater 5.4 · 29.12.2026"
  ],
  "plugin-picon-updater.html": [
    "assets/img/releases/picon-updater-2.1.0.webp",
    "PiconUpdater 2.1.0 · 29.12.2026"
  ],
  "plugin-nagrania-on-demand.html": [
    "assets/img/aio-team/preview/recordings.webp",
    "Nagrania On Demand — biblioteka"
  ],
  "plugin-dreamosatx-signal.html": [
    "assets/img/aio-team/preview/signal.webp",
    "DreamosatX Signal — pomiar sygnału"
  ],
  "channel-lists.html": [
    "assets/img/aio-team/thumb/channels.webp",
    "Odbiór kanałów telewizyjnych z satelity"
  ],
  "app-aio-channel-editor.html": [
    "assets/img/aio-team/preview/editor.webp",
    "Edycja listy w AIO Channel Editor"
  ],
  "aio-hub-radio.html": [
    "assets/img/aio-radio-rc3/triple-watch-thumb.webp",
    "AIO HUB Radio — Triple Watch"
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
 const access=matches.every(x=>x.access==='vip_only')?'Tylko VIP':publicCount===matches.length?'Publiczne pakiety':publicCount?'Dostęp zależny od pliku':'Sprawdź dostęp w katalogu';
 return {kinds,access,count:matches.length};
}
export function previewNode(page){
 const p=projectPreview(page);if(!p)return null;
 const img=document.createElement('img');img.className='aio-command-project-preview';img.src='/'+p[0];img.alt=p[1];img.loading='lazy';img.decoding='async';img.width=640;img.height=360;
 return img;
}

export function releaseStamp(p){
 const wrap=document.createElement('span'),number=document.createElement('b'),date=document.createElement('time');
 wrap.className='aio-stamp';wrap.dataset.releaseId=p.id;
 number.textContent=(p.id==='channel-lists'?'Wydanie ':'Wersja ')+String(p.version||'—');
 const raw=String(p.updated||'');
 const iso=raw.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/,'$3-$2-$1');
 if(/^\d{4}-\d\d-\d\d$/.test(iso))date.dateTime=iso;
 date.textContent=iso.split('-').reverse().join('.');
 date.title=p.dateSource||'Aktualizacja';
 wrap.append(number,date);return wrap;
}

// Only the three AIO satellite editions determine the list date. Keep the last
// published value when the manifest is unavailable or still being rolled out.
export function currentLists(project,items){
 const ids=['polska_13e_aio_panel','polska_13e_19e_aio_panel','polska_13e_19e_16e_23e_aio_panel'];
 const dates=ids.map(id=>items.find(x=>x?.id===id)?.version);
 const day=dates[0];
 if(!/^\d{4}-\d\d-\d\d$/.test(day)||!dates.every(x=>x===day)||day<=project.version)return project;
 const parsed=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==day)return project;
 return {...project,version:day,updated:day.split('-').reverse().join('.')};
}
