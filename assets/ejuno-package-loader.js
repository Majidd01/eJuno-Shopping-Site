/*
 * t640u/t641u (2026-11-17): full-screen loader for ~1s when the package is switched without a
 * page reload (ejuno-package-switch.js fires 'ejuno:package-changed').
 * t641u fix: the first version hid the overlay with the `hidden` attribute, but its own CSS
 * (display:flex) overrode [hidden], so an invisible overlay stayed on the booking card and
 * swallowed every later click on the Package dropdown. Now the overlay is a fixed full-screen
 * layer on <body> that is REMOVED from the DOM after the fade; pointer-events are off while fading.
 * Purely visual: never blocks the switch logic; rapid changes reuse one overlay and extend it.
 * Spinner reuses the #858 eJuno brand loader look (.ejuno-booking-step-loader__spinner is styled
 * globally by snippets/ejuno-brand-loader.liquid).
 */
(function () {
  'use strict';
  if (window.__ejunoPackageLoader) return;
  window.__ejunoPackageLoader = true;

  var SHOW_MS = 900;
  var FADE_MS = 220;
  var hideTimer = null;
  var removeTimer = null;

  function css() {
    if (document.getElementById('ejuno-pkg-loader-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-pkg-loader-css';
    s.textContent = [
      '#ejuno-pkg-loader{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(255,253,249,.78);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);opacity:0;transition:opacity ' + FADE_MS + 'ms ease;pointer-events:none;}',
      '#ejuno-pkg-loader.is-on{opacity:1;pointer-events:auto;}',
      '#ejuno-pkg-loader[hidden]{display:none!important;}',
      '#ejuno-pkg-loader .ejuno-pkg-loader__box{display:flex;flex-direction:column;align-items:center;gap:12px;}',
      '#ejuno-pkg-loader .ejuno-pkg-loader__text{font-size:14px;color:#7A3F52;font-weight:600;letter-spacing:.02em;}',
    ].join('');
    document.head.appendChild(s);
  }

  function card() {
    return document.getElementById('ejuno-request-availability') || document.querySelector('.ejuno-booking-card');
  }

  function removeNow() {
    clearTimeout(hideTimer);
    clearTimeout(removeTimer);
    var el = document.getElementById('ejuno-pkg-loader');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    var c = card();
    if (c) c.removeAttribute('aria-busy');
  }

  function show() {
    css();
    clearTimeout(hideTimer);
    clearTimeout(removeTimer);
    var el = document.getElementById('ejuno-pkg-loader');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ejuno-pkg-loader';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML =
        '<div class="ejuno-pkg-loader__box"><div class="ejuno-booking-step-loader__spinner" aria-hidden="true"></div>' +
        '<span class="ejuno-pkg-loader__text">Updating package…</span></div>';
      document.body.appendChild(el);
      void el.offsetWidth; // let the fade-in transition run
    }
    el.classList.add('is-on');
    var c = card();
    if (c) c.setAttribute('aria-busy', 'true');
    hideTimer = setTimeout(hide, SHOW_MS);
  }

  function hide() {
    var el = document.getElementById('ejuno-pkg-loader');
    if (!el) return removeNow();
    el.classList.remove('is-on'); // pointer-events:none immediately, then fade
    removeTimer = setTimeout(removeNow, FADE_MS + 30);
  }

  document.addEventListener('ejuno:package-changed', function () {
    try { show(); } catch (e) { removeNow(); }
  });
  // Safety: never leave the overlay up if the page is hidden/restored mid-fade.
  window.addEventListener('pageshow', removeNow);
  window.ejunoShowPackageLoader = show;
  window.ejunoHidePackageLoader = removeNow;
})();
