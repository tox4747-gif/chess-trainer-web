const APP_CACHE = 'chess-trainer-app-my5xzemw';
const ENGINE_CACHE = 'chess-trainer-engines-v1';

const APP_SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
];

function isEngineAssetPath(pathname) {
  return (
    pathname.includes('/engine/') ||
    pathname.includes('/models/') ||
    pathname.includes('/ort/')
  );
}

function isStaticAppAssetPath(pathname) {
  return (
    pathname.includes('/assets/') ||
    pathname.includes('/icons/') ||
    pathname.endsWith('/manifest.webmanifest') ||
    /\.(?:css|js|mjs|png|svg|ico|woff2?)$/i.test(pathname)
  );
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.status === 200 && response.type === 'basic') {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function networkFirstNavigate(request) {
  const cache = await caches.open(APP_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type === 'basic') {
      const indexUrl = new URL('./index.html', self.registration.scope).href;
      cache.put(indexUrl, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const indexUrl = new URL('./index.html', self.registration.scope).href;
    const rootUrl = new URL('./', self.registration.scope).href;
    return (
      (await cache.match(request)) ||
      (await cache.match(indexUrl)) ||
      (await cache.match(rootUrl)) ||
      new Response('Нет подключения к сети', {
        status: 503,
        statusText: 'Offline',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_FILES.map((file) => {
            const url = new URL(file, self.registration.scope).href;
            return cache.add(url);
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('chess-trainer-app-') && key !== APP_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Не кэшируем внешние домены (включая api.chess.com) и нестандартные схемы
  if (url.origin !== self.location.origin) return;

  // Тяжёлые файлы Stockfish / Maia-3 / ONNX — cache-first по требованию
  if (isEngineAssetPath(url.pathname)) {
    event.respondWith(cacheFirst(request, ENGINE_CACHE));
    return;
  }

  // Навигация — network-first с откатом в кэш index.html
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigate(request));
    return;
  }

  // Хэшированные Vite-бандлы, стили, иконки и манифест — cache-first
  if (isStaticAppAssetPath(url.pathname)) {
    event.respondWith(cacheFirst(request, APP_CACHE));
  }
});
