/* Trello 926: shop (catalog) products with several options start with no option chosen.
   Venues and services are left alone (their packages already start with "Select a package").
   Until the shopper picks an option, Add to cart / Add to registry / Add to Wedding Plan are blocked
   and a message is shown. A ?variant= link still opens with that option chosen. */
(function () {
  var SEL_ID = 'ejuno-commerce-variant-select';
  var ACTIONS = '.ejuno-add-to-cart, [data-ejuno-add-to-cart], #ejuno-product-form [type="submit"], .btn.ejuno-pdp-commerce-ui, .ejuno-registry-trigger, .ejuno-plan-trigger, .ejuno-pdp-sticky-cta button';

  function sel() {
    var s = document.getElementById(SEL_ID);
    return s && s.getAttribute('data-ej926-pick') === '1' ? s : null;
  }
  function msg() { return document.querySelector('[data-ej926-msg]'); }

  function arm() {
    var s = document.getElementById(SEL_ID);
    if (!s || s.dataset.ej926Armed) return true;
    var top = document.querySelector('.pdp-top.ejuno-pdp');
    if (!top || !top.classList.contains('ejuno-pdp--catalog')) return false;
    try {
      if (new URLSearchParams(window.location.search).get('variant')) { s.dataset.ej926Armed = 'url'; return true; }
    } catch (e) {}
    if (s.options.length < 2) { s.dataset.ej926Armed = 'single'; return true; }
    var o = document.createElement('option');
    o.value = '';
    o.disabled = true;
    o.textContent = 'Select an option';
    s.insertBefore(o, s.firstChild);
    o.selected = true;
    s.value = '';
    s.required = true;
    s.setAttribute('data-ej926-pick', '1');
    var id = document.getElementById('ejuno-product-variant-id');
    if (id) id.value = '';
    s.dataset.ej926Armed = '1';
    return true;
  }

  function watch() {
    if (arm()) return;
    var top = document.querySelector('.pdp-top.ejuno-pdp');
    if (!top || !window.MutationObserver) return;
    var mo = new MutationObserver(function () { if (arm()) mo.disconnect(); });
    mo.observe(top, { attributes: true, attributeFilter: ['class'] });
    window.setTimeout(function () { mo.disconnect(); }, 60000);
  }

  function showError(s) {
    var m = msg();
    if (m) m.hidden = false;
    s.classList.add('ejuno-926-invalid');
    var wrap = s.closest('.ejuno-commerce-field') || s;
    try { wrap.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    try { s.focus({ preventScroll: true }); } catch (e) {}
  }
  function clearError(s) {
    var m = msg();
    if (m) m.hidden = true;
    s.classList.remove('ejuno-926-invalid');
  }

  window.addEventListener('click', function (e) {
    var s = sel();
    if (!s || s.value) return;
    var t = e.target && e.target.closest ? e.target.closest(ACTIONS) : null;
    if (!t) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    showError(s);
  }, true);

  window.addEventListener('submit', function (e) {
    var s = sel();
    if (!s || s.value) return;
    if (e.target && e.target.id === 'ejuno-product-form') {
      e.preventDefault();
      e.stopImmediatePropagation();
      showError(s);
    }
  }, true);

  document.addEventListener('change', function (e) {
    var s = sel();
    if (s && e.target === s && s.value) {
      clearError(s);
      var id = document.getElementById('ejuno-product-variant-id');
      if (id) id.value = s.value;
    }
  });

  if (!document.getElementById('ejuno-926-style')) {
    var st = document.createElement('style');
    st.id = 'ejuno-926-style';
    st.textContent =
      '.ejuno-926-msg{margin:6px 0 0;color:#c0392b;font-size:13px;line-height:1.4}' +
      '.ejuno-926-msg[hidden]{display:none!important}' +
      '#' + SEL_ID + '.ejuno-926-invalid{border-color:#c0392b!important;box-shadow:0 0 0 3px rgba(192,57,43,.12)!important}';
    document.head.appendChild(st);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})();
