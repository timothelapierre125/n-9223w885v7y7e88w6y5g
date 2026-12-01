// Garde la page en cache pour qu'elle s'ouvre meme sans reseau.
var CACHE = "n-numworks-v7";
var FICHIERS = ["./", "./index.html", "./convert.js", "./stockage.js", "./lib-dfu.js", "./manifest.json",
  "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FICHIERS); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }));
  self.clients.claim();
});

// Reseau d'abord (pour avoir la derniere version), cache si hors ligne.
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") { return; }
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then(function (r) {
      var copie = r.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copie); });
      return r;
    }).catch(function () { return caches.match(e.request); })
  );
});
