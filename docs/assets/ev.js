// First-party tracking for the owner's panel.
//   1. A unique-visitor ping: one request per browser per Cairo day, keyed by a
//      random id kept in localStorage. Nothing is read from the visitor; it is
//      just "this browser has been here before".
//   2. Click tracking for the two actions that matter: opening a game's store
//      page (a download) and pressing play on a browser game.
// Both go to their own endpoints, so the Cloudflare page-view numbers are
// untouched. A browser carrying the test marker (?uvtest=1 or localStorage
// uvtest=1) is reported as a test and the server does not count it.
(function () {
  var POST_EVENT = '/api/event';
  var POST_VISIT = '/api/visit';
  var ls = {
    get: function (k) {
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, v); } catch (e) {}
    }
  };
  function cairoDay() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }
  function isTest() {
    if (ls.get('uvtest') === '1') return true;
    try {
      if (/[?&]uvtest=1/.test(location.search)) { ls.set('uvtest', '1'); return true; }
    } catch (e) {}
    return false;
  }
  function post(url, payload) {
    var body = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(url, { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'application/json' } });
      }
    } catch (e) {}
  }
  // The owner's private panel is not a visitor: it is his own page and it
  // rewrites its URL on load, so it is excluded here rather than by a marker.
  if (location.pathname.indexOf('/p-') === 0) return;
  var test = isTest();
  // Unique visitor: at most one ping per browser per day.
  var day = cairoDay();
  var uid = ls.get('uvid');
  if (!uid) {
    uid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    ls.set('uvid', uid);
  }
  if (ls.get('uvd') !== day) {
    ls.set('uvd', day);
    post(POST_VISIT, { u: uid, d: day, t: test ? 1 : 0 });
  }
  // Clicks. One count per session per game per action.
  var sid = (function () {
    try {
      var s = sessionStorage.getItem('evsid');
      if (!s) {
        s = Math.random().toString(36).slice(2) + Date.now().toString(36);
        sessionStorage.setItem('evsid', s);
      }
      return s;
    } catch (e) {
      return Math.random().toString(36).slice(2);
    }
  })();
  function alreadySent(key) {
    try {
      var k = 'ev:' + key;
      if (sessionStorage.getItem(k)) return true;
      sessionStorage.setItem(k, '1');
      return false;
    } catch (e) {
      return false;
    }
  }
  function sendClick(kind, game, name) {
    if (!game || alreadySent(kind + ':' + game)) return;
    post(POST_EVENT, {
      k: kind,
      g: game,
      n: name || '',
      s: sid,
      t: test ? 1 : 0,
      l: document.documentElement.lang || ''
    });
  }
  var gamePage = location.pathname.match(/^(?:\/en)?\/game\/([^/]+)\/?$/);
  var browserPage = /^(?:\/en)?\/browser\/?$/.test(location.pathname);
  if (!gamePage && !browserPage) return;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;
    if (gamePage && a.classList.contains('btn') && a.closest('.cta')) {
      var h1 = document.querySelector('h1');
      sendClick('download', gamePage[1], h1 ? h1.textContent.trim() : '');
      return;
    }
    if (browserPage && a.classList.contains('btn')) {
      var card = a.closest('article') || a.closest('.card');
      var title = card ? card.querySelector('.card__title') : null;
      sendClick('play', href, title ? title.textContent.trim() : '');
    }
  }, true);
})();
