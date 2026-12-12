(() => {
  'use strict';
  const region = document.querySelector('#najnowsze-wydania');
  const list = region?.querySelector('.aio-home-releases__list');
  if (!list || list.children.length < 2) return;
  const cards = [...list.children];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let hovered = false;
  let held = false;
  let visible = !('IntersectionObserver' in window);
  let timer;

  function queue() {
    window.clearTimeout(timer);
    if (reduced.matches || hovered || held || !visible || document.hidden || list.contains(document.activeElement)) return;
    timer = window.setTimeout(() => {
      if (!reduced.matches && !hovered && !held && visible && !document.hidden && !list.contains(document.activeElement)) {
        const previous = cards[current];
        current = (current + 1) % cards.length;
        const next = cards[current];
        previous.removeAttribute('data-current');
        previous.setAttribute('inert', '');
        previous.setAttribute('aria-hidden', 'true');
        next.setAttribute('data-current', 'true');
        next.removeAttribute('inert');
        next.removeAttribute('aria-hidden');
      }
      queue();
    }, 7000);
  }

  list.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; queue(); } });
  list.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') { hovered = false; queue(); } });
  list.addEventListener('pointerdown', event => { if (event.pointerType === 'touch') { held = true; queue(); } });
  const release = event => { if (held && event.pointerType === 'touch') { held = false; queue(); } };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  list.addEventListener('focusin', queue);
  list.addEventListener('focusout', () => window.setTimeout(queue, 0));
  document.addEventListener('visibilitychange', queue);
  if (typeof reduced.addEventListener === 'function') reduced.addEventListener('change', queue);
  else if (typeof reduced.addListener === 'function') reduced.addListener(queue);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      queue();
    }, { threshold: .35 }).observe(region);
  }
  queue();
})();
