/*
 * Trello (2026-11-17, t631u/t632u): booking card "Package details" box.
 * - Shows the selected package's price at the top of the box (Shopify variant price,
 *   same money format as the Package dropdown; map rendered by Liquid in #ejuno-variant-prices).
 * - Clamps long descriptions to 5 lines with "…" and a "Read more" / "Show less" toggle,
 *   shown only when the text overflows.
 * Re-evaluates on the no-reload package switch. Standalone; the description box itself is
 * rendered by ejuno-registry-package-fixes.js (#852).
 */
(function () {
  'use strict';
  if (window.__ejunoPkgDetailsClamp) return;
  window.__ejunoPkgDetailsClamp = true;

  var LINES = 5;
  var prices = {};
  try {
    var src = document.getElementById('ejuno-variant-prices');
    if (src) prices = JSON.parse(src.textContent || '{}') || {};
  } catch (e) {}

  function css() {
    if (document.getElementById('ejuno-pkg-clamp-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-pkg-clamp-css';
    s.textContent = [
      '.ejuno-package-desc__price{display:block;margin:0 0 6px;font-size:18px;line-height:1.3;font-weight:700;color:#7A3F52;}',
      '.ejuno-package-season{display:inline-block;vertical-align:middle;margin-left:10px;padding:3px 10px;border:1px solid rgba(122,63,82,.25);border-radius:999px;background:rgba(122,63,82,.06);font-size:11px;line-height:1.4;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#7A3F52;}',
      '.ejuno-package-desc__price small{font-size:13px;font-weight:500;color:var(--muted,#6d645d);margin-left:4px;}',
      '.ejuno-package-price--solo{margin:10px 0 0;padding:10px 14px;border:1px solid var(--line,#ded5ca);border-radius:14px;background:rgba(255,255,255,.6);}',
      '.ejuno-package-price--solo .ejuno-package-desc__price{margin:0;}',
      '.ejuno-package-desc__text.is-clamped{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:' + LINES + ';line-clamp:' + LINES + ';overflow:hidden;}',
      '.ejuno-pkg-toggle{display:inline-block;margin:6px 0 0;padding:0;border:0;background:none;font:inherit;font-size:13px;font-weight:600;color:#7A3F52;text-decoration:underline;text-underline-offset:2px;cursor:pointer;}',
      '.ejuno-pkg-toggle[hidden]{display:none!important;}',
      '.ejuno-pkg-toggle:hover{opacity:.8;}',
    ].join('');
    document.head.appendChild(s);
  }

  function variantId() {
    var sel = document.getElementById('ejuno-variant-select');
    if (sel && sel.value) return String(sel.value);
    var u = new URLSearchParams(window.location.search).get('variant');
    if (u) return String(u);
    var input = document.getElementById('ejuno-product-variant-id');
    if (input && input.value) return String(input.value);
    var keys = Object.keys(prices);
    return keys.length === 1 ? keys[0] : '';
  }

  // Trello 873 (2026-11-17): season type of the selected package (API variant.seasonType), shown with the price.
  function seasonLabel() {
    var pd = window.productDetails || {};
    var vs = Array.isArray(pd.variants) ? pd.variants : [];
    var id = variantId();
    var v = null;
    for (var i = 0; i < vs.length; i++) {
      var x = vs[i] || {};
      if (String(x.id) === id || String(x.variantId) === id || String(x.shopifyVariantId || '') === id) { v = x; break; }
    }
    if (!v && vs.length === 1) v = vs[0];
    var s = v && v.seasonType != null ? String(v.seasonType).trim() : '';
    if (!s || /^(null|undefined|none|n\/a)$/i.test(s)) return '';
    s = s.replace(/[_-]+/g, ' ').replace(/\s*season$/i, '');
    /* Trello 920: High / Low season is no longer shown on the storefront. */
    if (/^(high|low)$/i.test(s.trim())) return '';
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() + ' season';
  }

  function priceHtml() {
    var p = prices[variantId()];
    // t669u: strict packages (flexible_days false) show the fixed-stay total (price x minimum nights).
    var st = typeof window.ejunoStrictTotalText === 'function' ? window.ejunoStrictTotalText(variantId()) : '';
    if (st) p = st;
    var season = seasonLabel();
    var span = document.createElement('span');
    var out = '';
    if (p) {
      var pd = window.productDetails || {};
      var suffix = pd.priceType === 'bundle' ? '<small>per guest</small>' : '';
      span.textContent = p;
      out = span.innerHTML + suffix;
    }
    if (season) {
      span.textContent = season;
      out += '<span class="ejuno-package-season" data-ejuno-package-season>' + span.innerHTML + '</span>';
    }
    return out;
  }

  var busy = false;
  var lastKey = '';

  function apply(force) {
    if (busy) return;
    busy = true;
    try {
      css();
      var field = document.querySelector('.ejuno-booking-package-field');
      if (!field) return;
      var box = document.getElementById('ejuno-package-desc');
      var boxVisible = !!(box && !box.hidden);
      var html = priceHtml();

      // Price line: inside the details box when it is shown, otherwise a small standalone box.
      var solo = document.getElementById('ejuno-package-price-solo');
      var inner = box ? box.querySelector('.ejuno-package-desc__price') : null;
      if (boxVisible) {
        if (solo) solo.hidden = true;
        if (!inner) {
          inner = document.createElement('span');
          inner.className = 'ejuno-package-desc__price';
          inner.setAttribute('data-ejuno-package-price', '');
          var label = box.querySelector('.ejuno-package-desc__label');
          if (label) label.insertAdjacentElement('afterend', inner);
          else box.insertBefore(inner, box.firstChild);
        }
        if (inner.innerHTML !== html) inner.innerHTML = html;
        inner.hidden = !html;
      } else {
        if (inner) inner.hidden = true;
        if (html) {
          if (!solo) {
            solo = document.createElement('div');
            solo.id = 'ejuno-package-price-solo';
            solo.className = 'ejuno-package-price--solo';
            solo.innerHTML = '<span class="ejuno-package-desc__price" data-ejuno-package-price></span>';
            field.appendChild(solo);
          }
          var sp = solo.querySelector('.ejuno-package-desc__price');
          if (sp.innerHTML !== html) sp.innerHTML = html;
          solo.hidden = false;
        } else if (solo) {
          solo.hidden = true;
        }
      }

      // Clamp
      if (!boxVisible) return;
      var text = box.querySelector('.ejuno-package-desc__text');
      if (!text) return;
      var toggle = box.querySelector('.ejuno-pkg-toggle');
      if (!toggle) {
        toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'ejuno-pkg-toggle';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', function () {
          var open = toggle.getAttribute('aria-expanded') === 'true';
          busy = true;
          text.classList.toggle('is-clamped', open);
          toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
          toggle.textContent = open ? 'Read more' : 'Show less';
          busy = false;
        });
        text.insertAdjacentElement('afterend', toggle);
      }
      var key = variantId() + '|' + text.textContent;
      if (force || key !== lastKey) {
        lastKey = key;
        text.classList.add('is-clamped');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.textContent = 'Read more';
        var overflow = text.scrollHeight > text.clientHeight + 2;
        toggle.hidden = !overflow;
        if (!overflow) text.classList.remove('is-clamped');
      }
    } finally {
      busy = false;
    }
  }

  var t = null;
  function schedule(force) {
    clearTimeout(t);
    t = setTimeout(function () { apply(force); }, 30);
  }

  function observe() {
    var field = document.querySelector('.ejuno-booking-package-field');
    if (!field || !window.MutationObserver || field.dataset.ejunoPkgClampObs) return !!field;
    field.dataset.ejunoPkgClampObs = '1';
    new MutationObserver(function () { if (!busy) schedule(false); }).observe(field, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden'],
    });
    return true;
  }

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'ejuno-variant-select') schedule(true);
  });
  document.addEventListener('ejuno:package-changed', function () { schedule(true); });
  window.addEventListener('productDetailsLoaded', function () { schedule(true); });
  // Width changes alter line wrapping; re-measure (collapsed) when the viewport changes.
  var rw = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth !== rw) { rw = window.innerWidth; schedule(true); }
  });

  function boot() {
    observe();
    apply(true);
    var n = 0;
    var iv = setInterval(function () {
      n++;
      observe();
      apply(false);
      if (n > 24) clearInterval(iv);
    }, 500);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { schedule(true); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ejunoApplyPackageDetails = apply;
})();
