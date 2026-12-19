const APP_SHELL_CACHE = "hn-pwa-v1";
const OFFLINE_MEDIA_CACHE = "hn-offline-media-v1";

const PRECACHE_URLS = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== APP_SHELL_CACHE && k !== OFFLINE_MEDIA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Không cache endpoint Auth/Vault/Admin hay STT
  if (
    url.pathname.startsWith("/api/v1/auth") ||
    url.pathname.startsWith("/api/v1/vault") ||
    url.pathname.startsWith("/api/v1/admin") ||
    url.pathname.startsWith("/api/v1/stt")
  ) {
    return;
  }

  // Ảnh qua /api/media-proxy: ưu tiên Cache đã lưu (Offline Yêu thích) trước khi tải mạng
  if (isSameOrigin && url.pathname === "/api/media-proxy") {
    event.respondWith(
      caches.open(OFFLINE_MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          void cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // Asset tĩnh Next.js & biểu tượng: Cache-first
  if (
    isSameOrigin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname === "/manifest.webmanifest")
  ) {
    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          void cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // API tra cứu GET công khai (/api/v1/animals/*): Network-first, fallback cache khi offline
  if (url.pathname.startsWith("/api/v1/animals")) {
    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            void cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({
              error: {
                code: "OFFLINE",
                message_vi: "Bạn đang ngoại tuyến và loài này chưa được lưu sẵn.",
              },
            }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }
      })
    );
    return;
  }

  // Trang HTML / Navigation: Network-first, fallback cache "/" khi offline
  if (isSameOrigin && request.mode === "navigate") {
    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            void cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          const rootFallback = await cache.match("/");
          if (rootFallback) return rootFallback;
          return Response.error();
        }
      })
    );
  }
});
