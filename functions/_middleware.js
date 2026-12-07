// Some visitors arrive on a path that does not exist (the Arabic word for
// "nothing", usually from a shared link) and get a 404. Send those requests to
// the catalog instead, in whichever language the URL was under.

const DEAD_SEGMENT = 'مفيش';

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;

  // Fast path: a plain ASCII path cannot carry the Arabic segment.
  if (!/[^\x20-\x7e]/.test(path) && !path.includes('%')) return context.next();

  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch (e) {
    // malformed escape: fall through with the raw path
  }

  const segments = decoded.split('/').filter(Boolean);
  if (!segments.length || segments[segments.length - 1] !== DEAD_SEGMENT) return context.next();

  const english = segments[0].toLowerCase() === 'en';
  return Response.redirect(url.origin + (english ? '/en/catalog/' : '/catalog/'), 301);
}
