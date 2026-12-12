(() => {
  'use strict';
  const region = document.querySelector('#najnowsze-wydania');
  if (!region) return;
  const list = region.querySelector('.aio-home-releases__list');
  const cards = [...list.children];
  const controls = region.querySelector('.aio-home-releases__controls');
  if (cards.length < 2 || !controls) return;
  const counter = controls.querySelector('.aio-home-releases__counter');
  const toggle = controls.querySelector('[data-release-toggle]');
  const live = region.querySelector('[role="status"]');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let playing = !reduced.matches;
  let hovered = false;
  let visible = !('IntersectionObserver' in window);
  let timer;

  function renderToggle() {
    toggle.setAttribute('aria-label', playing ? 'Wstrzymaj przewijanie' : 'Wznów przewijanie');
    toggle.querySelector('span').textContent = playing ? 'Ⅱ' : '▶';
  }

  function show(index, manual = false) {
    const next = (index + cards.length) % cards.length;
    cards.forEach((card, i) => {
      const active = i === next;
      card.toggleAttribute('inert', !active);
      if (active) {
        card.setAttribute('data-current', 'true');
        card.removeAttribute('aria-hidden');
      } else {
        card.removeAttribute('data-current');
        card.setAttribute('aria-hidden', 'true');
      }
    });
    current = next;
    counter.textContent = `${current + 1} / ${cards.length}`;
    if (manual) {
      live.textContent = `Wydanie ${current + 1} z ${cards.length}: ${cards[current].querySelector('h3').textContent}`;
    }
  }

  function queue() {
    window.clearTimeout(timer);
    if (!playing || hovered || !visible || document.hidden || list.contains(document.activeElement)) return;
    timer = window.setTimeout(() => {
      if (!document.hidden && !list.contains(document.activeElement)) show(current + 1);
      queue();
    }, 7000);
  }

  function move(delta) {
    playing = false;
    show(current + delta, true);
    renderToggle();
    queue();
  }

  controls.querySelector('[data-release-prev]').addEventListener('click', () => move(-1));
  controls.querySelector('[data-release-next]').addEventListener('click', () => move(1));
  toggle.addEventListener('click', () => {
    playing = !playing;
    renderToggle();
    queue();
  });
  // Hover on the content pauses reading; controls remain operable independently.
  list.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; queue(); } });
  list.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') { hovered = false; queue(); } });
  list.addEventListener('focusin', queue);
  list.addEventListener('focusout', () => window.setTimeout(queue, 0));
  document.addEventListener('visibilitychange', queue);
  const preferenceChanged = event => {
    if (event.matches) playing = false;
    renderToggle();
    queue();
  };
  if (typeof reduced.addEventListener === 'function') reduced.addEventListener('change', preferenceChanged);
  else if (typeof reduced.addListener === 'function') reduced.addListener(preferenceChanged);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      queue();
    }, { threshold: .35 }).observe(region);
  }
  show(0);
  renderToggle();
  controls.hidden = false;
  queue();
})();
