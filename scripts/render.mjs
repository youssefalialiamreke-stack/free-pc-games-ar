// Arabic (RTL) HTML components for the free-games site.
import { BRAND } from './brand.mjs';

export const SITE = {
  name: BRAND.name,
  tagline: 'كل الألعاب التي يمكنك الحصول عليها مجانًا، من المتاجر الرسمية.',
  origin: process.env.SITE_ORIGIN || 'https://tahmil-al3ab.pages.dev',
  base: process.env.SITE_BASE || '/',
};

export const STORES = {
  riot: { name: 'Riot Games', short: 'Riot', color: '#e5e5e8', home: 'https://www.riotgames.com/' },
  hoyoverse: { name: 'HoYoverse', short: 'HoYo', color: '#e5e5e8', home: 'https://www.hoyoverse.com/' },
  publisher: { name: 'Official site', short: 'Official', color: '#e5e5e8', home: 'https://albiononline.com/' },
  epic: { name: 'Epic Games Store', short: 'Epic', color: '#a78bfa', home: 'https://store.epicgames.com/' },
  steam: { name: 'Steam', short: 'Steam', color: '#5aa9e6', home: 'https://store.steampowered.com/' },
  gog: { name: 'GOG.com', short: 'GOG', color: '#c084fc', home: 'https://www.gog.com/' },
  itch: { name: 'itch.io', short: 'itch.io', color: '#ff7a7a', home: 'https://itch.io/' },
  prime: { name: 'Prime Gaming', short: 'Prime', color: '#38bdf8', home: 'https://gaming.amazon.com/' },
};

export const esc = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const rel = (p = '') => SITE.base + String(p).replace(/^\//, '');
export const abs = (p = '') => SITE.origin.replace(/\/$/, '') + rel(p);

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export function arDate(iso) {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Africa/Cairo' }).formatToParts(d);
  const g = (t) => Number(p.find((x) => x.type === t).value);
  return `${g('day')} ${MONTHS[g('month') - 1]} ${g('year')}`;
}

export function arDateTime(iso) {
  const d = new Date(iso);
  const t = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Cairo', numberingSystem: 'latn' }).format(d);
  return `${arDate(iso)}، ${t}`;
}

export function daysLeft(iso) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

export function deadlineText(game) {
  if (game.kind === 'permanent') return 'متاحة دائمًا';
  if (game.kind === 'soon') return `تبدأ ${arDate(game.startsAt)}`;
  if (!game.endsAt) return 'لفترة محدودة';
  const d = daysLeft(game.endsAt);
  if (d < 0) return 'انتهى العرض';
  if (d === 0) return 'ينتهي اليوم';
  if (d === 1) return 'ينتهي غدًا';
  if (d === 2) return 'ينتهي بعد يومين';
  if (d <= 10) return `ينتهي بعد ${d} أيام`;
  return `ينتهي ${arDate(game.endsAt)}`;
}

export function chipClass(game) {
  if (game.kind === 'permanent') return 'chip chip--ok';
  if (game.kind === 'soon') return 'chip chip--soon';
  const d = daysLeft(game.endsAt);
  if (d === null) return 'chip';
  if (d <= 1) return 'chip chip--hot';
  if (d <= 3) return 'chip chip--warm';
  return 'chip chip--ok';
}

export const EXT = '<svg class="ext" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17 17 7M17 7H9m8 0v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOGO = `<svg class="logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.8 3.8L12 11.9 5.2 8.1 12 4.3ZM5 9.9l6 3.4v6.4l-6-3.4V9.9Zm8 9.8v-6.4l6-3.4v6.4l-6 3.4Z" fill="currentColor"/></svg>`;

// Cloudflare Web Analytics: cookieless page views and visits. The token is a public
// client-side beacon id, safe to ship in every page.
const ANALYTICS = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "e9f333686ef146e98052f552ab65475b"}'></script>`;
const CLICKTRACK = `<script src="/assets/ev.js" defer></script>`;

