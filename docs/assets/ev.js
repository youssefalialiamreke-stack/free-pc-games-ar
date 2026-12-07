// Click tracking for the two actions that matter: opening a game's store page
// (a download) and pressing play on a browser game. Events go to /api/event,
// are counted in D1 and shown on the owner's panel. The page-view numbers are
// untouched: this is a separate endpoint, not the page-view beacon.
// Dedupe: one click per visitor session per game and action, so clicking the
// same game twice in one tab session counts once.
(function () {
  var POST = '/api/event';
  function sessionId() {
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
  }
  var sid = sessionId();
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
  function send(kind, game, name) {
    if (!game || alreadySent(kind + ':' + game)) return;
    var body = JSON.stringify({
      k: kind,
      g: game,
      n: name || '',
      s: sid,
      l: document.documentElement.lang || ''
    });
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(POST, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(POST, { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'application/json' } });
      }
    } catch (e) {}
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
      send('download', gamePage[1], h1 ? h1.textContent.trim() : '');
      return;
    }
    if (browserPage && a.classList.contains('btn')) {
      var card = a.closest('article') || a.closest('.card');
      var title = card ? card.querySelector('.card__title') : null;
      send('play', href, title ? title.textContent.trim() : '');
    }
  }, true);
})();
