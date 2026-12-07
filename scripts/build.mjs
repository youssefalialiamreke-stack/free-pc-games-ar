import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { collect } from './sources.mjs';
import { SITE, STORES, esc, abs, rel, EXT, arDate, arDateTime, deadlineText, chipClass, layout, card, section } from './render.mjs';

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

function gamePage(g, related) {
  const s = STORES[g.store];
  const title = `${g.title} — مجانًا على ${s.name}`;
  const desc = g.kind === 'permanent'
    ? `لعبة ${g.title} مجانية بشكل دائم على ${s.name}. تفاصيل اللعبة ورابط مباشر للصفحة الرسمية.`
    : `احصل على ${g.title} مجانًا من ${s.name} قبل ${arDate(g.endsAt || g.startsAt)}. الرابط الرسمي والتفاصيل.`;
  const facts = [];
  facts.push(['المتجر', `<a href="${s.home}" rel="noopener" target="_blank">${esc(s.name)}</a>`]);
  if (g.kind === 'claim' && g.endsAt) facts.push(['ينتهي العرض', `${arDate(g.endsAt)} — ${esc(deadlineText(g))}`]);
  if (g.kind === 'soon' && g.startsAt) facts.push(['يبدأ العرض', `${arDate(g.startsAt)} — ${arDate(g.endsAt)}`]);
  if (g.kind === 'permanent') facts.push(['التوفر', 'مجانية بشكل دائم']);
  if (g.worth) facts.push(['القيمة الأصلية', esc(g.worth)]);

  const jsonld = [
    {
      '@context': 'https://schema.org', '@type': 'VideoGame', name: g.title, url: abs(`game/${g.slug}/`),
      image: g.cover, applicationCategory: 'Game', operatingSystem: 'Windows, macOS, Linux',
      offers: {
        '@type': 'Offer', price: '0', priceCurrency: 'USD',
        availability: 'https://schema.org/InStock', url: g.url,
        ...(g.kind === 'claim' && g.endsAt ? { validThrough: g.endsAt } : {}),
        seller: { '@type': 'Organization', name: s.name, url: s.home },
      },
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: abs('') },
        { '@type': 'ListItem', position: 2, name: s.name, item: abs('') },
        { '@type': 'ListItem', position: 3, name: g.title, item: abs(`game/${g.slug}/`) },
      ],
    },
  ];

  const body = `
<div class="wrap">
  <nav class="crumbs" aria-label="مسار التنقل"><a href="${rel('')}">الرئيسية</a> › <a href="${rel('')}">${esc(s.name)}</a> › <span>${esc(g.title)}</span></nav>
  <div class="gp">
    <div class="gp__cover"><img src="${esc(g.cover)}" alt="غلاف لعبة ${esc(g.title)}" width="960" height="540" referrerpolicy="no-referrer"></div>
    <div>
      <h1>${esc(g.title)}</h1>
      <p class="card__meta" style="margin:0 0 16px"><span class="store" style="position:static;--c:${s.color}">${esc(s.short)}</span> <span class="${chipClass(g)}">${esc(deadlineText(g))}</span></p>
      <ul class="facts">
        ${facts.map(([k, v]) => `<li><b>${esc(k)}</b><span>${v}</span></li>`).join('\n        ')}
      </ul>
      <div class="cta">
        <a class="btn" href="${esc(g.url)}" rel="noopener" target="_blank">احصل عليها من ${esc(s.name)} ${EXT}</a>
        <a class="btn btn--ghost" href="${rel('')}">كل الألعاب المجانية</a>
      </div>
    </div>
  </div>
  <div class="prose">
    <h2>كيف تحصل على ${esc(g.title)} مجانًا</h2>
    <ol>${(STEPS[g.store] || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    ${g.description ? `<h2>عن اللعبة</h2><p class="desc" dir="ltr" lang="en">${esc(g.description)}</p><p class="note">الوصف مأخوذ من صفحة اللعبة الرسمية على ${esc(s.name)}.</p>` : ''}
    <h2>هل تبقى اللعبة بعد انتهاء العرض؟</h2>
    <p>${g.kind === 'permanent' ? 'نعم، هذه اللعبة مجانية بشكل دائم وليست عرضًا مؤقتًا، ويمكنك تحميلها في أي وقت.' : 'نعم. بمجرد إضافتها إلى حسابك خلال فترة العرض تبقى في مكتبتك ولا تُسحب منك، ويمكنك تثبيتها في أي وقت لاحق.'}</p>
    <p>نحدّث هذه الصفحة تلقائيًا من الصفحات الرسمية للمتاجر، وقد يتغير الموعد أو ينتهي العرض قبل الموعد المعلن، لذا راجع صفحة المتجر قبل الاعتماد على الموعد.</p>
  </div>
  ${related.length ? `<section class="sec"><div class="sec__head"><h2>ألعاب مجانية أخرى</h2></div><div class="grid">${related.map(card).join('\n')}</div></section>` : ''}
</div>`;
  return layout({ title: `${title} | ${SITE.name}`, description: desc, canonical: abs(`game/${g.slug}/`), body, jsonld, ogImage: g.cover, ogType: 'article' });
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

