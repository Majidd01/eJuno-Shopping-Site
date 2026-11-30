/**
 * Trello 812: real Budget / Guest List / Checklist data + couple-only gating.
 * Relies on #814 session-sync (ejunoClearStoreSession, showLoginPopups, cdpAuthChanged).
 * 16 Nov: couple dashboard now sends ?coupleId=<couple _id> on every storefront link.
 * coupleId is persisted (tied to the customerId it arrived with) and used for
 * /weddings/couple/:coupleId, /invitations/couple/:coupleId and the journey checklist.
 */
(function () {
  if (window.__ejunoPlanningPages) return;
  window.__ejunoPlanningPages = true;

  var COUPLE_ID_KEY = 'coupleId';
  var COUPLE_OWNER_KEY = 'coupleIdCustomerId';
  var PLAN_PATHS = {
    '/pages/guest-list': true,
    '/pages/budget': true,
    '/pages/wedding-check-list': true
  };

  function isPlanPath(path) {
    path = String(path || '').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
    return /\/pages\/(guest-list|budget|wedding-check-list)$/.test(path);
  }
  var BAR_COLORS = ['#914e61', '#c9b183', '#6b7a4e', '#8a6a58', '#5e7374', '#9f4b55', '#c4873a', '#6b7280'];
  /* t671u (#812 QA 18 Nov "add differ colours instead of berry for all options"): each budget category gets its own
     distinct colour (berry, olive, ochre, teal, rose, mocha, sand, slate blue) like the couple dashboard Expense mix.
     Ring segments, legend dots, category bars and the Summary swatches all read this list. Committed stays grey. */
  var BUDGET_COLORS = ['#7A3F52', '#6B7A4E', '#C4873A', '#4F7A7C', '#C77B8B', '#8A6A58', '#C9B183', '#4A5F7E'];
  var BUDGET_WARN = '#B54708';
  var BUDGET_WARN_BG = '#FDF0E4';
  var BUDGET_TRACK = '#EDE6DE';
  var BUDGET_RANGE_LABELS = {
    '<30000': 'under €30,000',
    '30001-60007': '€30,001–€60,000',
    '60001-100000': '€60,001–€100,000',
    '100001-150000': '€100,001–€150,000',
    '150001-200000': '€150,001–€200,000',
    '>200000': 'over €200,000'
  };

  function apiBase() {
    return String(window.EJUNO_API_BASE || window.EJUNO_API || '')
      .trim()
      .replace(/\/+$/, '');
  }

  function rawToken() {
    return String(localStorage.getItem('authToken') || '').trim().replace(/^Bearer\s+/i, '');
  }

  function authHeader() {
    var token = rawToken();
    return token ? 'Bearer ' + token : '';
  }

  function customerId() {
    return String(localStorage.getItem('customerId') || '').trim();
  }

  function usableId(value) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return '';
    if (/^(null|undefined|false|nan|0)$/i.test(v)) return '';
    return v;
  }

  function storeCoupleId(id) {
    id = usableId(id);
    if (!id) return false;
    try {
      localStorage.setItem(COUPLE_ID_KEY, id);
      var owner = String(localStorage.getItem('customerId') || '').trim();
      if (owner) localStorage.setItem(COUPLE_OWNER_KEY, owner);
      else localStorage.removeItem(COUPLE_OWNER_KEY);
    } catch (e) {}
    return true;
  }

  function dropCoupleId() {
    try {
      localStorage.removeItem(COUPLE_ID_KEY);
      localStorage.removeItem(COUPLE_OWNER_KEY);
    } catch (e) {}
  }

  function coupleId() {
    var id = usableId(localStorage.getItem(COUPLE_ID_KEY));
    if (!id) return '';
    var owner = String(localStorage.getItem(COUPLE_OWNER_KEY) || '').trim();
    var cust = String(localStorage.getItem('customerId') || '').trim();
    /* A coupleId saved for another account must not be reused after a different couple signs in. */
    if (owner && cust && owner !== cust) return '';
    return id;
  }

  function userRole() {
    return String(localStorage.getItem('customerRole') || localStorage.getItem('customerType') || '')
      .toLowerCase()
      .trim();
  }

  function sessionState() {
    var token = rawToken();
    var cid = customerId();
    var role = userRole();
    if (!token || !cid) return { kind: 'anon', role: '', loggedIn: false, isCouple: false };
    if (role === 'guest') return { kind: 'guest', role: role, loggedIn: true, isCouple: false };
    if (role === 'vendor') return { kind: 'vendor', role: role, loggedIn: true, isCouple: false };
    return { kind: 'couple', role: role || 'couple', loggedIn: true, isCouple: true };
  }

  function persistCoupleIdFromPayload(payload, fallbackRole) {
    var root = payload && payload.data ? payload.data : payload || {};
    var user = root.user || {};
    var role = String(
      root.role || root.customerRole || root.userRole || user.role || fallbackRole || ''
    ).toLowerCase();
    if (role === 'guest' || role === 'vendor') {
      dropCoupleId();
      return;
    }
    var explicit = usableId(root.coupleId || user.coupleId);
    if (explicit) {
      persistAfterSession(explicit);
      return;
    }
    var id = usableId(root._id || user._id);
    if (id && id !== String(root.customerId || user.customerId || '') && !/^\d+$/.test(id)) {
      persistAfterSession(id);
    }
  }

  /* persistCdpLoginSession writes customerId after our hook runs, so tie the owner on the next tick. */
  function persistAfterSession(id) {
    storeCoupleId(id);
    setTimeout(function () { storeCoupleId(id); }, 0);
  }

  function hookPersist() {
    if (window.__ejunoPlanPersistHooked) return;
    if (typeof window.persistCdpLoginSession !== 'function') return;
    window.__ejunoPlanPersistHooked = true;
    var orig = window.persistCdpLoginSession;
    window.persistCdpLoginSession = function (payload, fallbackRole) {
      persistCoupleIdFromPayload(payload, fallbackRole);
      return orig.apply(this, arguments);
    };
  }

  function hookClear() {
    if (window.__ejunoPlanClearHooked) return;
    if (typeof window.ejunoClearStoreSession !== 'function') return;
    window.__ejunoPlanClearHooked = true;
    var orig = window.ejunoClearStoreSession;
    window.ejunoClearStoreSession = function () {
      dropCoupleId();
      return orig.apply(this, arguments);
    };
  }

  function clearCoupleIdIfLoggedOut() {
    var s = sessionState();
    if (!s.isCouple) dropCoupleId();
  }

  function formatEuro(amount) {
    var n = Number(amount);
    if (!isFinite(n)) n = 0;
    var abs = Math.abs(n);
    var formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return (n < 0 ? '−' : '') + '€' + formatted;
  }

  function formatEuroWhole(n) {
    var v = Number(n) || 0;
    return '€' + Math.round(v).toLocaleString('en-US');
  }

  function formatBudgetRange(raw) {
    if (!raw) return '';
    var key = String(raw).trim();
    if (BUDGET_RANGE_LABELS[key]) return BUDGET_RANGE_LABELS[key];
    if (key.charAt(0) === '<') return 'under ' + formatEuroWhole(key.replace(/[^\d]/g, ''));
    if (key.charAt(0) === '>') return 'over ' + formatEuroWhole(key.replace(/[^\d]/g, ''));
    var parts = key.split('-');
    if (parts.length === 2) return formatEuroWhole(parts[0]) + '–' + formatEuroWhole(parts[1]);
    return key;
  }

  function ensurePlanningLoginPopup() {
    if (typeof window.showLoginPopups === 'function') return;
    window.showLoginPopups = function showLoginPopups(requestData) {
      if (document.querySelector('.ejuno-login-popup, .login-popup')) return;
      var dashboard = 'https://app.ejuno.io/couple-dashboard';
      var header = document.querySelector('[data-header-account][data-url-couple]');
      var fromHeader = header && header.getAttribute('data-url-couple');
      if (fromHeader && fromHeader.trim()) dashboard = fromHeader.trim();
      var popup = document.createElement('div');
      popup.className = 'login-popup ejuno-login-popup';
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-modal', 'true');
      popup.innerHTML =
        '<div class="login-modal"><button type="button" class="close-btn cdp-modal-close" aria-label="Close">&times;</button>' +
        '<div class="tabs" role="tablist">' +
        '<button type="button" class="tab-btn active" data-tab="coupleTab">Couple</button>' +
        '<button type="button" class="tab-btn" data-tab="guestTab">Guest</button></div>' +
        '<div id="coupleTab" class="tab-content">' +
        '<div class="login-header"><h2>Welcome</h2><p>Login to continue</p></div>' +
        '<div class="emailSection"><div class="login-email-row">' +
        '<input type="email" class="loginEmail input" placeholder="Enter your email" autocomplete="email" />' +
        '<button type="button" class="sendOtpBtn btn">Send OTP</button></div><div class="msg sendMsg"></div>' +
        '<p class="login-signup">Don&apos;t have an account? <a class="login-signup__link" href="' + dashboard + '" data-login-signup>Sign up</a></p></div>' +
        '<div class="otpSection" style="display:none"><p class="login-otp-sent">Code sent to <span class="otpEmail"></span></p>' +
        '<div class="otp-wrapper">' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '</div><div class="msg otpMsg"></div><div class="resend">Didn\'t receive? <button type="button" class="resendOtpBtn" disabled>Resend in <span class="countdown">30</span>s</button></div>' +
        '<button type="button" class="verifyOtpBtn btn">Verify</button><div class="msg verifyMsg"></div></div></div>' +
        '<div id="guestTab" class="tab-content" style="display:none">' +
        '<div class="login-header"><h2>Welcome</h2><p>Login to continue</p></div>' +
        '<div class="emailSection"><div class="login-email-row">' +
        '<input type="email" class="loginEmail input" placeholder="Enter your email" autocomplete="email" />' +
        '<button type="button" class="sendOtpBtn btn">Send OTP</button></div><div class="msg sendMsg"></div></div>' +
        '<div class="otpSection" style="display:none"><p class="login-otp-sent">Code sent to <span class="otpEmail"></span></p>' +
        '<div class="otp-wrapper">' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '<input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code" />' +
        '</div><div class="msg otpMsg"></div><div class="resend">Didn\'t receive? <button type="button" class="resendOtpBtn" disabled>Resend in <span class="countdown">30</span>s</button></div>' +
        '<button type="button" class="verifyOtpBtn btn">Verify</button><div class="msg verifyMsg"></div></div></div></div>';
      document.body.appendChild(popup);
      var closer = popup.querySelector('.cdp-modal-close');
      if (closer) closer.onclick = function () { popup.remove(); };
      popup.querySelectorAll('.tab-btn').forEach(function (btn) {
        btn.onclick = function () {
          popup.querySelectorAll('.tab-btn').forEach(function (item) { item.classList.remove('active'); });
          popup.querySelectorAll('.tab-content').forEach(function (tab) { tab.style.display = 'none'; });
          btn.classList.add('active');
          var tab = popup.querySelector('#' + btn.getAttribute('data-tab'));
          if (tab) tab.style.display = 'block';
        };
      });
      popup.querySelectorAll('[data-login-signup]').forEach(function (link) {
        link.addEventListener('click', function () {
          try { sessionStorage.setItem('ejunoReturnAfterSignup', window.location.href); } catch (err) {}
        });
      });
      popup.querySelectorAll('.tab-content').forEach(function (tab) {
        var savedEmail = '';
        var isGuest = tab.id === 'guestTab';
        var emailSection = tab.querySelector('.emailSection');
        var otpSection = tab.querySelector('.otpSection');
        var emailInput = tab.querySelector('.loginEmail');
        var sendOtpBtn = tab.querySelector('.sendOtpBtn');
        var verifyOtpBtn = tab.querySelector('.verifyOtpBtn');
        var resendOtpBtn = tab.querySelector('.resendOtpBtn');
        var countdown = tab.querySelector('.countdown');
        var otpEmail = tab.querySelector('.otpEmail');
        var otpInputs = tab.querySelectorAll('.otp-input');
        var sendMsg = tab.querySelector('.sendMsg');
        var verifyMsg = tab.querySelector('.verifyMsg');
        var timer = null;
        function setMsg(el, type, text) {
          if (!el) return;
          el.style.display = 'block';
          el.className = 'msg ' + type;
          el.textContent = text;
        }
        function apiRoot() {
          var base = apiBase();
          return base + (isGuest ? '/guests' : '/couples');
        }
        function startTimer() {
          var time = 30;
          if (resendOtpBtn) resendOtpBtn.disabled = true;
          if (countdown) countdown.textContent = time;
          if (timer) clearInterval(timer);
          timer = setInterval(function () {
            time -= 1;
            if (countdown) countdown.textContent = time;
            if (time <= 0) {
              clearInterval(timer);
              if (resendOtpBtn) resendOtpBtn.disabled = false;
            }
          }, 1000);
        }
        if (sendOtpBtn) sendOtpBtn.onclick = function () {
          var email = emailInput ? emailInput.value.trim() : '';
          if (sendMsg) sendMsg.style.display = 'none';
          if (!email) return setMsg(sendMsg, 'error', 'Please enter email');
          savedEmail = email;
          fetch(apiRoot() + '/send-login-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contactEmail: email })
          }).then(function (res) { return res.json(); }).then(function (data) {
            if (!data.status) return setMsg(sendMsg, 'error', data.message || 'Failed to send OTP');
            setMsg(sendMsg, 'success', 'OTP sent successfully');
            if (emailSection) emailSection.style.display = 'none';
            if (otpSection) otpSection.style.display = 'block';
            if (otpEmail) otpEmail.textContent = email;
            otpInputs.forEach(function (input) { input.value = ''; });
            if (otpInputs[0]) otpInputs[0].focus();
            startTimer();
          }).catch(function () { setMsg(sendMsg, 'error', 'Network error'); });
        };
        if (resendOtpBtn) resendOtpBtn.onclick = function () { if (sendOtpBtn) sendOtpBtn.click(); };
        if (verifyOtpBtn) verifyOtpBtn.onclick = function () {
          var otp = Array.prototype.map.call(otpInputs, function (input) { return input.value; }).join('');
          if (verifyMsg) verifyMsg.style.display = 'none';
          if (otp.length !== 6) return setMsg(verifyMsg, 'error', 'Enter 6-digit OTP');
          fetch(apiRoot() + '/verify-login-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contactEmail: savedEmail, otp: otp })
          }).then(function (res) { return res.json(); }).then(function (data) {
            if (!data.status) {
              otpInputs.forEach(function (input) { input.value = ''; });
              if (otpInputs[0]) otpInputs[0].focus();
              return setMsg(verifyMsg, 'error', 'Invalid OTP');
            }
            setMsg(verifyMsg, 'success', 'Login successful');
            if (typeof window.persistCdpLoginSession === 'function') {
              window.persistCdpLoginSession(data, isGuest ? 'guest' : 'couple');
            }
            setTimeout(function () {
              popup.remove();
              if (typeof requestData === 'function') requestData();
            }, 1200);
          }).catch(function () { setMsg(verifyMsg, 'error', 'Network error'); });
        };
        otpInputs.forEach(function (input, index) {
          input.oninput = function () {
            input.value = input.value.replace(/\D/g, '');
            if (input.value && index < 5 && otpInputs[index + 1]) otpInputs[index + 1].focus();
          };
        });
      });
    };
  }

  function openLogin() {
    if (typeof window.ejunoOpenStoreLoginPopup === 'function') {
      window.ejunoOpenStoreLoginPopup();
      return;
    }
    ensurePlanningLoginPopup();
    if (typeof window.showLoginPopups === 'function') {
      window.showLoginPopups(null);
      return;
    }
    var btn = document.querySelector('[data-ejuno-storefront-login], [data-header-account] [data-header-account-signed-out] button, [data-header-account-signed-out] a, [data-open-login]');
    if (btn) btn.click();
  }

  function handleAuthFailure() {
    if (typeof window.ejunoClearStoreSession === 'function') {
      window.ejunoClearStoreSession();
    } else {
      try {
        ['authToken', 'customerId', 'customerEmail', 'customerFirstName', 'customerLastName', 'customerName', 'customerRole', 'customerType', 'customerPhone', COUPLE_ID_KEY, COUPLE_OWNER_KEY].forEach(function (k) {
          localStorage.removeItem(k);
        });
      } catch (e) {}
      try { document.dispatchEvent(new CustomEvent('cdpAuthChanged')); } catch (err) {}
    }
    openLogin();
  }

  function isRevokedPayload(body) {
    if (!body || typeof body !== 'object') return false;
    var code = body.code || body.errorCode || (body.error && body.error.code) || '';
    return String(code) === 'SESSION_REVOKED';
  }

  function notifySessionRevoked(body) {
    var msg = (body && (body.message || body.msg)) ||
      'Your session was ended because you signed in somewhere else. Please sign in again.';
    if (typeof window.ejunoHandleSessionRevoked === 'function') {
      window.ejunoHandleSessionRevoked(msg);
      return;
    }
    handleAuthFailure();
  }

  function parseFetchResult(res) {
    return res.text().then(function (text) {
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
      return { ok: res.ok, status: res.status, body: body };
    });
  }

  function unwrapResult(result) {
    if (isRevokedPayload(result.body)) {
      notifySessionRevoked(result.body);
      var revokedErr = new Error('auth');
      revokedErr.code = 'auth';
      revokedErr.revoked = true;
      revokedErr.result = result;
      throw revokedErr;
    }
    if (result.status === 401) {
      handleAuthFailure();
      var err = new Error('auth');
      err.code = 'auth';
      err.result = result;
      throw err;
    }
    if (!result.ok) {
      var httpErr = new Error((result.body && result.body.message) || ('HTTP ' + result.status));
      httpErr.code = 'http';
      httpErr.status = result.status;
      httpErr.result = result;
      throw httpErr;
    }
    return result.body && result.body.data !== undefined ? result.body.data : result.body;
  }

  function apiGet(path) {
    var base = apiBase();
    if (!base) return Promise.reject(new Error('Missing API base'));
    return fetch(base + path, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: authHeader()
      }
    }).then(parseFetchResult).then(unwrapResult);
  }

  function apiSend(method, path, payload) {
    var base = apiBase();
    if (!base) return Promise.reject(new Error('Missing API base'));
    return fetch(base + path, {
      method: method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader()
      },
      body: JSON.stringify(payload || {})
    }).then(parseFetchResult).then(unwrapResult);
  }

  function qs(root, sel) {
    return root.querySelector(sel);
  }

  function showStatus(root, type, title, message, actionLabel, actionFn) {
    var status = qs(root, '[data-ej-plan-status]');
    var body = qs(root, '[data-ej-plan-body]');
    var advice = root.parentElement && root.parentElement.querySelector('[data-ej-plan-advice]');
    if (body) body.hidden = true;
    if (advice) advice.hidden = true;
    if (!status) return;
    status.hidden = false;
    status.className = 'ej-plan-status ej-plan-status--' + type;
    status.innerHTML = '';
    if (title) {
      var h = document.createElement('p');
      h.className = 'ej-plan-status__title';
      h.textContent = title;
      status.appendChild(h);
    }
    if (message) {
      var p = document.createElement('p');
      p.className = 'ej-plan-status__msg';
      p.textContent = message;
      status.appendChild(p);
    }
    if (actionLabel && actionFn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary';
      b.textContent = actionLabel;
      b.addEventListener('click', actionFn);
      status.appendChild(b);
    }
  }

  function showBody(root) {
    var status = qs(root, '[data-ej-plan-status]');
    var body = qs(root, '[data-ej-plan-body]');
    var scope = root.parentElement || root;
    if (status) status.hidden = true;
    if (body) body.hidden = false;
    scope.querySelectorAll('[data-ej-plan-advice], .ej-cl-timeframe').forEach(function (el) {
      el.hidden = true;
    });
  }

  function showSignIn(root) {
    showStatus(
      root,
      'signin',
      'Sign in to view your wedding plans',
      'This page is available to logged-in couples. Sign in to see your real budget, guest list or checklist.',
      'Sign in',
      openLogin
    );
  }

  function showForCouples(root) {
    showStatus(
      root,
      'forbidden',
      'This page is for couples',
      'Budget, guest list and checklist are part of the couple planning tools. Switch to a couple account to use them.',
      null,
      null
    );
  }

  function showLoading(root) {
    showStatus(root, 'loading', 'Loading…', 'Fetching your planning data.', null, null);
  }

  function showError(root, message) {
    showStatus(
      root,
      'error',
      'We couldn’t load this page',
      message || 'Something went wrong. Please try again.',
      'Try again',
      function () { loadPages(); }
    );
  }

  function showEmpty(root, message) {
    showStatus(root, 'empty', 'Nothing here yet', message || 'No data to show yet. You can add it in the couple dashboard.', null, null);
  }

  function syncFooter(isCouple) {
    /* Footer Plan links only — do not hide marketing tool cards on /pages/plan-your-wedding. */
    document.querySelectorAll('footer a[href], .footer a[href]').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      var path = href;
      try {
        path = new URL(href, window.location.origin).pathname;
      } catch (e) {}
      if (!isPlanPath(path)) return;
      a.classList.toggle('ej-plan-footer-hidden', !isCouple);
      if (!isCouple) a.setAttribute('hidden', '');
      else a.removeAttribute('hidden');
    });
  }

  function applyAuthFromUrlEarly() {
    if (typeof window.applyEjunoAuthFromUrl === 'function') {
      try { window.applyEjunoAuthFromUrl(); } catch (e) {}
    }
    try {
      var params = new URLSearchParams(window.location.search);
      var couple = usableId(params.get('coupleId') || params.get('couple_id') || params.get('_id'));
      var hadParam = params.has('coupleId') || params.has('couple_id') || params.has('_id');
      /* Only keep it for a signed-in session (customerId comes from the same dashboard link). */
      if (couple && rawToken() && customerId()) storeCoupleId(couple);
      if (hadParam) {
        var url = new URL(window.location.href);
        ['coupleId', 'couple_id', '_id'].forEach(function (k) { url.searchParams.delete(k); });
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
    } catch (e) {}
  }

  /* ---------- Guest list ---------- */

  function invitationPeople(inv) {
    var people = [];
    if (!inv) return people;
    if (inv.guestName) {
      people.push({ name: inv.guestName, response: inv.guestResponse });
    }
    if (inv.guestPartnerName) {
      people.push({ name: inv.guestPartnerName, response: inv.guestPartnerResponse });
    }
    (inv.guestFamilyDetails || []).forEach(function (m) {
      if (m && m.name) {
        var famResp = m.response;
        if ('guestResponse' in m && famResp == null) famResp = m.guestResponse;
        people.push({ name: m.name, response: famResp });
      }
    });
    return people;
  }

  function normalizeResponse(value) {
    if (value === true) return 'accepted';
    if (value === false || value == null || value === '') return 'pending';
    var s = String(value).trim().toLowerCase();
    if (s === 'accepted' || s === 'accept' || s === 'attending' || s === 'confirmed' || s === 'yes') return 'accepted';
    if (s === 'declined' || s === 'decline' || s === 'rejected' || s === 'no') return 'declined';
    return 'pending';
  }

  function rsvpCounts(people) {
    var counts = { accepted: 0, pending: 0, declined: 0 };
    (people || []).forEach(function (p) { counts[normalizeResponse(p.response)] += 1; });
    return counts;
  }

  function householdRsvp(people) {
    var counts = rsvpCounts(people);
    var keys = ['accepted', 'pending', 'declined'].filter(function (k) { return counts[k] > 0; });
    if (keys.length === 1) return keys[0];
    if (keys.length === 0) return 'pending';
    return 'split';
  }

  function rsvpLabel(code) {
    if (code === 'accepted') return 'Confirmed';
    if (code === 'declined') return 'Declined';
    if (code === 'split') return '';
    return 'Pending';
  }

  function rsvpClass(code) {
    if (code === 'accepted') return 'status';
    if (code === 'declined') return 'status status--declined';
    return 'status status--pending';
  }

  function rsvpBadge(people) {
    var counts = rsvpCounts(people);
    var parts = [];
    if (counts.accepted) parts.push(counts.accepted === (people || []).length ? 'Confirmed' : (counts.accepted + ' Confirmed'));
    if (counts.pending) parts.push(counts.pending === (people || []).length ? 'Pending' : (counts.pending + ' Pending'));
    if (counts.declined) parts.push(counts.declined === (people || []).length ? 'Declined' : (counts.declined + ' Declined'));
    var code = householdRsvp(people);
    return {
      code: code,
      label: parts.join(', ') || 'Pending',
      className: rsvpClass(code === 'split' ? 'pending' : code)
    };
  }

  function householdName(inv, people) {
    if (people.length <= 1) return (inv && inv.guestName) || 'Guest';
    return people.map(function (p) { return p.name; }).join(', ');
  }

  function eventArchived(inv) {
    var ev = inv && inv.event;
    return !!(ev && typeof ev === 'object' && ev.status === 'archived');
  }

  function invitationScore(inv) {
    var ev = inv && inv.event;
    var title = ev && typeof ev === 'object' ? String(ev.title || ev.venueTitle || '') : '';
    title = title.toLowerCase();
    if (/ceremony|reception|wedding dinner|wedding/.test(title)) return 3;
    return 1;
  }

  function pickActiveInvitation(group) {
    if (!group) return null;
    var list = group.invitations;
    if (!Array.isArray(list) || !list.length) {
      if (group.guestName || group.guestResponse || group.guestFamilyDetails) return group;
      return null;
    }
    var active = list.filter(function (x) { return x && x.status !== 'archived' && !eventArchived(x); });
    active.sort(function (a, b) { return invitationScore(b) - invitationScore(a); });
    return active[0] || null;
  }

  function buildHouseholds(data) {
    var rows = [];
    (data || []).forEach(function (group) {
      var inv = pickActiveInvitation(group);
      if (!inv) return;
      var people = invitationPeople(inv);
      if (!people.length) return;
      var rsvp = householdRsvp(people);
      rows.push({
        name: householdName(inv, people),
        size: people.length,
        rsvp: rsvp,
        type: inv.guestType || '',
        people: people
      });
    });
    return rows;
  }

  function guestKpis(rows) {
    var invited = 0, attending = 0, pending = 0, declined = 0;
    rows.forEach(function (row) {
      invited += row.size;
      row.people.forEach(function (p) {
        var r = normalizeResponse(p.response);
        if (r === 'accepted') attending += 1;
        else if (r === 'declined') declined += 1;
        else pending += 1;
      });
    });
    return { invited: invited, attending: attending, pending: pending, declined: declined };
  }

  function renderGuestList(root, rows) {
    var kpis = guestKpis(rows);
    root.setAttribute('data-ej-rows', JSON.stringify(rows));
    qs(root, '[data-kpi="invited"] strong').textContent = String(kpis.invited);
    qs(root, '[data-kpi="attending"] strong').textContent = String(kpis.attending);
    qs(root, '[data-kpi="pending"] strong').textContent = String(kpis.pending);
    qs(root, '[data-kpi="declined"] strong').textContent = String(kpis.declined);
    bindGuestFilters(root);
    applyGuestFilter(root);
  }

  function applyGuestFilter(root) {
    var raw = root.getAttribute('data-ej-rows');
    var rows = [];
    try { rows = raw ? JSON.parse(raw) : []; } catch (e) { rows = []; }
    var side = (root.getAttribute('data-ej-side') || 'all');
    var rsvp = (root.getAttribute('data-ej-rsvp') || '');
    var filtered = rows.filter(function (row) {
      if (side === 'households' && row.size < 2) return false;
      if (rsvp) {
        var has = (row.people || []).some(function (p) {
          return normalizeResponse(p.response) === rsvp;
        });
        if (!has) return false;
      }
      return true;
    });
    var tbody = qs(root, '[data-ej-plan-tbody]');
    if (!tbody) return;
    tbody.innerHTML = '';
    /* ejuno-responsive.css hides "tbody tr:first-child" on phones (it expects a header row there),
       which hid the first household. Keep an empty spacer row first so every guest row shows. */
    var spacer = document.createElement('tr');
    spacer.className = 'ej-plan-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    spacer.hidden = true;
    tbody.appendChild(spacer);
    if (!filtered.length) {
      var tr = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 5;
      tr.className = 'ej-plan-empty-row';
      if (rows.length) {
        td.textContent = 'No guests found for this status.';
      } else {
        td.innerHTML = '<strong>No invited guests yet</strong><span>Plan for every guest, every moment. Guests you invite from the guest list in your couple dashboard will show here with their RSVP.</span>';
        var link = document.createElement('a');
        link.className = 'btn primary';
        link.href = dashboardBase();
        link.textContent = 'Invite guests';
        td.appendChild(link);
      }
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    filtered.forEach(function (row) {
      var r = document.createElement('tr');
      r.innerHTML =
        '<td></td><td></td><td><span></span></td><td>—</td><td>—</td>';
      r.children[0].textContent = row.name;
      r.children[1].textContent = String(row.size);
      var badge = r.children[2].querySelector('span');
      var info = rsvpBadge(row.people || []);
      badge.className = info.className;
      badge.textContent = info.label;
      tbody.appendChild(r);
    });
  }

  function bindGuestFilters(root) {
    if (root.getAttribute('data-ej-filters') === '1') {
      syncFilterUi(root);
      return;
    }
    root.setAttribute('data-ej-filters', '1');
    root.addEventListener('click', function (e) {
      var side = e.target.closest('[data-ej-side-filter]');
      var kpi = e.target.closest('[data-kpi]');
      if (side) {
        if (side.getAttribute('aria-disabled') === 'true') return;
        root.setAttribute('data-ej-side', side.getAttribute('data-ej-side-filter'));
        if (side.getAttribute('data-ej-side-filter') !== 'rsvp') {
          /* keep rsvp filter unless switching away from a dedicated rsvp view via All/Households */
        }
        if (side.getAttribute('data-ej-side-filter') === 'all' || side.getAttribute('data-ej-side-filter') === 'households') {
          root.setAttribute('data-ej-rsvp', '');
        }
        syncFilterUi(root);
        applyGuestFilter(root);
      } else if (kpi) {
        var key = kpi.getAttribute('data-kpi');
        if (key === 'invited') root.setAttribute('data-ej-rsvp', '');
        else if (key === 'attending') root.setAttribute('data-ej-rsvp', 'accepted');
        else if (key === 'pending') root.setAttribute('data-ej-rsvp', 'pending');
        else if (key === 'declined') root.setAttribute('data-ej-rsvp', 'declined');
        syncFilterUi(root);
        applyGuestFilter(root);
      }
    });
    syncFilterUi(root);
  }

  function syncFilterUi(root) {
    var side = root.getAttribute('data-ej-side') || 'all';
    var rsvp = root.getAttribute('data-ej-rsvp') || '';
    root.querySelectorAll('[data-ej-side-filter]').forEach(function (el) {
      var on = el.getAttribute('data-ej-side-filter') === side;
      el.classList.toggle('active', on && el.getAttribute('aria-disabled') !== 'true');
    });
    root.querySelectorAll('[data-kpi]').forEach(function (el) {
      var key = el.getAttribute('data-kpi');
      var on =
        (key === 'invited' && !rsvp) ||
        (key === 'attending' && rsvp === 'accepted') ||
        (key === 'pending' && rsvp === 'pending') ||
        (key === 'declined' && rsvp === 'declined');
      el.classList.toggle('is-active', on);
    });
  }

  /* ---------- Budget ---------- */

  var BUDGET_RANGE_CAPS = {
    '<30000': 30000,
    '30001-60007': 60000,
    '60001-100000': 100000,
    '100001-150000': 150000,
    '150001-200000': 200000,
    '>200000': 200000
  };

  function budgetCap(raw) {
    if (!raw) return 0;
    var key = String(raw).trim();
    if (BUDGET_RANGE_CAPS[key]) return BUDGET_RANGE_CAPS[key];
    if (key.charAt(0) === '<' || key.charAt(0) === '>') {
      return Number(String(key).replace(/[^\d]/g, '')) || 0;
    }
    var parts = key.split('-');
    if (parts.length === 2) return Number(String(parts[1]).replace(/[^\d]/g, '')) || 0;
    return Number(String(key).replace(/[^\d]/g, '')) || 0;
  }

  function percentOfBudget(spent, range) {
    var cap = budgetCap(range);
    if (!cap) return null;
    return (Number(spent) || 0) / cap * 100;
  }

  function dashboardBase() {
    var header = document.querySelector('[data-header-account][data-url-couple]');
    var fromHeader = header && header.getAttribute('data-url-couple');
    if (fromHeader && fromHeader.trim()) return fromHeader.trim().replace(/\/+$/, '');
    try {
      if (/(^|\.)test-skylinx\.myshopify\.com$/i.test(window.location.hostname)) {
        return 'https://ejuno-staging.web.app/couple-dashboard';
      }
    } catch (e) {}
    return 'https://app.ejuno.io/couple-dashboard';
  }

  function budgetToolsUrl() {
    return dashboardBase();
  }

  function persistCoupleFromWedding(wedding) {
    if (!wedding || typeof wedding !== 'object') return;
    var couple = wedding.couple;
    var id = '';
    if (typeof couple === 'string') id = couple;
    else if (couple && (couple._id || couple.id)) id = couple._id || couple.id;
    else if (wedding.coupleId) id = wedding.coupleId;
    id = usableId(id);
    if (id && !/^\d+$/.test(id) && !coupleId()) storeCoupleId(id);
  }

  function weddingIdFrom(expenses, wedding) {
    if (wedding && (wedding._id || wedding.id)) return String(wedding._id || wedding.id);
    var list = Array.isArray(expenses) ? expenses : [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i] && list[i].wedding;
      if (typeof w === 'string' && w) return w;
      if (w && (w._id || w.id)) return String(w._id || w.id);
    }
    return '';
  }

  function rangeFromWeddingOrExpenses(wedding, expenses) {
    if (wedding && wedding.weddingBudget) return wedding.weddingBudget;
    var list = Array.isArray(expenses) ? expenses : [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i] && list[i].wedding;
      if (w && typeof w === 'object' && w.weddingBudget) return w.weddingBudget;
    }
    return '';
  }

  function loadWeddingRecord() {
    var tries = [];
    var cid = coupleId();
    var cust = customerId();
    if (cid) tries.push('/weddings/couple/' + encodeURIComponent(cid));
    if (cust && cust !== cid) tries.push('/weddings/couple/' + encodeURIComponent(cust));
    function next(i) {
      if (i >= tries.length) return Promise.resolve(null);
      return apiGet(tries[i]).then(function (data) {
        persistCoupleFromWedding(data);
        return data;
      }).catch(function (err) {
        if (err && err.code === 'auth') throw err;
        return next(i + 1);
      });
    }
    return next(0);
  }

  function fillRangeSelect(select, current) {
    if (!select) return;
    var keys = Object.keys(BUDGET_RANGE_LABELS);
    var cur = String(current || '');
    select.innerHTML = '';
    var blank = document.createElement('option');
    blank.value = '';
    blank.textContent = 'Select a range';
    select.appendChild(blank);
    keys.forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key;
      opt.textContent = BUDGET_RANGE_LABELS[key];
      select.appendChild(opt);
    });
    if (cur && !BUDGET_RANGE_LABELS[cur]) {
      var extra = document.createElement('option');
      extra.value = cur;
      extra.textContent = formatBudgetRange(cur);
      select.appendChild(extra);
    }
    select.value = cur;
  }

  function setRangeMessage(root, text, isError) {
    var msg = qs(root, '[data-ej-plan-range-msg]');
    if (!msg) return;
    if (!text) {
      msg.hidden = true;
      msg.textContent = '';
      return;
    }
    msg.hidden = false;
    msg.textContent = text;
    msg.className = 'ej-plan-muted' + (isError ? ' ej-plan-range-msg--error' : '');
  }

  function saveWeddingBudget(weddingId, range, coupleMongoId) {
    var body = { weddingBudget: range };
    var attempts = [];
    if (weddingId) {
      attempts.push(['PATCH', '/weddings/' + encodeURIComponent(weddingId), body]);
      attempts.push(['PUT', '/weddings/' + encodeURIComponent(weddingId), body]);
    }
    if (coupleMongoId) {
      attempts.push(['PATCH', '/weddings/couple/' + encodeURIComponent(coupleMongoId), body]);
      attempts.push(['PUT', '/weddings/couple/' + encodeURIComponent(coupleMongoId), body]);
    }
    function next(i) {
      if (i >= attempts.length) {
        return Promise.reject(new Error('The budget range could not be updated from the storefront. Use Budget Tools in your dashboard.'));
      }
      return apiSend(attempts[i][0], attempts[i][1], attempts[i][2]).catch(function (err) {
        if (err && err.code === 'auth') throw err;
        return next(i + 1);
      });
    }
    return next(0);
  }

  /* QA 16 Nov: the estimated budget range is read-only on the storefront. It is set in Budget Tools. */
  function bindBudgetRangeEditor(root, weddingId, currentRange) {
    var wrap = qs(root, '.ej-plan-range-edit');
    var select = qs(root, '[data-ej-plan-range-select]');
    if (!wrap) return;
    if (select) {
      select.disabled = true;
      select.hidden = true;
      select.setAttribute('aria-hidden', 'true');
      select.style.display = 'none';
    }
    var label = wrap.querySelector('label');
    if (label) label.removeAttribute('for');
    var value = wrap.querySelector('[data-ej-plan-range-value]');
    if (!value) {
      value = document.createElement('p');
      value.className = 'ej-plan-range-value';
      value.setAttribute('data-ej-plan-range-value', '');
      if (select && select.parentNode === wrap) wrap.insertBefore(value, select);
      else wrap.appendChild(value);
    }
    var label2 = formatBudgetRange(currentRange);
    value.textContent = label2 ? label2.charAt(0).toUpperCase() + label2.slice(1) : 'Not set';
    value.classList.toggle('is-unset', !label2);
    var note = wrap.querySelector('[data-ej-plan-range-note]');
    if (!note) {
      note = document.createElement('p');
      note.className = 'ej-plan-muted ej-plan-range-note';
      note.setAttribute('data-ej-plan-range-note', '');
      wrap.appendChild(note);
    }
    note.textContent = label2
      ? 'To change your estimated budget, use Budget Tools in your couple dashboard.'
      : 'Set your estimated budget range in Budget Tools on your couple dashboard.';
    setRangeMessage(root, '', false);
  }

  function fitBudgetAmount(el, text) {
    if (!el) return;
    el.textContent = text;
    var apply = function () {
      var size = 22;
      el.style.fontSize = size + 'px';
      var available = el.clientWidth;
      if (available < 8 && el.parentElement) {
        available = el.parentElement.clientWidth;
      }
      if (available < 8) return;
      var guard = 0;
      while (guard < 24 && size > 11 && el.scrollWidth > el.clientWidth + 0.5) {
        size -= 1;
        el.style.fontSize = size + 'px';
        guard += 1;
      }
    };
    apply();
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(apply);
    }
    if (!el._ejFitBound) {
      el._ejFitBound = true;
      window.addEventListener('resize', apply);
    }
  }

  /* t660u (#812 QA 17 Nov "on adding multiple categories budget overview round not filling"): same maths as the
     couple dashboard Budget Tools "Expense mix" ring. Every category gets its own segment sized by its share of
     everything shown (sum of categories, + Committed on the Budget Calculation tab), so together they fill the
     whole ring. Before, the segments only covered spent / budget-cap, so the ring stayed mostly empty.
     "% of budget used" stays spent (+ committed) vs the estimated budget. */
  var BUDGET_COMMITTED_COLOR = '#6B7280';
  function donutGradient(cats, totals, spent, cap, committed) {
    var parts = cats.map(function (cat, i) { return { v: Number(totals[cat]) || 0, c: BUDGET_COLORS[i % BUDGET_COLORS.length] }; });
    if (committed > 0) parts.push({ v: committed, c: BUDGET_COMMITTED_COLOR });
    var sum = parts.reduce(function (a, p) { return a + (p.v > 0 ? p.v : 0); }, 0);
    if (!(sum > 0)) return BUDGET_TRACK;
    var stops = [];
    var acc = 0;
    parts.forEach(function (p, i) {
      if (!(p.v > 0)) return;
      var next = i === parts.length - 1 ? 100 : acc + (p.v / sum) * 100;
      stops.push(p.c + ' ' + acc.toFixed(2) + '% ' + next.toFixed(2) + '%');
      acc = next;
    });
    if (acc < 99.95) stops.push(stops.length ? stops[stops.length - 1].split(' ')[0] + ' ' + acc.toFixed(2) + '% 100%' : BUDGET_TRACK + ' 0% 100%');
    return 'conic-gradient(' + stops.join(',') + ')';
  }

  function renderBudgetLegend(root, cats, committed) {
    var legend = qs(root, '[data-ej-plan-legend]');
    if (!legend) return;
    legend.innerHTML = '';
    var add = function (label, color) {
      var item = document.createElement('span');
      item.className = 'ej-plan-legend__item';
      item.innerHTML = '<i></i><span></span>';
      item.querySelector('i').style.background = color;
      item.querySelector('span').textContent = label;
      legend.appendChild(item);
    };
    cats.forEach(function (cat, i) { add(cat, BUDGET_COLORS[i % BUDGET_COLORS.length]); });
    if (committed > 0) add('Committed', BUDGET_COMMITTED_COLOR);
  }

  function renderBudgetStatus(root, spent, budgetRange) {
    var line = qs(root, '[data-ej-plan-status-line]');
    var ofEl = qs(root, '[data-ej-plan-of]');
    var cap = budgetCap(budgetRange);
    var rangeLabel = formatBudgetRange(budgetRange);
    var usedPct = percentOfBudget(spent, budgetRange);
    var over = usedPct != null && usedPct > 100;
    if (ofEl) {
      if (cap > 0) ofEl.textContent = 'of ' + formatEuroWhole(cap);
      else if (rangeLabel) ofEl.textContent = 'of ' + rangeLabel;
      else ofEl.textContent = '';
      ofEl.hidden = !ofEl.textContent;
    }
    if (!line) return;
    line.innerHTML = '';
    line.className = 'ej-plan-budget-status' + (over ? ' is-over' : '');
    if (usedPct == null) {
      var hint = document.createElement('span');
      hint.className = 'ej-plan-budget-status__text';
      hint.textContent = rangeLabel
        ? 'Estimated range ' + rangeLabel + '.'
        : 'Set an estimated budget range to track percent used.';
      line.appendChild(hint);
      return;
    }
    var text = document.createElement('span');
    text.className = 'ej-plan-budget-status__text';
    var pctLabel = String(Math.round(usedPct));
    text.textContent = rangeLabel
      ? (pctLabel + '% of your ' + rangeLabel + ' range used')
      : (pctLabel + '% of budget used');
    line.appendChild(text);
    if (over) {
      var badge = document.createElement('span');
      badge.className = 'ej-plan-badge ej-plan-badge--over';
      badge.textContent = 'Over budget';
      line.appendChild(badge);
    }
    var caption = qs(root, '[data-ej-plan-caption]');
    var usedEl = qs(root, '[data-ej-plan-used]');
    var rangeEl = qs(root, '[data-ej-plan-range]');
    if (caption) { caption.textContent = ''; caption.hidden = true; }
    if (usedEl) { usedEl.textContent = ''; usedEl.hidden = true; }
    if (rangeEl) { rangeEl.textContent = ''; rangeEl.hidden = true; }
  }

  function renderBudget(root, expenses, budgetRange, weddingId, committed) {
    committed = Number(committed) || 0;
    var items = Array.isArray(expenses) ? expenses : [];
    var totals = {};
    var spent = 0;
    items.forEach(function (item) {
      var cost = budgetItemCost(item);
      var cat = budgetCategoryLabel(item && item.category);
      totals[cat] = (totals[cat] || 0) + cost;
      spent += cost;
    });
    try {
      root.setAttribute('data-ej-expenses', JSON.stringify(items));
      root.setAttribute('data-ej-budget-range', budgetRange || '');
      if (weddingId) root.setAttribute('data-ej-wedding-id', weddingId);
    } catch (e) {}
    var spentEl = qs(root, '[data-ej-plan-spent]');
    var donut = qs(root, '[data-ej-plan-donut]');
    var bars = qs(root, '[data-ej-plan-bars]');
    var tools = qs(root, '[data-ej-plan-budget-tools]');
    var cap = budgetCap(budgetRange);
    var cats = Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; });
    fitBudgetAmount(spentEl, formatEuro(spent));
    if (donut) {
      donut.style.background = donutGradient(cats, totals, spent, cap, committed);
      donut.classList.toggle('is-over', cap > 0 && spent + committed > cap);
    }
    renderBudgetStatus(root, spent + committed, budgetRange);
    renderBudgetLegend(root, cats, committed);
    if (tools) tools.href = budgetToolsUrl();
    bindBudgetRangeEditor(root, weddingId || root.getAttribute('data-ej-wedding-id') || '', budgetRange);
    if (bars) {
      bars.innerHTML = '';
      if (!cats.length) {
        var empty = document.createElement('p');
        empty.className = 'ej-plan-muted';
        empty.textContent = 'No expenses yet. Expenses you add in Budget Tools on your couple dashboard will show here.';
        bars.appendChild(empty);
      } else {
        cats.forEach(function (cat, i) {
          var pct = cap > 0 ? (totals[cat] / cap) * 100 : (spent > 0 ? (totals[cat] / spent) * 100 : 0);
          var over = cap > 0 && totals[cat] > cap;
          var bar = document.createElement('div');
          bar.className = 'ej-plan-bar' + (over ? ' is-over' : '');
          bar.innerHTML =
            '<div class="ej-plan-bar__head"><span class="ej-plan-bar__name"><i></i><em></em></span><strong class="ej-plan-bar__amt"></strong></div>' +
            '<div class="ej-plan-bar__track"><div class="ej-plan-bar__fill"></div></div>' +
            '<div class="ej-plan-bar__meta"><span class="ej-plan-bar__pct"></span></div>';
          bar.querySelector('i').style.background = BUDGET_COLORS[i % BUDGET_COLORS.length];
          bar.querySelector('em').textContent = cat;
          bar.querySelector('.ej-plan-bar__amt').textContent = formatEuro(totals[cat]);
          var pctLabel = (Math.round(pct * 10) / 10) + '%';
          var meta = bar.querySelector('.ej-plan-bar__pct');
          meta.textContent = cap > 0 ? pctLabel + ' of budget' : pctLabel;
          if (over) {
            var badge = document.createElement('span');
            badge.className = 'ej-plan-badge ej-plan-badge--over';
            badge.textContent = 'Over budget';
            meta.appendChild(badge);
          }
          var fill = bar.querySelector('.ej-plan-bar__fill');
          fill.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
          fill.style.background = over ? BUDGET_WARN : BUDGET_COLORS[i % BUDGET_COLORS.length];
          bars.appendChild(bar);
        });
      }
    }
  }

  /* ---------- 812 reopen (17 Nov): same numbers + budget plans + summary table as Budget Tools ---------- */
  function budgetItemCost(item) {
    if (!item) return 0;
    var cost = Number(item.cost) || 0;
    if (Array.isArray(item.installments) && item.installments.length) {
      item.installments.forEach(function (ins) {
        if (ins && ins.isPaid) cost += Number(ins.price) || 0;
      });
    }
    return cost;
  }

  function budgetCategoryLabel(raw) {
    var c = raw ? String(raw).trim() : '';
    if (!c) return 'Other';
    if (/^product( vendor)?$/i.test(c)) return 'Product';
    return c.charAt(0).toUpperCase() + c.slice(1);
  }

  function committedBudget(items) {
    var total = 0;
    (Array.isArray(items) ? items : []).forEach(function (it) {
      if (!it || !/^(venue|service)$/i.test(String(it.category || ''))) return;
      (it.installments || []).forEach(function (ins) {
        if (ins && ins.isPaid === false && String(ins.status || '').toLowerCase() === 'pending') total += Number(ins.price) || 0;
      });
    });
    return total;
  }

  function purchasedProductExpense(p) {
    if (!p) return null;
    var li = p.shopifyOrderDetails && p.shopifyOrderDetails.line_items && p.shopifyOrderDetails.line_items[0];
    var prod = li && li.product;
    var title = (prod && prod.title) || (li && li.title) || (p.product && p.product.title) || p.title || p.name || 'Purchased product';
    var unit = li && li.price !== undefined ? Number(li.price)
      : (prod && prod.variants && prod.variants[0] && prod.variants[0].price !== undefined) ? Number(prod.variants[0].price)
      : (p.product && p.product.variants && p.product.variants[0] && p.product.variants[0].price !== undefined) ? Number(p.product.variants[0].price)
      : p.price !== undefined ? Number(p.price) : p.cost !== undefined ? Number(p.cost) : 0;
    var qty = p.orderId !== undefined ? Number((li && li.quantity) != null ? li.quantity : (p.quantity != null ? p.quantity : 1))
      : Number(p.purchasedQuantity != null ? p.purchasedQuantity : (p.requiredQuantity != null ? p.requiredQuantity : 1));
    var cost = p.cost !== undefined && Number(p.cost) > 0 ? Number(p.cost) : (Number(unit) || 0) * (qty || 1);
    return {
      _id: p._id || ('product-' + (p.orderId || p.orderRefId || '')),
      title: title,
      cost: cost,
      category: 'Product',
      expenseDate: p.date || p.createdAt || (p.shopifyOrderDetails && p.shopifyOrderDetails.created_at) || p.orderDate || '',
      event: p.event || null,
      note: p.note || p.description || (p.orderRefId ? 'Order #' + p.orderRefId : p.orderId ? 'Order #' + p.orderId : '-'),
      order: p.orderId || p.orderRefId || p.order,
      orderRefId: p.orderRefId
    };
  }

  function mergePurchasedProducts(expenses, products) {
    var out = Array.isArray(expenses) ? expenses.slice() : [];
    (Array.isArray(products) ? products : []).forEach(function (p) {
      if (!p) return;
      var id = p._id;
      var ord = p.orderId || p.orderRefId || p.order;
      var dup = out.some(function (e) { return e && ((id && e._id === id) || (ord && (e.order === ord || e.orderRefId === ord))); });
      if (!dup) { var m = purchasedProductExpense(p); if (m) out.push(m); }
    });
    return out;
  }

  function planItems(plan) {
    if (!plan) return [];
    var list = plan.items || plan.weddingPlanItems || plan.planItems || [];
    return Array.isArray(list) ? list.filter(Boolean) : [];
  }

  function fmtDate(raw) {
    if (!raw) return '-';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function escHtml(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ensureBudgetExtrasCss() {
    if (document.getElementById('ej-bp-css')) return;
    var st = document.createElement('style');
    st.id = 'ej-bp-css';
    st.textContent = [
      '.ej-bp-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px}',
      '.ej-bp-tab{appearance:none;border:1px solid #e3d9cf;background:#fffdf9;color:#201c19;border-radius:999px;padding:8px 16px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ej-bp-tab[aria-selected="true"]{background:#7A3F52;border-color:#7A3F52;color:#fff}',
      '.ej-bp-tab:focus-visible{outline:2px solid #7A3F52;outline-offset:2px}',
      '.ej-bp-tabs__add{margin-left:auto;font-size:14px;font-weight:600;color:#7A3F52;text-decoration:underline;text-underline-offset:2px}',
      '.ej-bp-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:0 0 16px}',
      '.ej-bp-metric{background:#fbf3f4;border:1px solid #efdfe3;border-radius:18px;padding:18px 20px;min-width:0}',
      '.ej-bp-metric h4{margin:0 0 6px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;font-weight:700;color:#6d645d}',
      '.ej-bp-metric strong{display:block;font-size:24px;line-height:1.25;color:#201c19;font-weight:700;overflow-wrap:anywhere}',
      '.ej-bp-metric p{margin:6px 0 0;font-size:13px;color:#6d645d}',
      '.ej-bp-metric .ej-bp-progress{height:6px;border-radius:99px;background:#ede6de;overflow:hidden;margin:10px 0 0}',
      '.ej-bp-metric .ej-bp-progress i{display:block;height:100%;background:#7A3F52;border-radius:99px}',
      '.ej-bp-summary{margin:16px 0 0;background:#fff;border:1px solid #e9e1d8;border-radius:22px;padding:22px 24px}',
      '.ej-bp-summary__head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px}',
      '.ej-bp-summary__head h3{margin:0;font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:24px;color:#201c19}',
      '.ej-bp-summary__head p{margin:2px 0 0;font-size:14px;color:#6d645d}',
      '.ej-bp-summary .btn{white-space:nowrap}',
      '.ej-bp-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}',
      '.ej-bp-table{width:100%;border-collapse:collapse;font-size:14px;min-width:620px}',
      '.ej-bp-table th{text-align:left;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#6d645d;font-weight:700;padding:10px 12px;border-bottom:1px solid #e9e1d8}',
      '.ej-bp-table td{padding:12px;border-bottom:1px solid #f0e9e1;color:#201c19;vertical-align:top}',
      '.ej-bp-table tr.ej-bp-cat td{background:#faf6f1;font-weight:700}',
      '.ej-bp-table tr.ej-bp-cat td:last-child,.ej-bp-table td.ej-bp-num{text-align:right;white-space:nowrap}',
      '.ej-bp-table th.ej-bp-num{text-align:right}',
      '.ej-bp-table .ej-bp-swatch{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px;vertical-align:middle}',
      '.ej-bp-table small{display:block;color:#6d645d;font-size:12px;margin-top:3px}',
      '.ej-bp-table tfoot td{font-weight:700;border-bottom:0;padding-top:14px}',
      '.ej-bp-empty{margin:0;padding:18px;border:1px dashed #e3d9cf;border-radius:14px;text-align:center;color:#6d645d}',
      '[data-ej-plan-root]:has(> [data-ej-plan-body][hidden]) .ej-bp-tabs,[data-ej-plan-root]:has(> [data-ej-plan-body][hidden]) .ej-bp-metrics,[data-ej-plan-root]:has(> [data-ej-plan-body][hidden]) .ej-bp-summary{display:none!important}',
      '@media (max-width:749px){.ej-bp-metrics{grid-template-columns:1fr;gap:10px}.ej-bp-metric strong{font-size:21px}.ej-bp-summary{padding:18px 16px}.ej-bp-tabs__add{margin-left:0;flex-basis:100%}}'
    ].join('');
    document.head.appendChild(st);
  }

  /* t672u/t673u (#812, 18 Nov "dont show summary and stuff extra summary", "just show relevant"): the page shows only
     the Budget overview ring (category colours + legend + estimated budget) and Spending by category with the Budget
     Tools button. No plan tabs, no Estimated/Amount spent/Committed metric cards (they repeat the ring) and no Expense
     summary table. Any copies left from an earlier render are removed. Always shows the Budget Calculation view. */
  function renderBudgetExtras(root, view) {
    ['[data-ej-bp-tabs]', '[data-ej-bp-metrics]', '[data-ej-bp-summary]'].forEach(function (sel) {
      root.querySelectorAll(sel).forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
    });
    if (view) view.active = 0;
  }

  /* t685u: when the section has the Budget Tools layout ([data-ej-bt]), ejuno-budget-tools.js renders the
     dashboard-style page (plan chips, cards, Expense mix, category table) from the same loaded data. */
  function budgetToolsHelpers() {
    return {
      budgetItemCost: budgetItemCost,
      budgetCategoryLabel: budgetCategoryLabel,
      committedBudget: committedBudget,
      budgetCap: budgetCap,
      dashboardBase: dashboardBase
    };
  }

  function showBudgetView(root) {
    var view = root._ejBudgetView;
    if (!view) return;
    if (qs(root, '[data-ej-bt]')) {
      if (window.ejunoBudgetTools && typeof window.ejunoBudgetTools.render === 'function') {
        root._ejBudgetPending = false;
        window.ejunoBudgetTools.render(root, view, budgetToolsHelpers());
      } else {
        root._ejBudgetPending = true;
      }
      return;
    }
    view.active = 0; // t673u: only the Budget Calculation view is shown (no plan tabs).
    var tab = view.tabs[0];
    renderBudget(root, tab.items, tab.budget, view.weddingId, tab.isExpense ? committedBudget(tab.items) : 0);
    renderBudgetExtras(root, view);
  }

  function allJourneyComplete(items) {
    var rows = Array.isArray(items) ? items : [];
    return rows.length > 0 && rows.every(isJourneyComplete);
  }


  function isJourneyComplete(item) {
    if (!item) return false;
    if (item.isCompleted === true || item.completed === true || item.isComplete === true || item.done === true) return true;
    var s = String(item.status || item.state || item.completionStatus || '').toLowerCase();
    return s === 'completed' || s === 'complete' || s === 'done' || s === 'true';
  }

  function renderChecklist(root, items) {
    var list = qs(root, '[data-ej-plan-tasks]');
    var progress = qs(root, '[data-ej-plan-progress]');
    var banner = qs(root, '[data-ej-plan-complete]');
    if (!list) return;
    list.innerHTML = '';
    list.classList.add('ej-plan-task-list');
    var rows = Array.isArray(items) ? items : [];
    var done = 0;
    rows.forEach(function (item) {
      var complete = isJourneyComplete(item);
      if (complete) done += 1;
      var el = document.createElement('div');
      el.className = 'ej-plan-journey-task' + (complete ? ' is-done' : '');
      el.innerHTML = '<span class="ej-plan-check" aria-hidden="true"></span><div class="ej-plan-task-body"><strong></strong><small></small></div>';
      el.querySelector('strong').textContent = (item && item.title) || 'Task';
      el.querySelector('small').textContent = complete ? 'Done' : 'To do';
      list.appendChild(el);
    });
    if (progress) {
      progress.textContent = rows.length ? (done + ' of ' + rows.length + ' complete') : '';
    }
    if (banner) {
      var allDone = allJourneyComplete(rows);
      banner.hidden = !allDone;
      banner.textContent = 'You have completed everything from your checklist';
    }
  }

  /* ---------- Page loaders ---------- */

  /* GET a couple-scoped route with coupleId first, then the Shopify customerId the API also accepts.
     Auth / SESSION_REVOKED errors stop immediately; other HTTP errors try the next id. */
  function getWithIds(paths) {
    var list = paths.filter(function (x, i) { return x && paths.indexOf(x) === i; });
    function next(i, lastErr) {
      if (i >= list.length) return Promise.reject(lastErr || new Error('Missing couple id'));
      return apiGet(list[i]).catch(function (err) {
        if (err && err.code === 'auth') throw err;
        return next(i + 1, err);
      });
    }
    return next(0, null);
  }

  function dashboardLink(root, sel) {
    var a = qs(root, sel);
    if (a) a.href = dashboardBase();
  }

  function loadGuestList(root) {
    showLoading(root);
    var cid = coupleId();
    var cust = customerId();
    if (!cid && !cust) return Promise.reject(new Error('Missing couple id'));
    var paths = [];
    if (cid) paths.push('/invitations/couple/' + encodeURIComponent(cid));
    if (cust) paths.push('/invitations/couple/' + encodeURIComponent(cust));
    return getWithIds(paths).then(function (data) {
      var rows = buildHouseholds(Array.isArray(data) ? data : []);
      showBody(root);
      dashboardLink(root, '.dash-head a');
      renderGuestList(root, rows);
    });
  }

  function dashboardExpenses(list) {
    /* Same filter as the couple dashboard Budget Tools: hide reservation rows without a category. */
    return (Array.isArray(list) ? list : []).filter(function (i) { return i && (!i.reservation || i.category); });
  }

  function loadBudget(root) {
    showLoading(root);
    var cid = coupleId();
    var cust = customerId();
    if (!cid && !cust) return Promise.reject(new Error('Missing couple id'));
    return loadWeddingRecord().then(function (wedding) {
      var wid = wedding && (wedding._id || wedding.id) ? String(wedding._id || wedding.id) : '';
      var paths = [];
      if (wid) paths.push('/weddings/' + encodeURIComponent(wid) + '/expense');
      if (cust) paths.push('/weddings/' + encodeURIComponent(cust) + '/expense');
      if (!paths.length) return [wedding, []];
      return getWithIds(paths).then(function (exp) { return [wedding, exp]; }).catch(function (err) {
        if (err && err.code === 'auth') throw err;
        if (wedding) return [wedding, []];
        throw err;
      });
    }).then(function (pair) {
      var wedding = pair[0];
      var expenses = dashboardExpenses(pair[1]);
      var wid = weddingIdFrom(expenses, wedding);
      var range = rangeFromWeddingOrExpenses(wedding, expenses);
      var after = function (fullWedding) {
        if (fullWedding) {
          persistCoupleFromWedding(fullWedding);
          if (!range) range = fullWedding.weddingBudget || range;
          if (!wid) wid = fullWedding._id || fullWedding.id || wid;
        }
        /* QA 16 Nov: no "Nothing here yet" — show the overview with €0 and the default copy, like Budget Tools. */
        /* QA 17 Nov: + purchased products, budget plans tabs, Committed budget and summary table (same as Budget Tools). */
        var planPaths = [];
        if (cid) planPaths.push('/wedding-plans/couple/' + encodeURIComponent(cid));
        if (cust) planPaths.push('/wedding-plans/couple/' + encodeURIComponent(cust));
        var soft = function (pr) {
          return pr.catch(function (err) { if (err && err.code === 'auth') throw err; return []; });
        };
        return Promise.all([
          soft(planPaths.length ? getWithIds(planPaths) : Promise.resolve([])),
          soft(wid ? apiGet('/wedding-products/wedding/' + encodeURIComponent(wid)) : Promise.resolve([]))
        ]).then(function (extra) {
          var plans = Array.isArray(extra[0]) ? extra[0].filter(Boolean) : [];
          var allItems = mergePurchasedProducts(expenses, Array.isArray(extra[1]) ? extra[1] : []);
          var tabs = [{ title: 'Budget Calculation', items: allItems, budget: range, isExpense: true }];
          plans.forEach(function (pl) {
            tabs.push({ title: (pl.title || pl.name || 'Budget plan'), items: planItems(pl), budget: pl.budget || pl.weddingBudget || '', isExpense: false });
          });
          root._ejBudgetView = { tabs: tabs, active: 0, weddingId: wid };
          showBody(root);
          showBudgetView(root);
        });
      };
      if (range || !wid || wedding) return after(wedding);
      return apiGet('/weddings/' + encodeURIComponent(wid)).then(after).catch(function (err) {
        if (err && err.code === 'auth') throw err;
        return after(wedding);
      });
    });
  }

  function loadChecklist(root) {
    showLoading(root);
    var cid = coupleId();
    var paths = [];
    if (cid) paths.push('/couple-journey-checklist?coupleId=' + encodeURIComponent(cid));
    paths.push('/couple-journey-checklist');
    return getWithIds(paths).then(function (data) {
      var items = Array.isArray(data) ? data : [];
      if (!items.length) {
        showEmpty(root, 'No journey checklist items were returned for this account.');
        return;
      }
      showBody(root);
      dashboardLink(root, '.ej-plan-journey-head a');
      renderChecklist(root, items);
    });
  }

  function loadRoot(root) {
    var page = root.getAttribute('data-ej-plan');
    var session = sessionState();
    if (!session.loggedIn) {
      showSignIn(root);
      return Promise.resolve();
    }
    if (!session.isCouple) {
      showForCouples(root);
      return Promise.resolve();
    }
    if (page === 'guest-list') return loadGuestList(root);
    if (page === 'budget') return loadBudget(root);
    if (page === 'checklist') return loadChecklist(root);
    return Promise.resolve();
  }

  function loadPages() {
    applyAuthFromUrlEarly();
    hookPersist();
    hookClear();
    var session = sessionState();
    if (!session.isCouple) clearCoupleIdIfLoggedOut();
    syncFooter(session.isCouple);
    var roots = document.querySelectorAll('[data-ej-plan-root]');
    var tasks = [];
    roots.forEach(function (root) {
      tasks.push(
        Promise.resolve()
          .then(function () { return loadRoot(root); })
          .catch(function (err) {
            if (err && err.code === 'auth') {
              showSignIn(root);
              if (err.revoked && typeof window.ejunoOpenStoreLoginPopup === 'function') {
                window.ejunoOpenStoreLoginPopup();
              }
              return;
            }
            showError(root, err && err.message ? err.message : 'Please try again.');
          })
      );
    });
    return Promise.all(tasks);
  }

  function scheduleSessionRetries() {
    [200, 800, 2000].forEach(function (ms) {
      setTimeout(function () {
        applyAuthFromUrlEarly();
        hookPersist();
        hookClear();
        var session = sessionState();
        syncFooter(session.isCouple);
        if (session.isCouple && document.querySelector('[data-ej-plan-root] [data-ej-plan-status]:not([hidden])')) {
          loadPages();
        }
      }, ms);
    });
  }

  ensurePlanningLoginPopup();
  hookPersist();
  hookClear();
  document.addEventListener('cdpAuthChanged', function () {
    loadPages();
  });
  window.addEventListener('storage', function (e) {
    if (!e || !e.key || e.key === 'authToken' || e.key === 'customerId' || e.key === 'customerRole' || e.key === COUPLE_ID_KEY || e.key === COUPLE_OWNER_KEY) {
      loadPages();
    }
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      loadPages();
      scheduleSessionRetries();
    });
  } else {
    loadPages();
    scheduleSessionRetries();
  }
  setTimeout(function () { hookPersist(); hookClear(); }, 0);

  window.__ejunoPlanningHelpers = {
    isPlanPath: isPlanPath,
    isRevokedPayload: isRevokedPayload,
    normalizeResponse: normalizeResponse,
    invitationPeople: invitationPeople,
    pickActiveInvitation: pickActiveInvitation,
    buildHouseholds: buildHouseholds,
    guestKpis: guestKpis,
    householdRsvp: householdRsvp,
    rsvpBadge: rsvpBadge,
    formatBudgetRange: formatBudgetRange,
    budgetCap: budgetCap,
    percentOfBudget: percentOfBudget,
    isJourneyComplete: isJourneyComplete,
    rangeFromWeddingOrExpenses: rangeFromWeddingOrExpenses,
    weddingIdFrom: weddingIdFrom,
    coupleId: coupleId,
    usableId: usableId,
    dashboardExpenses: dashboardExpenses,
    renderBudget: renderBudget,
    renderChecklist: renderChecklist,
    donutGradient: donutGradient,
    allJourneyComplete: allJourneyComplete,
    fitBudgetAmount: fitBudgetAmount,
    budgetTools: budgetToolsHelpers(),
    BUDGET_COLORS: BUDGET_COLORS
  };
})();
