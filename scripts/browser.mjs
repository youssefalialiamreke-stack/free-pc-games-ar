// Browser games: free games you play in the browser with no download.
//
// This is a directory, not an arcade. Every card opens the game on the developer's own
// itch.io page, where itch runs it in the browser. Nothing is rehosted, no embed endpoint
// is scraped, and the developer keeps their page, their branding and their download
// counters. A game that disappears simply fails to open instead of breaking our page.
//
// What the build verifies for every game, from itch's own pages:
//  - it is listed free (the browse source is itch's free HTML5 listing),
//  - its page carries itch's in-browser play frame (`game_frame`), so it really runs in a
//    browser rather than being a download,
//  - the page is not marked as needing a purchase or an account to play.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'https://itch.io/games/html5';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tags that put a game in the row closest to what he asked for (open-world driving and
// action sandboxes). Anything else still ships, in the general list.
export const NEAR_TAGS = ['driving', 'racing', 'open-world', 'openworld', 'action', 'crime', 'sandbox', 'shooter', 'cars', 'car', 'vehicle', 'exploration', 'adventure'];

async function get(url, { timeout = 18000, attempts = 2 } = {}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.text();
    } catch (e) {
      last = e;
      const throttled = /^429/.test(String(e.message));
      if (i < attempts - 1) await sleep(throttled ? 6000 : 900);
    }
  }
  throw last;
}

const decode = (s = '') =>
  String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
const strip = (s = '') => decode(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Parse an itch browse grid into candidate games. */
export function parseListing(html) {
  const out = [];
  for (const block of String(html).split('class="game_cell').slice(1)) {
    const url = (block.match(/href="(https:\/\/[a-z0-9-]+\.itch\.io\/[^"?]+)"/i) || [])[1];
    const title = strip((block.match(/class="title game_link"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
    const cover = decode((block.match(/data-lazy_src="([^"]+)"/i) || block.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '');
    const dev = strip((block.match(/class="game_author"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
    if (!url || !title) continue;
    out.push({ url: url.replace(/\/$/, ''), title, cover, developer: dev });
  }
  return out;
}

/** Read one game page: is it playable in the browser, free, and what are its tags? */
export function parseGamePage(html) {
  const page = String(html);
  const tags = [...new Set([...page.matchAll(/href="https:\/\/itch\.io\/games\/tag-([a-z0-9-]+)"/gi)].map((m) => m[1].toLowerCase()))];
  const author = strip((page.match(/class="user_title"[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '');
  const desc = decode((page.match(/<meta[^>]+(?:name|property)="(?:og:)?description"[^>]+content="([^"]*)"/i) || [])[1] || '');
  const og = decode((page.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i) || [])[1] || '');
  return {
    tags,
    author,
    description: strip(desc).slice(0, 200),
    cover: og,
    playable: page.includes('game_frame'),
    unavailable: /This game is currently unavailable|not available for download/i.test(page),
    needsPurchase: /class="buy_message"|class="buy_row"/i.test(page) && !/name your own price/i.test(page),
  };
}

/**
 * Collect the browser-games directory. Three browse pages give the general list; a few
 * genre browse pages are read first so the "close to what he asked for" row is real
 * rather than wishful. Every game page is then checked individually.
 */
export async function fetchBrowserGames({ previous = [], max = 42, pages = 3, genrePages = 4, delayMs = 1000 } = {}) {
  const errors = [];
  const candidates = [];
  const seen = new Set();
  const add = (g, near) => {
    if (!g.url || seen.has(g.url)) return;
    seen.add(g.url);
    candidates.push({ ...g, near });
  };

  for (const tag of NEAR_TAGS.slice(0, genrePages)) {
    try {
      const html = await get(`${BASE}/tag-${tag}/price-free`);
      for (const g of parseListing(html)) add(g, true);
    } catch (e) {
      errors.push(`tag ${tag}: ${e.message}`);
    }
    await sleep(delayMs);
  }
  for (let p = 1; p <= pages; p++) {
    try {
      const html = await get(p === 1 ? `${BASE}/price-free` : `${BASE}/price-free?page=${p}`);
      for (const g of parseListing(html)) add(g, false);
    } catch (e) {
      errors.push(`listing p${p}: ${e.message}`);
    }
    await sleep(delayMs);
  }

  const games = [];
  for (const g of candidates) {
    if (games.length >= max) break;
    try {
      const info = parseGamePage(await get(g.url, { timeout: 15000, attempts: 2 }));
      if (!info.playable || info.unavailable || info.needsPurchase) continue;
      games.push({
        title: g.title,
        developer: g.developer || info.author || 'itch.io',
        url: g.url,
        cover: g.cover || info.cover,
        description: info.description,
        tags: info.tags.slice(0, 6),
        near: g.near || info.tags.some((t) => NEAR_TAGS.includes(t)),
        source: 'itch.io',
      });
    } catch (e) {
      errors.push(`${g.url}: ${e.message}`);
    }
    await sleep(delayMs);
  }

  // itch throttles the per-game page reads (429), so a run can come back with a full
  // list and almost no artwork. That is a failed scrape for display purposes: keep the
  // last good list rather than replacing a page full of covers with blank tiles.
  const coverRate = (list) => (list.length ? list.filter((g) => g && g.cover).length / list.length : 0);
  if (games.length && coverRate(games) < 0.5 && coverRate(previous) > coverRate(games)) {
    errors.push(`kept previous list: fresh scrape had covers on ${games.filter((g) => g.cover).length}/${games.length}`);
    return { games: previous.slice(0, max), verified: games.length, errors: errors.slice(0, 8), fetchedAt: new Date().toISOString() };
  }

  // A network blip never empties the page: previously verified games stay, and a
  // game that comes back without artwork or a description keeps the ones an earlier
  // build already had. A thin scrape may add or reorder, never blank.
  const prevByUrl = new Map(previous.filter((g) => g && g.url).map((g) => [g.url, g]));
  const byUrl = new Map();
  for (const g of games) {
    const old = prevByUrl.get(g.url) || {};
    byUrl.set(g.url, {
      ...g,
      cover: g.cover || old.cover || '',
      description: g.description || old.description || '',
    });
  }
  for (const old of previous) if (old && old.url && !byUrl.has(old.url)) byUrl.set(old.url, { ...old, stale: true });
  const merged = [...byUrl.values()].slice(0, max).sort((a, b) => Number(b.near) - Number(a.near));
  return { games: merged, verified: games.length, errors: errors.slice(0, 8), fetchedAt: new Date().toISOString() };
}

// Standalone: `node scripts/browser.mjs` writes docs/data/browser.json and prints a summary.
if (process.argv[1] && process.argv[1].endsWith('browser.mjs')) {
  const fs = await import('node:fs/promises');
  let previous = [];
  try {
    previous = JSON.parse(await fs.readFile('docs/data/browser.json', 'utf8')).games || [];
  } catch {}
  const r = await fetchBrowserGames({ previous, max: Number(process.env.BROWSER_MAX || 42) });
  await fs.writeFile('docs/data/browser.json', JSON.stringify(r, null, 1));
  console.log(JSON.stringify({ games: r.games.length, verified: r.verified, near: r.games.filter((g) => g.near).length, errors: r.errors }, null, 1));
  for (const g of r.games.slice(0, 10)) console.log(`- ${g.near ? 'NEAR ' : '     '}${g.title} | ${g.developer} | ${g.tags.join(',')}`);
}
