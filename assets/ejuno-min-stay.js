/*
 * Trello 865 (2026-11-17): show the vendor's minimum stay on the PDP.
 * Standalone, read-only display. Uses the same value the booking scripts enforce
 * (window.ejunoGetMinStayNights: variant/product minimumStayDays for stay-mode listings).
 * t654u (2026-11-17): Flexible Days. When assets/ejuno-flexible-days.js is loaded, the selected package's
 * rules come from window.ejunoGetStayRules(): strict packages say "exactly X nights", flexible ones
 * "Minimum stay: X nights (flexible dates allowed)". Nothing is shown until a package is selected.
 */
(function () {
  'use strict';
  if (window.__ejunoMinStay865) return;
  window.__ejunoMinStay865 = true;

  function css() {
    if (document.getElementById('ejuno-min-stay-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-min-stay-css';
    s.textContent = [
      '.ejuno-min-stay{display:flex;align-items:center;gap:8px;margin:8px 0 0;padding:9px 12px;border:1px solid var(--line,#ded5ca);border-radius:12px;background:rgba(122,63,82,.06);font-size:13px;line-height:1.4;color:var(--ink,#201c19);}',
      '.ejuno-min-stay[hidden]{display:none!important;}',
      '.ejuno-min-stay svg{flex:0 0 auto;width:16px;height:16px;color:#7A3F52;}',
      '.ejuno-min-stay strong{font-weight:600;}',
      '.ejuno-dates-modal .ejuno-min-stay{margin:0 0 14px;}',
      '.ejuno-min-stay small{display:block;margin-top:2px;font-size:12px;color:var(--muted,#6f655d);}',
      '.ejuno-min-stay--strict{border-color:rgba(122,63,82,.45);background:rgba(122,63,82,.1);align-items:flex-start;}',
      '.ejuno-min-stay--strict svg{margin-top:1px;}',
    ].join('');
    document.head.appendChild(s);
  }

  var ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  function nights() {
    try {
      if (typeof window.ejunoGetMinStayNights === 'function') return Number(window.ejunoGetMinStayNights()) || 0;
    } catch (e) {}
    return 0;
  }

  var LOCK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/></svg>';

  function dd(n) {
    return n + ' night' + (n === 1 ? '' : 's'); // t659u: nights, never days
  }

  /* { minimumStayDays, flexibleDays } for the selected package, or null (no note). */
  function rules() {
    if (typeof window.ejunoGetStayRules === 'function') {
      try {
        var r = window.ejunoGetStayRules();
        if (!r) return null;
        return r.flexibleDays === false || r.minimumStayDays > 1 ? r : null;
      } catch (e) {
        return null;
      }
    }
    var n = nights();
    return n ? { minimumStayDays: n, flexibleDays: true } : null;
  }

  function noteHtml(r) {
    var n = r.minimumStayDays;
    if (r.flexibleDays === false) {
      return LOCK + '<span>This package requires a stay of <strong>exactly ' + dd(n) + '</strong>.<small>Choose your check-in date and check-out is set automatically.</small></span>';
    }
    return ICON + '<span>Minimum stay: <strong>' + dd(n) + '</strong> (flexible dates allowed).</span>';
  }

  function ensureNote(id, anchor, where) {
    var el = document.getElementById(id);
    if (!el && anchor) {
      el = document.createElement('p');
      el.id = id;
      el.className = 'ejuno-min-stay';
      el.setAttribute('data-ejuno-min-stay', '');
      anchor.insertAdjacentElement('afterend', el);
    }
    return el;
  }

  function setNote(el, r) {
    if (!el) return;
    if (r) {
      var html = noteHtml(r);
      if (el.innerHTML !== html) el.innerHTML = html;
      el.classList.toggle('ejuno-min-stay--strict', r.flexibleDays === false);
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }

  function termsRow(r) {
    var sec = document.getElementById('ejuno-ld-terms');
    var row = document.querySelector('[data-ejuno-min-stay-row]');
    if (!r || !sec) {
      if (row) row.remove();
      return;
    }
    var dl = sec.querySelector('dl');
    if (!dl) return;
    if (!row || !dl.contains(row)) {
      if (row) row.remove();
      row = document.createElement('div');
      row.className = 'ejuno-ld__row';
      row.setAttribute('data-ejuno-min-stay-row', '');
      row.innerHTML = '<dt>Minimum stay</dt><dd></dd>';
      dl.appendChild(row);
    }
    var strict = r.flexibleDays === false;
    var label = strict ? 'Exactly ' + dd(r.minimumStayDays) + ' per booking (fixed dates)' : dd(r.minimumStayDays) + ' minimum per booking';
    var dt = row.querySelector('dt');
    var dtText = strict ? 'Stay length' : 'Minimum stay';
    if (dt && dt.textContent !== dtText) dt.textContent = dtText;
    var ddEl = row.querySelector('dd');
    if (ddEl && ddEl.textContent !== label) ddEl.textContent = label;
  }

  function apply() {
    css();
    var n = rules();
    var dateBtn = document.querySelector('#ejuno-request-availability [data-ejuno-open-dates]');
    setNote(ensureNote('ejuno-min-stay-card', dateBtn, 'after'), n);
    var title = document.getElementById('ejuno-dates-title');
    var status = document.getElementById('ejuno-dates-status');
    setNote(ensureNote('ejuno-min-stay-modal', status || title, 'after'), n);
    termsRow(n);
  }

  var timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(apply, 60);
  }

  window.addEventListener('productDetailsLoaded', schedule);
  window.addEventListener('ejuno:package-changed', schedule);
  document.addEventListener('ejuno:package-changed', schedule);
  document.addEventListener('change', function (e) {
    if (e.target && e.target.closest && e.target.closest('#ejuno-variant-select, [name="id"], .ejuno-booking-package-field')) schedule();
  });
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('[data-ejuno-open-dates], .ejuno-booking-package-field, [data-ejuno-package]')) {
      schedule();
      setTimeout(apply, 400);
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule);
  else schedule();
  // Listing details and the booking card render asynchronously; re-apply for a short while.
  var tries = 0;
  var iv = setInterval(function () {
    tries++;
    apply();
    if (tries > 30) clearInterval(iv);
  }, 500);
  window.ejunoApplyMinStay = apply;
})();
