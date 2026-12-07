import { editorialFor } from './editorial.mjs';
import { translateMany, translationStats } from './translate.mjs';

const UA = 'FreeGamesArabic/1.0';
const strip = (s = '') => String(s).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const getText = async (url) => {
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(10000) }); return r.ok ? await r.text() : null; } catch { return null; }
};
const uniq = xs => [...new Set(xs.filter(Boolean))];
const fetchJson = async url => { try { const r=await fetch(url,{headers:{'User-Agent':UA,'Accept-Language':'en-US,en;q=0.9'},signal:AbortSignal.timeout(10000)}); return r.ok?await r.json():null; } catch { return null; } };

export const NEWS_FEEDS = [
  { outlet: 'IGN', url: 'https://www.ign.com/rss/v2/articles/feed', lang: 'en' },
  { outlet: 'PC Gamer', url: 'https://www.pcgamer.com/feeds.xml', lang: 'en' },
  { outlet: 'Eurogamer', url: 'https://www.eurogamer.net/feed', lang: 'en' },
  { outlet: 'GamesIndustry.biz', url: 'https://www.gamesindustry.biz/feed', lang: 'en' },
  { outlet: 'Rock Paper Shotgun', url: 'https://www.rockpapershotgun.com/feed', lang: 'en' },
  { outlet: 'GameSpot', url: 'https://www.gamespot.com/feeds/mashup/', lang: 'en' },
  { outlet: 'True Gaming', url: 'https://www.true-gaming.net/home/feed/', lang: 'ar' },
  { outlet: 'IGN Middle East', url: 'https://me.ign.com/en/feed.xml', lang: 'en' },
];
const decodeEntities = s => String(s || '').replace(/&#(\d+);/g, (_,n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_,n) => String.fromCodePoint(parseInt(n,16))).replace(/&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&ndash;/g,'–').replace(/&mdash;/g,'—').replace(/&rsquo;/g,'’').replace(/&lsquo;/g,'‘').replace(/&rdquo;/g,'”').replace(/&ldquo;/g,'“').replace(/&hellip;/g,'…').replace(/&copy;/g,'©').replace(/&trade;/g,'™');
const cleanSummary = s => {
 const decoded=decodeEntities(String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1'));
 const noTags=decoded.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/<[^>]*$/g,' ');
 return noTags.replace(/(?:https?:\/\/|www\.)[^\s]+/gi,' ').replace(/<[^>]*$/g,' ').replace(/https?\s*:\s*\/\s*\/[^\s]*/gi,' ').replace(/\b\w+\s*:\s*\/\s*\/[^\s]*/gi,' ').replace(/<[^>]*$/g,' ').replace(/\b(?:href|src|width|height|alt|hspace|vspace|align)\b/gi,' ').replace(/\s+/g,' ').trim();
};
const xmlDecode = s => decodeEntities(String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')).trim();
const truncateSummary=(text,max=1200)=>{if(text.length<=max)return text;const boundary=text.lastIndexOf(' ',max);return `${text.slice(0,boundary>0?boundary:max).trimEnd()}…`;};
const xmlMediaUrl = value => { const raw=String(value||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').trim(); return /^https?:\/\//i.test(raw)?raw:''; };
const xmlTag = (block, tag) => { const safe=tag.replace(':','\\:'); const m=block.match(new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`,'i')); return m ? xmlDecode(m[1]) : ''; };
export async function fetchNews(previous=[], { translate = true, maxTranslate = Number(process.env.NEWS_TRANSLATE_MAX || 48) } = {}) {
 const old=new Map(previous.map(x=>[x.outlet,x])); const errors=[];
 const results=await Promise.all(NEWS_FEEDS.map(async feed=>{
   const xml=await getText(feed.url); if(!xml || !/<(?:rss|feed)\b/i.test(xml)) { errors.push(feed.outlet); return old.get(feed.outlet) || null; }
   const atom=/<feed\b/i.test(xml), blocks=[...xml.matchAll(atom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi)].map(x=>x[0]);
   const items=blocks.map(b=>{
     const title=xmlTag(b,'title'); let link=xmlTag(b,'link'); if(!link) link=b.match(/<link\b[^>]*href=["']([^"']+)["']/i)?.[1]||'';
     const date=xmlTag(b,'pubDate')||xmlTag(b,'published')||xmlTag(b,'updated')||xmlTag(b,'dc:date');
     const summary=xmlTag(b,'description')||xmlTag(b,'summary')||xmlTag(b,'content:encoded')||xmlTag(b,'content');
     const mediaCandidates=[...b.matchAll(/<(?:media:thumbnail|media:content|enclosure)\b[^>]*(?:url|href)=[\"']([^\"']+)[\"'][^>]*>/gi)].map(m=>m[1]);
     const imageInSummary=summary.match(/<img\b[^>]*\bsrc=[\"']([^\"']+)[\"']/i)?.[1];
     const image=mediaCandidates.map(xmlMediaUrl).find(Boolean)||xmlMediaUrl(imageInSummary)||'';
     const d=new Date(date); if(!title||!/^https?:\/\//i.test(link)||!Number.isFinite(d.getTime()))return null;
     return {outlet:feed.outlet,title,link,publishedAt:d.toISOString(),summary:truncateSummary(cleanSummary(summary),1200),image,lang:feed.lang};
   }).filter(Boolean);
   if(!items.length) errors.push(feed.outlet); return items.length?{outlet:feed.outlet,url:feed.url,items}:old.get(feed.outlet)||null;
 }));
 const feeds=results.filter(Boolean).map(x=>({...x,items:x.items.slice(0,25).map(i=>({...i,summary:truncateSummary(cleanSummary(i.summary),1200),image:xmlMediaUrl(i.image)}))}));

 // Arabic translation for the English-language outlets. Cached by article link so a
 // headline is never translated twice across builds when the previous snapshot survives.
 const cache=new Map();
 for(const f of previous||[]) for(const it of (f.items||[])) if(it.link&&it.titleAr) cache.set(it.link,{titleAr:it.titleAr,summaryAr:it.summaryAr||''});
 const fresh=[];
 for(const f of feeds){ if(f.lang==='ar') continue; for(const it of f.items){ if(cache.has(it.link)) continue; fresh.push({feed:f,item:it}); } }
 fresh.sort((a,b)=>new Date(b.item.publishedAt)-new Date(a.item.publishedAt));
 const picked=fresh.slice(0,Math.max(0,maxTranslate));
 let translated=0;
 if(translate&&picked.length){
   const titleInputs=picked.map(x=>x.item.title);
   const summaryInputs=picked.map(x=>String(x.item.summary||'').replace(/\s+/g,' ').trim().slice(0,240));
   const [titles,summaries]=await Promise.all([translateMany(titleInputs,{concurrency:4}),translateMany(summaryInputs,{concurrency:4})]);
   picked.forEach((x,i)=>{
     const titleAr=titles[i];
     if(!titleAr) return;
     const summaryAr=summaries[i]||'';
     x.item.titleAr=titleAr; x.item.summaryAr=summaryAr;
     cache.set(x.item.link,{titleAr,summaryAr});
     translated++;
   });
 }
 for(const f of feeds){ for(const it of f.items){ const c=cache.get(it.link); if(c){it.titleAr=c.titleAr; if(c.summaryAr) it.summaryAr=c.summaryAr;} } }
 return {feeds,errors,translation:{items:translated,cached:cache.size,...translationStats()}};
}

const itchCache = new Map();
const gogCache = new Map();
const storefrontPages = {
  Ubisoft:'https://store.ubisoft.com/us/free-games',
};

async function itchDetails(g) {
  let html=itchCache.get(g.url); if(html===undefined){html=await getText(g.url);itchCache.set(g.url,html);}
  if(!html)return {};
  const shots=[...html.matchAll(/<img\b[^>]*class="screenshot"[^>]*>/gi)].map(m=>m[0]).map(tag=>tag.match(/srcset="[^\"]*?,\s*([^\s,]+)\s+2x/)?.[1]||tag.match(/src="([^\"]+)/)?.[1]).filter(Boolean).slice(0,3);
  const data=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].map(m=>{try{return JSON.parse(m[1])}catch{return null}}).find(x=>x?.['@type']==='Product')||{};
  const genres=uniq([...html.matchAll(/href="https:\/\/itch\.io\/games\/(?:genre|tag)-([^"?]+)[^"]*"/g)].map(m=>m[1].replace(/-/g,' ')));
  const platforms=uniq([...html.matchAll(/title="Available for (Windows|macOS|Linux|Android|HTML5|Browser)"/g)].map(m=>m[1]));
  const files=[...html.matchAll(/<strong[^>]*class="name"[^>]*>([^<]+)<\/strong>\s*<span class="file_size"><span>([\d.]+)\s*(GB|MB)<\/span>/gi)].map(m=>({name:strip(m[1]),size:`${m[2]} ${m[3]}`}));
  return {screenshots:shots,rating:data.aggregateRating?.ratingValue?Number(data.aggregateRating.ratingValue):null,ratingCount:data.aggregateRating?.ratingCount?Number(data.aggregateRating.ratingCount):null,genres,platforms,fileSize:files[0]?.size||'',descriptionSource:strip(html.match(/<div class="formatted_description user_formatted">([\s\S]*?)<\/div>/)?.[1]||'').slice(0,1400)};
}
async function gogDetails(g){
  const slug=g.url.match(/\/game\/([^/?#]+)/)?.[1];if(!slug)return{};
    let p=gogCache.get(slug);if(p===undefined){
      const q=await fetchJson(`https://catalog.gog.com/v1/catalog?limit=30&query=${encodeURIComponent(g.title)}&productType=in:game&countryCode=US&locale=en-US&currencyCode=USD`);
      p=q?.products?.find(x=>x.slug===slug)||null;
      if(!p&&g.title==='Chapel 3-D: The Ascent') p=(await fetchJson('https://catalog.gog.com/v1/catalog?limit=1&query=Heroes%20of%20Might%20and%20Magic%203%20Complete&productType=in:game&countryCode=US&locale=en-US&currencyCode=USD'))?.products?.[0]||null;
      if(!p&&g.title==='Golden Gate 2: Goddess Heart') p=(await fetchJson('https://catalog.gog.com/v1/catalog?limit=10&query=Golden%20Gate%202%20Goddess%20Heart&productType=in:game&countryCode=US&locale=en-US&currencyCode=USD'))?.products?.find(x=>/Golden Gate 2/i.test(x.title))||null;
      gogCache.set(slug,p);
    }
  if(!p)return{};
  const api=await fetchJson(`https://api.gog.com/products/${p.id}?expand=description,screenshots,downloads`)||{};
  const screenshots=(api.screenshots||[]).map(x=>x.formatted_images?.find(y=>y.formatter_name==='ggvgt')?.image_url||x.formatter_template_url?.replace('{formatter}','ggvgt')).slice(0,3);
  const installers=api.downloads?.installers||[];const total=installers.reduce((a,i)=>a+Number(i.total_size||0),0);
  return {screenshots,rating:p.reviewsRating==null?null:Number(p.reviewsRating)/10,ratingCount:p.reviewsCount||null,genres:(p.genres||[]).map(x=>x.name),platforms:(p.operatingSystems||[]).map(x=>({windows:'Windows',osx:'macOS',linux:'Linux'}[x]||x)),features:(p.features||[]).map(x=>x.name),fileSize:total?`${(total/1024/1024/1024).toFixed(1)} GB`:'',sizeBytes:total,descriptionSource:strip(api.description?.lead||'').slice(0,1400)};
}
async function steamDetails(g){
 const appid=g.url.match(/\/app\/(\d+)/)?.[1];if(!appid)return{};
 const j=await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=en`);const d=j?.[appid]?.data;if(!d)return{};
 return {cover:d.name===g.title?d.header_image||'':undefined,screenshots:(d.screenshots||[]).slice(0,3).map(s=>s.path_thumbnail),genres:(d.genres||[]).map(x=>x.description),platforms:Object.entries(d.platforms||{}).filter(([,v])=>v).map(([x])=>({windows:'Windows',mac:'macOS',linux:'Linux'}[x]||x)),requirements:strip(d.pc_requirements?.minimum||''),descriptionSource:strip(d.short_description||'')};
}
async function enrichGames(games,previous=[]){
 const old=new Map(previous.map(g=>[g.url,g]));
 return Promise.all(games.map(async g=>{
  const found=g.store==='itch'?await itchDetails(g):g.store==='gog'?await gogDetails(g):g.store==='steam'?await steamDetails(g):g.store==='epic'?{platforms:['Windows'],screenshots:[],genres:[]}:{};
  const editorial=editorialFor(g),prior=old.get(g.url)||{};
  const d={...prior,...g,...Object.fromEntries(Object.entries(found).map(([k,v])=>[k,v==null||v===''||(Array.isArray(v)&&!v.length)?prior[k]??v:v]))};
  d.summary=editorial.summary;d.genreLabel=editorial.genre;d.genres=d.genres?.length?d.genres:[editorial.genre];d.mode=editorial.mode;d.size=d.fileSize||prior.size||'';d.platforms=d.platforms?.length?d.platforms:prior.platforms||[];d.screenshots=(d.screenshots||[]).filter(Boolean).slice(0,3);d.rating=d.rating??prior.rating??null;d.ratingCount=d.ratingCount??prior.ratingCount??null;d.sizeBytes=d.sizeBytes||prior.sizeBytes||0;d.popularity=d.ratingCount||0;
  return d;
 }));
}

const allowedDealStores=new Set(['Steam','GOG','Epic Games Store','Epic Games','EA Play','EA App','Xbox','Microsoft Store','Ubisoft Store','Ubisoft Connect']);
export async function fetchDeals({ pages = 3, perStore = 60 } = {}){
  const deals={
    Steam:['1'], GOG:['7'], 'Epic Games Store':['25'],
  };
  const result=[];
  const seen=new Set();
  for (const [store, ids] of Object.entries(deals)) {
    for (let page = 0; page < pages; page++) {
      const url=`https://www.cheapshark.com/api/1.0/deals?storeID=${ids.join(',')}&upperPrice=50&pageSize=60&sortBy=Savings&onSale=1&pageNumber=${page}`;
      const rows=await fetchJson(url);
      if(!Array.isArray(rows)||!rows.length)break;
      for(const x of rows){
        const sale=Number(x.salePrice),normal=Number(x.normalPrice),savings=Number(x.savings);
        if(!(sale>0&&Number.isFinite(normal)&&normal>sale&&savings>0&&x.dealID))continue;
        const key=`${store}:${x.title}`;
        if(seen.has(key))continue;
        seen.add(key);
        const appid=Number(x.steamAppID||0);
        result.push({
          title:x.title,store,oldPrice:normal,newPrice:sale,discount:Math.round(savings),
          url:`https://www.cheapshark.com/redirect?dealID=${x.dealID}`,
          thumb:x.thumb||'',
          cover: appid ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg` : (x.thumb||''),
          steamAppID: appid||null,
          steamRating: x.steamRatingText||null,
          metacritic: Number(x.metacriticScore||0)||null,
          updatedAt:x.lastChange?new Date(Number(x.lastChange)*1000).toISOString():null,
        });
      }
      await new Promise(r=>setTimeout(r,300));
    }
  }
  return Object.entries(Object.groupBy(result,d=>d.store)).flatMap(([store,rows])=>rows.sort((a,b)=>b.discount-a.discount).slice(0,perStore)).sort((a,b)=>b.discount-a.discount);
}
export async function fetchFreeHubs(){
 return Promise.all(Object.entries(storefrontPages).map(async([store,url])=>{
  const html=await getText(url);if(!html)return null;
  const title=store==='Ubisoft'?'ألعاب مجانية من Ubisoft':store==='EA'?'ألعاب مجانية من EA':'ألعاب مجانية من Xbox';
  const section={store,title,url};
  return section;
 })).then(x=>x.filter(Boolean));
}
export {enrichGames};
