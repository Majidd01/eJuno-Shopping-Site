/* eJuno #904: login popup (Couple / Guest) offers BOTH ways to log in, like the couple portal's Sign in page.
   Reopen (23 Nov 2026): password login no longer asks for an OTP afterwards.
   - Login with OTP (Trello 904, was "Login with email code"): the popup's existing OTP flow (send-login-otp / verify-login-otp), unchanged.
   - Login with password:   POST {api}/couples|guests/credentials signs the user in directly (same endpoint and
                            response the portal uses), then the popup's normal after-login action runs.
   Forgot password uses the portal's real reset endpoints:
     couple: POST {api}/couple/token/requestResetPassword  { contactEmail }
     guest:  POST {api}/guests/forgot-password             { contactEmail }
   Works on every popup copy (booking scripts, session-sync fallback, planning pages) because they share one markup. */
(function () {
  if (window.__ejunoLoginPassword) return;
  window.__ejunoLoginPassword = true;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9"/><path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>';

  function api() {
    return String(window.EJUNO_API || window.EJUNO_API_BASE || '').replace(/\/+$/, '');
  }
  function portalOrigin() {
    var h = document.querySelector('[data-header-account][data-url-couple]');
    var u = h && h.getAttribute('data-url-couple');
    try { if (u) return new URL(u, location.href).origin; } catch (e) {}
    return /ejuno-dev\./.test(api()) ? 'https://ejuno-staging.web.app' : 'https://app.ejuno.io';
  }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  async function postJson(url, body) {
    var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    var data = {};
    try { data = await res.json(); } catch (e) {}
    return { ok: res.ok && !!(data && data.status), status: res.status, data: data || {} };
  }

  /* Remember the server's answer to the last OTP check so wrong vs expired codes get the right message. */
  var lastOtp = { message: '', at: 0 };
  if (typeof window.fetch === 'function' && !window.fetch.__ejOtpWrap) {
    var nativeFetch = window.fetch;
    var wrapped = function (input, init) {
      var p = nativeFetch.apply(this, arguments);
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        if (/\/verify-login-otp(\?|$)/.test(url)) {
          p.then(function (r) {
            r.clone().json().then(function (d) {
              lastOtp = { message: (d && !d.status && d.message) || '', at: Date.now() };
            }).catch(function () {});
          }).catch(function () {});
        }
      } catch (e) {}
      return p;
    };
    wrapped.__ejOtpWrap = true;
    window.fetch = wrapped;
  }

  function enhanceTab(tab) {
    if (!tab || tab.getAttribute('data-ej-pw')) return;
    var emailSection = tab.querySelector('.emailSection');
    var row = tab.querySelector('.login-email-row');
    var emailInput = tab.querySelector('.loginEmail');
    var sendBtn = tab.querySelector('.sendOtpBtn');
    var sendMsg = tab.querySelector('.sendMsg');
    var otpSection = tab.querySelector('.otpSection');
    var verifyBtn = tab.querySelector('.verifyOtpBtn');
    var verifyMsg = tab.querySelector('.verifyMsg');
    if (!emailSection || !row || !emailInput || !sendBtn) return;
    tab.setAttribute('data-ej-pw', '1');
    tab.classList.add('ej-pw-tab');
    var isGuest = tab.id === 'guestTab';
    var base = function () { return api() + (isGuest ? '/guests' : '/couples'); };
    var uid = (isGuest ? 'g' : 'c') + Math.random().toString(36).slice(2, 7);

    /* Email */
    var emailLabel = el('label', 'ej-pw-label', 'Email');
    emailInput.id = emailInput.id || 'ej-pw-email-' + uid;
    emailLabel.setAttribute('for', emailInput.id);
    var emailErr = el('p', 'ej-pw-err');
    emailErr.id = 'ej-pw-email-err-' + uid;
    emailInput.setAttribute('aria-describedby', emailErr.id);
    row.parentNode.insertBefore(emailLabel, row);

    /* Password */
    var pwLabel = el('label', 'ej-pw-label', 'Password');
    var pwField = el('div', 'ej-pw-field');
    var pwInput = el('input', 'ej-pw-input input');
    pwInput.type = 'password';
    pwInput.id = 'ej-pw-pass-' + uid;
    pwInput.placeholder = 'Enter your password';
    pwInput.autocomplete = 'current-password';
    pwLabel.setAttribute('for', pwInput.id);
    var toggle = el('button', 'ej-pw-toggle', EYE);
    toggle.type = 'button';
    toggle.setAttribute('aria-label', 'Show password');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.setAttribute('aria-controls', pwInput.id);
    pwField.appendChild(pwInput);
    pwField.appendChild(toggle);
    var pwErr = el('p', 'ej-pw-err');
    pwErr.id = 'ej-pw-pass-err-' + uid;
    pwInput.setAttribute('aria-describedby', pwErr.id);
    var forgotRow = el('div', 'ej-pw-forgot-row');
    var forgotBtn = el('button', 'ej-pw-link ej-pw-forgot', 'Forgot password?');
    forgotBtn.type = 'button';
    forgotRow.appendChild(forgotBtn);
    var hint = el('p', 'ej-pw-hint', '');
    var methods = el('div', 'ej-pw-methods');
    methods.setAttribute('role', 'radiogroup');
    methods.setAttribute('aria-label', 'Choose how to log in');
    methods.innerHTML =
      '<span class="ej-pw-label ej-pw-methods-label">Choose how to log in</span>' +
      '<button type="button" class="ej-pw-method" data-ej-method="otp" role="radio" aria-checked="true"><strong>Login with OTP</strong><small>We&rsquo;ll email you a 6-digit code.</small></button>' +
      '<button type="button" class="ej-pw-method" data-ej-method="password" role="radio" aria-checked="false"><strong>Login with password</strong><small>Use your account password.</small></button>';

    var after = row.nextSibling;
    emailSection.insertBefore(emailErr, after);
    emailSection.insertBefore(methods, after);
    emailSection.insertBefore(pwLabel, after);
    emailSection.insertBefore(pwField, after);
    emailSection.insertBefore(pwErr, after);
    emailSection.insertBefore(forgotRow, after);
    emailSection.insertBefore(sendBtn, after);
    emailSection.insertBefore(hint, after);
    sendBtn.classList.add('ej-pw-submit');

    var mode = 'otp';
    function setMode(m) {
      mode = m === 'password' ? 'password' : 'otp';
      var pw = mode === 'password';
      [pwLabel, pwField, forgotRow].forEach(function (n) { n.hidden = !pw; n.style.display = pw ? '' : 'none'; });
      if (!pw) fieldError(pwInput, pwErr, '');
      methods.querySelectorAll('.ej-pw-method').forEach(function (b) {
        var on = b.getAttribute('data-ej-method') === mode;
        b.classList.toggle('is-selected', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      sendBtn.textContent = pw ? 'Log in' : 'Send code';
      hint.innerHTML = pw ? 'Forgot it? Use &ldquo;Forgot password?&rdquo; or log in with OTP instead.' : 'We&rsquo;ll email a 6-digit code to ' + (isGuest ? 'your guest account' : 'your account') + ' email.';
      if (sendMsg && sendMsg.classList.contains('error')) sendMsg.style.display = 'none';
    }
    methods.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.ej-pw-method');
      if (!b) return;
      setMode(b.getAttribute('data-ej-method'));
      (mode === 'password' ? pwInput : emailInput).focus();
    });
    methods.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      setMode(mode === 'otp' ? 'password' : 'otp');
      var sel = methods.querySelector('.ej-pw-method.is-selected');
      if (sel) sel.focus();
    });

    /* Sign up kept consistent on both tabs */
    if (!emailSection.querySelector('.login-signup')) {
      var su = el('p', 'login-signup', 'Don&apos;t have an account? <a class="login-signup__link" data-login-signup href="' + esc(portalOrigin() + (isGuest ? '/guest/register' : '/registration')) + '">Sign up</a>');
      emailSection.appendChild(su);
      su.querySelector('a').addEventListener('click', function () {
        try { sessionStorage.setItem('ejunoReturnAfterSignup', window.location.href); } catch (e) {}
      });
    }

    /* Forgot password panel */
    var forgot = el('div', 'ej-pw-forgot-panel');
    forgot.hidden = true;
    forgot.innerHTML =
      '<p class="ej-pw-forgot-title">Reset your password</p>' +
      '<p class="ej-pw-forgot-text">Enter the email on your ' + (isGuest ? 'guest' : 'couple') + ' account and we&rsquo;ll send you a link to set a new password.</p>' +
      '<label class="ej-pw-label" for="ej-pw-fe-' + uid + '">Email</label>' +
      '<input type="email" class="ej-pw-input input ej-pw-forgot-email" id="ej-pw-fe-' + uid + '" placeholder="Enter your email" autocomplete="email" />' +
      '<p class="ej-pw-err ej-pw-forgot-err"></p>' +
      '<button type="button" class="btn ej-pw-submit ej-pw-forgot-send">Send reset link</button>' +
      '<div class="msg ej-pw-forgot-msg"></div>' +
      '<div class="ej-pw-back-row"><button type="button" class="ej-pw-link ej-pw-back">Back to login</button></div>';
    emailSection.parentNode.insertBefore(forgot, emailSection.nextSibling);
    var fEmail = forgot.querySelector('.ej-pw-forgot-email');
    var fErr = forgot.querySelector('.ej-pw-forgot-err');
    var fSend = forgot.querySelector('.ej-pw-forgot-send');
    var fMsg = forgot.querySelector('.ej-pw-forgot-msg');

    /* OTP step extras */
    var changeRow = null;
    if (otpSection) {
      changeRow = el('div', 'ej-pw-back-row');
      var change = el('button', 'ej-pw-link ej-pw-change', 'Use a different email');
      change.type = 'button';
      changeRow.appendChild(change);
      otpSection.appendChild(changeRow);
      change.addEventListener('click', function () {
        otpSection.style.display = 'none';
        emailSection.style.display = '';
        if (verifyMsg) verifyMsg.style.display = 'none';
        if (sendMsg) sendMsg.style.display = 'none';
        emailInput.focus();
      });
    }

    function fieldError(input, errEl, text) {
      errEl.textContent = text || '';
      errEl.style.display = text ? 'block' : 'none';
      input.classList.toggle('is-invalid', !!text);
      input.setAttribute('aria-invalid', text ? 'true' : 'false');
    }
    function setMsg(m, type, text) {
      if (!m) return;
      m.className = 'msg ' + type + (m.classList.contains('ej-pw-forgot-msg') ? ' ej-pw-forgot-msg' : '');
      m.textContent = text;
      m.style.display = text ? 'block' : 'none';
    }
    function clearAll() {
      fieldError(emailInput, emailErr, '');
      fieldError(pwInput, pwErr, '');
      setMsg(sendMsg, 'error', '');
    }

    var busy = false;

    function finishLogin(resp) {
      setMsg(sendMsg, 'success', 'Login successful');
      var role = isGuest ? 'guest' : 'couple';
      if (typeof window.persistCdpLoginSession === 'function') {
        window.persistCdpLoginSession(resp, role);
      } else {
        var d = (resp && resp.data) || resp || {};
        var u = d.user || {};
        var tok = String(d.authToken || d.token || '');
        localStorage.setItem('customerId', String(d.customerId || u.customerId || ''));
        localStorage.setItem('authToken', /^Bearer /.test(tok) ? tok : 'Bearer ' + tok);
        localStorage.setItem('customerEmail', d.contactEmail || u.contactEmail || emailInput.value.trim());
        localStorage.setItem('customerFirstName', d.firstName || u.firstName || '');
        localStorage.setItem('customerLastName', d.lastName || u.lastName || '');
        localStorage.setItem('customerRole', role);
        localStorage.setItem('customerType', role);
      }
      var popup = tab.closest('.ejuno-login-popup, .login-popup');
      var after = popup ? popup.__ejAfterLogin : undefined;
      setTimeout(function () {
        if (popup) popup.remove();
        if (typeof window.hideLoaderFull === 'function') { try { window.hideLoaderFull(); } catch (e) {} }
        if (typeof after === 'function') { try { after(); } catch (e) {} return; }
        if (typeof window.runCdpLoginSuccessAction === 'function') { window.runCdpLoginSuccessAction(after || null); return; }
        location.reload();
      }, 900);
    }

    async function checkPassword() {
      if (busy) return;
      clearAll();
      var email = emailInput.value.trim();
      var pw = pwInput.value;
      var bad = false;
      if (!email) { fieldError(emailInput, emailErr, 'Please enter your email.'); bad = true; }
      else if (!EMAIL_RE.test(email)) { fieldError(emailInput, emailErr, 'Please enter a valid email address.'); bad = true; }
      if (!pw) { fieldError(pwInput, pwErr, 'Please enter your password.'); bad = true; }
      if (bad) { (emailInput.classList.contains('is-invalid') ? emailInput : pwInput).focus(); return; }
      busy = true;
      sendBtn.disabled = true;
      sendBtn.textContent = 'Checking\u2026';
      var r;
      try {
        r = await postJson(base() + '/credentials', { contactEmail: email, password: pw });
      } catch (e) {
        r = null;
      }
      busy = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Log in';
      if (!r) return setMsg(sendMsg, 'error', 'Network error. Please check your connection and try again.');
      if (!r.ok) {
        var m = String((r.data && r.data.message) || '');
        if (/verify your email/i.test(m)) {
          return setMsg(sendMsg, 'error', 'Please verify your email before logging in. Check your inbox for the verification code.');
        }
        if (r.status === 404 || /not found|no (couple|guest)/i.test(m)) {
          fieldError(emailInput, emailErr, 'We couldn\u2019t find a ' + (isGuest ? 'guest' : 'couple') + ' account with this email.');
          return emailInput.focus();
        }
        if (r.status === 401 || /password/i.test(m)) {
          fieldError(pwInput, pwErr, isGuest ? 'Incorrect email or password. Please try again.' : 'Incorrect password. Please try again.');
          return pwInput.focus();
        }
        if (r.status === 400 && /required/i.test(m)) {
          return setMsg(sendMsg, 'error', 'Please enter your email and password.');
        }
        return setMsg(sendMsg, 'error', m || 'We couldn\u2019t log you in. Please try again.');
      }
      /* Password is right: signed in directly, no email code needed. */
      finishLogin(r.data);
    }

    function checkEmailOnly() {
      clearAll();
      var email = emailInput.value.trim();
      if (!email) { fieldError(emailInput, emailErr, 'Please enter your email.'); emailInput.focus(); return false; }
      if (!EMAIL_RE.test(email)) { fieldError(emailInput, emailErr, 'Please enter a valid email address.'); emailInput.focus(); return false; }
      return true;
    }

    tab.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('.sendOtpBtn') === sendBtn) {
        if (mode === 'otp') {
          if (checkEmailOnly()) return; /* the popup's own OTP send runs */
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        checkPassword();
        return;
      }
      if (verifyBtn && t.closest && t.closest('.verifyOtpBtn') === verifyBtn) {
        var code = Array.prototype.map.call(tab.querySelectorAll('.otp-input'), function (i) { return i.value; }).join('');
        if (!code) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setMsg(verifyMsg, 'error', 'Please enter the 6-digit code from your email.');
        } else if (code.length !== 6) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setMsg(verifyMsg, 'error', 'The code has 6 digits. Please enter all of them.');
        }
      }
    }, true);

    [emailInput, pwInput].forEach(function (i) {
      i.addEventListener('input', function () {
        fieldError(i, i === pwInput ? pwErr : emailErr, '');
        if (sendMsg && sendMsg.classList.contains('error')) sendMsg.style.display = 'none';
      });
      i.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); sendBtn.click(); }
      });
    });

    toggle.addEventListener('click', function () {
      var show = pwInput.type === 'password';
      pwInput.type = show ? 'text' : 'password';
      toggle.innerHTML = show ? EYE_OFF : EYE;
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
      pwInput.focus();
    });

    /* Wrong / expired code wording (the popup itself only says "Invalid OTP"). */
    if (verifyMsg && typeof MutationObserver === 'function') {
      var fixing = false;
      new MutationObserver(function () {
        if (fixing || !verifyMsg.classList.contains('error')) return;
        var txt = verifyMsg.textContent || '';
        if (!/invalid otp|otp verification failed|failed to verify|invalid or expired/i.test(txt) && !/^invalid/i.test(txt)) return;
        function word() {
          if (!verifyMsg.classList.contains('error')) return;
          var srv = Date.now() - lastOtp.at < 8000 ? lastOtp.message : '';
          fixing = true;
          verifyMsg.textContent = /expire/i.test(srv)
            ? 'This code has expired. Tap Resend to get a new code.'
            : 'That code is incorrect or has expired. Check your email or resend a new code.';
          fixing = false;
        }
        word();
        setTimeout(word, 150); /* the server reply is read in parallel; refine once it is in */
      }).observe(verifyMsg, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    /* Forgot password */
    function showForgot(on) {
      emailSection.style.display = on ? 'none' : '';
      forgot.hidden = !on;
      if (on) {
        fEmail.value = emailInput.value.trim();
        fieldError(fEmail, fErr, '');
        setMsg(fMsg, 'success', '');
        fSend.hidden = false;
        fEmail.focus();
      } else {
        (mode === 'password' ? pwInput : emailInput).focus();
      }
    }
    forgotBtn.addEventListener('click', function () { showForgot(true); });
    forgot.querySelector('.ej-pw-back').addEventListener('click', function () { showForgot(false); });
    fEmail.addEventListener('input', function () { fieldError(fEmail, fErr, ''); });
    fEmail.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); fSend.click(); } });
    fSend.addEventListener('click', async function () {
      var email = fEmail.value.trim();
      fieldError(fEmail, fErr, '');
      setMsg(fMsg, 'success', '');
      if (!email) return fieldError(fEmail, fErr, 'Please enter your email.');
      if (!EMAIL_RE.test(email)) return fieldError(fEmail, fErr, 'Please enter a valid email address.');
      fSend.disabled = true;
      fSend.textContent = 'Sending\u2026';
      var url = isGuest ? api() + '/guests/forgot-password' : api() + '/couple/token/requestResetPassword';
      var r = null;
      try { r = await postJson(url, { contactEmail: email }); } catch (e) {}
      fSend.disabled = false;
      fSend.textContent = 'Send reset link';
      if (!r) return setMsg(fMsg, 'error', 'Network error. Please try again.');
      if (!r.ok) {
        var m = String((r.data && r.data.message) || '');
        if (r.status === 404 || /not found|no (couple|guest)/i.test(m)) {
          return fieldError(fEmail, fErr, 'We couldn\u2019t find a ' + (isGuest ? 'guest' : 'couple') + ' account with this email.');
        }
        return setMsg(fMsg, 'error', m || 'We couldn\u2019t send the reset link. Please try again.');
      }
      fSend.hidden = true;
      setMsg(fMsg, 'success', 'We\u2019ve sent a reset link to ' + email + '. Check your inbox (and spam folder).');
    });

    /* Leaving a tab resets its sub-view */
    tab.addEventListener('ej-pw-reset', function () { if (!forgot.hidden) showForgot(false); });
    setMode('otp');
  }

  function enhancePopup(popup) {
    if (!popup || !popup.querySelectorAll) return;
    popup.querySelectorAll('.tab-content').forEach(enhanceTab);
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches('.ejuno-login-popup, .login-popup')) enhancePopup(root);
    else if (root.querySelectorAll) root.querySelectorAll('.ejuno-login-popup, .login-popup').forEach(enhancePopup);
  }
  /* Remember what each popup should do after login (e.g. continue the booking request), so the password
     path runs the same after-login action as the OTP path. */
  function wrapShowLogin() {
    var orig = window.showLoginPopups;
    if (typeof orig !== 'function' || orig.__ejWrap) return;
    var w = function (afterLogin) {
      var before = Array.prototype.slice.call(document.querySelectorAll('.ejuno-login-popup, .login-popup'));
      var res = orig.apply(this, arguments);
      document.querySelectorAll('.ejuno-login-popup, .login-popup').forEach(function (p) {
        if (before.indexOf(p) === -1) p.__ejAfterLogin = afterLogin;
      });
      return res;
    };
    w.__ejWrap = true;
    try { window.showLoginPopups = w; } catch (e) {}
  }
  function start() {
    wrapShowLogin();
    document.addEventListener('DOMContentLoaded', wrapShowLogin);
    window.addEventListener('load', wrapShowLogin);
    setTimeout(wrapShowLogin, 2000);
    scan(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) { m.addedNodes && m.addedNodes.forEach(scan); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
