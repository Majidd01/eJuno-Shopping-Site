(function () {
  function initVendorMarketplace(root) {
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';

    var grid = root.querySelector('[data-vendor-grid]');
    var tabs = root.querySelector('[data-vendor-tabs]');
    var searchInput = root.querySelector('[data-vendor-search]');
    var searchBtn = root.querySelector('[data-vendor-search-btn]');
    var loadingEl = root.querySelector('[data-vendor-loading]');
    var categoryPill = root.querySelector('[data-vendor-category-pill]');
    var categoryList = root.querySelector('[data-vendor-category-list]');
    var categoryLabel = root.querySelector('[data-vendor-category-label]');
    var regionPill = root.querySelector('[data-vendor-region-pill]');
    var regionList = root.querySelector('[data-vendor-region-list]');
    var regionLabel = root.querySelector('[data-vendor-region-label]');
    var currentRegion = 'all';
    var loadWrap = root.querySelector('[data-vendor-load-wrap]');
    var loadBtn = root.querySelector('[data-vendor-load-more]');
    var loadMeta = root.querySelector('[data-vendor-load-meta]');

    if (!grid || !tabs) return;

    var BASE_URL =
      root.getAttribute('data-api-base') ||
      (window.EJUNO_API_BASE || window.EJUNO_API
        ? String(window.EJUNO_API_BASE || window.EJUNO_API).replace(/\/$/, '') + '/vendors'
        : 'https://ejuno-dev.skylinxtech.co/api/vendors');
    var detailBase = root.getAttribute('data-detail-url') || '/pages/vendor-detail?id=';
    var featuredVendorId =
      root.getAttribute('data-featured-vendor-id') || '69e9087bed415e607ba5961c';
    var autoLoadAll = root.getAttribute('data-auto-load-all') !== 'false';
    var PAGE_LIMIT = 20;

    var blockedNames = [
      "oliver's travels",
      'ejuno developers',
      'ejuno',
      'tst memoona ramzan',
      'tst-john doe',
      'tst memoona',
    ];

    function freshState() {
      return {
        page: 0,
        nextPage: 1,
        vendors: [],
        loaded: false,
        fullyLoaded: false,
        loading: false,
        hasMore: true,
        totalVendors: null,
        error: null,
      };
    }

    var tabState = {
      all: freshState(),
      Service: freshState(),
      Venue: freshState(),
      'Product Vendor': freshState(),
    };

    var currentTab = 'all';
    var currentSubfilter = 'all';
    var currentSearch = '';

    function buildUrl(type, page, limit) {
      var params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (type !== 'all') params.set('type', type);
      return BASE_URL + '?' + params.toString();
    }

    function filterVendor(vendor) {
      var vendorName = (vendor.name || '').trim().toLowerCase();
      return blockedNames.indexOf(vendorName) === -1;
    }

    // Trello 665: one spelling per category (display only; source data unchanged).
    var CATEGORY_ALIASES = {
      'gifts & flavors': 'Gifts & Flavours',
      'gifts & flavours': 'Gifts & Flavours',
      'party decors and supplies': 'Party Décor & Supplies',
      'party decor and supplies': 'Party Décor & Supplies'
    };
    // Trello 675: spelling fixes from the client review (display only; please also correct them in the eJuno backend).
    var NAME_FIXES = [
      [/\bProvate Chef\b/i, 'Private Chef'],
      [/\bMua &/g, 'MUA &'],
      [/^['\u2018\u2019`]+/, '']
    ];
    function fixVendorName(str) {
      var s = String(str || '');
      NAME_FIXES.forEach(function (f) { s = s.replace(f[0], f[1]); });
      return s;
    }
    function normalizeCategory(label) {
      var key = String(label || '').trim();
      return CATEGORY_ALIASES[key.toLowerCase()] || key;
    }

    // Trello 665: show names consistently capitalised when the source is all lower/upper case.
    function displayName(str) {
      var s = String(str || '').trim();
      if (!s) return s;
      return s.split(/(\s+)/).map(function (w) {
        if (!/[a-z\u00e0-\u00ff]/i.test(w)) return w;
        if (w === w.toUpperCase() || w === w.toLowerCase()) {
          w = w.toLowerCase();
          return w.charAt(0).toUpperCase() + w.slice(1);
        }
        return w;
      }).join('');
    }

    function getVendorSubcategory(vendor) {
      var type = vendor.type || '';
      if (type === 'Service') return normalizeCategory(vendor.serviceType || '');
      if (type === 'Product Vendor') return normalizeCategory(vendor.mainProductCategory || '');
      return '';
    }

    // Trello 935: spellings of the 7 approved regions map onto them (Florence/Firenze -> Tuscany, Sicilia -> Sicily, ...).
    // Trello 665: regions come from the vendor's city / service-area list ("Tuscany,Rome,...").
    // Only known Italian regions/destinations are offered; spelling variants map to one label.
    var REGION_MAP = {
      abruzzo: 'Abruzzo', amalficoast: 'Amalfi Coast', aostavalley: 'Aosta Valley', apulia: 'Puglia', puglia: 'Puglia',
      basilicata: 'Basilicata', calabria: 'Calabria', campania: 'Campania', cinqueterre: 'Cinque Terre',
      'dolomites&alps': 'Dolomites & Alps', dolomites: 'Dolomites & Alps', emiliaromagna: 'Emilia Romagna',
      firenze: 'Tuscany', florence: 'Tuscany', toscana: 'Tuscany', amalfi: 'Amalfi Coast', costieraamalfitana: 'Amalfi Coast', sicilia: 'Sicily', friuli: 'Friuli', lakecomo: 'Lake Como', italianlakes: 'Lake Como', como: 'Lake Como', lakegarda: 'Lake Garda',
      lakemaggiore: 'Lake Maggiore', lazio: 'Lazio', lemarche: 'Marche', marche: 'Marche', liguria: 'Liguria',
      lombardy: 'Lombardy', milano: 'Milan', milan: 'Milan', molise: 'Molise', piedmont: 'Piedmont', rimini: 'Rimini',
      rome: 'Rome', roma: 'Rome', sardinia: 'Sardinia', sardinien: 'Sardinia', sicily: 'Sicily', trentino: 'Trentino',
      tuscany: 'Tuscany', umbria: 'Umbria', veneto: 'Veneto', venice: 'Venice', venezia: 'Venice',
      somewhereelseinitaly: 'Elsewhere in Italy'
    };
    function getVendorRegions(vendor) {
      var raw = [];
      if (vendor.city) raw = raw.concat(String(vendor.city).split(','));
      if (Array.isArray(vendor.serviceAreas)) {
        vendor.serviceAreas.forEach(function (a) {
          if (typeof a === 'string') raw = raw.concat(a.split(','));
          else if (a && (a.name || a.region || a.city)) raw.push(a.name || a.region || a.city);
        });
      }
      var out = [];
      raw.forEach(function (r) {
        var key = String(r || '').toLowerCase().replace(/\s+/g, '');
        var label = REGION_MAP[key];
        if (label && out.indexOf(label) === -1) out.push(label);
      });
      return out;
    }

    function escapeHtml(str) {
      var div = document.createElement('div');
      div.textContent = str == null ? '' : String(str);
      return div.innerHTML;
    }

    function placeholderImage() {
      return root.getAttribute('data-placeholder-image') || 'https://images.unsplash.com/photo-1519741497674-611481863552?w=800&h=600&fit=crop&crop=center';
    }

    function vendorImageFrom(item) {
      if (!item) return '';
      if (typeof item === 'string') return item.trim();
      return String(item.url || item.src || item.image || '').trim();
    }

    function normalizeVendorBusinessImages(vendor) {
      if (!vendor || !Array.isArray(vendor.businessImages)) return [];
      return vendor.businessImages.map(vendorImageFrom).filter(Boolean);
    }

    function pickVendorCardImage(vendor, bizImages) {
      return (
        vendor.featuredImage ||
        (bizImages && bizImages[0]) ||
        vendor.coverPhoto ||
        vendor.profilePhoto ||
        placeholderImage()
      );
    }

    function vendorCardTags(vendor) {
      var chips = [];
      var sub = getVendorSubcategory(vendor);
      function add(label) {
        var s = String(label || '').trim();
        if (!s || s === sub) return;
        if (chips.indexOf(s) === -1) chips.push(s);
      }
      if (Array.isArray(vendor.venueTypes)) {
        vendor.venueTypes.forEach(add);
      }
      if (Array.isArray(vendor.services)) {
        vendor.services.forEach(add);
      }
      return chips.slice(0, 3);
    }

    function mergeVendors(state, incoming) {
      var seen = {};
      state.vendors.forEach(function (v) {
        seen[v._id] = true;
      });
      incoming.filter(filterVendor).forEach(function (v) {
        if (!v._id || seen[v._id]) return;
        state.vendors.push(v);
        seen[v._id] = true;
      });
    }

    function canFeatureFirst() {
      return (
        currentTab === 'all' &&
        currentSubfilter === 'all' &&
        !currentSearch.trim()
      );
    }

    function vendorApiRoot() {
      return BASE_URL.replace(/\/vendors\/?$/, '');
    }

    function orderedVendors(vendors) {
      if (!canFeatureFirst() || !featuredVendorId) return vendors;
      var list = vendors.slice();
      var idx = -1;
      for (var i = 0; i < list.length; i += 1) {
        if (list[i]._id === featuredVendorId) {
          idx = i;
          break;
        }
      }
      if (idx > 0) {
        list.unshift(list.splice(idx, 1)[0]);
      }
      return list;
    }

    async function ensureFeaturedVendor(state) {
      if (!featuredVendorId || root.dataset.featuredVendorFail === '1') return;
      for (var i = 0; i < state.vendors.length; i += 1) {
        if (state.vendors[i]._id === featuredVendorId) return;
      }
      try {
        var res = await fetch(
          vendorApiRoot() + '/vendors/' + encodeURIComponent(featuredVendorId)
        );
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var payload = await res.json();
        var data = payload && payload.data;
        if (!data || !data._id || !filterVendor(data)) return;
        state.vendors.unshift(data);
      } catch (err) {
        root.dataset.featuredVendorFail = '1';
      }
    }

    function createVendorCard(vendor, featured) {
      var name = fixVendorName(displayName(vendor.name)) || 'Unnamed Vendor';
      var companyName = fixVendorName(displayName(vendor.companyName)) || name;
      var type = vendor.type || 'Service';
      var typeLabel = type === 'Product Vendor' ? 'Product vendor' : type;
      var bizImages = normalizeVendorBusinessImages(vendor);
      var image = pickVendorCardImage(vendor, bizImages);
      var id = vendor._id;
      var subcategory = getVendorSubcategory(vendor);

      var link = document.createElement('a');
      link.href = detailBase + encodeURIComponent(id);
      link.className = 'result-card' + (featured ? ' featured-result' : '');
      link.dataset.vendorType = type;
      link.dataset.vendorSubcategory = subcategory;
      link.dataset.vendorRegions = '|' + getVendorRegions(vendor).join('|') + '|';
      link.dataset.vendorName = (name + ' ' + companyName).toLowerCase();

      // Review p12: business name large, the person's name small.
      // Regions on their own line (same pattern as service/venue cards).
      var regions = getVendorRegions(vendor);
      var regionsHtml = regions.length
        ? '<div class="result-meta result-meta--regions">' + escapeHtml(regions.join(', ')) + '</div>'
        : '';
      var metaParts = [];
      if (subcategory) metaParts.push(subcategory);
      if (type !== 'Product Vendor') metaParts.push(typeLabel);
      var personHtml =
        companyName && companyName !== name
          ? '<div class="result-card__person">' + escapeHtml(name) + '</div>'
          : '';

      var cardTags = vendorCardTags(vendor);
      var tagsHtml = cardTags.length
        ? '<div class="tagline">' +
          cardTags
            .map(function (tag) {
              return '<span class="tag">' + escapeHtml(tag) + '</span>';
            })
            .join('') +
          '</div>'
        : '';
      var typeMetaHtml = metaParts.length
        ? '<div class="result-meta">' +
          escapeHtml(metaParts.join(' · ').replace(/\bJewelry\b/g, 'Jewellery')) +
          '</div>'
        : '';

      var mediaClass =
        'result-card__media' + (bizImages.length >= 2 ? ' result-card__media--multi' : '');
      var mediaHtml =
        '<div class="' +
        mediaClass +
        '">' +
        '<img class="result-card__img" src="' +
        escapeHtml(image) +
        '" alt="' +
        escapeHtml(companyName) +
        '" loading="' +
        (featured ? 'eager' : 'lazy') +
        '">';
      if (bizImages.length >= 2) {
        var stripImages = bizImages.slice(1, 4);
        mediaHtml += '<div class="result-card__media-strip" aria-hidden="true">';
        stripImages.forEach(function (src) {
          mediaHtml +=
            '<span class="result-card__media-thumb"><img src="' +
            escapeHtml(src) +
            '" alt="" loading="lazy"></span>';
        });
        if (bizImages.length > 4) {
          mediaHtml +=
            '<span class="result-card__media-more">+' + (bizImages.length - 4) + '</span>';
        }
        mediaHtml += '</div>';
      }
      mediaHtml += '</div>';

      link.innerHTML =
        mediaHtml +
        '<div class="result-body">' +
        '<h3 class="result-card__title">' +
        escapeHtml(companyName) +
        '</h3>' +
        personHtml +
        regionsHtml +
        typeMetaHtml +
        tagsHtml +
        '</div>';

      link.querySelectorAll('.result-card__media img').forEach(function (img) {
        img.onerror = function () {
          img.src = placeholderImage();
        };
      });
      return link;
    }

    function isStillLoading(state) {
      if (!state) return true;
      if (!state.loaded || state.loading) return true;
      return !!(autoLoadAll && state.hasMore && !state.fullyLoaded);
    }

    function markTabFetchComplete(state) {
      if (!state || state.fullyLoaded) return;
      if (!state.hasMore && !state.loading) {
        state.fullyLoaded = true;
      }
    }

    function setLoadingVisible(state) {
      if (!loadingEl) return;
      /* Trello 984: keep shimmer while fetching — never flash empty/"not found". */
      var show =
        !state.error &&
        state.vendors.length === 0 &&
        (isStillLoading(state) || !state.loaded);
      loadingEl.hidden = !show;
    }

    function clearGrid() {
      grid.innerHTML = '';
    }

    function shimmerHtml() {
      var cards = '';
      for (var i = 0; i < 6; i += 1) {
        cards +=
          '<div class="ejuno-skeleton-result-card">' +
          '<span class="ejuno-skeleton-block ejuno-skeleton-block--img"></span>' +
          '<div class="ejuno-skeleton-result-card__body">' +
          '<span class="ejuno-skeleton-line ejuno-skeleton-line--title"></span>' +
          '<span class="ejuno-skeleton-line"></span>' +
          '<span class="ejuno-skeleton-line ejuno-skeleton-line--short"></span>' +
          '</div></div>';
      }
      return (
        '<div class="ejuno-skeleton-card-grid ejuno-vendor-filter-shimmer" aria-hidden="true" data-vendor-filter-loading>' +
        cards +
        '</div>'
      );
    }

    async function fetchPage(type) {
      var state = tabState[type];
      if (state.loading || !state.hasMore) return false;
      state.loading = true;
      setLoadingVisible(state);
      state.error = null;
      var page = state.nextPage;
      try {
        var res = await fetch(buildUrl(type, page, PAGE_LIMIT));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var result = await res.json();
        if (!result.status || !result.data || !Array.isArray(result.data.vendors)) {
          throw new Error('Invalid response');
        }
        if (result.data.totalVendors != null) {
          state.totalVendors = result.data.totalVendors;
        }
        mergeVendors(state, result.data.vendors);
        state.page = page;
        var totalPages = result.data.totalPages || 1;
        state.nextPage = page + 1;
        state.hasMore = page < totalPages;
        return true;
      } catch (e) {
        console.error('Vendor fetch error:', e);
        state.error = e.message || 'Failed to load vendors';
        state.hasMore = false;
        return false;
      } finally {
        state.loading = false;
        setLoadingVisible(state);
      }
    }

    async function loadTab(type, loadAll) {
      var state = tabState[type];
      if (state.fullyLoaded) {
        renderTab();
        return;
      }

      if (!state.loaded) {
        /* Show shimmer immediately (!loaded) — do not set loading=true here or fetchPage bails. */
        clearGrid();
        setLoadingVisible(state);
        if (type === 'all') await ensureFeaturedVendor(state);
        await fetchPage(type);
        if (type === 'all') await ensureFeaturedVendor(state);
        state.loaded = true;
        renderTab();
      }

      if (loadAll && autoLoadAll) {
        while (state.hasMore) {
          await fetchPage(type);
          renderTab();
        }
        state.fullyLoaded = true;
      }

      markTabFetchComplete(state);
      setLoadingVisible(state);
      renderTab();
    }

    function setCategoryLabel(text) {
      if (categoryLabel) categoryLabel.textContent = text || 'Category';
    }

    function buildSubfilters() {
      currentSubfilter = 'all';
      setCategoryLabel('Category');
      if (categoryPill) categoryPill.classList.remove('is-active');

      if (!categoryPill || !categoryList) return;
      if (currentTab === 'all') {
        categoryPill.hidden = true;
        categoryList.innerHTML = '';
        return;
      }

      var subcategories = {};
      tabState[currentTab].vendors.forEach(function (v) {
        var sub = getVendorSubcategory(v);
        if (sub) subcategories[sub] = true;
      });
      var keys = Object.keys(subcategories).sort();
      if (keys.length <= 1) {
        categoryPill.hidden = true;
        categoryList.innerHTML = '';
        return;
      }

      categoryList.innerHTML = '';
      var allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'ejuno-facet-pill__option is-selected';
      allBtn.dataset.value = 'all';
      allBtn.textContent = 'All categories';
      categoryList.appendChild(allBtn);

      keys.forEach(function (sub) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ejuno-facet-pill__option';
        btn.dataset.value = sub;
        btn.textContent = sub;
        categoryList.appendChild(btn);
      });

      categoryPill.hidden = false;
    }

    function buildRegionFilter() {
      if (!regionPill || !regionList) return;
      var counts = {};
      tabState[currentTab].vendors.forEach(function (v) {
        getVendorRegions(v).forEach(function (r) { counts[r] = (counts[r] || 0) + 1; });
      });
      var keys = Object.keys(counts).sort(function (a, b) {
        if (a === 'Elsewhere in Italy') return 1;
        if (b === 'Elsewhere in Italy') return -1;
        return a.localeCompare(b);
      });
      // Trello 923: the Region filter always offers the platform's hardcoded regions (snippets/ejuno-regions),
      // in the same order as the home page, whether or not a vendor in this tab lists them yet.
      if (Array.isArray(window.EJUNO_REGIONS) && window.EJUNO_REGIONS.length) keys = window.EJUNO_REGIONS.slice();
      if (!keys.length) {
        regionPill.hidden = true;
        regionList.innerHTML = '';
        currentRegion = 'all';
        return;
      }
      if (currentRegion !== 'all' && keys.indexOf(currentRegion) === -1) currentRegion = 'all';
      regionList.innerHTML = '';
      var allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'ejuno-facet-pill__option' + (currentRegion === 'all' ? ' is-selected' : '');
      allBtn.dataset.value = 'all';
      allBtn.textContent = 'All regions';
      regionList.appendChild(allBtn);
      keys.forEach(function (r) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ejuno-facet-pill__option' + (currentRegion === r ? ' is-selected' : '');
        btn.dataset.value = r;
        btn.textContent = r;
        regionList.appendChild(btn);
      });
      if (regionLabel) regionLabel.textContent = currentRegion === 'all' ? 'Region' : currentRegion;
      regionPill.classList.toggle('is-active', currentRegion !== 'all');
      regionPill.hidden = false;
    }

    function initVendorFacetPills() {
      var pills = root.querySelectorAll('[data-facet-pill]');
      pills.forEach(function (pill) {
        pill.addEventListener('toggle', function () {
          if (!pill.open) return;
          pills.forEach(function (other) {
            if (other !== pill) other.open = false;
          });
        });
      });

      if (categoryList) {
        categoryList.addEventListener('click', function (e) {
          var btn = e.target.closest('.ejuno-facet-pill__option');
          if (!btn) return;
          currentSubfilter = btn.dataset.value || 'all';
          categoryList.querySelectorAll('.ejuno-facet-pill__option').forEach(function (el) {
            el.classList.toggle('is-selected', el === btn);
          });
          if (currentSubfilter === 'all') {
            setCategoryLabel('Category');
            if (categoryPill) categoryPill.classList.remove('is-active');
          } else {
            setCategoryLabel(currentSubfilter);
            if (categoryPill) categoryPill.classList.add('is-active');
          }
          if (categoryPill) categoryPill.open = false;
          applyFilters();
        });
      }

      if (regionList) {
        regionList.addEventListener('click', function (e) {
          var btn = e.target.closest('.ejuno-facet-pill__option');
          if (!btn) return;
          currentRegion = btn.dataset.value || 'all';
          regionList.querySelectorAll('.ejuno-facet-pill__option').forEach(function (el) {
            el.classList.toggle('is-selected', el === btn);
          });
          if (regionLabel) regionLabel.textContent = currentRegion === 'all' ? 'Region' : currentRegion;
          if (regionPill) {
            regionPill.classList.toggle('is-active', currentRegion !== 'all');
            regionPill.open = false;
          }
          applyFilters();
        });
      }

      document.addEventListener('click', function (e) {
        if (!root.contains(e.target)) return;
        if (e.target.closest('[data-facet-pill]')) return;
        pills.forEach(function (pill) {
          pill.open = false;
        });
      });
    }

    function ensureFilterLoadingEl() {
      var el = grid.querySelector('[data-vendor-filter-loading]');
      if (el) return el;
      var wrap = document.createElement('div');
      wrap.innerHTML = shimmerHtml();
      el = wrap.firstChild;
      grid.appendChild(el);
      return el;
    }

    function applyFilters() {
      var cards = grid.querySelectorAll('.result-card');
      var visibleCount = 0;
      var searchTerm = currentSearch.trim().toLowerCase();
      cards.forEach(function (link) {
        var sub = link.dataset.vendorSubcategory || '';
        var vendorName = link.dataset.vendorName || '';
        var matchesSub = currentSubfilter === 'all' || sub === currentSubfilter;
        var matchesSearch = !searchTerm || vendorName.indexOf(searchTerm) !== -1;
        var regions = link.dataset.vendorRegions || '';
        var matchesRegion = currentRegion === 'all' || regions.indexOf('|' + currentRegion + '|') !== -1;
        var visible = matchesSub && matchesSearch && matchesRegion;
        link.classList.toggle('is-filtered-out', !visible);
        if (visible) visibleCount += 1;
      });

      var state = tabState[currentTab];
      /* Trello 984: while vendors are still loading, show shimmer — never empty/"not found". */
      var stillLoading = isStillLoading(state);
      var noResults = grid.querySelector('[data-vendor-no-results]');
      var filterLoading = grid.querySelector('[data-vendor-filter-loading]');

      if (visibleCount === 0 && stillLoading && cards.length > 0) {
        if (noResults) noResults.remove();
        filterLoading = ensureFilterLoadingEl();
        filterLoading.hidden = false;
      } else if (visibleCount === 0 && !stillLoading && cards.length === 0) {
        if (filterLoading) filterLoading.remove();
        if (!noResults) {
          noResults = document.createElement('div');
          noResults.className =
            'ejuno-collection-empty ejuno-empty-friendly ejuno-vendor-marketplace__empty';
          noResults.dataset.vendorNoResults = '';
          noResults.innerHTML =
            '<h3>Vendor not found</h3>' +
            '<p>We couldn&rsquo;t find a vendor for this request. Try a different search or browse all vendors.</p>' +
            '<div class="ejuno-empty-friendly__actions">' +
            '<button type="button" class="btn ghost" data-vendor-clear-filters>See all vendors</button>' +
            '</div>';
          grid.appendChild(noResults);
        }
        noResults.hidden = false;
      } else if (visibleCount === 0 && cards.length > 0) {
        if (filterLoading) filterLoading.remove();
        if (!noResults) {
          noResults = document.createElement('div');
          noResults.className = 'ejuno-collection-empty ejuno-empty-friendly ejuno-vendor-marketplace__empty';
          noResults.dataset.vendorNoResults = '';
          noResults.innerHTML =
            '<h3 data-vendor-empty-title></h3>' +
            '<p>Try a different word, or tell us what you have in mind and we&rsquo;ll help you find it.</p>' +
            '<div class="ejuno-empty-friendly__actions">' +
            '<a class="btn primary" href="/pages/contact">Ask us</a>' +
            '<button type="button" class="btn ghost" data-vendor-clear-filters>See all vendors</button>' +
            '</div>';
          grid.appendChild(noResults);
        }
        var emptyTitle = noResults.querySelector('[data-vendor-empty-title]');
        if (emptyTitle) {
          var q = currentSearch.trim();
          if (q) {
            emptyTitle.textContent = 'Vendor not found';
          } else if (currentRegion !== 'all') {
            emptyTitle.textContent = 'Nothing matches that region yet';
          } else if (currentSubfilter !== 'all') {
            emptyTitle.textContent = 'Nothing matches your filters yet';
          } else {
            emptyTitle.textContent = 'Nothing matches your search yet';
          }
        }
        noResults.hidden = false;
      } else {
        if (filterLoading) filterLoading.remove();
        if (noResults) noResults.remove();
      }

      if (loadWrap) loadWrap.hidden = !!searchTerm || visibleCount === 0;
      // Trello 665: the "Showing N vendors" line follows the filtered cards.
      updateLoadMore();
    }

    function clearVendorFilters() {
      currentSubfilter = 'all';
      currentRegion = 'all';
      currentSearch = '';
      if (searchInput) searchInput.value = '';
      if (categoryPill) {
        categoryPill.classList.remove('is-active');
        categoryPill.open = false;
        if (categoryLabel) categoryLabel.textContent = 'Category';
        categoryPill.querySelectorAll('.ejuno-facet-pill__option').forEach(function (opt) {
          opt.classList.toggle('is-selected', (opt.dataset.value || 'all') === 'all');
        });
      }
      if (regionPill) {
        regionPill.classList.remove('is-active');
        regionPill.open = false;
        if (regionLabel) regionLabel.textContent = 'Region';
        regionPill.querySelectorAll('.ejuno-facet-pill__option').forEach(function (opt) {
          opt.classList.toggle('is-selected', (opt.dataset.value || 'all') === 'all');
        });
      }
      var allTab = tabs.querySelector('[data-vendor-tab="all"]');
      if (allTab && currentTab !== 'all') {
        tabs.querySelectorAll('[data-vendor-tab]').forEach(function (t) {
          t.classList.remove('is-active');
        });
        allTab.classList.add('is-active');
        currentTab = 'all';
        loadTab('all', true);
        return;
      }
      applyFilters();
      updateLoadMore();
    }

    grid.addEventListener('click', function (e) {
      var clearBtn = e.target.closest('[data-vendor-clear-filters]');
      if (!clearBtn) return;
      e.preventDefault();
      clearVendorFilters();
    });

    function updateLoadMore() {
      if (loadBtn) loadBtn.hidden = true;
      if (!loadWrap || !loadMeta) return;
      var state = tabState[currentTab];
      var shown = state.vendors.length;
      var total = state.totalVendors != null ? state.totalVendors : shown;
      var ejFiltered = currentSubfilter !== 'all' || currentRegion !== 'all' || !!currentSearch.trim();
      if (ejFiltered) {
        var ejVisible = grid.querySelectorAll('.result-card:not(.is-filtered-out)').length;
        var ejSfx = state.loading && shown ? ' · loading more…' : '';
        loadMeta.textContent = 'Showing ' + ejVisible + ' ' + (ejVisible === 1 ? 'vendor' : 'vendors') + ejSfx;
        /* Hide the count line when the friendly empty state is showing. */
        loadWrap.hidden = !shown || ejVisible === 0;
        return;
      }
      var suffix = state.loading && shown ? ' · loading more…' : '';
      var canLoadMore = autoLoadAll ? false : state.hasMore && !state.fullyLoaded;
      if (!canLoadMore && total > shown) {
        total = shown;
      }
      loadMeta.textContent =
        'Showing ' + shown + (canLoadMore && total > shown ? ' of ' + total : '') + ' vendors' + suffix;
      loadWrap.hidden = !shown || !!currentSearch.trim();
    }

    function renderTab() {
      var state = tabState[currentTab];
      setLoadingVisible(state);

      if (state.error && !state.vendors.length) {
        clearGrid();
        grid.innerHTML =
          '<p class="ejuno-vendor-marketplace__state">Could not load vendors. Please refresh the page.</p>';
        if (loadWrap) loadWrap.hidden = true;
        return;
      }

      if (!state.loaded || (state.vendors.length === 0 && isStillLoading(state))) {
        clearGrid();
        setLoadingVisible(state);
        return;
      }

      clearGrid();

      /* Empty list only after loading has fully finished (Trello 984). */
      if (state.vendors.length === 0) {
        if (loadingEl) loadingEl.hidden = true;
        grid.innerHTML =
          '<div class="ejuno-collection-empty ejuno-empty-friendly ejuno-vendor-marketplace__empty" data-vendor-no-results>' +
          '<h3>Vendor not found</h3>' +
          '<p>We couldn&rsquo;t find any vendors to show right now. Try again shortly or browse our services.</p>' +
          '<div class="ejuno-empty-friendly__actions">' +
          '<a class="btn primary" href="/pages/contact">Ask us</a>' +
          '<a class="btn ghost" href="/pages/all-services">See all services</a>' +
          '</div></div>';
        if (loadWrap) loadWrap.hidden = true;
        return;
      }

      if (loadingEl) loadingEl.hidden = true;

      var featureFirst = canFeatureFirst();
      var vendorsToShow = orderedVendors(state.vendors);
      vendorsToShow.forEach(function (vendor, index) {
        var isFeatured =
          featureFirst &&
          index === 0 &&
          (!featuredVendorId || vendor._id === featuredVendorId);
        grid.appendChild(createVendorCard(vendor, isFeatured));
      });
      buildSubfilters();
      buildRegionFilter();
      applyFilters();
      updateLoadMore();
    }

    tabs.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-vendor-tab]');
      if (!tab) return;
      tabs.querySelectorAll('[data-vendor-tab]').forEach(function (t) {
        t.classList.remove('is-active');
      });
      tab.classList.add('is-active');
      if (categoryPill) categoryPill.open = false;
      currentTab = tab.getAttribute('data-vendor-tab') || 'all';
      currentSubfilter = 'all';
      currentSearch = '';
      if (searchInput) searchInput.value = '';
      loadTab(currentTab, true);
    });

    initVendorFacetPills();

    function runSearchFromInput() {
      if (!searchInput) return;
      currentSearch = searchInput.value;
      applyFilters();
      updateLoadMore();
    }

    if (searchInput) {
      searchInput.addEventListener('input', runSearchFromInput);
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          runSearchFromInput();
        }
      });
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', runSearchFromInput);
    }

    if (loadBtn) {
      loadBtn.addEventListener('click', async function () {
        await fetchPage(currentTab);
        if (!tabState[currentTab].hasMore) {
          tabState[currentTab].fullyLoaded = true;
        }
        renderTab();
      });
    }

    loadingEl && (loadingEl.hidden = false);
    loadTab('all', true);
  }

  function boot() {
    document.querySelectorAll('[data-ejuno-vendor-marketplace]').forEach(initVendorMarketplace);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('shopify:section:load', boot);
})();
