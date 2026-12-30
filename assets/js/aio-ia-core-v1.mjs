/* AIO IA V1 — pure catalog helpers, usable by browser and Node tests. */
export const PROJECT_CATEGORIES = [
  ['all','Projekty TV i aplikacje'],['Wtyczki','Wtyczki Enigma2'],['Skórki','Skórki'],
  ['Android','Android'],['Windows','Windows'],['Radio','Radiokomunikacja (poza Enigma2)'],['Listy kanałów','Listy AIO Team']
];
export const DOWNLOAD_CATEGORIES = [
  ['Systemy','Systemy'],['Wtyczki','Wtyczki'],['Skórki','Skórki'],
  ['Listy kanałów','Listy kanałów'],['Android','Android'],['Windows','Windows'],
  ['Poradniki','Poradniki'],['Dodatki','Dodatki'],['Radiokomunikacja','Radiokomunikacja']
];
// Explicit curated AIO project IDs. Inclusion does NOT infer ownership from a title.
export const AIO_PROJECT_IDS = new Set([
  'aio-vpn','e2-security','aio-panel','aiohd-next','iptv-dream','pp-channel-sync',
  'e2-doctor','aio-channel-editor','aio-remote','cambridge-android','cambridge-windows',
  'picon-updater','neoradio','aio-tvp-live','aio-napisy-pl','opencamview','simple-iptv-epg','channel-lists','aio-hub-radio'
]);
export function projectCategory(raw) {
  switch (String(raw || '')) {
    case 'Wtyczka Enigma2': return 'Wtyczki';
    case 'Skin Enigma2': return 'Skórki';
    case 'Android': return 'Android';
    case 'Windows': return 'Windows';
    case 'Radio': case 'Radiokomunikacja': return 'Radio';
    case 'Listy kanałów': return 'Listy kanałów';
    case 'Systemy': return 'Systemy';
    default: return 'Inne';
  }
}
export function isAioProject(p) { return AIO_PROJECT_IDS.has(String(p?.id || '')); }
export function safePage(value) {
  const s=String(value||'');
  return /^(?:[a-z0-9][a-z0-9._-]*\.html)(?:#[a-z0-9._-]+)?$/i.test(s) && !s.includes('..') ? s : '';
}
export function downloadIdentity({category='',title='',page=''}) {
  const cat=String(category||'');
  const normalizedTitle=String(title||'').trim().toLowerCase().replace(/\s+/g,' ');
  const normalizedPage=safePage(page).split('#')[0].toLowerCase();
  // Different tuner images must never collapse into one "Systems" card.
  if (cat==='Systemy' || cat==='Dodatki' || !normalizedPage ||
      (cat==='Android' && normalizedPage==='index.html')) {
    return cat+'|title|'+normalizedTitle;
  }
  return cat+'|page|'+normalizedPage;
}
export function latestProjectFirst(a,b) {
  function day(p){
    const s=String(p.updated||'');
    const iso=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    const pl=/^(\d{2})\.(\d{2})\.(\d{4})/.exec(s);
    return iso?Date.parse(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`):pl?Date.parse(`${pl[3]}-${pl[2]}-${pl[1]}T00:00:00Z`):0;
  }
  return (day(b)||0)-(day(a)||0) || String(a.name||'').localeCompare(String(b.name||''),'pl');
}

/* Domain separation: NeoRadio is an Enigma2 plugin, not radiotelephone firmware. */
export function isRadioProject(p){return p?.id==='aio-hub-radio'||projectCategory(p?.category)==='Radio'||safePage(p?.page).split('#')[0]==='aio-hub-radio.html';}
export function projectMatchesCategory(p,category){return category==='Radio'?isRadioProject(p):!isRadioProject(p)&&(category==='all'||projectCategory(p?.category)===category);}
