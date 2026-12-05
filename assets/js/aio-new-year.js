(() => {
  'use strict';
  const panel = document.querySelector('[data-aio-new-year]');
  if (!panel) return;

  const time = panel.querySelector('[data-aio-ny-target]');
  const target = Date.parse(time.dateTime);
  const expires = target + 48 * 60 * 60 * 1000;
  if (!Number.isFinite(target)) return;
  const display = panel.querySelector('[data-aio-ny-display]');
  const fields = panel.querySelectorAll('[data-aio-ny-unit]');
  const title = panel.querySelector('#aio-ny-title');
  const greeting = panel.querySelector('[data-aio-ny-greeting]');
  let timer;

  function tick() {
    clearTimeout(timer);
    const now = Date.now();
    if (now >= expires) {
      panel.hidden = true;
      return;
    }
    const seconds = Math.max(0, Math.ceil((target - now) / 1000));
    if (seconds === 0) {
      display.hidden = true;
      time.parentElement.hidden = true;
      if (!display.dataset.complete) {
        title.textContent = 'Sygnał 2027 odebrany!';
        display.dataset.complete = 'true';
      }
      panel.hidden = false;
      if (greeting.hidden) {
        greeting.hidden = false;
        greeting.textContent = 'Szczęśliwego Nowego Roku życzy AIO Team!';
      }
      if (!document.hidden) timer = setTimeout(tick, expires - now);
      return;
    }
    display.hidden = false;
    greeting.hidden = true;
    time.parentElement.hidden = false;
    if (display.dataset.complete) {
      title.textContent = 'Stroimy się na 2027';
      delete display.dataset.complete;
    }
    const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
    fields.forEach((field, index) => {
      const value = String(values[index]).padStart(2, '0');
      if (field.textContent !== value) field.textContent = value;
    });
    panel.hidden = false;
    if (!document.hidden) timer = setTimeout(tick, 1000 - ((now % 1000 + 1000) % 1000) + 10);
  }

  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  tick();
})();
