/*
 * Trello 947 (t752u / t756u, 2026-11-25): accommodation "Request availability" calendars.
 * Oliver's Travel listings enforce minimum_stay_length from the rate that covers the
 * chosen check-in, but the banner only showed the eJuno package minimum (often shorter).
 * Couples then could not confirm dates. This script:
 *  - shows the rate minimum that will actually be enforced, once a check-in (or the
 *    visible month) is known
 *  - keeps that banner from being overwritten by the package-min script after check-in
 *  - marks checkout days that are too soon for that minimum, so the range can be completed
 *  - warns when a min-length stay from the chosen check-in crosses a disabled date
 */
(function () {
  'use strict';
  if (window.__ejunoAccomStay947) return;
  window.__ejunoAccomStay947 = true;

  function pd() { return window.productDetails || {}; }
  function isOlivers() {
    var p = pd();
    return (window.productSource || p.source) === 'olivers_travel';
  }
  function dwelling() { return window.oliversDwellingData || null; }

  function parseDay(s) {
    if (!s) return null;
    var d = new Date(s);
    if (isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function iso(d) {
    var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    return y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }
  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  /* Same applicable-rate rule as snippets/ejuno-product-booking-scripts.liquid */
  function rateFor(checkIn) {
    var data = dwelling();
    if (!data || !Array.isArray(data.rates) || !data.rates.length) return null;
    var checkInDate = parseDay(checkIn);
    if (!checkInDate) return null;
    var sorted = data.rates.slice().sort(function (a, b) {
      return new Date(a.on_sale_from) - new Date(b.on_sale_from);
    });
    function rateEnd(i) {
      var rate = sorted[i];
      if (rate.on_sale_until) return new Date(rate.on_sale_until);
      if (i < sorted.length - 1) return new Date(sorted[i + 1].on_sale_from);
      return new Date('2099-12-31');
    }
    for (var i = 0; i < sorted.length; i++) {
      var from = new Date(sorted[i].on_sale_from);
      var until = rateEnd(i);
      if (checkInDate >= from && checkInDate < until) return sorted[i];
    }
    return null;
  }

  function rateMin(checkIn) {
    var r = rateFor(checkIn);
    var n = r && Number(r.minimum_stay_length);
    return n && n > 0 ? n : 0;
  }

  function packageMin() {
    try {
      if (typeof window.ejunoGetStayRules === 'function') {
        var r = window.ejunoGetStayRules();
        if (r && r.minimumStayDays) return Number(r.minimumStayDays) || 0;
      }
    } catch (e) {}
    try {
      if (typeof window.ejunoGetMinStayNights === 'function') return Number(window.ejunoGetMinStayNights()) || 0;
    } catch (e) {}
    return Number(pd().minimumStayDays) || 0;
  }

  function enforcedMin(checkIn) {
    return Math.max(packageMin() || 0, rateMin(checkIn) || 0, 0);
  }

  function selectedCheckIn() {
    if (Array.isArray(window.selectedDates) && window.selectedDates[0]) return String(window.selectedDates[0]).slice(0, 10);
    var el = document.querySelector('.day.selected[data-date], [data-date].selected, [data-date].is-checkin');
    return el ? el.getAttribute('data-date') : null;
  }

  function visibleMonthDate() {
    var ys = document.getElementById('year-select');
    var ms = document.getElementById('month-select');
    if (ys && ms) {
      var y = parseInt(ys.value, 10);
      var m = parseInt(ms.value, 10); // 0-based in some UIs
      if (!isNaN(y)) {
        if (isNaN(m)) m = 0;
        if (m > 11) m = m - 1;
        return iso(new Date(y, m, 15));
      }
    }
    var day = document.querySelector('.day[data-date]:not(.disabled)');
    return day ? day.getAttribute('data-date') : null;
  }

  function bannerElements() {
    return document.querySelectorAll('.ejuno-min-stay, [data-ejuno-min-stay]');
  }

  function bannerShowsMin(min) {
    if (!min) return true;
    var ok = false;
    bannerElements().forEach(function (el) {
      var t = (el.innerText || '').replace(/\s+/g, ' ');
      if (t.indexOf(String(min)) !== -1) ok = true;
    });
    return ok;
  }

  function setBanner(min, varies) {
    var notes = bannerElements();
    if (!notes.length || !min) return;
    var label = 'Minimum stay: <strong>' + min + ' night' + (min === 1 ? '' : 's') + '</strong>';
    if (varies) label += ' for these dates';
    else if (isOlivers() && rateMin(visibleMonthDate() || selectedCheckIn()) && rateMin(visibleMonthDate() || selectedCheckIn()) !== packageMin()) {
      label += ' (varies by date)';
    } else {
      label += ' (flexible dates allowed).';
    }
    notes.forEach(function (el) {
      if (el.classList.contains('ejuno-min-stay--strict')) return;
      el.setAttribute('data-ejuno-947-min', String(min));
      var span = el.querySelector('span');
      var html = label;
      if (span) span.innerHTML = html;
      else el.innerHTML = el.querySelector('svg') ? el.querySelector('svg').outerHTML + '<span>' + html + '</span>' : html;
    });
  }

  function markCheckoutDays(checkIn, min) {
    if (!checkIn || !min) return;
    var start = parseDay(checkIn);
    if (!start) return;
    var firstOk = addDays(start, min);
    var firstOkIso = iso(firstOk);
    var days = document.querySelectorAll('.day[data-date]');
    var firstOkEl = document.querySelector('.day[data-date="' + firstOkIso + '"]');
    var gapBlocked = false;
    days.forEach(function (el) {
      var ds = el.getAttribute('data-date');
      var d = parseDay(ds);
      if (!d) return;
      el.classList.remove('ejuno-947-too-short');
      if (d > start && d < firstOk) {
        el.classList.add('ejuno-947-too-short');
        if (/\bdisabled\b|\bunavailable\b/.test(el.className || '')) gapBlocked = true;
      }
    });
    var okBlocked = firstOkEl && /\bdisabled\b|\bunavailable\b/.test(firstOkEl.className || '');
    var msg = document.getElementById('ejuno-947-stay-hint');
    if (!msg) {
      var anchor = document.querySelector('.ejuno-min-stay, #ejuno-dates-status, .ejuno-dates-modal .modal-body');
      if (anchor) {
        msg = document.createElement('p');
        msg.id = 'ejuno-947-stay-hint';
        msg.style.cssText = 'margin:0 0 12px;font-size:13px;color:#6f655d;';
        anchor.insertAdjacentElement('afterend', msg);
      }
    }
    if (msg) {
      if (okBlocked || gapBlocked) {
        msg.textContent = 'A ' + min + '-night stay is not available from this check-in. Please pick another check-in date.';
        msg.hidden = false;
      } else {
        msg.textContent = 'Check-out must be on or after ' + firstOk.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' (' + min + ' night' + (min === 1 ? '' : 's') + ').';
        msg.hidden = false;
      }
    }
  }

  function injectCss() {
    if (document.getElementById('ejuno-947-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-947-css';
    s.textContent = '.day.ejuno-947-too-short{opacity:.38;pointer-events:none;}';
    document.head.appendChild(s);
  }

  var lastMin = 0;
  var lastVaries = false;

  function refresh() {
    injectCss();
    watchBanner();
    var checkIn = selectedCheckIn();
    var probe = checkIn || visibleMonthDate();
    var min = enforcedMin(probe);
    var varies = !!(checkIn && isOlivers() && rateMin(checkIn) > packageMin());
    lastMin = min > 1 ? min : 0;
    lastVaries = varies;
    /* Trello 949: a 1-night minimum is no minimum - no banner, no checkout hint, no blocked days */
    if (min > 1) setBanner(min, varies);
    if (checkIn && min > 1) markCheckoutDays(checkIn, min);
    else {
      document.querySelectorAll('.day.ejuno-947-too-short').forEach(function (el) { el.classList.remove('ejuno-947-too-short'); });
      var msg = document.getElementById('ejuno-947-stay-hint');
      if (msg) msg.hidden = true;
    }
  }

  var t = null;
  var writing = false;
  var pending = false;
  function schedule() {
    if (t) clearTimeout(t);
    t = setTimeout(refresh, 80);
  }

  function watchBanner() {
    if (window.__ejuno947BannerObs) return;
    var root = document.body;
    if (!root) return;
    window.__ejuno947BannerObs = new MutationObserver(function () {
      if (writing) { pending = true; return; }
      if (lastMin && !bannerShowsMin(lastMin)) {
        schedule();
        return;
      }
      schedule();
    });
    window.__ejuno947BannerObs.observe(root, { childList: true, subtree: true, characterData: true });
  }

  var _setBanner = setBanner;
  setBanner = function (min, varies) {
    writing = true;
    try { _setBanner(min, varies); } finally {
      setTimeout(function () {
        writing = false;
        if (pending || (min && !bannerShowsMin(min))) {
          pending = false;
          schedule();
        }
      }, 50);
    }
  };

  function reassert() {
    if (lastMin && !bannerShowsMin(lastMin)) setBanner(lastMin, lastVaries);
  }

  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('.day[data-date], [data-ejuno-open-dates], #book-me-button, [data-ejuno-request-booking], .ejuno-pkg-card, select')) {
      schedule();
      setTimeout(refresh, 200);
      setTimeout(refresh, 450);
      setTimeout(reassert, 700);
    }
  }, true);
  document.addEventListener('change', function (e) {
    if (e.target && (e.target.id === 'month-select' || e.target.id === 'year-select' || (e.target.closest && e.target.closest('#ejuno-variant-select, .ejuno-booking-package-field')))) schedule();
  });
  window.addEventListener('productDetailsLoaded', schedule);
  var tries = 0;
  var iv = setInterval(function () { tries++; refresh(); if (tries > 40) clearInterval(iv); }, 400);
})();
