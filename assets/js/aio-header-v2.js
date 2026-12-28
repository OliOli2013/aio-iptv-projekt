(function(){
  'use strict';
  const d=document;
  const body=d.body;
  if(!body) return;
  body.classList.add('aio-header-v4');
  if(!d.querySelector('link[data-aio-visual-v2]')){
    const css=d.createElement('link');css.rel='stylesheet';css.href='/assets/css/aio-visual-v2.css?v=20261031-v2';
    css.setAttribute('data-aio-visual-v2','');d.head.appendChild(css);
  }

  const header=d.querySelector('.site-header');
  if(!header) return;

  /* Remove the two old rows responsible for the clutter visible in the phone screenshots. */
  d.querySelectorAll('.aio-header-shortcuts,.pro-utility-bar').forEach(el=>el.remove());
  header.querySelectorAll('.fundraiser-ribbon').forEach(el=>el.remove());

  /* Make the same top utility bar available on old subpages too. */
  let topbar=d.querySelector('.portal-topbar');
  if(!topbar){
    topbar=d.createElement('div');
    topbar.className='portal-topbar';
    topbar.innerHTML='<div class="portal-topbar-brand"><span class="portal-live-dot"></span><strong>AIO TunerHub</strong></div><div class="portal-topbar-links"><a href="news.html">Aktualności</a><a href="community.html">Społeczność</a><a href="support.html">Wsparcie projektu</a></div>';
    header.insertAdjacentElement('beforebegin',topbar);
  }

  /* Always-visible utility link, including legacy pages with prebuilt topbar. */
  const utilityLinks=topbar.querySelector('.portal-topbar-links');
  if(utilityLinks && !utilityLinks.querySelector('a.aio-topbar-account, a[href="konto.html"], a[href="/konto.html"], a[href="/konto"]')){
    const account=d.createElement('a');
    account.href='konto.html';
    account.className='aio-topbar-account';
    account.textContent='Moje konto';
    utilityLinks.insertBefore(account,utilityLinks.querySelector('a[href="support.html"]'));
  }

  if(utilityLinks){
    const account=utilityLinks.querySelector('a.aio-topbar-account, a[href="konto.html"], a[href="/konto.html"], a[href="/konto"]');
    if(account){account.classList.add('aio-topbar-account');account.href='/konto.html';}
  }

  /* Replace the plain "Enigma2 • Android • Windows • pomoc" text with useful links. */
  let brandTop=topbar.querySelector('.portal-topbar-brand');
  if(brandTop){
    Array.from(brandTop.childNodes).forEach(n=>{
      if(n.nodeType===3 && String(n.textContent||'').trim()) n.remove();
    });
    brandTop.querySelectorAll(':scope > span:not(.portal-live-dot)').forEach(el=>el.remove());
    if(!brandTop.querySelector('.aio-h4-platforms')){
      const links=d.createElement('span');
      links.className='aio-h4-platforms';
      links.innerHTML='<a href="systems.html">⚙ Enigma2</a><a href="android-apps.html">● Android</a><a href="windows-apps.html">▦ Windows</a><a href="guides.html">? pomoc</a>';
      brandTop.appendChild(links);
    }
  }

  /* Build one consistent primary navigation everywhere. */
  const d4page=(location.pathname.replace(/\/+$/, '').split('/').pop()||'index.html').toLowerCase();
  const d4public=/^(?:index|downloads|projects-aio|aio-hub-radio|smart-tuner|systems-multiclick|systems|plugins|channel-lists|guides|latest-posts|community|news|updates|android-apps|windows-apps|ecosystem|start-here|compatibility|errors|one-liner|project-status|studio|ai-chat|assistant|community-chat|post|pro|support|contact|report-error)(?:\.html)?$/.test(d4page)
    || /^(?:plugin|app|skin|guide|help)-[a-z0-9-]+(?:\.html)?$/.test(d4page);
  const moreGroups = [
    ['Oprogramowanie',
      '<a href="systems.html">Systemy Enigma2</a><a href="plugins.html">Wtyczki</a><a href="channel-lists.html">Listy kanałów</a>' +
      '<a href="downloads.html?category=Skórki">Skórki</a><a href="android-apps.html">Android</a><a href="windows-apps.html">Windows</a><a href="pro.html">Aplikacje PRO</a>'],
    ['Pomoc i narzędzia',
      '<a href="start-here.html">Zacznij tutaj</a><a href="start-here.html#plan-tunera">Mój plan tunera</a><a href="connect.html">AIO Connect</a><a href="guides.html#systemy-enigma2">Poradniki według systemu</a>' + (d4public ? '<a href="smart-tuner.html">Smart Tuner</a>' : '') +
      '<a href="compatibility.html">Zgodność</a><a href="errors.html">Baza błędów</a><a href="one-liner.html">One-Liner / FTP</a><a href="ai-chat.html">AI Chat</a>'],
    ['Serwis i kontakt',
      '<a href="updates.html">Historia wydań</a><a href="project-status.html">Status projektów</a>' +
      '<a class="aio-nav-latest-extra" href="latest-posts.html">Najnowsze Posty</a><a href="community-chat.html">Czat AIO</a><a href="report-error.html">Zgłoś błąd</a><a href="contact.html">Kontakt</a>']
  ];
  const moreLinks = moreGroups.map(([title, links]) => d4public
    ? '<div class="aio-menu-group" role="group" aria-label="'+title+'"><strong aria-hidden="true">'+title+'</strong>'+links+'</div>'
    : links).join('');
  let nav=header.querySelector('.main-nav,.site-nav,.aio-v2-main-nav');
  if(!nav){
    nav=d.createElement('nav');
    nav.className='main-nav';
    nav.setAttribute('aria-label','Główna nawigacja');
    header.appendChild(nav);
  }
  nav.classList.add('main-nav');
  nav.dataset.aioPrimary = '';
  if (!nav.id) nav.id = 'aio-primary-navigation';
  nav.innerHTML=''+
    '<a href="index.html">Start</a>'+
    '<a href="downloads.html">Pobieranie</a>'+
    '<a href="projects-aio.html">Projekty AIO</a>'+
    '<a href="aio-hub-radio.html" aria-label="Radiokomunikacja — AIO HUB Radio, poza Enigma2">Radiokomunikacja</a>'+
    '<a href="systems-multiclick.html" aria-label="Systemy Multi-Click — gotowe obrazy Enigma2">Multi-Click</a>'+
    '<a class="aio-nav-latest" href="latest-posts.html">Nowe posty</a>'+
    '<a href="guides.html">Poradniki</a>'+
    '<a class="nav-community" href="community.html">Społeczność</a>'+
    '<details class="nav-more"><summary aria-label="Więcej działów serwisu">Więcej</summary><div class="nav-more-menu">'+moreLinks+'</div></details>';

  const row=header.querySelector('.brand-row');
  if(!row) return;

  /* user-premium creates a tested site-search-trigger. Reuse it instead of showing two search buttons. */
  const legacyHomeSearch=row.querySelector('.aio-v2-search-trigger');
  const search=row.querySelector('.site-search-trigger') || legacyHomeSearch;
  if(search){
    if(legacyHomeSearch && legacyHomeSearch!==search) legacyHomeSearch.remove();
    search.classList.add('site-search-trigger');
    search.style.marginLeft='';
    search.innerHTML='<span class="aio-h4-search-icon" aria-hidden="true">⌕</span><span class="aio-h4-search-label">Szukaj w AIO TunerHub…</span><kbd>Ctrl K</kbd>';
    search.setAttribute('aria-label','Szukaj na AIO TunerHub');
    search.setAttribute('aria-haspopup','dialog');
  }

  /* Remove old secondary header buttons; support gets one clean premium CTA. */
  row.querySelectorAll('.header-download,.header-community').forEach(el=>el.remove());
  let support=row.querySelector('.aio-h4-support');
  if(!support){
    support=d.createElement('a');
    support.className='aio-h4-support';
    support.href='support.html';
    support.innerHTML='<span aria-hidden="true">♥</span><span>Wesprzyj projekt</span><b aria-hidden="true">›</b>';
    row.appendChild(support);
  }

  /* Put search between brand and support no matter what order older scripts used. */
  const brand=row.querySelector('.brand');
  if(brand && search) brand.insertAdjacentElement('afterend',search);
  if(search && support) search.insertAdjacentElement('afterend',support);

  /* One mobile menu button. */
  row.querySelectorAll('.aio-header-menu-toggle').forEach((el,i)=>{if(i>0)el.remove()});
  let toggle=row.querySelector('.aio-header-menu-toggle');
  if(!toggle){
    toggle=d.createElement('button');
    toggle.type='button';
    toggle.className='aio-header-menu-toggle';
    toggle.textContent='Menu';
    row.appendChild(toggle);
  }
  toggle.setAttribute('aria-expanded','false');
  toggle.setAttribute('aria-controls',nav.id);
  toggle.setAttribute('aria-label','Otwórz menu');

  const setMenu=open=>{
    header.classList.toggle('nav-open',open);
    nav.classList.toggle('open',open); /* required because legacy CSS uses .main-nav.open!important */
    toggle.setAttribute('aria-expanded',open?'true':'false');
    toggle.setAttribute('aria-label',open?'Zamknij menu':'Otwórz menu');
  };
  toggle.addEventListener('click',ev=>{
    ev.preventDefault();
    ev.stopPropagation();
    setMenu(!header.classList.contains('nav-open'));
  });

  /* AIO Design V4: disable V3's emoji/card injection, preserve V2 structural styles. */
  if(d4public){
    body.classList.add('aio-design-v4');
    if(!d.querySelector('link[data-aio-design-v4]')){
      const css=d.createElement('link');
      css.rel='stylesheet';
      css.href='/assets/css/aio-design-v4.css?v=20261031-v4';
      css.setAttribute('data-aio-design-v4','');
      d.head.appendChild(css);
    }
  }
  /* AIO NAV & HOME V2: shared presentation layer for public pages. */
  if(d4public && !d.querySelector('link[data-aio-navigation-home-v2]')){
    const css=d.createElement('link');css.rel='stylesheet';
    css.href='/assets/css/aio-navigation-home-v1.css?v=20261203-portal';
    css.setAttribute('data-aio-navigation-home-v2','');d.head.appendChild(css);
  }

  /* Active section. */
  const current=d4page.replace(/\.html$/,'')+'.html';
  let section=current;
  if(/^plugin-|^skin-/.test(current) || current==='plugins.html') section='projects-aio.html';
  else if(/^guide-|^help-/.test(current)) section='guides.html';
  else if(/^app-/.test(current)) section='projects-aio.html';
  else if(['systems.html','channel-lists.html','android-apps.html','windows-apps.html'].includes(current)) section='downloads.html';
  else if(current==='systems-multiclick.html') section='systems-multiclick.html';
  else if(current==='post.html') section='latest-posts.html';
  else if(['community-chat.html','profile.html'].includes(current)) section='community.html';
  const more = nav.querySelector('.nav-more');
  const query = new URLSearchParams(location.search);
  const currentInMore = Array.from(more.querySelectorAll('a:not(.aio-nav-latest-extra)')).find(a => {
    const url = new URL(a.href);
    return url.pathname.split('/').pop() === current &&
      Array.from(url.searchParams).every(([key, value]) => query.get(key) === value);
  });
  if (currentInMore) currentInMore.setAttribute('aria-current', 'page');
  nav.querySelectorAll(':scope > a[href]').forEach(a=>{
    const href=(a.getAttribute('href')||'').split('?')[0].toLowerCase();
    a.classList.toggle('is-active',href===section);
    if(href===section && !currentInMore) a.setAttribute('aria-current',href===current?'page':'location');
  });

  nav.querySelectorAll(':scope > a[href]').forEach(a=>a.addEventListener('click',()=>setMenu(false)));

  const updateScroll=()=>header.classList.toggle('is-scrolled',window.scrollY>8);
  updateScroll();
  window.addEventListener('scroll',updateScroll,{passive:true});

  d.addEventListener('click',ev=>{
    const details=header.querySelector('details.nav-more[open]');
    if(details && !details.contains(ev.target)) details.removeAttribute('open');
    if(window.innerWidth<=760 && header.classList.contains('nav-open') && !header.contains(ev.target)) setMenu(false);
  });
  d.addEventListener('keydown',ev=>{
    if(ev.key!=='Escape') return;
    const focusInHeader=header.contains(d.activeElement);
    if(more.open){
      more.open=false;
      if(focusInHeader) more.querySelector('summary').focus();
    }else if(header.classList.contains('nav-open')){
      setMenu(false);
      if(focusInHeader) toggle.focus();
    }
  });
  window.addEventListener('resize',()=>{if(window.innerWidth>760)setMenu(false)});

  // Progressive installation: let the browser create the icon, never cache private pages.
  function offerApp() {
    const {orbitFamily, orbitPage} = d.documentElement.dataset;
    if (typeof HTMLDialogElement === 'undefined' || window.self !== window.top || !d.querySelector('link[rel="manifest"]') ||
        ['account','owner'].includes(orbitFamily) || orbitPage === '404' ||
        d.querySelector('.aio-install-bar')) return;
    if (!d.querySelector('link[rel="apple-touch-icon"]')) {
      const touch = d.createElement('link');
      touch.rel = 'apple-touch-icon';
      touch.href = '/apple-touch-icon.png';
      d.head.append(touch);
    }
    const standalone = matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
    const inApp = () => navigator.standalone || standalone.matches;
    if (inApp()) return;

    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(navigator.userAgent);
    const compact = ios || android;
    const bar = d.createElement('div');
    bar.setAttribute('role','region');
    bar.setAttribute('aria-label','Aplikacja AIO TunerHub');
    bar.className = 'aio-install-bar';
    bar.innerHTML = '<img src="/android-chrome-192x192.png" width="46" height="46" alt="">' +
      '<div class="aio-install-copy"><strong>AIO TunerHub na ' +
      (compact ? 'ekranie głównym' : 'pulpicie') + '</strong>' +
      '<span>Otwieraj serwis prosto z ikony, w osobnym oknie.</span></div>' +
      '<button type="button" class="aio-install-primary">Jak zainstalować?</button>' +
      '<button type="button" class="aio-install-dismiss" aria-label="Ukryj zaproszenie na 30 dni" title="Ukryj na 30 dni">×</button>';
    const action = bar.querySelector('.aio-install-primary');
    const entry = d.createElement('button');
    entry.type = 'button';
    entry.className = 'aio-install-menu';
    entry.textContent = 'Zainstaluj AIO TunerHub';
    more.querySelector('.nav-more-menu').prepend(entry);

    const key = 'aio:install-offer:v1';
    let state = '', request = null, busy = false, guide;
    try { state = localStorage.getItem(key) || ''; } catch {}
    function remember(value) {
      state = value;
      try {
        if (value) localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      } catch {} // Dismissal still works on this page with storage disabled.
      render();
    }
    function render() {
      const installed = state === 'installed';
      bar.hidden = inApp() || installed || Number(state) > Date.now();
      entry.hidden = !!inApp();
      entry.textContent = installed ? 'Ikona aplikacji AIO' : 'Zainstaluj AIO TunerHub';
      action.textContent = request ? 'Zainstaluj' : 'Jak zainstalować?';
      action.disabled = entry.disabled = busy;
      if (guide) guide.querySelector('.aio-install-primary').hidden = !request;
    }
    function later() { remember(String(Date.now() + 30 * 86400000)); }

    function instructions() {
      if (!guide) {
        const steps = ios ? [
          'Otwórz tę stronę w Safari i stuknij Udostępnij (kwadrat ze strzałką).',
          'Wybierz „Dodaj do ekranu głównego” lub „Do ekranu początkowego”.',
          'Jeśli widzisz „Otwórz jako aplikację www”, włącz tę opcję. Stuknij „Dodaj”.'
        ] : android ? [
          'Otwórz stronę w Chrome i dotknij menu ⋮.',
          'Wybierz „Zainstaluj aplikację” lub „Dodaj do ekranu głównego”. W niektórych wersjach opcja nazywa się „Zainstaluj i utwórz skrót”.',
          'Wybierz „Zainstaluj” i potwierdź. Jeśli brakuje ikony na ekranie, przeciągnij ją z listy aplikacji.'
        ] : [
          'Otwórz AIO TunerHub w Chrome lub Edge. Kliknij ikonę instalacji po prawej stronie paska adresu.',
          'Potwierdź instalację. Jeśli widzisz opcję utworzenia skrótu na pulpicie, zaznacz ją.',
          'Brak ikony w Chrome? Otwórz chrome://apps, kliknij prawym przyciskiem AIO TunerHub i wybierz „Utwórz skrót”.'
        ];
        guide = d.createElement('dialog');
        guide.className = 'aio-install-guide';
        guide.setAttribute('aria-labelledby','aio-install-title');
        guide.innerHTML = '<div class="aio-install-head"><img src="/android-chrome-192x192.png" width="46" height="46" alt="">' +
          '<strong id="aio-install-title">AIO TunerHub · ' + (ios ? 'iPhone / iPad' : android ? 'Android' : 'komputer') +
          '</strong><button class="aio-install-close" type="button" aria-label="Zamknij instrukcję">×</button></div>' +
          '<ol></ol><p></p><button class="aio-install-primary" type="button">Zainstaluj</button>';
        for (const step of steps) {
          const item = d.createElement('li');
          item.textContent = step;
          guide.querySelector('ol').append(item);
        }
        guide.querySelector('p').textContent = (compact ?
          'Jeśli jesteś w aplikacji Facebook lub Messenger, otwórz stronę w przeglądarce. ' :
          'Na Macu w Safari wybierz Plik → Dodaj do Docka. ') + 'Do korzystania z serwisu potrzebujesz internetu.';
        guide.querySelector('.aio-install-primary').addEventListener('click', install);
        guide.querySelector('.aio-install-close').addEventListener('click', () => guide.close());
        body.append(guide);
      }
      render();
      if (!guide.open) guide.showModal();
    }

    async function install() {
      if (busy || inApp()) return;
      if (!request) { instructions(); return; }
      // A prompt is single-use and must start synchronously in the click handler.
      const current = request;
      request = null;
      busy = true;
      if (guide?.open) guide.close();
      render();
      try {
        const result = await current.prompt();
        const choice = result?.outcome ? result : await current.userChoice;
        if (state !== 'installed' && (choice?.outcome === 'dismissed' || choice?.outcome === 'accepted')) later();
        else if (!choice && state !== 'installed') instructions();
      } catch {
        if (state !== 'installed') instructions();
      } finally {
        busy = false;
        render();
      }
    }

    window.addEventListener('beforeinstallprompt', event => {
      if (inApp() || typeof event.prompt !== 'function') return;
      event.preventDefault();
      request = event;
      if (state === 'installed') remember(''); // eligible again after uninstall
      else render();
    });
    window.addEventListener('appinstalled', () => {
      request = null;
      if (guide?.open) guide.close();
      remember('installed');
      if (inApp() || d.querySelector('.aio-install-done')) return;
      // The OS decides whether the launcher is also pinned to the desktop.
      const notice = d.createElement('div');
      notice.className = 'aio-install-done';
      const note = d.createElement('span');
      note.setAttribute('role','status');
      const close = d.createElement('button');
      close.type = 'button';
      close.textContent = 'OK';
      close.addEventListener('click', () => notice.remove());
      notice.append(note, close);
      header.after(notice);
      note.textContent = 'Zainstalowano AIO TunerHub. ' + (compact ?
        'Jeśli ikony nie ma na ekranie głównym, poszukaj jej na liście aplikacji.' :
        'Jeśli brakuje ikony na pulpicie, wybierz Więcej → Ikona aplikacji AIO.');
    });
    standalone.addEventListener?.('change', render);
    window.addEventListener('storage', event => {
      if (event.key === key || event.key === null) { state = event.newValue || ''; render(); }
    });
    bar.querySelector('.aio-install-dismiss').addEventListener('click', later);
    action.addEventListener('click', install);
    entry.addEventListener('click', () => {
      more.open = false;
      setMenu(false);
      (window.innerWidth <= 760 ? toggle : more.querySelector('summary')).focus({preventScroll:true});
      install();
    });
    render();
    header.after(bar);
  }
  offerApp();

})();

/* AIO OWNER MESSAGES V1 AUTOLOAD — badge is enabled site-wide on pages with AIO header. */
(()=>{'use strict';
  if(window.__aioOwnerMessagesBadgeLoaderV1)return;
  window.__aioOwnerMessagesBadgeLoaderV1=true;
  const js=document.createElement('script');
  js.src='/assets/js/aio-owner-messages-badge-v1.js?v=20261204-orbit-complete-v3';
  js.async=false;
  document.head.append(js);
})();

/* AIO OWNER BELL HEADER V1 AUTOLOAD */
(()=>{'use strict';
  if(window.__aioOwnerBellHeaderLoaderV1)return;
  window.__aioOwnerBellHeaderLoaderV1=true;
  const script=document.createElement('script');
  script.src='/assets/js/aio-owner-bell-v1.js?v=20261211-audit-review';
  script.async=false;
  document.head.append(script);
})();
