const build = '2026.12.08-prod.1';
const files = {
  "config-page.mjs": "sha256-otSkbLCyy0SNtBt3UXzNcEWOfD8PgCGT+ccUmfSRlLA=",
  "config.mjs": "sha256-m6ducwKrHxobC8tPAD5FRvIDgvjHfTAZVp1jNCOD/lo=",
  "counter-page.mjs": "sha256-iJG+uNBJwQ3oZyzBztOlci/5dLY+7nEmWekDyxGzX4o=",
  "counter.html": "sha256-X1/eQueK57IOBhKpCZseIRrjvHs/JY6OXEyZKTDYXII=",
  "counter.mjs": "sha256-4jJfj55ai0XxquuvhhloVTHDaE8lVA0sfmkrnVon9KQ=",
  "csv.mjs": "sha256-cvZnrubp6MC03XWKjAyNW/qK6pn0ZI56vK/xSAAlB3g=",
  "effects.mjs": "sha256-dYy8jTZXER4PWipB6FbJOJsny+INL/1FrHiJF7LAeFg=",
  "fonts/Exo2-Italic.woff": "sha256-oFVeNunEnpUminHIfp3WVMhuaGJNeGFhgtXAxzHN7CM=",
  "fonts/NotoSansJP.woff": "sha256-f9cedouAs8g7ldPhmGex/V/CEk1W56qxpCzqc4k9spk=",
  "fonts/Orbitron.woff": "sha256-sn6mZG1CB4zQ3GKo9MALPv8EkybGapq9S5zXaDYt1l4=",
  "fonts/exo2-OFL.txt": "sha256-f5Wo7uzGkE/8gc0QzI68f87nKmeSKSS/RfAt/wO4gSc=",
  "fonts/notosansjp-OFL.txt": "sha256-HAXGjDT5cIQVqtpR8X4bAJLSzqcJv0qUzTgRT55z19k=",
  "fonts/orbitron-OFL.txt": "sha256-q2CbDhENYiQ1/zN83yMyiFVuARu/m9BVC+mIRsBjCBk=",
  "icon-192.png": "sha256-Yn7CKQCx24zlonkqJHwfSF7Wa+727A564ffnRTXxGfI=",
  "icon-512.png": "sha256-unZi/PhZ0HCPC1Ou6z9x9nqTpZyN55xU9YqdDQYxGho=",
  "manifest.webmanifest": "sha256-Np7ywRirAKKOZVpDZq1CDFypesyRwSIbt7K6QN1201s=",
  "mission-log.mjs": "sha256-82LmJ1eBPcWM+gLqp1n6LlqMq4NVDXyQ+ol8CK7PKBA=",
  "pwa-badge.css": "sha256-gQC0+Tq957Q1qtmUw61UtZb76TpLyJAgdZkSkcbJSLI=",
  "pwa-bootstrap.mjs": "sha256-pRHVZ2prIFCZzWd8zwTTW6yuXQPq+u0JJaX/QzO+8Ig=",
  "record-lock.mjs": "sha256-OKZ8gEyqKBPI4SgpvCVJN+ajciw5EEf8llhYEZSoo1M=",
  "record-page.mjs": "sha256-y8St8X3kqE8jfaDg99g2DCxGJ3157mcXBBmGZ2RLyWw=",
  "records.mjs": "sha256-QNp9cN2EanBll2qYuTway2CALCMBIiivNo0xKa4XeBI=",
  "report-page.mjs": "sha256-IFOplrd2gq2tXD6ozP4XhZNUfCVUSKKz23zgx8Xq3Wk=",
  "report.mjs": "sha256-Q11ZdZ703WOAH5UymMciWihkQRsaO+gH3Lq9uX0I+Qs=",
  "sound.mjs": "sha256-W9AU8ZbwfX6AwOpevKevfZrLQw2bbAsPyUYXw5eOJRU=",
  "storage.mjs": "sha256-ofEv5UIPTdgb1qGNdoVsiXF3/3TVa1kaPjHt8NQS4sI=",
  "ui.css": "sha256-Va7nJM5vu06YUWkIxItPaptam6p8HNefDODZ0wUaSG0="
};

const scope = self.registration.scope;
const cacheName = `form-counter-pwa-prod:${scope}:${build}`;
const requests = Object.entries(files).map(([file, integrity]) => new Request(new URL(file, scope), {
  cache: 'reload',
  redirect: 'error',
  integrity,
}));
const urls = requests.map(request => request.url);
const assets = new Set(urls);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(requests);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !assets.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(request) ??
      new Response('本番ビルドのキャッシュが不足しています。履歴を保護したうえで、オンラインで再準備してください。', { status: 503 });
  })());
});

self.addEventListener('message', event => {
  const [port] = event.ports;
  if (event.data !== 'offline-status' || !port) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const entries = await Promise.all(urls.map(url => cache.match(url)));
    port.postMessage({ build, ready: entries.every(Boolean) });
  })());
});
