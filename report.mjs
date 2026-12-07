import { tokyoDay } from './counter.mjs';

export function buildReport(name, { sent, failed }) {
  const customer = name.trim();
  if (!customer || /[\r\n\u2028\u2029]/.test(customer)) return '';
  return [
    'お疲れ様です。',
    `本日は${customer}様案件${sent + failed}件(完了${sent}件、不可${failed}件)入力しました。`,
    '明日もよろしくお願いいたします。',
  ].join('\n');
}

export function readReport(store, name, now = Date.now()) {
  const day = tokyoDay(now);
  const { status, value } = store.loadRecords();
  return {
    day,
    text: status === 'loaded' ? buildReport(name, value[day] ?? { sent: 0, failed: 0 }) : '',
    missing: status === 'missing',
  };
}

// Start the clipboard call within the click gesture. The plain text is supplied
// only after checking the current snapshot and pending operations.
export async function copyReport({ clipboard, Item, validate }) {
  if (typeof clipboard?.write !== 'function' || typeof Item !== 'function') {
    throw new Error('clipboard-unavailable');
  }
  const payload = Promise.resolve().then(validate).then(text => new Blob([text], { type: 'text/plain' }));
  // A synchronous denial may leave the browser without a consumer for the payload.
  payload.catch(() => {});
  await Promise.all([clipboard.write([new Item({ 'text/plain': payload })]), payload]);
}
