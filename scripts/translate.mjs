// Free machine translation for the Arabic news section.
// No API key, no paid plan: Google's public translate endpoint first,
// MyMemory as a fallback. Every call is best-effort: a failed translation
// returns null and the build keeps the English original.

const UA = 'FreeGamesArabic/1.0 (+https://tahmil-al3ab.pages.dev)';
const GOOGLE = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&format=text';
const MYMEMORY = 'https://api.mymemory.translated.net/get';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let googleRequests = 0;
let googleFailures = 0;
let memoryRequests = 0;
let charsSent = 0;

async function googleOne(text, attempt = 0) {
  const url = `${GOOGLE}&q=${encodeURIComponent(text)}`;
  googleRequests += 1;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`http ${r.status}`);
    const j = await r.json();
    const out = (j?.[0] || []).map((x) => (x && x[0]) || '').join('').trim();
    if (!out) throw new Error('empty translation');
    return out;
  } catch (e) {
    if (attempt < 2) {
      await sleep(900 * (attempt + 1));
      return googleOne(text, attempt + 1);
    }
    googleFailures += 1;
    return null;
  }
}

async function myMemoryOne(text) {
  memoryRequests += 1;
  try {
    const url = `${MYMEMORY}?q=${encodeURIComponent(text.slice(0, 480))}&langpair=en|ar`;
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const j = await r.json();
    const out = j?.responseData?.translatedText;
    if (!out || typeof out !== 'string') return null;
    if (/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) return null;
    if (!/[\u0600-\u06FF]/.test(out)) return null;
    return out.trim();
  } catch {
    return null;
  }
}

/** Translate one English string to Arabic. Returns null when no free route worked. */
export async function translateOne(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (/^[\s\S]*[\u0600-\u06FF]/.test(clean) && !/[A-Za-z]{3,}/.test(clean)) return clean; // already Arabic
  charsSent += clean.length;
  const g = await googleOne(clean);
  if (g && /[\u0600-\u06FF]/.test(g)) return g;
  const m = await myMemoryOne(clean);
  return m || null;
}

/** Translate many strings with a small concurrency limit; order is preserved. */
export async function translateMany(texts, { concurrency = 4 } = {}) {
  const out = new Array(texts.length).fill(null);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, texts.length) }, async () => {
    while (cursor < texts.length) {
      const i = cursor++;
      out[i] = await translateOne(texts[i]);
      if (i % 10 === 9) await sleep(250);
    }
  });
  await Promise.all(workers);
  return out;
}

export function translationStats() {
  return { chars: charsSent, googleRequests, googleFailures, myMemoryRequests: memoryRequests };
}
