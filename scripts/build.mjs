import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { collect } from './sources.mjs';
import { enrichGames, fetchDeals, fetchFreeHubs, fetchNews } from './enrich.mjs';
import { BRAND, editorialFor, arGenre } from './editorial.mjs';
import { EN } from './editorial-en.mjs';
import { SITE, STORES, esc, abs, rel, EXT, arDate, arDateTime, deadlineText, chipClass, layout, card, section } from './render.mjs';
import { collectCatalog, usdEgpRate } from './catalog.mjs';
import { syncCovers, pruneCovers } from './covers.mjs';
import { eaFreeGames } from './ea.mjs';
import { fetchBrowserGames } from './browser.mjs';

// How many catalogue games get their own page (two files each: Arabic + English).
const CATALOG_PAGES = Number(process.env.CATALOG_PAGES || 1200);
const REVIEW_AR = {
  'Overwhelmingly Positive': 'إيجابية ساحقة',
  'Very Positive': 'إيجابية جدًا',
  'Positive': 'إيجابية',
  'Mostly Positive': 'إيجابية في الأغلب',
  'Mixed': 'متباينة',
  'Mostly Negative': 'سلبية في الأغلب',
  'Negative': 'سلبية',
  'Very Negative': 'سلبية جدًا',
  'Overwhelmingly Negative': 'سلبية ساحقة',
};


// Arabic search copy. The three phrases the site should answer for are placed where they
// count: title, description, H1, intro paragraph, and the catalog title. English pages
// keep their own copy and are untouched.
const SEO_AR = {
  title: 'تحميل العاب مجانية كمبيوتر — Gamaris',
  description: 'تحميل العاب كمبيوتر مجانية من المتاجر الرسمية: Epic Games Store وSteam وGOG وitch.io. صفحة عربية لكل لعبة بوصف ومتطلبات تشغيل ورابط تحميل مباشر، وبدون تسجيل.',
  h1: 'تحميل العاب مجانية كمبيوتر',
  intro: 'هنا كل العاب كمبيوتر مجاني من المتاجر الرسمية: تفتح صفحة العرض الرسمية، وتقرأ وصف عربي ومتطلبات التشغيل قبل التحميل. الصفحة تتحدث تلقائيًا كل 6 ساعات.',
  catalogTitle: 'تحميل العاب كمبيوتر مجانية — كل الألعاب',
};

const OUT = path.resolve('docs');
const NOW = new Date();

