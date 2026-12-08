// Support gate buttons: Revolut + BuyCoffee + Ko-fi, revision 2026-07-24-v2
(function () {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  document.addEventListener('DOMContentLoaded', () => {
    setCurrentYear();
    initNavigation();
    initCopyButtons();
    initSiteSearch();
    initScrollUX();
    initSystemFilter();
    initDetailsControls();
    enhanceImagesAndLinks();
    loadChannelLists();
    initInlineAi();
    initGenerator();
    initProjectStateBanner();
  });

  function setCurrentYear() {
    $$('#year').forEach(el => { el.textContent = new Date().getFullYear(); });
  }

  function initNavigation() {
    // Add one compact entry to the new Studio hub on old and new pages.
    $$('body:not(.aio-header-v4) .main-nav, .side-panel nav, .site-footer nav').forEach(container => {
      if (container.querySelector('a[href="studio.html"]')) return;
      const contact = container.querySelector('a[href="contact.html"]');
      const studio = document.createElement('a');
      studio.href = 'studio.html';
      studio.textContent = 'Studio';
      if (contact) contact.insertAdjacentElement('beforebegin', studio); else container.appendChild(studio);
    });

    // Niezależne aktualności i społeczność AIO — dodawane również do starszych podstron.
    $$('body:not(.aio-header-v4) .main-nav, .side-panel nav, .site-footer nav').forEach(container => {
      const studio = container.querySelector('a[href="studio.html"]');
      const contact = container.querySelector('a[href="contact.html"]');
      const anchor = studio || contact;
      if (!container.querySelector('a[href="news.html"]')) {
        const news = document.createElement('a');
        news.href = 'news.html';
        news.textContent = 'Aktualności';
        if (anchor) anchor.insertAdjacentElement('beforebegin', news); else container.appendChild(news);
      }
      if (!container.querySelector('a[href="community.html"]')) {
        const community = document.createElement('a');
        community.href = 'community.html';
        community.textContent = 'Społeczność';
        if (anchor) anchor.insertAdjacentElement('beforebegin', community); else container.appendChild(community);
      }
    });

    // Keep the Support hub visible in legacy sidebars and footers.
    $$('.side-panel nav, .site-footer nav').forEach(container => {
      if (container.querySelector('a[href="support.html"]')) return;
      const contact = container.querySelector('a[href="contact.html"]');
      const support = document.createElement('a');
      support.href = 'support.html';
      support.textContent = 'Wsparcie';
      if (contact) contact.insertAdjacentElement('beforebegin', support); else container.appendChild(support);
    });

    // Keep the Windows applications section visible in the shared navigation,
    // including older pages that were authored before the section existed.
    $$('body:not(.aio-header-v4) .main-nav, .side-panel nav, .site-footer nav').forEach(container => {
      if (container.querySelector('a[href="windows-apps.html"]')) return;
      const androidLink = container.querySelector('a[href="android-apps.html"]');
      if (!androidLink) return;
      const windowsLink = document.createElement('a');
      windowsLink.href = 'windows-apps.html';
      windowsLink.textContent = container.classList.contains('main-nav') ? 'Aplikacje Windows' : 'Windows';
      androidLink.insertAdjacentElement('afterend', windowsLink);
    });

    const button = $('[data-menu-toggle]');
    const menu = $('[data-menu]');
    if (button && menu && !menu.hasAttribute('data-aio-primary')) {
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', menu.id || 'main-navigation');
      if (!menu.id) menu.id = 'main-navigation';

      const closeMenu = () => {
        menu.classList.remove('open');
        button.setAttribute('aria-expanded', 'false');
        button.textContent = 'Menu';
      };
      const openMenu = () => {
        menu.classList.add('open');
        button.setAttribute('aria-expanded', 'true');
        button.textContent = 'Zamknij menu';
      };

      button.addEventListener('click', () => menu.classList.contains('open') ? closeMenu() : openMenu());
      menu.addEventListener('click', event => {
        if (event.target.closest('a') && window.matchMedia('(max-width: 900px)').matches) closeMenu();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu.classList.contains('open')) closeMenu();
      });
      window.addEventListener('resize', () => {
        if (!window.matchMedia('(max-width: 900px)').matches) closeMenu();
      });
    }

    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const studioPages = ['studio.html','publisher.html','remote-simulator.html','errors.html','project-status.html','assistant.html','my-tuner.html','status.html','qr-install.html','log-analyzer.html'];
    const communityPages = ['community.html','post.html','profile.html','community-admin.html','community-rules.html','privacy-community.html'];
    $$('.main-nav:not([data-aio-primary]) a, .side-panel nav a').forEach(link => {
      const href = (link.getAttribute('href') || '').split('#')[0].split('?')[0].toLowerCase();
      if (href && (href === current || (href === 'studio.html' && studioPages.includes(current)) || (href === 'community.html' && communityPages.includes(current)))) {
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }

  function initCopyButtons() {
    $$('[data-copy]').forEach(button => {
      const initial = button.textContent;
      button.addEventListener('click', async () => {
        const text = button.getAttribute('data-copy') || '';
        try {
          await navigator.clipboard.writeText(text);
        } catch (error) {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand('copy');
          textarea.remove();
        }
        button.textContent = 'Skopiowano ✓';
        button.setAttribute('aria-live', 'polite');
        window.setTimeout(() => { button.textContent = initial || 'Kopiuj'; }, 1500);
      });
    });
  }

  function initSiteSearch() {
    /* AIO STABILNOSC V2: homepage has its own richer search (files + community). */
    if (document.body.classList.contains('aio-home-v2') && document.querySelector('[data-aio-search-modal]')) return;
    const brandRow = $('.brand-row');
    if (!brandRow || $('.site-search-trigger')) return;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'site-search-trigger';
    trigger.setAttribute('aria-label', 'Szukaj na stronie');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = '<span>⌕ Szukaj</span><kbd>Ctrl K</kbd>';

    const download = $('.header-download', brandRow);
    if (download) download.insertAdjacentElement('afterend', trigger);
    else { trigger.style.marginLeft = 'auto'; brandRow.appendChild(trigger); }

    const modal = document.createElement('div');
    modal.className = 'site-search-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Wyszukiwarka strony');
    modal.innerHTML = `
      <div class="site-search-dialog">
        <div class="site-search-head">
          <input class="site-search-input" type="search" placeholder="Szukaj wtyczki, aplikacji, poradnika lub systemu…" aria-label="Wpisz szukaną frazę">
          <button class="site-search-close" type="button" aria-label="Zamknij wyszukiwarkę">✕</button>
        </div>
        <div class="site-search-results" aria-live="polite"><div class="site-search-empty">Zacznij wpisywać nazwę wtyczki, aplikacji, systemu lub poradnika.</div></div>
      </div>`;
    document.body.appendChild(modal);

    const input = $('.site-search-input', modal);
    const results = $('.site-search-results', modal);
    const closeButton = $('.site-search-close', modal);
    let index = [];
    let loaded = false;

    const fallback = [
      { title: 'Wtyczki', desc: 'Pobieranie i opisy wtyczek Enigma2.', url: 'plugins.html', tags: ['wtyczki', 'ipk'] },
      { title: 'CamBridge PL 1.0.0 Android', desc: 'Offline konwerter CCcam do OSCam/NCam z zapisem i eksportem.', url: 'app-cambridge-android.html', tags: ['cambridge', 'android', 'apk', 'cccam', 'oscam', 'ncam', 'offline'] },
      { title: 'CamBridge PL 1.0.0 Windows', desc: 'Przenośny konwerter CCcam do OSCam/NCam dla Windows x64 i x86.', url: 'windows-apps.html', tags: ['cambridge', 'windows', 'exe', 'x64', 'x86', 'cccam', 'oscam', 'ncam'] },
      { title: 'AIO Panel Remote 1.4.6 Free / Pro', desc: 'Pilot Enigma2, listy kanałów, EPG, picony, streaming SAT/IPTV oraz ZeroTier/VPN.', url: 'app-aio-panel-remote.html', tags: ['android', 'apk', 'AIO Panel Remote', '1.4.6', 'free', 'pro', 'openwebif', 'zerotier', 'vpn', 'streaming', 'epg', 'picony'] },
      { title: 'Multi-Click i systemy', desc: 'Gotowe systemy i instrukcje instalacji.', url: 'systems.html', tags: ['systemy', 'multiclick', 'image'] },
      { title: 'Poradniki', desc: 'Instrukcje i pomoc dla Enigma2.', url: 'guides.html', tags: ['poradniki', 'pomoc'] },
      { title: 'Listy kanałów', desc: 'Listy kanałów i bukiety.', url: 'channel-lists.html', tags: ['listy', 'bukiety'] },
      { title: 'Studio AIO TunerHub', desc: 'Publikator, symulator pilota, baza błędów i status projektów.', url: 'studio.html', tags: ['studio', 'narzędzia', 'publikator', 'pilot', 'błędy', 'status'] },
      { title: 'Aktualności AIO TunerHub', desc: 'Oficjalne komunikaty, wydania wtyczek, aplikacji i list kanałów.', url: 'news.html', tags: ['aktualności', 'komunikaty', 'wersje', 'wydania'] },
      { title: 'Społeczność AIO', desc: 'Pytania, odpowiedzi, zdjęcia, komentarze i pomoc użytkowników Enigma2.', url: 'community.html', tags: ['społeczność', 'forum', 'pytania', 'pomoc', 'komentarze'] },
      { title: 'Panel publikowania aktualizacji', desc: 'Lokalne tworzenie stron projektu i paczek ZIP do GitHuba.', url: 'publisher.html', tags: ['publikator', 'github', 'zip', 'aktualizacja'] },
      { title: 'Interaktywny symulator pilota', desc: 'Klikalny pilot Enigma2 z opisem funkcji przycisków.', url: 'remote-simulator.html', tags: ['pilot', 'przyciski', 'openatv', 'openpli'] },
      { title: 'Baza błędów Enigma2', desc: 'Komunikaty, przyczyny, komendy i bezpieczne rozwiązania.', url: 'errors.html', tags: ['błąd', 'crashlog', 'python', 'opkg', 'lamedb'] },
      { title: 'Status projektów', desc: 'Stan rozwoju wtyczek, aplikacji, list i systemów.', url: 'project-status.html', tags: ['status', 'aktywny', 'stabilny', 'utrzymywany'] }
    ];

    async function loadIndex() {
      if (loaded) return;
      loaded = true;
      try {
        const response = await fetch('data/search-index.json', { cache: 'no-store' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        index = Array.isArray(data) ? data : fallback;
      } catch (error) {
        index = fallback;
      }
    }

    function openSearch() {
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
      loadIndex().finally(() => input.focus());
    }
    function closeSearch() {
      modal.classList.remove('open');
      document.body.style.overflow = '';
      trigger.focus();
    }
    function render(query) {
      const q = normalize(query.trim());
      if (!q) {
        results.innerHTML = '<div class="site-search-empty">Zacznij wpisywać nazwę wtyczki, aplikacji, systemu lub poradnika.</div>';
        return;
      }
      const words = q.split(/\s+/).filter(Boolean);
      const matches = index.map(item => {
        const haystack = normalize([item.title, item.desc, ...(item.tags || [])].join(' '));
        let score = 0;
        words.forEach(word => {
          if (normalize(item.title).includes(word)) score += 4;
          if (haystack.includes(word)) score += 1;
        });
        return { item, score };
      }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 9);

      if (!matches.length) {
        results.innerHTML = '<div class="site-search-empty">Brak wyników. Spróbuj krótszej lub innej frazy.</div>';
        return;
      }
      results.innerHTML = matches.map(({ item }) => `
        <a class="site-search-result" href="${escapeAttr(item.url || '#')}">
          <strong>${escapeHtml(item.title || 'Wynik')}</strong>
          <span>${escapeHtml(item.desc || '')}</span>
        </a>`).join('');
    }

    trigger.addEventListener('click', openSearch);
    closeButton.addEventListener('click', closeSearch);
    modal.addEventListener('click', event => { if (event.target === modal) closeSearch(); });
    input.addEventListener('input', () => render(input.value));
    results.addEventListener('click', event => { if (event.target.closest('a')) document.body.style.overflow = ''; });
    document.addEventListener('keydown', event => {
      const activeTag = document.activeElement && document.activeElement.tagName;
      const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || document.activeElement?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        modal.classList.contains('open') ? closeSearch() : openSearch();
      } else if (event.key === '/' && !typing && !modal.classList.contains('open')) {
        event.preventDefault();
        openSearch();
      } else if (event.key === 'Escape' && modal.classList.contains('open')) {
        closeSearch();
      }
    });
  }

  function initScrollUX() {
    const progress = document.createElement('div');
    progress.className = 'scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progress);

    const topButton = document.createElement('button');
    topButton.type = 'button';
    topButton.className = 'back-to-top';
    topButton.setAttribute('aria-label', 'Wróć na górę strony');
    topButton.textContent = '↑';
    document.body.appendChild(topButton);
    topButton.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    let ticking = false;
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progress.style.width = `${ratio * 100}%`;
      topButton.classList.toggle('visible', window.scrollY > 520);
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        requestAnimationFrame(update);
        ticking = true;
      }
    }, { passive: true });
    update();
  }

  function initSystemFilter() {
    const input = $('#systemFilter');
    const cards = $$('[data-system-card]');
    if (!input || !cards.length) return;
    const count = $('#systemCount');

    const apply = () => {
      const query = normalize(input.value.trim());
      let visible = 0;
      cards.forEach(card => {
        const text = normalize(card.getAttribute('data-search') || card.textContent);
        const show = !query || text.includes(query);
        card.hidden = !show;
        if (show) visible += 1;
      });
      if (count) count.textContent = query ? `Znaleziono: ${visible} z ${cards.length}` : `Dostępne systemy: ${cards.length}`;
    };
    input.addEventListener('input', apply);
    apply();
  }

  function initDetailsControls() {
    const details = $$('[data-system-card] details');
    if (!details.length) return;
    $('[data-details-open]')?.addEventListener('click', () => details.forEach(item => { if (!item.closest('[hidden]')) item.open = true; }));
    $('[data-details-close]')?.addEventListener('click', () => details.forEach(item => { item.open = false; }));
  }

  function enhanceImagesAndLinks() {
    $$('img').forEach((image, index) => {
      if (!image.hasAttribute('decoding')) image.setAttribute('decoding', 'async');
      if (index > 0 && !image.closest('.hero-compact') && !image.hasAttribute('loading')) image.setAttribute('loading', 'lazy');
    });
    $$('a[target="_blank"]').forEach(link => {
      const rel = new Set((link.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
      rel.add('noopener');
      rel.add('noreferrer');
      link.setAttribute('rel', Array.from(rel).join(' '));
    });
  }

  async function loadChannelLists() {
    const output = $('#listsOutput');
    const status = $('#listsStatus');
    if (!output) return;
    const url = output.getAttribute('data-manifest-url') || 'https://raw.githubusercontent.com/OliOli2013/PanelAIO-Lists/main/manifest.json';
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      const items = Array.isArray(data) ? data : (data.items || data.lists || data.files || []);
      if (!items.length) throw new Error('empty');
      output.innerHTML = items.slice(0, 60).map((item, index) => {
        const title = item.title || item.name || item.filename || ('Lista ' + (index + 1));
        const href = item.url || item.download || item.href || '#';
        const desc = item.desc || item.description || 'Pobierz plik listy kanałów.';
        return `<a class="choice-card" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer"><span class="card-icon">📺</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(desc)}</p><em>pobieranie</em></a>`;
      }).join('');
      if (status) status.textContent = 'Wybierz listę z poniższych pozycji.';
    } catch (error) {
      if (status) status.textContent = 'Nie udało się automatycznie pobrać manifestu. Użyj AIO Panel albo sprawdź połączenie z internetem.';
    }
  }

  async function initInlineAi() {
    const form = $('#inlineAiForm');
    const input = $('#inlineAiInput');
    const box = $('#chatMessages');
    const status = $('#aiChatStatus');
    if (!form || !input || !box) return;
    let knowledge = [];
    let config = null;
    try { knowledge = await (await fetch('data/knowledge.json')).json(); } catch (error) { knowledge = []; }
    try { config = await (await fetch('data/aichat_config.json')).json(); } catch (error) { config = null; }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) return;
      input.value = '';
      addMessage('user', query);
      const online = config && config.mode === 'online' && config.supabase && config.supabase.url && config.supabase.anonKey;
      if (online) {
        try {
          const endpoint = config.supabase.url.replace(/\/+$/, '') + '/functions/v1/' + (config.supabase.function || 'ai-chat');
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: config.supabase.anonKey, Authorization: 'Bearer ' + config.supabase.anonKey },
            body: JSON.stringify({ query, message: query, source: 'AIO TunerHub', locale: 'pl' })
          });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const data = await response.json();
          const reply = (data.reply || data.text || data.message || '').trim();
          addMessage('bot', reply || 'Brak odpowiedzi. Spróbuj doprecyzować pytanie.');
          return;
        } catch (error) {
          if (status) status.textContent = 'Tryb online jest chwilowo niedostępny. Pokazuję odpowiedź z bazy lokalnej.';
        }
      }
      addMessage('bot', offlineAnswer(query, knowledge));
    });

    function addMessage(role, text) {
      const paragraph = document.createElement('p');
      paragraph.className = role;
      paragraph.textContent = text;
      box.appendChild(paragraph);
      box.scrollTop = box.scrollHeight;
    }
  }

  function offlineAnswer(query, knowledge) {
    const words = normalize(query).split(/\s+/).filter(word => word.length > 2).slice(0, 10);
    const scored = (knowledge || []).map(item => {
      const text = normalize([item.title, item.summary, (item.tags || []).join(' '), (item.content || []).join(' '), (item.commands || []).join(' ')].join(' '));
      let score = 0;
      words.forEach(word => { if (text.includes(word)) score += 1; });
      return { item, score };
    }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    if (!scored.length) return 'Nie znalazłem dokładnego tematu. Podaj model tunera, system, nazwę wtyczki i krótki opis błędu.';
    return 'Najbliższe tematy: ' + scored.map(entry => entry.item.title).join(' • ');
  }

  function initGenerator() {
    const checks = $$('.gen-check');
    const output = $('#generator-output');
    if (!checks.length || !output) return;
    const update = () => {
      const commands = checks.filter(check => check.checked).map(check => {
        const element = document.getElementById(check.getAttribute('data-target'));
        return element ? element.textContent.trim() : '';
      }).filter(Boolean);
      output.textContent = commands.length ? commands.join(' && ') : '# Zaznacz przynajmniej jedną opcję powyżej...';
    };
    checks.forEach(check => check.addEventListener('change', update));
    update();
  }

  function normalize(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  }
  async function initProjectStateBanner() {
    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (!/^(?:plugin-|app-)|^(?:windows-apps|channel-lists|systems)\.html$/.test(current)) return;
    const main = $('#main-content') || $('main');
    if (!main || $('.project-state-banner', main)) return;
    try {
      const response = await fetch('data/projects.json', { cache: 'no-store' });
      if (!response.ok) return;
      const projects = await response.json();
      const project = Array.isArray(projects) ? projects.find(item => String(item.page || '').toLowerCase() === current) : null;
      if (!project) return;
      const banner = document.createElement('aside');
      banner.className = `project-state-banner status-${escapeAttr(project.status || 'stable')}`;
      banner.innerHTML = `<span class="project-state-dot" aria-hidden="true"></span><div><strong>${escapeHtml(project.statusLabel || 'Status projektu')}: ${escapeHtml(project.name || '')} ${escapeHtml(project.version || '')}</strong><span>Ostatnia aktualizacja: ${escapeHtml(project.updated || 'brak danych')} • ${escapeHtml(project.tested || 'szczegóły na stronie projektu')}</span></div><a href="project-status.html">Wszystkie statusy →</a>`;
      main.insertBefore(banner, main.firstChild);
    } catch (error) { /* status is supplemental */ }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }
  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }
})();

