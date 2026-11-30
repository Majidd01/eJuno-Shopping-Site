/*
 * Trello 943 (t752u, 2026-11-25): show package / variant names with the first letter capitalised
 * on the shopping site, whatever the vendor typed. Does not change stored data.
 * Vendor Portal entry is out of theme scope.
 */
(function () {
  'use strict';
  if (window.__ejunoPkgCase943) return;
  window.__ejunoPkgCase943 = true;

  var SEL = [
    '.ejuno-pkg-card__name',
    '.ejuno-cart-page__variant',
    '.ejuno-cart-line__variant',
    '[data-ejuno-pkg-summary-name]',
    '.ejuno-booking-package-summary [data-name]',
    '.ejuno-pr-modal [data-package-name]'
  ].join(',');

  function cap(s) {
    s = String(s == null ? '' : s);
    if (!s) return s;
    // Leave leading whitespace; uppercase the first letter/mark in the name.
    var m = s.match(/^(\s*)([\s\S]*)$/);
    if (!m || !m[2]) return s;
    return m[1] + m[2].charAt(0).toUpperCase() + m[2].slice(1);
  }

  function applyNode(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.dataset && el.dataset.ejunoCap943 === '1') return;
    // Don't rewrite if the element contains child elements other than text (e.g. prices).
    if (el.children && el.children.length) return;
    var t = (el.textContent || '').trim();
    if (!t || t === 'Default Title') return;
    var next = cap(el.textContent);
    if (next !== el.textContent) el.textContent = next;
    if (el.dataset) el.dataset.ejunoCap943 = '1';
  }

  function applySelect(sel) {
    if (!sel) return;
    Array.prototype.forEach.call(sel.options || [], function (opt) {
      if (opt.dataset && opt.dataset.ejunoCap943 === '1') return;
      var raw = opt.text;
      if (!raw) return;
      // "name — €123" or just the name
      var parts = raw.split(/\s+[—–-]\s+/);
      if (parts[0]) parts[0] = cap(parts[0]);
      var next = parts.length > 1 ? parts[0] + ' — ' + parts.slice(1).join(' — ') : parts[0];
      if (next !== raw) opt.text = next;
      if (opt.dataset) opt.dataset.ejunoCap943 = '1';
    });
  }

  function run(root) {
    root = root && root.querySelectorAll ? root : document;
    if (root.nodeType === 1 && root.matches && root.matches(SEL)) applyNode(root);
    if (root.querySelectorAll) root.querySelectorAll(SEL).forEach(applyNode);
    var selects = [];
    if (root.matches && root.matches('#ejuno-variant-select, #ejuno-commerce-variant-select, .ejuno-booking-select')) selects.push(root);
    if (root.querySelectorAll) {
      root.querySelectorAll('#ejuno-variant-select, #ejuno-commerce-variant-select, .ejuno-booking-select').forEach(function (s) { selects.push(s); });
    }
    selects.forEach(applySelect);
  }

  function start() {
    run(document);
    try {
      new MutationObserver(function (list) {
        list.forEach(function (m) {
          if (m.addedNodes) m.addedNodes.forEach(function (n) { if (n.nodeType === 1) run(n); });
        });
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