const slugify = (s) => {
  const a = String(s).toLowerCase().normalize('NFKD').replace(/[^\x00-\x7F]/g, ' ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return a || 'g' + crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);
};

const STEPS = {
  epic: ['افتح رابط اللعبة على Epic Games Store من الزر أعلاه.', 'سجّل الدخول بحساب Epic المجاني، أو أنشئ حسابًا إن لم يكن لديك.', 'اضغط زر «Get» ثم أكّد الطلب.', 'تبقى اللعبة في مكتبتك للأبد بعد إضافتها، حتى بعد انتهاء العرض.'],
  steam: ['افتح صفحة اللعبة على Steam.', 'سجّل الدخول إلى حساب Steam في المتصفح.', 'اضغط «Add to Account» (أضف إلى حسابي) خلال فترة العرض.', 'بعد الإضافة تبقى اللعبة في مكتبتك، ويمكنك تثبيتها في أي وقت.'],
  gog: ['افتح صفحة العرض على GOG.', 'سجّل الدخول إلى حساب GOG المجاني.', 'اضغط زر الاستحواذ المجاني وأكّد.', 'تُضاف اللعبة إلى مكتبتك وتبقى فيها.'],
  itch: ['افتح صفحة اللعبة على itch.io.', 'اضغط «Download» أو «Download Now».', 'بعض الألعاب تطلب تبرعًا اختياريًا، ويمكنك اختيار التحميل المجاني مباشرة.', 'اللعبة مجانية بشكل دائم وليست عرضًا مؤقتًا.'],
  prime: ['سجّل الدخول إلى حساب أمازون المرتبط باشتراك Prime.', 'افتح صفحة Prime Gaming الرسمية.', 'اضغط «Claim» على كل لعبة تريدها، وستظهر في مكتبتك.'],
};

function gamePage(g, related, english = false) {
  const s = STORES[g.store];
  const story = editorialFor(g);
  const summary = english ? (EN[g.title] || 'Check the publisher’s official store page for a verified description and system requirements.') : story.summary;
  const siteName = BRAND.name;
  const title = `${g.title} — ${siteName}`;
  const desc = english ? `${g.title}: ${summary}` : BRAND.tagline;
  const screenshots = (g.screenshots || []).slice(0, 3);
  const synopsis = summary;
  const genreEnglish = {'ألغاز ومغامرات':'Puzzle & adventure','أكشن وقصة':'Action & story','رواية مرئية':'Visual novel','منصات وألغاز':'Platformer & puzzle','كوميديا ورواية مرئية':'Comedy & visual novel','رواية مرئية ورعب نفسي':'Visual novel & psychological horror','ملاكمة وقتال':'Boxing & fighting','مغامرة وحكاية':'Adventure & story','محاكاة ورعب':'Simulation & horror','استكشاف وألغاز':'Exploration & puzzle','رعب ورواية مرئية':'Horror visual novel','رواية مرئية ورومانسية':'Romance visual novel','كوميديا ومحاكاة':'Comedy & simulation','تصويب ورعب':'Shooter & horror','منصات واستكشاف':'Platformer & exploration','مغامرة ورعب':'Adventure & horror','تصويب وخيال علمي':'Sci-fi shooter','أكشن ومنصات':'Action platformer','مغامرة وأدوار':'Adventure & RPG','تصويب وبقاء':'Shooter & survival','مغامرة ورواية مرئية':'Adventure & visual novel'};
  const genreValue = english ? (genreEnglish[story.genre] || 'Not listed by the store') : ((g.genres || []).map(arGenre).filter(Boolean).join('، ') || story.genre);
  const systemFacts = [
      [english ? 'Overview' : 'نبذة', synopsis],
    [english ? 'Operating system' : 'نظام التشغيل', (g.platforms || []).join(english ? ', ' : '، ') || (english ? 'Not listed by the store' : 'غير مذكور في صفحة المتجر')],
    [english ? 'Download size' : 'حجم التنزيل', g.size || (english ? 'Not listed by the store' : 'غير مذكور في صفحة المتجر')],
    [english ? 'Genre' : 'التصنيف', genreValue],
    [english ? 'Play mode' : 'اللعب', g.mode === 'offline' ? (english ? 'Offline' : 'دون اتصال') : g.mode === 'online' ? (english ? 'Online' : 'عبر الإنترنت') : g.mode === 'both' ? (english ? 'Single-player and multiplayer' : 'فردي وجماعي') : (english ? 'Not specified by the store' : 'لم يوضح المتجر نمط اللعب')],
    ...(g.rating != null ? [[english ? 'Store rating' : 'تقييم المتجر', english ? `${Number(g.rating).toFixed(1)} out of 5 (${Number(g.ratingCount || 0).toLocaleString('en-US')} reviews)` : `${Number(g.rating).toFixed(1)} من 5 (${Number(g.ratingCount || 0).toLocaleString('ar-EG')} تقييم)`]] : []),
  ];
  const photos = screenshots.length ? `<section class="sec screenshots" aria-label="${english ? 'Screenshots' : 'صور اللعبة'}"><div class="sec__head"><h2>${english ? 'Screenshots' : 'لقطات من اللعبة'}</h2><p class="sec__sub">${english ? 'Images from the official store page, loaded as you scroll.' : 'صور من صفحة المتجر الرسمية، تُحمّل عند الاقتراب منها.'}</p></div><div class="shot-grid">${screenshots.map((src,i)=>`<a class="shot" href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${english ? `Screenshot ${i+1} of` : `لقطة ${i+1} من`} ${esc(g.title)}" loading="lazy" decoding="async" width="800" height="450"></a>`).join('')}</div></section>` : '';
  const fullDescription = `${summary} ${g.descriptionSource || ''}`.trim();
  const body = `
<div class="wrap">
  <nav class="crumbs" aria-label="${english ? 'Breadcrumb' : 'مسار التنقل'}"><a href="${english ? '../' : rel('', 1)}">${english ? 'Home' : 'الرئيسية'}</a> › <span>${esc(g.title)}</span></nav>
  <section class="gp">
    <div class="gp__cover"><img src="${esc(g.cover)}" alt="${english ? 'Cover art for ' : 'غلاف '}${esc(g.title)}" width="960" height="540" decoding="async" fetchpriority="high" referrerpolicy="no-referrer"></div>
    <div class="gp__content">
      <p class="eyebrow">${esc(s.name)} · ${esc(english ? (g.kind === 'permanent' ? 'Free forever' : g.kind === 'soon' ? 'Coming soon' : 'Limited-time offer') : deadlineText(g))}</p>
      <h1>${esc(g.title)}</h1>
    <p class="game-summary">${esc(fullDescription)}</p>
      ${g.store === 'itch' && g.title === 'The Freak Circus' ? (english ? '<p class="age-warning">Adults only (18+), with horror, violence and sensitive themes. Read the developer’s content warnings.</p>' : '<p class="age-warning">محتوى للبالغين 18+، مع رعب وعنف وموضوعات حساسة. راجع تحذيرات المطور.</p>') : ''}
      <div class="cta"><a class="btn" href="${esc(g.url)}" rel="noopener" target="_blank">${english ? (g.kind === 'soon' ? 'Open official store page' : 'Get it from the official store') : (g.kind === 'soon' ? 'افتح صفحة المتجر الرسمية' : 'احصل على اللعبة من المتجر الرسمي')} ${EXT}</a></div>
    </div>
  </section>
  ${photos}
  <section class="sec"><div class="sec__head"><h2>${english ? 'Game information' : 'معلومات اللعبة'}</h2><p class="sec__sub">${english ? 'Store-listed technical details. Anything not shown is left unspecified.' : 'التفاصيل التقنية من المتجر؛ أي معلومة غير معروضة موضحة بدل تقديرها.'}</p></div><ul class="facts facts--grid">${systemFacts.map(([k,v])=>`<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul></section>
  ${g.requirements ? `<section class="sec"><div class="sec__head"><h2>${english ? 'System requirements' : 'متطلبات التشغيل'}</h2></div><div class="requirements">${esc(g.requirements)}</div></section>` : ''}
  ${related.length ? `<section class="sec"><div class="sec__head"><h2>${english ? 'More free games' : 'ألعاب مجانية أخرى'}</h2></div><div class="grid">${related.map(x => card(x, 1, english)).join('\n')}</div></section>` : ''}
</div>`;
  const canonical = SITE.origin ? `${SITE.origin.replace(/\/$/, '')}/${english ? 'en/' : ''}game/${g.slug}/` : rel('', 1);
  return layout({ title, description: desc, canonical, body, ogImage: g.coverAbs || g.cover, ogType: 'article', depth: 1, language: english ? 'en' : 'ar', direction: english ? 'ltr' : 'rtl', english, langHref: english ? abs(`game/${g.slug}/`) : abs(`en/game/${g.slug}/`) });
}

const GUIDES = [
  {
    slug: 'epic-free-games',
    title: 'كيف تحصل على ألعاب Epic Games Store المجانية كل أسبوع',
    desc: 'شرح عملي لمواعيد ألعاب Epic المجانية وكيف تضيفها إلى مكتبتك بشكل صحيح قبل انتهاء العرض.',
    h1: 'ألعاب Epic المجانية كل أسبوع: الدليل الكامل',
    html: `
<p>متجر Epic Games Store يمنح لعبة أو أكثر مجانًا كل أسبوع، ولمن يضيفها في وقتها تبقى في مكتبته بشكل دائم. العرض يتغير يوم الخميس، ويستمر أسبوعًا واحدًا.</p>
<h2>متى تُحدَّث الألعاب؟</h2>
<p>التحديث يحدث كل يوم خميس الساعة 16:00 بالتوقيت العالمي (UTC)، أي الساعة 6 مساءً بتوقيت القاهرة في الشتاء و7 مساءً في الصيف. في اللحظة نفسها ينتهي عرض الأسبوع السابق ويبدأ العرض الجديد.</p>
<h2>خطوات الحصول على اللعبة</h2>
<ol>
<li>افتح صفحة اللعبة من قائمتنا، أو من متجر Epic مباشرة.</li>
<li>سجّل الدخول بحساب Epic مجاني.</li>
<li>اضغط زر «Get» ثم أكّد الطلب. لا حاجة لبطاقة بنكية ولا لتحميل اللعبة في تلك اللحظة.</li>
<li>تأكد أن الطلب اكتمل وظهرت اللعبة في صفحة «المكتبة».</li>
</ol>
<h2>أخطاء شائعة</h2>
<ul>
<li>إضافة اللعبة إلى «قائمة الرغبات» بدلًا من شرائها مجانًا. قائمة الرغبات لا تحفظ لك العرض.</li>
<li>الانتظار حتى آخر ساعة: صفحة المتجر تزدحم وقت التحديث وقد يفشل الطلب.</li>
<li>الاعتماد على تطبيق الهاتف فقط: بعض العروض لا تظهر فيه بنفس الشكل، واستخدام المتصفح أضمن.</li>
</ul>
<h2>هل تحتاج اشتراكًا؟</h2>
<p>لا. الألعاب الأسبوعية المجانية متاحة لأي حساب Epic مجاني، دون اشتراك مدفوع.</p>
<p>تابع <a href="../../">قائمة الألعاب المتاحة الآن</a> لمعرفة العرض الحالي وموعده بالضبط.</p>`,
  },
  {
    slug: 'steam-free-to-keep',
    title: 'Free to Keep على Steam: الفرق بينها وبين Free Weekend',
    desc: 'ما معنى Free to Keep في متجر Steam، وكيف تفرّق بينها وبين عطلة نهاية الأسبوع المجانية، وكيف تحتفظ باللعبة.',
    h1: 'Free to Keep وFree Weekend: ما الفرق؟',
    html: `
<p>على Steam تظهر أحيانًا ألعاب بسعر صفر، لكن ليست كلها بالمعنى نفسه. الفرق مهم لأن أحد النوعين يمنحك اللعبة للأبد والآخر لا.</p>
<h2>Free to Keep</h2>
<p>عرض مؤقت يمنحك اللعبة مجانًا بشكل دائم. تضغط «Add to Account» خلال فترة العرض، فتصبح اللعبة ملكك وتبقى في مكتبتك بعد انتهائه.</p>
<h2>Free Weekend</h2>
<p>عطلة نهاية أسبوع يمكنك فيها لعب اللعبة مجانًا فقط. بعد انتهاء المدة تتوقف عن اللعب إلا إذا اشتريتها. إضافتها إلى المكتبة أثناء العطلة لا تحفظها لك.</p>
<h2>كيف تعرف النوع؟</h2>
<ul>
<li>اقرأ شريط العرض أعلى صفحة اللعبة: «Free to Keep» أو «Free Weekend».</li>
<li>إذا كان زر الشراء يقول «Add to Account» فالعرض غالبًا للاحتفاظ، وإذا كان «Play Game» فالأرجح أنه لعب مؤقت.</li>
<li>راجع تاريخ الانتهاء المكتوب على الصفحة قبل أن تعتمد على العرض.</li>
</ul>
<h2>هل تحتاج إلى تثبيت اللعبة؟</h2>
<p>لا. الإضافة إلى الحساب تكفي للاحتفاظ بها، ويمكنك تثبيتها لاحقًا وقتما تريد.</p>
<p>قائمتنا تعرض فقط عروض Free to Keep التي نتحقق منها من متجر Steam الرسمي، وتستبعد Free Weekend.</p>`,
  },
  {
    slug: 'prime-gaming',
    title: 'ألعاب Prime Gaming: كيف تحصل عليها وتضيفها إلى مكتبتك',
    desc: 'دليل مختصر لألعاب أمازون Prime Gaming المجانية: من يحق له الحصول عليها، وكيف تُطالب بها، وأين تجد الأكواد.',
    h1: 'ألعاب Prime Gaming: الدليل المختصر',
    html: `
<p>Prime Gaming جزء من اشتراك أمازون Prime، ويمنح المشتركين ألعابًا ومحتوى داخل الألعاب مجانًا كل شهر. تختلف طريقة الاستلام حسب نوع اللعبة.</p>
<h2>من يحق له الحصول عليها؟</h2>
<p>أي حساب أمازون نشط عليه اشتراك Prime. بعض الدول لا يتوفر فيها الاشتراك، وفي هذه الحالة لن تظهر لك العروض.</p>
<h2>خطوات المطالبة</h2>
<ol>
<li>سجّل الدخول إلى حساب أمازون المرتبط بـ Prime.</li>
<li>افتح صفحة Prime Gaming الرسمية واختر قسم المطالبات (Claims).</li>
<li>اضغط «Claim» على اللعبة. تُضاف مباشرة إلى مكتبتك في المتجر المرتبط، أو تحصل على كود.</li>
<li>لو حصلت على كود، افتح المتجر المذكور (GOG أو Epic مثلًا) واستبدله قبل انتهاء صلاحيته.</li>
</ol>
<h2>ملاحظات مهمة</h2>
<ul>
<li>كل عرض له تاريخ انتهاء، وبعض الأكواد تنتهي صلاحيتها بعد أسابيع من المطالبة.</li>
<li>الألعاب التي تُطالب بها تبقى لك حتى لو ألغيت الاشتراك لاحقًا.</li>
<li>الموقع الرسمي يحتاج تسجيل دخول، لذلك لا نعرض قائمة ألعاب Prime في صفحاتنا، ونكتفي برابط الصفحة الرسمية.</li>
</ul>`,
  },
];

function guidePage(g, list) {
  const body = `<div class="wrap"><nav class="crumbs" aria-label="مسار التنقل"><a href="${rel('')}">الرئيسية</a> › <a href="${rel('guides/')}">أدلة</a> › <span>${esc(g.h1)}</span></nav>
  <article class="prose" style="padding:18px 0 10px">
    <h1 style="font-size:clamp(1.5rem,5.6vw,2.1rem);line-height:1.32">${esc(g.h1)}</h1>
    ${g.html}
    <h2>أدلة أخرى</h2>
    <ul>${list.filter((x) => x.slug !== g.slug).map((x) => `<li><a href="${rel(`guides/${x.slug}/`)}">${esc(x.title)}</a></li>`).join('')}</ul>
  </article></div>`;
  return layout({
    title: `${g.title} | ${SITE.name}`,
    description: g.desc,
    canonical: abs(`guides/${g.slug}/`),
    body,
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'Article', headline: g.title, inLanguage: 'ar',
      description: g.desc, mainEntityOfPage: abs(`guides/${g.slug}/`),
      author: { '@type': 'Organization', name: SITE.name }, datePublished: '2026-12-07', dateModified: NOW.toISOString().slice(0, 10),
    }],
  });
}

const FREE_TO_PLAY = [
  {title:'eFootball',store:'steam',url:'https://store.steampowered.com/app/1665460/eFootball/',platform:'PC'},
  {title:'Fortnite',store:'epic',url:'https://store.epicgames.com/en-US/p/fortnite',platform:'PC'},
  {title:'Counter-Strike 2',store:'steam',url:'https://store.steampowered.com/app/730/CounterStrike_2/',platform:'PC'},
  {title:'VALORANT',store:'riot',url:'https://playvalorant.com/en-us/download/',platform:'PC'},
  {title:'League of Legends',store:'riot',url:'https://www.leagueoflegends.com/en-us/download/',platform:'PC'},
  {title:'Apex Legends',store:'steam',url:'https://store.steampowered.com/app/1172470/Apex_Legends/',platform:'PC'},
  {title:'Warframe',store:'steam',url:'https://store.steampowered.com/app/230410/Warframe/',platform:'PC'},
  {title:'Destiny 2',store:'steam',url:'https://store.steampowered.com/app/1085660/Destiny_2/',platform:'PC'},
  {title:'Rocket League',store:'epic',url:'https://store.epicgames.com/en-US/p/rocket-league',platform:'PC'},
  {title:'Genshin Impact',store:'hoyoverse',url:'https://genshin.hoyoverse.com/pc-launcher/',platform:'PC'},
  {title:'PUBG: BATTLEGROUNDS',store:'steam',url:'https://store.steampowered.com/app/578080/PUBG_BATTLEGROUNDS/',platform:'PC'},
  {title:'Overwatch 2',store:'steam',url:'https://store.steampowered.com/app/2357570/Overwatch/',platform:'PC'},
  {title:'Call of Duty: Warzone',store:'steam',url:'https://store.steampowered.com/app/1962663/Call_of_Duty_Warzone/',platform:'PC'},
  {title:'Fall Guys',store:'epic',url:'https://store.epicgames.com/en-US/p/fall-guys',platform:'PC'},
  {title:'Path of Exile',store:'steam',url:'https://store.steampowered.com/app/238960/Path_of_Exile/',platform:'PC'},
  {title:'Albion Online',store:'publisher',url:'https://albiononline.com/download',platform:'PC'},
  {title:'Dota 2',store:'steam',url:'https://store.steampowered.com/app/570/Dota_2/',platform:'PC'},
  {title:'Team Fortress 2',store:'steam',url:'https://store.steampowered.com/app/440/Team_Fortress_2/',platform:'PC'},
  {title:'Honkai: Star Rail',store:'hoyoverse',url:'https://hsr.hoyoverse.com/en-us/download',platform:'PC'},
  {title:'Marvel Rivals',store:'steam',url:'https://store.steampowered.com/app/2767030/Marvel_Rivals/',platform:'PC'},
];
const F2P_STORE={steam:'Steam',epic:'Epic Games Store',riot:'Riot Games',hoyoverse:'HoYoverse',publisher:'Official site'};
const F2P_COVERS={'eFootball':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1665460/header.jpg','Fortnite':'https://cdn2.unrealengine.com/16br-social-keyart-newsheader-1920x1080-7e1b15ead3d9.jpg','Counter-Strike 2':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/header.jpg','VALORANT':'https://cmsassets.rgpub.io/sanity/images/dsfx7636/news_live/77689751053a9cc507696fce850e345776667f0e-2560x1440.jpg?accountingTag=VAL&w=900','League of Legends':'https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/565197caf987af4e4da307df6e2b235a28714736-837x469.jpg?accountingTag=LoL&w=900','Apex Legends':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1172470/header.jpg','Warframe':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/230410/header.jpg','Destiny 2':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1085660/header.jpg','Genshin Impact':'https://upload-static.hoyoverse.com/hk4e/upload/fb/common.jpg','Rocket League':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/252950/3abd9ab079c8896a4762dbe34a853d89b7f704df/header_alt_assets_17.jpg?t=1791210513','Fall Guys':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1097150/header.jpg?t=1698763175','Albion Online':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/761890/ff6acbb6e6a1d9c3a64a297dc3f772bc5481835d/header.jpg?t=1788194761','PUBG: BATTLEGROUNDS':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/578080/header.jpg','Overwatch 2':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2357570/header.jpg','Call of Duty: Warzone':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1962663/header.jpg','Path of Exile':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/238960/header.jpg','Dota 2':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/570/header.jpg','Team Fortress 2':'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/440/header.jpg',};
const F2P_STORE_AR={steam:'Steam',epic:'Epic Games Store',riot:'Riot Games',hoyoverse:'HoYoverse',publisher:'الموقع الرسمي'};

// ---------------------------------------------------------------- bulk catalogue
// Games read from the stores' own free listings. They get a light page built from
// store-listed facts only: no invented description, no invented requirements.

function reviewChip(g, english = false) {
  if (!g.reviewPercent) return '';
  const label = english ? (g.reviewLabel || 'Reviews') : (REVIEW_AR[g.reviewLabel] || 'تقييم المستخدمين');
  return `<span class="chip chip--ok">${esc(label)} · ${Number(g.reviewPercent).toLocaleString(english ? 'en-US' : 'ar-EG')}٪</span>`;
}

// ------------------------------------------------------------ browser games
// A directory of free games that run in the browser with no download. Every card opens
// the game on the developer's own itch.io page, which is where it plays. Nothing is
// rehosted and no embed endpoint is scraped.
function browserCard(g, english = false) {
  const dev = g.developer || 'itch.io';
  return `<article class="card browser-card">
  <div class="card__media browser-card__media${g.cover ? '' : ' placeholder'}">${g.cover ? `<img src="${esc(g.cover)}" alt="" loading="lazy" width="640" height="360" referrerpolicy="no-referrer" onerror="this.style.display='none';this.parentElement.classList.add('placeholder')">` : `<span class="game-placeholder">${esc(g.title)}</span>`}<span class="store" style="--c:#ff7a7a">itch.io</span></div>
  <div class="card__body">
    <h3 class="card__title"><a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.title)}</a></h3>
    <p class="card__meta"><span class="chip">${esc(dev)}</span><span class="cat-year">itch.io</span></p>
    <a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">${english ? 'Play on itch.io' : 'العب على itch.io'} ${EXT}</a>
  </div>
