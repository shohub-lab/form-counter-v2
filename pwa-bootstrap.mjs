const build = '2026.12.08-prod.1';
const status = document.querySelector('#offline-status');

async function checkOfflineReady() {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  const channel = new MessageChannel();
  const timeout = setTimeout(() => channel.port1.close(), 3000);
  channel.port1.onmessage = ({ data }) => {
    clearTimeout(timeout);
    channel.port1.close();
    if (navigator.serviceWorker.controller === controller && data?.build === build && data.ready) {
      status.textContent = 'オフライン準備完了';
    }
  };
  controller.postMessage('offline-status', [channel.port2]);
}

try {
  if (!isSecureContext || !navigator.serviceWorker) throw new Error('Service Worker unavailable');
  navigator.serviceWorker.addEventListener('controllerchange', checkOfflineReady);
  const registration = await navigator.serviceWorker.register('./service-worker.js', {
    scope: './',
    updateViaCache: 'none',
  });
  const installing = registration.installing;
  installing?.addEventListener('statechange', () => {
    if (installing.state === 'redundant' && !navigator.serviceWorker.controller) {
      status.textContent = 'オフライン準備失敗';
    }
  });
  await checkOfflineReady();
} catch {
  status.textContent = 'オフライン準備失敗';
}
