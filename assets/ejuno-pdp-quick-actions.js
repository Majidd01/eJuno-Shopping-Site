/* t674u (2026-11-18) Trello 888: "Add-ons available" button with the package cards.
   t678u (2026-11-18) Trello 888 follow-up: add-ons belong to a package (variant.addOns from the eJuno API).
   - No package selected (default): the pill AND the Add-ons section are hidden.
   - Package selected: the pill shows only when that package has add-ons; the Add-ons section shows only
     that package's add-ons (cdp-addons-core renders them; while a switch is loading, stale cards from the
     previous package are hidden).
   Clicking the pill smoothly scrolls to the Add-ons section. */
(function () {
  if (window.__ejunoPdpQuickActions) return;
  window.__ejunoPdpQuickActions = true;

  var HEADER_OFFSET = 96;
  var GATE_CLASS = 'ejuno-addons-await-pkg';

  function addonsPanel() {
    return document.getElementById('cdp-addons-panel');
  }

  function selectedPackageId() {
    if (!document.getElementById('ejuno-packages')) return 'n/a';
    try {
      if (typeof window.ejunoSelectedPackageId === 'function') return String(window.ejunoSelectedPackageId() || '');
    } catch (e) {}
    var s = document.getElementById('ejuno-variant-select');
    return s && s.value ? String(s.value) : '';
  }

  function selectedVariant(id) {
    var pd = window.productDetails;
    var vs = pd && Array.isArray(pd.variants) ? pd.variants.filter(Boolean) : [];
    if (!vs.length) return null;
    if (id === 'n/a') return null;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (String(v.id) === id || String(v.variantId) === id || String(v.shopifyVariantId || '') === id) return v;
    }
    return vs.length === 1 ? vs[0] : null;
  }

  function cardIds() {
    var panel = addonsPanel();
    if (!panel) return [];
    return Array.prototype.map.call(panel.querySelectorAll('.cdp-addon-card'), function (c) {
      return String(c.getAttribute('data-addon-id') || '');
    });
  }

  function panelShown() {
    var panel = addonsPanel();
    if (!panel || panel.hidden) return false;
    if (panel.style && panel.style.display === 'none') return false;
    return true;
  }

  /* Returns { selected, count, stale } for the currently selected package. */
  function state() {
    var id = selectedPackageId();
    if (!id) return { selected: false, count: 0, stale: false };
    var ids = cardIds();
    var v = selectedVariant(id);
    if (v) {
      var addOns = Array.isArray(v.addOns) ? v.addOns : [];
      var want = addOns.map(function (a) { return String(a && a._id); });
      var stale = ids.some(function (x) { return want.indexOf(x) === -1; });
      return { selected: true, count: addOns.length, stale: stale };
    }
    return { selected: true, count: panelShown() ? ids.length : 0, stale: false };
  }

  function scrollTarget() {
    var panel = addonsPanel();
    var mount = document.getElementById('ejuno-addons-mount');
    if (panel && mount && mount.contains(panel)) return panel;
    return mount || panel;
  }

  function jumpToAddons(e) {
    if (e) e.preventDefault();
    var target = scrollTarget();
    if (!target) return;
    var top = target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  }

  function ensureButton() {
    var pkgs = document.getElementById('ejuno-packages');
    if (!pkgs) return null;
    var btn = pkgs.querySelector('[data-ejuno-addons-jump]');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ejuno-addons-jump';
    btn.setAttribute('data-ejuno-addons-jump', '');
    btn.hidden = true;
    btn.innerHTML =
      '<span class="ejuno-addons-jump__icon" aria-hidden="true">+</span>' +
      '<span class="ejuno-addons-jump__label">Add-ons available</span>' +
      '<span class="ejuno-addons-jump__arrow" aria-hidden="true">\u2193</span>';
    btn.addEventListener('click', jumpToAddons);
    var list = pkgs.querySelector('.ejuno-pkgs__list');
    if (list) list.insertAdjacentElement('afterend', btn);
    else pkgs.appendChild(btn);
    return btn;
  }

  function sync() {
    var st = state();
    var gate = !st.selected || st.stale;
    var root = document.documentElement;
    if (root.classList.contains(GATE_CLASS) !== gate) root.classList.toggle(GATE_CLASS, gate);
    var btn = ensureButton();
    if (!btn) return;
    var show = st.selected && st.count > 0;
    if (btn.hidden === show) btn.hidden = !show;
    if (show) btn.setAttribute('aria-label', 'Add-ons available (' + st.count + '). Go to the Add-ons section');
  }

  var queued = false;
  function queueSync() {
    if (queued) return;
    queued = true;
    setTimeout(function () {
      queued = false;
      sync();
    }, 60);
  }

  function start() {
    sync();
    if (window.MutationObserver && document.body) {
      new MutationObserver(queueSync).observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener('productDetailsLoaded', queueSync);
    document.addEventListener('change', queueSync);
    document.addEventListener('ejuno:package-changed', queueSync);
    document.addEventListener('ejuno:package-chosen', queueSync);
  }

  /* Gate immediately (before DOMContentLoaded) when the listing has packages, so the Add-ons
     section never flashes before a package is chosen. */
  if (document.getElementById('ejuno-packages')) {
    var s0 = document.getElementById('ejuno-variant-select');
    if (!s0 || !s0.value) document.documentElement.classList.add(GATE_CLASS);
  }

  window.ejunoJumpToAddons = jumpToAddons;
  window.ejunoSyncAddonsGate = sync;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
