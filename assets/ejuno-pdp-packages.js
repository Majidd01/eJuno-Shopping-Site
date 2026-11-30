/*
 * Trello 874 (t645u, 2026-11-17): Packages in the left content column.
 * - Package cards (snippets/ejuno-pdp-packages.liquid) drive the hidden #ejuno-variant-select, so every
 *   existing listener keeps working (v5 -> ejunoSwitchPackage + loader, booking scripts [name='id'],
 *   package details/clamp, min-stay, media, add-ons).
 * - No package is selected by default. While none is chosen, Request availability / Preferred dates /
 *   service "Add to registry" are intercepted: inline message, scroll to + highlight the packages.
 * - Adds a compact "Package" summary row to the booking card with a Change/Choose link.
 * Standalone (booking scripts snippet is at Shopify's 256KB limit).
 */
(function () {
  'use strict';
  if (window.__ejunoPdpPackages) return;
  window.__ejunoPdpPackages = true;

  var GATED = '[data-ejuno-request-booking], [data-ejuno-open-dates], [data-ejuno-service-registry="1"]';
  var chosen = '';

  function sec() { return document.getElementById('ejuno-packages'); }
  function sel() { return document.getElementById('ejuno-variant-select'); }
  function radios() {
    var s = sec();
    return s ? Array.prototype.slice.call(s.querySelectorAll('.ejuno-pkg-card__input')) : [];
  }
  function esc(t) { var d = document.createElement('span'); d.textContent = t == null ? '' : String(t); return d.innerHTML; }

  function selectedId() {
    var s = sel();
    if (s) return s.value ? String(s.value) : '';
    return chosen;
  }
  window.ejunoSelectedPackageId = selectedId;
  window.ejunoHasSelectedPackage = function () { return !sec() || !!selectedId(); };

  function cardFor(id) {
    var r = radios();
    for (var i = 0; i < r.length; i++) if (String(r[i].value) === String(id)) return r[i];
    return null;
  }

  function sync() {
    var s = sec();
    if (!s) return;
    var id = selectedId();
    s.classList.toggle('ejuno-pkgs--none', !id);
    s.setAttribute('data-ejuno-pkg-selected', id);
    radios().forEach(function (r) {
      var on = !!id && String(r.value) === id;
      if (r.checked !== on) r.checked = on;
      var card = r.closest('.ejuno-pkg-card');
      if (card) card.classList.toggle('is-selected', on);
    });
    var hint = s.querySelector('[data-ejuno-pkgs-hint]');
    if (hint) hint.hidden = !!id;
    if (id) clearError();
    summary();
  }

  /* ---------- selection ---------- */
  function choose(id) {
    id = String(id || '');
    if (!id) return;
    var s = sel();
    if (s) {
      if (String(s.value) === id) { sync(); return; }
      s.value = id;
      if (String(s.value) !== id) return; // disabled / unknown option
      sync();
      // Same path as the old dropdown: v5 change listener -> ejunoSwitchPackage (+ loader), booking scripts refetch.
      s.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      chosen = id; // single-package listing: nothing to switch, just confirm the choice
      sync();
      try { document.dispatchEvent(new CustomEvent('ejuno:package-chosen', { detail: { variantId: id } })); } catch (e) {}
      if (typeof window.ejunoApplyPackageDetails === 'function') { try { window.ejunoApplyPackageDetails(true); } catch (e) {} }
    }
  }

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('ejuno-pkg-card__input') && t.checked) choose(t.value);
  });
  document.addEventListener('ejuno:package-changed', function (e) {
    var id = e && e.detail && e.detail.variantId;
    var s = sel();
    if (id && s && String(s.value) !== String(id)) s.value = String(id);
    sync();
  });

  /* ---------- season pills / per-guest from the eJuno API ---------- */
  function seasonText(v) {
    var s = v && v.seasonType != null ? String(v.seasonType).trim() : '';
    if (!s || /^(null|undefined|none|n\/a)$/i.test(s)) return '';
    s = s.replace(/[_-]+/g, ' ').replace(/\s*season$/i, '');
    /* Trello 920: High / Low season is no longer shown on the storefront. */
    if (/^(high|low)$/i.test(s.trim())) return '';
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() + ' season';
  }
  function decorate() {
    var s = sec();
    var pd = window.productDetails;
    if (!s || !pd) return;
    var vs = Array.isArray(pd.variants) ? pd.variants.filter(Boolean) : [];
    /* Trello 941: "per guest" follows each package's own price type, not only the product. */
    function pkgIsGuest(v) {
      var vt = String((v && (v.priceType || v.pricingType)) || '').toLowerCase();
      if (vt === 'bundle' || vt === 'guest' || vt === 'guest-based' || vt === 'guest_based' || vt === 'per_guest' || vt === 'per-guest') return true;
      if (vt === 'fixed') return false;
      return pd.priceType === 'bundle' || pd.__ejuno941OrigPriceType === 'bundle';
    }
    s.querySelectorAll('[data-ejuno-pkg-card]').forEach(function (card) {
      var id = card.getAttribute('data-variant-id');
      var v = null;
      for (var i = 0; i < vs.length; i++) {
        var x = vs[i];
        if (String(x.id) === id || String(x.variantId) === id || String(x.shopifyVariantId || '') === id) { v = x; break; }
      }
      if (!v && vs.length === 1 && s.querySelectorAll('[data-ejuno-pkg-card]').length === 1) v = vs[0];
      var pill = card.querySelector('[data-ejuno-pkg-season]');
      var txt = seasonText(v);
      if (pill) { if (pill.textContent !== txt) pill.textContent = txt; pill.hidden = !txt; }
      var unit = card.querySelector('[data-ejuno-pkg-unit]');
      if (unit) unit.hidden = !pkgIsGuest(v);
    });
  }

  /* ---------- booking-card summary row ---------- */
  function summary() {
    var card = document.getElementById('ejuno-request-availability');
    var s = sec();
    if (!card || !s) return;
    var anchor = card.querySelector('[data-ejuno-open-dates]');
    if (!anchor) return;
    var row = document.getElementById('ejuno-pkg-summary');
    if (!row) {
      row = document.createElement('div');
      row.id = 'ejuno-pkg-summary';
      row.className = 'ejuno-pkg-summary';
      anchor.parentNode.insertBefore(row, anchor);
      row.addEventListener('click', function (e) {
        if (e.target.closest('[data-ejuno-pkg-goto]')) { e.preventDefault(); focusPackages(false); }
      });
    }
    var id = selectedId();
    var html;
    if (id) {
      var r = cardFor(id);
      var c = r && r.closest('.ejuno-pkg-card');
      var name = c ? (c.querySelector('.ejuno-pkg-card__name') || {}).textContent : '';
      var price = c ? (c.querySelector('.ejuno-pkg-card__price') || {}).textContent : '';
      html = '<span class="ejuno-pkg-summary__label">Package</span>' +
        '<span class="ejuno-pkg-summary__value"><strong>' + esc((name || '').trim()) + '</strong>' +
        (price ? '<span class="ejuno-pkg-summary__price">' + esc(price.trim()) + '</span>' : '') + '</span>' +
        (radios().length > 1 ? '<button type="button" class="ejuno-pkg-summary__link" data-ejuno-pkg-goto>Change</button>' : '');
    } else {
      html = '<span class="ejuno-pkg-summary__label">Package</span>' +
        '<span class="ejuno-pkg-summary__value ejuno-pkg-summary__value--empty">No package selected</span>' +
        '<button type="button" class="ejuno-pkg-summary__link" data-ejuno-pkg-goto>Choose a package</button>';
    }
    row.classList.toggle('is-empty', !id);
    if (row.innerHTML !== html) row.innerHTML = html;
  }

  /* ---------- "select a package" gate ---------- */
  function cardMsg() {
    var card = document.getElementById('ejuno-request-availability');
    if (!card) return null;
    var m = document.getElementById('ejuno-pkg-required');
    if (!m) {
      m = document.createElement('p');
      m.id = 'ejuno-pkg-required';
      m.className = 'ejuno-pkg-required';
      m.setAttribute('role', 'alert');
      m.hidden = true;
      var btn = card.querySelector('.ejuno-booking-submit[data-ejuno-request-booking]') || card.querySelector('[data-ejuno-open-dates]');
      if (btn) btn.insertAdjacentElement('afterend', m);
      else card.appendChild(m);
    }
    return m;
  }
  var flashT = null;
  function showError(text) {
    var s = sec();
    if (!s) return;
    var err = s.querySelector('[data-ejuno-pkgs-error]');
    if (err) { err.textContent = text; err.hidden = false; }
    var m = cardMsg();
    if (m) { m.textContent = text; m.hidden = false; }
    s.classList.remove('is-attention');
    void s.offsetWidth;
    s.classList.add('is-attention');
    clearTimeout(flashT);
    flashT = setTimeout(function () { s.classList.remove('is-attention'); }, 1600);
  }
  function clearError() {
    var s = sec();
    var err = s && s.querySelector('[data-ejuno-pkgs-error]');
    if (err) err.hidden = true;
    var m = document.getElementById('ejuno-pkg-required');
    if (m) m.hidden = true;
    if (s) s.classList.remove('is-attention');
  }
  function focusPackages(withFocus) {
    var s = sec();
    if (!s) return;
    var top = s.getBoundingClientRect().top + window.pageYOffset - 96;
    try { window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); } catch (e) { window.scrollTo(0, Math.max(0, top)); }
    if (withFocus) {
      var first = radios().filter(function (r) { return !r.disabled; })[0];
      setTimeout(function () { try { (first || s).focus({ preventScroll: true }); } catch (e) {} }, 450);
    }
  }

  function gate(e) {
    var t = e.target && e.target.closest ? e.target.closest(GATED) : null;
    if (!t || !sec() || selectedId()) return;
    if (t.closest('#ejuno-dates-modal')) return; // controls inside the date modal itself
    var s = sec();
    if (s && (s.hidden || s.offsetParent === null)) return; // catalog products: packages hidden, nothing to gate
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    var isDates = t.hasAttribute('data-ejuno-open-dates') && !t.hasAttribute('data-ejuno-request-booking');
    var isReg = t.getAttribute('data-ejuno-service-registry') === '1';
    showError(isDates ? 'Please select a package first to see its available dates.'
      : isReg ? 'Please select a package before adding this service to your registry.'
      : 'Please select a package to request availability.');
    focusPackages(true);
  }
  // Window capture runs before every document/target listener (v5, booking scripts, registry).
  window.addEventListener('click', gate, true);

  /* ---------- boot ---------- */
  function boot() {
    var s = sec();
    if (!s) return;
    var pre = s.getAttribute('data-ejuno-pkg-selected');
    if (pre && !sel()) chosen = pre;
    // Browsers may restore form state on back/forward; trust the URL/Liquid selection only.
    var sl = sel();
    if (sl && !pre && sl.value) sl.value = '';
    sync();
    decorate();
  }
  window.addEventListener('productDetailsLoaded', function () { setTimeout(function () { decorate(); sync(); }, 0); });
  document.addEventListener('productDetailsLoaded', function () { setTimeout(function () { decorate(); sync(); }, 0); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  var n = 0;
  var iv = setInterval(function () { n++; decorate(); summary(); if (n > 30) clearInterval(iv); }, 500);

  /* ---------- #873 point 3 (2026-11-17): Initial Deposit amount in the booking card ----------
   * "Initial Deposit: 40%" alone never changed with the package or dates. Now it also shows the amount
   * for the selected package (+ dates and add-ons), worked out the same way as the Review & send step
   * (ejuno-payment-review): strict packages (ejunoIsFlatStay) = flat package price, check-in/check-out
   * packages = price x nights, + selected add-ons; deposit = total x paymentPolicy.depositPercentage / 100.
   * Shown only when every input is known (no amount for bundle/per-guest pricing or before dates). */
  function depMoney(n) {
    var sym = '\u20ac';
    try { if (typeof getCurrencySymbol === 'function') sym = getCurrencySymbol() || sym; } catch (e) {}
    n = Math.round((Number(n) || 0) * 100) / 100;
    var whole = Math.abs(n % 1) < 0.005;
    return sym + n.toLocaleString('de-DE', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  }
  function depDates() {
    var d = null;
    try { if (typeof selectedDates !== 'undefined') d = selectedDates; } catch (e) {}
    if (!Array.isArray(d)) d = window.selectedDates;
    return Array.isArray(d) ? d.filter(Boolean).map(function (x) { return String(x).slice(0, 10); }) : [];
  }
  function depositText() {
    var pd = window.productDetails || {};
    var pct = Number(pd.paymentPolicy && pd.paymentPolicy.depositPercentage);
    if (!(pct > 0) || window.productSource === 'olivers_travel') return '';
    var id = selectedId();
    if (!id) return '';
    var v = null;
    (pd.variants || []).some(function (x) { if (x && (String(x.id) === id || String(x.variantId) === id)) { v = x; return true; } return false; });
    var vt = String((v && (v.priceType || v.pricingType)) || '').toLowerCase();
    var origPt = pd.__ejuno941OrigPriceType !== undefined ? pd.__ejuno941OrigPriceType : pd.priceType;
    var guestPkg = (vt === 'bundle' || vt === 'guest' || vt === 'guest-based' || vt === 'guest_based' || vt === 'per_guest' || vt === 'per-guest') || ((vt !== 'fixed') && (pd.priceType === 'bundle' || origPt === 'bundle'));
    if (guestPkg) return '';
    var price = Number(v && v.price);
    if (!(price > 0)) return '';
    var range = false;
    try { range = typeof window.usesCheckInCheckOutDates === 'function' && !!window.usesCheckInCheckOutDates(); } catch (e) {}
    var total = price;
    if (range) {
      var ds = depDates();
      if (ds.length < 2) return '';
      var nights = Math.round((new Date(ds[ds.length - 1]) - new Date(ds[0])) / 86400000);
      if (!(nights > 0)) return '';
      var flat = typeof window.ejunoIsFlatStay === 'function' && window.ejunoIsFlatStay(id);
      var st = flat && typeof window.ejunoStrictTotal === 'function' ? Number(window.ejunoStrictTotal(id)) : 0;
      total = st > 0 ? st : price * nights; // t669u: strict = price x fixed nights
    }
    try { if (typeof getSelectedAddOnsTotal === 'function') total += Number(getSelectedAddOnsTotal(pd)) || 0; } catch (e) {}
    var dep = Math.round(total * pct) / 100;
    return ' (' + depMoney(dep) + ' of ' + depMoney(total) + ' total)';
  }
  function depositLine() {
    var dp = document.getElementById('depositPackage');
    if (!dp) return;
    var out = document.getElementById('ejuno-deposit-amount');
    var txt = depositText();
    if (!out) {
      if (!txt) return;
      out = document.createElement('span');
      out.id = 'ejuno-deposit-amount';
      out.className = 'ejuno-deposit-amount';
      dp.insertAdjacentElement('afterend', out);
    }
    if (out.textContent !== txt) out.textContent = txt;
  }
  window.ejunoUpdateDepositLine = depositLine;
  setInterval(function () { try { depositLine(); } catch (e) {} }, 700);
  window.ejunoSyncPackages = sync;
})();

/*
 * Trello 941 (t755u, 2026-11-25): guest-based pricing can now be set on each
 * service package, not only on the product. The booking flow still only looks at
 * productDetails.priceType, so a guest-based package on a mixed listing never
 * opened the Guest Capacity / Guest Details modal. This script sets
 * productDetails.priceType from the selected package so that existing modal is used.
 * Does not grow snippets/ejuno-product-booking-scripts.liquid.
 */
(function () {
  'use strict';
  if (window.__ejunoPkgPricing941) return;
  window.__ejunoPkgPricing941 = true;

  function variantPriceType(v) {
    if (!v) return '';
    return String(v.priceType || v.pricingType || '').toLowerCase();
  }
  function isGuestBased(v, productType) {
    var vt = variantPriceType(v);
    if (vt === 'bundle' || vt === 'guest' || vt === 'guest-based' || vt === 'guest_based' || vt === 'per_guest' || vt === 'per-guest') return true;
    if (vt === 'fixed') return false;
    return String(productType || '').toLowerCase() === 'bundle';
  }
  window.ejunoIsGuestBasedPackage = function (v, pd) {
    pd = pd || window.productDetails || {};
    var orig = pd.__ejuno941OrigPriceType !== undefined ? pd.__ejuno941OrigPriceType : pd.priceType;
    return isGuestBased(v, orig);
  };

  function findVariant(id, pd) {
    pd = pd || window.productDetails || {};
    var vs = pd.variants || [];
    if (!id && vs.length === 1) return vs[0];
    id = id == null ? '' : String(id);
    for (var i = 0; i < vs.length; i++) {
      var x = vs[i];
      if (!x) continue;
      if (String(x.id) === id || String(x.variantId) === id || String(x.shopifyVariantId || '') === id) return x;
    }
    return null;
  }
  function selectedId() {
    var sel = document.querySelector('[data-ejuno-pkg-card].is-selected, [data-ejuno-pkg-card][aria-checked="true"]');
    if (sel && sel.getAttribute('data-variant-id')) return sel.getAttribute('data-variant-id');
    var inp = document.querySelector('[data-ejuno-pkg-card] input:checked, [data-ejuno-pkg-card] input[type=radio]:checked');
    if (inp) {
      var card = inp.closest('[data-ejuno-pkg-card]');
      return (card && card.getAttribute('data-variant-id')) || inp.value;
    }
    var s = document.getElementById('ejuno-variant-select') || document.getElementById('ejuno-commerce-variant-select');
    if (s && s.value) return s.value;
    try { if (window.selectedVariantId) return String(window.selectedVariantId); } catch (e) {}
    return null;
  }

  function sync() {
    var pd = window.productDetails;
    if (!pd) return;
    if (pd.__ejuno941OrigPriceType === undefined) pd.__ejuno941OrigPriceType = pd.priceType != null ? pd.priceType : null;
    var v = findVariant(selectedId(), pd);
    if (!v) return;
    if (isGuestBased(v, pd.__ejuno941OrigPriceType)) pd.priceType = 'bundle';
    else if (variantPriceType(v) === 'fixed') pd.priceType = 'fixed';
    else pd.priceType = pd.__ejuno941OrigPriceType;
  }

  function onPkg(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-ejuno-pkg-card], #ejuno-variant-select, #ejuno-commerce-variant-select, .ejuno-pkg-card')) {
      setTimeout(sync, 0);
      setTimeout(sync, 200);
    }
  }
  document.addEventListener('change', onPkg, true);
  document.addEventListener('click', onPkg, true);
  window.addEventListener('productDetailsLoaded', function () { setTimeout(sync, 0); });
  var n = 0;
  var iv = setInterval(function () { n++; sync(); if (n > 40) clearInterval(iv); }, 300);
  if (document.readyState !== 'loading') sync();
  else document.addEventListener('DOMContentLoaded', sync);
})();
