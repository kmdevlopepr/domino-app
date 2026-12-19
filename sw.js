const CACHE_NAME = "km-domino-v5.3";
const STATIC_CACHE_PREFIX = "km-domino-";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./release-manifest.json",
  "./asset-fallbacks.json",
  "./fonts/pricedown.ttf",
  "./themes/logo_title.png",
  "./themes/weet1.png",
  "./sounds/Added.wav",
  "./sounds/Points.wav",
  "./sounds/Delete.mp3",
  "./sounds/game-rached-2065.wav"
];

const NETWORK_FIRST_PATHS = [
  "/version.json",
  "/release-manifest.json",
  "/asset-fallbacks.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.allSettled(
        CORE_ASSETS.map(async asset => {
          try {
            const res = await fetch(asset, { cache: "no-store" });
            if (res.ok) await cache.put(asset, res);
          } catch {}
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
          .filter(k => k.startsWith(STATIC_CACHE_PREFIX) && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

function isNetworkFirst(url) {
  return NETWORK_FIRST_PATHS.some(p => url.pathname.endsWith(p));
}

async function fetchWithWreathFallback(request, url) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const networkRes = await fetch(request);
    if (networkRes && networkRes.ok && request.method === "GET") {
      cache.put(request, networkRes.clone()).catch(() => {});
    }
    return networkRes;
  } catch {
    const cached = await cache.match(request) || await cache.match(url.pathname);
    if (cached) return cached;

    if (url.pathname.endsWith("/weet1.png") || url.pathname.endsWith("/weet.png")) {
      for (const fb of ["./Themes/weet1.png", "./weet1.png", "./themes/weet.png"]) {
        const hit = await cache.match(fb);
        if (hit) return hit;
      }
    }

    if (request.mode === "navigate") {
      return (await cache.match("./index.html")) || Response.error();
    }
    return Response.error();
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNetworkFirst(url)) {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetchWithWreathFallback(request, url));
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) {
        fetch(request)
          .then(res => {
            if (res.ok) {
              caches.open(CACHE_NAME).then(c => c.put(request, res.clone())).catch(() => {});
            }
          })
          .catch(() => {});
        return cached;
      }
      return fetchWithWreathFallback(request, url);
    })
  );
});
