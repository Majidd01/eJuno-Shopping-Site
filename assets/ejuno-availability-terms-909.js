/* Trello 909 (reopen, 23 Nov 2026): Terms & Conditions agreement before a venue or service availability request.
   - Shown in the "Review billing address" step (the address modal, and the add-address form when there is no
     saved address), not in the "Plan around this venue" card.
   - Trello 946 (25 Nov 2026): the terms title and body text are no longer shown; only the agreement checkbox remains.
   - "Use current address" / the address form's continue button do nothing until the box is ticked; an inline
     message explains why. The ticked state is shared by every address modal in the same request.
   - Trello 909 (24 Nov 2026): the service "Add to registry" confirm modal gets the same checkbox; its
     "Add to registry" button does nothing until the box is ticked. Each time the modal opens it starts unticked. */
(function () {
  'use strict';
  if (window.__ejunoTerms909) return;
  window.__ejunoTerms909 = true;
  var URL_RE = /^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([\/?#]\S*)?$/i;
  var agreed = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clean(v) {
    v = String(v == null ? '' : v).replace(/\*\*/g, '').trim();
    return /^null( updated)?$/i.test(v) ? '' : v;
  }
  function isService() {
    var pdp = document.querySelector('.ejuno-pdp');
    if (pdp && pdp.classList.contains('ejuno-pdp--service')) return true;
    var pd = window.productDetails || {};
    return /service/i.test(String(pd.vendorType || pd.productType || ''));
  }
  function vendorName() {
    var pd = window.productDetails || {};
    var v = pd.vendor || {};
    return clean(v.companyName || v.name || ((v.firstName || '') + ' ' + (v.lastName || ''))) || 'the vendor';
  }
  /* What to show: the vendor's own terms, else the listing's cancellation/refund rules. */
  function termsContent() {
    var pd = window.productDetails || {};
    var t = clean(pd.termsUrl || pd.termsAndConditionsUrl || pd.tcUrl);
    if (t && URL_RE.test(t) && !/\s/.test(t)) {
      var href = /^https?:\/\//i.test(t) ? t : 'https://' + t;
      return { kind: 'link', href: href, label: t.replace(/^https?:\/\//i, '').replace(/\/$/, '') };
    }
    if (t) return { kind: 'text', text: t };
    var c = clean(pd.cancellationPolicy), r = clean(pd.refundPolicy);
    var parts = [];
    if (c) parts.push(c);
    if (r && r !== c) parts.push(r);
    if (parts.length) return { kind: 'fallback', text: parts.join('\n\n') };
    return { kind: 'none' };
  }

  /* Trello 946 (t752u): show only the agreement checkbox, not the terms title or body text. */
  function blockHtml(id, forRegistry) {
    var kind = forRegistry || isService() ? 'service' : 'venue';
    return '<label class="ejuno-tc909__row" for="' + id + '"><input type="checkbox" id="' + id + '" class="ejuno-tc909__input" ' + (forRegistry ? 'data-ejuno-tc909-reg' : 'data-ejuno-tc909' + (agreed ? ' checked' : '')) + '>' +
      '<span>I have read and agree to the vendor\u2019s Terms &amp; Conditions for this ' + kind + '.</span></label>' +
      '<p class="ejuno-tc909__msg" role="alert" hidden>Please tick the box to agree to the Terms &amp; Conditions before you continue.</p>';
  }

  var seq = 0;
  function decorate(overlay) {
    if (!overlay || overlay.querySelector('.ejuno-tc909')) return;
    var btn = overlay.querySelector('#cdpAddrConfirm, #cdpAddrSubmit');
    if (!btn) return;
    var anchor = overlay.querySelector('.cdp-addr-modal-footer') || overlay.querySelector('.cdp-addr-form-actions') || btn.parentNode;
    var box = document.createElement('div');
    box.className = 'ejuno-tc909';
    box.innerHTML = blockHtml('ejuno-tc909-' + (++seq));
    anchor.parentNode.insertBefore(box, anchor);
  }
  /* Trello 909: "Add to registry" confirm modal (ejuno-service-registry.js). */
  function decorateRegistry(overlay) {
    if (!overlay || overlay.querySelector('.ejuno-tc909')) return;
    var btn = overlay.querySelector('[data-confirm]');
    if (!btn) return;
    var box = document.createElement('div');
    box.className = 'ejuno-tc909 ejuno-tc909--registry';
    box.innerHTML = blockHtml('ejuno-tc909-r' + (++seq), true);
    var body = overlay.querySelector('.ejuno-sr-body');
    if (body) body.appendChild(box);
    else { var actions = overlay.querySelector('.ejuno-sr-actions') || btn.parentNode; actions.parentNode.insertBefore(box, actions); }
  }
  function syncAll() {
    document.querySelectorAll('[data-ejuno-tc909]').forEach(function (i) { i.checked = agreed; });
    if (agreed) document.querySelectorAll('.ejuno-tc909').forEach(function (b) { setErr(b, false); });
  }
  function setErr(box, on) {
    if (!box) return;
    box.classList.toggle('is-error', !!on);
    var m = box.querySelector('.ejuno-tc909__msg');
    if (m) m.hidden = !on;
    var i = box.querySelector('input');
    if (i) i.setAttribute('aria-invalid', on ? 'true' : 'false');
  }

  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('[data-ejuno-tc909]')) {
      agreed = !!e.target.checked;
      syncAll();
    }
  }, true);

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('[data-ejuno-tc909-reg]') && t.checked) setErr(t.closest('.ejuno-tc909'), false);
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    var rb = t && t.closest && t.closest('#ejuno-service-registry-confirm [data-confirm]');
    if (!rb) return;
    var ov = rb.closest('#ejuno-service-registry-confirm');
    var rbox = ov.querySelector('.ejuno-tc909');
    if (!rbox) { decorateRegistry(ov); rbox = ov.querySelector('.ejuno-tc909'); }
    var ri = rbox && rbox.querySelector('[data-ejuno-tc909-reg]');
    if (!ri || ri.checked) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    setErr(rbox, true);
    try { rbox.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (x) {}
    try { ri.focus({ preventScroll: true }); } catch (x) {}
  }, true);

  document.addEventListener('click', function (e) {
    var t = e.target;
    var btn = t && t.closest && t.closest('#cdpAddrConfirm, #cdpAddrSubmit');
    if (!btn) return;
    var overlay = btn.closest('.cdp-addr-overlay') || document;
    var box = overlay.querySelector('.ejuno-tc909');
    if (!box) { decorate(btn.closest('.cdp-addr-overlay')); box = overlay.querySelector('.ejuno-tc909'); }
    if (!box || agreed) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    setErr(box, true);
    try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (x) {}
    try { box.querySelector('input').focus({ preventScroll: true }); } catch (x) {}
  }, true);

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches('.cdp-addr-overlay')) decorate(root);
    else if (root.querySelectorAll) root.querySelectorAll('.cdp-addr-overlay').forEach(decorate);
    if (root.matches && root.matches('#ejuno-service-registry-confirm')) decorateRegistry(root);
    else if (root.querySelectorAll) root.querySelectorAll('#ejuno-service-registry-confirm').forEach(decorateRegistry);
  }
  /* A new request (new availability click) starts unticked again. */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('[data-ejuno-request-booking], #book-me-button') && !document.querySelector('.cdp-addr-overlay')) agreed = false;
  }, true);
  window.ejunoTermsAgreed = function () { return agreed; };

  function start() {
    scan(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) { if (m.addedNodes) m.addedNodes.forEach(scan); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
