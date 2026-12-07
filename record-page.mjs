import { recordsCsv, CSV_NAME } from './csv.mjs';
import { savePastRecord, parseCounts, summarizeRecords } from './records.mjs';
import { tokyoDay } from './counter.mjs';
import { withoutPendingOperations } from './record-lock.mjs';

export function mountRecords({ store, counter, getCounterState, isWritable, log, managedNavigation = false, animateBars }) {
  const el = id => document.getElementById(id);
  let snapshot;
  let editingBase;
  let editorDay = '';
  let busy = false;
  let stale = false;
  let uncertain = false;
  let detailDay = '';
  const status = message => { el('record-status').textContent = message; };
  const shown = () => !el('record-view').hidden;
  const pending = () => getCounterState().pending > 0;
  const today = () => tokyoDay(Date.now());
  const countsText = row => '完了 ' + row.sent + '件、不可 ' + row.failed + '件';
  const makeOption = (label, value) => {
    const option = document.createElement('option');
    option.textContent = label;
    option.value = value;
    return option;
  };

  function showControls() {
    el('edit-save').disabled = !isWritable() || !editingBase || pending() || busy || stale || uncertain;
    el('edit-review').hidden = !stale || uncertain;
    el('record-export').disabled = !snapshot;
    el('record-pending').textContent = pending()
      ? 'COUNTERに未保存の操作があります。先に保存状態を確認してください。CSVには保存済み履歴だけを含めます。'
      : '';
    el('edit-day').disabled = busy || uncertain;
    el('edit-sent').disabled = busy || uncertain;
    el('edit-failed').disabled = busy || uncertain;
  }

  function load() {
    try {
      snapshot = store.loadRecords();
      return true;
    } catch {
      snapshot = undefined;
      status('保存済みの履歴を読み取れません。');
      return false;
    }
  }

  function draw() {
    const monthView = el('record-period').value === 'month';
    el('record-month-row').hidden = !monthView;
    const month = el('record-month').value;
    const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
    const records = snapshot?.value ?? {};
    const data = summarizeRecords(monthView && !validMonth ? {} : records, monthView ? month : '');
    el('record-totals').textContent = !snapshot ? '' : monthView && !validMonth
      ? '年・月を選択してください。'
      : '合計 ' + data.total + '件、' + countsText(data) + '、業務日平均 ' + data.average + '、成功率 ' + data.rate;

    const max = data.rows.reduce((top, row) => Math.max(top, row.sent + row.failed), 1);
    const detail = data.rows.find(row => row.day === detailDay);
    el('record-detail').textContent = detail ? detail.day + '　' + countsText(detail) : '';
    el('record-bars').replaceChildren(...data.rows.map(row => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = row.day + '　' + countsText(row);
      button.addEventListener('click', () => {
        detailDay = row.day;
        el('record-detail').textContent = row.day + '　' + countsText(row);
      });
      const bar = document.createElement('span');
      bar.className = 'record-bar';
      bar.setAttribute('aria-hidden', 'true');
      for (const value of [row.sent, row.failed]) {
        const segment = document.createElement('span');
        segment.style.width = value / max * 100 + '%';
        bar.append(segment);
      }
      item.append(button, bar);
      return item;
    }));

    animateBars?.(el('record-bars'));
    const days = Object.keys(records).filter(day => day < today()).sort().reverse();
    el('edit-day').replaceChildren(makeOption('選択してください', ''),
      ...days.map(day => makeOption(day, day)));
    el('edit-day').value = editorDay;
    showControls();
  }

  function selectDay() {
    editorDay = el('edit-day').value;
    editingBase = snapshot && Object.hasOwn(snapshot.value, editorDay) ? snapshot : undefined;
    stale = false;
    const row = editingBase?.value[editorDay];
    el('edit-baseline').textContent = row ? '保存済み　' + countsText(row) : '';
    el('edit-sent').value = row?.sent ?? '';
    el('edit-failed').value = row?.failed ?? '';
    showControls();
  }

  function open() {
    el('counter-view').hidden = true;
    el('record-view').hidden = false;
    if (!el('record-month').value) el('record-month').value = today().slice(0, 7);
    load();
    draw();
  }
  if (!managedNavigation) {
    el('show-record').addEventListener('click', open);
    el('show-counter').addEventListener('click', () => {
      el('record-view').hidden = true;
      el('counter-view').hidden = false;
      counter.refreshSaved();
    });
  }
  el('record-period').addEventListener('change', draw);
  el('record-month').addEventListener('change', draw);
  el('edit-day').addEventListener('change', selectDay);

  el('edit-review').addEventListener('click', () => {
    if (!load()) return;
    const row = snapshot.value[editorDay];
    if (!row || editorDay >= today()) {
      status('対象の日付を確認できません。保存を停止しています。');
      return;
    }
    editingBase = snapshot;
    stale = false;
    el('edit-baseline').textContent = '最新の保存済み　' + countsText(row);
    status('最新値と入力内容を確認し、修正する場合は保存を押してください。');
    draw();
  });

  el('record-edit').addEventListener('submit', async event => {
    event.preventDefault();
    if (el('edit-save').disabled) return;
    const counts = parseCounts(el('edit-sent').value, el('edit-failed').value);
    if (!counts) {
      status('件数には0以上の整数を入力してください。合計は安全に扱える上限以下にしてください。');
      return;
    }
    busy = true;
    showControls();
    try {
      snapshot = await withoutPendingOperations(navigator.locks, () => savePastRecord(
        store, editingBase, editorDay, today(), counts, pending,
      ));
      editingBase = snapshot;
      el('edit-baseline').textContent = '保存済み　' + countsText(counts);
      counter.refreshSaved();
      status('過去実績を保存しました。');
      log?.show('record-save', 'success', '過去実績を保存しました。');
    } catch (error) {
      const code = error.code ?? error.message;
      stale = code === 'conflict';
      uncertain = code === 'commit-unknown';
      if (stale && load()) status('他の画面で履歴が更新されました。入力は保持しています。最新値を確認してください。');
      else if (code === 'pending-counts') status('未保存のカウント操作があります。先にその保存状態を確認してください。');
      else if (uncertain) status('保存結果を確定できません。入力を保持し、再保存を停止しました。');
      else if (!stale) status('修正を保存できません。入力は保持しています。');
      log?.show('record-save', 'error', el('record-status').textContent);
    } finally {
      busy = false;
      draw();
    }
  });

  el('record-export').addEventListener('click', () => {
    if (!load()) {
      draw();
      return;
    }
    try {
      const blob = new Blob([recordsCsv(snapshot.value)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = CSV_NAME;
      try {
        anchor.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      status('保存済み履歴のCSV出力を開始しました。');
      log?.show('record-csv', 'info', '保存済み履歴のCSV出力を開始しました。');
    } catch {
      status('CSV出力を開始できませんでした。');
      log?.show('record-csv', 'error', 'CSV出力を開始できませんでした。');
    }
    draw();
  });

  return {
    open,
    updateCounter() {
      if (shown()) showControls();
    },
  };
}
