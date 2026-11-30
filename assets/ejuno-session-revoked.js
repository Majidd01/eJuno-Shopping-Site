/**
 * Global eJuno API interceptor: when a request returns
 * { code: "SESSION_REVOKED" }, clear the store session, show the
 * API message (or a fallback), and open the existing login popup.
 * Installed once. Does not replace the original fetch/XHR response.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  if (window.__ejunoSessionRevokedInterceptor) return;
  window.__ejunoSessionRevokedInterceptor = true;

  var FALLBACK_MESSAGE = 'Your session has ended. Please log in again.';
  var DEBOUNCE_MS = 2000;
  var AUTH_KEYS = [
    'authToken',
    'customerId',
    'customerEmail',
    'customerFirstName',
    'customerLastName',
    'customerName',
    'customerRole',
    'customerType',
    'customerPhone'
  ];
  var API_HOST_RE = /(?:^|\.)((?:ejuno|ejuno-dev)\.skylinxtech\.co)$/i;
  var revokedBusyUntil = 0;
  var originalFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  var xhrOpen = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.open : null;
  var xhrSend = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.send : null;

  function apiBase() {
    return String(window.EJUNO_API_BASE || window.EJUNO_API || '')
      .trim()
      .replace(/\/+$/, '');
  }

  function resolveUrl(url) {
    if (!url) return '';
    var raw = String(url);
    try {
      if (typeof location !== 'undefined' && location.href) {
        return new URL(raw, location.href).href;
      }
      return new URL(raw).href;
    } catch (err) {
      return raw;
    }
  }

  function isEjunoApiUrl(url) {
    var href = resolveUrl(url);
    if (!href) return false;
    var lower = href.toLowerCase();
    var base = apiBase();
    if (base) {
      try {
        var baseHref = resolveUrl(base).replace(/\/+$/, '').toLowerCase();
        if (baseHref && lower.indexOf(baseHref) === 0) return true;
      } catch (err) {}
    }
    try {
      var parsed = new URL(href);
      if (API_HOST_RE.test(parsed.hostname) && /\/api(?:\/|$|\?)/i.test(parsed.pathname + (parsed.search || ''))) {
        return true;
      }
    } catch (err) {
      if (/https?:\/\/(?:ejuno|ejuno-dev)\.skylinxtech\.co\/api(?:\/|$|\?)/i.test(href)) return true;
    }
    return false;
  }

  function isLogoutUrl(url) {
    try {
      var path = new URL(resolveUrl(url)).pathname || '';
      return /\/logout\/?$/i.test(path);
    } catch (err) {
      return /\/logout\/?(\?|$)/i.test(String(url || ''));
    }
  }

  function urlFromFetchArgs(args) {
    if (!args || !args.length) return '';
    var input = args[0];
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  function isSessionRevokedPayload(data) {
    if (!data || typeof data !== 'object') return false;
    return String(data.code || '') === 'SESSION_REVOKED';
  }

  function messageFromPayload(data) {
    var msg = data && (data.message || data.error);
    msg = String(msg || '').trim();
    return msg || FALLBACK_MESSAGE;
  }

  function clearStoreSession() {
    if (typeof window.ejunoClearStoreSession === 'function') {
      try { window.ejunoClearStoreSession(); } catch (err) {}
      return;
    }
    AUTH_KEYS.forEach(function (key) {
      try { localStorage.removeItem(key); } catch (err) {}
    });
    try { document.dispatchEvent(new CustomEvent('cdpAuthChanged')); } catch (err) {}
    if (typeof window.syncCdpRegistryButtonVisibility === 'function') {
      window.syncCdpRegistryButtonVisibility();
    }
    if (typeof window.ejunoCloseHeaderAccountMenus === 'function') {
      window.ejunoCloseHeaderAccountMenus();
    }
    if (typeof window.ejunoSyncHeaderAccount === 'function') {
      window.ejunoSyncHeaderAccount();
    }
  }

  function showFallbackToast(text) {
    try {
      var doc = document;
      if (!doc || !doc.body) {
        setTimeout(function () { showFallbackToast(text); }, 50);
        return;
      }
      var host = doc.getElementById('ejuno-toast-host');
      if (!host) {
        host = doc.createElement('div');
        host.id = 'ejuno-toast-host';
        host.className = 'ejuno-toast-host';
        host.setAttribute('aria-live', 'polite');
        doc.body.appendChild(host);
      }
      var toast = doc.createElement('div');
      toast.className = 'ejuno-toast ejuno-toast--warn';
      toast.setAttribute('role', 'status');
      var body = doc.createElement('div');
      body.className = 'ejuno-toast__body';
      body.textContent = text;
      toast.appendChild(body);
      host.appendChild(toast);
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 7000);
    } catch (err) {}
  }

  function showNotice(text) {
    if (typeof window.showNotification === 'function') {
      try { window.showNotification(text, 'warn'); return; } catch (err) {}
    }
    showFallbackToast(text);
  }

  function openLoginPopup() {
    var attempts = 0;
    function tryOpen() {
      try {
        if (document && document.querySelector && document.querySelector('.ejuno-login-popup')) return;
      } catch (err) {}
      if (typeof window.ejunoOpenStoreLoginPopup === 'function') {
        window.ejunoOpenStoreLoginPopup();
        return;
      }
      if (typeof window.showLoginPopups === 'function') {
        window.showLoginPopups(null);
        return;
      }
      attempts += 1;
      if (attempts < 20) setTimeout(tryOpen, 100);
    }
    tryOpen();
  }

  function handleSessionRevoked(message) {
    var text = String(message || '').trim() || FALLBACK_MESSAGE;
    clearStoreSession();
    var now = Date.now();
    if (now < revokedBusyUntil) return;
    revokedBusyUntil = now + DEBOUNCE_MS;
    showNotice(text);
    openLoginPopup();
  }

  window.ejunoHandleSessionRevoked = handleSessionRevoked;

  function inspectPayload(data, httpStatus) {
    if (!isSessionRevokedPayload(data)) return;
    // code is the signal; HTTP 401 (or any status) with that code is accepted
    handleSessionRevoked(messageFromPayload(data));
    return httpStatus;
  }

  function inspectJsonText(text) {
    if (!text) return;
    var data;
    try { data = JSON.parse(text); } catch (err) { return; }
    inspectPayload(data);
  }

  if (originalFetch) {
    window.fetch = function () {
      var args = arguments;
      var url = urlFromFetchArgs(args);
      return originalFetch.apply(this, args).then(function (response) {
        if (!isEjunoApiUrl(url) || isLogoutUrl(url) || !response) return response;
        try {
          var clone = typeof response.clone === 'function' ? response.clone() : null;
          if (!clone || typeof clone.text !== 'function') return response;
          clone.text().then(function (text) {
            inspectJsonText(text);
          }).catch(function () {});
        } catch (err) {}
        return response;
      });
    };
  }

  if (xhrOpen && xhrSend) {
    XMLHttpRequest.prototype.open = function (method, url) {
      try { this.__ejunoRequestUrl = url; } catch (err) {}
      return xhrOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      var xhr = this;
      function onDone() {
        try {
          var url = xhr.__ejunoRequestUrl;
          if (!isEjunoApiUrl(url) || isLogoutUrl(url)) return;
          inspectJsonText(xhr.responseText);
        } catch (err) {}
      }
      try {
        xhr.addEventListener('load', onDone);
      } catch (err) {}
      return xhrSend.apply(this, arguments);
    };
  }
})();
