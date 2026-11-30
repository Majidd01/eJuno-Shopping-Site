/**
 * Trello 852 / 854 / 855 (2026-11-16) — standalone, loaded after ejuno-service-registry.js.
 * 852: show the selected package's description (from the eJuno product API) under the Package field.
 * 854: when the date step is opened from "Add to registry", keep "Confirm dates" enabled once a date
 *      is picked (clears stale Request-availability flags that could hijack/disable the button).
 * 855: after the couple confirms the date, open the "Confirm service" registry dialog automatically.
 * Kept out of ejuno-product-booking-scripts.liquid (near Shopify's 256KB limit).
 */
(function () {
  'use strict';
  if (window.__ejunoRegistryPackageFixes) return;
  window.__ejunoRegistryPackageFixes = true;

  /* ---------------- 852: package description ---------------- */
  var DESC_ID = 'ejuno-package-desc';

  function currentVariantId() {
    var sel = document.getElementById('ejuno-variant-select');
    if (sel && sel.value) return String(sel.value);
    var fromUrl = new URLSearchParams(window.location.search).get('variant');
    if (fromUrl) return String(fromUrl);
    var input = document.getElementById('ejuno-product-variant-id');
    if (input && input.value) return String(input.value);
    return '';
  }

  function findVariant(pd) {
    var variants = (pd && pd.variants) || [];
    if (!variants.length) return null;
    var id = currentVariantId();
    var match = null;
    if (id) {
      match = variants.find(function (v) {
        return String(v.id) === id || String(v.variantId) === id || String(v.shopifyVariantId || '') === id;
      });
    }
    return match || variants[0];
  }

  function renderPackageDescription() {
    var field = document.querySelector('.ejuno-pdp .ejuno-booking-package-field') ||
      document.querySelector('.ejuno-booking-package-field');
    if (!field) return false;
    var pd = window.productDetails;
    if (!pd || !Array.isArray(pd.variants)) return false;
    var v = findVariant(pd);
    var text = v && v.description != null ? String(v.description).trim() : '';
    var el = document.getElementById(DESC_ID);
    if (!text) {
      if (el) el.hidden = true;
      return true;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = DESC_ID;
      el.className = 'ejuno-package-desc';
      el.setAttribute('data-ejuno-package-desc', '');
      el.innerHTML = '<span class="ejuno-package-desc__label">Package details</span><p class="ejuno-package-desc__text"></p>';
      field.appendChild(el);
    }
    el.querySelector('.ejuno-package-desc__text').textContent = text;
    el.hidden = false;
    return true;
  }

  function ensureStyles() {
    if (document.getElementById('ejuno-registry-package-fixes-css')) return;
    var s = document.createElement('style');
    s.id = 'ejuno-registry-package-fixes-css';
    s.textContent =
      '.ejuno-package-desc{margin:10px 0 0;padding:12px 14px;border:1px solid var(--line,#ded5ca);border-radius:14px;background:rgba(255,255,255,.6);}' +
      '.ejuno-package-desc[hidden]{display:none!important;}' +
      '.ejuno-package-desc__label{display:block;margin:0 0 4px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:var(--muted,#6d645d);}' +
      '.ejuno-package-desc__text{margin:0;font-size:14px;line-height:1.5;color:var(--ink,#201c19);white-space:pre-line;overflow-wrap:anywhere;}';
    document.head.appendChild(s);
  }

  function bootDescription() {
    ensureStyles();
    var tries = 0;
    (function tick() {
      if (renderPackageDescription() && window.productDetails) return;
      if (++tries < 40) setTimeout(tick, 500);
    })();
    var sel = document.getElementById('ejuno-variant-select');
    if (sel && !sel.dataset.ejunoPkgDescBound) {
      sel.dataset.ejunoPkgDescBound = '1';
      sel.addEventListener('change', renderPackageDescription);
    }
  }

  window.addEventListener('productDetailsLoaded', function () { setTimeout(renderPackageDescription, 0); });
  document.addEventListener('productDetailsLoaded', function () { setTimeout(renderPackageDescription, 0); });
  window.ejunoRenderPackageDescription = renderPackageDescription;

  /* ---------------- 854 / 855: registry date step ---------------- */
  var pending = null; // { btn }

  function selectedDateCount() {
    try {
      var d = typeof window.getCdpSelectedDates === 'function' ? window.getCdpSelectedDates() : window.selectedDates;
      return Array.isArray(d) ? d.length : 0;
    } catch (e) {
      return 0;
    }
  }

  function datesModal() {
    return document.getElementById('ejuno-dates-modal');
  }

  function confirmBtn() {
    return document.getElementById('confirm-dates');
  }

  function clearBookingFlags() {
    window.ejunoPendingBookingAfterDates = false;
    window.ejunoDatesModalAwaitingContinue = false;
    try { sessionStorage.removeItem('ejunoPendingBookingAfterDates'); } catch (e) {}
  }

  function syncRegistryConfirm() {
    if (!pending) return;
    var b = confirmBtn();
    if (!b) return;
    if (selectedDateCount() >= 1) {
      if (b.disabled) b.disabled = false;
      if (/^(continue|find dates)$/i.test((b.textContent || '').trim())) b.textContent = 'Confirm dates';
    }
  }

  function startPending(btn) {
    pending = { btn: btn || null, at: Date.now() };
    clearBookingFlags();
    setTimeout(syncRegistryConfirm, 0);
  }

  function resume() {
    if (!pending) return;
    var p = pending;
    pending = null;
    if (!selectedDateCount()) return;
    setTimeout(function () {
      if (document.getElementById('ejuno-service-registry-confirm')) return;
      if (typeof window.ejunoAddServiceToRegistry === 'function') {
        window.ejunoAddServiceToRegistry(p.btn || undefined);
      }
    }, 200);
  }

  function wrapAddService() {
    var orig = window.ejunoAddServiceToRegistry;
    if (typeof orig !== 'function' || orig.__ej855) return typeof orig === 'function';
    var wrapped = function (triggerBtn) {
      var btn = triggerBtn || document.querySelector('[data-ejuno-service-registry="1"]');
      var signedIn = !!(localStorage.getItem('customerId') && localStorage.getItem('authToken'));
      var role = String(localStorage.getItem('customerRole') || localStorage.getItem('customerType') || '').toLowerCase();
      if (signedIn && role !== 'guest' && !selectedDateCount()) {
        // The original opens the dates modal; remember to come back after Confirm dates.
        startPending(btn);
      }
      return orig.apply(this, arguments);
    };
    wrapped.__ej855 = true;
    window.ejunoAddServiceToRegistry = wrapped;
    // Re-route the service branch of the shared registry entry point too.
    var prevAdd = window.ejunoAddProductToRegistry;
    if (typeof prevAdd === 'function' && !prevAdd.__ej855) {
      var routed = function (triggerBtn) {
        var b = triggerBtn || null;
        var isService = b && b.getAttribute && b.getAttribute('data-ejuno-service-registry') === '1';
        if (isService) return wrapped(b);
        return prevAdd.apply(this, arguments);
      };
      routed.__ej855 = true;
      window.ejunoAddProductToRegistry = routed;
    }
    return true;
  }

  // Service registry buttons call the original function from a capture listener bound in
  // ejuno-service-registry.js; mark pending from our own capture listener on the document,
  // which runs first (document capture precedes target capture).
  document.addEventListener(
    'click',
    function (e) {
      var btn = e.target && e.target.closest && e.target.closest('[data-ejuno-service-registry="1"]');
      if (!btn) return;
      var signedIn = !!(localStorage.getItem('customerId') && localStorage.getItem('authToken'));
      var role = String(localStorage.getItem('customerRole') || localStorage.getItem('customerType') || '').toLowerCase();
      if (signedIn && role !== 'guest' && !selectedDateCount()) startPending(btn);
    },
    true,
  );

  // Clicking a day in the modal: keep Confirm dates usable for the single registry date.
  document.addEventListener(
    'click',
    function (e) {
      if (!pending) return;
      if (e.target && e.target.closest && e.target.closest('#ejuno-dates-modal .day, #calendarcontainerid .day')) {
        setTimeout(syncRegistryConfirm, 0);
        setTimeout(syncRegistryConfirm, 120);
      }
    },
    true,
  );

  // Before the booking script's Confirm handler runs, make sure no stale booking flag hijacks it.
  document.addEventListener(
    'click',
    function (e) {
      if (!pending) return;
      if (e.target && e.target.closest && e.target.closest('#confirm-dates')) clearBookingFlags();
    },
    true,
  );

  window.addEventListener('ejuno:datesConfirmed', function () {
    if (pending) resume();
  });

  function watchModal() {
    var m = datesModal();
    var b = confirmBtn();
    if (!m || !window.MutationObserver) return false;
    new MutationObserver(function () {
      if (m.hidden && pending) {
        // Closed without confirming (X / backdrop): drop the pending registry step.
        var p = pending;
        setTimeout(function () {
          if (pending === p) pending = null;
        }, 600);
      }
    }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
    if (b) {
      new MutationObserver(function () {
        if (pending && b.disabled && selectedDateCount() >= 1) b.disabled = false;
      }).observe(b, { attributes: true, attributeFilter: ['disabled'] });
    }
    return true;
  }

  function boot() {
    bootDescription();
    if (!wrapAddService()) {
      var n = 0;
      (function retry() {
        if (wrapAddService() || ++n > 40) return;
        setTimeout(retry, 250);
      })();
    }
    if (!watchModal()) {
      var k = 0;
      (function retryModal() {
        if (watchModal() || ++k > 40) return;
        setTimeout(retryModal, 250);
      })();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
