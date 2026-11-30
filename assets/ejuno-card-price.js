/**
 * Shared card price helpers for API-rendered item cards.
 * Shopify variant/product prices are treated as cents; package prices as major units.
 */
(function (window) {
  function toNumber(value) {
    if (value == null || value === '') return NaN;
    if (typeof value === 'number') return value;
    var cleaned = String(value).replace(/[^0-9.,-]/g, '');
    if (cleaned === '') return NaN;
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return Number(cleaned.replace(/,/g, ''));
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) return Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number(cleaned.replace(',', '.'));
  }

  function currencySymbol() {
    if (window.EJUNO_CURRENCY_SYMBOL) return window.EJUNO_CURRENCY_SYMBOL;
    try {
      if (window.Shopify && Shopify.currency && Shopify.currency.active) {
        var active = String(Shopify.currency.active).toUpperCase();
        if (active === 'GBP') return '£';
        if (active === 'EUR') return '€';
        if (active === 'USD') return '$';
      }
    } catch (e) {}
    return '$';
  }

  function formatMajor(amount) {
    var n = toNumber(amount);
    if (!(n > 0)) return '';
    try {
      // Trello 657 v2: euro style, e.g. 24000 -> 24.000, 13363.04 -> 13.363,04
      return currencySymbol() + (function (n) { var c = Math.round(Number(n) * 100), w = Math.floor(c / 100), r = c % 100; return String(w).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (r ? ',' + (r < 10 ? '0' : '') + r : ''); })(n);
    } catch (err) {
      return currencySymbol() + String(n);
    }
  }

  function pushMajor(amounts, value) {
    var n = toNumber(value);
    if (n > 0) amounts.push(n);
  }

  function pushShopifyPrice(amounts, value) {
    if (value == null || value === '') return;
    if (typeof value === 'string' && /\.\d/.test(value)) {
      pushMajor(amounts, value);
      return;
    }
    var n = toNumber(value);
    if (!(n > 0)) return;
    // Shopify Liquid / Ajax style: integer cents
    amounts.push(n / 100);
  }

  /* Trello 875 (t677u): eJuno API package/variant (major units). Fixed-day packages (flexibleDays false) are priced
     for their whole fixed stay: backend totalPackagePrice when present, else price x minimumStayDays. Flexible: price. */
  function isFixedPkg(pkg) {
    var f = pkg && pkg.flexibleDays;
    return f === false || f === 'false' || f === 'NO' || f === 'No' || f === 'no';
  }
  function apiPkgAmount(pkg) {
    if (!pkg) return NaN;
    var price = toNumber(pkg.price != null && pkg.price !== '' ? pkg.price : pkg.amount);
    if (isFixedPkg(pkg)) {
      var total = toNumber(pkg.totalPackagePrice);
      if (total > 0) return total;
      var n = Math.floor(toNumber(pkg.minimumStayDays));
      if (price > 0 && n > 0) return price * n;
    }
    return price;
  }
  function isApiPkg(v) {
    return !!v && typeof v === 'object' && ('flexibleDays' in v || 'minimumStayDays' in v || 'totalPackagePrice' in v || 'variantId' in v);
  }
  function apiPackages(product) {
    if (!product || typeof product !== 'object') return [];
    var list = Array.isArray(product.productPackages) && product.productPackages.length ? product.productPackages : product.variants;
    if (!Array.isArray(list) || !list.length || !list.some(isApiPkg)) return [];
    return list.filter(function (x) { return x && (x.status == null || x.status === 'active'); });
  }
  /* { amount, fixed, count } for the cheapest displayed package, or null. */
  function apiMin(product) {
    var best = null;
    var pk = apiPackages(product);
    pk.forEach(function (pkg) {
      var a = apiPkgAmount(pkg);
      if (!(a > 0)) return;
      if (!best || a < best.amount) best = { amount: a, fixed: isFixedPkg(pkg) };
    });
    if (best) best.count = pk.length;
    return best;
  }

  function collectAmounts(product) {
    var amounts = [];
    if (!product || typeof product !== 'object') return amounts;
    var apk = apiPackages(product);
    if (apk.length) {
      apk.forEach(function (pkg) { var a = apiPkgAmount(pkg); if (a > 0) amounts.push(a); });
      if (amounts.length) return amounts;
    }

    if (Array.isArray(product.productPackages) && product.productPackages.length) {
      product.productPackages.forEach(function (pkg) {
        if (!pkg) return;
        pushMajor(amounts, pkg.price);
        pushMajor(amounts, pkg.amount);
      });
    }

    if (Array.isArray(product.variants) && product.variants.length) {
      product.variants.forEach(function (v) {
        if (!v) return;
        pushShopifyPrice(amounts, v.price);
        pushShopifyPrice(amounts, v.price_min);
      });
    }

    pushShopifyPrice(amounts, product.price);
    pushShopifyPrice(amounts, product.price_min);
    pushMajor(amounts, product.minPrice);
    pushMajor(amounts, product.startingPrice);

    return amounts;
  }

  function isStartingFromType(product) {
    var type = String((product && product.type) || '').toLowerCase();
    if (
      type === 'venue' ||
      type === 'service' ||
      type === 'villa' ||
      type.indexOf('venue') !== -1 ||
      type.indexOf('villa') !== -1 ||
      type.indexOf('accommodation') !== -1
    ) {
      return true;
    }
    return false;
  }

  function labelPartsForProduct(product) {
    var amounts = collectAmounts(product);
    if (!amounts.length) return null;
    var min = Math.min.apply(null, amounts);
    var max = Math.max.apply(null, amounts);
    var formatted = formatMajor(min);
    if (!formatted) return null;
    var starting = min !== max || isStartingFromType(product);
    return { starting: starting, amount: formatted };
  }

  function labelForProduct(product) {
    var parts = labelPartsForProduct(product);
    if (!parts) return '';
    return parts.starting ? 'Starting from ' + parts.amount : parts.amount;
  }

  function htmlForProduct(product) {
    var parts = labelPartsForProduct(product);
    if (!parts) return '';
    if (parts.starting) {
      return (
        '<div class="ejuno-card-price">' +
        '<span class="ejuno-card-price__label">Starting from</span>' +
        '<span class="ejuno-card-price__amount">' +
        parts.amount +
        '</span></div>'
      );
    }
    return (
      '<div class="ejuno-card-price"><span class="ejuno-card-price__amount">' +
      parts.amount +
      '</span></div>'
    );
  }

  /* Trello 875 (t677u): Shopify-rendered cards (snippets/ejuno-card-price.liquid, data-ej-pid) only know the Shopify
     variant price (the per-night price). Read the product's packages from the eJuno API and, when the cheapest package
     is or includes a fixed-day package, show its fixed-stay total. Flexible-only products are left exactly as rendered. */
  var cache = {};
  var queue = [];
  var active = 0;
  function apiBase() {
    return String(window.EJUNO_API_BASE || window.EJUNO_API || '').replace(/\/$/, '');
  }
  function loadProduct(pid) {
    if (cache[pid]) return cache[pid];
    var key = 'ejCardPkg:' + pid;
    try {
      var hit = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (hit && Date.now() - hit.t < 300000) return (cache[pid] = Promise.resolve(hit.d));
    } catch (e) {}
    cache[pid] = new Promise(function (resolve) {
      queue.push(function () {
        fetch(apiBase() + '/products/shopify-product/' + encodeURIComponent(pid))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            var d = j && j.data ? { variants: (j.data.variants || []).map(function (v) {
              return { variantId: v.variantId || v.id, price: v.price, status: v.status, flexibleDays: v.flexibleDays, minimumStayDays: v.minimumStayDays, totalPackagePrice: v.totalPackagePrice };
            }) } : null;
            try { if (d) sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
            resolve(d);
          })
          .catch(function () { resolve(null); })
          .then(function () { active--; pump(); });
      });
      pump();
    });
    return cache[pid];
  }
  function pump() {
    while (active < 6 && queue.length) { active++; queue.shift()(); }
  }
  function fixCard(el) {
    if (el.__ejFixed) return;
    el.__ejFixed = true;
    var pid = el.getAttribute('data-ej-pid');
    if (!pid || !apiBase()) return;
    loadProduct(pid).then(function (d) {
      var m = d && apiMin(d);
      if (!m || !d.variants.some(isFixedPkg)) return;
      var amt = el.querySelector('.ejuno-card-price__amount');
      var txt = formatMajor(m.amount);
      if (!amt || !txt) return;
      amt.textContent = txt;
      el.setAttribute('data-ej-fixed-total', m.fixed ? 'true' : 'false');
      el.setAttribute('data-ej-display-price', String(m.amount));
      var lbl = el.querySelector('.ejuno-card-price__label');
      if (!lbl && m.count > 1) {
        lbl = document.createElement('span');
        lbl.className = 'ejuno-card-price__label';
        lbl.textContent = 'Starting from';
        el.insertBefore(lbl, amt);
      }
      /* never a per-night wording on a card */
      el.querySelectorAll('.ejuno-card-price__per-night,[data-ej-per-night]').forEach(function (x) { x.remove(); });
    });
  }
  function scan(root) {
    (root || document).querySelectorAll('.ejuno-card-price[data-ej-pid]').forEach(fixCard);
  }
  function boot() {
    scan(document);
    try {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          if (muts[i].addedNodes && muts[i].addedNodes.length) { scan(document); return; }
        }
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.EjunoCardPrice = {
    packageAmount: apiPkgAmount,
    isFixedPackage: isFixedPkg,
    minForApiProduct: apiMin,
    formatMajor: formatMajor,
    // Trello 657 v2: number only (no symbol), euro style, for PDP price rows
    formatPlain: function (v) { var s = formatMajor(v); return s ? s.slice(currencySymbol().length) : s; },
    labelForProduct: labelForProduct,
    htmlForProduct: htmlForProduct,
  };
})(window);
