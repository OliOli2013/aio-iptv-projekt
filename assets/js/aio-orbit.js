/* Shared navigation chrome. Existing search, authentication and page modules own their controls. */
(() => {
  'use strict';
  const page = document.documentElement.dataset.orbitPage;
  const family = document.documentElement.dataset.orbitFamily;
  // Owner modules embedded in the desk have their own operational navigation.
  const embeddedOwner = family === 'owner' && window.self !== window.top;
  if (embeddedOwner) document.documentElement.dataset.orbitEmbedded = 'owner';
  const sections = {
    catalog: ['Pliki i systemy', '/downloads.html'], projects: ['Projekty AIO', '/projects-aio.html'],
    guides: ['Poradniki', '/guides.html'], community: ['Społeczność', '/community.html'],
    lab: ['Warsztat', '/studio.html'], account: ['Moje konto', '/konto.html'],
    owner: ['Strefa właściciela', '/konto.html'], service: ['Serwis', '/contact.html']
  };
  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  }
  function atlasLink(label, className, group = '') {
    const a = element('a', className);
    a.href = '/ecosystem.html';
    a.dataset.orbitOpen = group;
    a.setAttribute('aria-haspopup', 'dialog');
    const icon = element('i', 'ao-orbit-mark');
    icon.setAttribute('aria-hidden', 'true');
    a.append(icon, element('span', '', label));
    return a;
  }
  function addRail() {
    const nav = document.querySelector('.site-header .main-nav');
    if (!nav || nav.querySelector('.ao-rail-atlas')) return;
    nav.prepend(atlasLink('Atlas AIO', 'ao-rail-atlas'));
    const pins = atlasLink('Moje skróty', 'ao-rail-pins', 'pins');
    nav.append(pins);
  }
  function makeOutline(main) {
    if (!['catalog', 'projects', 'guides', 'lab', 'service'].includes(family) || !main) return null;
    const entries = Array.from(main.querySelectorAll('h2')).filter(heading => {
      return !heading.closest('[hidden], [aria-hidden="true"], form, dialog, details:not([open])') &&
        heading.getClientRects().length && heading.textContent.trim();
    });
    if (entries.length < 2) return null;
    const details = element('details', 'ao-outline');
    details.append(element('summary', '', 'Na tej stronie'));
    const links = element('nav', 'ao-outline-list');
    links.setAttribute('aria-label', 'Na tej stronie');
    entries.forEach((heading, index) => {
      let id = heading.id;
      if (!id) {
        id = 'ao-rozdzial-' + (index + 1);
        while (document.getElementById(id)) id += '-sekcja';
        heading.id = id;
      }
      const link = element('a', '', heading.textContent.trim());
      link.href = '#' + encodeURIComponent(id);
      link.addEventListener('click', () => {
        details.open = false;
        if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        heading.focus({preventScroll:true});
      });
      links.append(link);
    });
    details.append(links);
    details.addEventListener('keydown', event => {
      if (event.key === 'Escape' && details.open) {
        details.open = false;
        details.firstElementChild.focus();
        event.stopPropagation();
      }
    });
    document.addEventListener('click', event => { if (!details.contains(event.target)) details.open = false; });
    return details;
  }
  function addRouteBar() {
    const info = sections[family];
    if (!info || document.querySelector('.ao-routebar')) return;
    const main = document.querySelector('main');
    const host = main?.closest('.content-layout') || main || document.querySelector('.wrap, .oh-app, body > .head, body > h1');
    if (!host || embeddedOwner) return;
    // Never introduce an extra direct child into the two-column owner grid.
    const ownerMain = main && main.matches('.oh-main') && main.parentElement?.id === 'oh-app';
    const parentStyle = host.parentElement && getComputedStyle(host.parentElement);
    const parentIsColumns = parentStyle && (parentStyle.display.includes('grid') ||
      (parentStyle.display.includes('flex') && parentStyle.flexDirection.startsWith('row')));
    const mainStyle = main && getComputedStyle(main);
    const safeMain = mainStyle && (!mainStyle.display.includes('flex') || !mainStyle.flexDirection.startsWith('row'));
    // Optional wayfinding must not change the layout contract of a workspace.
    if (!ownerMain && parentIsColumns && !safeMain) return;
    const inside = !!ownerMain || !!parentIsColumns;
    const bar = element('div', inside ? 'ao-routebar ao-routebar-in-main' : 'ao-routebar');
    const trail = element('div', 'ao-trail');
    const existing = main?.querySelector(':scope > .aio-ia-breadcrumb, :scope > nav.breadcrumb, :scope > nav.portal-breadcrumbs');
    if (existing && !inside) {
      trail.append(existing);
    } else {
      const home = element('a', '', 'Start');
      home.href = '/index.html';
      const label = element(info[1] === '/' + page + '.html' || family === 'owner' ? 'span' : 'a', '', info[0]);
      if (label.tagName === 'A') label.href = info[1];
      const sep = element('span','ao-divider','/');
      sep.setAttribute('aria-hidden', 'true');
      trail.append(home, sep, label);
    }
    const actions = element('div', 'ao-route-actions');
    const outline = makeOutline(main);
    if (outline) actions.append(outline);
    actions.append(atlasLink('Atlas AIO', 'ao-context-atlas'));
    bar.append(trail, actions);
    if (inside) main.prepend(bar);
    else host.before(bar);
  }
  function enableMission() {
    const group = document.querySelector('[data-mission-controls]');
    if (!group) return;
    const tabs = Array.from(group.querySelectorAll('[role="tab"]'));
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
    if (panels.some(panel => !panel)) return;
    function select(index, focus) {
      tabs.forEach((tab, i) => {
        const selected = i === index;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[i].hidden = !selected;
      });
      if (focus) tabs[index].focus();
    }
    tabs.forEach((tab, i) => {
      panels[i].setAttribute('role','tabpanel');
      panels[i].setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', () => select(i, false));
      tab.addEventListener('keydown', event => {
        const next = {ArrowRight:(i+1)%tabs.length, ArrowLeft:(i+tabs.length-1)%tabs.length, Home:0, End:tabs.length-1}[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(next, true);
      });
    });
    group.hidden = false;
  }
  function addMobileNav() {
    if (embeddedOwner || family === 'owner' || document.documentElement.dataset.orbitShell !== 'portal' || !document.querySelector('.site-header') || document.querySelector('.aio-mobile-nav')) return;
    const nav=element('nav','aio-mobile-nav');
    nav.setAttribute('aria-label','Szybka nawigacja mobilna');
    nav.hidden=true;nav.style.display='none';
    const items=[
      ['Start','/index.html',['index'],'M3 10l9-7 9 7v11h-7v-7h-4v7H3z'],
      ['Plan','/start-here.html#plan-tunera',['start-here','my-tuner'],'M5 4h14v16H5z M8 8h8m-8 4h8m-8 4h5'],
      ['Pliki','/downloads.html',['downloads'],'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'],
      ['Wiedza','/guides.html',['guides'],'M12 6C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 2v15'],
      ['Konto','/konto.html',['konto'],'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z']
    ];
    for (const [label,href,keys,path] of items) {
      const link=element('a','',label);link.href=href;
      const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      for(const [key,val] of Object.entries({width:'24',height:'24',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))icon.setAttribute(key,val);
      for(const name of ['width','height','min-width','min-height','max-width','max-height'])icon.style.setProperty(name,'24px','important');
      icon.style.setProperty('flex','0 0 24px','important');
      const shape=document.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d',path);icon.append(shape);
      link.replaceChildren(icon,element('span','',label));
      if(keys.includes(page)||(label==='Wiedza'&&/^(guide|help)-/.test(page||'')))link.setAttribute('aria-current','page');
      nav.append(link);
    }
    document.body.append(nav);
    // Reserve the actual rendered dock height, including safe area and enlarged text.
    const measureDock=()=>{const h=nav.getBoundingClientRect().height;if(h>0&&matchMedia('(max-width:760px)').matches)document.body.style.setProperty('--aio-mobile-dock-clearance',Math.ceil(h+12)+'px');else document.body.style.removeProperty('--aio-mobile-dock-clearance');};
    const reveal=()=>{if(getComputedStyle(document.documentElement).getPropertyValue('--aio-command-css-ready').trim()!=='1')return;nav.hidden=false;nav.style.removeProperty('display');document.body.classList.add('aio-command-mobile');measureDock();};
    if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(measureDock);observer.observe(nav);}
    window.addEventListener('resize',measureDock,{passive:true});
    let sheet=document.querySelector('link[data-aio-command-css]');
    if(!sheet){sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/assets/css/aio-command-center-v1.css?v=20261213-dock-hotfix2';sheet.dataset.aioCommandCss='';}
    if(sheet.sheet){reveal();}
    else{sheet.addEventListener('load',reveal,{once:true});if(!sheet.isConnected)document.head.append(sheet);}
    // On a stylesheet error leave the extra nav hidden. Existing header navigation still works.
    // Do not toggle a fixed overlay merely because focus moves between controls.
    // Hide it only when a genuinely reduced visual viewport indicates a keyboard.
    const viewport=window.visualViewport;
    if(viewport){
      const updateKeyboard=()=>document.body.classList.toggle('aio-command-keyboard',
        matchMedia('(max-width:760px)').matches&&window.innerHeight-viewport.height>110&&
        document.activeElement?.matches('input,textarea,[contenteditable="true"]'));
      viewport.addEventListener('resize',updateKeyboard,{passive:true});
      document.addEventListener('focusin',updateKeyboard);
      document.addEventListener('focusout',()=>requestAnimationFrame(updateKeyboard));
      updateKeyboard();
    }
  }
  function mount() {
    if (!embeddedOwner) { addRail(); addRouteBar(); }
    enableMission();
    addMobileNav();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
