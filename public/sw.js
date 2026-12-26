/**
 * イカギア最安ナビ Service Worker（サブパス配信完全対応）
 * - data/gesotown.json: Network-First（オンライン時は必ず最新を取得、オフライン時のみキャッシュ返却）
 * - HTMLナビゲーション: Network-First（新ビルド公開時の即時反映＋オフライン起動対応）
 * - 静的アセット: Stale-While-Revalidate
 */
const STATIC_CACHE = 'ika-gear-navi-static-v1';
const DATA_CACHE = 'ika-gear-navi-data-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== DATA_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // 同一オリジンのみキャッシュ対象（外部アクセスは一切インターセプトしない）
  if (url.origin !== self.location.origin) return;

  // 1. ゲソタウン静的JSONは必ず Network-First（2時間ごとの最新更新を優先）
  if (url.pathname.endsWith('/data/gesotown.json')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.open(DATA_CACHE).then((cache) => cache.match(request))),
    );
    return;
  }

  // 2. HTMLナビゲーションは Network-First（新デプロイを即反映しつつオフライン起動をサポート）
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(STATIC_CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // 3. ビルド済み静的アセットは Stale-While-Revalidate
  event.respondWith(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok) {
              void cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    ),
  );
});
