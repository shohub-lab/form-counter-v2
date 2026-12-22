const build = '2026.12.22-prod.1';
const files = {
  "config-page.mjs": "sha256-7jd3ONlbc1DWvAo5I+pNKXjzvvF8wA8K+SdBaAyGJfY=",
  "config.mjs": "sha256-kJQKVOFwMWasRSC8q/JN0wuvYEXDXYdBZM3hni8qQnQ=",
  "count-confirmation.mjs": "sha256-AQYyCR9WtRyCCDoT+QYFAhdsvJEFB/HkxGuSaDZn51U=",
  "counter-page.mjs": "sha256-/Il8P774kvb3TTSSVsBao/5HqrJHUgDwa7zCNaDbSY8=",
  "counter.html": "sha256-Sd9Jde/S9y0/sZD29UEXsOdfW00dRHcyaXWeVvkie/8=",
  "counter.mjs": "sha256-4V4SfPajUpSHYp2/yrbLUfSetOfzvnsbOKE4DzbB5qA=",
  "csv.mjs": "sha256-cvZnrubp6MC03XWKjAyNW/qK6pn0ZI56vK/xSAAlB3g=",
  "effects.mjs": "sha256-T8tkObQ0A0SCxY3mi66OUspIMG7E0FqeCS8FXiFJ1zs=",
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
  "pwa-bootstrap.mjs": "sha256-i9dBoCqntYCarr2Zglz+2xdMPYgpeOXufzdXE+Iy/Xs=",
  "record-lock.mjs": "sha256-OKZ8gEyqKBPI4SgpvCVJN+ajciw5EEf8llhYEZSoo1M=",
  "record-page.mjs": "sha256-y8St8X3kqE8jfaDg99g2DCxGJ3157mcXBBmGZ2RLyWw=",
  "records.mjs": "sha256-QNp9cN2EanBll2qYuTway2CALCMBIiivNo0xKa4XeBI=",
  "report-page.mjs": "sha256-1kWTargmVyf+JutptlbDj/AxCtfycti+pbjGyajYYxk=",
  "report-template.mjs": "sha256-6SDxg40tbqDcthGZGejAr2ChLxj0BdVFZSOM3VvWXP8=",
  "report.mjs": "sha256-/VEWaSp6SlAB2wbzcSVvpSMMK9IwRsTpCyypQFPkZj4=",
  "sound.mjs": "sha256-W9AU8ZbwfX6AwOpevKevfZrLQw2bbAsPyUYXw5eOJRU=",
  "storage.mjs": "sha256-bqyHN6ZrybLDvsW1BAgQU4MD3qAcVK1YjCY4jzUQtww=",
  "ui.css": "sha256-EcSua5fUDOQaGdjzOwUAppZ2tYHwMqtLIkFJoTeaNnI="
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
