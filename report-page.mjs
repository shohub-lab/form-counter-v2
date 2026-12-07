import { copyReport, readReport } from './report.mjs';
import { withoutPendingOperations } from './record-lock.mjs';

export function mountReport({ store, getCounterState, log, managedNavigation = false }) {
  const el = id => document.getElementById(id);
  let current;
  let copyBusy = false;
  const visible = () => !el('report-view').hidden;
  const hasPending = () => getCounterState().pending > 0;

  function draw(message) {
    el('report-date').textContent = current?.day ?? '';
    el('report-preview').value = current?.text ?? '';
    el('report-copy').disabled = !current?.text || copyBusy;
    el('report-status').textContent = message ?? '';
  }

  function refresh() {
    current = undefined;
    if (hasPending()) {
      draw('COUNTERに未保存の操作があります。保存結果を確認してから報告文を作成してください。');
      return;
    }
    try {
      current = readReport(store, el('report-name').value);
      draw(current.missing ? '保存済み履歴を確認できません。' :
        current.text ? '' : '案件名を入力してください。');
    } catch {
      draw('保存済み履歴を読み取れません。');
    }
  }

  if (!managedNavigation) {
    el('show-report').addEventListener('click', () => {
      el('counter-view').hidden = true;
      el('record-view').hidden = true;
      el('report-view').hidden = false;
      refresh();
    });
    el('show-counter').addEventListener('click', () => { el('report-view').hidden = true; });
    el('show-record').addEventListener('click', () => { el('report-view').hidden = true; });
  }
  el('report-name').addEventListener('input', refresh);
  el('report-refresh').addEventListener('click', refresh);

  el('report-copy').addEventListener('click', async () => {
    if (copyBusy || !current?.text || hasPending()) {
      refresh();
      return;
    }
    const expected = current;
    const locks = navigator.locks;
    if (typeof locks?.request !== 'function') {
      log.show('report-copy', 'error', '保存状態を確認できないため、コピーを中止しました。');
      return;
    }
    copyBusy = true;
    draw('コピーを確認しています。');
    let reason;
    try {
      await copyReport({
        clipboard: navigator.clipboard, Item: globalThis.ClipboardItem,
        validate: () => withoutPendingOperations(locks, () => {
          if (!visible() || hasPending()) throw new Error('pending-counts');
          const latest = readReport(store, el('report-name').value);
          if (latest.day !== expected.day || latest.text !== expected.text) throw new Error('report-changed');
          return latest.text;
        }).catch(error => {
          reason = error.message;
          throw error;
        }),
      });
      log.show('report-copy', 'success', 'Slack報告文をコピーしました。');
    } catch {
      if (reason === 'pending-counts') {
        log.show('report-copy', 'error', '未保存のカウント操作があるため、コピーを中止しました。');
      } else if (reason === 'report-changed') {
        log.show('report-copy', 'error', '報告内容が更新されました。プレビューを確認して再試行してください。');
      } else {
        log.show('report-copy', 'error', 'コピーを確認できませんでした。再試行するか、最新のプレビューを確認して手動で選択してください。');
      }
    } finally {
      copyBusy = false;
      refresh();
      if (reason === 'pending-counts') {
        current = undefined;
        draw('未保存のカウント操作を確認してから、最新の件数を読み込んでください。');
      }
    }
  });

  return { open: refresh, update() { if (visible() && !copyBusy) refresh(); } };
}
