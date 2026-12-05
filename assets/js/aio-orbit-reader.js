/* AIO TunerHub • reader controls for authored guides and command references. */
(() => {
  'use strict';

  const root = document.documentElement;
  const page = root.dataset.orbitPage || document.body?.dataset.orbitPage;
  if (root.dataset.orbitFamily !== 'guides' || !/^(?:guide|help)-[a-z0-9-]+$/.test(page || '')) return;

  function collectUnits(main) {
    const steps = [...main.querySelectorAll('section.module ol.steps-list > li')];
    if (steps.length) {
      return { kind: 'steps', units: steps.map((node, index) => ({
        node, text: node.textContent.trim(), label: 'Krok ' + (index + 1) + ' wykonany'
      })) };
    }
    const chapters = [...main.querySelectorAll('#spis-tresci a[href^="#"]')]
      .map(link => document.getElementById(link.hash.slice(1)))
      .filter(node => node && main.contains(node) && node.matches('section.module[id]'));
    if (chapters.length) {
      return { kind: 'chapters', units: [...new Set(chapters)].map(node => ({
        node, text: node.id, label: 'Przeczytany rozdział: ' + node.querySelector('h2').textContent.trim()
      })) };
    }
    const commands = [...main.querySelectorAll('section.module .command-grid > .command')]
      .filter(node => node.querySelector('strong') && node.querySelector('pre code'));
    return { kind: 'reference', units: commands.map(node => {
      const title = node.querySelector('strong').textContent.trim();
      return { node, text: title, label: 'Przeczytany opis: ' + title };
    }) };
  }

  const wording = {
    steps: {
      tip: 'Zaznaczaj kroki w trakcie pracy na tunerze.',
      count: 'Wykonane kroki', mark: 'Wykonano', next: 'Pierwszy niewykonany krok'
    },
    chapters: {
      tip: 'Zaznaczaj rozdziały po przeczytaniu.',
      count: 'Przeczytane rozdziały', mark: 'Przeczytano', next: 'Pierwszy nieprzeczytany rozdział'
    },
    reference: {
      tip: 'Zaznaczaj przeczytane opisy poleceń.',
      count: 'Przeczytane opisy', mark: 'Przeczytano', next: 'Pierwszy nieprzeczytany opis'
    }
  };

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function action(className, value) {
    const button = element('button', className, value);
    button.type = 'button';
    return button;
  }

  // A text edit invalidates just that mark. Reordering steps keeps matching marks attached.
  function fingerprint(value) {
    let hash = 2166136261;
    for (const char of value.replace(/\s+/gu, ' ').trim()) {
      hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function mount() {
    const main = document.querySelector('main');
    const hero = main?.querySelector('.hero-compact');
    if (!hero || main.querySelector('.ao-reader')) return;
    const { kind, units } = collectUnits(main);
    if (!units.length) return;
    const copy = wording[kind];
    const bar = element('section', 'ao-reader');
    bar.setAttribute('aria-label', 'Postęp w poradniku');
    const row = element('div', 'ao-reader-row');
    const toggle = action('ao-reader-toggle', 'Tryb przy tunerze');
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', 'false');
    const switchIcon = element('span', 'ao-reader-switch');
    switchIcon.setAttribute('aria-hidden', 'true');
    toggle.prepend(switchIcon);
    const tip = element('p', 'ao-reader-tip', copy.tip);
    const meter = element('progress', 'ao-reader-meter');
    meter.max = units.length;
    meter.value = 0;
    meter.setAttribute('aria-label', copy.count);
    const counter = element('output', 'ao-reader-count');
    counter.setAttribute('aria-live', 'polite');
    counter.setAttribute('aria-atomic', 'true');
    const progress = element('div', 'ao-reader-progress');
    progress.append(meter, counter);
    row.append(toggle, progress);

    const panel = element('div', 'ao-reader-panel');
    panel.id = 'ao-reader-options';
    toggle.setAttribute('aria-controls', panel.id);
    const jump = action('ao-reader-jump', copy.next);
    const reset = action('ao-reader-reset', 'Wyczyść postęp');
    const actions = element('div', 'ao-reader-actions');
    actions.append(jump, reset);
    const notice = element('p', 'ao-reader-notice');
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    panel.append(tip, actions, notice);
    panel.hidden = true;
    bar.append(row, panel);
    hero.after(bar);

    const prefix = 'aio:guide-marks:v1:' + page + ':';
    const resumeKey = 'aio:guide-resume:v1';
    const seen = new Map();
    const byKey = new Map();
    let storage;
    try { storage = window.localStorage; } catch { /* The in-page controls remain usable. */ }

    function readResume() {
      try { return JSON.parse(storage?.getItem(resumeKey) || 'null'); } catch { return null; }
    }

    function clearResume() {
      try {
        if (readResume()?.page === page) storage?.removeItem(resumeKey);
      } catch { /* Reader controls still work. */ }
    }

    function rememberNext(from = 0) {
      const next = units.slice(from).find(entry => !entry.input.checked) ||
        units.find(entry => !entry.input.checked);
      if (!next) {
        clearResume();
        return;
      }
      const title = hero.querySelector('h1,h2')?.textContent.trim() || document.title;
      try {
        storage?.setItem(resumeKey, JSON.stringify({ page, title, anchor: next.node.id }));
      } catch { /* Reader controls still work. */ }
    }

    function saveMark(unit) {
      try {
        if (!storage) throw new Error('Storage unavailable');
        if (unit.input.checked) storage.setItem(unit.key, '1');
        else storage.removeItem(unit.key);
      } catch {
        notice.textContent = 'W tej przeglądarce postęp jest dostępny tylko do zamknięcia strony.';
        notice.hidden = false;
      }
    }

    function render() {
      const count = units.reduce((sum, unit) => sum + Number(unit.input.checked), 0);
      meter.value = count;
      counter.textContent = copy.count + ' ' + count + ' / ' + units.length;
      progress.hidden = !main.classList.contains('ao-reader-running') && count === 0;
      reset.disabled = count === 0;
      jump.disabled = count === units.length;
      for (const unit of units) unit.node.toggleAttribute('data-ao-reader-done', unit.input.checked);
    }

    for (const unit of units) {
      const hash = fingerprint(unit.text);
      const occurrence = (seen.get(hash) || 0) + 1;
      seen.set(hash, occurrence);
      unit.key = prefix + hash + (occurrence > 1 ? '-' + occurrence : '');
      if (!unit.node.id) unit.node.id = 'ao-reader-' + unit.key.slice(prefix.length);
      const mark = element('label', 'ao-reader-check');
      const input = element('input');
      input.type = 'checkbox';
      input.setAttribute('aria-label', unit.label);
      try { input.checked = storage?.getItem(unit.key) === '1'; } catch { /* Empty when unavailable. */ }
      unit.input = input;
      unit.node.dataset.aoReaderUnit = kind;
      mark.hidden = true;
      mark.append(input, element('span', '', copy.mark));
      unit.node.append(mark);
      unit.mark = mark;
      byKey.set(unit.key, unit);
      input.addEventListener('change', () => {
        saveMark(unit);
        render();
        rememberNext(units.indexOf(unit));
      });
    }

    function setEnabled(enabled) {
      main.classList.toggle('ao-reader-running', enabled);
      toggle.setAttribute('aria-checked', String(enabled));
      panel.hidden = !enabled;
      for (const unit of units) unit.mark.hidden = !enabled;
      render();
    }

    toggle.addEventListener('click', () => {
      const enabled = !main.classList.contains('ao-reader-running');
      setEnabled(enabled);
      if (enabled) rememberNext(Math.max(0, units.findIndex(unit => '#' + unit.node.id === location.hash)));
    });
    jump.addEventListener('click', () => {
      const unit = units.find(entry => !entry.input.checked);
      if (!unit) return;
      // Land on the beginning of a long chapter, with its normal reading order available.
      const target = kind === 'chapters' ? unit.node.querySelector('h2') : unit.node;
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({preventScroll: true});
      target.scrollIntoView({block: 'start'});
      rememberNext();
    });
    reset.addEventListener('click', () => {
      for (const unit of units) {
        if (!unit.input.checked) continue;
        unit.input.checked = false;
        saveMark(unit);
      }
      clearResume();
      render();
      jump.focus();
    });
    window.addEventListener('storage', event => {
      if (event.storageArea !== storage) return;
      if (event.key === null) {
        for (const unit of units) unit.input.checked = false;
      } else {
        const unit = byKey.get(event.key);
        if (!unit) return;
        unit.input.checked = event.newValue === '1';
      }
      render();
    });
    const resume = readResume();
    const continued = resume?.page === page && location.hash === '#' + resume.anchor &&
      units.find(unit => unit.node.id === resume.anchor && !unit.input.checked);
    if (continued) {
      setEnabled(true);
      requestAnimationFrame(() => continued.node.scrollIntoView({block: 'start'}));
    } else render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
