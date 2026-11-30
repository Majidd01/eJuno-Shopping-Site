/* Trello 923: Region pill on venue / service collections (snippets/ejuno-region-pill.liquid).
 * Staged radios keep the collection's other filters (price, sort, search) on Apply.
 * The pill shows the picked region and is marked active, like the other filter pills. */
(function () {
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  /* Trello 945: region options are staged radios. Picking one only updates the pill (name + pending state)
   * and the hidden name="loc" input; the facet form sends it on Apply / Apply all (ejuno-collection.js
   * submitFacetForm), together with price / sort. Once applied, the region name shows on the pill, as a
   * "Region: <name>" chip in the selection area and in the Filter count. */
  function regionLabel(raw) {
    var label = raw;
    (window.EJUNO_REGIONS || []).forEach(function (r) { if (norm(r) === norm(raw)) label = r; });
    return label;
  }
  function stage(value) {
    document.querySelectorAll('[data-ejuno-region-pill]').forEach(function (pill) {
      pill.querySelectorAll('input[type="radio"][data-ejuno-region]').forEach(function (r) {
        var on = norm(r.value) === norm(value);
        r.checked = on;
        var opt = r.closest('.ejuno-region-pill__option');
        if (opt) opt.classList.toggle('is-selected', on);
      });
      var hidden = pill.querySelector('[data-ejuno-region-value]');
      if (hidden) hidden.value = value || '';
      var label = pill.querySelector('[data-ejuno-region-label]');
      if (label) label.textContent = value ? 'Region: ' + value : 'Region';
    });
    /* refresh "Apply all (n)" / Filter count via the collection script's own listener, then set the pill state */
    var any = document.querySelector('[data-facets-mobile-sheet] [data-ejuno-region-pill] input[data-facet-input]:not(:disabled)') ||
      document.querySelector('[data-ejuno-region-pill] input[data-facet-input]:not(:disabled)');
    if (any) any.dispatchEvent(new Event('input', { bubbles: false }));
    document.querySelectorAll('[data-ejuno-region-pill]').forEach(function (pill) {
      var applied = pill.getAttribute('data-ejuno-region-applied') || '';
      var pending = norm(value) !== norm(applied);
      pill.classList.toggle('is-pending', pending);
      pill.classList.toggle('is-active', !!applied && !pending);
    });
  }
  function addAppliedChip(cur) {
    var root = document.querySelector('facet-filters[data-facets]');
    if (!root || root.querySelector('[data-region-chip]')) return;
    var rm = new URLSearchParams(window.location.search);
    rm.delete('loc'); rm.delete('page');
    var rmUrl = window.location.pathname + (rm.toString() ? '?' + rm.toString() : '');
    var meta = root.querySelector('.ejuno-facets__meta');
    var created = false;
    if (!meta) {
      created = true;
      meta = document.createElement('div');
      meta.className = 'ejuno-facets__meta';
      meta.innerHTML = '<p class="ejuno-facets__results" data-results-count-wrap><strong data-results-count></strong> <span data-results-label>results</span></p><div class="ejuno-facets__chips" data-facet-chips></div><a class="ejuno-facets__clear">Clear all</a>';
      meta.querySelector('.ejuno-facets__clear').href = window.location.pathname;
      root.appendChild(meta);
    }
    var chips = meta.querySelector('[data-facet-chips]');
    if (!chips) return;
    var a = document.createElement('a');
    a.href = rmUrl; a.className = 'ejuno-facet-chip'; a.setAttribute('data-region-chip', '');
    a.setAttribute('aria-label', 'Remove region filter');
    a.innerHTML = '<span class="ejuno-facet-chip__label"></span><span class="ejuno-facet-chip__remove" aria-hidden="true">&times;</span>';
    a.firstChild.textContent = 'Region: ' + cur;
    chips.insertBefore(a, chips.firstChild);
    var n = parseInt(root.getAttribute('data-active-count') || '0', 10) + 1;
    root.setAttribute('data-active-count', String(n));
    var badge = root.querySelector('[data-facet-mobile-count]');
    if (badge) { badge.textContent = String(n); badge.removeAttribute('data-count'); badge.setAttribute('data-count', String(n)); }
    if (created) {
      /* Results count for a region-only page: the cards ejuno-collection.js leaves visible. */
      var grid = document.querySelector('[data-collection-grid]');
      var numEl = meta.querySelector('[data-results-count]');
      var lab = meta.querySelector('[data-results-label]');
      var wrap = meta.querySelector('[data-results-count-wrap]');
      if (wrap) wrap.hidden = true;
      var sync = function () {
        if (!grid || !numEl || meta.querySelector('[data-price-chip]')) return;
        if (grid.getAttribute('data-ejuno-search-active') !== '1' || grid.getAttribute('aria-busy') === 'true') return;
        var c = 0;
        grid.querySelectorAll('.result-card').forEach(function (card) {
          if (!card.hidden && !card.closest('[hidden]') && getComputedStyle(card).display !== 'none') c += 1;
        });
        numEl.textContent = String(c);
        if (lab) lab.textContent = c === 1 ? 'result' : 'results';
        if (wrap) wrap.hidden = false;
      };
      if (grid) new MutationObserver(sync).observe(grid, { attributes: true, childList: true, subtree: true, attributeFilter: ['data-ejuno-search-active', 'aria-busy', 'hidden', 'style', 'class'] });
      window.addEventListener('load', sync);
      setTimeout(sync, 1500);
    }
  }
  function init() {
    var pills = document.querySelectorAll('[data-ejuno-region-pill]');
    if (!pills.length) return;
    var cur = new URLSearchParams(window.location.search).get('loc') || '';
    if (/^italian lakes$/i.test(cur)) cur = 'Lake Como';
    cur = cur ? regionLabel(cur) : '';
    pills.forEach(function (pill) {
      pill.setAttribute('data-ejuno-region-applied', cur);
      if (pill.dataset.ejRegionBound) return;
      pill.dataset.ejRegionBound = '1';
      pill.addEventListener('change', function (e) {
        var r = e.target;
        if (!r || r.type !== 'radio' || !r.hasAttribute('data-ejuno-region')) return;
        e.stopPropagation();
        stage(r.checked ? r.value : '');
      });
      /* Reset in the Region panel stages "All regions" (ejuno-collection.js unchecks the radios first). */
      pill.querySelectorAll('[data-facet-clear-panel]').forEach(function (btn) {
        btn.addEventListener('click', function () { setTimeout(function () { stage(''); }, 0); });
      });
    });
    stage(cur);
    if (cur) {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { addAppliedChip(cur); });
      else addAppliedChip(cur);
    }
  }
  /* Search page Region select: keeps the picked region, and searching with only a region searches for it. */
  function initSearch() {
    var form = document.querySelector('[data-ej-search-form]');
    var sel = form && form.querySelector('[data-ej-search-region]');
    if (!sel) return;
    var cur = new URLSearchParams(window.location.search).get('loc') || '';
    if (/^italian lakes$/i.test(cur)) cur = 'Lake Como';
    Array.prototype.forEach.call(sel.options, function (o) { if (norm(o.value) === norm(cur)) sel.value = o.value; });
    form.addEventListener('submit', function () {
      var q = form.querySelector('input[name="q"]');
      if (q && !q.value.trim() && sel.value) q.value = sel.value;
      if (!sel.value) sel.disabled = true;
    }, true);
  }
  /* Trello 923 (t722u): with a region picked (?loc=), each card's location line shows that region,
   * not the venue's first two locations (a Tuscany result read "Puglia · Venice" and looked wrong).
   * The venue type stays after it. Also runs on cards loaded later (all pages are fetched for a region). */
  var REGION_ALIASES = { 'lake como': ['lake como', 'como', 'italian lakes'], 'tuscany': ['tuscany', 'toscana', 'florence', 'firenze'], 'amalfi coast': ['amalfi coast', 'amalfi', 'costiera amalfitana'], 'puglia': ['puglia', 'apulia'], 'sicily': ['sicily', 'sicilia'], 'rome': ['rome', 'roma'], 'venice': ['venice', 'venezia'] };
  function initCardMeta() {
    var raw = new URLSearchParams(window.location.search).get('loc') || '';
    if (/^italian lakes$/i.test(raw)) raw = 'Lake Como';
    var key = norm(raw);
    if (!key) return;
    var label = raw;
    (window.EJUNO_REGIONS || []).forEach(function (r) { if (norm(r) === key) label = r; });
    var want = REGION_ALIASES[key] || [key];
    function fix(card) {
      if (!card || card.dataset.ejRegionMeta) return;
      var meta = card.querySelector('.result-meta');
      var locs = (card.getAttribute('data-locations') || '').split('|').map(norm).filter(Boolean);
      if (!meta || !locs.length || !locs.some(function (l) { return want.indexOf(l) !== -1; })) return;
      card.dataset.ejRegionMeta = '1';
      var rest = meta.textContent.split('\u00b7').map(function (x) { return x.trim(); }).filter(function (x) { return x && locs.indexOf(norm(x)) === -1; });
      meta.textContent = [label].concat(rest).join(' \u00b7 ');
    }
    function scan(root) { (root.querySelectorAll ? root : document).querySelectorAll('.result-card').forEach(fix); if (root.classList && root.classList.contains('result-card')) fix(root); }
    scan(document);
    new MutationObserver(function (list) {
      list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  function boot() { init(); initSearch(); initCardMeta(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
