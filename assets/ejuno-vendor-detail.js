(function () {
  function stars(n) {
    var rounded = Math.round(Number(n) || 0);
    var out = '';
    for (var i = 0; i < 5; i += 1) out += i < rounded ? '★' : '☆';
    return out;
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function stripHtml(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function truncate(text, max) {
    if (!text || text.length <= max) return text || '';
    return text.slice(0, max).trim() + '…';
  }

  function absUrl(url) {
    if (!url) return '';
    var s = String(url).trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (s.indexOf('//') === 0) return 'https:' + s;
    if (s.charAt(0) === '/') return s;
    return 'https://' + s.replace(/^\/+/, '');
  }

  function imageFrom(item) {
    if (!item) return '';
    if (typeof item === 'string') return item.trim();
    return String(item.url || item.src || item.image || '').trim();
  }

  function normalizeBusinessImages(data) {
    if (!data || !Array.isArray(data.businessImages)) return [];
    return data.businessImages.map(imageFrom).filter(Boolean);
  }

  function pickHeroImage(data, businessImages) {
    return (
      data.featuredImage ||
      (businessImages && businessImages[0]) ||
      data.coverPhoto ||
      data.profilePhoto ||
      ''
    );
  }

  function serviceChips(data) {
    var chips = [];
    if (Array.isArray(data.services)) {
      data.services.forEach(function (s) {
        if (s && chips.indexOf(s) === -1) chips.push(String(s));
      });
    }
    if (Array.isArray(data.venueTypes)) {
      data.venueTypes.forEach(function (s) {
        if (s && chips.indexOf(s) === -1) chips.push(String(s));
      });
    }
    if (data.serviceType && chips.indexOf(data.serviceType) === -1) {
      chips.push(String(data.serviceType));
    }
    if (data.mainProductCategory && chips.indexOf(data.mainProductCategory) === -1) {
      chips.push(String(data.mainProductCategory));
    }
    return chips;
  }

  function typeLabel(data) {
    if (data.type === 'Product Vendor') return 'Product vendor';
    return data.type || 'Vendor';
  }

  function locationLine(data) {
    return [data.city, data.country].filter(Boolean).join(', ');
  }

  function aboutText(data) {
    return (
      stripHtml(data.description || '') ||
      stripHtml(data.businessInfo || '') ||
      ''
    );
  }

  function initVendorDetail(root) {
    if (!root || root.dataset.bound === '1') return;

    var params = new URLSearchParams(window.location.search);
    var vendorId = params.get('id');
    var missing = root.querySelector('[data-vendor-missing]');
    var content = root.querySelector('[data-vendor-content]');
    var skeleton = root.querySelector('.ejuno-vendor-detail__skeleton');

    function hideLoaderNow() {
      root.classList.remove('is-loading');
      if (skeleton) skeleton.hidden = true;
    }

    if (!vendorId) {
      hideLoaderNow();
      if (content) content.setAttribute('hidden', '');
      if (missing) {
        missing.removeAttribute('hidden');
        missing.innerHTML =
          '<p class="ejuno-vd__empty">Missing vendor id. Choose a vendor from the <a href="/pages/vendor-marketplace">marketplace</a>.</p>';
      }
      return;
    }

    root.dataset.bound = '1';
    var apiBase = String(
      root.getAttribute('data-api-base') ||
        window.EJUNO_API_BASE ||
        window.EJUNO_API ||
        'https://ejuno-dev.skylinxtech.co/api'
    ).replace(/\/$/, '');

    var heroEl = root.querySelector('[data-vendor-hero]');
    var galleryWrap = root.querySelector('[data-vendor-gallery-wrap]');
    var gallery = root.querySelector('[data-vendor-gallery]');
    var identity = root.querySelector('[data-vendor-identity]');
    var aside = root.querySelector('[data-vendor-aside]');
    var aboutBlock = root.querySelector('[data-vendor-about-block]');
    var aboutEl = root.querySelector('[data-vendor-about]');
    var productsEl = root.querySelector('[data-vendor-products]');
    var reviewsBlock = root.querySelector('[data-vendor-reviews-block]');
    var reviewsEl = root.querySelector('[data-vendor-reviews]');
    var reviewsHeading = root.querySelector('[data-vendor-reviews-heading]');
    var faqsBlock = root.querySelector('[data-vendor-faqs-block]');
    var faqsEl = root.querySelector('[data-vendor-faqs]');

    var vendorLoaded = false;
    var productsLoaded = false;

    function showContent() {
      if (content) content.removeAttribute('hidden');
      if (missing) missing.setAttribute('hidden', '');
    }

    function showVendorNotFound(message) {
      hideLoaderNow();
      if (content) content.setAttribute('hidden', '');
      if (missing) {
        missing.removeAttribute('hidden');
        missing.innerHTML =
          '<p class="ejuno-vd__empty ejuno-vd__empty--not-found">' +
          escapeHtml(message || 'Vendor not found') +
          '. <a href="/pages/vendor-marketplace">Back to marketplace</a></p>';
      }
    }

    function checkDone() {
      if (!vendorLoaded) return;
      showContent();
      if (productsLoaded) hideLoaderNow();
    }

    function renderHero(src, alt) {
      if (!heroEl) return;
      if (!src) {
        heroEl.hidden = true;
        heroEl.innerHTML = '';
        return;
      }
      heroEl.hidden = false;
      heroEl.innerHTML =
        '<img src="' +
        escapeHtml(src) +
        '" alt="' +
        escapeHtml(alt || 'Vendor') +
        '" loading="eager">';
    }

    function renderGallery(images, alt) {
      if (!gallery || !galleryWrap) return;
      gallery.innerHTML = '';
      if (!images || images.length < 2) {
        galleryWrap.hidden = true;
        return;
      }
      galleryWrap.hidden = false;
      var shown = images.slice(0, 5);
      shown.forEach(function (src, index) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'ejuno-vd__gallery-item';
        if (index === 0) item.classList.add('ejuno-vd__gallery-item--main');
        item.innerHTML =
          '<img src="' +
          escapeHtml(src) +
          '" alt="' +
          escapeHtml(alt || 'Gallery') +
          ' ' +
          (index + 1) +
          '" loading="' +
          (index === 0 ? 'eager' : 'lazy') +
          '">';
        if (index === 4 && images.length > 5) {
          item.innerHTML +=
            '<span class="ejuno-vd__gallery-more"><strong>+' +
            (images.length - 5) +
            '</strong><span>more photos</span></span>';
        }
        gallery.appendChild(item);
      });
    }

    function renderIdentity(data, bizImages) {
      if (!identity) return;
      var title = data.companyName || data.businessName || data.name || 'Vendor';
      var loc = locationLine(data);
      var chips = serviceChips(data);
      var stats = data.overallRatingStats;
      var ratingHtml = '';
      if (stats && Number(stats.totalRatings || 0) > 0) {
        ratingHtml =
          '<div class="ejuno-vd__rating">' +
          '<span class="ejuno-vd__stars" aria-hidden="true">' +
          stars(stats.averageOverallExperience) +
          '</span>' +
          '<strong>' +
          Number(stats.averageOverallExperience || 0).toFixed(1) +
          '</strong>' +
          '<span class="ejuno-vd__muted">(' +
          (stats.totalRatings || 0) +
          ')</span></div>';
      }

      identity.innerHTML =
        '<p class="ejuno-vd__eyebrow">' +
        escapeHtml(typeLabel(data)) +
        '</p>' +
        '<h1 class="ejuno-vd__title">' +
        escapeHtml(title) +
        '</h1>' +
        (loc ? '<p class="ejuno-vd__location">' + escapeHtml(loc) + '</p>' : '') +
        ratingHtml +
        (chips.length
          ? '<ul class="ejuno-vd__chips">' +
            chips
              .map(function (c) {
                return '<li>' + escapeHtml(c) + '</li>';
              })
              .join('') +
            '</ul>'
          : '');
    }

    function renderAside(data) {
      if (!aside) return;
      var person = data.name && data.name !== (data.companyName || data.businessName) ? data.name : '';
      var bizImages = normalizeBusinessImages(data);
      var asideImg = pickHeroImage(data, bizImages);
      var links = [];
      if (data.companyWebsite) {
        links.push({ label: 'Website', href: absUrl(data.companyWebsite) });
      }
      if (data.instagram) links.push({ label: 'Instagram', href: absUrl(data.instagram) });
      if (data.facebook) links.push({ label: 'Facebook', href: absUrl(data.facebook) });
      if (data.youtube) links.push({ label: 'YouTube', href: absUrl(data.youtube) });
      if (data.tiktok) links.push({ label: 'TikTok', href: absUrl(data.tiktok) });

      var rows = [];
      if (data.city) rows.push(['City', data.city]);
      if (data.country) rows.push(['Country', data.country]);
      if (Array.isArray(data.serviceAreas) && data.serviceAreas.length) {
        rows.push(['Service areas', data.serviceAreas.join(', ')]);
      }

      aside.innerHTML =
        '<div class="ejuno-vd__card">' +
        (asideImg
          ? '<div class="ejuno-vd__card-media"><img src="' +
            escapeHtml(asideImg) +
            '" alt="' +
            escapeHtml(data.companyName || data.name || 'Vendor') +
            '" loading="lazy"></div>'
          : '') +
        '<div class="ejuno-vd__card-body">' +
        (person ? '<p class="ejuno-vd__person">' + escapeHtml(person) + '</p>' : '') +
        (rows.length
          ? '<dl class="ejuno-vd__facts">' +
            rows
              .map(function (r) {
                return (
                  '<div><dt>' +
                  escapeHtml(r[0]) +
                  '</dt><dd>' +
                  escapeHtml(r[1]) +
                  '</dd></div>'
                );
              })
              .join('') +
            '</dl>'
          : '') +
        (links.length
          ? '<div class="ejuno-vd__links">' +
            links
              .map(function (l) {
                return (
                  '<a href="' +
                  escapeHtml(l.href) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  escapeHtml(l.label) +
                  '</a>'
                );
              })
              .join('') +
            '</div>'
          : '') +
        '<a class="btn secondary ejuno-vd__marketplace-cta" href="/pages/vendor-marketplace">Browse marketplace</a>' +
        '</div></div>';
    }

    function renderAbout(data) {
      var text = aboutText(data);
      if (!aboutBlock || !aboutEl) return;
      if (!text) {
        aboutBlock.hidden = true;
        aboutEl.innerHTML = '';
        return;
      }
      aboutBlock.hidden = false;
      aboutEl.innerHTML = '<p>' + escapeHtml(text) + '</p>';
    }

    function renderFaqs(faqs) {
      if (!faqsBlock || !faqsEl) return;
      var list = Array.isArray(faqs) ? faqs.filter(Boolean) : [];
      if (!list.length) {
        faqsBlock.hidden = true;
        faqsEl.innerHTML = '';
        return;
      }
      faqsBlock.hidden = false;
      faqsEl.innerHTML = list
        .map(function (f) {
          var q = f.question || f.q || f.title || '';
          var a = f.answer || f.a || f.body || '';
          if (!q && !a) return '';
          return (
            '<details class="ejuno-vd__faq">' +
            '<summary>' +
            escapeHtml(q || 'Question') +
            '</summary>' +
            '<div class="ejuno-vd__faq-a">' +
            escapeHtml(a) +
            '</div></details>'
          );
        })
        .filter(Boolean)
        .join('');
    }

    function renderReviews(data) {
      if (!reviewsEl || !reviewsBlock) return;
      var ratings = data.coupleRatings || [];
      var stats = data.overallRatingStats;
      if (!ratings.length) {
        reviewsBlock.hidden = true;
        reviewsEl.innerHTML = '';
        return;
      }
      reviewsBlock.hidden = false;
      if (reviewsHeading) reviewsHeading.hidden = false;

      var summary = '';
      if (stats) {
        summary =
          '<div class="ejuno-vd__review-summary">' +
          '<span class="ejuno-vd__stars" aria-hidden="true">' +
          stars(stats.averageOverallExperience) +
          '</span>' +
          '<strong>' +
          Number(stats.averageOverallExperience || 0).toFixed(1) +
          '</strong>' +
          '<span class="ejuno-vd__muted">(' +
          (stats.totalRatings || ratings.length) +
          ' reviews)</span></div>';
      }

      var cards = ratings
        .map(function (r) {
          var name = r.couple
            ? ((r.couple.firstName || '') + ' ' + (r.couple.lastName || '')).trim()
            : 'Guest';
          name = name || 'Guest';
          var comment = r.comment || '';
          var adminComment = r.adminComment || '';
          var date = r.reviewedAt
            ? new Date(r.reviewedAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })
            : '';
          var tags = Array.isArray(r.tags) ? r.tags : [];
          return (
            '<article class="ejuno-vd__review">' +
            '<div class="ejuno-vd__review-head">' +
            '<strong>' +
            escapeHtml(name) +
            '</strong>' +
            '<span class="ejuno-vd__stars" aria-hidden="true">' +
            stars(r.ratings && r.ratings.overallExperience) +
            '</span>' +
            (date ? '<time class="ejuno-vd__muted">' + escapeHtml(date) + '</time>' : '') +
            '</div>' +
            (comment ? '<p>' + escapeHtml(comment) + '</p>' : '') +
            (tags.length
              ? '<ul class="ejuno-vd__chips ejuno-vd__chips--sm">' +
                tags
                  .map(function (t) {
                    return '<li>' + escapeHtml(t) + '</li>';
                  })
                  .join('') +
                '</ul>'
              : '') +
            (adminComment
              ? '<div class="ejuno-vd__admin-reply"><strong>eJuno</strong><p>' +
                escapeHtml(adminComment) +
                '</p></div>'
              : '') +
            '</article>'
          );
        })
        .join('');

      reviewsEl.innerHTML = summary + cards;
    }

    function renderProducts(list) {
      if (!productsEl) return;
      var active = (list || []).filter(function (p) {
        return String(p.status || '').toLowerCase() === 'active';
      });
      if (!active.length) {
        productsEl.innerHTML = '<p class="ejuno-vd__empty">No active listings yet.</p>';
        return;
      }
      productsEl.innerHTML = active
        .slice(0, 24)
        .map(function (product) {
          var image =
            (product.images && product.images[0] && product.images[0].src) ||
            'https://cdn.shopify.com/s/files/1/0814/3061/0213/files/61889128724be9b53a7d9893de2e8d0c_07aeaf89-fc48-4f2d-bb73-8fc7fd1eb50d';
          var desc = truncate(stripHtml(product.body_html), 110);
          var href = product.handle ? '/products/' + encodeURIComponent(product.handle) : '#';
          var priceHtml =
            window.EjunoCardPrice && typeof window.EjunoCardPrice.htmlForProduct === 'function'
              ? window.EjunoCardPrice.htmlForProduct(product)
              : '';
          var kind = String(product.type || '').toLowerCase();
          var cta =
            kind === 'service' || kind === 'venue' ? 'View & book' : 'View product';
          return (
            '<a class="ejuno-vd__product" href="' +
            escapeHtml(href) +
            '">' +
            '<div class="ejuno-vd__product-media"><img src="' +
            escapeHtml(image) +
            '" alt="' +
            escapeHtml(product.title || '') +
            '" loading="lazy"></div>' +
            '<div class="ejuno-vd__product-body">' +
            '<h3>' +
            escapeHtml(product.title || 'Listing') +
            '</h3>' +
            (desc ? '<p>' + escapeHtml(desc) + '</p>' : '') +
            priceHtml +
            '<span class="ejuno-vd__product-cta">' +
            cta +
            ' →</span>' +
            '</div></a>'
          );
        })
        .join('');
    }

    var vendorUrl = apiBase + '/vendors/' + encodeURIComponent(vendorId);
    var productsUrl = vendorUrl + '/products';

    fetch(vendorUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('NOT_FOUND');
        return res.json();
      })
      .then(function (payload) {
        if (payload && payload.status === false) {
          throw new Error('NOT_FOUND');
        }
        var data = payload && (payload.data || payload.vendor);
        if (!data && payload && payload._id) data = payload;
        if (!data || !data._id) throw new Error('NOT_FOUND');

        var title = data.companyName || data.businessName || data.name || 'Vendor';
        document.title = title + ' · eJuno';

        var bizImages = normalizeBusinessImages(data);
        var heroSrc = pickHeroImage(data, bizImages);

        // Gallery when 2+ business images; otherwise a single full-bleed hero.
        if (bizImages.length >= 2) {
          if (heroEl) {
            heroEl.hidden = true;
            heroEl.innerHTML = '';
          }
          renderGallery(bizImages, title);
        } else {
          if (galleryWrap) galleryWrap.hidden = true;
          renderHero(heroSrc, title);
        }

        renderIdentity(data, bizImages);
        renderAside(data);
        renderAbout(data);
        renderReviews(data);
        renderFaqs(data.faqs);

        vendorLoaded = true;
        checkDone();
      })
      .catch(function (err) {
        var notFound = err && err.message === 'NOT_FOUND';
        if (notFound) {
          showVendorNotFound('Vendor not found');
        } else if (identity) {
          identity.innerHTML =
            '<p class="ejuno-vd__empty">Unable to load this vendor. <a href="/pages/vendor-marketplace">Back to marketplace</a></p>';
          vendorLoaded = true;
          productsLoaded = true;
          checkDone();
          return;
        }
        vendorLoaded = true;
        productsLoaded = true;
      });

    fetch(productsUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('Products HTTP ' + res.status);
        return res.json();
      })
      .then(function (payload) {
        renderProducts((payload && payload.data) || []);
        productsLoaded = true;
        checkDone();
      })
      .catch(function () {
        if (productsEl) {
          productsEl.innerHTML = '<p class="ejuno-vd__empty">Unable to load listings.</p>';
        }
        productsLoaded = true;
        checkDone();
      });
  }

  function boot() {
    document.querySelectorAll('[data-ejuno-vendor-detail]').forEach(initVendorDetail);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