</article>`;
}

function browserPage(games, english = false) {
  // A one-card 'close to what you asked for' row would read as thin, so it only appears
  // when the list really has a group in that genre; otherwise the section stays one grid.
  const near = games.filter((g) => g.near).length >= 3 ? games.filter((g) => g.near) : [];
  const rest = games.filter((g) => !near.includes(g));
  const n = Number(games.length).toLocaleString(english ? 'en-US' : 'ar-EG');
  const head = `<div class="sec__head"><h1>${english ? 'Browser games' : 'ألعاب المتصفح'}</h1><p class="sec__sub">${english ? `${n} free games that run in a browser with no download. Each one opens on the developer's own itch.io page, which is where it plays. We do not host or re-publish any game.` : `${n} لعبة مجانية بتشتغل في المتصفح من غير تحميل. كل لعبة بتفتح على صفحة مطورها على itch.io، وهناك بتشتغل في المتصفح. إحنا مش بنستضيف الألعاب ولا بنعيد نشرها.`}</p></div>`;
  const note = `<p class="note">${english ? 'Games here are published free on itch.io by their developers. The play button opens the original page, where the game runs and the developer keeps the credit.' : 'الألعاب هنا منشورة مجانًا على itch.io من مطوريها. زر اللعب بيفتح الصفحة الأصلية، وهناك بتشتغل اللعبة ويفضل الفضل لمطورها.'}</p>`;
  const nearBlock = near.length ? `<section class="sec browser-group"><div class="wrap"><div class="sec__head"><h2>${english ? 'Close to what you asked for' : 'قريب من اللي طلبته'}</h2><p class="sec__sub">${english ? 'Driving, racing, open-world, action and sandbox games from the list.' : 'عربيات وسواقة وعالم مفتوح وأكشن وساندبوكس من القائمة.'}</p></div><div class="grid">${near.map((g) => browserCard(g, english)).join('')}</div></div></section>` : '';
  const restBlock = rest.length ? `<section class="sec browser-group"><div class="wrap"><div class="sec__head"><h2>${english ? 'All browser games' : 'كل ألعاب المتصفح'}</h2></div><div class="grid">${rest.map((g) => browserCard(g, english)).join('')}</div></div></section>` : '';
  const body = `<div class="wrap"><nav class="crumbs" aria-label="${english ? 'Breadcrumb' : 'مسار التنقل'}"><a href="${english ? '../' : rel('')}">${english ? 'Home' : 'الرئيسية'}</a> › <span>${english ? 'Browser games' : 'ألعاب المتصفح'}</span></nav>${head}${note}</div>${nearBlock}${restBlock}`;
  return layout({
    title: `${english ? 'Browser games' : 'ألعاب المتصفح'} — ${BRAND.name}`,
    description: english
      ? 'Free games that run in the browser with no download, each opening on the developer’s own itch.io page.'
      : 'ألعاب مجانية بتشتغل في المتصفح من غير تحميل، كل لعبة بتفتح على صفحة مطورها على itch.io.',
    canonical: abs(english ? 'en/browser/' : 'browser/'),
    body,
    language: english ? 'en' : 'ar',
    direction: english ? 'ltr' : 'rtl',
    english,
    langHref: abs(english ? 'browser/' : 'en/browser/'),
  });
}

function eaCard(g, english = false) {
  const title = esc(g.title);
  return `<article class="cat-card cat-card--ea">
  <a class="cat-card__media" href="${esc(g.url)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">
    <span class="deal-art"><span class="deal-art__mark">EA</span><span class="deal-art__title">${title}</span></span>${g.cover ? `<img src="${esc(g.cover)}" alt="" loading="lazy" width="460" height="215" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    <span class="store" style="--c:#e5e5e8">EA</span>
  </a>
  <div class="card__body">
    <h3 class="card__title"><a href="${esc(g.url)}" target="_blank" rel="noopener">${title}</a></h3>
    <p class="card__meta"><span class="chip chip--ea">EA</span><span class="chip chip--ok">${english ? 'Free' : 'مجاني'}</span>${g.year ? `<span class="cat-year">${english ? g.year : Number(g.year).toLocaleString('ar-EG', { useGrouping: false })}</span>` : ''}</p>
    <a class="btn btn--ghost" href="${esc(g.url)}" target="_blank" rel="noopener">${english ? 'Official store page' : 'صفحة المتجر الرسمية'} ${EXT}</a>
  </div>
</article>`;
}

function bulkCard(g, { href = '', english = false } = {}) {
  const s = STORES[g.store] || { short: g.store, color: '#777', name: g.store };
  const link = href || g.url;
  const target = href ? '' : ' target="_blank" rel="noopener"';
  const media = g.cover
    ? `<img src="${esc(g.cover)}" alt="" loading="lazy" width="460" height="215" referrerpolicy="no-referrer" onerror="this.remove()">`
    : '';
  return `<article class="cat-card">
  <a class="cat-card__media" href="${esc(link)}"${target} tabindex="-1" aria-hidden="true">
    <span class="deal-art"><span class="deal-art__mark">${esc(s.short)}</span><span class="deal-art__title">${esc(g.title)}</span></span>${media}
    <span class="store" style="--c:${s.color}">${esc(s.short)}</span>
  </a>
  <div class="card__body">
    <h3 class="card__title"><a href="${esc(link)}"${target}>${esc(g.title)}</a></h3>
    <p class="card__meta">${reviewChip(g, english)}${g.year ? `<span class="cat-year">${english ? g.year : Number(g.year).toLocaleString('ar-EG', { useGrouping: false })}</span>` : ''}</p>
    <a class="btn btn--ghost" href="${esc(g.url)}" target="_blank" rel="noopener">${english ? 'Official store' : 'المتجر الرسمي'} ${EXT}</a>
  </div>
</article>`;
}

function bulkGamePage(g, related, english = false) {
  const s = STORES[g.store] || { name: g.store, short: g.store };
  const review = g.reviewPercent
    ? (english
      ? `${g.reviewLabel || 'User reviews'} · ${Number(g.reviewPercent)}% of ${Number(g.reviewCount || 0).toLocaleString('en-US')} reviews`
      : `${REVIEW_AR[g.reviewLabel] || 'تقييم المستخدمين'} · ${Number(g.reviewPercent).toLocaleString('ar-EG')}٪ من ${Number(g.reviewCount || 0).toLocaleString('ar-EG')} تقييم`)
    : '';
  let releasedAr = '';
  if (g.released) {
    const d = new Date(g.released);
    releasedAr = Number.isFinite(d.getTime()) ? arDate(d.toISOString()) : g.released;
  }
  const facts = [
    [english ? 'Store' : 'المتجر', s.name],
    [english ? 'Price' : 'السعر', english ? 'Free on the official store' : 'مجانية على المتجر الرسمي'],
    ...(g.released ? [[english ? 'Released' : 'تاريخ الإصدار', english ? g.released : releasedAr]] : []),
    ...(g.platforms && g.platforms.length ? [[english ? 'Platforms' : 'الأنظمة', g.platforms.join(english ? ', ' : '، ')]] : []),
    ...(review ? [[english ? 'User reviews' : 'تقييم المستخدمين', review]] : []),
  ];
  const note = english
    ? `${g.title} is listed at no charge on ${s.name} as of the last update. The store page is the only source for requirements, languages and current status. We do not host files or link to unofficial copies.`
    : `${g.title} معروضة مجانًا على ${s.name} وقت آخر تحديث. صفحة المتجر هي المصدر الوحيد لمتطلبات التشغيل واللغات وحالة اللعبة. لا نستضيف ملفات ولا نربط بنسخ غير رسمية.`;
  const body = `
<div class="wrap">
  <nav class="crumbs" aria-label="${english ? 'Breadcrumb' : 'مسار التنقل'}"><a href="../">${english ? 'Home' : 'الرئيسية'}</a> › <a href="${english ? '../en/catalog/' : '../catalog/'}">${english ? 'Catalogue' : 'كل الألعاب'}</a> › <span>${esc(g.title)}</span></nav>
  <section class="gp">
    <div class="gp__cover"><img src="${esc(g.cover)}" alt="${english ? 'Cover art for ' : 'غلاف '}${esc(g.title)}" width="960" height="540" decoding="async" fetchpriority="high" referrerpolicy="no-referrer"></div>
    <div class="gp__content">
      <p class="eyebrow">${esc(s.name)} · ${english ? 'Free on the store' : 'مجانية على المتجر'}</p>
      <h1>${esc(g.title)}</h1>
      <p class="game-summary">${esc(note)}</p>
      <div class="cta"><a class="btn" href="${esc(g.url)}" rel="noopener" target="_blank">${english ? 'Open the official store page' : 'افتح صفحة المتجر الرسمية'} ${EXT}</a></div>
    </div>
  </section>
  <section class="sec"><div class="sec__head"><h2>${english ? 'Store facts' : 'بيانات من المتجر'}</h2><p class="sec__sub">${english ? 'Only what the store listing shows.' : 'ما تعرضه صفحة المتجر فقط.'}</p></div><ul class="facts facts--grid">${facts.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul></section>
  ${related.length ? `<section class="sec"><div class="sec__head"><h2>${english ? 'More free games' : 'ألعاب مجانية أخرى'}</h2></div><div class="grid">${related.map((x) => bulkCard(x, { href: `../${x.slug}/`, english })).join('\n')}</div></section>` : ''}
</div>`;
  const canonical = abs(`${english ? 'en/' : ''}game/${g.slug}/`);
  return layout({
    title: `${g.title} — ${BRAND.name}`,
    description: english
      ? `${g.title}: free on ${s.name}. Store facts, review score and the direct official link.`
      : `${g.title}: مجانية على ${s.name}. بيانات المتجر وتقييم المستخدمين ورابط رسمي مباشر.`,
    canonical,
    body,
    ogImage: g.coverAbs || g.cover,
    ogType: 'article',
    language: english ? 'en' : 'ar',
    direction: english ? 'ltr' : 'rtl',
    english,
    langHref: abs(`${english ? '' : 'en/'}game/${g.slug}/`),
    jsonld: [{
      '@context': 'https://schema.org', '@type': 'VideoGame', name: g.title, url: g.url,
      inLanguage: 'en', applicationCategory: 'Game',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', url: g.url },
    }],
  });
}

