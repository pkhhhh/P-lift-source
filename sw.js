const CACHE_NAME = "plift-shell-v151";
const DATA_CACHE_NAME = "plift-3d-data-v2";
const FOOD_MEDIA_CACHE_NAME = "plift-food-media-v1";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/ui2.css",
  "/app.js",
  "/ui2.js",
  "/exercises-3d.js",
  "/js/core/auth.js",
  "/js/core/charts.js",
  "/js/core/db.js",
  "/js/core/dom.js",
  "/js/core/router.js",
  "/js/core/sharing.js",
  "/js/core/state.js",
  "/js/core/utils.js",
  "/js/core/workspace.js",
  "/js/data/anatomy.js",
  "/js/data/catalog.js",
  "/js/data/foods.js",
  "/js/data/foodSearch.js",
  "/js/tabs/aicoach.js",
  "/js/tabs/calendar.js",
  "/js/tabs/calories.js",
  "/js/tabs/exercises.js",
  "/js/tabs/plates.js",
  "/js/tabs/sets.js",
  "/js/tabs/settings.js",
  "/js/tabs/social.js",
  "/js/tabs/split.js",
  "/js/tabs/weight.js",
  "/firebase-config.js",
  "/vendor/firebase-13.5.1/firebase-app.js",
  "/vendor/firebase-13.5.1/firebase-auth.js",
  "/vendor/firebase-13.5.1/firebase-firestore.js",
  "/manifest.webmanifest",
  "/logo.png?v=2",
  "/assets/welcome/calories-preview.png?v=5",
  "/assets/welcome/weight-preview.png?v=5",
  "/assets/welcome/muscles-preview.png?v=5",
  "/assets/welcome/ai-coach-preview.png?v=2",
  "/assets/welcome/exercise-3d-preview.png?v=1",
  "/assets/welcome/workout-preview.png?v=1",
  "/assets/welcome/sets-preview.png?v=1",
  "/assets/welcome/plates-preview.png?v=1",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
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
            .filter((k) => k.startsWith("plift-") && k !== CACHE_NAME && k !== DATA_CACHE_NAME && k !== FOOD_MEDIA_CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Cache viewed Open Food Facts product photos locally in Cache API for offline reuse
  if (
    (url.hostname === "images.openfoodfacts.org" ||
      url.hostname === "images.openfoodfacts.net" ||
      url.hostname === "static.openfoodfacts.org") &&
    req.destination === "image"
  ) {
    event.respondWith(
      caches.open(FOOD_MEDIA_CACHE_NAME).then((cache) =>
        cache.match(req).then(
          (cached) =>
            cached ||
            fetch(req)
              .then((res) => {
                if (res && (res.ok || res.type === "opaque")) {
                  event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
                }
                return res;
              })
              .catch(() => Response.error())
        )
      )
    );
    return;
  }
  // Only handle same-origin requests; let Firebase Auth, Firestore, and CDN requests pass straight through
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/.well-known/") || url.pathname.startsWith("/__/")) return;
  if (req.mode === "navigate" && !/\.[^/]+$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(req, { cache: "no-cache" });
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
          await cache.put("/index.html", response.clone()).catch(() => {});
          return response;
        }
        if (response.status !== 404) return response;
      } catch { /* Use the shared shell offline. */ }
      return (await cache.match("/index.html")) || Response.error();
    })());
    return;
  }
  if (url.pathname.startsWith("/vendor/firebase-")) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
    return;
  }

  // Strict lazy cache-first for 3D exercise data (/data/**) and local Three.js vendor modules (/vendor/**)
  // Never preloaded on install; cached individually on first view to save Firebase Hosting bandwidth.
  if (url.pathname.startsWith("/data/") || url.pathname.startsWith("/vendor/")) {
    event.respondWith(
      caches.open(DATA_CACHE_NAME).then((cache) =>
        cache.match(req).then(
          (cached) =>
            cached ||
            fetch(req).then((res) => {
              if (res.ok && (req.mode === "navigate" || !res.headers.get("content-type")?.includes("text/html"))) {
                event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
              }
              return res;
            })
        )
      )
    );
    return;
  }

  // Network-first for navigations and core code so updates apply immediately, falling back to cache offline
  if (
    req.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".webmanifest")
  ) {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (req.mode === "navigate" && res && res.status === 404) {
            return fetch("/index.html", { cache: "no-cache" }).catch(() => caches.match("/index.html"));
          }
          if (res.ok && (req.mode === "navigate" || !res.headers.get("content-type")?.includes("text/html"))) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || (req.mode === "navigate" ? caches.match("/index.html") : Response.error())))
    );
    return;
  }

  // Cache-first only for known static image/icon assets
  if (!/\.(png|jpg|jpeg|svg|webp|ico)$/i.test(url.pathname)) return;
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok && (req.mode === "navigate" || !res.headers.get("content-type")?.includes("text/html"))) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {}));
          }
          return res;
        })
    )
  );
});
