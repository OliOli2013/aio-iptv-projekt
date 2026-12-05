let request;

export const channelNames = {
  stable:'Stabilne', testing:'Testowe (RC, beta)', 'hd-satelit':'HD Satelit', archive:'Archiwalne'
};

export function releaseCatalog() {
  request ??= (async () => {
    const shared = window.AIOHomeCatalogV1;
    const catalog = typeof shared === 'function' ? await shared() : await fetch('/data/aio-catalog-v1.json').then(response => {
      if (!response.ok) throw new Error('Katalog wydań jest chwilowo niedostępny.');
      return response.json();
    });
    if (!Array.isArray(catalog.editions)) throw new Error('Katalog wydań jest chwilowo niedostępny.');
    return catalog;
  })().catch(error => { request = undefined; throw error; });
  return request;
}

export function currentEdition(catalog, projectId, track) {
  const project = catalog.projects.find(item => item.id === projectId);
  return catalog.editions.find(edition => edition.project_id === projectId &&
    (track ? edition.track === track : edition.track !== 'archive' && edition.version === project?.version));
}

export function testLink(edition) {
  return `/compatibility.html?edition=${encodeURIComponent(edition.id)}#wyniki-testow`;
}
