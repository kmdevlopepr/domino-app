const CACHE_NAME = "km-domino-v5.3";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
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

const PATH_FALLBACKS = {
  "./themes/weet1.png": ["./Themes/weet1.png", "./weet1.png", "./themes/weet.png"],
  "./themes/logo_title.png": ["./Themes/logo_title.png", "./logo_title.png"],
  "./fonts/pricedown.ttf": ["./Fonts/pricedown.ttf", "./pricedown.ttf"],
  "./sounds/Added.wav": ["./Sounds/Added.wav", "./added.wav"],
  "./sounds/Points.wav": ["./Sounds/Points.wav", "./points.wav"],
  "./sounds/Delete.mp3": ["./Sounds/Delete.mp3", "./delete.mp3"]
};

function normalizeRelPath(pathname) {
  const clean = String(pathname || "").replace(/^\/+/, "");
  return clean ? `./${clean}` : "./";
}

function inferResponseMime(pathname, fallbackType) {
  const lower = String(pathname || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".ttf")) return "font/ttf";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".json")) return "application/json";
  return fallbackType || "application/octet-stream";
}

async function putNormalizedResponse(cache, key, response) {
  if (!response || !response.ok) return;
  const mime = inferResponseMime(key, response.headers.get("content-type"));
  const body = await response.clone().blob();
  if (!body || !body.size) return;
  const headers = new Headers(response.headers);
  headers.set("Content-Type", mime);
  await cache.put(key, new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  }));
}

async function matchFromCacheVariants(cache, request) {
  const direct = await cache.match(request, { ignoreSearch: true });
  if (direct) return direct;

  const url = new URL(request.url);
  const rel = normalizeRelPath(url.pathname);
  const variants = [rel, rel.replace(/^\.\//, ""), ...(PATH_FALLBACKS[rel] || [])];

  for (const key of variants) {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
  }
  return null;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(
      PRECACHE_ASSETS.map(async asset => {
        try {
          const res = await fetch(asset, { cache: "no-store" });
          if (res && res.ok) await putNormalizedResponse(cache, asset, res);
        } catch {}
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith("km-domino-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for JSON manifests/configs so updates are detected cleanly
  if (url.pathname.endsWith(".json")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(req, { cache: "no-store" });
        if (fresh && fresh.ok) {
          putNormalizedResponse(cache, normalizeRelPath(url.pathname), fresh).catch(() => {});
          return fresh;
        }
      } catch {}
      const cached = await matchFromCacheVariants(cache, req);
      return cached || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
    })());
    return;
  }

  // Cache-first with background refresh + fallback variants for static assets & HTML
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await matchFromCacheVariants(cache, req);

    const networkFetch = fetch(req)
      .then(async res => {
        if (res && res.ok) {
          await putNormalizedResponse(cache, normalizeRelPath(url.pathname), res).catch(() => {});
        }
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(networkFetch);
      return cached;
    }

    const fresh = await networkFetch;
    if (fresh) return fresh;

    if (req.mode === "navigate") {
      const fallbackIndex = await cache.match("./index.html", { ignoreSearch: true });
      if (fallbackIndex) return fallbackIndex;
    }

    return new Response("Offline", { status: 503, statusText: "Service Unavailable" });
  })());
});
