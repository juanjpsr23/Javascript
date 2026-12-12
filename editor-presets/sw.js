// App instalable: funciona sin internet y se actualiza sola.
// Código (html/js/css): primero internet (siempre la última versión), si no hay conexión → copia guardada.
// Imágenes, texturas, LUTs y el revelador RAW: copia guardada (rápido), se refrescan en segundo plano.
const CACHE = "jayp-v18";
const CORE = ["./", "index.html", "styles.css", "app.js", "presets.js", "lightroom.js", "extras.js", "cameras.js", "raw.js", "icons.js", "live.js", "deliver.js", "community.js", "admin.js", "logo.png", "icon-192.png", "manifest.json"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/galerias/")) return;
  const key = url.origin + url.pathname;   // ignora ?v=
  const code = req.mode === "navigate" || /\.(html|js|css|json)$/.test(url.pathname) && !url.pathname.includes("/vendor/");
  if (code) {
    // cache "no-cache": siempre pregunta a GitHub si hay versión nueva (si no cambió, responde 304 y es rápido)
    e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? url.origin + url.pathname.replace(/[^/]*$/, "") : key, cp)); } return r; })
      .catch(() => caches.match(req.mode === "navigate" ? url.origin + url.pathname.replace(/[^/]*$/, "") : key).then((m) => m || caches.match(key))));
  } else {
    e.respondWith(caches.match(key).then((m) => {
      const net = fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(key, cp)); } return r; });
      return m || net;
    }));
  }
});
