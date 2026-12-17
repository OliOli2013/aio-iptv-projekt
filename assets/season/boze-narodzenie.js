/* Warsaw, inclusive first day and exclusive end. The normal home page is the fallback. */
(() => {
  const start = Date.parse('2026-12-17T00:00:00+01:00');
  const end = Date.parse('2026-12-27T00:00:00+01:00');
  const update = () => document.documentElement.classList.toggle('aio-christmas', Date.now() >= start && Date.now() < end);
  update();
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', update);
  const remaining = end - Date.now();
  if (remaining > 0 && remaining < 2147483647) window.setTimeout(update, remaining + 1);
})();