// ------------------------------------------------------------------- deals
function dealCard(d, fx, english = false) {
  const rate = fx && fx.rate ? Number(fx.rate) : null;
  const nf = (n) => Math.round(n).toLocaleString(english ? 'en-US' : 'ar-EG');
  const cur = english ? 'EGP' : 'ج.م';
  const prices = rate
    ? `<p class="deal-prices" data-usd="${Number(d.newPrice).toFixed(2)}" data-usd-old="${Number(d.oldPrice).toFixed(2)}"><strong class="egp">${nf(d.newPrice * rate)} ${cur}</strong><del>${nf(d.oldPrice * rate)} ${cur}</del><span class="usd" dir="ltr">US$ ${Number(d.newPrice).toFixed(2)}</span></p>`
    : `<p class="deal-prices" data-usd="${Number(d.newPrice).toFixed(2)}" data-usd-old="${Number(d.oldPrice).toFixed(2)}"><strong class="egp" dir="ltr">US$ ${Number(d.newPrice).toFixed(2)}</strong><del dir="ltr">US$ ${Number(d.oldPrice).toFixed(2)}</del></p>`;
  return `<article class="card deal-card" data-deal-store="${esc(d.store)}" data-discount="${d.discount}" data-updated="${esc(d.updatedAt || '')}">
  <div class="deal-card__media">
    <span class="deal-art"><span class="deal-art__mark">${esc(d.store)}</span><span class="deal-art__title">${esc(d.title)}</span></span>
    ${d.cover ? `<img src="${esc(d.cover)}" alt="" loading="lazy" width="460" height="215" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
  </div>
  <div class="card__body">
    <h3 class="card__title"><a href="${esc(d.url)}" rel="noopener" target="_blank">${esc(d.title)}</a></h3>
    <p class="card__meta"><span class="chip chip--hot">${english ? `${d.discount}% off` : `خصم ${Number(d.discount).toLocaleString('ar-EG')}٪`}</span><span>${esc(d.store)}</span></p>
    ${prices}
    <a class="btn" href="${esc(d.url)}" rel="noopener" target="_blank">${english ? 'View deal' : 'شاهد العرض'}</a>
  </div>
</article>`;
}

// Display currencies for the deals section. USD is the base every price arrives in;
// the others are converted in the browser, so a visitor anywhere reads their own money.
let RATES = { rates: { USD: 1 }, updatedAt: null };
async function fetchRates(fx) {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const d = await res.json();
      const r = d && d.rates;
      if (r && r.EGP) {
        return {
          rates: { EGP: Number(r.EGP), USD: 1, EUR: Number(r.EUR), GBP: Number(r.GBP), SAR: Number(r.SAR), AED: Number(r.AED) },
          updatedAt: d.time_last_update_utc || null,
        };
      }
    }
  } catch {}
  const rates = { USD: 1 };
  if (fx && fx.rate) rates.EGP = Number(fx.rate);
  return { rates, updatedAt: null };
}

function dealsSection(rows, fx, english = false) {
  if (!rows.length) return '';
  const rate = fx && fx.rate ? Number(fx.rate).toFixed(2) : null;
  const sub = english
    ? `Prices converted from USD at ${rate ? `1 USD ≈ ${rate} EGP` : 'the current rate'} · estimate, the store price is final`
    : `الأسعار محوّلة تقديريًا من الدولار${rate ? ` بسعر ١ دولار ≈ ${rate} ج.م` : ''} · سعر المتجر هو النهائي`;
  return `<section class="sec deals" id="deals"><div class="wrap"><div class="sec__head"><h2>${english ? 'Game deals' : 'أقوى التخفيضات'}</h2><p class="sec__sub">CheapShark · ${sub} · ${esc(english ? `${new Date(NOW).toLocaleString('en-US', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })} Cairo time` : `${arDateTime(NOW.toISOString())} بتوقيت القاهرة`)}</p></div>
  <div class="deal-filters"><label>${english ? 'Store' : 'المتجر'}<select id="deal-store"><option value="">${english ? 'All stores' : 'كل المتاجر'}</option>${[...new Set(rows.map((d) => d.store))].map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select></label><label>${english ? 'Minimum discount' : 'أقل خصم'}<select id="deal-cut"><option value="0">${english ? 'Any discount' : 'أي نسبة'}</option><option value="25">${english ? '25% or more' : '25٪ فأكثر'}</option><option value="50">${english ? '50% or more' : '50٪ فأكثر'}</option><option value="75">${english ? '75% or more' : '75٪ فأكثر'}</option></select></label><label>${english ? 'Sort' : 'الترتيب'}<select id="deal-sort"><option value="discount">${english ? 'Biggest discount' : 'أكبر خصم'}</option><option value="newest">${english ? 'Newest' : 'الأحدث'}</option></select></label><label>${english ? 'Currency' : 'العملة'}<select id="deal-cur">${Object.keys(RATES.rates).map((c) => `<option value="${c}"${c === (english ? 'USD' : 'EGP') ? ' selected' : ''}>${c}</option>`).join('')}</select></label></div><script type="application/json" id="fx-rates">${JSON.stringify(RATES.rates)}</script>
  <div class="grid deals-grid" id="deals-grid">${rows.map((d) => dealCard(d, fx, english)).join('')}</div><p class="result-count" id="deal-count">${english ? `${rows.length} deals` : `${rows.length} عرض`}</p></div></section>`;
}

// ------------------------------------------------------------------ catalogue
const CATALOG_CLIENT = [
  '<script>',
  '(() => {',
  '  const list = document.querySelector("#cat-list");',
  '  const q = document.querySelector("#cat-q");',
  '  const storeSel = document.querySelector("#cat-store");',
  '  const sortSel = document.querySelector("#cat-sort");',
  '  const more = document.querySelector("#cat-more");',
  '  const countEl = document.querySelector("#cat-count");',
  '  const isEn = document.documentElement.lang === "en";',
  '  const PAGE = 120;',
  '  const CTA = isEn ? "Official store" : "المتجر الرسمي";',
  '  let rows = [], filtered = [], shown = 0;',
  '  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");',
  '  const nf = (n) => Number(n || 0).toLocaleString(isEn ? "en-US" : "ar-EG");',
  '  const storeName = (k) => ({ steam: "Steam", gog: "GOG", itch: "itch.io", ea: "EA" })[k] || k;',
  '  const rowHtml = (r) => {',
  '    const href = r.g ? "../game/" + r.g + "/" : r.u;',
  '    const img = r.c ? \'<img src="\' + esc(r.c) + \'" alt="" loading="lazy" width="460" height="215" referrerpolicy="no-referrer" onerror="this.remove()">\' : "";',
  '    const chips = (r.e ? \'<span class="chip chip--ea">EA</span>\' : "") + (r.r ? \'<span class="chip chip--ok">\' + nf(r.r) + "%</span>" : "") + (r.y ? \'<span class="cat-year">\' + r.y + "</span>" : "");',
  '    return \'<li class="cat-row"><a class="cat-row__media" href="\' + esc(href) + \'" tabindex="-1" aria-hidden="true"><span class="deal-art"><span class="deal-art__mark">\' + esc(storeName(r.s)) + "</span></span>" + img + "</a>"',
  '      + \'<div class="cat-row__body"><a class="cat-row__title" href="\' + esc(href) + \'">\' + esc(r.t) + \'</a><p class="cat-row__meta"><span class="chip">\' + esc(storeName(r.s)) + "</span>" + chips + "</p></div>"',
  '      + \'<a class="btn btn--ghost" href="\' + esc(r.u) + \'" target="_blank" rel="noopener">\' + CTA + "</a></li>";',
  '  };',
  '  const paint = (reset) => {',
  '    if (reset) { list.innerHTML = ""; shown = 0; }',
  '    const slice = filtered.slice(shown, shown + PAGE);',
  '    list.insertAdjacentHTML("beforeend", slice.map(rowHtml).join(""));',
  '    shown += slice.length;',
  '    more.hidden = shown >= filtered.length;',
  '    countEl.textContent = (isEn ? nf(shown) + " of " + nf(filtered.length) + " games" : nf(shown) + " من " + nf(filtered.length) + " لعبة");',
  '  };',
  '  const apply = () => {',
  '    const term = (q.value || "").trim().toLowerCase();',
  '    const st = storeSel.value;',
  '    filtered = rows.filter((r) => (!term || r.t.toLowerCase().indexOf(term) >= 0) && (!st || (st === "ea" ? r.e === 1 : r.s === st)));',
  '    const mode = sortSel.value;',
  '    filtered.sort((a, b) => mode === "name" ? a.t.localeCompare(b.t) : mode === "new" ? (b.y || 0) - (a.y || 0) : (b.n || 0) - (a.n || 0));',
  '    paint(true);',
  '  };',
  '  q.addEventListener("input", apply);',
  '  storeSel.addEventListener("change", apply);',
  '  sortSel.addEventListener("change", apply);',
  '  more.addEventListener("click", () => paint(false));',
  '  fetch("../data/catalog.json").then((r) => r.json()).then((d) => {',
  '    rows = d.games || [];',
  '    const stores = [...new Set(rows.map((r) => r.s))];',
  '    storeSel.innerHTML = \'<option value="">\' + (isEn ? "All stores" : "كل المتاجر") + "</option>" + (rows.some((r) => r.e === 1) ? \'<option value="ea">EA</option>\' : "") + stores.map((s) => \'<option value="\' + esc(s) + \'">\' + esc(storeName(s)) + "</option>").join("");',
  '    apply();',
  '  }).catch(() => { countEl.textContent = isEn ? "The catalogue could not be loaded. Reload the page." : "تعذر تحميل الكتالوج. أعد تحميل الصفحة."; });',
  '})();',
  '</script>',
].join('\n');

function catalogPage({ english = false, total = 0 } = {}) {
  const n = Number(total).toLocaleString(english ? 'en-US' : 'ar-EG');
  const body = `<section class="sec"><div class="wrap">
  <div class="sec__head"><h1>${english ? 'All free games' : 'كل الألعاب المجانية'}</h1>
  <p class="sec__sub">${english
    ? `${n} games listed free on Steam, GOG and itch.io as of the last update, including EA's free-to-play titles. Search, filter by store or by EA, open the official page.`
    : `${n} لعبة مسجلة مجانًا على Steam وGOG وitch.io وقت آخر تحديث، ومنها ألعاب EA المجانية. ابحث، فلتر بالمتجر أو بـEA، وافتح الصفحة الرسمية.`}</p></div>
  <div class="cat-controls">
    <label class="search-field">${english ? 'Search' : 'بحث'}<div class="search-row"><input id="cat-q" type="search" placeholder="${english ? 'Game name' : 'اسم اللعبة'}" autocomplete="off"></div></label>
    <label>${english ? 'Store' : 'المتجر'}<select id="cat-store"><option value="">${english ? 'All stores' : 'كل المتاجر'}</option></select></label>
    <label>${english ? 'Sort' : 'الترتيب'}<select id="cat-sort"><option value="reviews">${english ? 'Most reviewed' : 'الأكثر تقييمًا'}</option><option value="new">${english ? 'Newest' : 'الأحدث'}</option><option value="name">${english ? 'Name' : 'الاسم'}</option></select></label>
  </div>
  <p class="result-count" id="cat-count" aria-live="polite"></p>
  <ul class="cat-list" id="cat-list"></ul>
  <p class="sec__more"><button class="btn" id="cat-more" type="button" hidden>${english ? 'Show more' : 'شوف المزيد'}</button></p>
  <p class="note">${english
    ? 'Every entry links to the store’s own page. We do not host game files and do not link to unofficial copies. Prices are zero on the store at the time of the last update.'
    : 'كل لعبة هنا مربوطة بصفحة متجرها الرسمية. لا نستضيف ملفات ولا نربط بنسخ غير رسمية. السعر صفر على المتجر وقت آخر تحديث.'}</p>
</div></section>${CATALOG_CLIENT}`;
  return layout({
    title: english ? `All free games — ${BRAND.name}` : `${SEO_AR.catalogTitle} | ${BRAND.name}`,
    description: english
      ? `Browse ${n} PC games listed free on official stores. Search by name, filter by store.`
      : `دليل العاب كمبيوتر مجاني: ${n} لعبة من المتاجر الرسمية، ببحث فوري وفلترة بالمتجر.`,
    canonical: abs(english ? 'en/catalog/' : 'catalog/'),
    body,
    language: english ? 'en' : 'ar',
    direction: english ? 'ltr' : 'rtl',
    english,
    langHref: abs(english ? 'catalog/' : 'en/catalog/'),
  });
}

async function main() {
  let prev = [];
  try {
    prev = JSON.parse(await fs.readFile(path.join(OUT, 'data/games.json'), 'utf8')).games || [];
  } catch {}
  const data = await collect();
  const previousDealsFile = (()=>{try{return JSON.parse(fsSync.readFileSync(path.join(OUT,'data/deals.json'),'utf8'))}catch{return{}}})();
  const previousDeals = previousDealsFile.deals||[];
  const deals = await fetchDeals({ pages: Number(process.env.DEAL_PAGES || 3) });
  const dealRows = deals.length ? deals : previousDeals.filter(d=>!d.endsAt||new Date(d.endsAt)>NOW);
  const fx = await usdEgpRate(previousDealsFile.fx || null);
  RATES = await fetchRates(fx);
  const hubs = await fetchFreeHubs();
  let previousNews=[]; try { previousNews=JSON.parse(await fs.readFile(path.join(OUT,'data/news.json'),'utf8')).feeds||[]; } catch {}
  const newsSnapshot=await fetchNews(previousNews, { maxTranslate: Number(process.env.NEWS_TRANSLATE_MAX || 48) });
  const newsItems=newsSnapshot.feeds.flatMap(f=>f.items).sort((a,b)=>new Date(b.publishedAt)-new Date(a.publishedAt));
  const catalogData = await collectCatalog({
    steamPages: Number(process.env.STEAM_PAGES || 45),
    itchPages: Number(process.env.ITCH_PAGES || 15),
    gogPages: Number(process.env.GOG_PAGES || 8),
  });
  // EA's free-to-play catalogue, re-verified on every build (scripts/ea.mjs).
  let previousEa = [];
  try { previousEa = JSON.parse(await fs.readFile(path.join(OUT, 'data/ea.json'), 'utf8')).games || []; } catch {}
  const ea = await eaFreeGames({ previous: previousEa });
  if (ea.rejected.length) console.log('EA NOT FREE, excluded:', ea.rejected.map((r) => `${r.title || r.appid} (${r.why})`).join(', '));
  const all = [];
  const seen = new Set();
  const push = (g) => {
    if (!g.title || !g.url || /\b(?:sale|bundle|package)\b/i.test(g.title)) return;
    if (g.kind === 'claim' && g.endsAt && new Date(g.endsAt) < NOW) return;
    if (seen.has(g.url)) return;
    seen.add(g.url);
    let slug = `${g.store}-${slugify(g.title)}`;
    let i = 2;
    while (all.some((x) => x.slug === slug)) slug = `${g.store}-${slugify(g.title)}-${i++}`;
    all.push({ ...g, slug, page: `game/${slug}/` });
  };
  // If a source failed, keep its last known good entries (expired offers still drop out below).
  const failedStores = Object.entries(data).filter(([, v]) => v.error).map(([k]) => (k === 'gogFree' ? 'gog' : k));
  for (const g of prev) if (failedStores.includes(g.store)) push({ ...g });
  data.epic.current.forEach(push);
  data.steam.current.forEach(push);
  data.gog.current.forEach(push);
  data.epic.upcoming.forEach(push);
  data.itch.current.forEach(push);
  data.gogFree.current.forEach(push);

  const enriched = await enrichGames(all, prev);
  all.splice(0, all.length, ...enriched);

  // Bulk catalogue: every game the stores list as free, minus what the curated set already covers.
  const catalogGames = [];
  let previousCatalog = [];
  try { previousCatalog = JSON.parse(await fs.readFile(path.join(OUT, 'data/catalog.json'), 'utf8')).games || []; } catch {}
  const previousCatalogByUrl = new Map(previousCatalog.filter((g) => g && g.u).map((g) => [g.u, g]));
  {
    const seenUrl = new Set(all.map((g) => g.url));
    const seenSlug = new Set(all.map((g) => g.slug));
    for (const g of [...catalogData.steam.items, ...catalogData.gog.items, ...catalogData.itch.items]) {
      if (!g.title || !g.url || seenUrl.has(g.url)) continue;
      seenUrl.add(g.url);
      const base = `${g.store}-${slugify(g.title)}`;
      let slug = base, i = 2;
      while (seenSlug.has(slug)) slug = `${base}-${i++}`;
      seenSlug.add(slug);
      // Same rule as the browser section: a field the scrape did not return keeps the
      // value an earlier build already had, so a thin run can never blank good data.
      const old = previousCatalogByUrl.get(g.url);
      const filled = old
        ? {
            ...g,
            cover: g.cover || old.c || '',
            reviewPercent: g.reviewPercent || old.r || null,
            reviewCount: g.reviewCount || old.n || 0,
            year: g.year || old.y || null,
          }
        : g;
      catalogGames.push({ ...filled, slug, page: `game/${slug}/` });
    }
    // A store whose listing failed this run (rate limit, network) must not delete its
    // games: keep that store's last known good entries, the same way a failed curated
    // source keeps its offers.
    const failedCatalogStores = ['steam', 'itch', 'gog'].filter((k) => catalogData[k] && catalogData[k].error);
    if (failedCatalogStores.length) {
      let kept = 0;
      for (const old of previousCatalog) {
        if (!old || !old.u || !old.t || seenUrl.has(old.u)) continue;
        if (!failedCatalogStores.includes(old.s)) continue;
        seenUrl.add(old.u);
        const base = `${old.s}-${slugify(old.t)}`;
        let slug = base, i = 2;
        while (seenSlug.has(slug)) slug = `${base}-${i++}`;
        seenSlug.add(slug);
        catalogGames.push({
          title: old.t, store: old.s, url: old.u, cover: old.c || '',
          reviewPercent: old.r || null, reviewCount: old.n || 0, year: old.y || null,
          bulk: true, stale: true, slug, page: `game/${slug}/`,
        });
        kept += 1;
      }
      console.log(`catalogue kept ${kept} previous entries for stores that failed this run: ${failedCatalogStores.join(', ')}`);
    }
    catalogGames.sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0));
  }
  if (!catalogGames.length && previousCatalog.length) {
    throw new Error(`catalogue scrape returned 0 games while the last build had ${previousCatalog.length}; stopping the build instead of shipping an empty catalogue`);
  }
  const pageGames = catalogGames.slice(0, CATALOG_PAGES);
  const pageSlugs = new Set(pageGames.map((g) => g.slug));
  // EA free-to-play titles join the catalogue and are tagged so the site can filter by EA.
  {
    const eaByAppid = new Map(ea.games.map((g) => [String(g.appid), g]));
    for (const g of catalogGames) {
      if (g.appid && eaByAppid.has(String(g.appid))) { g.ea = true; g.publisher = 'Electronic Arts'; }
    }
    for (const e of ea.games) {
      if (catalogGames.some((g) => g.url === e.url)) continue;
      e.slug = `steam-${slugify(e.title)}`;
      e.page = `game/${e.slug}/`;
      e.reviewCount = 0;
      catalogGames.push(e);
    }
    catalogGames.sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0));
  }
  // Cover art is cached into the repo, so a page never waits on a store CDN.
  // The browser section's artwork lives in the same cache, so it has to be read
  // before pruning: a scrape that comes back without a cover must not let the next
  // build delete artwork an earlier build already downloaded.
  let previousBrowser = [];
  try { previousBrowser = JSON.parse(await fs.readFile(path.join(OUT, 'data/browser.json'), 'utf8')).games || []; } catch {}
  const curatedUrls = new Set(all.map((g) => g.url));
  const coverStats = await syncCovers([...all, ...catalogGames, ...ea.games], {
    dir: path.join(OUT, 'assets', 'covers'),
    urlBase: rel('assets/covers/'),
    absBase: SITE.origin.replace(/\/$/, '') + rel('assets/covers/'),
    concurrency: Number(process.env.COVER_CONCURRENCY || 28),
    bigFor: (g) => g.ea === true || curatedUrls.has(g.url) || pageSlugs.has(g.slug),
    log: (m) => console.log(m),
  });
  const keepCovers = [...all, ...catalogGames, ...ea.games, ...previousBrowser].map((g) => (g.cover ? path.basename(g.cover) : '')).filter(Boolean);
  // Only a full catalogue build is allowed to delete cached covers, so a partial
  // local run never throws away artwork the next real build needs.
  const prunedCovers = catalogGames.length > 1000 ? await pruneCovers(path.join(OUT, 'assets', 'covers'), keepCovers) : 0;
  console.log(`covers cached=${coverStats.cached} new=${coverStats.downloaded} no-image=${coverStats.failed} missing=${coverStats.missing} pruned=${prunedCovers}`);
  // Browser games: free, playable in a browser, opening on the developer's own page.
  const browser = await fetchBrowserGames({ previous: previousBrowser, max: Number(process.env.BROWSER_MAX || 42), genrePages: 0 });
  await syncCovers(browser.games, { dir: path.join(OUT, 'assets', 'covers'), urlBase: rel('assets/covers/'), absBase: SITE.origin.replace(/\/$/, '') + rel('assets/covers/'), concurrency: 8 });
  console.log(`browser games=${browser.games.length} verified=${browser.verified} near=${browser.games.filter((g) => g.near).length}`);
  const browserCovers = browser.games.filter((g) => g.cover).length;
  console.log(`browser covers=${browserCovers}/${browser.games.length}`);
  // A build that would ship the browser section with no artwork at all is broken,
  // not quietly degraded: stop before anything is written or deployed.
  if (browser.games.length > 0 && browserCovers === 0 && process.env.ALLOW_EMPTY_BROWSER_COVERS !== '1') {
    throw new Error(
      `browser section would deploy with 0 covers across ${browser.games.length} games; stopping the build (set ALLOW_EMPTY_BROWSER_COVERS=1 to override)`,
    );
  }
  const nowGames = all.filter((g) => g.kind === 'claim');
  const soon = all.filter((g) => g.kind === 'soon');
  const forever = all.filter((g) => g.kind === 'permanent');
  nowGames.sort((a, b) => (new Date(a.endsAt || 8e15) - new Date(b.endsAt || 8e15)) || a.title.localeCompare(b.title));

  const primeCard = `<div class="card" style="grid-column:1/-1">
    <div class="card__body">
      <h3 class="card__title"><a href="${STORES.prime.home}" rel="noopener" target="_blank">Prime Gaming — ألعاب أمازون الشهرية</a></h3>
      <p style="margin:0;color:var(--muted);font-size:.9rem">قائمة ألعاب Prime Gaming الرسمية تتطلب تسجيل الدخول بحساب أمازون عليه اشتراك Prime، ولا يمكن قراءتها من خارج الحساب. افتح الصفحة الرسمية لمشاهدة العروض المتاحة لك.</p>
      <p class="card__meta"><span class="chip chip--soon">يتطلب حساب Prime</span></p>
      <a class="btn btn--ghost" href="${STORES.prime.home}" rel="noopener" target="_blank">صفحة Prime Gaming الرسمية ${EXT}</a>
    </div>
  </div>`;

  const faq = [
    ['هل هذه الألعاب مجانية فعلًا؟', 'نعم. كل لعبة في القائمة متاحة مجانًا من متجرها الرسمي في وقت آخر تحديث. لا نعرض إلا ما نقرأه من الصفحات الرسمية للمتاجر.'],
    ['هل تبقى اللعبة بعد انتهاء العرض؟', 'إذا أضفتها إلى حسابك قبل انتهاء العرض، نعم تبقى في مكتبتك. الألعاب في قسم «مجانية دائمًا» ليست عرضًا مؤقتًا من الأصل.'],
    ['هل أحتاج بطاقة بنكية؟', 'لا. الألعاب المجانية تُضاف دون دفع، ولا تحتاج بطاقة إلا إذا اشتريت شيئًا آخر بنفسك.'],
    ['كم مرة تُحدَّث القائمة؟', 'تلقائيًا كل 6 ساعات من الصفحات الرسمية، ويظهر وقت آخر تحديث أعلى الصفحة.'],
    ['هل تنشرون روابط تحميل أو نسخًا مقرصنة؟', 'لا. كل الروابط تفتح الصفحة الرسمية للعبة على متجرها، ولا نستضيف أي ملفات.'],
  ];

  const updated = arDateTime(NOW.toISOString());
  const featured = nowGames[0] || forever[0];
  const hero = `${featured ? `<section class="featured"><div class="featured__eyebrow">${esc(STORES[featured.store]?.name || featured.store)} · متاحة الآن</div><img class="featured__art" src="${esc(featured.cover || '')}" alt="" onerror="this.remove()"><div class="featured__shade"></div><div class="featured__inner"><h2>${esc(featured.title)}</h2><p class="featured__copy">${esc(editorialFor(featured).summary)}</p><div class="featured__meta"><span>${esc(deadlineText(featured))}</span><span>أضفها مجانًا من المتجر الرسمي</span></div><a class="btn" href="${esc(featured.url)}" rel="noopener" target="_blank">احصل عليها من المتجر الرسمي ${EXT}</a></div></section>` : ''}<section class="hero"><div class="wrap"><h1>${esc(SEO_AR.h1)}</h1><p>${esc(SEO_AR.intro)}</p><div class="stamp"><span class="dot"></span><span>آخر تحديث: ${esc(updated)} بتوقيت القاهرة</span><span class="pill">${all.filter(g=>g.kind!=='soon').length} لعبة</span><span class="pill">تحديث تلقائي كل 6 ساعات</span></div></div></section>`;

  const categories = [...new Set(all.flatMap(g => g.genreLabel ? [g.genreLabel] : (g.genres || []).map(arGenre)).filter(Boolean))];
  const storeOptions = [...new Set([...all.map(g=>g.store), ...FREE_TO_PLAY.map(g=>g.store)])];
  const coveredStores = storeOptions;
  const storeLabel = k => ({steam:'Steam',epic:'Epic Games Store',gog:'GOG',itch:'itch.io',prime:'Prime Gaming',riot:'Riot Games',hoyoverse:'HoYoverse',publisher:'Official site',playstation:'PlayStation Store',xbox:'Xbox / Microsoft Store',nintendo:'Nintendo eShop',ubisoft:'Ubisoft Connect',ea:'EA app',battlenet:'Battle.net',amazon:'Amazon Games',humble:'Humble Store',fanatical:'Fanatical',greenman:'Green Man Gaming'})[k] || STORES[k]?.name || k;
  const storeLabelAr = k => ({steam:'Steam',epic:'Epic Games Store',gog:'GOG',itch:'itch.io',prime:'Prime Gaming',riot:'Riot Games',hoyoverse:'HoYoverse',publisher:'الموقع الرسمي',playstation:'PlayStation Store',xbox:'Xbox / Microsoft Store',nintendo:'Nintendo eShop',ubisoft:'Ubisoft Connect',ea:'EA app',battlenet:'Battle.net',amazon:'Amazon Games',humble:'Humble Store',fanatical:'Fanatical',greenman:'Green Man Gaming'})[k] || STORES[k]?.name || k;
  const filters = `<section class="finder" aria-label="البحث والتصفية"><div class="wrap"><div class="finder__heading"><h2>دور على لعبتك</h2><p>اكتب اسمًا أو اختر المتجر والنوع والحجم وطريقة اللعب.</p></div><div class="filter-grid"><label class="search-field">بحث عن لعبة<div class="search-row"><input id="game-search" type="search" placeholder="اسم اللعبة أو النوع" autocomplete="off"><button id="game-search-button" class="btn" type="button">ابحث</button></div></label><label>المتجر<select id="filter-store"><option value="">كل المتاجر</option>${coveredStores.map(x=>`<option value="${esc(x)}">${esc(storeLabelAr(x))}</option>`).join('')}</select></label><label>النوع<select id="filter-genre"><option value="">كل الأنواع</option>${categories.map(g=>`<option value="${esc(g)}" data-key="${esc(g)}">${esc(g)}</option>`).join('')}</select></label><label>الحجم<select id="filter-size"><option value="">أي حجم</option><option value="small">أقل من 1 جيجابايت</option><option value="medium">1–10 جيجابايت</option><option value="large">أكثر من 10 جيجابايت</option><option value="unknown">غير معروف</option></select></label><label>اللعب<select id="filter-mode"><option value="">أي نمط</option><option value="offline">دون اتصال</option><option value="online">عبر الإنترنت</option><option value="both">فردي وجماعي</option><option value="unknown">غير موضح</option></select></label><label>الترتيب<select id="sort-games"><option value="default">الافتراضي</option><option value="rating">الأعلى تقييمًا</option><option value="popularity">الأكثر تقييمًا</option></select></label></div><p id="result-count" class="result-count" aria-live="polite"></p></div></section>`;
  const grid = `<div class="grid" id="games-grid">${all.map(g=>card(g)).join('\n')}</div><p id="no-results" class="empty" hidden>مفيش نتائج في الكتالوج. دوّر في قسم «مجاني للعب» تحت على الاسم اللي بتبحث عنه.</p>`;
  const catalog = `<section class="sec" id="catalog"><div class="wrap"><div class="sec__head"><h2>كل الألعاب</h2><p class="sec__sub">صفحات مختصرة وروابط مباشرة للمتاجر الرسمية.</p></div>${grid}</div></section>`;
  const faqMarkup = `<section class="sec" id="faq"><div class="wrap"><div class="sec__head"><h2>أسئلة شائعة</h2></div><div class="faq">${faq.map(([q,a])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div><p class="note">المصادر: <a href="https://store.epicgames.com/free-games" rel="noopener" target="_blank">Epic Games Store</a> · <a href="https://store.steampowered.com/search/?maxprice=free&amp;specials=1" rel="noopener" target="_blank">Steam</a> · <a href="https://www.gog.com/en/games?priceRange=0,0" rel="noopener" target="_blank">GOG</a> · <a href="https://itch.io/games/free" rel="noopener" target="_blank">itch.io</a></p></div></section>`;
  const code = '<script>\n(() => {\n const grid=document.querySelector("#games-grid"); if(!grid)return;\n const cards=[...document.querySelectorAll("#games-grid .card, #free-to-play .f2p-card")], q=document.querySelector("#game-search"), genre=document.querySelector("#filter-genre"), size=document.querySelector("#filter-size"), mode=document.querySelector("#filter-mode"), store=document.querySelector("#filter-store"), sort=document.querySelector("#sort-games"), count=document.querySelector("#result-count"), empty=document.querySelector("#no-results");\n const apply=()=>{const term=(q?.value||"").trim().toLowerCase(), selectedGenre=genre?.selectedOptions[0]?.dataset.key?.toLowerCase()||"",selectedSize=size?.value||"",selectedMode=mode?.value||"",selectedStore=store?.value||"";cards.sort((a,b)=>sort?.value==="rating"?Number(b.dataset.rating)-Number(a.dataset.rating):sort?.value==="popularity"?Number(b.dataset.popularity)-Number(a.dataset.popularity):0).forEach(c=>{if(c.parentElement?.id==="games-grid")grid.append(c)});let shown=0;for(const c of cards){const gs=(c.dataset.genres||"").split("|");const mb=Number(c.dataset.sizeMb||0);const sizeOk=!selectedSize||(selectedSize==="unknown"?mb===0:selectedSize==="small"?mb>0&&mb<1024:selectedSize==="medium"?mb>=1024&&mb<=10240:mb>10240);const ok=(!term||(c.dataset.search||"").includes(term))&&(!selectedGenre||gs.some(x=>x===selectedGenre)||(c.dataset.search||"").includes(selectedGenre))&&(!selectedSize||sizeOk)&&(!selectedMode||c.dataset.mode===selectedMode)&&(!selectedStore||c.dataset.gameStore===selectedStore);c.hidden=!ok;if(ok)shown++;}if(count)count.textContent=shown+" لعبة";if(empty){const catalogShown=cards.filter(c=>c.parentElement?.id===\"games-grid\"&&!c.hidden).length;const f2pShown=cards.filter(c=>c.classList.contains(\"f2p-card\")&&!c.hidden).length;empty.hidden=catalogShown>0;if(f2pShown&&catalogShown===0)empty.innerHTML=(document.documentElement.lang===\"en\"?\"No catalog matches. <a href=\\\"#free-to-play\\\">See matching free-to-play titles below.</a>\":\"مفيش نتائج في الكتالوج. <a href=\\\"#free-to-play\\\">شوف الألعاب المطابقة في قسم مجاني للعب.</a>\");else empty.textContent=document.documentElement.lang===\"en\"?\"No matching catalog games.\":\"مفيش نتائج مطابقة في الكتالوج.\";}};\n [q,genre,size,mode,sort,store].filter(Boolean).forEach(x=>x.addEventListener(x===q?"input":"change",apply));document.querySelector("#game-search-button")?.addEventListener("click",()=>{apply();document.querySelector("#games-grid .card:not([hidden]), #free-to-play .f2p-card:not([hidden])")?.scrollIntoView({behavior:"smooth",block:"center"})});q?.addEventListener("keydown",e=>{if(e.key==="Enter"){apply();document.querySelector("#games-grid .card:not([hidden]), #free-to-play .f2p-card:not([hidden])")?.scrollIntoView({behavior:"smooth",block:"center"})}});apply();\n})();\n</script>';
  const dealScript = '<script>\n(() => {const grid=document.querySelector("#deals-grid");if(!grid)return;const store=document.querySelector("#deal-store"),cut=document.querySelector("#deal-cut"),sort=document.querySelector("#deal-sort"),count=document.querySelector("#deal-count"),cards=[...grid.querySelectorAll(".deal-card")];const apply=()=>{cards.sort((a,b)=>sort.value==="newest"?b.dataset.updated.localeCompare(a.dataset.updated):Number(b.dataset.discount)-Number(a.dataset.discount)).forEach(x=>grid.append(x));let n=0;for(const c of cards){const ok=(!store.value||c.dataset.dealStore===store.value)&&Number(c.dataset.discount)>=Number(cut.value);c.hidden=!ok;if(ok)n++;}count.textContent=n+" عرض";};[store,cut,sort].forEach(x=>x.addEventListener("change",apply));apply();const cur=document.querySelector("#deal-cur"),rates=JSON.parse((document.getElementById("fx-rates")||{}).textContent||"{}");if(cur){const fmt=(usd)=>{const r=Number(rates[cur.value]||1),v=usd*r,loc=document.documentElement.lang==="en"?"en-US":"ar-EG";return new Intl.NumberFormat(loc,{style:"currency",currency:cur.value,maximumFractionDigits:v>=100?0:2}).format(v);};const paint=()=>{for(const p of document.querySelectorAll(".deal-prices")){const n=Number(p.dataset.usd||0),o=Number(p.dataset.usdOld||0),strong=p.querySelector(".egp"),del=p.querySelector("del");if(strong)strong.textContent=fmt(n);if(del)del.textContent=fmt(o);}};try{const saved=localStorage.getItem("fx-cur");if(saved&&rates[saved])cur.value=saved;}catch(e){}cur.addEventListener("change",()=>{try{localStorage.setItem("fx-cur",cur.value);}catch(e){}paint();});paint();}})();\n</script>';
  const listSections = section({ id: 'now', title: 'متاحة الآن', sub: `عروض مؤقتة · آخر قراءة: ${arDateTime(NOW.toISOString())}`, games: [...nowGames, ...soon], shelf: true });
  const permanentSection = section({ id: 'forever', title: 'مجانية دائمًا', sub: `ألعاب مجانية بشكل دائم · آخر قراءة: ${arDateTime(NOW.toISOString())}`, games: forever, shelf: true });
  const f2pGames = FREE_TO_PLAY.map((g,i)=>({...g,slug:`f2p-${i}`,kind:'permanent',f2p:true,storeName:F2P_STORE[g.store],storeNameAr:F2P_STORE_AR[g.store],platforms:g.platform.split(', '),cover:F2P_COVERS[g.title]||''}));
  const f2pCards = f2pGames.map(g => `<article class="card f2p-card" data-game-card data-search="${esc(g.title.toLowerCase())}" data-game-store="${esc(g.store)}" data-mode="online" data-genres="" data-size-mb="0" data-rating="0" data-popularity="0">${g.cover?`<a class="card__media" href="${esc(g.url)}" tabindex="-1" aria-hidden="true"><img src="${esc(g.cover)}" alt="" loading="lazy" width="640" height="360" referrerpolicy="no-referrer" onerror="this.style.display='none';this.parentElement.classList.add('placeholder')"><span class="store" style="--c:${STORES[g.store]?.color||'#777'}">${esc(STORES[g.store]?.short||g.storeName)}</span></a>`:`<div class="f2p-art f2p-art--${esc(g.store)}"><span class="f2p-art__mark">${esc(STORES[g.store]?.short||g.storeName)}</span><strong>${esc(g.title)}</strong></div>`}<div class="card__body"><h3 class="card__title">${esc(g.title)}</h3><p class="card__meta"><span class="chip chip--ok">مجاني للعب</span><span>${esc(g.platform)}</span></p><a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.storeNameAr)} ${EXT}</a></div></article>`).join('');
  const f2pSection = `<section class="sec" id="free-to-play"><div class="wrap"><div class="sec__head"><h2>مجاني للعب</h2><p class="sec__sub">ألعاب مجانية للتنزيل واللعب، وقد تتضمن مشتريات اختيارية داخل اللعبة. ليست عروض احتفاظ مجانية.</p></div><div class="grid">${f2pCards}</div></div></section>`;


  const catalogPromo = `<section class="sec" id="all-games"><div class="wrap"><div class="sec__head"><h2>كل الألعاب المجانية</h2><p class="sec__sub">${Number(catalogGames.length).toLocaleString('ar-EG')} لعبة مجانية من المتاجر الرسمية، ببحث فوري وفلترة بالمتجر والتقييم.</p></div><div class="grid">${pageGames.slice(0, 12).map((g) => bulkCard(g, { href: g.page })).join('\n')}</div><p class="sec__more"><a class="btn" href="${rel('catalog/')}">افتح كل الألعاب (${Number(catalogGames.length).toLocaleString('ar-EG')})</a></p></div></section>`;
  const hubsSection = hubs.length ? `<section class="sec hubs"><div class="wrap"><div class="sec__head"><h2>مصادر رسمية أخرى</h2><p class="sec__sub">صفحات المتاجر، لا تعني أن الألعاب متاحة مجانًا دون شروط.</p></div><div class="grid">${hubs.map(h=>`<article class="card"><div class="card__body"><h3>${esc(h.title)}</h3><p>تحقق من شروط التوفر في بلدك وحسابك.</p><a class="btn btn--ghost" href="${esc(h.url)}" target="_blank" rel="noopener">زيارة المتجر الرسمي</a></div></article>`).join('')}</div></div></section>` : '';
  const eaSection = ea.games.length ? `<section class="sec" id="ea"><div class="wrap"><div class="sec__head"><h2>ألعاب EA المجانية</h2><p class="sec__sub">${Number(ea.games.length).toLocaleString('ar-EG')} عناوين من Electronic Arts مجانية على المتجر الرسمي، مُتحقَّق منها من بيانات المتجر وقت آخر تحديث. أي لعبة EA مدفوعة لا تظهر هنا.</p></div><div class="grid">${ea.games.map((g) => eaCard(g)).join('')}</div></div></section>` : '';
  const browserTeaser = browser.games.length ? `<section class="sec" id="browser"><div class="wrap"><div class="sec__head"><h2>ألعاب المتصفح</h2><p class="sec__sub">${Number(browser.games.length).toLocaleString('ar-EG')} لعبة مجانية بتشتغل في المتصفح من غير تحميل، كل واحدة بتفتح على صفحة مطورها على itch.io.</p></div><div class="grid">${browser.games.slice(0, 6).map((g) => browserCard(g)).join('')}</div><p class="sec__more"><a class="btn" href="${rel('browser/')}">افتح كل ألعاب المتصفح (${Number(browser.games.length).toLocaleString('ar-EG')})</a></p></div></section>` : '';
  const indexBody = hero + filters + dealsSection(dealRows.slice(0, 45), fx) + listSections + permanentSection + f2pSection + eaSection + browserTeaser + catalogPromo + catalog + faqMarkup + code + dealScript + hubsSection;


  const indexJsonLd = [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: abs(''), inLanguage: 'ar', description: SEO_AR.description },
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: 'ألعاب مجانية متاحة الآن', numberOfItems: all.length,
      itemListElement: all.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(g.page), name: g.title })),
    },
  ];

  const home = layout({title:SEO_AR.title,description:SEO_AR.description,canonical:abs(''),body:indexBody,jsonld:indexJsonLd,langHref:abs('en/')});
  const enDate = NOW.toLocaleString('en-US', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const enFeatured = featured ? `<section class="featured"><div class="featured__eyebrow">${esc(STORES[featured.store]?.name || featured.store)} · Free now</div><img class="featured__art" src="${esc(featured.cover || '')}" alt="" onerror="this.remove()"><div class="featured__shade"></div><div class="featured__inner"><h1>${esc(featured.title)}</h1><p class="featured__copy">${esc(EN[featured.title] || 'Check the official store page for details.')}</p><div class="featured__meta"><span>${esc(featured.kind === 'permanent' ? 'Free forever' : 'Limited-time offer')}</span><span>Get it free from the official store</span></div><a class="btn" href="${esc(featured.url)}" rel="noopener" target="_blank">Get it from the official store ${EXT}</a></div></section>` : '';
  const genreLabelsEn = {'ألغاز ومغامرات':'Puzzle & adventure','أكشن وقصة':'Action & story','رواية مرئية':'Visual novel','منصات وألغاز':'Platformer & puzzle','كوميديا ورواية مرئية':'Comedy & visual novel','رواية مرئية ورعب نفسي':'Visual novel & psychological horror','ملاكمة وقتال':'Boxing & fighting','مغامرة وحكاية':'Adventure & story','محاكاة ورعب':'Simulation & horror','استكشاف وألغاز':'Exploration & puzzle','رعب ورواية مرئية':'Horror visual novel','رواية مرئية ورومانسية':'Romance visual novel','كوميديا ومحاكاة':'Comedy & simulation','تصويب ورعب':'Shooter & horror','منصات واستكشاف':'Platformer & exploration','مغامرة ورعب':'Adventure & horror','تصويب وخيال علمي':'Sci-fi shooter','أكشن ومنصات':'Action platformer','مغامرة وأدوار':'Adventure & RPG','تصويب وبقاء':'Shooter & survival','مغامرة ورواية مرئية':'Adventure & visual novel','رعب وألغاز':'Horror & puzzle','أكشن ورعب':'Action & horror','استكشاف ومنصات':'Exploration & platformer','رعب':'Horror','مغامرة':'Adventure','ألغاز':'Puzzle'};
  const enFilters = `<section class="finder" aria-label="Search and filters"><div class="wrap"><div class="finder__heading"><h2>Find a game</h2><p>Search by title or filter by store, genre, size and play mode.</p></div><div class="filter-grid"><label class="search-field">Game<div class="search-row"><input id="game-search" type="search" placeholder="Game title or genre" autocomplete="off"><button id="game-search-button" class="btn" type="button">Search</button></div></label><label>Store<select id="filter-store"><option value="">All stores</option>${storeOptions.map(x=>`<option value="${esc(x)}">${esc(storeLabel(x))}</option>`).join('')}</select></label><label>Genre<select id="filter-genre"><option value="">All genres</option>${categories.map(x=>`<option value="${esc(genreLabelsEn[x] || 'Other')}" data-key="${esc(x)}">${esc(genreLabelsEn[x] || 'Other')}</option>`).join('')}</select></label><label>Size<select id="filter-size"><option value="">Any size</option><option value="small">Under 1 GB</option><option value="medium">1–10 GB</option><option value="large">Over 10 GB</option><option value="unknown">Unknown</option></select></label><label>Play mode<select id="filter-mode"><option value="">Any mode</option><option value="offline">Offline</option><option value="online">Online</option><option value="both">Single & multiplayer</option><option value="unknown">Unspecified</option></select></label><label>Sort<select id="sort-games"><option value="default">Default</option><option value="rating">Top rated</option><option value="popularity">Most rated</option></select></label></div><p id="result-count" class="result-count" aria-live="polite"></p></div></section>`;
  const enDeal = dealsSection(dealRows.slice(0, 45), fx, true);
  const enCatalog = `<section class="sec" id="catalog"><div class="wrap"><div class="sec__head"><h2>All games</h2><p class="sec__sub">Concise game pages with direct official-store links.</p></div><div class="grid" id="games-grid">${all.map(g=>card(g,0,true)).join('\n')}</div><p id="no-results" class="empty" hidden>No catalog matches. Check the Free to play section below for the matching title.</p></div></section>`;
  const enHero = enFeatured + `<section class="hero"><div class="wrap"><p>Free games to download for PC from official stores.</p><div class="stamp"><span class="dot"></span><span>Updated ${esc(enDate)} Cairo time</span><span class="pill">${all.length} games</span><span class="pill">Refreshes every 6 hours</span></div></div></section>`;
  const enSections = section({id:'now',title:'Free now',sub:`Limited-time offers · Updated ${enDate} Cairo time`,games:[...nowGames,...soon],shelf:true,english:true}) + section({id:'forever',title:'Free forever',sub:'Games that are permanently free',games:forever,shelf:true,english:true});
  const enCode = code.replace('count.textContent=shown+" لعبة"','count.textContent=shown+" games"');

  const enInfo = `<section class="sec" id="about"><div class="wrap"><div class="sec__head"><h2>About this site</h2><p class="sec__sub">An independent guide to free PC games from official stores.</p></div><p>We link to official store pages only. We do not host game files, provide pirated copies, or use ads and affiliate links.</p></div></section><section class="sec" id="stores"><div class="wrap"><div class="sec__head"><h2>Official store links</h2><p class="sec__sub">Check availability and terms on the store page.</p></div><div class="grid">${Object.entries(STORES).map(([k,v])=>`<article class="card"><div class="card__body"><h3>${esc(v.name)}</h3><a class="btn btn--ghost" href="${esc(v.home)}" target="_blank" rel="noopener">Visit official store</a></div></article>`).join('')}</div></div></section>`;
  const enF2P = `<section class="sec" id="free-to-play"><div class="wrap"><div class="sec__head"><h2>Free to play</h2><p class="sec__sub">Free to download and play. Optional in-game purchases may be offered. This is separate from free-to-keep games.</p></div><div class="grid">${f2pGames.map(g=>`<article class="card f2p-card" data-game-card data-search="${esc(g.title.toLowerCase())}" data-game-store="${esc(g.store)}" data-mode="online" data-genres="" data-size-mb="0" data-rating="0" data-popularity="0">${g.cover?`<div class="card__media"><img src="${esc(g.cover)}" alt="" loading="lazy" width="640" height="360" referrerpolicy="no-referrer" onerror="this.style.display='none';this.parentElement.classList.add('placeholder')"><span class="store" style="--c:${STORES[g.store]?.color||'#777'}">${esc(STORES[g.store]?.short||g.storeName)}</span></div>`:`<div class="f2p-art f2p-art--${esc(g.store)}"><span class="f2p-art__mark">${esc(STORES[g.store]?.short||g.storeName)}</span><strong>${esc(g.title)}</strong></div>`}<div class="card__body"><h3 class="card__title">${esc(g.title)}</h3><p class="card__meta"><span class="chip chip--ok">Free to play</span><span>${esc(g.platform)}</span></p><a class="btn" href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.storeName)} ${EXT}</a></div></article>`).join('')}</div></div></section>`;
  const enEa = ea.games.length ? `<section class="sec" id="ea"><div class="wrap"><div class="sec__head"><h2>Free EA games</h2><p class="sec__sub">${ea.games.length} Electronic Arts titles that are free on the official store, verified against the store's own data at the last update. A paid EA game never appears here.</p></div><div class="grid">${ea.games.map((g) => eaCard(g, true)).join('')}</div></div></section>` : '';
  const enBrowserTeaser = browser.games.length ? `<section class="sec" id="browser"><div class="wrap"><div class="sec__head"><h2>Browser games</h2><p class="sec__sub">${browser.games.length} free games that run in a browser with no download, each opening on the developer's own itch.io page.</p></div><div class="grid">${browser.games.slice(0, 6).map((g) => browserCard(g, true)).join('')}</div><p class="sec__more"><a class="btn" href="${rel('en/browser/')}">All browser games (${browser.games.length})</a></p></div></section>` : '';
  const enBody = enHero + enFilters + enDeal + enSections + enCatalog + enF2P + enEa + enBrowserTeaser + enInfo + enCode + dealScript;
  const enHome = layout({title:BRAND.name,description:'Free games for PC from official stores, with game details and direct store links.',canonical:abs('en/'),body:enBody,jsonld:[],language:'en',direction:'ltr',english:true,langHref:abs('')});

  const files = new Map();
  files.set('index.html', home);
  files.set('en/index.html', enHome);
  const truncateWords=(text,max=220)=>{const clean=String(text||'').replace(/\s+/g,' ').trim();if(clean.length<=max)return clean;const boundary=clean.lastIndexOf(' ',max);if(boundary<=0)return '…';return `${clean.slice(0,boundary).trimEnd()}…`;};
  const newsMarkup = (english=false) => {
    const arabicOutlets=new Set(['True Gaming','IGN Middle East']);
    const newsCard=x=>{const useAr=!english&&x.titleAr;const cardTitle=useAr?x.titleAr:x.title;const cardSummary=useAr?(x.summaryAr||x.summary):x.summary;return `<article class="card news-card">${x.image?`<div class="card__media news-card__media"><img src="${esc(x.image)}" alt="" loading="lazy" width="640" height="360" referrerpolicy="no-referrer" onerror="this.style.display='none';this.parentElement.classList.add('placeholder')"></div>`:`<div class="card__media news-card__media placeholder"><span class="news-placeholder__mark">${esc(x.outlet)}</span><span class="news-placeholder">${english?'Summary':'ملخّص'}</span></div>`}<div class="card__body"><p class="card__meta"><span class="chip">${esc(x.outlet)}</span>${useAr?'<span class="chip chip--soon">مترجم آليًا</span>':''}${x.leak?`<span class="chip chip--leak">${english?'Unconfirmed':'غير مؤكد'}</span>`:''}<time datetime="${esc(x.publishedAt)}">${new Date(x.publishedAt).toLocaleString(english?'en-US':'ar-EG',{timeZone:'Africa/Cairo',dateStyle:'medium',timeStyle:'short',numberingSystem:english?'latn':'arab'})}</time></p><h2 class="card__title"><a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(cardTitle)}</a></h2>${useAr?`<p class="news-orig" dir="ltr" lang="en">${esc(x.title)}</p>`:''}<p>${esc(truncateWords(cardSummary,220))}</p><a class="btn btn--ghost" href="${esc(x.link)}" target="_blank" rel="noopener">${english?'Read at source':'اقرأ في المصدر'} ${EXT}</a></div></article>`};
    // Leaks and rumours are split out of the confirmed list. Only headlines from the
    // established outlets above qualify, each keeps its outlet name, and every item is
    // labelled unconfirmed - nothing here is presented as fact.
    const LEAK_RE=/\b(leak(?:s|ed)?|rumou?rs?|datamin(?:e|ed|ing)|allegedly|reportedly|insider|supposedly|job listing|appears to)\b/i;
    const isLeak=x=>LEAK_RE.test(`${x.title} ${x.summary||''}`);
    const leaks=newsItems.filter(isLeak).slice(0,12);
    const confirmed=newsItems.filter(x=>!isLeak(x));
    const arabicItems=confirmed.filter(x=>arabicOutlets.has(x.outlet)).map(newsCard).join('');
    const globalItems=confirmed.filter(x=>!arabicOutlets.has(x.outlet)).map(newsCard).join('');
    const leaksBlock=leaks.length?`<section class="news-group news-group--leaks"><h2>${english?'Leaks and rumours (unconfirmed)':'تسريبات وشائعات (غير مؤكدة)'}</h2><p class="note">${english?'Every item here is a leak or a rumour published by a named outlet. The publisher has not confirmed it, so treat it as unconfirmed. No item appears here without a source.':'كل بند هنا تسريب أو شائعة منشورة في موقع صحفي معروف، والناشر لم يؤكدها، فاعتبرها غير مؤكدة. لا نعرض تسريبًا بلا مصدر.'}</p><div class="grid news-grid">${leaks.map(x=>newsCard({...x,leak:true})).join('')}</div></section>`:'';
    const title=english?'Gaming news':'أخبار الألعاب'; const date=english?'Updated':'آخر تحديث';
    const arabicBlock=english?'Arabic outlets':'من مواقع عربية';
    const globalBlock=english?'International outlets (English)':'من مواقع عالمية (مترجمة للعربية)';
    const groups=english
      ? `<section class="news-group"><h2>${globalBlock}</h2><div class="grid news-grid">${globalItems}</div></section><section class="news-group"><h2>${arabicBlock}</h2><div class="grid news-grid">${arabicItems}</div></section>${leaksBlock}`
      : `<section class="news-group"><h2>${arabicBlock}</h2><div class="grid news-grid">${arabicItems}</div></section><section class="news-group"><h2>${globalBlock}</h2><div class="grid news-grid">${globalItems}</div></section>${leaksBlock}`;
    return layout({title:`${title} — ${BRAND.name}`,description:english?'Latest headlines from official game news feeds.':'أحدث عناوين أخبار الألعاب من خلاصات الناشرين الرسمية.',canonical:abs(english?'en/news/':'news/'),language:english?'en':'ar',direction:english?'ltr':'rtl',english,langHref:abs(english?'news/':'en/news/'),body:`<section class="sec"><div class="wrap"><div class="sec__head"><h1>${title}</h1><p class="sec__sub">${date}: ${esc(english?`${enDate} Cairo time`:new Date(NOW).toLocaleString('ar-EG',{timeZone:'Africa/Cairo',dateStyle:'medium',timeStyle:'short',numberingSystem:'arab'}))} ${english?'': 'بتوقيت القاهرة'} · ${english?'Headlines and short feed summaries. Full articles remain at their original publishers.':'عناوين وملخصات قصيرة. المقالات الكاملة لدى ناشريها الأصليين.'}</p></div>${groups}</div></section>`});
  };
  files.set('news/index.html',newsMarkup(false));
  files.set('en/news/index.html',newsMarkup(true));
  for (const g of all) {
    const related = all.filter((x) => x.slug !== g.slug && (x.store === g.store || x.kind === g.kind)).slice(0, 3);
    files.set(`game/${g.slug}/index.html`, gamePage(g, related));
    files.set(`en/game/${g.slug}/index.html`, gamePage(g, related, true));
  }
  for (const g of GUIDES) files.set(`guides/${g.slug}/index.html`, guidePage(g, GUIDES));
  pageGames.forEach((g, idx) => {
    const related = [pageGames[idx + 1], pageGames[idx + 2], pageGames[idx + 3]].filter(Boolean);
    files.set(`game/${g.slug}/index.html`, bulkGamePage(g, related));
    files.set(`en/game/${g.slug}/index.html`, bulkGamePage(g, related, true));
  });
  if (browser.games.length) {
    files.set('browser/index.html', browserPage(browser.games, false));
    files.set('en/browser/index.html', browserPage(browser.games, true));
  }
  files.set('catalog/index.html', catalogPage({ total: catalogGames.length }));
  files.set('en/catalog/index.html', catalogPage({ english: true, total: catalogGames.length }));
  files.set('deals/index.html', layout({
    title: `عروض وتخفيضات الألعاب | ${SITE.name}`,
    description: 'أقوى تخفيضات الألعاب على Steam وGOG وEpic Games Store بأسعار محوّلة تقديريًا إلى الجنيه المصري.',
    canonical: abs('deals/'),
    body: `<div class="wrap"><nav class="crumbs" aria-label="مسار التنقل"><a href="${rel('')}">الرئيسية</a> › <span>العروض</span></nav><div class="prose" style="padding:18px 0"><h1>عروض وتخفيضات الألعاب</h1><p>${Number(dealRows.length).toLocaleString('ar-EG')} عرض من المتاجر الرسمية، مرتّبة بأكبر خصم. الأسعار محوّلة تقديريًا إلى الجنيه المصري، وسعر المتجر هو النهائي.</p></div></div>` + dealsSection(dealRows, fx) + dealScript,
    langHref: abs('en/deals/'),
  }));
  files.set('en/deals/index.html', layout({
    title: 'Game deals',
    description: 'Current game discounts on Steam, GOG and Epic Games Store, with an estimated EGP price.',
    canonical: abs('en/deals/'),
    language: 'en', direction: 'ltr', english: true,
    body: `<div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/en/">Home</a> › <span>Deals</span></nav><div class="prose" style="padding:18px 0"><h1>Game deals</h1><p>${dealRows.length} current discounts from official stores, sorted by the biggest cut.</p></div></div>` + dealsSection(dealRows, fx, true) + dealScript,
    langHref: abs('deals/'),
  }));

  files.set('guides/index.html', layout({
    title: `أدلة الحصول على الألعاب المجانية | ${SITE.name}`,
    description: 'أدلة مختصرة لطريقة الحصول على الألعاب المجانية من Epic وSteam وPrime Gaming، والفرق بين العروض المؤقتة والمجانية الدائمة.',
    canonical: abs('guides/'),
    body: `<div class="wrap"><nav class="crumbs" aria-label="مسار التنقل"><a href="${rel('')}">الرئيسية</a> › <span>أدلة</span></nav>
      <div class="prose" style="padding:18px 0"><h1>أدلة</h1><p>شرح عملي لطريقة الحصول على الألعاب المجانية من كل متجر، وتجنّب الأخطاء التي تُفقدك العرض.</p>
      <ul>${GUIDES.map((g) => `<li><a href="${rel(`guides/${g.slug}/`)}">${esc(g.title)}</a></li>`).join('')}</ul></div></div>`,
  }));

  files.set('about/index.html', layout({
    title: `عن الموقع | ${SITE.name}`,
    description: 'من نحن، ومن أين نأتي بالبيانات، وكيف نحدّث القائمة، ولماذا لا ننشر روابط غير رسمية.',
    canonical: abs('about/'),
    body: `<div class="wrap"><nav class="crumbs" aria-label="مسار التنقل"><a href="${rel('')}">الرئيسية</a> › <span>عن الموقع</span></nav>
      <div class="prose" style="padding:18px 0"><h1>عن الموقع</h1>
      <p>${esc(SITE.name)} موقع مستقل يجمع الألعاب التي يمكن الحصول عليها مجانًا من المتاجر الرسمية، في صفحة واحدة واضحة بالعربية.</p>
      <h2>من أين تأتي البيانات؟</h2>
      <p>نقرأ العروض من الصفحات الرسمية للمتاجر: واجهة عروض Epic Games Store العامة، صفحة العروض المجانية على Steam، كتالوج GOG، وصفحة الألعاب المجانية على itch.io. لا نستخدم مواقع وسيطة.</p>
      <h2>كم مرة تُحدَّث؟</h2>
      <p>تُعاد قراءة المصادر وتُبنى الصفحات تلقائيًا كل 6 ساعات. يظهر وقت آخر تحديث أعلى الصفحة الرئيسية.</p>
      <h2>ما لا نفعله</h2>
      <ul><li>لا نستضيف ملفات ألعاب ولا ننشر روابط نسخ مقرصنة.</li><li>لا نعرض إعلانات ولا روابط تابعة (affiliate) في هذه النسخة.</li><li>لا نطلب منك أي بيانات دفع.</li></ul>
      <h2>تنبيه</h2>
      <p>المواعيد تُقرأ من المتاجر وقد تتغير. اعتمد دائمًا على صفحة المتجر الرسمية قبل أن تخطط لوقتك.</p></div></div>`,
  }));

  files.set('404.html', layout({
    title: `الصفحة غير موجودة | ${SITE.name}`, description: 'الصفحة التي تبحث عنها غير موجودة.', canonical: abs('404.html'), noindex: true,
    body: `<div class="wrap" style="padding:60px 0"><h1>الصفحة غير موجودة</h1><p>قد يكون العرض انتهى وأُزيلت صفحته. عد إلى <a href="${rel('')}">قائمة الألعاب المجانية</a>.</p></div>`,
  }));

  const urls = [['', '1.0', 'hourly'], ['catalog/', '0.9', 'daily'], ['en/catalog/', '0.9', 'daily'], ['browser/', '0.8', 'daily'], ['en/browser/', '0.8', 'daily'], ['deals/', '0.7', 'hourly'], ['en/deals/', '0.7', 'hourly'], ['guides/', '0.6', 'weekly'], ['about/', '0.4', 'monthly']]
    .concat(GUIDES.map((g) => [`guides/${g.slug}/`, '0.6', 'weekly']))
    .concat(all.flatMap((g) => [[`game/${g.slug}/`, '0.8', 'daily'], [`en/game/${g.slug}/`, '0.8', 'daily']]))
    .concat(pageGames.flatMap((g) => [[`game/${g.slug}/`, '0.6', 'weekly'], [`en/game/${g.slug}/`, '0.6', 'weekly']]), [['news/','0.7','hourly'],['en/news/','0.7','hourly'],['en/','1.0','hourly']]);
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, p, c]) => `<url><loc>${abs(u)}</loc><lastmod>${NOW.toISOString().slice(0, 10)}</lastmod><changefreq>${c}</changefreq><priority>${p}</priority></url>`).join('\n')}
</urlset>`);
  files.set('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('sitemap.xml')}\n`);
  // Covers are the page's weight, and a returning visitor should not re-fetch them:
  // Cloudflare Pages serves everything with max-age=0 unless told otherwise, which
  // made every visit revalidate thousands of images.
  files.set('_headers', `/assets/covers/*\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400\n`);

  files.set('data/news.json', JSON.stringify({updatedAt:NOW.toISOString(),feeds:newsSnapshot.feeds,feedErrors:newsSnapshot.errors,translation:newsSnapshot.translation},null,1));
  files.set('data/deals.json', JSON.stringify({ updatedAt: NOW.toISOString(), fx, deals: dealRows }, null, 1));
  files.set('data/catalog.json', JSON.stringify({ updatedAt: NOW.toISOString(), count: catalogGames.length, games: catalogGames.map((g) => ({ t: g.title, s: g.store, c: g.cover || '', e: g.ea ? 1 : 0, r: g.reviewPercent || 0, n: g.reviewCount || 0, y: g.year || 0, u: g.url, g: pageSlugs.has(g.slug) ? g.slug : '' })) }));
  files.set('data/browser.json', JSON.stringify({ updatedAt: NOW.toISOString(), fetchedAt: browser.fetchedAt, verified: browser.verified, games: browser.games, errors: browser.errors }, null, 1));
  files.set('data/ea.json', JSON.stringify({ updatedAt: NOW.toISOString(), verifiedAt: ea.verifiedAt, games: ea.games, rejected: ea.rejected, errors: ea.errors }, null, 1));
  files.set('data/games.json', JSON.stringify({ updatedAt: NOW.toISOString(), games: all, errors: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.error || null])) }, null, 1));

  // Generated pages are rebuilt every run; the cover cache under docs/assets/covers is kept,
  // so a rebuild only downloads artwork for games that are new since the last one.
  for (const dir of ['game', 'en', 'catalog', 'deals', 'news', 'guides', 'about', 'data']) {
    await fs.rm(path.join(OUT, dir), { recursive: true, force: true });
  }
  for (const file of ['index.html', 'sitemap.xml', 'robots.txt', '404.html', '.nojekyll']) {
    await fs.rm(path.join(OUT, file), { force: true });
  }
  files.set('google0039c70bc75e616c.html', 'google-site-verification: google0039c70bc75e616c.html');
  for (const [rel, content] of files) {
    const f = path.join(OUT, rel);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, content);
  }
  await fs.mkdir(path.join(OUT, 'assets'), { recursive: true });
  for (const entry of await fs.readdir('assets', { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    await fs.copyFile(path.join('assets', entry.name), path.join(OUT, 'assets', entry.name));
  }
  await fs.writeFile(path.join(OUT, '.nojekyll'), '');
  // Search Console HTML verification file: must survive every rebuild.
  await fs.writeFile(path.join(OUT, 'google0039c70bc75e616c.html'), 'google-site-verification: google0039c70bc75e616c.html\n');
  // IndexNow key file (Bing/Yandex/Seznam): must survive every rebuild.
  await fs.writeFile(path.join(OUT, '50b5b84b8f8264d627e6b0cb05e5ca24.txt'), '50b5b84b8f8264d627e6b0cb05e5ca24');
  console.log(`built ${files.size} files | now=${nowGames.length} soon=${soon.length} forever=${forever.length} curated=${all.length} catalog=${catalogGames.length} pages=${pageGames.length*2} deals=${dealRows.length} newsTranslated=${newsSnapshot.translation?.items ?? 0} fx=${fx?.rate ?? 'n/a'}`);
  for (const e of catalogData.errors) console.log('CATALOG SOURCE ERROR', e);
  for (const [k, v] of Object.entries(data)) if (v.error) console.log('SOURCE ERROR', k, v.error);
}
main().catch((e) => { console.error('BUILD FAILED', e); process.exit(1); });
