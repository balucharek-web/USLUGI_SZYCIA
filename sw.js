const CACHE_NAME = "krawiectwo-cache-v6";

// Lista plików do cache (statyczne zasoby) - zawsze względem folderu aplikacji
const SCOPE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const withBase = (p) => `${SCOPE_PATH}${p}`;

const STATIC_ASSETS = [
  withBase("/style/style.css"),
  withBase("/scripts/script.js"),
  withBase("/manifest.json"),
  withBase("/images/logo.png"),
  withBase("/images/ico.png")
];

// Instalacja service workera
self.addEventListener("install", event => {
  console.log("[SW] Instalacja");
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
});

// Aktywacja service workera
self.addEventListener("activate", event => {
  console.log("[SW] Aktywacja");
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );
    })
  );
  event.waitUntil(self.clients.claim());
});

// Obsługa żądań
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);

  // ⚠️ Dla nawigacji (HTML) oraz PHP zawsze bierz z sieci
  // (żeby nie cache'ować index.php / starych wersji strony)
  if (event.request.mode === "navigate" || url.pathname.endsWith(".php")) {
    event.respondWith(fetch(event.request));
    return;
  }

  // ✅ Zasoby statyczne: najpierw cache, potem sieć
  const isAsset = url.pathname.endsWith(".css") || url.pathname.endsWith(".js") || url.pathname.endsWith(".json");

  // ✅ Assety krytyczne: najpierw sieć (żeby szybko widzieć aktualizacje), potem cache jako fallback
  if (isAsset) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          return caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, response.clone());
            return response;
          });
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // ✅ Pozostałe zasoby statyczne: najpierw cache, potem sieć
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      return (
        cachedResponse ||
        fetch(event.request).then(response => {
          return caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, response.clone());
            return response;
          });
        })
      );
    })
  );
});
