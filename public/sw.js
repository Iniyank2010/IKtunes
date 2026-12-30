// Service Worker for IKtunes Android / PWA installability & offline resilience.
// Pre-caches app shell & icons; uses stale-while-revalidate for local Tamil music catalog;
// keeps API endpoints and live audio/YouTube streams strictly network-only.

const CACHE_NAME = 'iktunes-shell-v7';
const DATA_CACHE = 'iktunes-data-v5';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/icons/iktunes-icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([CACHE_NAME, DATA_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept API calls or cross-origin media/YouTube/radio streams
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first with cache fallback for pre-verified static Tamil music catalog (/data/*.json)
  // so updated verified playable video IDs always win immediately over stale cached copies.
  if (url.pathname.startsWith('/data/') && url.pathname.endsWith('.json')) {
    event.respondWith(
      caches.open(DATA_CACHE).then((cache) =>
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() =>
            cache
              .match(request)
              .then((cached) => cached || new Response('{"items":[]}', { status: 200 }))
          )
      )
    );
    return;
  }

  // Network-first with cache fallback for app shell & static assets
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((hit) => hit || (request.mode === 'navigate' ? caches.match('/') : undefined))
      )
  );
});
