const CACHE_NAME = "km-domino-v5.1";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./app/file_00000000086081f4bc684d4e34717eaf.png",
  "./theme/DominoPulse_animated_theme_120fps.mp4",
  "./fonts/pricedown.ttf",
  "./sounds/Added.wav",
  "./sounds/Points.wav",
  "./sounds/Delete.mp3",
  "./sounds/game-rached-2065.wav"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const url of PRECACHE_URLS) {
        try {
          const req = new Request(url, { cache: "reload" });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(url, res);
          }
        } catch {
          // Keep install resilient if an optional asset is temporarily unreachable
        }
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("km-domino-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Always prefer fresh HTML for navigations, falling back to cached app shell offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put("./index.html", copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          return (await caches.match("./index.html")) || (await caches.match("./")) || Response.error();
        })
    );
    return;
  }

  // Cache-first for static assets, sounds, fonts, and images; network fallback with cache fill
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
