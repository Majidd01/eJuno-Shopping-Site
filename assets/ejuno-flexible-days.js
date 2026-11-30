/*
 * t654u (2026-11-17): "Flexible Days" accommodation packages.
 * Per package (variant): minimumStayDays + flexibleDays.
 *   flexible (default): stay (nights between check-in and check-out) >= minimumStayDays.
 *   strict (flexibleDays === false): stay must equal minimumStayDays exactly. Picking a check-in sets
 *   check-out to check-in + minimumStayDays automatically; check-out cannot be picked by hand.
 * Source of truth: eJuno API variant fields (productDetails.variants[].minimumStayDays / flexibleDays),
 * falling back to Shopify variant metafields custom.minimum_stay_days / custom.flexible_days
 * (#ejuno-package-stay-rules JSON in sections/venue-detail.liquid), then defaults (1 day, flexible).
 * Hooks used (no rewrites of the booking scripts):
 *   - window.ejunoStayDayClick(dayEl, date, toggle): called by the calendar day click (1-line hook).
 *   - window.ejunoMinStayCheck: wrapped; used by Confirm dates and ejunoValidateBookingDates.
 * Notice text near the date picker is rendered by assets/ejuno-min-stay.js via window.ejunoGetStayRules.
 * t655u (2026-11-17): strict packages are priced FLAT: the package price as returned (no x nights).
 *   window.ejunoIsFlatStay(variantId) / window.ejunoPN(nights) (nights multiplier: 1 when flat) are used by
 *   the booking scripts and the payment review; the booking card label, payment summary and the request's
 *   calculatedPrice are corrected here.
 * t669u (2026-11-18): strict packages now show the TOTAL for their fixed stay everywhere:
 *   returned package price x minimumStayDays (e.g. EUR 1.150 x 5 nights = EUR 5.750). Never a per-night price
 *   or "per night" text for strict packages. Flexible packages unchanged (price per night x nights).
 *   window.ejunoStrictNights(vid) / ejunoStrictTotal(vid) / ejunoStrictTotalText(vid) expose it to the
 *   package picker, Package details price, deposit line and payment review. Nothing new is sent to the API.
 * t681u (2026-11-18): only strict packages get the total; all others show their price per night in the booking card.
 */
