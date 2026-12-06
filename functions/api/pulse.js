/* ─────────────────────────────────────────────────────────────────────────
   Visitor counter backend (Cloudflare Pages Function)  →  /api/pulse

   Same behaviour as the old netlify/functions/pulse.mjs, with the Netlify
   Blobs stores swapped for three small tables in a Cloudflare D1 database,
   bound to this project as COUNTER (Pages project > Settings > Bindings).

   Returns JSON { total, live }:
     • total — lifetime visit count (incremented ONCE per session id)
     • live  — sessions that have pinged within the last 45s ("online now")

   NOT COUNTED (still get {total, live} back so their widget renders):
     • ?x=1 — self-excluded browsers (localStorage ts_off, set on /me) and
       navigator.webdriver clients; the flag is set by ticker.js
     • bot User-Agents (or no UA at all)

   On any failure (including a missing COUNTER binding) it returns 500 and
   the front-end silently leaves the widget hidden.

   Tables (created once in the D1 dashboard console, see the move guide):
     stats    (k TEXT PRIMARY KEY, v INTEGER NOT NULL)   -- 'total-2' row
     seen     (sid TEXT PRIMARY KEY, ts INTEGER NOT NULL) -- dedupe total
     presence (sid TEXT PRIMARY KEY, ts INTEGER NOT NULL) -- live now
   ──────────────────────────────────────────────────────────────────────── */

const WINDOW_MS = 45_000;   // a session counts as "live" if seen within 45s

// EPOCH 2 — same key as the Netlify version; the move guide seeds this row
// with Netlify's last number at cutover.
const TOTAL_KEY = "total-2";

// Server-side bot filter, unchanged from the Netlify version.
const BOT_RE =
  /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|monitor|preview|scrape|python-requests|python-httpx|httpclient|axios|node-fetch|go-http-client|curl\/|wget\//i;

const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

export async function onRequestGet({ request, env }) {
  try {
    const db = env.COUNTER;
    if (!db) throw new Error("COUNTER binding missing");

    const url = new URL(request.url);
    const sid = (
      url.searchParams.get("sid") || "anon-" + Math.random().toString(36).slice(2)
    ).slice(0, 64);
    const now = Date.now();

    const ua = request.headers.get("user-agent") || "";
    const noCount = url.searchParams.get("x") === "1" || !ua || BOT_RE.test(ua);

    if (!noCount) {
      // total: +1 only the first time this sid is ever seen
      const r = await db
        .prepare("INSERT OR IGNORE INTO seen (sid, ts) VALUES (?, ?)")
        .bind(sid, now)
        .run();
      if (r.meta && r.meta.changes === 1) {
        await db.prepare("UPDATE stats SET v = v + 1 WHERE k = ?").bind(TOTAL_KEY).run();
      }
      // live presence: heartbeat upsert
      await db
        .prepare("INSERT OR REPLACE INTO presence (sid, ts) VALUES (?, ?)")
        .bind(sid, now)
        .run();
    }

    const cutoff = now - WINDOW_MS;
    await db.prepare("DELETE FROM presence WHERE ts < ?").bind(cutoff).run();

    const t = await db.prepare("SELECT v FROM stats WHERE k = ?").bind(TOTAL_KEY).first();
    const l = await db
      .prepare("SELECT COUNT(*) AS n FROM presence WHERE ts >= ?")
      .bind(cutoff)
      .first();

    const total = t && typeof t.v === "number" ? t.v : 0;
    const live = l && typeof l.n === "number" ? l.n : 0;

    return new Response(JSON.stringify({ total, live: Math.max(live, 1) }), {
      headers: HEADERS,
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: "counter unavailable" }), {
      status: 500,
      headers: HEADERS,
    });
  }
}
