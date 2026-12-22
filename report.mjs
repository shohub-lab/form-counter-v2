import { tokyoDay } from './counter.mjs';

import { DEFAULT_REPORT_TEMPLATE, renderReportTemplate } from './report-template.mjs';

export function buildReport(name, counts, template = DEFAULT_REPORT_TEMPLATE) {
  return renderReportTemplate(template, name, counts);
}

export function readReportSnapshot(store, name, now = Date.now(), template = DEFAULT_REPORT_TEMPLATE) {
  const day = tokyoDay(now);
  const { status, value } = store.loadRecords();
  const counts = value[day] ?? { sent: 0, failed: 0 };
  return {
    day, name, template,
    sent: counts.sent, failed: counts.failed,
    text: status === 'loaded' ? buildReport(name, counts, template) : '',
    missing: status === 'missing',
  };
}

export function readReport(store, name, now = Date.now()) {
  const { day, text, missing } = readReportSnapshot(store, name, now);
  return { day, text, missing };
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
