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


  const garland = panel.querySelector('[data-aio-ny-lights]');
  if (garland) {
    let lightsVisible = !('IntersectionObserver' in window);
    function showLights() {
      panel.toggleAttribute('data-lights-in-view', lightsVisible && !document.hidden);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        lightsVisible = entry.isIntersecting;
        showLights();
      }, { threshold: 0.1 }).observe(garland);
    }
    document.addEventListener('visibilitychange', showLights);
    showLights();
  }

  const santa = panel.querySelector('[data-aio-ny-santa]');
  if (santa) {
    const rail = santa.querySelector('.aio-ny__santa-rail');
    const runner = santa.querySelector('.aio-ny__santa-runner');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobile = window.matchMedia('(max-width: 46rem)');
    let inView = !('IntersectionObserver' in window);

    function setMotionVisibility() {
      santa.toggleAttribute('data-in-view', inView && !document.hidden);
    }
    function fitWalk() {
      const room = rail.clientWidth - runner.offsetWidth;
      if (room <= 0) return;
      // Preserve the phone's original pace. Cap the desktop pace in pixels per second.
      const speed = mobile.matches ? (santa.clientWidth - runner.offsetWidth) / 4.65 : 58;
      santa.style.setProperty('--santa-distance', room + 'px');
      santa.style.setProperty('--santa-leg-time', (room / speed) + 's');
      santa.setAttribute('data-walking', '');
    }
    function updateControl() {
      rail.disabled = reduced.matches;
      fitWalk();
    }
    reduced.addEventListener?.('change', updateControl);
    rail.addEventListener('click', () => {
      const stopped = santa.toggleAttribute('data-paused');
      panel.toggleAttribute('data-lights-paused', stopped);
      rail.setAttribute('aria-label', stopped ? 'Wznów animacje świąteczne' : 'Wstrzymaj animacje świąteczne');
    });
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (inView) fitWalk();
        setMotionVisibility();
      }, { threshold: 0.6 });
      observer.observe(santa);
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(fitWalk).observe(rail);
    } else {
      window.addEventListener('resize', fitWalk);
      window.addEventListener('pageshow', fitWalk);
    }
    document.addEventListener('visibilitychange', setMotionVisibility);
    setMotionVisibility();
    requestAnimationFrame(updateControl);
  }

  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  tick();
})();
