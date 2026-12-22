import { createCounter, tokyoDay } from './counter.mjs';
import { createCountConfirmation } from './count-confirmation.mjs';
import { createStorage } from './storage.mjs';
import { mountRecords } from './record-page.mjs';
import { holdPendingOperations } from './record-lock.mjs';
import { mountReport } from './report-page.mjs';
import { createMissionLog } from './mission-log.mjs';
import { mountConfig } from './config-page.mjs';
import { defaults } from './config.mjs';
import { createEffects, duration, timing } from './effects.mjs';
import { createSound } from './sound.mjs';

const element = id => document.getElementById(id);
const editButtons = ['sent-up', 'sent-down', 'failed-up', 'failed-down'];
const errors = {
  'lock-unavailable': 'この環境では安全に保存できないため、閲覧のみ利用できます。',
  'invalid-data': '保存履歴を検証できません。元の履歴を保護するため、書込みを停止しています。',
  'read-failed': '保存履歴を読み取れません。書込みを停止しています。',
  'write-failed': '安全に保存できるまで入力を停止しています。未保存の操作を保持しています。',
  'conflict': '別の画面で履歴が変更されました。競合内容を確認してください。',
  'review-failed': '最新の履歴と照合できません。書込みを停止しています。',
  'commit-unknown': '保存結果を確定できません。二重計上を避けるため自動で再試行しません。保存済みの履歴と照合してください。',
};
let hasPending = false;
let counterState;
let records;
let report;
let settings = defaults;
let screen = 'counter';
const confirmation = createCountConfirmation({
  onChange(deadlines, savedField, change) {
    for (const field of ['sent', 'failed']) {
      const state = {
        confirmed: deadlines[field] !== null,
        pulse: field === savedField,
        expired: change?.type === 'expired',
        interrupted: change?.type === 'reset' || (change?.type === 'failed' && change.field === field),
      };
      // High contrast intentionally reuses the approved standard confirmation
      // path; metallic gradients and glitter are not used in that mode.
      decorate(() => {
        if (change?.type === 'reset' || change?.type === 'palette') {
          effects.clearConfirmation(element(field + '-up'), element(field));
        }
        if (settings.countStyle === 'metallic' && settings.palette !== 'contrast') {
          effects.metallic(element(field), { ...state, palette: 'a', points: 4 });
        } else {
          effects.confirmation(element(field + '-up'), element(field), state);
        }
      });
    }
  },
});
const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const effects = createEffects({ document, getSettings: () => settings, reduced: () => media?.matches });
const sound = createSound();
const logNodes = new Map();
function decorate(action) {
  try { action(); } catch { /* Visual effects never own application state. */ }
}
function syncConfirmation(day = tokyoDay(Date.now()), reset = false) {
  decorate(() => confirmation.sync({
    day,
    style: settings.countStyle ?? 'classic',
    palette: settings.palette ?? 'standard',
    visible: screen === 'counter' && !document.hidden,
    reset,
  }));
}
function syncMotion() {
  element('app').setAttribute('data-motion', effects.enabled() ? 'on' : 'off');
  if (!effects.enabled()) decorate(effects.cancel);
}
const log = createMissionLog(entries => {
  const current = new Set(entries);
  for (const key of logNodes.keys()) if (!current.has(key)) logNodes.delete(key);
  const introduced = [];
  element('mission-log').replaceChildren(...entries.map(entry => {
    if (logNodes.has(entry)) return logNodes.get(entry);
    const item = document.createElement('li');
    item.setAttribute('data-kind', entry.kind);
    item.setAttribute('data-key', entry.key);
    const badge = document.createElement('b');
    badge.textContent = entry.kind === 'error' ? 'ERROR' : entry.kind === 'reset' ? 'RESET' :
      entry.kind === 'info' ? 'INFO' : 'COMPLETE';
    item.append(badge, document.createTextNode(entry.text));
    const scan = document.createElement('span');
    scan.className = 'log-scan';
    scan.setAttribute('aria-hidden', 'true');
    item.append(scan);
    if (entry.kind === 'error') item.setAttribute('role', 'alert');
    else {
      const bar = document.createElement('span');
      bar.className = 'log-progress';
      bar.setAttribute('aria-hidden', 'true');
      item.append(bar);
    }
    logNodes.set(entry, item);
    introduced.push({ item, scan });
    return item;
  }));
  for (const { item, scan } of introduced) decorate(() => effects.mission(item, scan));
  if (introduced.length && !document.hidden) void sound.play('mission', settings);
});
let writable = false;
function warnBeforeLeaving(event) {
  event.preventDefault();
  event.returnValue = true;
}

function formatCounts({ sent, failed }) {
  return '完了 ' + sent + '件、不可 ' + failed + '件';
}

