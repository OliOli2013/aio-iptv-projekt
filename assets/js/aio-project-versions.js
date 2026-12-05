/* AIO: one published project catalogue for version labels in different views. */
(() => {
  'use strict';
  let pending;
  async function loadRows(url, select) {
    const response = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
    if (!response.ok) throw new Error('Project catalogue unavailable');
    const rows = select(await response.json());
    if (!Array.isArray(rows) || !rows.length) throw new Error('Invalid project catalogue');
    return new Map(rows.filter(row => row && typeof row.id === 'string').map(row => [row.id, row]));
  }
  function load() {
    return pending ??= loadRows('/data/aio-catalog-v1.json', data => data.projects)
      .catch(() => loadRows('/data/projects.json', data => data))
      .catch(() => new Map());
  }
  window.AIOCurrentProjects = { load };

  const labels = document.querySelectorAll('[data-aio-project-version]');
  if (!labels.length) return;
  load().then(projects => {
    for (const label of labels) {
      const row = projects.get(label.dataset.aioProjectVersion);
      const version = typeof row?.version === 'string' ? row.version.trim() : '';
      if (!version) continue;
      label.textContent = version;
    }
    const search = document.getElementById('compatSearch');
    if (search?.value) search.dispatchEvent(new Event('input'));
  });
})();
