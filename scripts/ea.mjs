// EA free-to-play titles, verified against the store itself.
//
// The site's promise is «مجاني», so an EA title is only ever listed after Steam's
// public appdetails endpoint says it is a game AND is_free, with Electronic Arts as
// the publisher. A paid EA game (Battlefield 6, for example) is rejected here even
// if a store search happens to surface it.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// EA's PC catalogue that is genuinely free to play. Each one is still verified live
// on every build; this list only says what to check.
export const EA_FREE_APPIDS = [
  1172470, // Apex Legends
  1222670, // The Sims 4
  1286830, // STAR WARS: The Old Republic
  3028330, // Battlefield REDSEC
  3106530, // Command & Conquer: Tiberium Alliances
  3354750, // skate.
];

const JUNK = /\b(demo|soundtrack|artbook|wallpaper|dedicated server|playtest|beta|sdk|friend'?s pass|character creator|cosmetic)\b/i;

async function appdetails(appid) {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=en`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      const entry = json && json[String(appid)];
      return entry && entry.success ? entry.data : null;
    } catch {
      await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  return null;
}

const isEaFree = (data) =>
  Boolean(
    data &&
      data.type === 'game' &&
      data.is_free === true &&
      !(data.price_overview && Number(data.price_overview.final) > 0) &&
      (data.publishers || []).some((p) => /electronic arts/i.test(p)) &&
      data.name &&
      !JUNK.test(data.name),
  );

/**
 * Returns the EA free games that verified right now.
 * A title whose lookup fails keeps its last verified entry (never an unverified one).
 */
export async function eaFreeGames({ previous = [] } = {}) {
  const prev = new Map((previous || []).map((g) => [String(g.appid), g]));
  const games = [];
  const rejected = [];
  const errors = [];
  for (const appid of EA_FREE_APPIDS) {
    const data = await appdetails(appid);
    if (!data) {
      const kept = prev.get(String(appid));
      if (kept) games.push({ ...kept, stale: true });
      else errors.push(String(appid));
      continue;
    }
    if (!isEaFree(data)) {
      rejected.push({ appid: String(appid), title: data.name || '', why: data.is_free ? `type=${data.type}` : 'paid' });
      continue;
    }
    const year = Number(((data.release_date || {}).date || '').match(/(19|20)\d{2}/)?.[0]) || 0;
    games.push({
      title: String(data.name).replace(/[™®]/g, '').trim(),
      appid: String(appid),
      store: 'steam',
      url: `https://store.steampowered.com/app/${appid}/`,
      cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
      developer: (data.developers || [])[0] || '',
      publisher: 'Electronic Arts',
      released: (data.release_date || {}).date || '',
      year,
      kind: 'permanent',
      ea: true,
    });
  }
  return { games, rejected, errors, verifiedAt: new Date().toISOString() };
}
