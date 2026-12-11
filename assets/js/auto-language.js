/* AIO TunerHub: original Polish by default, optional English by explicit choice. */
(function () {
  'use strict';
  var CHOICE = 'aio_language_choice_v2';
  var LEGACY_CHOICE = 'aio_lang';
  var LEGACY_CONSENT = 'aio_privacy_translate_yes_v1';
  var GOOGLE_COOKIE = 'googtrans';
  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, {once:true});
    else fn();
  }

  function queryLanguage() {
    try {
      var value = new URL(window.location.href).searchParams.get('lang')?.toLowerCase();
      return value === 'pl' || value === 'en' ? value : '';
    } catch (_) { return ''; }
  }
  function consumeLanguageQuery() {
    try {
      var url = new URL(window.location.href);
      url.searchParams.delete('lang');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    } catch (_) {}
  }
  function cookieDomain() {
    var host = String(window.location.hostname || '');
    return host.indexOf('.') !== -1 ? '; domain=.' + host : '';
  }
  function clearTranslationCookie() {
    var clear = GOOGLE_COOKIE + '=; path=/; max-age=0; SameSite=Lax';
    try { document.cookie = clear + cookieDomain(); document.cookie = clear; } catch (_) {}
  }
  function englishCookie() {
    try {
      return document.cookie.split(';').some(function (entry) {
        var match = entry.trim().match(/^googtrans=(.*)$/);
        return match && /^\/(?:pl|auto)\/en$/i.test(decodeURIComponent(match[1]));
      });
    } catch (_) { return false; }
  }
  function usePolish() {
    try {
      localStorage.setItem(CHOICE, 'pl');
      localStorage.setItem(LEGACY_CHOICE, 'pl');
      localStorage.removeItem(LEGACY_CONSENT);
    } catch (_) {}
    clearTranslationCookie();
  }
  function allowEnglish() {
    try {
      clearTranslationCookie();
      document.cookie = GOOGLE_COOKIE + '=/pl/en; path=/; max-age=31536000; SameSite=Lax';
      if (!englishCookie()) return false;
      localStorage.setItem(CHOICE, 'en');
      localStorage.setItem(LEGACY_CHOICE, 'en');
      localStorage.setItem(LEGACY_CONSENT, 'yes');
      return true;
    } catch (_) { usePolish(); return false; }
  }

  var explicit = queryLanguage(), english = false;
  if (explicit) consumeLanguageQuery();
  try { english = explicit !== 'pl' && localStorage.getItem(CHOICE) === 'en' && englishCookie(); } catch (_) {}
  // Ignore old automatic choices and respect the translator's own "Show original".
  if (!english) usePolish();
  document.documentElement.lang = 'pl';
  window.AIO_LANGUAGE = 'pl';

  var protectedSelector = 'pre, code, kbd, samp, .command, [data-copy]';
  function protectTechnicalContent(root) {
    var flag = function (node) { node.classList.add('notranslate'); node.setAttribute('translate', 'no'); };
    if (root.matches?.(protectedSelector)) flag(root);
    root.querySelectorAll(protectedSelector).forEach(flag);
  }

  function consentDialog() {
    if (!document.body || document.querySelector('#aio-translation-dialog[open]')) return;
    var dlg = document.createElement('dialog');
    dlg.id = 'aio-translation-dialog';
    dlg.className = 'notranslate';
    dlg.setAttribute('translate','no');
    dlg.setAttribute('aria-labelledby','aio-translation-title');
    dlg.style.cssText = 'box-sizing:border-box;width:min(28rem,calc(100% - 2rem));padding:1.25rem;border-radius:12px;border:1px solid #827695;background:#211b2c;color:#fff;';
    dlg.innerHTML = '<h2 id="aio-translation-title">English translation</h2>' +
      '<p>English uses Google Translate. If enabled, page content is sent to Google for translation.</p>' +
      '<p>Wersja angielska korzysta z zewnętrznej usługi Tłumacz Google.</p>' +
      '<p data-translation-error role="status" hidden></p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:.5rem">' +
      '<button class="button" type="button" data-translation-no autofocus>Zostań po polsku</button>' +
      '<button class="button primary" type="button" data-translation-yes>Translate to English</button></div>';
    dlg.addEventListener('close', function () { dlg.remove(); }, {once:true});
    dlg.querySelector('[data-translation-no]').onclick = function () { usePolish(); dlg.close(); };
    dlg.querySelector('[data-translation-yes]').onclick = function () {
      if (allowEnglish()) { window.location.reload(); return; }
      var error = dlg.querySelector('[data-translation-error]');
      error.hidden = false;
      error.textContent = 'Translation could not be saved in this browser. The original remains in Polish.';
    };
    document.body.appendChild(dlg);
    dlg.showModal();
  }

  window.AIOSetLanguage = function (language) {
    consumeLanguageQuery();
    if (language === 'en') { if (!english) ready(consentDialog); return; }
    usePolish();
    window.location.reload();
  };

  ready(function () {
    protectTechnicalContent(document);
    var footer = document.querySelector('footer.site-footer') || document.querySelector('main');
    if (footer) {
      var control = document.createElement('button');
      control.type = 'button';
      control.className = 'aio-legal-linkbutton notranslate';
      control.dataset.aioLanguageSwitch = '';
      control.setAttribute('translate', 'no');
      control.textContent = english ? 'Polski (PL)' : 'English (EN)';
      control.addEventListener('click', function () { window.AIOSetLanguage(english ? 'pl' : 'en'); });
      (footer.querySelector('.aio-legal-mini') || footer).appendChild(control);
    }
    if (!english) {
      if (explicit === 'en') consentDialog();
      return;
    }

    var observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) protectTechnicalContent(node);
        });
      });
    });
    observer.observe(document.body, { childList:true, subtree:true });

    var holder = document.createElement('div');
    holder.id = 'google_translate_element';
    holder.hidden = true;
    holder.setAttribute('aria-hidden', 'true');
    document.body.appendChild(holder);
    window.googleTranslateElementInit = function () {
      var translator = window.google?.translate?.TranslateElement;
      if (!translator) return;
      new translator({pageLanguage:'pl', includedLanguages:'en', autoDisplay:false}, holder.id);
      document.documentElement.lang = 'en';
      window.AIO_LANGUAGE = 'en';
    };

    var script = document.createElement('script');
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    document.head.appendChild(script);
  });
}());
