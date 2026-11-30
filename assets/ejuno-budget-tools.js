/**
 * t685u: /pages/budget looks like the couple dashboard Budget Tools page.
 * Data is loaded by ejuno-planning-pages.js (loadBudget -> root._ejBudgetView); this file only renders it.
 * Read-only: no expense / budget writes from the storefront. "Open full form", "Add new expense" and the
 * pencil open Budget Tools on the couple dashboard. No Export data / Add budget plan buttons.
 * Trello 812 reopen (23 Nov 2026):
 *  2) Expense mix ring is drawn like the dashboard: each slice is cost / budget, the unused part of the budget
 *     stays empty, and the label is (spent + committed) / budget. Legend % is of the budget too.
 *  3) No Edit / Action column in the summary table.
 * Trello 938 (24 Nov 2026): on a wedding-plan tab, Estimated Budget uses that plan's budget (same as
 *     "Plan budget" and the couple dashboard) so the range and mix percentages stay in sync. The
 *     Budget Calculation tab still uses the couple weddingBudget.
 */
(function () {
  if (window.ejunoBudgetTools) return;

  /* One distinct colour per category, in the order categories first appear (same order as the dashboard).
     First four match the dashboard Expense mix (olive, mauve, ochre, slate teal). Committed stays grey. */
  var COLORS = ['#5E6B4A', '#9A4C62', '#C58A3B', '#5A7075', '#4A5F7E', '#B5654A', '#7E5A8C', '#8DA57A',
    '#8A6A58', '#D49A9A', '#3E5A4C', '#C9B183', '#2F6F8F'];
  var COMMITTED = '#A8A29E';
  var TRACK = '#EEE6DE';
  var PAGE = 5;
  var CATEGORY_OPTIONS = ['Product Vendor', 'Venue', 'Service', 'External', 'Clothing and Footwear', 'Home Goods',
    'Personal Items', 'Jewelry & Accessories', 'Sports & Outdoors', 'Health & Wellness', 'Food & Beverages',
    'Travel & Luggage', 'Other'];
  var RANGE_KEYS = ['<30000', '30001-60007', '60001-100000', '100001-150000', '150001-200000', '>200000'];
  var ICON_CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  var ICON_EDIT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* €103.041.088,33 like the dashboard */
  function euro(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    var s = Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (v < 0 ? '−' : '') + '€' + s;
  }
  function whole(n) {
    return Math.round(Number(n) || 0).toLocaleString('de-DE');
  }
  function pct(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    return (Math.round(v * 10) / 10).toFixed(1) + '%';
  }
  /* '100001-150000' -> €100.001-150.000 ; '$60,001 - $100,000' (plan budgets) -> €60.001-100.000 */
  function rangeNums(raw) {
    var key = String(raw || '').trim();
    if (!key) return null;
    var nums = key.replace(/[,.](?=\d{3}(\D|$))/g, '').match(/\d+(?:\.\d+)?/g) || [];
    nums = nums.map(Number);
    if (!nums.length) return null;
    if (key.charAt(0) === '<' || /^under/i.test(key)) return { lo: 0, hi: nums[0], kind: 'lt' };
    if (key.charAt(0) === '>' || /^over/i.test(key) || /\+$/.test(key)) return { lo: nums[0], hi: nums[0], kind: 'gt' };
    if (nums.length >= 2) return { lo: nums[0], hi: nums[1], kind: 'range' };
    return { lo: nums[0], hi: nums[0], kind: 'one' };
  }
  function rangeLabel(raw) {
    if (raw === '30001-60007') raw = '30001-60000';
    var r = rangeNums(raw);
    if (!r) return '';
    if (r.kind === 'lt') return 'Under €' + whole(r.hi);
    if (r.kind === 'gt') return 'Over €' + whole(r.lo);
    if (r.kind === 'one') return '€' + whole(r.lo);
    return '€' + whole(r.lo) + '-' + whole(r.hi);
  }
  function rangeCap(raw, h) {
    if (h && typeof h.budgetCap === 'function') {
      var c = h.budgetCap(raw);
      if (c > 0 && !/\$|,/.test(String(raw))) return c;
    }
    var r = rangeNums(raw);
    return r ? r.hi : 0;
  }
  /* same budget figure the couple dashboard uses for its % (maxBudgetValue) */
  function dashCap(raw) {
    if (raw == null) return 0;
    if (typeof raw === 'number') return raw > 0 ? raw : 0;
    var m = String(raw).trim();
    if (!m) return 0;
    if (m.indexOf('-') !== -1) return Number(m.split('-')[1]) || 0;
    if (m.charAt(0) === '>') return 100000;
    if (m.charAt(0) === '<') return Number(m.slice(1)) || 0;
    var n = Number(m);
    return isFinite(n) && n > 0 ? n : 0;
  }
  function fmtDate(raw) {
    if (!raw) return '-';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function itemCost(item, h) {
    if (h && typeof h.budgetItemCost === 'function') return h.budgetItemCost(item);
    return Number(item && item.cost) || 0;
  }
  function catLabel(raw, h) {
    if (h && typeof h.budgetCategoryLabel === 'function') return h.budgetCategoryLabel(raw);
    return raw ? String(raw) : 'Other';
  }
  function eventTitle(ev) {
    if (!ev) return '-';
    if (typeof ev === 'object') return ev.title || ev.name || '-';
    return '-';
  }
  function dashUrl(h) {
    var base = '';
    try { base = h && typeof h.dashboardBase === 'function' ? h.dashboardBase() : ''; } catch (e) { base = ''; }
    if (!base) {
      base = /(^|\.)test-skylinx\.myshopify\.com$/i.test(location.hostname)
        ? 'https://ejuno-staging.web.app/couple-dashboard' : 'https://app.ejuno.io/couple-dashboard';
    }
    return base.replace(/\/+$/, '') + '/budget';
  }

  function summarise(tab, h) {
    var cats = [];
    var by = {};
    var spent = 0;
    (tab.items || []).forEach(function (it) {
      if (!it) return;
      var c = catLabel(it.category, h);
      var cost = itemCost(it, h);
      if (!by[c]) { by[c] = { name: c, total: 0, items: [] }; cats.push(by[c]); }
      by[c].total += cost;
      by[c].items.push(it);
      spent += cost;
    });
    cats.forEach(function (c, i) { c.color = COLORS[i % COLORS.length]; });
    var committed = tab.isExpense && h && typeof h.committedBudget === 'function' ? Number(h.committedBudget(tab.items)) || 0 : 0;
    return { cats: cats, spent: spent, committed: committed };
  }

  /* t690u: after the couple picks a category, only that category's slice is coloured.
     812 reopen: slices are a share of the budget (like the dashboard); the unused budget stays as empty track. */
  function ringBackground(cats, committed, only, cap) {
    var parts = cats.map(function (c) { return { v: c.total, c: (only && c.name !== only) ? TRACK : c.color }; });
    if (committed > 0) parts.push({ v: committed, c: only ? TRACK : COMMITTED });
    var total = parts.reduce(function (a, p) { return a + (p.v > 0 ? p.v : 0); }, 0);
    var base = cap > 0 ? Math.max(cap, total) : total;
    if (!(total > 0) || !(base > 0)) return TRACK;
    var stops = [];
    var acc = 0;
    parts.forEach(function (p) {
      if (!(p.v > 0)) return;
      var w = (p.v / base) * 100;
      if (p.c !== TRACK && w < 0.6) w = 0.6; /* keep tiny categories visible as a thin slice */
      var next = Math.min(100, acc + w);
      stops.push(p.c + ' ' + acc.toFixed(3) + '% ' + next.toFixed(3) + '%');
      acc = next;
    });
    if (acc < 100) stops.push(TRACK + ' ' + acc.toFixed(3) + '% 100%');
    return 'conic-gradient(' + stops.join(',') + ')';
  }

  function qs(el, s) { return el.querySelector(s); }

  function renderChips(bt, view, root, h) {
    var wrap = qs(bt, '[data-ej-bt-chips]');
    if (!wrap) return;
    wrap.innerHTML = '';
    view.tabs.forEach(function (tab, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ej-bt-chip';
      b.setAttribute('aria-pressed', i === view.active ? 'true' : 'false');
      b.title = tab.title;
      b.textContent = tab.title;
      b.addEventListener('click', function () {
        if (view.active === i) return;
        view.active = i;
        view.category = null;
        view.picked = false;
        view.shown = PAGE;
        render(root, view, h);
      });
      wrap.appendChild(b);
    });
    wrap.hidden = false;
  }

  function renderCards(bt, view, tab, sum, cap, wedRange, h) {
    var isPlan = !tab.isExpense;
    var estRaw = wedRange;
    var est = rangeLabel(estRaw);
    var usedPct = cap > 0 ? (sum.spent / cap) * 100 : 0;
    var barPct = cap > 0 ? ((sum.spent + (isPlan ? 0 : sum.committed)) / cap) * 100 : 0;
    qs(bt, '[data-ej-bt-est]').textContent = est || 'Not set';
    qs(bt, '[data-ej-bt-progress]').style.width = Math.max(0, Math.min(100, barPct)).toFixed(1) + '%';
    var bar = qs(bt, '[data-ej-bt-progress]').parentNode;
    if (bar) bar.title = pct(barPct) + ' of estimated budget used' + (isPlan ? '' : ' (spent + committed)');
    var sel = qs(bt, '[data-ej-bt-range]');
    sel.innerHTML = '';
    var keys = RANGE_KEYS.slice();
    var cur = String(estRaw || '');
    if (cur && keys.indexOf(cur) === -1) {
      var same = keys.filter(function (k) { return rangeLabel(k) === rangeLabel(cur); })[0];
      if (same) cur = same;
      else keys.push(cur);
    }
    var blank = document.createElement('option');
    blank.value = '';
    blank.textContent = 'Select budget range';
    sel.appendChild(blank);
    keys.forEach(function (k) {
      var o = document.createElement('option');
      o.value = k;
      o.textContent = rangeLabel(k);
      sel.appendChild(o);
    });
    sel.value = cur;
    qs(bt, '[data-ej-bt-spent]').textContent = euro(sum.spent);
    qs(bt, '[data-ej-bt-spent-cap]').textContent = 'Booked and paid expenses (' + pct(usedPct) + ')';
    if (isPlan) {
      qs(bt, '[data-ej-bt-third-title]').textContent = 'Plan budget';
      qs(bt, '[data-ej-bt-third]').textContent = rangeLabel(tab.budget) || 'Not set';
      qs(bt, '[data-ej-bt-third-cap]').textContent = 'Selected wedding plan budget range';
    } else {
      qs(bt, '[data-ej-bt-third-title]').textContent = 'Committed budget';
      qs(bt, '[data-ej-bt-third]').textContent = euro(sum.committed);
      qs(bt, '[data-ej-bt-third-cap]').textContent = 'Upcoming booked payments (' + pct(cap > 0 ? (sum.committed / cap) * 100 : 0) + ')';
    }
  }

  function renderMix(bt, view, sum, cap, root, h) {
    var ring = qs(bt, '[data-ej-bt-ring]');
    var label = qs(bt, '[data-ej-bt-ring-label]');
    var list = qs(bt, '[data-ej-bt-mix-list]');
    var ringCommitted = view.tabs[view.active] && view.tabs[view.active].isExpense ? sum.committed : 0;
    ring.style.background = ringBackground(sum.cats, ringCommitted, view.picked ? view.category : null, cap);
    var allIn = sum.spent + ringCommitted;
    label.textContent = (cap > 0 ? pct((allIn / cap) * 100) : (allIn > 0 ? '100.0%' : '0.0%')) + ' of budget used';
    list.innerHTML = '';
    var all = cap > 0 ? Math.max(cap, allIn) : allIn;
    var count = sum.cats.length + (sum.committed > 0 ? 1 : 0);
    list.classList.toggle('is-single', count < 3);
    if (!sum.cats.length && !(sum.committed > 0)) {
      list.innerHTML = '<p class="ej-bt-empty">No expenses yet. Add your first expense in Budget Tools.</p>';
      return;
    }
    var add = function (name, n, total, color, active, disabled) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ej-bt-mix-item' + (active ? ' is-active' : '');
      if (disabled) b.disabled = true;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.innerHTML = '<span class="ej-bt-swatch"></span><span class="ej-bt-mix-main"><strong>' +
        (n != null ? '<span class="ej-bt-count">' + n + '</span>' : '') +
        '<span class="ej-bt-cat"></span></strong><span class="ej-bt-amount"></span></span>';
      b.querySelector('.ej-bt-swatch').style.background = color;
      b.querySelector('.ej-bt-cat').textContent = name;
      b.querySelector('.ej-bt-amount').textContent = euro(total) + ' (' + pct(all > 0 ? (total / all) * 100 : 0) + ')';
      list.appendChild(b);
      return b;
    };
    sum.cats.forEach(function (c) {
      var b = add(c.name, c.items.length, c.total, c.color, c.name === view.category, false);
      b.addEventListener('click', function () {
        if (view.category === c.name) {
          /* clicking the selected category again shows the full mix */
          view.picked = !view.picked;
          if (root._ejBtSel) root._ejBtSel.picked = view.picked;
          ring.style.background = ringBackground(sum.cats, ringCommitted, view.picked ? view.category : null, cap);
          return;
        }
        view.picked = true;
        view.category = c.name;
        view.shown = PAGE;
        render(root, view, h);
      });
    });
    if (sum.committed > 0) add('Committed', null, sum.committed, COMMITTED, false, true);
  }

  function renderTable(bt, view, sum, h) {
    var url = dashUrl(h);
    var title = qs(bt, '[data-ej-bt-cat-title]');
    var total = qs(bt, '[data-ej-bt-cat-total]');
    var body = qs(bt, '[data-ej-bt-table]');
    var foot = qs(bt, '[data-ej-bt-foot]');
    var cat = null;
    sum.cats.forEach(function (c) { if (c.name === view.category) cat = c; });
    if (!cat) {
      title.textContent = 'Expenses';
      total.innerHTML = 'Total expenses: <strong>' + euro(0) + '</strong>';
      body.innerHTML = '<p class="ej-bt-note-empty">No expenses yet.</p>';
      foot.hidden = true;
      return;
    }
    title.textContent = cat.name;
    total.innerHTML = 'Total expenses: <strong>' + esc(euro(cat.total)) + '</strong>';
    var hasInst = cat.items.some(function (it) { return Array.isArray(it.installments) && it.installments.length; });
    var shown = Math.min(cat.items.length, view.shown || PAGE);
    var html = '<table class="ej-bt-table"><thead><tr>' + (hasInst ? '<th class="ej-bt-chev"><span class="visually-hidden">Details</span></th>' : '') +
      '<th>Item</th><th>Cost</th><th>Expense date</th><th>Associated event</th><th>Note</th></tr></thead><tbody>';
    cat.items.slice(0, shown).forEach(function (it, i) {
      var inst = Array.isArray(it.installments) ? it.installments.filter(Boolean) : [];
      var note = it.note && String(it.note).trim() ? String(it.note).trim() : '-';
      var name = it.title || it.name || '-';
      html += '<tr data-row="' + i + '">' +
        (hasInst ? '<td class="ej-bt-chev">' + (inst.length ? '<button type="button" class="ej-bt-expand" aria-expanded="false" aria-label="Show payments for ' + esc(name) + '">' + ICON_CHEV + '</button>' : '') + '</td>' : '') +
        '<td class="ej-bt-item"><span class="ej-bt-trunc" title="' + esc(name) + '">' + esc(name) + '</span></td>' +
        '<td>' + esc(euro(itemCost(it, h))) + '</td>' +
        '<td>' + esc(fmtDate(it.expenseDate || it.date || it.createdAt)) + '</td>' +
        '<td><span class="ej-bt-trunc">' + esc(eventTitle(it.event)) + '</span></td>' +
        '<td><span class="ej-bt-trunc" title="' + esc(note) + '">' + esc(note) + '</span></td></tr>';
      if (inst.length) {
        var sub = '<div class="ej-bt-sub-row"><span>Initial Deposit</span><span>Amount: ' + esc(euro(it.cost)) + '</span><span>Paid: <span class="ej-bt-badge">Yes</span></span></div>';
        inst.forEach(function (p, k) {
          var lbl = k === inst.length - 1 ? 'Final Payment' : 'Installment ' + (p.installmentNo || k + 1);
          var paid = p.isPaid === true;
          sub += '<div class="ej-bt-sub-row"><span>' + esc(lbl) + '</span><span>Amount: ' + esc(euro(p.price)) + '</span><span>Paid: <span class="ej-bt-badge' + (paid ? '' : ' is-no') + '">' + (paid ? 'Yes' : 'No') + '</span></span></div>';
        });
        html += '<tr class="ej-bt-sub" data-sub="' + i + '" hidden><td colspan="6">' + sub + '</td></tr>';
      }
    });
    html += '</tbody></table>';
    body.innerHTML = html;
    body.querySelectorAll('.ej-bt-expand').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tr = btn.closest('tr');
        var sub = body.querySelector('[data-sub="' + tr.getAttribute('data-row') + '"]');
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        tr.classList.toggle('is-open', open);
        if (sub) sub.hidden = !open;
      });
    });
    foot.hidden = shown >= cat.items.length;
  }

  function render(root, view, h) {
    h = h || (window.__ejunoPlanningHelpers && window.__ejunoPlanningHelpers.budgetTools) || {};
    var bt = qs(root, '[data-ej-bt]');
    if (!bt || !view || !view.tabs || !view.tabs.length) return;
    /* data can be reloaded (session sync); keep the chip / category the couple picked */
    var keep = root._ejBtSel;
    if (!view._btInit) {
      view._btInit = true;
      if (keep) {
        view.tabs.forEach(function (t, i) { if (t.title === keep.title) view.active = i; });
        view.category = keep.category;
        view.picked = !!keep.picked;
        view.shown = keep.shown || PAGE;
      }
    }
    if (typeof view.active !== 'number' || !view.tabs[view.active]) view.active = 0;
    var tab = view.tabs[view.active];
    var wedRange = view.tabs[0].budget;
    /* Trello 938: plan tabs use the plan budget for Estimated Budget + % of budget used. */
    var estRange = (!tab.isExpense && tab.budget) ? tab.budget : wedRange;
    var sum = summarise(tab, h);
    var catNames = sum.cats.map(function (c) { return c.name; });
    if (!view.category || catNames.indexOf(view.category) === -1) {
      view.category = catNames[0] || null;
      view.shown = PAGE;
    }
    var cap = dashCap(estRange);
    bt.setAttribute('data-ej-bt-view', tab.isExpense ? 'overall' : 'plan');
    root._ejBtSel = { title: tab.title, category: view.category, shown: view.shown, picked: !!view.picked };
    renderChips(bt, view, root, h);
    renderCards(bt, view, tab, sum, cap, estRange, h);
    renderMix(bt, view, sum, cap, root, h);
    renderTable(bt, view, sum, h);
    var url = dashUrl(h);
    bt.querySelectorAll('[data-ej-bt-dash]').forEach(function (a) { a.href = url; });
    var more = qs(bt, '[data-ej-bt-more]');
    if (more && !more._ejBound) {
      more._ejBound = true;
      more.addEventListener('click', function () {
        var v = root._ejBudgetView;
        if (!v || !v.tabs || !v.tabs[v.active]) return;
        v.shown = (v.shown || PAGE) + PAGE;
        if (root._ejBtSel) root._ejBtSel.shown = v.shown;
        renderTable(bt, v, summarise(v.tabs[v.active], h), h);
      });
    }
    var form = qs(bt, '[data-ej-bt-form]');
    if (form && !form._ejBound) {
      form._ejBound = true;
      var csel = qs(form, 'select');
      if (csel && csel.options.length <= 1) {
        CATEGORY_OPTIONS.forEach(function (c) {
          var o = document.createElement('option');
          o.value = c;
          o.textContent = c;
          csel.appendChild(o);
        });
      }
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        window.location.href = dashUrl(h);
      });
    }
    /* the old theme hero above this section is replaced by the Budget Tools header */
    document.querySelectorAll('.product-head').forEach(function (el) {
      if (!el.closest('[data-ej-bt-wrap]') && el.closest('.shopify-section')) el.closest('.shopify-section').style.display = 'none';
    });
  }

  window.ejunoBudgetTools = { render: render, euro: euro, rangeLabel: rangeLabel, COLORS: COLORS, COMMITTED: COMMITTED };

  /* planning-pages may have loaded the data before this file ran */
  function pending() {
    document.querySelectorAll('[data-ej-plan-root]').forEach(function (root) {
      if (root._ejBudgetView && root._ejBudgetPending) {
        root._ejBudgetPending = false;
        render(root, root._ejBudgetView);
      }
    });
  }
  pending();
  document.addEventListener('DOMContentLoaded', pending);
})();
