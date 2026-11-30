/* Trello 849: Cross-Selling module — related products on the PDP.
   Source: GET {EJUNO_API_BASE}/cross-selling/related/shopify/:shopifyProductId
   Response: { status, message, data: { shopifyProductId, productId, totalGroups,
               totalRelatedProducts, relatedProducts: [{ handle, title, status, shopifyProductId, images, variants, type, ... }] } }
   Each related product is rendered by Shopify (section ejuno-cross-selling-card) so cards match the site.
   The section stays hidden when there is nothing to show or anything fails. */
(function () {
  if (window.__ejunoXsellInit) return;
  window.__ejunoXsellInit = true;

  function apiBase() {
    var b = window.EJUNO_API_BASE || window.EJUNO_API || '';
    if (!b) {
      var host = (window.Shopify && window.Shopify.shop) || location.hostname;
      b = /^ejuno\.myshopify\.com$|(^|\.)ejuno\.io$/.test(host)
        ? 'https://ejuno.skylinxtech.co/api'
        : 'https://ejuno-dev.skylinxtech.co/api';
    }
    return String(b).replace(/\/+$/, '');
  }

  function previewSuffix() {
    try {
      var t = window.Shopify && window.Shopify.theme;
      if (t && t.id && t.role && t.role !== 'main') return '&preview_theme_id=' + encodeURIComponent(t.id);
    } catch (e) {}
    var m = location.search.match(/[?&]preview_theme_id=(\d+)/);
    return m ? '&preview_theme_id=' + m[1] : '';
  }

  function rootPath() {
    var r = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    return r.charAt(r.length - 1) === '/' ? r : r + '/';
  }

  function relatedList(json) {
    if (!json || json.status === false) return [];
    var d = json.data || {};
    var list = Array.isArray(d) ? d : (d.relatedProducts || d.products || []);
    if (!Array.isArray(list)) return [];
    // Some groups may come nested: [{ products: [...] }]
    var flat = [];
    list.forEach(function (it) {
      if (it && Array.isArray(it.products)) flat = flat.concat(it.products);
      else if (it && Array.isArray(it.relatedProducts)) flat = flat.concat(it.relatedProducts);
      else flat.push(it);
    });
    return flat;
  }

  function fetchCard(handle, sectionId) {
    var url = rootPath() + 'products/' + encodeURIComponent(handle) + '?section_id=' + encodeURIComponent(sectionId) + previewSuffix();
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (html) {
        if (!html) return null;
        var doc = new DOMParser().parseFromString(html, 'text/html');
        return doc.querySelector('.result-card');
      })
      .catch(function () { return null; });
  }

  function equalize(track) {
    var cards = track.querySelectorAll('.result-card');
    cards.forEach(function (c) { c.style.minHeight = ''; });
    if (cards.length < 2) return;
    var h = 0;
    cards.forEach(function (c) { h = Math.max(h, c.getBoundingClientRect().height); });
    if (h > 0) cards.forEach(function (c) { c.style.minHeight = Math.ceil(h) + 'px'; });
  }

  function bindSlider(root) {
    var track = root.querySelector('[data-xsell-track]');
    var nav = root.querySelector('[data-xsell-nav]');
    var prev = root.querySelector('[data-xsell-prev]');
    var next = root.querySelector('[data-xsell-next]');
    function update() {
      var n = track.querySelectorAll('.result-card').length;
      var overflow = track.scrollWidth - track.clientWidth > 4;
      nav.hidden = n < 2 || !overflow;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
    }
    function step() {
      var c = track.querySelector('.result-card');
      return c ? c.offsetWidth + 16 : 320;
    }
    prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: 'smooth' }); });
    next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: 'smooth' }); });
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', function () { equalize(track); update(); });
    track.querySelectorAll('img').forEach(function (img) {
      if (!img.complete) img.addEventListener('load', function () { equalize(track); update(); }, { once: true });
    });
    equalize(track);
    update();
  }

  function load(root) {
    if (root.__xsellLoaded) return;
    root.__xsellLoaded = true;
    var pid = root.getAttribute('data-product-id');
    var selfHandle = root.getAttribute('data-product-handle');
    var limit = parseInt(root.getAttribute('data-limit'), 10) || 8;
    var sectionId = root.getAttribute('data-card-section') || 'ejuno-cross-selling-card';
    var track = root.querySelector('[data-xsell-track]');
    if (!pid || !track) return;

    fetch(apiBase() + '/cross-selling/related/shopify/' + encodeURIComponent(pid), {
      headers: { Accept: 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        var seen = {};
        var items = relatedList(json).filter(function (p) {
          if (!p || !p.handle) return false;
          if (p.status && String(p.status).toLowerCase() !== 'active') return false;
          if (p.handle === selfHandle || String(p.shopifyProductId) === String(pid)) return false;
          if (seen[p.handle]) return false;
          seen[p.handle] = 1;
          return true;
        }).slice(0, limit);
        if (!items.length) return [];
        return Promise.all(items.map(function (p) { return fetchCard(p.handle, sectionId); }));
      })
      .then(function (cards) {
        cards = (cards || []).filter(Boolean);
        if (!cards.length) return;
        track.innerHTML = '';
        cards.forEach(function (c) { track.appendChild(document.importNode(c, true)); });
        root.hidden = false;
        root.removeAttribute('aria-hidden');
        bindSlider(root);
        window.dispatchEvent(new CustomEvent('ejuno:cross-selling:loaded', { detail: { count: cards.length } }));
      })
      .catch(function () { /* keep hidden */ });
  }

  function init() {
    document.querySelectorAll('[data-ejuno-xsell]').forEach(load);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', function (e) {
    var r = e.target.querySelector && e.target.querySelector('[data-ejuno-xsell]');
    if (r) load(r);
  });
})();
