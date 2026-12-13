/* Atlas AIO. Public destinations are curated; only explicitly pinned page keys are stored. */
(() => {
  'use strict';

  const groups = [
    {
      id: 'tuner', title: 'Odbiornik',
      pages: [
        ['smart-tuner', 'Smart Tuner', 'dobór model odbiornik Python'],
        ['systems', 'Systemy Enigma2', 'image OpenATV OpenPLi'],
        ['systems-multiclick', 'Systemy Multi-Click', 'gotowe obrazy Zgemma Octagon Ustym'],
        ['compatibility', 'Zgodność oprogramowania', 'kompatybilność wersja tunera'],
        ['remote-simulator', 'Symulator pilota', 'przyciski sterowanie'],
        ['guide-instalacja-image', 'Instalacja image', 'wgranie flash systemu USB']
      ],
      route: 'Przygotuj system do instalacji',
      steps: [['smart-tuner', 'Dobierz oprogramowanie'], ['systems', 'Wybierz system'], ['guide-instalacja-image', 'Otwórz instrukcję instalacji']]
    },
    {
      id: 'files', title: 'Pliki',
      pages: [
        ['downloads', 'Centrum pobierania', 'katalog pliki pobierz IPK DEB APK ZIP'],
        ['channel-lists', 'Listy kanałów', 'bukiety Hot Bird Astra Vhannibal AIO Team'],
        ['aio-list-editor', 'Edytor list Enigma2', 'edytuj bukiet ZIP'],
        ['plugins', 'Wtyczki', 'plugin IPK DEB Enigma2'],
        ['android-apps', 'Aplikacje Android', 'telefon APK tablet'],
        ['windows-apps', 'Programy Windows', 'CamBridge PL komputer']
      ],
      route: 'Przygotuj własną listę kanałów',
      steps: [['channel-lists', 'Przejrzyj listy'], ['aio-list-editor', 'Dostosuj bukiety'], ['channel-lists#po-instalacji', 'Sprawdź listę po wgraniu']]
    },
    {
      id: 'projects', title: 'Projekty',
      pages: [
        ['projects-aio', 'Projekty AIO', 'katalog zespół AIO Team'],
        ['plugin-aio-panel', 'AIO Panel', 'pakiety picony dodatki'],
        ['plugin-opencamview', 'OpenCamView', 'kamery RTSP ONVIF PiP'],
        ['plugin-iptv-dream', 'IPTV Dream', 'M3U Xtream telewizja'],
        ['plugin-simple-iptv-epg', 'SimpleIPTV EPG', 'przewodnik program picony'],
        ['skin-aiohd-next', 'AIOHD NEXT', 'skórka skin FHD'],
        ['project-status', 'Status projektów', 'stan utrzymanie rozwój'],
        ['updates', 'Historia wydań', 'wersja aktualizacje']
      ],
      route: 'Uruchom wtyczkę AIO',
      steps: [['projects-aio', 'Wybierz projekt'], ['compatibility', 'Sprawdź zgodność'], ['downloads', 'Znajdź pakiet']]
    },
    {
      id: 'radio', title: 'Radiokomunikacja',
      pages: [['aio-hub-radio', 'AIO HUB Radio — poza Enigma2', 'UV98 RT-880 radiotelefon firmware nasłuch']],
      route: 'Poznaj firmware radiotelefonu',
      steps: [['aio-hub-radio', 'Sprawdź model i zgodność'], ['aio-hub-radio#pobieranie', 'Przeczytaj instrukcję instalacji']]
    },
    {
      id: 'help', title: 'Warsztat',
      pages: [
        ['guides', 'Poradniki', 'wiedza instrukcje pomoc PDF'],
        ['guide-system-openatv', 'OpenATV — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-openpli', 'OpenPLi — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-egami', 'EGAMI — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-openvix', 'OpenViX — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-openbh', 'OpenBH — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-vti', 'VTi — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-pure2', 'PurE2 — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['guide-system-dreamos', 'DreamOS — instalacja i konfiguracja', 'image system pakiety flash backup EPG'],
        ['start-here', 'Zacznij tutaj', 'pierwsze kroki początek'],
        ['start-here#plan-tunera', 'Mój plan tunera', 'konfiguracja postęp instalacja serwis'],
        ['start-here#generator-pakietu', 'Generator polecenia IPK / DEB', 'opkg dpkg SSH instalacja'],
        ['my-tuner', 'Mój tuner', 'profil model system aktualizacje'],
        ['connect', 'AIO Connect', 'moje tunery powiadomienia ankiety synchronizacja galeria zgodność'],
        ['errors', 'Baza błędów', 'przyczyna diagnoza pomoc komunikaty'],
        ['guide-diagnostyka-enigma2', 'Diagnostyka Enigma2', 'komendy objawy'],
        ['log-analyzer', 'Analizator logów', 'crashlog diagnoza błędów'],
        ['one-liner', 'One-Liner i FTP', 'IPK terminal komendy instalacja'],
        ['guide-terminal-openwebif', 'Terminal OpenWebif', 'polecenia SSH'],
        ['studio', 'Studio narzędzi', 'warsztat AIO'],
        ['qr-install', 'Generator QR', 'telefon link komenda kod']
      ],
      route: 'Zdiagnozuj błąd Enigma2',
      steps: [['errors', 'Znajdź komunikat'], ['log-analyzer', 'Sprawdź log'], ['report-error', 'Przygotuj zgłoszenie']]
    },
    {
      id: 'community', title: 'Społeczność',
      pages: [
        ['community', 'Społeczność AIO', 'forum tematy pytania odpowiedzi post'],
        ['latest-posts', 'Najnowsze posty', 'wpisy dyskusja'],
        ['community-chat', 'Czat AIO', 'rozmowa wiadomość'],
        ['community-rules', 'Zasady społeczności', 'regulamin publikowanie'],
        ['news', 'Aktualności', 'nowości serwis'],
        ['contact', 'Kontakt', 'napisz pomoc'],
        ['report-error', 'Zgłoś błąd', 'formularz raport usterka'],
        ['support', 'Wsparcie projektu', 'wesprzyj']
      ],
      route: 'Zadaj pytanie społeczności',
      steps: [['latest-posts', 'Przejrzyj ostatnie wpisy'], ['community-rules', 'Sprawdź zasady'], ['community', 'Otwórz społeczność']]
    }
  ];

  const storageKey = 'aio.orbit.pinned.v1';
  const pages = new Map();
  const byGroup = new Map(groups.map(group => [group.id, group]));
  function normalize(text) {
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').trim();
  }
  for (const group of groups) {
    for (const [key, title, words] of group.pages) {
      pages.set(key, {key, title, group, search: normalize([key, title, words, group.title].join(' '))});
    }
  }

  const pageKey = location.pathname.split('/').filter(Boolean).pop()?.replace(/\.html$/i, '') || 'index';
  const contextGroup = pages.get(pageKey)?.group.id ||
    (/^(?:plugin|skin|app)-/.test(pageKey) ? 'projects' :
      /^(?:guide|help)-/.test(pageKey) ? 'help' :
      /^(?:post|profile)$/.test(pageKey) ? 'community' : 'tuner');
  let selection = contextGroup;
  let pinned = [];
  let memoryOnly = false;
  let opener;
  let dialog;
  let ui;

  function readPins() {
    if (memoryOnly) return;
    try {
      const values = JSON.parse(localStorage.getItem(storageKey) || '[]');
      pinned = Array.isArray(values) ? [...new Set(values.filter(key => pages.has(key)))] : [];
    } catch { /* Pinned links stay usable in this tab when storage is disabled. */ }
  }

  function storePins() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(pinned));
      memoryOnly = false;
    } catch {
      memoryOnly = true;
    }
  }

  function make(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = 'ao-atlas-' + className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function hrefFor(target) {
    const [key, fragment] = target.split('#');
    return '/' + key + '.html' + (fragment ? '#' + fragment : '');
  }

  function createDialog() {
    dialog = make('dialog', 'dialog');
    dialog.id = 'ao-atlas-dialog';
    dialog.setAttribute('aria-labelledby', 'ao-atlas-title');
    dialog.innerHTML = `
      <div class="ao-atlas-shell">
        <header class="ao-atlas-header">
          <div class="ao-atlas-title-wrap">
            <span class="ao-atlas-emblem" aria-hidden="true"></span>
            <h2 class="ao-atlas-title" id="ao-atlas-title" tabindex="-1">Atlas AIO</h2>
          </div>
          <button type="button" class="ao-atlas-close" aria-label="Zamknij Atlas AIO" title="Zamknij"><span aria-hidden="true">×</span></button>
        </header>
        <div class="ao-atlas-layout">
          <div class="ao-atlas-index">
            <div class="ao-atlas-map" role="group" aria-label="Wybierz dział na mapie">
              <div class="ao-atlas-sky" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            </div>
            <button type="button" class="ao-atlas-pins" data-atlas-group="pins" aria-controls="ao-atlas-content">
              <span class="ao-atlas-star" aria-hidden="true">★</span> Moje skróty <span class="ao-atlas-count"></span>
            </button>
          </div>
          <div class="ao-atlas-panel">
            <div class="ao-atlas-search">
              <span class="ao-atlas-lens" aria-hidden="true"></span>
              <input class="ao-atlas-input" type="search" aria-label="Szukaj we wszystkich działach Atlasu AIO" placeholder="Szukaj działu lub narzędzia" autocomplete="off" spellcheck="false">
              <button type="button" class="ao-atlas-clear" aria-label="Wyczyść wyszukiwanie" hidden><span aria-hidden="true">×</span></button>
            </div>
            <div id="ao-atlas-content" class="ao-atlas-content">
              <h3 class="ao-atlas-heading"></h3>
              <div class="ao-atlas-journey" hidden></div>
              <ul class="ao-atlas-list"></ul>
              <p class="ao-atlas-empty" hidden></p>
            </div>
          </div>
        </div>
        <p class="ao-atlas-visually-hidden" role="status" aria-live="polite" aria-atomic="true"></p>
      </div>`;
    document.body.append(dialog);
    const get = name => dialog.querySelector('.ao-atlas-' + name);
    ui = {
      title: get('title'), map: get('map'), input: get('input'), clear: get('clear'),
      heading: get('heading'), route: get('journey'), list: get('list'), count: get('count'),
      empty: get('empty'), status: get('visually-hidden')
    };
    for (const group of groups) {
      const button = make('button', 'node', group.title);
      button.type = 'button';
      button.dataset.atlasGroup = group.id;
      button.setAttribute('aria-controls', 'ao-atlas-content');
      ui.map.append(button);
    }

    get('close').addEventListener('click', () => hide(true));
    ui.input.addEventListener('input', () => render(true));
    ui.clear.addEventListener('click', () => {
      ui.input.value = '';
      render(true);
      ui.input.focus();
    });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      hide(true);
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) hide(true);
        return;
      }
      const choice = event.target.closest('[data-atlas-group]');
      if (choice) {
        selection = choice.dataset.atlasGroup;
        ui.input.value = '';
        render(true);
        return;
      }
      const pin = event.target.closest('[data-atlas-pin]');
      if (pin) changePin(pin);
    });
    dialog.addEventListener('keydown', onKey);
  }

  function makeRoute(group) {
    const title = make('h4', 'route-title', group.route);
    const steps = make('ol', 'steps');
    group.steps.forEach(([target, label]) => {
      const item = make('li');
      const link = make('a', 'step', label);
      link.href = hrefFor(target);
      item.append(link);
      steps.append(item);
    });
    ui.route.replaceChildren(title, steps);
  }

  function setPinLabel(button, entry) {
    const active = pinned.includes(entry.key);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', 'Przypięcie skrótu „' + entry.title + '”');
    button.title = (active ? 'Odepnij' : 'Przypnij') + ' skrót „' + entry.title + '”';
    button.firstElementChild.textContent = active ? '★' : '☆';
  }

  function makeEntry(entry, showGroup) {
    const item = make('li', 'result');
    const link = make('a', 'link');
    link.href = hrefFor(entry.key);
    if (entry.key === pageKey) link.setAttribute('aria-current', 'page');
    link.append(make('span', 'link-title', entry.title));
    if (showGroup) link.append(make('span', 'link-group', entry.group.title));
    const pin = make('button', 'pin');
    pin.type = 'button';
    pin.dataset.atlasPin = entry.key;
    const glyph = make('span');
    glyph.setAttribute('aria-hidden', 'true');
    pin.append(glyph);
    setPinLabel(pin, entry);
    item.append(link, pin);
    return item;
  }

  function render(announce) {
    const query = normalize(ui.input.value);
    const group = byGroup.get(selection);
    const terms = query ? query.split(/\s+/) : [];
    const matches = query ? [...pages.values()].filter(page => terms.every(word => page.search.includes(word))) :
      group ? group.pages.map(([key]) => pages.get(key)) : pinned.map(key => pages.get(key));

    ui.clear.hidden = !ui.input.value;
    dialog.querySelectorAll('[data-atlas-group]').forEach(button => {
      button.setAttribute('aria-pressed', String(!query && button.dataset.atlasGroup === selection));
    });
    ui.count.textContent = String(pinned.length);
    ui.heading.textContent = query ? 'Wyniki wyszukiwania' : group ? group.title : 'Moje skróty';
    const hasRoute = !query && Boolean(group);
    ui.route.hidden = !hasRoute;
    if (hasRoute) makeRoute(group);
    ui.list.replaceChildren(...matches.map(entry => makeEntry(entry, !hasRoute)));
    ui.empty.hidden = matches.length > 0;
    ui.empty.textContent = query ? 'Brak pasujących działów. Spróbuj np. „EPG”, „listy” lub „pilot”.' :
      'Gwiazdka przy nazwie działu zapisuje go w tej przeglądarce.';
    if (announce) ui.status.textContent = ui.heading.textContent + '. Liczba wyników: ' + matches.length + '.';
  }

  function changePin(button) {
    const key = button.dataset.atlasPin;
    const wasPinned = pinned.includes(key);
    const index = pinned.indexOf(key);
    pinned = wasPinned ? pinned.filter(value => value !== key) : [...pinned, key];
    storePins();
    if (selection === 'pins' && !normalize(ui.input.value)) {
      render(false);
      const remaining = ui.list.querySelectorAll('[data-atlas-pin]');
      (remaining[Math.min(index, remaining.length - 1)] || ui.input).focus();
    } else {
      setPinLabel(button, pages.get(key));
      ui.count.textContent = String(pinned.length);
    }
    const change = wasPinned ? 'Usunięto ze skrótów: ' : 'Przypięto: ';
    ui.status.textContent = change + pages.get(key).title + '.' +
      (memoryOnly ? ' Pamięć przeglądarki jest niedostępna. Skróty działają w tej karcie do jej zamknięcia.' : '');
  }

  function hide(restoreFocus) {
    if (!dialog?.hasAttribute('open')) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    document.documentElement.classList.remove('ao-atlas-open');
    if (opener) {
      opener.setAttribute('aria-expanded', 'false');
      if (restoreFocus && opener.isConnected) opener.focus({preventScroll: true});
    }
    opener = null;
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      hide(true);
      return;
    }
    const globalSearch = ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') ||
      (event.key === '/' && event.target !== ui.input);
    if (globalSearch && document.querySelector('.site-search-trigger')) {
      hide(false);
      return; // Let the site's existing search handler receive its own shortcut.
    }
    if (event.key !== 'Tab') return;
    const targets = [...dialog.querySelectorAll('button,a[href],input')].filter(item => item.getClientRects().length);
    const first = targets[0];
    const last = targets[targets.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === ui.title)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function openFrom(button) {
    if (!dialog) createDialog();
    if (dialog.hasAttribute('open')) return;
    readPins();
    const requested = button.dataset.orbitOpen;
    if (byGroup.has(requested) || requested === 'pins') selection = requested;
    ui.input.value = '';
    ui.status.textContent = '';
    render(false);
    opener = button;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.setAttribute('aria-expanded', 'true');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else {
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('open', '');
    }
    document.documentElement.classList.add('ao-atlas-open');
    ui.title.focus({preventScroll: true});
    dialog.scrollTop = 0;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-orbit-open]');
    if (!button || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openFrom(button);
  });
  window.addEventListener('storage', event => {
    if ((event.key === storageKey || event.key === null) && dialog?.hasAttribute('open')) {
      readPins();
      const focusedPin = document.activeElement?.dataset.atlasPin;
      render(false);
      if (focusedPin) (ui.list.querySelector('[data-atlas-pin="' + focusedPin + '"]') || ui.input).focus();
    }
  });
  window.addEventListener('pagehide', () => hide(false));
})();
