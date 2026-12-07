// Click tracking endpoint. The site's pages send {k,g,n,s,l} on a download or
// play click; rows land in the D1 database bound as EVENTS and are read back by
// /api/stats for the owner's panel. Page views stay in Cloudflare's RUM data and
// are not touched by this.
// Dedupe: the row id is session + kind + game, so a second click on the same
// game in the same visitor session is ignored even if the browser retries.

let schemaReady = null;

function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.EVENTS
      .exec(
        "CREATE TABLE IF NOT EXISTS clicks (id TEXT PRIMARY KEY, kind TEXT NOT NULL, game TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ar', day TEXT NOT NULL, ts TEXT NOT NULL);" +
          'CREATE INDEX IF NOT EXISTS clicks_kind_day ON clicks (kind, day);'
      )
      .catch(() => {
        schemaReady = null;
      });
  }
  return schemaReady;
}

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

export async function onRequestPost({ request, env }) {
  if (!env.EVENTS) return new Response(null, { status: 204 });
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(null, { status: 400 });
  }
  if (body && body.t === 1) return new Response(null, { status: 204 }); // verification run, not counted
  const kind = body && body.k === 'download' ? 'download' : body && body.k === 'play' ? 'play' : '';
  const game = clip(body && body.g, 300);
  const sid = clip(body && body.s, 64);
  if (!kind || !game || !sid) return new Response(null, { status: 204 });

  const now = new Date();
  try {
    await ensureSchema(env);
    await env.EVENTS.prepare(
      'INSERT OR IGNORE INTO clicks (id, kind, game, name, lang, day, ts) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(
        sid + ':' + kind + ':' + game,
        kind,
        game,
        clip(body.n, 300),
        body.l === 'en' ? 'en' : 'ar',
        now.toISOString().slice(0, 10),
        now.toISOString()
      )
      .run();
  } catch (e) {
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 204 });
}