(function () {
  'use strict';
  if (window.__ejunoFlexDays) return;
  window.__ejunoFlexDays = true;

  var DAY = 86400000;
  var liquidMap = null;

  function liquidRules() {
    if (liquidMap) return liquidMap;
    try {
      var el = document.getElementById('ejuno-package-stay-rules');
      liquidMap = el ? JSON.parse(el.textContent || '{}') || {} : {};
    } catch (e) {
      liquidMap = {};
    }
    return liquidMap;
  }
  function details() {
    if (window.productDetails) return window.productDetails;
    try { if (typeof productDetails !== 'undefined') return productDetails; } catch (e) {}
    return null;
  }
  function rangeMode() {
    try { return typeof window.usesCheckInCheckOutDates === 'function' && !!window.usesCheckInCheckOutDates(); } catch (e) { return false; }
  }
  function dates() {
    try { if (typeof selectedDates !== 'undefined' && Array.isArray(selectedDates)) return selectedDates; } catch (e) {}
    return Array.isArray(window.selectedDates) ? window.selectedDates : [];
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  /* t659u: customer-facing stay lengths always say nights (field names stay minimum_stay_days/flexible_days) */
  function dd(n) { return n + ' night' + (n === 1 ? '' : 's'); }
  function parse(ds) { return Date.parse(String(ds).slice(0, 10) + 'T00:00:00Z'); }
  function nightsBetween(a, b) { return Math.round((parse(b) - parse(a)) / DAY); }
  function addDays(ds, n) {
    var d = new Date(parse(ds));
    d.setUTCDate(d.getUTCDate() + Number(n));
    return d.toISOString().slice(0, 10);
  }
  function fmt(ds) {
    try { return new Date(parse(ds)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return ds; }
  }

  /* Selected package. With several packages, the hidden #ejuno-variant-select is the source of truth (Trello 874:
     nothing selected until the couple picks a card). Single-package listings have no select. */
  function currentVariantId() {
    var sel = document.getElementById('ejuno-variant-select');
    if (sel) return String(sel.value || '');
    var id = '';
    try { id = new URLSearchParams(window.location.search).get('variant') || ''; } catch (e) {}
    if (!id) {
      var h = document.getElementById('ejuno-product-variant-id');
      if (h && h.value) id = h.value;
    }
    var d = details();
    if (!id && d && Array.isArray(d.variants) && d.variants.length === 1) id = d.variants[0].variantId || d.variants[0].id;
    return String(id || '');
  }

  function rulesFor(vid) {
    vid = String(vid || '');
    if (!vid) return null;
    var d = details();
    var v = d && Array.isArray(d.variants)
      ? d.variants.find(function (x) { return String(x.variantId) === vid || String(x.id) === vid; })
      : null;
    var lq = liquidRules()[vid] || null;
    var variantMin = num(v && v.minimumStayDays) || num(lq && lq.minimumStayDays);
    var productMin = num(d && d.minimumStayDays);
    var flexible = true;
    var source = 'default';
    var apiFlex = v ? v.flexibleDays : undefined;
    if (apiFlex === false || apiFlex === 'false' || apiFlex === 'NO' || apiFlex === 'No') { flexible = false; source = 'api'; }
    else if (apiFlex === true || apiFlex === 'true' || apiFlex === 'YES' || apiFlex === 'Yes') { source = 'api'; }
    else if (lq && lq.flexibleDays === false) { flexible = false; source = 'metafield'; }
    else if (lq && lq.flexibleDays === true) { source = 'metafield'; }
    var min = flexible ? Math.max(variantMin, productMin, 1) : (variantMin || productMin || 1);
    return { variantId: vid, minimumStayDays: min, flexibleDays: flexible, source: source };
  }

  /* Rules for the selected package; null when not a check-in/check-out listing or no package is selected. */
  window.ejunoGetStayRules = function (variantId) {
    if (!rangeMode()) return null;
    return rulesFor(variantId != null ? variantId : currentVariantId());
  };

  function stayMessage(list) {
    if (!Array.isArray(list) || list.length < 2) return null;
    var r = window.ejunoGetStayRules();
    if (!r) return null;
    var x = r.minimumStayDays;
    var y = nightsBetween(list[0], list[list.length - 1]);
    if (!r.flexibleDays) {
      if (y !== x) return 'This accommodation requires a stay of exactly ' + dd(x) + '. You selected ' + dd(y) + '. Flexible stay duration is not allowed for this package.';
      return null;
    }
    if (y < x) return 'This accommodation requires a minimum stay of at least ' + dd(x) + '. You selected ' + dd(y) + '.';
    return null;
  }

  /* Stay info for whoever sends booking data (cart line properties / reservation payload). */
  window.ejunoGetStayInfo = function () {
    var r = window.ejunoGetStayRules();
    var list = dates();
    if (!r || list.length < 2) return null;
    var y = nightsBetween(list[0], list[list.length - 1]);
    return {
      'Check-in Date': String(list[0]).slice(0, 10),
      'Check-out Date': String(list[list.length - 1]).slice(0, 10),
      'Stay Duration': dd(y),
      _flexible_days: String(r.flexibleDays),
      _minimum_stay_days: String(r.minimumStayDays),
      stayDuration: y,
      flexibleDays: r.flexibleDays,
      minimumStayDays: r.minimumStayDays
    };
  };

  /* ---------- inline messages (brand styled, no alert()) ---------- */
  function css() {
    if (document.getElementById('ejuno-flex-days-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-flex-days-css';
    s.textContent = [
      '.ejuno-stay-error{display:flex;gap:8px;align-items:flex-start;margin:8px 0 0;padding:9px 12px;border:1px solid #e9b8b8;border-radius:12px;background:#fdf1f1;color:#8a1f1f;font-size:13px;line-height:1.45;}',
      '.ejuno-stay-error[hidden]{display:none!important;}',
      '.ejuno-stay-error svg{flex:0 0 auto;width:16px;height:16px;margin-top:1px;}',
      '.ejuno-dates-modal .ejuno-stay-error{margin:0 0 14px;}'
    ].join('');
    document.head.appendChild(s);
  }
  var ERR_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/></svg>';

  function errorEl(id, anchor) {
    var el = document.getElementById(id);
    if (!anchor) return el;
    if (!el) {
      el = document.createElement('p');
      el.id = id;
      el.className = 'ejuno-stay-error';
      el.setAttribute('role', 'alert');
      el.hidden = true;
    }
    if (el.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', el);
    return el;
  }
  function anchors() {
    var card = document.getElementById('ejuno-min-stay-card') || document.querySelector('#ejuno-request-availability [data-ejuno-open-dates]');
    var modal = document.getElementById('ejuno-min-stay-modal') || document.getElementById('ejuno-dates-status') || document.getElementById('ejuno-dates-title');
    return [errorEl('ejuno-stay-error-card', card), errorEl('ejuno-stay-error-modal', modal)];
  }
  function showInline(msg) {
    css();
    anchors().forEach(function (el) {
      if (!el) return;
      if (msg) {
        el.innerHTML = ERR_ICON + '<span></span>';
        el.lastChild.textContent = msg;
        el.hidden = false;
      } else if (!el.hidden) {
        el.hidden = true;
        el.textContent = '';
      }
    });
  }
  window.ejunoShowStayError = showInline;

  /* ---------- validation: wrap window.ejunoMinStayCheck (defined later by the booking scripts) ---------- */
  var origCheck = typeof window.ejunoMinStayCheck === 'function' ? window.ejunoMinStayCheck : null;
  function wrappedCheck() {
    var msg = null;
    var r = window.ejunoGetStayRules();
    if (r) msg = stayMessage(dates());
    else if (origCheck) { try { msg = origCheck.apply(this, arguments); } catch (e) { msg = null; } }
    showInline(msg);
    return msg;
  }
  try {
    Object.defineProperty(window, 'ejunoMinStayCheck', {
      configurable: true,
      get: function () { return wrappedCheck; },
      set: function (f) { if (typeof f === 'function' && f !== wrappedCheck) origCheck = f; }
    });
  } catch (e) {
    window.ejunoMinStayCheck = wrappedCheck;
  }

  /* ---------- strict packages: every calendar tap is a check-in; check-out = check-in + minimumStayDays ---------- */
  window.ejunoStayDayClick = function (dayEl, ds, toggle) {
    var r = window.ejunoGetStayRules();
    if (!r || r.flexibleDays || typeof toggle !== 'function') {
      showInline(null); /* new dates picked: drop the previous error until the next check */
      return false;
    }
    var out = addDays(ds, r.minimumStayDays);
    if (dates().length) {
      try { selectedDates = []; } catch (e) { if (Array.isArray(window.selectedDates)) window.selectedDates.length = 0; }
      document.querySelectorAll('.day.selected, .day.in-range').forEach(function (el) { el.classList.remove('selected', 'in-range'); });
    }
    toggle(dayEl, ds);
    toggle(dayEl, out);
    if (dates().length < 2) {
      if (typeof window.ejunoClearBookingDates === 'function') { try { window.ejunoClearBookingDates(false); } catch (e) {} }
      showInline('This package is a fixed ' + dd(r.minimumStayDays) + ' stay, so check-out would be ' + fmt(out) + ', but those dates are not available. Please choose another check-in date.');
    } else {
      showInline(null);
    }
    return true;
  };

  /* Last guard before the booking request leaves the page (vendor-confirmation): never send a stay that breaks
     the package rule, whatever path called it. Standalone add-on requests are not stays and pass through. */
  function blockedStay(rd) {
    try {
      var standalone = rd && (rd._standaloneAddon || rd.kind === 'standalone_addon');
      if (standalone || !window.ejunoGetStayRules()) return null;
      var ci = rd && rd.checkInDate, co = rd && (rd.checkOutDate || rd.checkoutDate);
      return stayMessage(ci && co ? [ci, co] : dates());
    } catch (e) { return null; }
  }
  /* Other scripts (payment review 791, stay mode 779, flow reorder 818) wrap ejunoSendVendorConfirmation at
     different times. A getter keeps this check as the outermost layer whatever order they install in. */
  var cache = typeof WeakMap === 'function' ? new WeakMap() : null;
  var current = window.ejunoSendVendorConfirmation;
  function guarded(inner) {
    if (typeof inner !== 'function') return inner;
    if (cache && cache.has(inner)) return cache.get(inner);
    var w = function (rd, opts) {
      var msg = blockedStay(rd);
      if (msg) {
        showInline(msg);
        if (typeof window.showNotification === 'function') { try { window.showNotification(msg, 'error'); } catch (e) {} }
        if (typeof hideLoaderFull === 'function') { try { hideLoaderFull(); } catch (e) {} }
        if (opts && typeof opts.onDone === 'function') { try { opts.onDone(); } catch (e) {} }
        return Promise.resolve(null);
      }
      flatRequestPrice(rd);
      return inner.apply(this, arguments);
    };
    Object.keys(inner).forEach(function (k) { try { w[k] = inner[k]; } catch (e) {} });
    w._ejFlexDays = true;
    if (cache) cache.set(inner, w);
    return w;
  }
  try {
    Object.defineProperty(window, 'ejunoSendVendorConfirmation', {
      configurable: true,
      get: function () { return guarded(current); },
      set: function (f) { current = f; }
    });
  } catch (e) {}

  /* ---------- t655u: flat package price for strict packages ---------- */
  function isFlat(vid) {
    try {
      var r = window.ejunoGetStayRules(vid ? String(vid) : undefined);
      return !!(r && r.flexibleDays === false);
    } catch (e) { return false; }
  }
  window.ejunoIsFlatStay = isFlat;
  /* t669u: strict = fixed nights (minimumStayDays) multiplier; flexible = the selected nights */
  function strictNights(vid) {
    try {
      var r = window.ejunoGetStayRules(vid ? String(vid) : undefined);
      return r && r.flexibleDays === false ? num(r.minimumStayDays) || 1 : 0;
    } catch (e) { return 0; }
  }
  function strictTotal(vid) {
    var n = strictNights(vid);
    if (!n) return null;
    var v = selVariant(vid);
    var price = v ? Number(v.price) || 0 : 0;
    return price > 0 ? price * n : null;
  }
  function moneyDE(n) {
    var sym = '\u20ac';
    try { if (typeof window.getCurrencySymbol === 'function') sym = window.getCurrencySymbol() || sym; } catch (e) {}
    n = Math.round((Number(n) || 0) * 100) / 100;
    var whole = Math.abs(n % 1) < 0.005;
    return sym + n.toLocaleString('de-DE', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  }
  window.ejunoStrictNights = strictNights;
  window.ejunoStrictTotal = strictTotal;
  window.ejunoStrictTotalText = function (vid) { var t = strictTotal(vid); return t ? moneyDE(t) : ''; };
  window.ejunoPN = function (nights) { var n = strictNights(); return n ? n : nights; };

  function selVariant(vid) {
    var d = details();
    vid = String(vid || currentVariantId() || '');
    if (!d || !Array.isArray(d.variants) || !vid) return null;
    return d.variants.find(function (x) { return String(x.variantId) === vid || String(x.id) === vid; }) || null;
  }
  function addOnsTotal() {
    try { if (typeof window.getSelectedAddOnsTotal === 'function') return Number(window.getSelectedAddOnsTotal(details())) || 0; } catch (e) {}
    return 0;
  }
  function money(n) { return moneyDE(n); }
  function depositPct() {
    var d = details() || {};
    var p = d.paymentPolicy && d.paymentPolicy.depositPercentage;
    return p !== undefined && p !== null && p !== '' && isFinite(Number(p)) ? Number(p) : 20;
  }

  /* Raw booking data (used by the review step / Request sent summary as a fallback): flat total. */
  function flatRequestPrice(rd) {
    try {
      if (!rd || rd._standaloneAddon || rd.kind === 'standalone_addon' || rd.calculatedPrice == null) return;
      if (!isFlat(rd.variantId)) return;
      var price = strictTotal(rd.variantId) || 0;
      if (!(price > 0)) return;
      var ao = Number(rd.addOnsTotal);
      if (!isFinite(ao)) ao = addOnsTotal();
      rd.basePrice = price;
      rd.calculatedPrice = price + ao;
      rd.priceBasis = 'package';
    } catch (e) {}
  }

  /* Booking card: "Price per Night" -> "Package price (N nights)" with the fixed-stay total for strict packages.
     t681u: every other package (flexible, or no stay rules) shows "Price per Night: <price>" for the selected
     package (plain "Price:" on listings without check-in/check-out dates). No package selected = row hidden. */
  var FLAT_RE = /^Package price/;
  function showRow(box, on) {
    if (!box) return;
    var want = on ? 'block' : 'none';
    if (box.style.getPropertyValue('display') !== want || box.style.getPropertyPriority('display') !== 'important') box.style.setProperty('display', want, 'important');
    if (on && typeof window.ejunoMountBookingSidebarDetails === 'function') {
      var m = document.getElementById('ejuno-booking-details-mount');
      if (m && box.parentNode !== m) { try { window.ejunoMountBookingSidebarDetails(); } catch (e) {} }
    }
  }
  function fixPriceLabel() {
    var l = document.getElementById('perNightPriceLabel');
    if (!l) return;
    var box = document.getElementById('perNightPrice');
    var val = document.getElementById('perNightPriceValue');
    if (document.querySelector('.ejuno-pdp--service')) return;
    if (/per Week/i.test(l.textContent)) return; /* Oliver's Travel weekly price: leave as is */
    var t = strictTotal();
    var lbl, vt;
    if (t) {
      lbl = 'Package price (' + dd(strictNights()) + '):';
      vt = ' ' + money(t);
    } else {
      var v = selVariant();
      var p = v ? Number(v.price) || 0 : 0;
      if (p > 0) {
        lbl = rangeMode() ? 'Price per Night:' : 'Price:';
        vt = ' ' + money(p);
      }
    }
    if (lbl) {
      if (l.textContent !== lbl) l.textContent = lbl;
      if (val && val.textContent !== vt) val.textContent = vt;
      showRow(box, true);
    } else {
      if (FLAT_RE.test(l.textContent)) l.textContent = 'Price per Night:';
      if (val && val.textContent) val.textContent = '';
      showRow(box, false);
    }
  }
  /* Package picker cards, hidden dropdown options and the booking-card Package row: strict = fixed-stay total. */
  function fixPicker() {
    document.querySelectorAll('[data-ejuno-pkg-card]').forEach(function (card) {
      var el = card.querySelector('.ejuno-pkg-card__price');
      if (!el) return;
      if (el._ejOrig == null) el._ejOrig = el.textContent;
      var t = window.ejunoStrictTotalText(card.getAttribute('data-variant-id'));
      var want = t || el._ejOrig;
      if (el.textContent !== want) el.textContent = want;
    });
    var sel = document.getElementById('ejuno-variant-select');
    if (sel) {
      Array.prototype.forEach.call(sel.options, function (o) {
        if (!o.value) return;
        if (o._ejOrig == null) o._ejOrig = o.textContent;
        var t = window.ejunoStrictTotalText(o.value);
        var want = t ? o._ejOrig.replace(/\s+—[\s\S]*$/, '') + ' — ' + t : o._ejOrig;
        if (o.textContent !== want) o.textContent = want;
      });
    }
    var sp = document.querySelector('#ejuno-pkg-summary .ejuno-pkg-summary__price');
    var st = window.ejunoStrictTotalText();
    if (sp && st && sp.textContent !== st) sp.textContent = st;
  }
  function watchPriceLabel() {
    var box = document.getElementById('perNightPrice');
    if (!box || box._ejFlatObs || typeof MutationObserver !== 'function') return;
    box._ejFlatObs = true;
    new MutationObserver(function () { fixPriceLabel(); }).observe(box, { childList: true, characterData: true, subtree: true });
  }

  /* Payment summary (#payment-summary): flat package total, deposit and balance. */
  function fixSummary() {
    var list = dates();
    if (!isFlat() || list.length < 2) return;
    var price = strictTotal() || 0;
    if (!(price > 0)) return;
    var ao = addOnsTotal();
    var total = price + ao;
    var pct = depositPct();
    var dep = (total * pct) / 100;
    var n = strictNights();
    var set = function (id, t) { var el = document.getElementById(id); if (el && el.textContent !== t) el.textContent = t; };
    set('summary-total-price', money(total));
    set('summary-paying-now', money(dep));
    set('summary-remaining-amount', money(total - dep));
    set('summary-price-per-night', money(price));
    var pr = document.getElementById('summary-price-per-night-row');
    if (pr && pr.firstElementChild && pr.firstElementChild.textContent !== 'Package price:') pr.firstElementChild.textContent = 'Package price:';
    set('summary-nights-info', 'Fixed ' + n + '-night package: ' + money(price));
    set('summary-deposit-info', 'Initial deposit: ' + pct + '% of ' + money(total) + ' total');
  }
  (function wrapSummary() {
    var o = window.updatePaymentSummary;
    if (typeof o !== 'function' || o._ejFlat) return;
    var w = function () {
      var r;
      try { r = o.apply(this, arguments); } catch (e) { r = null; }
      if (r && typeof r.then === 'function') return r.then(function (x) { fixSummary(); return x; });
      fixSummary();
      return r;
    };
    w._ejFlat = true;
    window.updatePaymentSummary = w;
  })();

  function refreshPrices() {
    watchPriceLabel();
    fixPriceLabel();
    fixPicker();
    fixSummary();
  }
  window.ejunoRefreshFlatPrice = refreshPrices;
  document.addEventListener('ejuno:package-changed', function () { setTimeout(refreshPrices, 50); setTimeout(refreshPrices, 1500); });
  window.addEventListener('productDetailsLoaded', function () { setTimeout(refreshPrices, 50); });
  window.addEventListener('ejuno:datesConfirmed', function () { setTimeout(refreshPrices, 50); });
  var pTries = 0;
  var pIv = setInterval(function () { refreshPrices(); if (++pTries > 30) clearInterval(pIv); }, 500);

  /* Package switched in place: the switch clears dates (ejuno-package-switch.js); drop stale errors so the new
     package's notice (ejuno-min-stay.js) is the only message shown. */
  function onPackageChange() { showInline(null); }
  document.addEventListener('ejuno:package-changed', onPackageChange);
  window.addEventListener('ejuno:package-changed', onPackageChange);
})();
