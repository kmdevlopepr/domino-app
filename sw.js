const CACHE_NAME = "km-domino-v4.9";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./sw.js",
  "./app/file_00000000086081f4bc684d4e34717eaf.png",
  "./theme/DominoPulse_animated_theme_120fps.mp4",
  "./fonts/pricedown.ttf",
  "./sounds/Added.wav",
  "./sounds/Points.wav",
  "./sounds/Delete.mp3",
  "./sounds/game-rached-2065.wav"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.all(
        PRECACHE_URLS.map(async url => {
          try {
            const response = await fetch(url, { cache: "no-store" });
            if (response && response.ok) {
              await cache.put(url, response.clone());
            }
          } catch {
            // Skip individual missing/unreachable assets during install so precache still succeeds
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME && key.startsWith("km-domino-"))
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Always check network first for version.json so updates are detected right away
  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(
      fetch(request, { cache: "no-store" }).catch(() => caches.match(request))
    );
    return;
  }

  // Network-first for HTML documents with offline cache fallback
  if (request.mode === "navigate" || url.pathname.endsWith(".html")) {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match("./index.html").then(cached => cached || caches.match(request)))
    );
    return;
  }

  // Cache-first with background refresh for media, fonts, and sounds
  event.respondWith(
    caches.match(request).then(cached => {
      const networkFetch = fetch(request)
        .then(response => {
          if (response && (response.ok || response.status === 206)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
