const SW_URL = new URL(self.location.href);
const APP_VER = SW_URL.searchParams.get("v") || "v4.9";
const CACHE_NAME = `km-domino-${APP_VER}`;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./fonts/pricedown.ttf",
  "./sounds/Added.wav",
  "./sounds/Points.wav",
  "./sounds/Delete.mp3",
  "./sounds/game-rached-2065.wav",
  "./sounds/brvhrtz-heartbeat-02-225103.mp3"
];

const VIDEO_ASSET = "./theme/DominoPulse_animated_theme_120fps.mp4";
const MEDIA_EXT_RE = /\.(mp4|wav|mp3|ogg|webm|ttf|woff2)$/i;

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.allSettled(CORE_ASSETS.map(url => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith("km-domino-") && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Listen for commands from index.html / app.html
self.addEventListener("message", event => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type === "CACHE_MEDIA" && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then(async cache => {
        for (const rawUrl of data.urls) {
          try {
            const res = await fetch(rawUrl, { cache: "no-store" });
            if (res.ok) await cache.put(rawUrl, res.clone());
          } catch {}
        }
      })
    );
  }
});

// Build a 206 Partial Content response so <video>/<audio> loop & seek offline
async function serveRangeRequest(request, cachedResponse) {
  const rangeHeader = request.headers.get("Range");
  if (!rangeHeader) return cachedResponse;

  const buffer = await cachedResponse.arrayBuffer();
  const size = buffer.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return cachedResponse;

  const start = match[1] === "" ? 0 : parseInt(match[1], 10);
  const end = match[2] === "" ? size - 1 : Math.min(size - 1, parseInt(match[2], 10));
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }

  const sliced = buffer.slice(start, end + 1);
  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": cachedResponse.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(sliced.byteLength),
      "Accept-Ranges": "bytes"
    }
  });
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.pathname.endsWith("/version.json")) return; // always live

  // Cache-first for sounds, fonts, and videos (with Range support)
  if (MEDIA_EXT_RE.test(url.pathname) || url.pathname === VIDEO_ASSET.slice(1)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return serveRangeRequest(request, cached);

      try {
        const networkRes = await fetch(request);
        if (networkRes.ok && networkRes.status === 200) {
          cache.put(request, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      } catch {
        return new Response("Offline media unavailable", { status: 503 });
      }
    })());
    return;
  }

  // Network-first for HTML / navigation so updates appear immediately
  if (request.mode === "navigate" || url.pathname.endsWith(".html")) {
    event.respondWith((async () => {
      try {
        const networkRes = await fetch(request, { cache: "no-store" });
        if (networkRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request, { ignoreSearch: true })) || (await cache.match("./index.html"));
      }
    })());
  }
});