function render(state) {
  if (counterState?.day !== state.day) syncConfirmation(state.day);
  counterState = state;
  const { day, mode, shown, saved, pending, problem, preview } = state;
  element('day').dateTime = day;
  element('day').textContent = day;
  for (const field of ['sent', 'failed']) {
    const number = element(field);
    const value = shown?.[field] ?? '—';
    number.textContent = value;
    number.setAttribute('data-digits', Math.min(String(value).length, 6));
  }
  const total = shown && shown.sent + shown.failed;
  element('total').textContent = total ?? '—';
  const rate = total ? shown.sent / total * 100 : 0;
  element('rate').textContent = total ? rate.toFixed(1) + '%' : '—';
  element('gauge').style.setProperty('--rate', rate + '%');
  element('ratio').value = rate;
  element('ratio-fill').style.setProperty('--ratio', rate / 100);
  element('saved').textContent = saved ? '最後に確認した保存済み件数　' + formatCounts(saved) : '';
  for (const id of editButtons) element(id).disabled = mode !== 'ready';
  element('initialize').hidden = mode !== 'new';
  element('retry').hidden = !pending || !['write-failed', 'read-failed', 'lock-unavailable'].includes(problem);
  element('review').hidden = !['conflict', 'review-failed'].includes(problem);
  element('approve').hidden = !preview;
  element('preview').hidden = !preview;
  element('preview').replaceChildren(...(preview ?? []).map(row => {
    const li = document.createElement('li');
    li.textContent = row.day + '　最新の保存値 ' + formatCounts(row.saved) +
      ' → 反映後 ' + formatCounts(row.proposed);
    return li;
  }));

  let message = problem && (errors[problem] ?? '書込みを停止しています。');
  if (!message && mode === 'checking') message = '保存環境を確認しています。';
  if (!message && mode === 'new') {
    message = 'このブラウザに履歴が見つかりません。引き継ぐ履歴がない場合のみ、新規に記録を始めてください。';
  }
  if (pending) {
    message = (message ? message + ' ' : '') +
      '未保存の操作 ' + pending + '件。ページを閉じると失われる可能性があります。';
  }
  if (element('status').textContent !== (message ?? '')) element('status').textContent = message ?? '';
  if (problem) log.show('counter-error', 'error', errors[problem] ?? '書込みを停止しています。');
  else if (!pending) log.clear('counter-error');
  records?.updateCounter();
  report?.update();
  if (hasPending !== Boolean(pending)) {
    hasPending = Boolean(pending);
    if (hasPending) window.addEventListener('beforeunload', warnBeforeLeaving);
    else window.removeEventListener('beforeunload', warnBeforeLeaving);
  }
}

let newRecordsConfirmed = false;
const store = createStorage({ canCreateRecords: () => newRecordsConfirmed });
const counter = createCounter({
  store, render, holdPending: () => holdPendingOperations(navigator.locks),
  onOperation(operation) {
    if (operation.outcome === 'accepted') syncConfirmation(operation.day);
    else syncConfirmation();
    confirmation.operation(operation);
  },
});
records = mountRecords({
  store, counter, getCounterState: () => counterState, isWritable: () => writable, log, managedNavigation: true,
  animateBars: root => decorate(() => effects.bars(root)),
});
report = mountReport({ store, getCounterState: () => counterState, log, managedNavigation: true });
const config = mountConfig({
  store, log, isWritable: () => writable,
  previewSound: (kind, draft) => sound.play(kind, draft, { gesture: true }),
  apply(next, result) {
    if (settings.sound && !next.sound) sound.stop();
    settings = next;
    syncConfirmation(undefined, result === 'reset');
    const app = element('app');
    app.setAttribute('data-number-font', settings.numberFont);
    app.setAttribute('data-palette', settings.palette);
    app.setAttribute('data-rings', settings.rings ? 'on' : 'off');
    app.style.setProperty('--hud-time', duration(timing.hud, settings.speed) + 'ms');
    syncMotion();
  },
});

const screens = ['counter', 'report', 'record', 'config'];
for (const target of screens) {
  element('show-' + target).addEventListener('click', () => {
    if (screen === target || (screen === 'config' && !config.leave()) ||
        (screen === 'report' && !report.leave())) return;
    const backing = target === 'counter';
    decorate(effects.cancel);
    decorate(() => effects.navigation(element('main-nav'), element('show-' + target), element(target + '-view'), element('frame'), backing));
    screen = target;
    syncConfirmation();
    void sound.play(backing ? 'return' : 'decision', settings, { gesture: true });
    for (const view of screens) element(view + '-view').hidden = view !== target;
    element('app').setAttribute('data-screen', target);
    element('screen-title').textContent = target.toUpperCase();
    element('depth').setAttribute('data-depth', target === 'counter' ? '1' : '2');
    element('show-counter').hidden = target === 'counter';
    element('main-nav').hidden = target !== 'counter';
    if (target === 'counter') counter.refreshSaved();
    if (target === 'record') records.open();
    if (target === 'report') report.open();
    if (target === 'config') config.load();
    element('screen-title').focus?.();
  });
}
for (const id of editButtons) {
  const [field, action] = id.split('-');
  const button = element(id);
  const increase = action === 'up';
  if (increase) button.addEventListener('pointerdown', event => decorate(() => effects.press(button, event, true)));
  button.addEventListener('click', () => {
    const result = counter.confirm(field, increase ? 1 : -1);
    if (result) {
      decorate(() => effects.count(button, element(field), element(field + '-up'), increase ? 1 : -1));
      void sound.play(increase ? 'up' : 'down', settings, { gesture: true });
    }
    return result;
  });
}
element('initialize').addEventListener('click', () => {
  newRecordsConfirmed = true;
  counter.enableNewRecords();
});
element('retry').addEventListener('click', counter.retry);
element('review').addEventListener('click', counter.reviewConflict);
element('approve').addEventListener('click', counter.approveConflict);
window.addEventListener('pageshow', () => {
  counter.refreshDay();
  syncConfirmation();
});
window.addEventListener('focus', () => {
  counter.refreshDay();
  syncConfirmation();
  report.update();
});
window.addEventListener('storage', report.update);
document.addEventListener('visibilitychange', () => {
  syncMotion();
  if (document.hidden) sound.stop();
  counter.refreshDay();
  syncConfirmation();
});
media?.addEventListener?.('change', syncMotion);
setInterval(counter.refreshDay, 1000);

async function checkWritable() {
  try {
    if (globalThis.isSecureContext && typeof navigator.locks?.request === 'function') {
      await navigator.locks.request('form-counter-pwa-prod-capability', async () => {});
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
writable = await checkWritable();
counter.setWritable(writable);
config.load();
