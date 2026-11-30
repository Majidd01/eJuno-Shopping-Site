/*
 * Trello 922 (2026-11-24): multi-day booking for services and venues + /vendor-confirmation payload per backend contract.
 * - Services and venues without overnight stay (single-date calendar) can now pick a start date and an end date:
 *   1st tap = start (single-day booking is still valid), tap a later date = end date (every day in between must be free),
 *   any other tap starts over. Overnight-stay venues keep their check-in / check-out calendar.
 * - Payload sent to /vendor-confirmation (outermost builder, whatever wraps it):
 *     date = first day; endDate = last day, ONLY when more than one day is booked (check-out date for stays);
 *     checkInDate / checkOutDate are no longer sent (endDate replaces them), EXCEPT accommodation (check-in /
 *     check-out listings, Trello 949): those keep the pre-922 payload with checkInDate + checkOutDate;
 *     add-ons: datesOfBooking kept inside the booked range, numberOfDays = datesOfBooking.length, noOfPersons for bundle;
 *     services: capacity (bundle) + billingAddress + shippingAddress; standalone add-ons: never an endDate.
 * - Price: a multi-day booking is the daily price x the booked days (Trello 922 QA, 24 Nov: every price type); stays keep per-night pricing.
 * Hooks only (window.ejunoStayDayClick chain, ejunoBuildVendorConfirmationPayload / ejunoSendVendorConfirmation wrappers).
 */
