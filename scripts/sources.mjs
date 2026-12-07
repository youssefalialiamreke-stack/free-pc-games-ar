// Official-source fetchers. No third-party aggregators, no scraping of pirates.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, { timeout = 25000, json = false, attempts = 3 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8' },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
      if (res.ok) return json ? await res.json() : await res.text();
      lastErr = new Error(`${res.status} ${url}`);
      if (res.status !== 429 && res.status < 500) throw lastErr;
    } catch (e) {
      lastErr = e;
      const m = String(e.message);
      if (m.startsWith('4') && !m.startsWith('429')) throw e;
    }
    if (i < attempts - 1) await sleep(2500 * (i + 1));
  }
  throw lastErr;
}

const stripTags = (s = '') => s.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- Epic Games
export async function epic() {
  const out = { current: [], upcoming: [], error: null };
  try {
    const url = 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en&country=US&allowCountries=US';
    const j = await get(url, { json: true });
    const els = j?.data?.Catalog?.searchStore?.elements || [];
    for (const el of els) {
      const p = el.promotions;
      if (!p) continue;
      const pick = (group) => {
        const g = (group || [])[0]?.promotionalOffers?.[0];
        if (!g) return null;
        if (g.discountSetting?.discountPercentage !== 0) return null;
        return g;
      };
      const now = pick(p.promotionalOffers);
      const soon = pick(p.upcomingPromotionalOffers);
      const img = el.keyImages || [];
      const find = (t) => img.find((i) => i.type === t)?.url;
      const cover = find('OfferImageWide') || find('DieselStoreFrontWide') || find('Thumbnail') || find('OfferImageTall') || '';
      const mapping = (el.catalogNs?.mappings || []).find((m) => m.pageType === 'productHome');
      let slug = mapping?.pageSlug || el.productSlug || el.urlSlug || el.id;
      slug = String(slug).split('/').pop();
      const price = el.price?.totalPrice;
      const base = {
        title: el.title,
        store: 'epic',
        url: `https://store.epicgames.com/p/${slug}`,
        cover,
        worth: price && Number(price.originalPrice) > 0 ? price.fmtPrice?.originalPrice || null : null,
        description: stripTags(el.description || '').slice(0, 300),
      };
      if (now) out.current.push({ ...base, startsAt: now.startDate, endsAt: now.endDate, kind: 'claim' });
      else if (soon) out.upcoming.push({ ...base, startsAt: soon.startDate, endsAt: soon.endDate, kind: 'soon' });
    }
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}

// ------------------------------------------------------- Steam free to keep
export async function steam() {
  const out = { current: [], error: null };
  try {
    const url = 'https://store.steampowered.com/search/results/?query&start=0&count=100&maxprice=free&specials=1&infinite=1&cc=us&l=english';
    const raw = await get(url);
    const j = JSON.parse(raw);
    const html = j.results_html || '';
    for (const row of html.split('<a href="').slice(1)) {
      if (!/free to keep/i.test(row)) continue;
      const appid = (row.match(/data-ds-appid="(\d+)"/) || [])[1];
      const name = stripTags((row.match(/class="title">([\s\S]*?)<\/span>/) || [])[1] || '');
      if (!appid || !name) continue;
      out.current.push({
        title: name,
        store: 'steam',
        url: `https://store.steampowered.com/app/${appid}/`,
        cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
        startsAt: null,
        endsAt: null,
        kind: 'claim',
        worth: null,
        description: '',
      });
    }
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}

// ------------------------------------------------------------- GOG giveaways
export async function gog() {
  const out = { current: [], error: null };
  try {
    for (let page = 1; page <= 3; page++) {
      const url = `https://catalog.gog.com/v1/catalog?limit=48&page=${page}&price=between:0,0&productType=in:game&countryCode=US&locale=en-US&currencyCode=USD`;
      const j = await get(url, { json: true });
      for (const p of j.products || []) {
        const base = Number(p.price?.baseMoney?.amount || 0);
        const fin = Number(p.price?.finalMoney?.amount || 0);
        if (base > 0 && fin === 0) {
          out.current.push({
            title: p.title,
            store: 'gog',
            url: p.storeLink || `https://www.gog.com/en/game/${p.slug}`,
            cover: p.coverHorizontal || p.coverVertical || '',
            startsAt: null,
            endsAt: null,
            kind: 'claim',
            worth: p.price?.base || null,
            description: '',
          });
        }
      }
      if ((j.pages || 1) <= page) break;
    }
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}

// -------------------------------------------------------- itch.io free games
export async function itch() {
  const out = { current: [], error: null };
  try {
    const html = await get('https://itch.io/games/free');
    const cells = html.split('class="game_cell has_cover').slice(1);
    for (const c of cells) {
      const url = (c.match(/class="title game_link"[^>]*href="([^"]+)"/) || c.match(/href="(https:\/\/[^"]+\.itch\.io\/[^"]+)"/) || [])[1];
      const title = stripTags((c.match(/class="title game_link"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
      const cover = (c.match(/data-lazy_src="([^"]+)"/) || c.match(/data-background_image="([^"]+)"/) || [])[1] || '';
      if (!url || !title) continue;
      if (/demo|\bprototype\b|\bbeta\b/i.test(title)) continue;
      out.current.push({
        title,
        store: 'itch',
        url,
        cover,
        startsAt: null,
        endsAt: null,
        kind: 'permanent',
        worth: null,
        description: '',
      });
      if (out.current.length >= 12) break;
    }
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}


// ------------------------------------------- GOG permanently free games
export async function gogFree() {
  const out = { current: [], error: null };
  try {
    for (let page = 1; page <= 2; page++) {
      const url = `https://catalog.gog.com/v1/catalog?limit=48&page=${page}&price=between:0,0&productType=in:game&order=desc:rating&countryCode=US&locale=en-US&currencyCode=USD`;
      const j = await get(url, { json: true });
      for (const p of j.products || []) {
        if (/demo|prototype|beta|soundtrack|artbook/i.test(p.title)) continue;
        if ((p.reviewsCount || 0) < 20) continue;
        out.current.push({
          title: p.title,
          store: 'gog',
          url: p.storeLink || `https://www.gog.com/en/game/${p.slug}`,
          cover: p.coverHorizontal || p.coverVertical || '',
          startsAt: null,
          endsAt: null,
          kind: 'permanent',
          worth: null,
          description: '',
        });
      }
      if (out.current.length >= 9) break;
    }
    out.current = out.current.slice(0, 9);
  } catch (e) {
    out.error = String(e.message || e);
  }
  return out;
}

export async function collect() {
  const [e, s, g, i, gf] = await Promise.all([epic(), steam(), gog(), itch(), gogFree()]);
  return { epic: e, steam: s, gog: g, itch: i, gogFree: gf };
}
