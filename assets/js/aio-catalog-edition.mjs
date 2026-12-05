const labels={stable:'Stabilna',current:'Aktualna',test:'Testowa',archive:'Archiwum'};
const norm=x=>String(x??'').trim().toLowerCase();
export function classifyEdition({status,channel,version,title}={}) {
  const s=norm(status), c=norm(channel);
  const reference=[version,title].filter(Boolean).join(' ');
  if(['archiwalna','archiwum','archive','archived'].includes(s)||c==='archive')return 'archive';
  if(['testowa','test','beta','rc','prerelease'].includes(s)||['rc','beta','test','preview','prerelease'].includes(c)
     ||/(?:^|[^a-z0-9])(?:rc|beta|alpha|preview|nightly)(?=[\d_.+\-\s]|$)/i.test(reference))return 'test';
  if(['stabilna','stable'].includes(s)||c==='stable')return 'stable';
  if(['aktualna','current'].includes(s))return 'current';
  return '';
}
export function readCardEdition(card) {
  return classifyEdition({
    status:card.dataset.status, channel:card.dataset.editionChannel,
    version:card.dataset.editionVersion || (card.querySelector('.download-meta span')?.textContent||'').replace(/^Wersja/i,''),
    title:card.dataset.aioTitle||card.querySelector('h3')?.textContent
  });
}
export function editionBadge(edition,el=document.createElement('span')) {
  if(!labels[edition])return null;
  el.classList.add('aio-edition');
  el.dataset.edition=edition;
  if(el.textContent!==labels[edition])el.textContent=labels[edition];
  return el;
}
