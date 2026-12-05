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
  const clock = panel.querySelector('[data-aio-ny-clock]');
  const clockTime = panel.querySelector('[data-aio-ny-clock-time]');
  const clockDate = panel.querySelector('[data-aio-ny-clock-date]');
  const warsaw = new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  let timer;
  let clockMinute;

  function updateClock(now) {
    const minute = Math.floor(now / 60000);
    if (!clock || clockMinute === minute) return;
    clockMinute = minute;
    const parts = {};
    warsaw.formatToParts(now).forEach(({type, value}) => { parts[type] = value; });
    clockTime.textContent = clockTime.dateTime = parts.hour + ':' + parts.minute;
    clockDate.textContent = parts.day + '.' + parts.month + '.' + parts.year;
    clockDate.dateTime = parts.year + '-' + parts.month + '-' + parts.day;
    clock.hidden = false;
  }

  function tick() {
    clearTimeout(timer);
    const now = Date.now();
    if (now >= expires) {
      panel.hidden = true;
      return;
    }
    updateClock(now);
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
      if (!document.hidden) timer = setTimeout(tick, Math.min(expires - now, 60000 - now % 60000 + 10));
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


  const santa = panel.querySelector('[data-aio-ny-santa]');
  if (santa && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      santa.toggleAttribute('data-walking', entry.isIntersecting);
    }, { threshold: 0.6 });
    observer.observe(santa);
  } else if (santa) {
    santa.setAttribute('data-walking', '');
  }

  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  tick();
})();
