/* t786u #942: show Areas Served regions on service listing cards from the same
   Shopify product API the PDP uses. Do not call booking or vendor-confirmation endpoints.
   Also writes data-locations so ?loc= region filtering (ejuno-collection.js) can match. */
(function () {
  if (window.__ejunoServiceCardRegions) return;
  window.__ejunoServiceCardRegions = true;

  function apiBase() {
    return String(window.EJUNO_API_BASE || 'https://ejuno-dev.skylinxtech.co/api').replace(/\/$/, '');
  }

  function clean(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }

  function titleCase(s) {
    return clean(s).split(' ').filter(Boolean).map(function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(' ');
  }

  function asList(v) {
    if (v == null || v === '') return [];
    if (Array.isArray(v)) return v;
    return String(v).split(',');
  }

  function regionsFrom(pd) {
    if (!pd) return [];
    var vl = pd.venueLocation || {};
    var raw = asList(vl.regions && vl.regions.length ? vl.regions : vl.region);
    if (!raw.length) raw = asList(pd.locations);
    if (!raw.length) raw = asList(pd.travelRegions);
    var seen = {};
    var out = [];
    raw.forEach(function (item) {
      var label = titleCase(item);
      if (!label) return;
      var key = label.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      out.push(label);
    });
    return out;
  }

  function applyCardLocations(card, labels) {
    if (!labels.length) return;
    var locData = labels
      .map(function (l) {
        return clean(l).toLowerCase();
      })
      .filter(Boolean)
      .join('|');
    if (locData) {
      var existing = (card.getAttribute('data-locations') || '').trim();
      if (!existing) card.setAttribute('data-locations', locData + '|');
      else {
        var have = '|' + existing + '|';
        labels.forEach(function (l) {
          var key = clean(l).toLowerCase();
          if (key && have.indexOf('|' + key + '|') === -1) {
            existing += (existing.slice(-1) === '|' ? '' : '|') + key + '|';
            have = '|' + existing + '|';
          }
        });
        card.setAttribute('data-locations', existing);
      }
    }
    var keys = card.getAttribute('data-search-keys') || '';
    labels.forEach(function (l) {
      var low = clean(l).toLowerCase();
      if (low && keys.indexOf(low) === -1) keys += ' ' + low;
    });
    card.setAttribute('data-search-keys', keys.replace(/\s+/g, ' ').trim());
  }

  function labelsFromMeta(card) {
    var el = card.querySelector('.result-meta--regions');
    var text = el && el.textContent.trim();
    if (!text) return [];
    return text.split(',').map(titleCase).filter(Boolean);
  }

  function fillCard(card, labels) {
    if (!labels.length) return;
    var el = card.querySelector('.result-meta--regions');
    if (!el) {
      el = document.createElement('div');
      el.className = 'result-meta result-meta--regions';
      var body = card.querySelector('.result-body');
      var type = card.querySelector('.result-meta--type');
      if (type && type.parentNode) type.parentNode.insertBefore(el, type);
      else if (body) {
        var title = body.querySelector('.result-card__title, h3');
        if (title && title.nextSibling) body.insertBefore(el, title.nextSibling);
        else body.appendChild(el);
      } else {
        return;
      }
    }
    el.textContent = labels.join(', ');
    applyCardLocations(card, labels);
  }

  function refilter() {
    if (typeof window.ejunoApplyCollectionSearch === 'function') {
      window.ejunoApplyCollectionSearch();
    } else if (typeof window.ejunoFilterCollectionCards === 'function') {
      window.ejunoFilterCollectionCards();
    }
  }

  function run() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.result-card[data-product-id]'));
    if (!cards.length) return;

    /* Liquid may already print regions without data-locations — sync those first. */
    cards.forEach(function (card) {
      var existingLoc = (card.getAttribute('data-locations') || '').trim();
      if (existingLoc) return;
      var fromMeta = labelsFromMeta(card);
      if (fromMeta.length) applyCardLocations(card, fromMeta);
    });
    refilter();

    var pending = cards.filter(function (card) {
      var existing = card.querySelector('.result-meta--regions');
      var text = existing && existing.textContent.trim();
      return !text;
    });
    if (!pending.length) return;

    var i = 0;
    function next() {
      var batch = pending.slice(i, i + 4);
      i += 4;
      if (!batch.length) {
        refilter();
        return;
      }
      Promise.all(
        batch.map(function (card) {
          var pid = card.getAttribute('data-product-id');
          if (!pid) return Promise.resolve();
          return fetch(apiBase() + '/products/shopify-product/' + encodeURIComponent(pid))
            .then(function (r) {
              return r.ok ? r.json() : null;
            })
            .then(function (payload) {
              var pd = payload && (payload.data || payload);
              fillCard(card, regionsFrom(pd));
            })
            .catch(function () {});
        })
      ).then(function () {
        if (i < pending.length) next();
        else refilter();
      });
    }
    next();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }
})();
