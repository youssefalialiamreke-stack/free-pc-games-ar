// Bulk free-game catalogue read from official store listing pages.
// Every entry keeps a link to the store's own page; nothing here invents data.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, { json = false, timeout = 25000, attempts = 4 } = {}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
      if (!res.ok) {
        const err = new Error(`${res.status} ${url}`);
        err.status = res.status;
        throw err;
      }
      return json ? await res.json() : await res.text();
    } catch (e) {
      last = e;
      // 429/403 means "slow down": wait longer, and give up sooner on a hard block.
      const wait = e.status === 429 ? 8000 * (i + 1) : e.status === 403 ? 6000 * (i + 1) : 1500 * (i + 1);
      if (i < attempts - 1) await sleep(wait);
    }
  }
  throw last;
}

const stripTags = (s = '') =>
  String(s).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const decodeTooltip = (s = '') => String(s).replace(/&lt;br&gt;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

const JUNK = /\b(demo|soundtrack|artbook|art book|wallpaper|dedicated server|playtest|beta test|sdk|modding engine)\b/i;

function parseSteamRows(html) {
  const out = [];
  for (const row of html.split('<a href="').slice(1)) {
    const appid = (row.match(/data-ds-appid="(\d+)"/) || [])[1];
    const title = stripTags((row.match(/<span class="title">([\s\S]*?)<\/span>/) || [])[1] || '');
    if (!appid || !title) continue;
    const priceText = stripTags((row.match(/<div class="discount_final_price[^"]*">([\s\S]*?)<\/div>/) || [])[1] || '');
    if (!/^(free|free to play|free to keep)$/i.test(priceText)) continue;
    if (JUNK.test(title)) continue;
    const shot = (row.match(/<div class="search_capsule"><img src="([^"]+)"/) || [])[1] || '';
    const tooltip = decodeTooltip((row.match(/class="search_review_summary[^"]*"[^>]*data-tooltip-html="([^"]*)"/) || [])[1] || '');
    const percent = Number((tooltip.match(/(\d+)%\s+of the/) || [])[1] || 0);
    const reviews = Number((tooltip.replace(/,/g, '').match(/(\d+)\s+user reviews/) || [])[1] || 0);
    const reviewLabel = (tooltip.match(/^([A-Za-z ]+?)\s+\d+%/) || [])[1] || '';
    const platforms = (row.match(/platform_img (\w+)/g) || []).map((x) => x.replace('platform_img ', '')).filter((x) => /^(win|mac|linux)$/.test(x));
    const released = stripTags((row.match(/<div class="search_released[^"]*">([\s\S]*?)<\/div>/) || [])[1] || '');
    const year = Number((released.match(/(19|20)\d{2}/) || [])[0] || 0) || null;
    out.push({
      title,
      store: 'steam',
      url: `https://store.steampowered.com/app/${appid}/`,
      // The listing's own capsule URL is the one Steam serves today; the legacy
      // /steam/apps/<id>/header.jpg path 404s for newer apps.
      cover: shot ? shot.replace(/&amp;/g, '&') : `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
      coverHeader: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
      appid: Number(appid),
      platforms: platforms.map((p) => ({ win: 'Windows', mac: 'macOS', linux: 'Linux' }[p])),
      released: released || null,
      year,
      reviewLabel: reviewLabel.trim() || null,
      reviewPercent: percent || null,
      reviewCount: reviews || 0,
      priceText: priceText,
      kind: 'free',
      bulk: true,
      source: 'steam',
    });
  }
  return out;
}

/** All free (price 0) games Steam lists, newest/popular first, paged. */
export async function steamCatalog({ maxPages = 45, concurrency = 1, delayMs = 900, onProgress } = {}) {
  const out = [];
  const seen = new Set();
  let total = null;
  let pagesDone = 0;
  let error = null;
  const fetchPage = async (start) => {
    const url = `https://store.steampowered.com/search/results/?query&start=${start}&count=100&maxprice=free&category1=998&infinite=1&cc=us&l=english`;
    await sleep(delayMs);
    const j = await get(url, { json: true });
    if (total === null && Number(j.total_count)) total = Number(j.total_count);
    return parseSteamRows(String(j.results_html || ''));
  };
  const starts = [];
  const limit = total ? Math.min(maxPages * 100, total) : maxPages * 100;
  for (let s = 0; s < limit; s += 100) starts.push(s);
  let cursor = 0;
  let hardBlocks = 0;
  const workers = Array.from({ length: Math.min(concurrency, starts.length) }, async () => {
    while (cursor < starts.length && hardBlocks < 3) {
      const start = starts[cursor++];
      try {
        const rows = await fetchPage(start);
        for (const r of rows) {
          if (seen.has(r.appid)) continue;
          seen.add(r.appid);
          out.push(r);
        }
      } catch (e) {
        error = error || String(e.message || e);
        if (e.status === 429 || e.status === 403) hardBlocks += 1;
      }
      pagesDone += 1;
      if (onProgress && pagesDone % 20 === 0) onProgress({ pagesDone, found: out.length });
    }
  });
  await Promise.all(workers);
  return { items: out, total: total || out.length, pagesDone, error };
}

/** itch.io free games, paged listing. */
export async function itchCatalog({ maxPages = 15, delayMs = 1500 } = {}) {
  const out = [];
  const seen = new Set();
  let error = null;
  for (let page = 1; page <= maxPages; page++) {
    try {
      await sleep(delayMs);
      const html = await get(`https://itch.io/games/free?page=${page}`, { attempts: 2 });
      const cells = html.split('class="game_cell has_cover').slice(1);
      if (!cells.length) break;
      for (const c of cells) {
        const url = (c.match(/class="title game_link"[^>]*href="([^"]+)"/) || c.match(/href="(https:\/\/[^"]+\.itch\.io\/[^"]+)"/) || [])[1];
        const title = stripTags((c.match(/class="title game_link"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
        const cover = (c.match(/data-lazy_src="([^"]+)"/) || c.match(/data-background_image="([^"]+)"/) || [])[1] || '';
        if (!url || !title || seen.has(url)) continue;
        if (JUNK.test(title)) continue;
        seen.add(url);
        out.push({
          title, store: 'itch', url, cover, kind: 'permanent', bulk: true, source: 'itch',
          platforms: ['Windows'], year: null, reviewLabel: null, reviewPercent: null, reviewCount: 0,
        });
      }
    } catch (e) {
      error = error || String(e.message || e);
      break;
    }
  }
  return { items: out, total: out.length, error };
}

/** GOG catalogue filtered to price 0, ordered by rating. */
export async function gogCatalog({ maxPages = 8 } = {}) {
  const out = [];
  const seen = new Set();
  let error = null;
  for (let page = 1; page <= maxPages; page++) {
    try {
      const j = await get(`https://catalog.gog.com/v1/catalog?limit=48&page=${page}&price=between:0,0&productType=in:game&order=desc:rating&countryCode=US&locale=en-US&currencyCode=USD`, { json: true });
      const products = j.products || [];
      if (!products.length) break;
      for (const p of products) {
        if (JUNK.test(p.title)) continue;
        if ((p.reviewsCount || 0) < 10) continue;
        const url = p.storeLink || `https://www.gog.com/en/game/${p.slug}`;
        if (seen.has(url)) continue;
        seen.add(url);
        out.push({
          title: p.title, store: 'gog', url, cover: p.coverHorizontal || p.coverVertical || '',
          kind: 'permanent', bulk: true, source: 'gog',
          platforms: (p.operatingSystems || []).map((x) => ({ windows: 'Windows', osx: 'macOS', linux: 'Linux' }[x] || x)),
          year: p.releaseDate ? Number(String(p.releaseDate).slice(0, 4)) || null : null,
          reviewLabel: null,
          reviewPercent: p.reviewsRating ? Math.round(Number(p.reviewsRating)) : null,
          reviewCount: p.reviewsCount || 0,
        });
      }
      if ((j.pages || 1) <= page) break;
    } catch (e) {
      error = error || String(e.message || e);
      break;
    }
  }
  return { items: out, total: out.length, error };
}

export async function collectCatalog({ steamPages = 45, itchPages = 15, gogPages = 8 } = {}) {
  const [steam, itch, gog] = await Promise.all([
    steamCatalog({ maxPages: steamPages }),
    itchCatalog({ maxPages: itchPages }),
    gogCatalog({ maxPages: gogPages }),
  ]);
  return { steam, itch, gog, errors: [steam.error && `steam: ${steam.error}`, itch.error && `itch: ${itch.error}`, gog.error && `gog: ${gog.error}`].filter(Boolean) };
}

/** USD -> EGP reference rate from a free, key-less endpoint. */
export async function usdEgpRate(previous = null) {
  try {
    const j = await get('https://open.er-api.com/v6/latest/USD', { json: true, timeout: 12000 });
    const v = Number(j?.rates?.EGP);
    if (v > 5 && v < 500) return { rate: v, asOf: j.time_last_update_utc || null, source: 'open.er-api.com' };
  } catch {}
  return previous || null;
}