/* ===== AIO TunerHub Access — 3 bezpłatne pobrania/linki na ruchome 168 h ===== */
(function () {
  'use strict';

  const SUPPORT_LINKS = {
    revolut: 'https://revolut.me/pawelz75',
    buycoffee: 'https://buycoffee.to/pawelpawelek/rozwoj-strony-aio-iptv-pl-i-darmowych-projektow-enigma2',
    kofi: 'https://ko-fi.com/pawelpawlek'
  };

  const DOWNLOAD_POLICY = { freePerDay: 3 };
  const DOWNLOAD_EXTENSIONS = /\.(?:ipk|apk|exe|msi|zip|7z|rar|deb|rpm|pdf|tar|tgz|gz|xz|img|bin|iso|m3u|m3u8|xml|conf|cfg|backup|sh|py|json|txt|list|tv|radio|bouquet)(?:$|[?#])/i;
  const IMAGE_EXTENSIONS = /\.(?:png|jpe?g|webp|gif|svg|avif)(?:$|[?#])/i;
  const SUPPORT_HOSTS = /(?:^|\.)(?:ko-fi\.com|revolut\.me|buycoffee\.to)$/i;

  const DAILY_USAGE_KEY = 'aio_download_daily_usage_v1';
  const LEGACY_COMMUNITY_LINK_USAGE_KEY = 'aio_community_link_daily_usage_v1';
  const DAILY_UNLOCK_KEY = 'aio_download_support_unlock_v1';
  const DAILY_USAGE_COOKIE = 'aio_dl_usage_v21';
  const LEGACY_COMMUNITY_COOKIE = 'aio_community_usage_v21';
  const DAILY_UNLOCK_COOKIE = 'aio_support_unlock_v21';
  const FLOW_PREFIX = 'aio_access_flow_v21_';
  const FLOW_TTL_MS = 15 * 60 * 1000;
  /* AIO ACCESS 7D V1 — preserve old one-day tokens until midnight */
  const SUPPORT_UNLOCK_MS = 7 * 24 * 60 * 60 * 1000;

  let modal = null;
  let pendingDownload = null;
  let previouslyFocused = null;
  let statusMessage = null;
  let continueButton = null;
  let fileNameElement = null;
  let modalMode = 'general';
  let selectedMethod = '';
  let accessIndicator = null;

  // Download Link Shield:
  // keep the real download target only in JS memory after page load.
  // The visible DOM href is replaced with a local placeholder, so normal
  // "Copy link address", dragging or hover preview does not expose the file URL.
  const protectedDownloads = new WeakMap();
  let downloadLinkObserver = null;

  function onReady(callback) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', callback, { once: true });
    else callback();
  }

  onReady(initSupportGate);

  function initSupportGate() {
    if (document.documentElement.dataset.aioSupportGate === 'ready-v21') return;
    document.documentElement.dataset.aioSupportGate = 'ready-v21';
    createFundraiserRibbon();
    if (!document.querySelector('link[data-aio-access-v31]')) {
      const link=document.createElement('link');
      link.rel='stylesheet';link.href='/assets/css/aio-access-v31.css?v=20261017-aio-access-v46-dowolna-kwota';
      link.setAttribute('data-aio-access-v31','');document.head.append(link);
    }
    createSupportModal();
    createAccessIndicator();
    protectDownloadLinks(document);
    observeDownloadLinks();
    document.addEventListener('click', interceptCommunityLink, true);
    document.addEventListener('click', interceptDownload, true);
    document.addEventListener('aio-community-auth',event=>{
      updateAccessIndicator();
      if(event.detail?.user)memberWelcome();
    });
    const accessParams=new URLSearchParams(location.search);
    if(accessParams.has('aio_login')){
      window.setTimeout(async()=>{
        try{const status=await accountApi();if(!status.authenticated)guestDownloadDialog({label:accessParams.get('aio_file')||'Plik AIO'});}
        catch(_){guestDownloadDialog({label:'Plik AIO'});}
      },120);
    }
    if(accessParams.has('aio_verify_email')){
      window.setTimeout(()=>{
        alert('Aby pobrać plik, potwierdź adres e-mail konta AIO. Zaloguj się i wyślij link weryfikacyjny.');
        window.AIOCommunity?.openAuth?.('Potwierdź adres e-mail, aby pobierać pliki.');
      },250);
    }
    if(accessParams.has('aio_limit')){
      window.setTimeout(async()=>{
        try{const status=await accountApi();if(status.authenticated){
          openSupportModal({href:location.origin+'/downloads.html',label:accessParams.get('aio_file')||'Plik AIO'},'limit');
        }}catch(_){}
      },200);
    }
    const directTarget=new URLSearchParams(location.search).get('aio_direct');
    if(directTarget){
      const cleanTarget=String(directTarget).trim();
      if(cleanTarget.startsWith('/pliki/')){
        window.setTimeout(()=>accountDownload({
          href:new URL(cleanTarget,location.origin).href,
          target:'',
          download:'',
          label:fileNameFromUrl(cleanTarget)
        },'download'),60);
      }
    }
  }

  function protectDownloadLinks(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const anchors = [];

    if (scope.matches && scope.matches('a[href]')) anchors.push(scope);
    scope.querySelectorAll('a[href]').forEach(anchor => anchors.push(anchor));

    anchors.forEach(anchor => {
      if (!anchor || protectedDownloads.has(anchor)) return;
      if (anchor.classList.contains('community-link') || anchor.dataset.supportBypass === 'true') return;

      const rawHref = (anchor.getAttribute('href') || '').trim();
      if (!rawHref || !isDownloadHref(anchor, rawHref)) return;

      let realHref = '';
      try { realHref = new URL(rawHref, window.location.href).href; }
      catch (error) { return; }

      protectedDownloads.set(anchor, { href: realHref });
      anchor.setAttribute('href', '#aio-protected-download');
      anchor.setAttribute('data-aio-download-protected', 'true');
      anchor.setAttribute('draggable', 'false');
    });
  }

  function observeDownloadLinks() {
    if (!window.MutationObserver || downloadLinkObserver) return;
    const target = document.documentElement || document.body;
    if (!target) return;

    downloadLinkObserver = new MutationObserver(records => {
      records.forEach(record => {
        if(record.type==='attributes' && record.target && record.target.nodeType===1){
          protectDownloadLinks(record.target);
        }
        record.addedNodes.forEach(node => {
          if (node && node.nodeType === 1) protectDownloadLinks(node);
        });
      });
    });

    downloadLinkObserver.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['href','download','class'] });
  }

  function getDownloadHref(anchor) {
    const protectedItem = protectedDownloads.get(anchor);
    if (protectedItem && protectedItem.href) return protectedItem.href;
    return (anchor && anchor.getAttribute('href') || '').trim();
  }

  function openDownloadTarget(item) {
    if (!item || !item.href) return;
    const link = document.createElement('a');
    link.href = item.href;
    link.dataset.supportBypass = 'true';
    if (item.download) link.setAttribute('download', item.download);
    if (item.target) link.target = item.target;
    if (link.target === '_blank') link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function localDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function readCookie(name) {
    const prefix = `${name}=`;
    const part = document.cookie.split(';').map(v => v.trim()).find(v => v.startsWith(prefix));
    return part ? decodeURIComponent(part.slice(prefix.length)) : '';
  }

  function writeCookie(name, value) {
    const maxAge = 60 * 60 * 24 * 3;
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  }

  function parseCookieUsage(name) {
    const raw = readCookie(name);
    const [date, countText] = raw.split('|');
    const count = Number(countText);
    return date === localDateKey() && Number.isFinite(count) ? { date, count } : { date: localDateKey(), count: 0 };
  }

  function readUsage(storageKey, cookieName) {
    const today = localDateKey();
    let local = { date: today, count: 0 };
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (value.date === today && Number.isFinite(Number(value.count))) local = { date: today, count: Number(value.count) };
    } catch (error) {}
    const cookie = parseCookieUsage(cookieName);
    return { date: today, count: Math.max(local.count, cookie.count) };
  }

  function saveUsage(storageKey, cookieName, value) {
    try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch (error) {}
    writeCookie(cookieName, `${value.date}|${value.count}`);
  }

  // Jeden wspólny limit dla zwykłych pobrań i chronionych linków Społeczności AIO.
  // Stary licznik społeczności jest tylko odczytywany/synchronizowany, aby użytkownik,
  // który wykorzystał już darmowy link przed tą poprawką, nie dostał drugiego gratisu.
  function readDailyUsage() {
    const primary = readUsage(DAILY_USAGE_KEY, DAILY_USAGE_COOKIE);
    const legacyCommunity = readUsage(LEGACY_COMMUNITY_LINK_USAGE_KEY, LEGACY_COMMUNITY_COOKIE);
    return { date: localDateKey(), count: Math.max(primary.count, legacyCommunity.count) };
  }
  function saveDailyUsage(value) {
    saveUsage(DAILY_USAGE_KEY, DAILY_USAGE_COOKIE, value);
    saveUsage(LEGACY_COMMUNITY_LINK_USAGE_KEY, LEGACY_COMMUNITY_COOKIE, value);
  }

  function unlockEndOf(raw, now) {
    // Previous-version YYYY-MM-DD grants are never automatically extended.
    if (raw === localDateKey(new Date(now))) {
      const end = new Date(now);
      end.setHours(24, 0, 0, 0);
      return end.getTime();
    }
    if (!/^t7:\d{13}$/.test(raw || '')) return 0;
    const start = Number(raw.slice(3));
    return Number.isSafeInteger(start) && start <= now && now - start < SUPPORT_UNLOCK_MS
      ? start + SUPPORT_UNLOCK_MS : 0;
  }

  function supportUnlockUntil() {
    const now = Date.now();
    let fromLocal = '';
    try { fromLocal = localStorage.getItem(DAILY_UNLOCK_KEY) || ''; } catch (error) {}
    return Math.max(unlockEndOf(fromLocal, now), unlockEndOf(readCookie(DAILY_UNLOCK_COOKIE), now));
  }

  function isUnlockedToday() {
    return supportUnlockUntil() > Date.now();
  }

  function registerFreeDownload() {
    const usage = readDailyUsage();
    usage.count += 1;
    saveDailyUsage(usage);
    updateAccessIndicator();
  }

  function accessVisitorId(){try{return localStorage.getItem('aio_site_visitor_v1')||'';}catch(error){return '';}}
  function accessSafeTarget(item){if(!item)return '';if(item.label)return String(item.label).slice(0,180);try{return fileNameFromUrl(item.href||'');}catch(error){return '';}}
  function trackAccessActivity(eventType,item,extra={}){try{fetch('/api/access-activity',{method:'POST',credentials:'include',cache:'no-store',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({event:eventType,kind:extra.kind||'download',target:accessSafeTarget(item),method:extra.method||'',path:location.pathname,visitorId:accessVisitorId()})}).catch(()=>{});}catch(error){}}


  function createFundraiserRibbon() {
    const header = document.querySelector('.site-header');
    if (!header || header.querySelector('.fundraiser-ribbon')) return;

    const language = String(navigator.language || document.documentElement.lang || 'pl').toLowerCase();
    const polish = language.startsWith('pl');
    const copy = polish ? {
      badge: 'ZBIÓRKA CELOWA', title: 'Pomóż rozwijać AIO TunerHub',
      text: 'Wsparcie utrzymania strony, Społeczności AIO i darmowych projektów Enigma2.', button: 'Wesprzyj projekt'
    } : {
      badge: 'FUNDRAISING CAMPAIGN', title: 'Support AIO TunerHub',
      text: 'Help maintain the website, AIO Community and free Enigma2 projects.', button: 'Support the project'
    };

    const ribbon = document.createElement('aside');
    ribbon.className = 'fundraiser-ribbon';
    ribbon.setAttribute('aria-label', polish ? 'Zbiórka na rozwój AIO TunerHub' : 'AIO TunerHub fundraising campaign');
    ribbon.innerHTML = `
      <span class="fundraiser-ribbon-badge">${copy.badge}</span>
      <div class="fundraiser-ribbon-copy"><strong>${copy.title}</strong><span>${copy.text}</span></div>
      <a class="fundraiser-ribbon-link" href="support.html">${copy.button}</a>`;
    header.insertBefore(ribbon, header.firstChild);
  }

  function createAccessIndicator() {
    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const relevant = current === 'downloads.html' || /^(?:plugin-|app-)/.test(current) || ['systems.html','android-apps.html','windows-apps.html','channel-lists.html'].includes(current);
    if (!relevant) return;
    const main = document.querySelector('#main-content') || document.querySelector('main');
    if (!main || main.querySelector('.aio-access-indicator')) return;
    accessIndicator = document.createElement('aside');
    accessIndicator.className = 'aio-access-indicator';
    accessIndicator.setAttribute('aria-live', 'polite');
    main.insertBefore(accessIndicator, main.firstChild);
    updateAccessIndicator();
  }

  function freeResetLabel(info){const raw=info?.free_resets_at;const d=raw?new Date(raw):null;return d&&Number.isFinite(d.getTime())?new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d):'pierwszego dnia kolejnego miesiąca';}
  function updateAccessIndicator() {
    if(!accessIndicator)return;
    accountApi().then(info=>{
      if(!accessIndicator)return;
       if(!info.authenticated){
         accessIndicator.className='aio-access-indicator is-locked';
         accessIndicator.innerHTML='<span class="aio-access-dot">!</span><div><strong>Pobieranie tylko dla zalogowanych</strong><small>Rejestracja jest bezpłatna. Po zalogowaniu: 3 darmowe pobrania na miesiąc; limit odnawia się pierwszego dnia miesiąca, a po potwierdzonym wsparciu — 7 dni dodatkowego dostępu.</small></div><a href="community.html">Zaloguj się / Dołącz</a>';
      }else if(info.email_verified===false){
        accessIndicator.className='aio-access-indicator is-locked';
        accessIndicator.innerHTML='<span class="aio-access-dot">!</span><div><strong>Potwierdź e-mail</strong><small>Przed pobieraniem plików musisz potwierdzić adres e-mail konta AIO. Zaloguj się ponownie, aby wysłać link.</small></div><a href="community.html?email_verification=1">Potwierdź adres</a>';
      }else if(info.owner===true && info.unlimited===true && info.active===true){
        accessIndicator.className='aio-access-indicator is-unlocked';
        accessIndicator.innerHTML='<span class="aio-access-dot">★</span><div><strong>AIO — konto właściciela</strong><small>Stały, nielimitowany dostęp do pobierania. Standardowe limity pobierania nie dotyczą konta właściciela.</small></div><a href="konto.html">Moje konto</a>';
      }else if(info.restricted===true){
        accessIndicator.className='aio-access-indicator is-locked';
        accessIndicator.innerHTML='<span class="aio-access-dot">!</span><div><strong>Pobieranie wstrzymane</strong><small>Jeśli uważasz to za pomyłkę, skontaktuj się z nami przez Moje konto.</small></div><a href="konto.html">Moje konto</a>';
      }else if(info.vip && info.active){
        accessIndicator.className='aio-access-indicator is-unlocked';
        const until=new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(info.expires_at));
        accessIndicator.innerHTML='<span class="aio-access-dot">★</span><div><strong>AIO VIP — nielimitowane pobieranie</strong><small>VIP aktywny do '+until+'. Wszystkie pliki dostępne na stronie bez limitu pobrań.</small></div><a href="contact.html">Kontakt z administratorem</a>';
      }else if(info.active){
        accessIndicator.className='aio-access-indicator is-unlocked';
        const until=new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(info.expires_at));
        accessIndicator.innerHTML='<span class="aio-access-dot">✓</span><div><strong>Dostęp aktywny</strong><small>7 dni liczone od odblokowania. Ważność: '+until+'. Uprawnienie przypisane do konta.</small></div><a href="support.html">Wsparcie projektu</a>';
      }else if(info.free_remaining>0){
        accessIndicator.className='aio-access-indicator is-free';
        accessIndicator.innerHTML='<span class="aio-access-dot">'+info.free_remaining+'</span><div><strong>Dostępne pobrania</strong><small>Pozostało '+info.free_remaining+' z 3 darmowych pobrań; każdy kolejny zapis pliku zużywa limit.</small></div><a href="support.html">Zasady</a>';
      }else{
        accessIndicator.className='aio-access-indicator is-locked';
        accessIndicator.innerHTML='<span class="aio-access-dot">!</span><div><strong>Limit pobierania wykorzystany</strong><small>Kolejne 3 darmowe pobrania: '+freeResetLabel(info)+'. Każde ponowne pobranie też liczy się do limitu.</small></div><a href="support.html#wesprzyj-projekt">3 sposoby wsparcia</a>';
      }
    }).catch(()=>{accessIndicator.textContent='Nie można teraz sprawdzić dostępnych pobrań. Spróbuj ponownie później.';});
  }

  function createSupportModal() {
    if (document.querySelector('.support-gate-modal')) return;
    modal = document.createElement('div');
    modal.className = 'support-gate-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <div class="support-gate-backdrop" data-support-close></div>
      <section class="support-gate-dialog" role="dialog" aria-modal="true" aria-labelledby="support-gate-title" aria-describedby="support-gate-description">
        <button class="support-gate-x" type="button" aria-label="Zamknij" data-support-close>×</button>
        <div class="support-gate-icon" aria-hidden="true">♥</div>
        <p class="support-gate-eyebrow">WSPARCIE PROJEKTÓW AIO</p>
        <h2 id="support-gate-title">Pomóż rozwijać projekty dla Enigma2</h2>
        <p id="support-gate-description">Trzy pobrania są bezpłatne, a kolejny limit odnawia się pierwszego dnia miesiąca. Po potwierdzonym wsparciu kawą otrzymasz 7 dni dostępu przypisane do konta. Wsparcie pomaga rozwijać stronę oraz projekty AIO.</p>
        <div class="aio-access-v31-support-note" role="note" hidden>
          <strong>☕ DOWOLNA KWOTA WSPARCIA — TY DECYDUJESZ</strong>
          <span>Nie ma ustalonej kwoty. Wpłać tyle, ile chcesz i na ile Cię stać — tak, jak doceniasz moją pracę. Po zatwierdzeniu wpłaty otrzymasz 7 dni dodatkowych pobrań.</span>
        </div>
        <section class="aio-access-terms-v43" role="note" aria-label="Warunki dostępu po wsparciu">
          <strong>Ważne — wpłata nie odblokowuje plików automatycznie</strong>
          <ol>
            <li>Wybierz Revolut, BuyCoffee lub Ko-fi i dokonaj wpłaty.</li>
            <li>Wróć tutaj i zgłoś <b>metodę wpłaty oraz e-mail lub nazwę użyte przy wpłacie</b>.</li>
            <li>Administrator potwierdzi wpłatę i dopiero wtedy przyzna <b>7 dni dostępu</b>.</li>
          </ol>
          <p>Po weryfikacji i zatwierdzeniu wpłaty niezwłocznie odblokujemy dostęp. Po wysłaniu zgłoszenia możesz przyspieszyć kontakt, pisząc do administratora lub przez Messenger.</p>
        </section>
        <div class="support-gate-file" hidden><span>Wybrany plik:</span><strong class="support-gate-filename"></strong></div>
        <p class="support-gate-note">Wybierz metodę wpłaty. Po wsparciu wróć i prześlij dane do weryfikacji.</p>
        <div class="support-gate-methods" aria-label="Metody wsparcia">
          <button class="support-method support-method-revolut" type="button" data-access-method="revolut"><span>R</span><strong>Revolut</strong><small>Przejdź do płatności</small></button>
          <button class="support-method support-method-buycoffee" type="button" data-access-method="buycoffee"><span>☕</span><strong>BuyCoffee</strong><small>Zbiórka celowa</small></button>
          <button class="support-method support-method-kofi" type="button" data-access-method="kofi"><span>☕</span><strong>Ko-fi</strong><small>Wsparcie z zagranicy</small></button>
        </div>
        <p class="support-gate-status" aria-live="polite"></p>
        <div class="support-gate-actions">
          <button class="support-gate-continue" type="button">Kontynuuj</button>
          <button class="support-gate-cancel" type="button" data-support-close>Nie teraz</button>
        </div>
        <p class="support-gate-privacy">Wiadomość z metodą i identyfikatorem wpłaty zostanie zapisana w prywatnej kolejce administratora. Nie podawaj numeru karty, hasła ani danych logowania. Wsparcie pomaga utrzymywać stronę i darmowe projekty AIO.</p>
      </section>`;

    document.body.appendChild(modal);
    statusMessage = modal.querySelector('.support-gate-status');
    continueButton = modal.querySelector('.support-gate-continue');
    fileNameElement = modal.querySelector('.support-gate-filename');

    modal.querySelectorAll('[data-support-close]').forEach(element => element.addEventListener('click', closeSupportModal));
    modal.querySelectorAll('[data-access-method]').forEach(button => {
      button.addEventListener('click', () => {
        selectedMethod = button.dataset.accessMethod || '';
        trackAccessActivity('support_method_selected',pendingDownload,{kind:modalMode === 'community-link-limit'?'community':'download',method:selectedMethod});
        modal.querySelectorAll('[data-access-method]').forEach(item => item.classList.toggle('is-selected', item === button));
        statusMessage.textContent = `Wybrano ${methodLabel(selectedMethod)}. Po wpłacie podasz metodę i e-mail lub nazwę do ręcznej weryfikacji. Dostęp będzie aktywny dopiero po zatwierdzeniu przez administratora.`;
        continueButton.disabled = false;
        continueButton.textContent = 'Dalej — do wpłaty';
      });
    });
    continueButton.addEventListener('click', continueAfterPrompt);
    modal.addEventListener('keydown', trapModalKeyboard);
  }

  function methodLabel(method) {
    return ({ revolut: 'Revolut', buycoffee: 'BuyCoffee', kofi: 'Ko-fi' })[method] || 'wybrana metoda';
  }

/* AIO ACCESS KONTO 7D V2: login required; server-controlled grants and daily quota. */
  async function accountApi(body) {
    const options=body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{};
    const r=await fetch('/api/aio-account-access',{credentials:'include',cache:'no-store',...options});
    const d=await r.json().catch(()=>({error:'Błąd odczytu uprawnień.'}));
    if(!r.ok||d.ok===false){const e=new Error(d.error||'Nie udało się sprawdzić dostępu.');e.limit_reached=d.limit_reached===true||r.status===429;e.free_resets_at=d.free_resets_at||null;throw e;}
    return d;
  }
  function requireAccessLogin(){
    if(window.AIOCommunity&&typeof window.AIOCommunity.openAuth==='function')window.AIOCommunity.openAuth();
    else { window.alert('Pobieranie wymaga konta AIO. Zaloguj się lub zarejestruj w Społeczności AIO.');window.location.href='community.html'; }
  }
  /* AIO Access V4 — tylko zarejestrowani; komunikat przed pobraniem. */
  function guestDownloadDialog(item){
    document.getElementById('aio-guest-access-dialog')?.remove();
    const dlg=document.createElement('dialog');
    dlg.id='aio-guest-access-dialog';dlg.className='aio-guest-access-v31';
    dlg.setAttribute('aria-label','Zaloguj się, aby pobrać plik');
    const heading=document.createElement('h2');heading.textContent='Pobieranie tylko dla zalogowanych';
    const notice=document.createElement('div');notice.className='aio-access-v31-guest-note';
    const strong=document.createElement('strong');strong.textContent='Dołącz bezpłatnie do społeczności AIO TunerHub';
    const subtitle=document.createElement('span');subtitle.textContent='Zarejestruj się lub zaloguj, aby pobierać pliki i korzystać z projektów Enigma2.';
    notice.append(strong,subtitle);
    const file=document.createElement('p');file.textContent=item?.label?'Wybrany plik: '+String(item.label).slice(0,110):'Wybrany materiał AIO';
    const rules=document.createElement('p');
    rules.textContent='Po zalogowaniu masz 3 darmowe pobrania na miesiąc. Limit odnawia się pierwszego dnia każdego miesiąca. Dalsze pobrania przez 7 dni są dostępne po zatwierdzeniu wpłaty przez administratora. Każde zgłoszenie trafia do kolejki; możesz też poprosić o szybszą weryfikację. Wsparcie pomaga utrzymywać stronę i bezpłatne projekty AIO. Dostęp przypisujemy do konta.';
    rules.style.lineHeight='1.6';
    const buttons=document.createElement('div');buttons.className='aio-access-v31-buttons';
    const join=document.createElement('button');join.type='button';join.className='is-primary';join.textContent='Zaloguj się / Załóż konto';
    join.addEventListener('click',()=>{dlg.close();requireAccessLogin();});
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Nie teraz';cancel.addEventListener('click',()=>dlg.close());
    buttons.append(join,cancel);dlg.append(heading,notice,file,rules,buttons);
    document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();
  }
  async function memberWelcome(){
    const access=await accountApi().catch(()=>null);
    const owner=access?.owner===true && access?.unlimited===true && access?.active===true;
    document.getElementById('aio-member-welcome-v4')?.remove();
    const panel=document.createElement('aside');panel.id='aio-member-welcome-v4';
    panel.setAttribute('role','status');panel.style.cssText='position:fixed;z-index:99999;bottom:20px;right:20px;width:min(92vw,410px);padding:18px;background:#103b48;color:#f1fcff;border:1px solid #56c9d2;border-radius:13px;box-shadow:0 15px 40px #0008;line-height:1.5';
    const title=document.createElement('strong');title.textContent=owner?'Witaj właścicielu AIO! Pobieranie bez limitu.':'Witaj w AIO! Twoje pobieranie jest aktywne.';title.style.display='block';
    const copy=document.createElement('p');copy.textContent=owner?'Konto właściciela ma stały dostęp do wszystkich chronionych plików AIO. Pobrania nie zużywają limitu FREE i nie wymagają aktywnego VIP-a.':'Masz 3 bezpłatne pobrania; limit odnawia się pierwszego dnia każdego miesiąca. Po potwierdzonym wsparciu kawą otrzymasz 7 dni dostępu przypisane do konta. Dziękujemy za pomoc w rozwijaniu projektów AIO.';
    const close=document.createElement('button');close.type='button';close.textContent='Rozumiem';close.style.cssText='padding:8px 14px;background:#077986;border:0;color:white;border-radius:7px;cursor:pointer';
    close.addEventListener('click',()=>panel.remove());panel.append(title,copy,close);document.body.append(panel);
  }

function showAioRestriction(message){
    let box=document.getElementById('aio-v2-restriction-contact');
    if(!box){box=document.createElement('aside');box.id='aio-v2-restriction-contact';
      box.setAttribute('role','alert');box.className='asj-user-warning';
      box.style.cssText='margin:16px auto;padding:15px 20px;border:2px solid #d7a75b;border-radius:10px;background:#3e321d;color:#ffecc5;max-width:850px;';
      (document.querySelector('main')||document.body).prepend(box);
    }
    box.replaceChildren();
    const text=document.createElement('p');text.textContent=message||'Pobieranie jest czasowo wstrzymane.';
    const link=document.createElement('a');link.href='/contact.html?topic=account-security';
    link.textContent='Skontaktuj się z administratorem →';link.style.cssText='display:inline-block;background:#b9f3ff;color:#063342;padding:9px 12px;border-radius:8px;font-weight:800;text-decoration:none;';
    box.append(text,link);box.scrollIntoView({behavior:'smooth',block:'center'});
  }
  /* AIO_DOWNLOAD_PROMPT_V1: local handoff is not a debit. The actual GET remains authoritative. */
  function externalUnavailableDialog(item,info){
    if(document.getElementById('aio-external-unavailable'))return;
    const dlg=document.createElement('dialog');dlg.id='aio-external-unavailable';dlg.className='aio-guest-access-v31';dlg.setAttribute('aria-label','Pobieranie z zewnętrznego hostingu');
    dlg.style.cssText='width:min(92vw,480px);max-width:92vw;box-sizing:border-box;background:rgb(var(--orbit-p4-panel, 16 46 59));color:#effaff;border:1px solid rgb(var(--orbit-p4-line-strong, 91 157 167));border-radius:16px;padding:22px';
    const h=document.createElement('h2');const paidProvider=info.paid_file_provider||(info.megawrzuta_paid_only?'Megawrzuta':info.mediafire_paid_only?'MediaFire':'');h.textContent=paidProvider?'Dostęp 7D / VIP':'Pobieranie – konto FREE';
    const p=document.createElement('p');p.textContent=info.error||'Ten hosting nie obsługuje kontrolowanego transferu. Nie naliczono pobrania.';
    const a=document.createElement('a');a.textContent='Sprawdź dostęp 7D / VIP';a.href='/support.html#wesprzyj-projekt';a.style.cssText='display:block;background:#78e1d3;color:#082832;padding:12px;border-radius:8px;text-align:center;font-weight:700;text-decoration:none';
    const contact=document.createElement('a');contact.href='/contact.html';contact.textContent='Poproś o kopię pliku w AIO';contact.style.cssText='display:block;margin:12px 0;color:#91e9df';
    const close=document.createElement('button');close.type='button';close.textContent='Anuluj';close.addEventListener('click',()=>dlg.close());
    dlg.addEventListener('close',()=>dlg.remove());dlg.append(h,p,a);if(!paidProvider)dlg.append(contact);dlg.append(close);document.body.append(dlg);try{dlg.showModal();}catch(e){dlg.remove();alert(p.textContent);}
  }

  async function confirmLocalFreeDownload(item,info){
    if(info.kind!=='local'&&info.kind!=='managed_external')return true;
    const access=await accountApi();
    if(!access.authenticated){guestDownloadDialog(item);return false;}
    if(access.restricted||access.review_pending&&!access.active){showAioRestriction(access.restriction_message);return false;}
    if(access.email_verified===false){alert('Potwierdź adres e-mail konta AIO przed pobraniem pliku.');return false;}
    if(access.active===true||access.owner===true)return true;
    const response=await fetch('/api/aio-download-speed?personal=1',{credentials:'include',cache:'no-store'});
    const config=await response.json();
    if(!response.ok||!config.ok)throw Error('Nie można odczytać prędkości pobierania.');
    if(config.enabled!==true)return true;
    if(Number(access.free_remaining)<=0){openSupportModal(item,'limit',{free_resets_at:access.free_resets_at});return false;}
    const unlimited=config.unlimited===true&&config.kbps===null;
    const speed=unlimited?null:Number(config.kbps);
    if(!unlimited&&(!Number.isInteger(speed)||speed<5||speed>10000))throw Error('Nieprawidłowa konfiguracja prędkości.');
    if(document.getElementById('aio-free-speed-dialog'))return false;
    // Resolve only once: opening the dialog, closing it, or visiting support never issues a GET.
    return new Promise(resolve=>{
      const dlg=document.createElement('dialog');dlg.id='aio-free-speed-dialog';dlg.className='aio-guest-access-v31';
      dlg.setAttribute('aria-labelledby','aio-free-speed-title');
      dlg.style.cssText='width:min(92vw,480px);max-width:92vw;box-sizing:border-box;background:rgb(var(--orbit-p4-panel, 16 46 59));color:#effaff;border:1px solid rgb(var(--orbit-p4-line-strong, 91 157 167));border-radius:16px;padding:22px;box-shadow:0 20px 70px #0009';
      const make=(tag,copy)=>{const e=document.createElement(tag);e.textContent=copy;return e;};
      const h=make('h2',unlimited?'Pobieranie – konto FREE':'Wolne pobieranie');h.id='aio-free-speed-title';h.style.margin='0 0 12px';
      const file=make('p','Plik: '+String(item.label||fileNameFromUrl(item.href)).slice(0,160));file.style.overflowWrap='anywhere';
      const detail=make('p',(unlimited?'Pełna dostępna prędkość. ':config.individual?'Indywidualne warunki pobierania. ':'Pobieranie z ograniczoną prędkością. ')+'Pozostałe darmowe pobrania: '+Number(access.free_remaining)+' z 3.');
      const offer=make('p',unlimited?'Opcjonalnie: dostęp bez limitu liczby pobrań.':'Opcjonalnie: szybsze pobieranie bez limitu liczby plików.');offer.style.cssText='margin:8px 0 0;font-size:.9rem;color:#c4dbe3';
      const terms=make('p','Dostęp po potwierdzeniu wpłaty. VIP: minimum 30 zł.');terms.style.cssText='margin:0;font-size:.82rem;color:#b1c9d2';
      const buttons=document.createElement('div');buttons.style.cssText='display:flex;flex-direction:column;gap:10px;margin-top:18px';
      const style='padding:12px 14px;border:1px solid #5b9da7;border-radius:9px;font:inherit;font-weight:700;cursor:pointer;text-align:center;text-decoration:none;';
      const coffee='https://buycoffee.to/pawelpawelek/rozwoj-strony-aio-iptv-pl-i-darmowych-projektow-enigma2';
      const upgrade=make('a','7 dni – nielimitowane pobieranie');upgrade.href=coffee;upgrade.setAttribute('data-aio-purpose-direct','1');upgrade.style.cssText=style+'background:#143c4a;color:#effaff';
      const vip=make('a','VIP 30 dni – nielimitowane pobieranie');vip.href=coffee;vip.setAttribute('data-aio-purpose-direct','1');vip.style.cssText=style+'background:#143c4a;color:#effaff';
      const go=make('button',unlimited?'POBIERZ':'WOLNE POBIERANIE – POBIERZ');go.type='button';go.style.cssText=style+'background:#6547a4;color:#fff;border-color:#9679d7;padding:18px 14px;font-size:1.04rem';
      const cancel=make('button','Anuluj');cancel.type='button';cancel.style.cssText=style+'background:transparent;color:#effaff';
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;dlg.close();dlg.remove();resolve(value);};
      go.addEventListener('click',()=>finish(true));cancel.addEventListener('click',()=>finish(false));
      const choosePaid=(e,purpose)=>{e.preventDefault();finish(false);if(typeof globalThis.AIOSupportStartPaid==='function'){globalThis.AIOSupportStartPaid('buycoffee',purpose);}else{location.assign('/support.html#wesprzyj-projekt');}};
      upgrade.addEventListener('click',e=>choosePaid(e,'access7'));
      vip.addEventListener('click',e=>choosePaid(e,'vip30'));
      dlg.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
      dlg.addEventListener('close',()=>{if(!settled){settled=true;dlg.remove();resolve(false);}});
      buttons.append(go,offer,upgrade,vip,terms,cancel);dlg.append(h,file,detail,buttons);
      document.body.append(dlg);try{dlg.showModal();}catch(e){dlg.remove();resolve(false);}
    });
  }

 async function accountDownload(item,kind){
    // All catalog download buttons enter the same server-authorized handoff.
    // /pliki/ delivery itself is charged only on successful GET (200/206).
    try{
      const res=await fetch('/api/aio-link-handoff',{
        method:'POST',credentials:'include',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({source:'catalog',href:new URL(item.href,location.href).href})
      });
      const info=await res.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!res.ok||!info.ok){
        if(info.login_required){guestDownloadDialog(item);return;}
        if(info.email_verification_required){
          alert('Potwierdź e-mail konta AIO przed pobraniem pliku.');
          window.AIOCommunity?.openAuth?.('Potwierdź e-mail, aby korzystać z pobierania.');return;
        }
        if(info.external_unavailable){externalUnavailableDialog(item,info);return;}
        if(info.restricted){showAioRestriction(info.error);return;}
        if(info.limit_reached){trackAccessActivity('limit_reached',item,{kind});openSupportModal(item,'limit',{free_resets_at:info.free_resets_at});return;}
        throw new Error(info.error||'HTTP '+res.status);
      }
      if(info.kind==='external')trackAccessActivity('free_access',item,{kind,source:'catalog'});
      if(!await confirmLocalFreeDownload(item,info))return;
      openDownloadTarget({...item,href:info.href});
      if(info.kind==='external')updateAccessIndicator();
    }catch(e){console.error('AIO unified catalog link',e);alert('Nie udało się otworzyć pobierania. Spróbuj ponownie lub skontaktuj się z nami.');}
  }

  // Do not synthesize a click after fetch(). On mobile/embedded browsers
  // navigation at that point no longer has the visitor's gesture.
  function showPostLinkDialog({id,heading,description,href,label,trigger,guest=false}) {
    const url=new URL(href,location.href);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Nieprawidłowy adres linku.');
    for(const existing of ['aio-post-link-ready','aio-post-link-support'])document.getElementById(existing)?.remove();
    const dialog=document.createElement('dialog');
    dialog.id=id;
    dialog.className='aio-guest-access-v31';
    dialog.setAttribute('aria-labelledby',id+'-title');
    dialog.style.cssText='width:min(92vw,460px);max-width:92vw;box-sizing:border-box;background:#102e3b;color:#effaff;border:1px solid #5b9da7;border-radius:16px;padding:22px;box-shadow:0 20px 70px #0009';
    const title=document.createElement('h2');
    title.id=id+'-title';
    title.textContent=heading;
    const note=document.createElement('p');
    note.textContent=description;
    const anchor=document.createElement('a');
    anchor.className='button primary';
    anchor.href=url.href;
    anchor.target='_blank';
    anchor.rel=url.origin===location.origin?'noopener':'noopener noreferrer';
    anchor.dataset.supportBypass='true';
    anchor.textContent=label;
    const close=document.createElement('button');
    close.type='button';
    close.className='button';
    close.textContent='Wróć do posta';
    close.style.margin='0.5rem';
    const dispose=()=>{dialog.remove();if(trigger?.isConnected)trigger.focus();};
    const dismiss=()=>dialog.open&&typeof dialog.close==='function'?dialog.close():dispose();
    close.addEventListener('click',dismiss);
    dialog.addEventListener('close',dispose,{once:true});
    dialog.append(title,note,anchor);
    if(guest){
      const login=document.createElement('button');
      login.type='button';
      login.className='button';
      login.textContent='Mam dostęp, zaloguj mnie';
      login.addEventListener('click',()=>{
        dialog.remove();
        if(window.AIOCommunity?.openAuth)window.AIOCommunity.openAuth('Zaloguj się do konta z aktywnym VIP lub dostępem 7 dni.');
        else location.assign('/community');
      });
      dialog.append(login);
    }
    dialog.append(close);
    if(typeof dialog.showModal==='function'){
      document.body.append(dialog);
      try{dialog.showModal();anchor.focus();return;}catch(_){dialog.remove();}
    }
    // A native, user-clickable link still works in clients without dialog support.
    dialog.setAttribute('open','');
    if(trigger?.isConnected)trigger.insertAdjacentElement('afterend',dialog);
    else document.body.append(dialog);
    anchor.focus();
  }

  function showAuthorizedPostLink(href,trigger) {
    showPostLinkDialog({id:'aio-post-link-ready',heading:'Link gotowy do otwarcia',
      description:'Otwórz link w nowej karcie. Ten post pozostanie otwarty.',
      href,label:'Otwórz w nowej karcie ↗',trigger});
  }

  function showPostSupportOptions(trigger,guest=false) {
    showPostLinkDialog({id:'aio-post-link-support',heading:'Wymagany VIP lub dostęp 7 dni',
      description:'Aby otworzyć link z posta, wybierz na stronie wsparcia dostęp na 7 dni lub VIP. Dostęp włączymy po potwierdzeniu wpłaty. Sama darowizna nie odblokowuje linków.',
      href:'/support#wesprzyj-projekt',label:'Zobacz opcje wsparcia ↗',trigger,guest});
  }

  // AIO Access V5: post links are checked against published D1 text on the server.
  // Editorial links do not use the download quota. Actual /pliki/ GET is metered
  // by Cloudflare; an external download-link handoff is metered by this API.
  async function accountPostLink(item){
    try{
      const fromChat=Boolean(item.chatId);
      const res=await fetch(fromChat?'/api/aio-link-handoff':'/api/aio-post-link',{
        method:'POST',credentials:'include',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify(fromChat
          ?{source:'chat',message_id:item.chatId,href:item.href}
          :{post_id:item.postId,comment_id:item.commentId||'',href:item.href,link_index:item.linkIndex})
      });
      const info=await res.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!res.ok||!info.ok){
        if(!fromChat&&(info.post_paid_only||info.login_required)){
          showPostSupportOptions(item.trigger,Boolean(info.login_required));return;
        }
        if(info.login_required){guestDownloadDialog(item);return;}
        if(info.email_verification_required){
          alert('Potwierdź adres e-mail konta AIO przed pobraniem pliku.');
          window.AIOCommunity?.openAuth?.('Potwierdź e-mail, aby pobierać pliki.');return;
        }
        if(info.external_unavailable){externalUnavailableDialog(item,info);return;}
        if(info.restricted){showAioRestriction(info.error);return;}
        if(info.limit_reached){openSupportModal(item,'community-link-limit');return;}
        throw new Error(info.error||'HTTP '+res.status);
      }
      if(!fromChat){showAuthorizedPostLink(info.href,item.trigger);return;}
      if(info.kind==='external')trackAccessActivity('free_access',item,{kind:'community',source:'post'});
      if(!await confirmLocalFreeDownload(item,info))return;
      openDownloadTarget({...item,href:info.href});
      if(info.kind==='external')updateAccessIndicator();
    }catch(err){console.error('AIO V5 post link',err);alert('Nie udało się otworzyć wybranego pliku. Spróbuj ponownie lub skontaktuj się z nami.');}
  }
  function handleCommunityLinkAccess(item) {
    if(!item||(!item.href&&!Number.isInteger(item.linkIndex)))return false;
    if(item.postId||item.chatId){void accountPostLink(item);return true;}
    // Community comments and other links: only explicit files are metered.
    // A generic website, article or project landing page must remain free.
    const probe=document.createElement('a');
    if(!isDownloadHref(probe,item.href)){openDownloadTarget(item);return true;}
    void accountDownload(item,'community');
    return true;
  }

  function interceptCommunityLink(event) {
    const anchor = event.target.closest && event.target.closest('a.community-link');
    if (!anchor || anchor.closest('[data-chat-messages]') || !isCommunityContentLink(anchor)) return;

    event.preventDefault(); event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();

    handleCommunityLinkAccess({
      href: anchor.href,
      target: anchor.getAttribute('target') || '_blank',
      download: '',
      label: getCommunityLinkLabel(anchor)
    });
  }

  function isCommunityContentLink(anchor) {
    if (!anchor || !anchor.classList.contains('community-link')) return false;
    if (anchor.closest('[data-chat-messages]') || anchor.dataset.supportBypass === 'true' || anchor.closest('.support-gate-modal')) return false;
    const rawHref = (anchor.getAttribute('href') || '').trim();
    if (!rawHref || /^(?:#|javascript:|mailto:|tel:)/i.test(rawHref)) return false;
    try { const url = new URL(rawHref, window.location.href); if (SUPPORT_HOSTS.test(url.hostname)) return false; }
    catch (error) { return false; }
    return true;
  }

  function getCommunityLinkLabel(anchor) {
    const rawText = (anchor.textContent || '').replace(/\s+/g, ' ').trim();
    if (rawText && rawText.length <= 100) return rawText;
    try { const url = new URL(anchor.href, window.location.href); return safeDecode(url.hostname + url.pathname).slice(0, 100); }
    catch (error) { return 'Link ze Społeczności AIO'; }
  }

  function interceptDownload(event) {
    const anchor=event.target.closest && event.target.closest('a');
    if(!anchor || anchor.classList.contains('community-link') || !isDownloadLink(anchor))return;
    const href=getDownloadHref(anchor);if(!href)return;
    const item={href,target:anchor.getAttribute('target')||'',download:anchor.getAttribute('download')||'',label:getDownloadLabel(anchor)};
    event.preventDefault();event.stopPropagation();
    if(typeof event.stopImmediatePropagation==='function')event.stopImmediatePropagation();
    void accountDownload(item,'download');
  }

  function isDownloadLink(anchor) {
    if (!anchor) return false;
    return isDownloadHref(anchor, getDownloadHref(anchor));
  }

  function isDownloadHref(anchor, rawHref) {
    if (!anchor || anchor.closest('[data-chat-messages]') || anchor.dataset.supportBypass === 'true' || anchor.closest('.support-gate-modal')) return false;
    rawHref = String(rawHref || '').trim();
    if (!rawHref || /^(?:#|javascript:|mailto:|tel:)/i.test(rawHref)) return false;

    let url;
    try { url = new URL(rawHref, window.location.href); } catch (error) { return false; }
    // AIO_PUBLIC_PANEL_V1: do not turn the public official IPK into an AIO Access login prompt.
    if(url.origin===window.location.origin && (url.pathname==='/api/aio-panel-ipk'||
      /^\/pliki\/enigma2-plugin-extensions-panelaio_[0-9][0-9a-z.+-]*_all\.ipk$/i.test(url.pathname) &&
      !/hds|satelit|test|beta|rc/i.test(url.pathname)))return false;
    if (SUPPORT_HOSTS.test(url.hostname)) return false;

    const full = `${url.pathname}${url.search}${url.hash}`;
    const decoded = safeDecode(full).toLowerCase();
    const text = `${anchor.textContent || ''} ${anchor.getAttribute('aria-label') || ''} ${anchor.className || ''}`.toLowerCase();

    if (IMAGE_EXTENSIONS.test(decoded)) return false;
    if (anchor.hasAttribute('download')) return true;
    if (DOWNLOAD_EXTENSIONS.test(decoded)) return true;
    if (/controller=attachment|id_attachment=|\/releases\/download\/|\/downloads?\/|[?&](?:download|attachment)=/i.test(decoded)) return true;
    if (/multi-click\.pl$/i.test(url.hostname) && /attachment|id_attachment/i.test(decoded)) return true;
    if (/raw\.githubusercontent\.com$/i.test(url.hostname) && /\.(?:sh|ipk|apk|zip|json)(?:$|[?#])/i.test(decoded)) return true;

    const isInternalHtml = url.origin === window.location.origin && /\.html(?:$|[?#])/i.test(decoded);
    if (isInternalHtml) return false;

    const pointsToFiles = /(?:^|\/)pliki\//i.test(decoded) || /(?:^|\/)archives?\//i.test(decoded);
    if(pointsToFiles) return true;

    const looksLikeDownloadButton = /\b(?:pobierz|pobieranie|download|ściągnij|instaluj|plik\s+ipk|plik\s+apk|wersja\s+x64|wersja\s+x86)\b/i.test(text);
    return looksLikeDownloadButton && !isInternalHtml;
  }

  /* AIO STABILNOSC V2: prefer release identity over button text "Pobierz ↗". */
  function getDownloadLabel(anchor) {
    const normalized=value=>String(value||'').replace(/\s+/g,' ').trim().slice(0,140);
    // Explicit accessible label in homepage cards: "Pobierz: AIO Panel".
    const aria=normalized(anchor.getAttribute('aria-label'));
    const ariaMatch=aria.match(/^(?:pobierz|download|ściągnij)\s*[:–—-]\s*(.+)$/i);
    if(ariaMatch && ariaMatch[1] && !/^(?:plik|pobierz|download)$/i.test(ariaMatch[1]))return ariaMatch[1];
    const scope=anchor.closest('[data-aio-title],.aio-v2-file-card,.download-card,.product-card,.plugin-card,.file-card,article');
    if(scope){
      const direct=normalized(scope.getAttribute('data-aio-title'));
      if(direct)return direct;
      const heading=scope.querySelector('h2,h3,h4');
      const title=normalized(heading?.textContent);
      if(title && !/^(?:pobierz|download|plik)$/i.test(title))return title;
    }
    const rawText=normalized(anchor.textContent);
    if(rawText && rawText.length<=90 && !/^(?:pobierz|ściągnij|download|otwórz|kliknij|instaluj|plik)(?:\s*[↗→↓»›.]*)?$/i.test(rawText))return rawText;
    return fileNameFromUrl(getDownloadHref(anchor));
  }

  function openSupportModal(download, mode, quotaInfo) {
    if (!modal) createSupportModal();
    if (mode === 'limit' || mode === 'community-link-limit') trackAccessActivity('access_gate_shown',download,{kind:mode === 'community-link-limit'?'community':'download'});
    pendingDownload = download;
    modalMode = mode || 'general';
    selectedMethod = '';
    previouslyFocused = document.activeElement;
    statusMessage.textContent = '';
    continueButton.classList.remove('is-thanks');
    modal.querySelectorAll('[data-access-method]').forEach(item => item.classList.remove('is-selected'));

    const title = modal.querySelector('#support-gate-title');
    const description = modal.querySelector('#support-gate-description');
    const note = modal.querySelector('.support-gate-note');
    const fileBox = modal.querySelector('.support-gate-file');
    const cancel = modal.querySelector('.support-gate-cancel');
    const methods = modal.querySelector('.support-gate-methods');
    const accountNotice = modal.querySelector('.aio-access-v31-support-note');
    if(accountNotice) accountNotice.hidden = !(modalMode === 'limit' || modalMode === 'community-link-limit');

    if (modalMode === 'community-link-limit' && download) {
      title.textContent = 'Wykorzystano 3 darmowe pobrania';
      description.textContent = 'Kolejne darmowe pobrania: '+freeResetLabel(quotaInfo)+'. Aby pobierać wcześniej, wybierz wsparcie na 7 dni lub VIP 30 dni (minimum 30 zł), a następnie zgłoś wpłatę do zatwierdzenia.';
      note.textContent = 'Wybierz metodę wsparcia dla tego linku.';
      fileBox.hidden = false; methods.hidden = false;
      fileBox.querySelector('span').textContent = 'Wybrany link:';
      fileNameElement.textContent = download.label || 'Link ze Społeczności AIO';
      cancel.textContent = 'Anuluj';
      continueButton.textContent = 'Wybierz metodę wsparcia'; continueButton.disabled = true;
    } else if (modalMode === 'limit' && download) {
      title.textContent = 'Wykorzystano 3 darmowe pobrania';
      description.textContent = 'Kolejne darmowe pobrania: '+freeResetLabel(quotaInfo)+'. Dodatkowy dostęp na 7 dni lub VIP 30 dni (minimum 30 zł) wymaga potwierdzenia wsparcia przez właściciela.';
      note.textContent = 'Wybierz metodę wsparcia dla tego pliku.';
      fileBox.hidden = false; methods.hidden = false;
      fileBox.querySelector('span').textContent = 'Wybrany plik:';
      fileNameElement.textContent = download.label && !/^(?:pobierz|download)(?:\s*[↗→↓»›.]*)?$/i.test(download.label.trim()) ? download.label : fileNameFromUrl(download.href);
      cancel.textContent = 'Anuluj';
      continueButton.textContent = 'Wybierz metodę wsparcia'; continueButton.disabled = true;
    } else {
      title.textContent = 'Jak działa AIO Access 2.1?';
      description.textContent = 'Trzy pobrania są bezpłatne; kolejne 3 zostaną udostępnione pierwszego dnia miesiąca. Wysokość wsparcia wybierasz sam. Po zatwierdzeniu wpłaty uzyskasz 7 dni dodatkowych pobrań.';
      note.textContent = 'Samo odwiedzenie strony płatności nie potwierdza wsparcia. Do czasu automatycznego połączenia z operatorem płatności wpłaty weryfikuje administrator.';
      fileBox.hidden = true; methods.hidden = true;
      fileNameElement.textContent = '';
      cancel.textContent = 'Zamknij';
      continueButton.textContent = 'Rozumiem'; continueButton.disabled = false;
    }

    if((modalMode==='limit'||modalMode==='community-link-limit')){
      let link=modal.querySelector('[data-monthly-support-link]');
      if(!link){link=document.createElement('a');link.dataset.monthlySupportLink='';link.href='/support.html#wesprzyj-projekt';link.textContent='Zobacz 3 sposoby wsparcia: BuyCoffee, Ko-fi, Revolut';link.style.cssText='display:block;margin:12px 0;color:#9defff;font-weight:800;text-decoration:underline';description.insertAdjacentElement('afterend',link);}
      link.hidden=false;
      if(!quotaInfo?.free_resets_at)void accountApi().then(state=>{if(modal?.classList.contains('is-open')&&description)description.textContent='Kolejne darmowe pobrania: '+freeResetLabel(state)+'. Wcześniejszy dostęp: wsparcie na 7 dni albo VIP 30 dni (minimum 30 zł), po zatwierdzeniu wpłaty.';}).catch(()=>{});
    }else{const link=modal.querySelector('[data-monthly-support-link]');if(link)link.hidden=true;}
    modal.classList.add('is-open'); modal.setAttribute('aria-hidden', 'false'); document.body.classList.add('support-gate-open');
    window.setTimeout(() => (methods.hidden ? continueButton : modal.querySelector('[data-access-method]'))?.focus(), 30);
  }

  function closeSupportModal() {
    if (!modal) return;
    modal.classList.remove('is-open'); modal.setAttribute('aria-hidden', 'true'); document.body.classList.remove('support-gate-open');
    pendingDownload = null; modalMode = 'general'; selectedMethod = '';
    if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
  }

  function continueAfterPrompt() {
    if (modalMode !== 'limit' && modalMode !== 'community-link-limit') { closeSupportModal(); return; }
    if (!selectedMethod || !pendingDownload) { statusMessage.textContent = 'Wybierz jedną z metod wsparcia.'; return; }
    startAccessFlow(selectedMethod, pendingDownload, modalMode);
  }

  async function startAccessFlow(method, item, mode) {
    let issued;
    try{issued=await accountApi({action:'start',method});}
    catch(e){statusMessage.textContent='Zaloguj się, aby rozpocząć wsparcie: '+e.message;return;}
    const token=randomToken();
    const flow={v:21,token,serverFlowId:issued.flow_id,method,
      kind:mode==='community-link-limit'?'community':'download',
      href:item.href,target:item.target||'',download:item.download||'',label:item.label||'',
      createdAt:Date.now(),expiresAt:Date.now()+FLOW_TTL_MS,
      returnUrl:location.href,day:localDateKey()};
    try{sessionStorage.setItem(FLOW_PREFIX+token,JSON.stringify(flow));}
    catch(e){statusMessage.textContent='Przeglądarka blokuje pamięć sesji.';return;}
    location.href=`access.html?flow=${encodeURIComponent(token)}&method=${encodeURIComponent(method)}`;
  }

  function randomToken() {
    const bytes = new Uint8Array(18);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function trapModalKeyboard(event) {
    if (event.key === 'Escape') { event.preventDefault(); closeSupportModal(); return; }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(modal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(element => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function fileNameFromUrl(href) {
    try { const path = new URL(href, window.location.href).pathname; return safeDecode(path.split('/').pop() || 'Wybrany plik'); }
    catch (error) { return 'Wybrany plik'; }
  }
  function safeDecode(value) { try { return decodeURIComponent(value); } catch (error) { return value; } }

  // Publiczny, niesekretny opis konfiguracji dla access.html.
  window.AIO_ACCESS_V21 = { SUPPORT_LINKS, FLOW_PREFIX, DAILY_UNLOCK_KEY, DAILY_UNLOCK_COOKIE, openCommunityLink: handleCommunityLinkAccess };
}());


/* AIO Site Stats loader V1 */
(function(){
  if(window.__AIO_SITE_STATS_LOADER_V1__)return;
  window.__AIO_SITE_STATS_LOADER_V1__=true;
  const statsAllowed=()=>{
    try {const obj=JSON.parse(localStorage.getItem('aio_privacy_stats_consent_v1')||'null');
      return !!(obj && obj.value==='yes' && Number(obj.until)>Date.now());}catch(_){return false;}
  };
  const load=()=>{
    if(!statsAllowed())return;
    if(document.querySelector('script[data-aio-site-stats-loader]'))return;
    const css=document.createElement('link');
    css.rel='stylesheet';css.href='/assets/css/aio-site-stats.css?v=20261008-stats1';css.setAttribute('data-aio-site-stats-loader','');document.head.appendChild(css);
    const js=document.createElement('script');
    js.src='/assets/js/aio-site-stats.js?v=20261012-rodo1';js.defer=true;js.setAttribute('data-aio-site-stats-loader','');document.head.appendChild(js);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});
  else load();
  window.addEventListener('aio-privacy-choice-changed',load);
})();


/* AIO Privacy Choices 2026-10-12: optional statistics, no forced consent. */
(function () {
  'use strict';
  if (window.__aioPrivacyChoicesV1) return;
  window.__aioPrivacyChoicesV1=true;
  const KEY='aio_privacy_stats_consent_v1';
  const VISITOR_KEY='aio_site_visitor_v1';
  const MAX_AGE=180*86400000;
  function readChoice(){
    try {
      const obj=JSON.parse(localStorage.getItem(KEY)||'null');
      if(obj && ['yes','no'].includes(obj.value) && Number(obj.until)>Date.now()) return obj.value;
    } catch (_) {}
    return '';
  }
  function revokeVisitor(){
    try { localStorage.removeItem(VISITOR_KEY); } catch(_) {}
  }
  function setChoice(value){
    if(value!=='yes' && value!=='no') return;
    try{localStorage.setItem(KEY,JSON.stringify({value,until:Date.now()+MAX_AGE}));}catch(_){}
    if(value==='no') revokeVisitor();
    const ui=document.querySelector('[data-aio-privacy-choice-banner]');
    if(ui) ui.remove();
    updateStatus();
    window.dispatchEvent(new Event('aio-privacy-choice-changed'));
  }
  function updateStatus(){
    const status=document.querySelector('#aio-consent-status');
    if(status){
      const choice=readChoice();
      status.textContent=choice==='yes'?'Statystyki: włączone — możesz wycofać zgodę.':choice==='no'?'Statystyki: wyłączone.':'Statystyki: brak decyzji (domyślnie wyłączone).';
    }
  }
  function init(){
    // Light legal styling and universal links; no change to the existing main navigation.
    if(!document.querySelector('link[href*="aio-legal.css"]')){
      const css=document.createElement('link');css.rel='stylesheet';
      css.href='assets/css/aio-legal.css?v=20261012-rodo1';document.head.appendChild(css);
    }
    const footer=document.querySelector('footer.site-footer');
    if(footer && !footer.querySelector('.aio-legal-mini')){
      const nav=document.createElement('div');nav.className='aio-legal-mini';
      nav.setAttribute('aria-label','Informacje prawne');
      [['Prywatność i RODO','privacy-community.html'],['Cookies','cookies.html'],['Twoje prawa','rodo-rights.html']]
        .forEach(item=>{const a=document.createElement('a');a.href=item[1];a.textContent=item[0];nav.appendChild(a)});
      footer.appendChild(nav);
    }
    // Shared entrypoint: cookie policy buttons are simple native controls.
    document.querySelectorAll('[data-aio-consent-choice]').forEach(button=>{
      button.addEventListener('click',()=>setChoice(button.getAttribute('data-aio-consent-choice')==='accept'?'yes':'no'));
    });
    document.querySelectorAll('[data-aio-disable-translation]').forEach(button=>{
      button.addEventListener('click',()=>{
        try{
          localStorage.removeItem('aio_privacy_translate_yes_v1');
          localStorage.setItem('aio_lang','pl');
        }catch(_){}
        if(typeof window.AIOSetLanguage==='function')window.AIOSetLanguage('pl');
        else location.reload();
      });
    });
    updateStatus();
    if(!document.querySelector('.site-header') || readChoice()) return;
    const banner=document.createElement('aside');
    banner.className='aio-privacy-choice';
    banner.setAttribute('data-aio-privacy-choice-banner','');
    banner.setAttribute('aria-label','Dobrowolny wybór statystyk odwiedzin');
    const copy=document.createElement('div');
    const title=document.createElement('strong');
    title.textContent='Prywatność na AIO TunerHub';
    const desc=document.createElement('p');
    desc.append('Czy możemy zapisywać anonimowo prezentowane statystyki wizyt z identyfikatorem przeglądarki? Bez zgody nie prowadzimy tych pomiarów. ');
    const link=document.createElement('a');link.href='cookies.html';link.textContent='Szczegóły i ustawienia';
    desc.appendChild(link);copy.append(title,desc);
    const actions=document.createElement('div');actions.className='aio-privacy-choice-actions';
    const reject=document.createElement('button');reject.type='button';reject.dataset.aioChoice='reject';reject.textContent='Bez statystyk';
    const accept=document.createElement('button');accept.type='button';accept.dataset.aioChoice='accept';accept.textContent='Zgadzam się';
    reject.addEventListener('click',()=>setChoice('no'));
    accept.addEventListener('click',()=>setChoice('yes'));
    actions.append(reject,accept);banner.append(copy,actions);
    document.querySelector('.site-header').insertAdjacentElement('afterend',banner);
  }
  window.AIOPrivacy={readChoice,setChoice};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();

/* AIO Support Purpose V1 — single shared intent step on support links and AIO Access modal. */
(()=>{if(typeof document==='undefined')return;const s=document.createElement('script');s.src='/assets/js/aio-support-purpose-v1.js?v=20261127-slow-dialog-v1';s.defer=true;s.dataset.aioSupportPurpose='v1';document.head.append(s);})();
