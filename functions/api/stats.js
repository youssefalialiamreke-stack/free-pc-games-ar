// Private stats endpoint for the owner's panel. Reads Cloudflare Web Analytics
// (RUM) data for this site, which needs two secrets on the Pages project:
//   PANEL_KEY          the panel password, checked on every request
//   CF_ANALYTICS_TOKEN a read-only API token allowed to query analytics
// Neither secret lives in this repo.
const ACCOUNT = '6a6f85beb2414b1b3c94fa8523737c00';
// The beacon token in the HTML is not this value: the RUM dataset reports the
// site's own tag, which the dashboard shows once data starts flowing.
const SITE_TAG = '31971a82242146dcba3658fa47733ffb';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const key = url.searchParams.get('k') || request.headers.get('x-panel-key') || '';
  if (!env.PANEL_KEY || !env.CF_ANALYTICS_TOKEN) return json({ error: 'panel not configured' }, 503);
  if (key !== env.PANEL_KEY) return json({ error: 'unauthorized' }, 401);

  const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 7, 1), 30);
  const until = new Date();
  const since = new Date(until.getTime() - days * 86400000);
  const from = since.toISOString().replace(/\.\d+Z$/, 'Z');
  const to = until.toISOString().replace(/\.\d+Z$/, 'Z');
  const base = `siteTag: "${SITE_TAG}", datetime_geq: "${from}", datetime_leq: "${to}"`;
  const query = `query {
    viewer { accounts(filter: {accountTag: "${ACCOUNT}"}) {
      pages: rumPageloadEventsAdaptiveGroups(limit: 25, filter: {${base}}, orderBy: [count_DESC]) { count dimensions { requestPath } }
      countries: rumPageloadEventsAdaptiveGroups(limit: 25, filter: {${base}}, orderBy: [count_DESC]) { count dimensions { countryName } }
      referrers: rumPageloadEventsAdaptiveGroups(limit: 25, filter: {${base}}, orderBy: [count_DESC]) { count dimensions { refererHost } }
      daily: rumPageloadEventsAdaptiveGroups(limit: 60, filter: {${base}}) { count sum { visits } dimensions { date } }
    } } }`;

  let payload;
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    payload = await res.json();
  } catch (e) {
    return json({ error: 'analytics request failed' }, 502);
  }
  if (payload.errors) {
    return json({ error: 'analytics query failed', detail: payload.errors.map((e) => e.message).slice(0, 3) }, 502);
  }

  const a = payload.data.viewer.accounts[0] || {};
  const daily = (a.daily || [])
    .map((x) => ({ date: x.dimensions.date, pageviews: Number(x.count), visits: Number(x.sum?.visits || 0) }))
    .sort((x, y) => (x.date < y.date ? -1 : 1));

  // Totals come from the daily series, not from a separate dimension-less
  // aggregate: that aggregate can come back empty while the lists below still
  // have rows, which showed a big 0 above lists full of numbers.
  // Unique visitors: one per browser, counted once per Cairo day and once
  // overall. Separate from the RUM visits, which count sessions.
  const unique = { today: 0, total: 0 };
  if (env.EVENTS) {
    try {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const dayRow = await env.EVENTS.prepare('SELECT COUNT(*) AS n FROM visitor_days WHERE day = ?').bind(today).first();
      const allRow = await env.EVENTS.prepare('SELECT COUNT(*) AS n FROM visitors').first();
      unique.today = Number(dayRow && dayRow.n) || 0;
      unique.total = Number(allRow && allRow.n) || 0;
    } catch (e) {
      // no table yet: leave the zeros
    }
  }

  // Clicks recorded in D1 (download / play). Kept apart from the page-view
  // numbers, which still come from Cloudflare's RUM data.
  const events = { download: 0, play: 0 };
  const eventGames = { download: [], play: [] };
  if (env.EVENTS) {
    try {
      const sinceDay = from.slice(0, 10);
      const totals = await env.EVENTS.prepare(
        'SELECT kind, COUNT(*) AS n FROM clicks WHERE day >= ? GROUP BY kind'
      )
        .bind(sinceDay)
        .all();
      for (const row of totals.results || []) {
        if (row.kind === 'download' || row.kind === 'play') events[row.kind] = Number(row.n) || 0;
      }
      const top = await env.EVENTS.prepare(
        'SELECT kind, game, name, COUNT(*) AS n FROM clicks WHERE day >= ? GROUP BY kind, game ORDER BY n DESC LIMIT 40'
      )
        .bind(sinceDay)
        .all();
      for (const row of top.results || []) {
        if (!eventGames[row.kind]) continue;
        eventGames[row.kind].push({ game: row.game, name: row.name || row.game, n: Number(row.n) || 0 });
      }
    } catch (e) {
      // a missing table or binding must not take the page-view numbers down
    }
  }

  const pageviews = daily.reduce((s, x) => s + x.pageviews, 0);
  const visits = daily.reduce((s, x) => s + x.visits, 0);

  return json({
    days,
    from,
    to,
    pageviews,
    visits,
    pages: (a.pages || []).map((x) => ({ path: x.dimensions.requestPath, pageviews: Number(x.count) })),
    countries: (a.countries || []).map((x) => ({ country: x.dimensions.countryName, pageviews: Number(x.count) })),
    referrers: (a.referrers || []).map((x) => ({ host: x.dimensions.refererHost || '', pageviews: Number(x.count) })),
    // First day the beacon actually recorded something, so the panel can say
    // when collection started instead of looking like traffic died.
    since: daily.length ? daily[0].date : null,
    events,
    eventGames,
    unique,
    daily,
  });
}
