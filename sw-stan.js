/* Service Worker — Aplikasi Stan Mbah Manten
 * Hanya meng-cache file aplikasi stan (UI tetap terbuka saat sinyal hilang).
 * Request ke Google Apps Script TIDAK pernah di-cache (data selalu live).
 * Naikkan VERSION setiap kali file stan diubah agar HP mengambil versi baru.
 */
const VERSION = "stan-v2";
const ASSETS = [
  "stan.html",
  "stan-config.js",
  "stan.webmanifest",
  "assets/css/stan.css",
  "assets/js/stan-app.js",
  "assets/images/logo-mbah-manten.jpg",
  "assets/images/icon-192.png",
  "assets/images/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("stan-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : "";
  if (!ASSETS.includes(rel)) return;

  // Network-first (selalu versi terbaru bila online), fallback cache saat offline
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
