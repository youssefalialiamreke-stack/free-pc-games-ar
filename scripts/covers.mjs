// Local cover-art cache.
//
// The catalogue lists thousands of games, so every cover is fetched once from the
// store's own CDN and stored in the repository under docs/assets/covers/. The built
// pages then point at a file on this site, never at a store CDN at view time.
//
// Rules:
//  - The cache is additive: a file that already exists is never re-downloaded, so a
//    rebuild only fetches covers for games that are new since the last run.
//  - A game whose cover genuinely does not exist gets an empty cover and the page
//    falls back to a branded tile. Nothing is invented.
//  - The file name is derived from the source URL, so the same game always maps to
//    the same file across builds.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EXTS = ['jpg', 'png', 'webp', 'gif'];
const MIN_BYTES = 900;
const MAX_BYTES = 4 * 1024 * 1024;
const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16);

/** Stable cache name for a game's cover. `big` picks the large variant. */
export function coverKey(game, big = false) {
  const raw = String(game.cover || '');
  const appid = (raw.match(/\/apps\/(\d+)\//) || [])[1];
  const gogHash = (raw.match(/images\.gog-statics\.com\/([0-9a-f]{20,})/i) || [])[1];
  // Key on the game itself (Steam app id, GOG asset hash), not on the URL, so a
  // store changing its image host does not throw the whole cache away.
  const id = game.appid ? String(game.appid) : appid || (gogHash ? gogHash.slice(0, 16) : hash(raw));
  return `${game.store || 'x'}-${id}-${big ? 'b' : 's'}`;
}

/** Candidate source URLs, best first. Every one of them is the store's own CDN. */
export function sourceUrls(game, big = false) {
  const raw = String(game.cover || '');
  const appid = (raw.match(/\/apps\/(\d+)\//) || [])[1];
  const out = [];
  if (game.store === 'steam' && appid) {
    const legacyHeader = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
    const legacyCapsule = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`;
    if (big) out.push(legacyHeader, legacyCapsule);
    else out.push(legacyCapsule, legacyHeader);
    // Last resort: the exact capsule URL Steam's own listing serves today. Some
    // newer apps 404 on the legacy path but resolve here.
    out.push(raw);
  } else if (game.store === 'gog') {
    const gogHash = (raw.match(/images\.gog-statics\.com\/([0-9a-f]{20,})/i) || [])[1];
    // GOG serves a 392px JPEG variant of every box art; it is a fraction of the PNG.
    if (gogHash) out.push(`https://images.gog-statics.com/${gogHash}_392.jpg`);
    out.push(raw);
  } else {
    out.push(raw);
  }
  return [...new Set(out.filter(Boolean))];
}

async function grab(url, timeout = 20000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'image/*,*/*;q=0.8' },
    signal: AbortSignal.timeout(timeout),
    redirect: 'follow',
  });
  if (!res.ok) return null;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = EXT_BY_TYPE[type];
  if (!ext) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_BYTES || buf.length > MAX_BYTES) return null;
  return { buf, ext };
}

async function fetchCover(game, big) {
  for (const url of sourceUrls(game, big)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const got = await grab(url);
        if (got) return got;
        break; // 404/not an image: try the next source, do not retry this one
      } catch {
        if (attempt === 1) break;
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  }
  return null;
}

function findCached(dir, base) {
  for (const ext of EXTS) {
    const file = `${base}.${ext}`;
    if (fsSync.existsSync(path.join(dir, file))) return file;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Weight. A card shows its cover at 350-430 px wide, but stores serve originals:
// one itch cover can be a 2 MB PNG and the browser section alone was shipping
// 24 MB of artwork, which is most of a minute of blank tiles on a phone. Every
// cover above the limits below gets a WebP variant next to the cached original
// and the pages point at that; the original stays in the cache so the variant can
// be regenerated at another size later. Nothing is cropped and nothing is
// re-sourced: same picture, same frame, fewer bytes.
const WEBP_MAX_W = 720;
const WEBP_MAX_H = 720;
const WEBP_QUALITY = 80;
const SKIP_BYTES = 120 * 1024;
const SKIP_WIDTH = 760;
const ANIM_MAX_BYTES = 140 * 1024;
const ANIM_WIDTH = 560;

let sharpModule;
async function loadSharp() {
  if (sharpModule !== undefined) return sharpModule;
  sharpModule = await import('sharp').then((m) => m.default || m).catch(() => null);
  if (!sharpModule) {
    // The refresh container checks the code out without node_modules, so the
    // resizer can be missing on a host that never ran `npm install`. Install it
    // here once instead of shipping a heavy page; if that fails for any reason the
    // build carries on and serves the original covers exactly as before.
    try {
      const { spawnSync } = await import('node:child_process');
      console.warn('covers: resizer missing, installing sharp for this build');
      const r = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--no-save', 'sharp@^0.35.6'], {
        stdio: 'inherit',
        timeout: 240000,
      });
      if (r.status === 0) sharpModule = await import('sharp').then((m) => m.default || m).catch(() => null);
    } catch {}
    if (!sharpModule) console.warn('covers: image resizer unavailable, serving original cover files');
  }
  return sharpModule;
}