export function layout({ title, description, canonical, body, jsonld = [], ogImage = '', ogType = 'website', noindex = false, language = 'ar', direction = 'rtl', english = false, langHref = '' }) {
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
  const img = ogImage || abs('assets/og.png');
  const homeHref = english ? '/en/' : '/';
  return `<!doctype html>
<html lang="${language}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${langHref ? `${english ? `<link rel="alternate" hreflang="en" href="${esc(canonical)}">` : ''}<link rel="alternate" hreflang="${english ? 'ar' : 'en'}" href="${esc(langHref)}"><link rel="alternate" hreflang="x-default" href="${esc(english ? abs('') : canonical)}">` : ''}
${noindex ? '<meta name="robots" content="noindex,follow">' : '<meta name="robots" content="index,follow,max-image-preview:large">'}
<meta name="theme-color" content="#0a0e14">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:locale" content="${english ? 'en_US' : 'ar_EG'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="${rel('assets/favicon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${rel('assets/style.css')}">
${ld}
</head>
<body>
<a class="skip" href="#main">${english ? 'Skip to content' : 'تخطَّ إلى المحتوى'}</a>
<header class="topbar">
  <div class="wrap topbar__in">
    <a class="brand" href="${homeHref}">${LOGO}<span>${esc(SITE.name)}</span></a>
    <nav class="nav" aria-label="${english ? 'Main navigation' : 'تنقل رئيسي'}">
      <a href="${homeHref}#now">${english ? 'Free now' : 'متاحة الآن'}</a>
      <a href="${english ? '/en/catalog/' : rel('catalog/')}">${english ? 'All games' : 'كل الألعاب'}</a>
      <a href="${english ? '/en/deals/' : rel('deals/')}">${english ? 'Deals' : 'العروض'}</a>
      <a href="${homeHref}#forever">${english ? 'Free forever' : 'مجانية دائمًا'}</a>
      <a href="${english ? '/en/news/' : rel('news/')}">${english ? 'Gaming news' : 'أخبار الألعاب'}</a>
      ${langHref ? `<a class="lang-switch" href="${esc(langHref)}" hreflang="${english ? 'ar' : 'en'}">${english ? 'العربية' : 'English'}</a>` : ''}
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap">
    <p class="foot__brand">${esc(SITE.name)}</p>
    <p>${english ? 'Offers are collected from official store pages only. We do not host game files or link to pirated copies.' : 'نجمع العروض من الصفحات الرسمية للمتاجر فقط: Epic Games Store، Steam، GOG، Prime Gaming، itch.io. لا نستضيف أي ملفات ولا ننشر روابط نسخ مقرصنة.'}</p>
    <p class="foot__links"><a href="${english ? '/en/#stores' : rel('guides/') }">${english ? 'Store links' : 'أدلة الاستخدام'}</a> · <a href="${english ? '/en/#about' : rel('about/')}">${english ? 'About' : 'عن الموقع'}</a> · <a href="${rel('sitemap.xml')}">${english ? 'Sitemap' : 'خريطة الموقع'}</a></p>
    <p class="foot__legal">${english ? 'Independent site, not affiliated with the stores listed. Store names and marks belong to their owners.' : 'هذا الموقع مستقل وغير تابع لأي من المتاجر المذكورة. أسماء المتاجر وعلاماتها ملك لأصحابها.'}</p>
  </div>
</footer>
${ANALYTICS}
${CLICKTRACK}
</body>
</html>`;
}

export function card(g, depth = 0, english = false) {
  const s = STORES[g.store];
  const pageHref = g.f2p ? g.url : (english ? (depth ? `../${g.slug}/` : `/en/${g.page}`) : (depth ? `../${g.slug}/` : g.page));
  const label = g.f2p ? (english ? 'Free to play' : 'مجاني للعب') : (english ? ({claim: g.endsAt ? 'Limited-time offer' : 'Free to claim', soon: 'Coming soon', permanent: 'Free forever'}[g.kind] || 'Free game') : deadlineText(g));
  const sizeMb = g.sizeBytes ? Math.round(Number(g.sizeBytes) / 1048576) : (g.size ? Number(String(g.size).match(/[\d.]+/)?.[0] || 0) * (String(g.size).toLowerCase().includes('gb') ? 1024 : 1) : 0);
  const searchable = [g.title, g.summary, g.description, ...(g.genres || []), g.store].filter(Boolean).join(' ').toLowerCase();
  return `<article class="card" data-game-card data-search="${esc(searchable)}" data-game-store="${esc(g.store)}" data-mode="${esc(g.mode || 'unknown')}" data-genres="${esc((g.genres || []).join('|'))}" data-size-mb="${sizeMb}" data-rating="${Number(g.rating || 0)}" data-popularity="${Number(g.popularity || g.ratingCount || 0)}">
  <a class="card__media" href="${esc(pageHref)}" tabindex="-1" aria-hidden="true">
    ${g.cover ? `<img src="${esc(g.cover)}" alt="" loading="lazy" width="640" height="360" referrerpolicy="no-referrer" onerror="this.style.display='none';this.parentElement.classList.add('placeholder')">` : `<span class="game-placeholder">${esc(s.short)}</span>`}
    <span class="store" style="--c:${s.color}">${esc(s.short)}</span>
  </a>
  <div class="card__body">
    <h3 class="card__title"><a href="${esc(pageHref)}">${esc(g.title)}</a></h3>
    <p class="card__meta"><span class="${chipClass(g)}">${esc(label)}</span>${g.worth ? `<span class="worth"><span>${english ? 'Worth' : 'قيمتها'}</span><del><bdi dir="ltr">${esc(g.worth)}</bdi></del><span>${english ? 'Free now' : 'الآن مجانًا'}</span></span>` : ''}</p>
    <a class="btn" href="${esc(g.url)}" rel="noopener" target="_blank">${g.f2p ? (english ? g.storeName : (g.storeNameAr || g.storeName)) : (english ? (g.kind === 'soon' ? 'Official page' : 'Get it free') : (g.kind === 'soon' ? 'الصفحة الرسمية' : 'احصل عليها'))}<span class="sr">${english ? ' on ' : ' على '}${esc(s.name)}</span>${EXT}</a>
  </div>
</article>`;
}

export function section({ id, title, sub, games, note, shelf = false, english = false }) {
  const cards = games.map(g => card(g, id === 'now' ? 0 : 0, english)).join('\n');
  const emptyText = english ? 'No current offers of this type. The page updates automatically, so check back soon.' : 'لا توجد عروض نشطة من هذا النوع الآن. تُحدَّث الصفحة تلقائيًا، فارجع قريبًا.';
  return `<section class="sec" id="${id}">
  <div class="wrap">
    <div class="sec__head">
      <h2>${esc(title)}</h2>
      ${sub ? `<p class="sec__sub">${esc(sub)}</p>` : ''}
    </div>
    ${games.length ? `<div class="${shelf ? 'grid shelf' : games.length === 1 ? 'grid grid--one' : games.length === 2 ? 'grid grid--two' : 'grid'}">${cards}</div>` : `<p class="empty">${emptyText}</p>`}
    ${note ? `<p class="note">${note}</p>` : ''}
  </div>
</section>`;
}
