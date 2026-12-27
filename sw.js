// 파일을 수정한 뒤에는 버전을 올려야 새 파일이 반영됩니다.
const CACHE_NAME = 'cart-app-v2';   // v1 → v2

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './split.js',     // 🆕 추가
  './app.js',
  './manifest.json',
  './icon.svg',
];


// 설치: 앱 파일 캐싱
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

// 활성화: 이전 버전 캐시 삭제
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// 요청 처리
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // 외부 API 요청(3단계 바코드 조회 등)은 캐싱하지 않고 네트워크로 보냄
  if (new URL(req.url).origin !== self.location.origin) return;

  // 앱 파일: 캐시 우선, 없으면 네트워크
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached =>
      cached || fetch(req).catch(() => caches.match('./index.html'))
    )
  );
});