/* Kiné sur téléphone : sert les cours depuis l'espace en ligne privé, avec un cache pour le hors-ligne */
const U = "https://exhwkkucnkdwsqbrblln.supabase.co", K = "sb_publishable_HxGfOrJfSR1eGoBXJqFdaQ_Lb7D2Xmv";
const BASE = new URL("./app/", self.registration.scope).pathname;
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", woff2: "font/woff2", woff: "font/woff", bin: "application/octet-stream", wasm: "application/wasm" };
let TOK = null;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("message", e => { if (e.data && e.data.tok) TOK = e.data.tok; });
async function tok() {
  if (TOK) return TOK;
  try { const c = await caches.open("kine-auth"); const r = await c.match(new URL("./__tok", self.registration.scope).href); if (r) TOK = (await r.json()).a; } catch (e) {}
  return TOK;
}
function key(p) { return p.split("/").map(s => s.replace(/[^A-Za-z0-9_.\-]/g, c => "~" + c.codePointAt(0).toString(16) + "~")).join("/"); }
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET" || !u.pathname.startsWith(BASE)) return;
  let p = decodeURIComponent(u.pathname.slice(BASE.length));
  if (!p || p.endsWith("/")) p += "index.html";
  e.respondWith(serve(p));
});
async function fromNet(p, c, ck) {
  let t = await tok();
  if (!t) return new Response("<p style='font:16px system-ui;padding:24px'>Connecte-toi d'abord : <a href='" + new URL("./index.html", self.registration.scope).href + "'>ouvrir Kiné</a></p>", { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
  let r = await fetch(U + "/storage/v1/object/authenticated/kine/" + key(p), { headers: { Authorization: "Bearer " + t, apikey: K } });
  if (r.status === 400 || r.status === 401 || r.status === 403) {
    const body = await r.text();
    if (/exp|jwt|token|unauthor/i.test(body)) { TOK = null; return new Response("Session expirée : rouvre Kiné depuis l'écran d'accueil.", { status: 401 }); }
    return new Response("Introuvable", { status: 404 });
  }
  if (!r.ok) return new Response("Introuvable", { status: r.status === 404 ? 404 : 502 });
  const b = await r.blob(), ext = (p.split(".").pop() || "").toLowerCase();
  const res = new Response(b, { headers: { "content-type": TYPES[ext] || "application/octet-stream" } });
  try { await c.put(ck, res.clone()); } catch (e) {}
  return res;
}
async function serve(p) {
  if (p.startsWith("_ical")) return new Response("", { status: 404 });
  const c = await caches.open("kine-files"), ck = new Request(BASE + p), hit = await c.match(ck);
  const small = /\.(html|js|mjs|css|json)$/i.test(p);
  if (hit && !small) return hit;
  try {
    const r = await fromNet(p, c, ck);
    if (r.ok || !hit) return r;
    return hit;
  } catch (e) {
    return hit || new Response("Hors ligne : ce fichier n'a pas encore été ouvert sur ce téléphone.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}