(function () {
  'use strict';
  if (window.__ejuno922) return;
  window.__ejuno922 = true;
  var DAY = 86400000;

  function sel() {
    try { if (typeof window.getCdpSelectedDates === 'function') { var s = window.getCdpSelectedDates(); if (Array.isArray(s)) return s; } } catch (e) {}
    try { if (typeof selectedDates !== 'undefined' && Array.isArray(selectedDates)) return selectedDates; } catch (e) {}
    return Array.isArray(window.selectedDates) ? window.selectedDates : [];
  }
  function setSel(arr) {
    try { selectedDates = arr; return; } catch (e) {}
    var s = sel(); s.length = 0; Array.prototype.push.apply(s, arr);
  }
  function pd() {
    if (window.productDetails) return window.productDetails;
    try { if (typeof productDetails !== 'undefined') return productDetails; } catch (e) {}
    return null;
  }
  function src() {
    try { if (typeof productSource !== 'undefined' && productSource) return productSource; } catch (e) {}
    return window.productSource || '';
  }
  function rangeOn() {
    try { return typeof window.usesCheckInCheckOutDates === 'function' && !!window.usesCheckInCheckOutDates(); } catch (e) { return false; }
  }
  /* Multi-day (start/end) mode: single-date calendars of internal services and venues */
  function multiDayMode() {
    if (rangeOn()) return false;
    if (src() === 'olivers_travel') return false;
    return !!pd();
  }
  window.ejunoMultiDayMode = multiDayMode;
  function d10(d) { return d ? String(d).slice(0, 10) : ''; }
  function ms(d) { return Date.parse(d10(d) + 'T00:00:00Z'); }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function daysBetweenIncl(a, b) { return Math.round((ms(b) - ms(a)) / DAY) + 1; }
  function fmt(d) {
    try { return new Date(d10(d) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; }
  }
  /* Booked days: inclusive for start/end bookings, nights for stays */
  window.ejunoBookedDays = function () {
    var s = sel();
    if (!s.length) return 0;
    if (s.length < 2) return 1;
    if (rangeOn()) return Math.max(1, Math.round((ms(s[s.length - 1]) - ms(s[0])) / DAY));
    return Math.max(1, daysBetweenIncl(s[0], s[s.length - 1]));
  };
  /* Trello 922 QA (Memoona, 24 Nov): a multi-day venue / service booking is the daily price x the number of
   * selected days (per-event / per-booking prices included); deposit and balance follow that total.
   * Only used when more than one day is booked. */
  function perDayPricing() {
    return true;
  }
  window.ejunoPerDayPricing = perDayPricing;

  function hintBox() {
    var el = document.getElementById('ejuno-922-hint');
    if (el) return el;
    var anchor = document.getElementById('selected-date-div');
    if (!anchor || !anchor.parentNode) return null;
    el = document.createElement('p');
    el.id = 'ejuno-922-hint';
    el.className = 'ejuno-922-hint';
    el.style.cssText = 'margin:6px 0 0;font-size:13px;line-height:1.4;color:#666;';
    anchor.parentNode.insertBefore(el, anchor.nextSibling);
    return el;
  }
  function showSummary() {
    var s = sel(), box = document.getElementById('selected-date-div'), h = hintBox();
    if (!s.length) { if (h) h.textContent = ''; return; }
    if (s.length >= 2) {
      var n = daysBetweenIncl(s[0], s[s.length - 1]);
      if (box) box.textContent = fmt(s[0]) + ' – ' + fmt(s[s.length - 1]) + ' (' + n + ' days)';
      if (h) h.textContent = 'Tap any date to start again.';
    } else {
      if (box) box.textContent = 'Selected date: ' + fmt(s[0]);
      if (h) h.textContent = 'Booking more than one day? Tap your last day on the calendar.';
    }
  }
  /* Trello 922 QA (Memoona, 24 Nov): the chips under the calendar list EVERY selected day of a multi-day
   * booking (e.g. 5, 6 and 7 Jul), not only the first one. x on the last day keeps the first day; x on the
   * first day clears the dates; days in between have no x (pick a new range instead). */
  function allDays(a, b) { var out = []; for (var t = ms(a); t <= ms(b); t += DAY) out.push(iso(t)); return out; }
  var chipBusy = false;
  function renderAllDateChips() {
    if (chipBusy || !multiDayMode()) return;
    var c = document.getElementById('selected-dates-container');
    var s = sel();
    if (!c || s.length < 2) return;
    var days = allDays(s[0], s[s.length - 1]);
    var key = days[0] + '|' + days[days.length - 1];
    if (c.getAttribute('data-ej922-chips') === key && c.querySelectorAll('.ejuno-selected-date-chip').length === days.length) return;
    chipBusy = true;
    try {
      c.innerHTML = '';
      c.hidden = false;
      c.setAttribute('data-ej922-chips', key);
      var wrap = document.createElement('div');
      wrap.className = 'ejuno-selected-dates-chips ejuno-922-all-dates';
      days.forEach(function (d, i) {
        var edge = i === 0 || i === days.length - 1;
        var chip = document.createElement(edge ? 'button' : 'span');
        if (edge) chip.type = 'button';
        chip.className = 'ejuno-selected-date-chip';
        chip.setAttribute('data-date', d);
        chip.innerHTML = '<span class="ejuno-selected-date-chip__label"><em></em></span>' + (edge ? '<span class="ejuno-selected-date-chip__remove" aria-hidden="true">&times;</span>' : '');
        chip.querySelector('em').textContent = fmt(d);
        if (edge) {
          chip.setAttribute('aria-label', 'Remove ' + fmt(d));
          chip.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (i === 0) {
              if (typeof window.ejunoClearBookingDates === 'function') { window.ejunoClearBookingDates(false); }
              else { setSel([]); }
              c.removeAttribute('data-ej922-chips');
              showSummary();
              return;
            }
            setSel([days[0]]);
            document.querySelectorAll('.day.selected, .day.in-range').forEach(function (el) { el.classList.remove('selected', 'in-range'); });
            var st = document.querySelector('.day[data-date="' + days[0] + '"]'); if (st) st.classList.add('selected');
            c.removeAttribute('data-ej922-chips');
            chipBusy = true; c.innerHTML = ''; chipBusy = false;
            afterChange();
            renderSingle(c, days[0]);
          });
        }
        wrap.appendChild(chip);
      });
      c.appendChild(wrap);
      var note = document.createElement('p');
      note.className = 'ejuno-selected-dates-hint';
      note.textContent = days.length + ' days selected';
      c.appendChild(note);
    } finally { chipBusy = false; }
  }
  function renderSingle(c, d) {
    if (!c || c.querySelector('.ejuno-selected-date-chip')) return;
    c.hidden = false;
    var wrap = document.createElement('div'); wrap.className = 'ejuno-selected-dates-chips';
    var chip = document.createElement('span'); chip.className = 'ejuno-selected-date-chip';
    chip.innerHTML = '<span class="ejuno-selected-date-chip__label"><em></em></span>'; chip.querySelector('em').textContent = fmt(d);
    wrap.appendChild(chip); c.appendChild(wrap);
  }
  window.ejuno922RenderDateChips = renderAllDateChips;
  function watchChips() {
    var c = document.getElementById('selected-dates-container');
    if (!c || c.__ej922obs || typeof MutationObserver !== 'function') return;
    c.__ej922obs = new MutationObserver(function () {
      if (chipBusy) return;
      c.removeAttribute('data-ej922-chips');
      setTimeout(renderAllDateChips, 0);
    });
    c.__ej922obs.observe(c, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchChips); else watchChips();
  window.addEventListener('load', watchChips);
  function afterChange() {
    ['renderVariantAddOns', 'refreshAddonStandaloneButtons', 'updatePerNightPrice'].forEach(function (k) {
      if (typeof window[k] === 'function') { try { window[k](); } catch (e) {} }
    });
    try { if (typeof updatePaymentSummary === 'function') updatePaymentSummary(); } catch (e) {}
    try { if (typeof refreshSelectedDatesModalUI === 'function') refreshSelectedDatesModalUI(); } catch (e) {}
    try { if (typeof window.ejunoRefreshCalendar !== 'function' && typeof toggleConfirmButton === 'function') toggleConfirmButton(); } catch (e) {}
    showSummary();
    watchChips(); renderAllDateChips();
    try { window.dispatchEvent(new CustomEvent('ejuno:922datesChanged', { detail: { dates: sel().slice() } })); } catch (e) {}
  }
  function notify(msg) {
    try { if (typeof showNotification === 'function') { showNotification(msg, 'error'); return; } } catch (e) {}
    if (typeof window.showNotification === 'function') window.showNotification(msg, 'error');
  }
  function rangeBlocked(a, b) {
    try { if (typeof hasDisabledDatesInRange === 'function' && hasDisabledDatesInRange(a, b)) return true; } catch (e) {}
    for (var t = ms(a) + DAY; t < ms(b); t += DAY) {
      var e = document.querySelector('.day[data-date="' + iso(t) + '"]');
      if (e && (e.classList.contains('disabled') || e.classList.contains('reserved'))) return true;
      try { if (typeof isDateDisabled === 'function' && isDateDisabled(iso(t))) return true; } catch (er) {}
    }
    return false;
  }
  function highlight(a, b) {
    try { if (typeof highlightDateRange === 'function') { highlightDateRange(a, b); return; } } catch (e) {}
    document.querySelectorAll('.day.selected, .day.in-range').forEach(function (el) { el.classList.remove('selected', 'in-range'); });
    for (var t = ms(a); t <= ms(b); t += DAY) {
      var el = document.querySelector('.day[data-date="' + iso(t) + '"]');
      if (el) el.classList.add(t === ms(a) || t === ms(b) ? 'selected' : 'in-range');
    }
  }

  /* Calendar click: chain in front of the existing hook (flexible-days) */
  var prevHook = window.ejunoStayDayClick;
  window.ejunoStayDayClick = function (dayEl, ds, toggle) {
    if (!multiDayMode() || typeof toggle !== 'function') {
      return typeof prevHook === 'function' ? prevHook.apply(this, arguments) : false;
    }
    if (dayEl && (dayEl.classList.contains('disabled') || dayEl.classList.contains('reserved'))) return false;
    var s = sel();
    if (s.length === 1 && ms(ds) > ms(s[0])) {
      if (rangeBlocked(s[0], ds)) {
        notify('Some days between ' + fmt(s[0]) + ' and ' + fmt(ds) + ' are not available. Please choose dates with no unavailable days in between.');
        return true;
      }
      setSel([d10(s[0]), d10(ds)]);
      highlight(s[0], ds);
      afterChange();
      return true;
    }
    if (s.length) {
      setSel([]);
      document.querySelectorAll('.day.selected, .day.in-range').forEach(function (el) { el.classList.remove('selected', 'in-range'); });
    }
    toggle(dayEl, ds);
    showSummary();
    return true;
  };
  /* keep in-range highlight after month re-render */
  var mo = new MutationObserver(function () {
    if (!multiDayMode()) return;
    var s = sel();
    if (s.length >= 2 && !document.querySelector('.day.in-range') && daysBetweenIncl(s[0], s[s.length - 1]) > 2) {
      mo.disconnect(); highlight(s[0], s[s.length - 1]); obs();
    }
  });
  function obs() { var c = document.getElementById('calendar'); if (c) mo.observe(c, { childList: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', obs); else obs();

  /* Add-on day choices for start-end bookings include the last day (stays keep nights only) */
  var prevAvail = window.getAddOnAvailableDates;
  if (typeof prevAvail === 'function') {
    window.getAddOnAvailableDates = function () {
      if (!multiDayMode()) return prevAvail.apply(this, arguments);
      var s = sel();
      if (s.length < 2) return s.map(d10);
      var out = [];
      for (var t = ms(s[0]); t <= ms(s[s.length - 1]); t += DAY) out.push(iso(t));
      return out;
    };
  }

  /* ---------- payload ---------- */
  function endFrom(r, start) {
    var cands = [r && r.endDate, r && (r.checkOutDate || r.checkoutDate)];
    var s = sel();
    if (s.length >= 2) cands.push(s[s.length - 1]);
    for (var i = 0; i < cands.length; i++) { var e = d10(cands[i]); if (e && start && ms(e) > ms(start)) return e; }
    return '';
  }
  function fixAddons(list, start, end, stay) {
    if (!Array.isArray(list)) return list;
    return list.map(function (a) {
      var o = Object.assign({}, a);
      var ds = (Array.isArray(o.datesOfBooking) ? o.datesOfBooking : []).map(d10).filter(Boolean);
      /* the add-on days the couple picked are the source of truth (older helpers drop the last day of a start-end booking) */
      var picked = end && !stay ? (window.selectedAddOnDates || {})[String(o.addonId || '')] : null;
      if (Array.isArray(picked) && picked.length) ds = picked.map(d10).filter(Boolean);
      if (start) {
        var lo = ms(start), hi = end ? ms(end) : lo;
        ds = ds.filter(function (d) { var t = ms(d); return t >= lo && (stay && end ? t < hi : t <= hi); });
        if (!ds.length) ds = [start];
      }
      ds = ds.filter(function (d, i, arr) { return arr.indexOf(d) === i; }).sort();
      o.datesOfBooking = ds;
      o.numberOfDays = ds.length || 1;
      if (String(o.priceType).toLowerCase() === 'bundle') o.noOfPersons = Number(o.noOfPersons) || 1;
      else delete o.noOfPersons;
      return o;
    });
  }
  var ORDER = ['kind', 'shopifyProductId', 'variantId', 'date', 'endDate', 'capacity', 'billingAddress', 'shippingAddress', 'selectedAddOns'];
  /* Trello 949 / t758u (2026-11-25): accommodation (check-in / check-out) requests keep the pre-922 payload
     the backend accepts: date = check-in, checkInDate + checkOutDate, add-ons exactly as the booking scripts
     build them, and no endDate. The backend rejects date + endDate for accommodation
     ("For accommodation, please use check-in and check-out dates."). Venues and services keep the 922 shape. */
  var ACC_ORDER = ['kind', 'shopifyProductId', 'variantId', 'date', 'billingAddress', 'selectedAddOns', 'checkInDate', 'checkOutDate'];
  function accommodationShape(r, out, start, end) {
    var o = Object.assign({}, out);
    delete o.endDate; delete o.checkoutDate;
    var ci = d10(o.checkInDate || (r && r.checkInDate)) || start;
    var co = d10(o.checkOutDate || (r && (r.checkOutDate || r.checkoutDate))) || end;
    delete o.checkInDate; delete o.checkOutDate;
    if (ci && co && ms(co) > ms(ci)) { o.checkInDate = ci; o.checkOutDate = co; if (!o.date) o.date = ci; }
    var res = {};
    ACC_ORDER.forEach(function (k) { if (o[k] !== undefined) res[k] = o[k]; });
    Object.keys(o).forEach(function (k) { if (res[k] === undefined && o[k] !== undefined) res[k] = o[k]; });
    return res;
  }
  window.ejunoAccommodationPayload = accommodationShape;
  function shape(r, out) {
    if (!out || typeof out !== 'object') return out;
    var standalone = out.kind === 'standalone_addon' || !!(r && r._standaloneAddon);
    var start = d10(out.date);
    var end = standalone ? '' : endFrom(r, start);
    var stay = rangeOn();
    if (stay && !standalone) return accommodationShape(r, out, start, end);
    var o = Object.assign({}, out);
    delete o.checkInDate; delete o.checkOutDate; delete o.checkoutDate; delete o.endDate;
    if (end) o.endDate = end;
    if (o.selectedAddOns) o.selectedAddOns = fixAddons(o.selectedAddOns, start, standalone ? '' : end, stay);
    if (o.capacity != null) { var c = Number(o.capacity); if (c > 0) o.capacity = c; else delete o.capacity; }
    /* per-day / per-night listings: the request price follows the booked days */
    if (end && !stay && perDayPricing() && Number(o.basePrice) > 0 && o.calculatedPrice != null) {
      var days = daysBetweenIncl(start, end), cap = Number(o.capacity) || 1;
      var ao = 0; try { if (typeof getSelectedAddOnsTotal === 'function') ao = Number(getSelectedAddOnsTotal(pd())) || 0; } catch (e) {}
      o.calculatedPrice = Number(o.basePrice) * cap * days + ao;
    }
    var res = {};
    ORDER.forEach(function (k) { if (o[k] !== undefined) res[k] = o[k]; });
    Object.keys(o).forEach(function (k) { if (res[k] === undefined && o[k] !== undefined) res[k] = o[k]; });
    return res;
  }
  window.ejuno922ShapePayload = shape;
  var buildCur = window.ejunoBuildVendorConfirmationPayload;
  var buildCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function wrapBuild(inner) {
    if (typeof inner !== 'function') return inner;
    if (buildCache && buildCache.has(inner)) return buildCache.get(inner);
    var w = function (r) { return shape(r, inner.apply(this, arguments)); };
    Object.keys(inner).forEach(function (k) { try { w[k] = inner[k]; } catch (e) {} });
    w._ej922 = true;
    if (buildCache) buildCache.set(inner, w);
    return w;
  }
  try {
    Object.defineProperty(window, 'ejunoBuildVendorConfirmationPayload', {
      configurable: true,
      get: function () { return wrapBuild(buildCur); },
      set: function (f) { buildCur = f; }
    });
  } catch (e) {}
  /* Raw request gets endDate too, so the payment review and request summary show the whole range */
  function addEnd(rd) {
    if (!rd || typeof rd !== 'object' || rd._standaloneAddon || rd.kind === 'standalone_addon') return rd;
    var start = d10(rd.date || rd.checkInDate || sel()[0]);
    var end = endFrom(rd, start);
    if (end) rd.endDate = end; else delete rd.endDate;
    return rd;
  }
  window.ejuno922AddEndDate = addEnd;
  /* Outermost layer on ejunoSendVendorConfirmation (same getter pattern as flexible-days), so every wrapper
     (payment review 791, 818, 779, flexible days) sees the endDate. */
  var sendCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function wrapSendFn(inner) {
    if (typeof inner !== 'function' || inner._ej922send) return inner;
    if (sendCache && sendCache.has(inner)) return sendCache.get(inner);
    var w = function (rd, opts) { return inner.call(this, addEnd(rd), opts); };
    Object.keys(inner).forEach(function (k) { try { w[k] = inner[k]; } catch (e) {} });
    w._ej922send = true;
    if (sendCache) sendCache.set(inner, w);
    return w;
  }
  try {
    var desc = Object.getOwnPropertyDescriptor(window, 'ejunoSendVendorConfirmation');
    var sendCur = desc && !desc.get ? desc.value : undefined;
    var g = desc && desc.get, st = desc && desc.set;
    Object.defineProperty(window, 'ejunoSendVendorConfirmation', {
      configurable: true,
      get: function () { return wrapSendFn(g ? g.call(window) : sendCur); },
      set: function (f) { if (st) st.call(window, f); else sendCur = f; }
    });
  } catch (e) {}
})();
