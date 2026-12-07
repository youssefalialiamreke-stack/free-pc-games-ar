// Unique-visitor endpoint. Each browser sends one ping per Cairo day carrying a
// random id it keeps locally; this counts that browser once for the day and once
// overall. No personal data is stored, and nothing is read from the visitor.
// A ping marked as a test is dropped, so verification runs do not inflate the
// first real number.

let schemaReady = null;

function cairoDay(d) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
}

function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.EVENTS
      .exec(
        'CREATE TABLE IF NOT EXISTS visitors (uid TEXT PRIMARY KEY, first_day TEXT NOT NULL, first_ts TEXT NOT NULL, last_day TEXT NOT NULL, last_ts TEXT NOT NULL);' +
          'CREATE TABLE IF NOT EXISTS visitor_days (day TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (day, uid));'
      )
      .catch(() => {
        schemaReady = null;
      });
  }
  return schemaReady;
}

export async function onRequestPost({ request, env }) {
  if (!env.EVENTS) return new Response(null, { status: 204 });
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(null, { status: 400 });
  }
  if (body && body.t === 1) return new Response(null, { status: 204 });
  const uid = String((body && body.u) || '').trim().slice(0, 64);
  if (!uid) return new Response(null, { status: 204 });

  const now = new Date();
  const day = cairoDay(now);
  const ts = now.toISOString();
  try {
    await ensureSchema(env);
    await env.EVENTS.batch([
      env.EVENTS.prepare('INSERT OR IGNORE INTO visitor_days (day, uid) VALUES (?, ?)').bind(day, uid),
      env.EVENTS
        .prepare(
          'INSERT INTO visitors (uid, first_day, first_ts, last_day, last_ts) VALUES (?, ?, ?, ?, ?) ' +
            'ON CONFLICT(uid) DO UPDATE SET last_day = excluded.last_day, last_ts = excluded.last_ts'
        )
        .bind(uid, day, ts, day, ts),
    ]);
  } catch (e) {
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 204 });
}