async function main() {
  let prev = [];
  try {
    prev = JSON.parse(await fs.readFile(path.join(OUT, 'data/games.json'), 'utf8')).games || [];
  } catch {}
  const data = await collect();
  const all = [];
  const seen = new Set();
  const push = (g) => {
    if (!g.title || !g.url) return;
    if (g.kind === 'claim' && g.endsAt && new Date(g.endsAt) < NOW) return;
    if (seen.has(g.url)) return;
    seen.add(g.url);
    let slug = `${g.store}-${slugify(g.title)}`;
    let i = 2;
    while (all.some((x) => x.slug === slug)) slug = `${g.store}-${slugify(g.title)}-${i++}`;
    all.push({ ...g, slug, page: rel(`game/${slug}/`) });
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
  const hero = `<section class="hero"><div class="wrap">
    <h1>ألعاب الكمبيوتر المجانية الآن</h1>
    <p>كل ما يمكنك الحصول عليه مجانًا من المتاجر الرسمية: Epic Games Store، Steam، GOG، وitch.io. لكل لعبة صورة، والمتجر، وآخر موعد للحصول عليها، ورابط مباشر لصفحتها الرسمية.</p>
    <div class="stamp"><span class="dot"></span><span>آخر تحديث: ${esc(updated)} بتوقيت القاهرة</span><span class="pill">${all.filter((g) => g.kind !== 'soon').length} لعبة في القائمة</span><span class="pill">تحديث تلقائي كل 6 ساعات</span></div>
  </div></section>`;

  const indexBody = hero
    + section({ id: 'now', title: 'متاحة الآن — أضفها قبل انتهاء العرض', sub: 'عروض مؤقتة من المتاجر الرسمية. أضف اللعبة إلى حسابك خلال المدة المذكورة لتبقى في مكتبتك.', games: nowGames })
    + (soon.length ? section({ id: 'soon', title: 'قريبًا', sub: 'عروض تبدأ خلال الأيام القادمة، حتى تخطط لها مسبقًا.', games: soon }) : '')
    + section({ id: 'forever', title: 'مجانية دائمًا', sub: 'ألعاب يمكنك تحميلها في أي وقت دون مقابل، وليست عروضًا مؤقتة.', games: forever })
    + `<section class="sec" id="prime"><div class="wrap"><div class="sec__head"><h2>Prime Gaming</h2></div><div class="grid">${primeCard}</div></div></section>`
    + `<section class="sec" id="faq"><div class="wrap"><div class="sec__head"><h2>أسئلة شائعة</h2></div><div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
    <p class="note">المصادر: <a href="https://store.epicgames.com/free-games" rel="noopener" target="_blank">Epic Games Store</a> · <a href="https://store.steampowered.com/search/?maxprice=free&amp;specials=1" rel="noopener" target="_blank">Steam</a> · <a href="https://www.gog.com/en/games?priceRange=0,0" rel="noopener" target="_blank">GOG</a> · <a href="https://itch.io/games/free" rel="noopener" target="_blank">itch.io</a></p></div></section>`;

  const indexJsonLd = [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: abs(''), inLanguage: 'ar', description: SITE.tagline },
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: 'ألعاب مجانية متاحة الآن', numberOfItems: all.length,
      itemListElement: all.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: g.page, name: g.title })),
    },
  ];

  const home = layout({
    title: 'ألعاب كمبيوتر مجانية الآن — Epic وSteam وGOG وitch.io',
    description: `قائمة محدّثة تلقائيًا بالألعاب المجانية على Epic Games Store وSteam وGOG وitch.io: الصورة، المتجر، آخر موعد للحصول عليها، والرابط الرسمي. آخر تحديث ${arDate(NOW.toISOString())}.`,
    canonical: abs(''),
    body: indexBody,
    jsonld: indexJsonLd,
  });

  const files = new Map();
  files.set('index.html', home);
  for (const g of all) {
    const related = all.filter((x) => x.slug !== g.slug && (x.store === g.store || x.kind === g.kind)).slice(0, 3);
    files.set(`game/${g.slug}/index.html`, gamePage(g, related));
  }
  for (const g of GUIDES) files.set(`guides/${g.slug}/index.html`, guidePage(g, GUIDES));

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

  const urls = [['', '1.0', 'hourly'], ['guides/', '0.6', 'weekly'], ['about/', '0.4', 'monthly']]
    .concat(GUIDES.map((g) => [`guides/${g.slug}/`, '0.6', 'weekly']))
    .concat(all.map((g) => [`game/${g.slug}/`, '0.8', 'daily']));
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, p, c]) => `<url><loc>${abs(u)}</loc><lastmod>${NOW.toISOString().slice(0, 10)}</lastmod><changefreq>${c}</changefreq><priority>${p}</priority></url>`).join('\n')}
</urlset>`);
  files.set('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('sitemap.xml')}\n`);
  files.set('data/games.json', JSON.stringify({ updatedAt: NOW.toISOString(), games: all, errors: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.error || null])) }, null, 1));

  await fs.rm(OUT, { recursive: true, force: true });
  for (const [rel, content] of files) {
    const f = path.join(OUT, rel);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, content);
  }
  await fs.mkdir(path.join(OUT, 'assets'), { recursive: true });
  for (const f of await fs.readdir('assets')) {
    await fs.copyFile(path.join('assets', f), path.join(OUT, 'assets', f));
  }
  await fs.writeFile(path.join(OUT, '.nojekyll'), '');
  // Search Console HTML verification file: must survive every rebuild.
  await fs.writeFile(path.join(OUT, 'google0039c70bc75e616c.html'), 'google-site-verification: google0039c70bc75e616c.html\n');
  console.log(`built ${files.size} files | now=${nowGames.length} soon=${soon.length} forever=${forever.length} total=${all.length}`);
  for (const [k, v] of Object.entries(data)) if (v.error) console.log('SOURCE ERROR', k, v.error);
}
main().catch((e) => { console.error('BUILD FAILED', e); process.exit(1); });