/** WebP variant for one cached cover, or null when the file is already light. */
async function optimizeCover(dir, file) {
  if (!file || /\.webp$/i.test(file)) return null;
  const base = file.replace(/\.[^.]+$/, '');
  const webp = `${base}.webp`;
  if (fsSync.existsSync(path.join(dir, webp))) return webp;
  const src = path.join(dir, file);
  let stat;
  let meta;
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    stat = await fs.stat(src);
    // A small file is already light: skip the header read so a rebuild of the
    // 4,600-cover catalogue costs one stat per cover, not a decode probe.
    if (stat.size <= SKIP_BYTES && !/\.gif$/i.test(file)) return null;
    meta = await sharp(src).metadata();
  } catch {
    return null;
  }
  const animated = (meta.pages || 1) > 1;
  const heavy = stat.size > SKIP_BYTES || (meta.width || 0) > SKIP_WIDTH;
  if (!animated && !heavy) return null;
  try {
    if (animated) {
      // Keep the motion only while it stays small enough to be worth it.
      const moving = await sharp(src, { animated: true })
        .resize({ width: ANIM_WIDTH, withoutEnlargement: true })
        .webp({ quality: 60, effort: 3 })
        .toBuffer();
      if (moving.length <= ANIM_MAX_BYTES) {
        await fs.writeFile(path.join(dir, webp), moving);
        return webp;
      }
    }
    const still = await sharp(src, { animated: false })
      .resize({ width: WEBP_MAX_W, height: WEBP_MAX_H, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY, effort: 4 })
      .toBuffer();
    if (!animated && still.length >= stat.size) return null;
    await fs.writeFile(path.join(dir, webp), still);
    return webp;
  } catch {
    return null;
  }
}


/**
 * Resolve every game's cover to a local file, downloading what is missing.
 * Mutates `game.cover` to the served path, or '' when the source has no image.
 */
export async function syncCovers(games, { dir, urlBase = '/assets/covers/', absBase = '', concurrency = 14, bigFor = () => false, log = () => {} } = {}) {
  const setCover = (g, file) => {
    g.cover = urlBase + file;
    if (absBase) g.coverAbs = absBase + file;
  };
  // Serve the light variant when one exists, the cached original otherwise.
  const use = async (g, file) => {
    const light = await optimizeCover(dir, file);
    if (light) stats.optimized += 1;
    setCover(g, light || file);
  };
  await fs.mkdir(dir, { recursive: true });
  const stats = { total: 0, cached: 0, downloaded: 0, failed: 0, missing: 0, bytes: 0, optimized: 0 };
  const queue = [];
  const seen = new Set();
  for (const g of games) {
    if (!g || seen.has(g)) continue;
    seen.add(g);
    stats.total += 1;
    if (!g.cover) {
      stats.missing += 1;
      continue;
    }
    if (!/^https?:\/\//i.test(g.cover)) {
      // Already a local path from an earlier build: keep it only if the file is there.
      const file = path.basename(g.cover);
      if (fsSync.existsSync(path.join(dir, file))) {
        stats.cached += 1;
        await use(g, file);
      } else {
        g.cover = '';
        stats.missing += 1;
      }
      continue;
    }
    queue.push(g);
  }

  let index = 0;
  let done = 0;
  const worker = async () => {
    while (index < queue.length) {
      const g = queue[index++];
      const big = bigFor(g);
      const base = coverKey(g, big);
      const hit = findCached(dir, base);
      if (hit) {
        stats.cached += 1;
        await use(g, hit);
      } else {
        const got = await fetchCover(g, big);
        if (!got) {
          stats.failed += 1;
          g.cover = '';
        } else {
          const file = `${base}.${got.ext}`;
          await fs.writeFile(path.join(dir, file), got.buf);
          stats.downloaded += 1;
          stats.bytes += got.buf.length;
          await use(g, file);
        }
      }
      done += 1;
      if (done % 250 === 0) log(`covers ${done}/${queue.length} new=${stats.downloaded} cached=${stats.cached} missing=${stats.failed}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(queue.length, 1)) }, worker));
  return stats;
}

/** Remove cached covers that the current build no longer references. */
export async function pruneCovers(dir, keep) {
  const keepSet = new Set(keep);
  let removed = 0;
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!/^(steam|gog|itch|epic|prime|publisher|riot|hoyoverse)-[0-9a-z]+-[bs]\.(jpg|png|webp|gif)$/.test(entry.name)) continue;
    if (keepSet.has(entry.name)) continue;
    await fs.rm(path.join(dir, entry.name), { force: true });
    removed += 1;
  }
  return removed;
}

// ---------------------------------------------------------------------------
// Standalone prefetch: `node scripts/covers.mjs`
// Runs the same resolver over the last build's data so the cache can be filled
// (and resumed) without a full rebuild.
if (process.argv[1] && process.argv[1].endsWith('covers.mjs')) {
  const read = async (p) => {
    try {
      return JSON.parse(await fs.readFile(p, 'utf8'));
    } catch {
      return null;
    }
  };
  const catalog = await read('docs/data/catalog.json');
  const curated = await read('docs/data/games.json');
  const catGames = (catalog?.games || []).map((g) => ({ store: g.s, cover: g.c, slug: g.g, big: false }));
  const pageSlugs = new Set(catGames.filter((g) => g.slug).map((g) => g.slug));
  const curatedGames = (curated?.games || []).map((g) => ({ store: g.store, cover: g.cover, curated: true }));
  const stats = await syncCovers([...curatedGames, ...catGames], {
    dir: path.resolve('docs/assets/covers'),
    urlBase: '/assets/covers/',
    concurrency: Number(process.env.COVER_CONCURRENCY || 14),
    bigFor: (g) => Boolean(g.curated) || (g.slug && pageSlugs.has(g.slug)),
    log: (m) => console.log(m),
  });
  console.log(JSON.stringify({ ...stats, bytes: `${(stats.bytes / 1048576).toFixed(1)} MB` }));
}
