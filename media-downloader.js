const MEDIA_CACHE_NAME = "km-domino-v4.9";
const DEFAULT_REMOTE_BASE = "https://raw.githubusercontent.com/kmdevlopepr/domino-app/main/";

const VIDEO_FILE = "./theme/DominoPulse_animated_theme_120fps.mp4";
const SOUND_AND_FONT_FILES = [
  "./fonts/pricedown.ttf",
  "./sounds/Added.wav",
  "./sounds/Points.wav",
  "./sounds/Delete.mp3",
  "./sounds/game-rached-2065.wav",
  "./sounds/brvhrtz-heartbeat-02-225103.mp3"
];

function guessMime(path) {
  if (path.endsWith(".mp4")) return "video/mp4";
  if (path.endsWith(".wav")) return "audio/wav";
  if (path.endsWith(".mp3")) return "audio/mpeg";
  if (path.endsWith(".ttf")) return "font/ttf";
  return "application/octet-stream";
}

function toRemoteUrl(relPath, baseUrl = DEFAULT_REMOTE_BASE) {
  const clean = relPath.replace(/^\.\//, "");
  return `${baseUrl.replace(/\/?$/, "/")}${clean}`;
}

async function fetchAndCacheFile(relPath, baseUrl = DEFAULT_REMOTE_BASE, onProgress) {
  const cache = ("caches" in window) ? await caches.open(MEDIA_CACHE_NAME) : null;

  // 1. Return immediately if already cached
  if (cache) {
    const hit = await cache.match(relPath);
    if (hit && hit.ok) return { relPath, cached: true, blob: await hit.blob() };
  }

  // 2. Try local path first, then GitHub fallback
  const candidates = [relPath, `${toRemoteUrl(relPath, baseUrl)}?_=${Date.now()}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;

      const total = Number(res.headers.get("content-length") || 0);
      let blob;

      if (res.body?.getReader && onProgress) {
        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          onProgress({ relPath, loaded, total });
        }
        blob = new Blob(chunks, { type: res.headers.get("content-type") || guessMime(relPath) });
      } else {
        blob = await res.blob();
      }

      if (blob.size > 0 && cache) {
        await cache.put(
          new Request(relPath),
          new Response(blob, { status: 200, headers: { "Content-Type": blob.type || guessMime(relPath) } })
        );
      }
      return { relPath, cached: false, blob };
    } catch {}
  }

  return { relPath, cached: false, blob: null, failed: true };
}

// Single-flight wrapper so startup never downloads twice
let _activeSync = null;
async function downloadAllMedia({ includeVideo = true, baseUrl = DEFAULT_REMOTE_BASE, onProgress } = {}) {
  if (_activeSync) return _activeSync;
  const list = includeVideo ? [VIDEO_FILE, ...SOUND_AND_FONT_FILES] : [...SOUND_AND_FONT_FILES];

  _activeSync = (async () => {
    const results = [];
    for (const relPath of list) {
      results.push(await fetchAndCacheFile(relPath, baseUrl, onProgress));
    }
    return results;
  })();

  try { return await _activeSync; }
  finally { _activeSync = null; }
}

// Bind cached Blob URL to an <audio> or <video> element
async function applyMediaToElement(el, relPath, baseUrl = DEFAULT_REMOTE_BASE) {
  if (!el) return false;
  const res = await fetchAndCacheFile(relPath, baseUrl);
  if (!res.blob) return false;
  el.src = URL.createObjectURL(res.blob);
  try { el.load(); } catch {}
  return true;
}

// Register SW with version query param
if ("serviceWorker" in navigator && /^https?:$/i.test(location.protocol)) {
  navigator.serviceWorker.register("./sw.js?v=v4.9", { updateViaCache: "none" }).catch(() => {});
}
