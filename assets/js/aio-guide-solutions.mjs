export function wireSolutions(details) {
  const list = details.querySelector('[data-start-solutions-list]');
  const status = details.querySelector('[data-start-solutions-status]');
  const more = details.querySelector('[data-start-solutions-link]');
  let search = '';
  let category = '';
  let loaded = false;
  let request;

  async function load() {
    if (!details.open || loaded || request) return;
    const controller = new AbortController();
    request = controller;
    status.textContent = 'Szukam rozwiązanych pytań…';
    const query = new URLSearchParams({ action: 'feed', mode: 'solved', pageSize: '3', search, category });
    try {
      const response = await fetch('/api/community?' + query, {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !Array.isArray(result.rows)) throw new Error('Błąd społeczności');
      if (request !== controller) return;
      for (const post of result.rows) {
        if (!post.solved || !post.id || !post.title) continue;
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = 'post.html?id=' + encodeURIComponent(post.id);
        link.textContent = post.title;
        row.append(link);
        list.append(row);
      }
      status.textContent = list.childElementCount ? '' : 'Brak pasujących rozwiązanych pytań.';
      loaded = true;
    } catch {
      if (request === controller) status.textContent = 'Rozwiązania są chwilowo niedostępne.';
    } finally {
      if (request === controller) request = null;
    }
  }

  details.addEventListener('toggle', load);

  return (nextSearch = '', nextCategory = '') => {
    request?.abort();
    request = null;
    loaded = false;
    search = nextSearch;
    category = nextCategory;
    list.replaceChildren();
    status.textContent = '';
    const query = new URLSearchParams({ mode: 'solved' });
    if (search) query.set('search', search);
    if (category) query.set('category', category);
    more.href = 'community.html?' + query;
    load();
  };
}

for (const details of document.querySelectorAll('.aio-guide-solutions')) {
  wireSolutions(details)(details.dataset.query, details.dataset.category);
}
