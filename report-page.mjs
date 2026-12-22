import { copyReport, readReportSnapshot } from './report.mjs';
import { analyzeReportTemplate, DEFAULT_REPORT_TEMPLATE, REPORT_TEMPLATE_LIMIT } from './report-template.mjs';
import { withoutPendingOperations } from './record-lock.mjs';

const validationMessages = {
  empty: '本文を入力してください。',
  'too-long': '本文は1,000文字以内にしてください。',
  'unknown-field': '使用できない差し込み項目があります。',
  'unmatched-brace': '差し込み項目の波括弧を確認してください。',
};

export function mountReport({ store, getCounterState, log, managedNavigation = false }) {
  const el = id => document.getElementById(id);
  const editor = el('report-template');
  let current;
  let editBase;
  let editMessage = '';
  let saving = false;
  let copyBusy = false;
  const visible = () => !el('report-view').hidden;
  const hasPending = () => getCounterState().pending > 0;
  const templateOf = snapshot => snapshot.value.template ?? DEFAULT_REPORT_TEMPLATE;
  const dirty = () => Boolean(editBase && editor.value !== templateOf(editBase));
  const confirm = message => window.confirm(message);
  function warnBeforeLeaving(event) {
    if (!dirty() && !saving) return;
    event.preventDefault();
    event.returnValue = '';
  }

  function draw(message = '') {
    const editing = Boolean(editBase);
    el('report-date').textContent = current?.day ?? '';
    el('report-preview').value = editing ? '' : current?.text ?? '';
    el('report-live-preview').textContent = editing ? current?.text ?? '' : '';
    el('report-copy').disabled = editing || !current?.text || copyBusy;
    el('report-status').textContent = message;
  }

  function refresh() {
    current = undefined;
    let template;
    try {
      template = editBase ? editor.value : templateOf(store.loadReportTemplate());
    } catch {
      el('report-edit').disabled = true;
      el('report-name-row').hidden = true;
      draw('保存済みテンプレートを読み取れません。元のデータは保持しています。');
      return;
    }
    const analysis = analyzeReportTemplate(template);
    el('report-edit').disabled = copyBusy;
    el('report-name-row').hidden = !(analysis.fields?.has('案件名') ?? template.includes('{案件名}'));
    if (editBase) {
      el('report-length').textContent = analysis.characterCount + ' / ' + REPORT_TEMPLATE_LIMIT;
      el('report-validation').textContent = validationMessages[analysis.error] ?? editMessage;
      el('report-validation').hidden = !el('report-validation').textContent;
      el('report-save').disabled = Boolean(analysis.error || saving);
    }
    if (hasPending()) {
      draw('COUNTERに未保存の操作があります。保存結果を確認してから報告文を作成してください。');
      return;
    }
    try {
      current = readReportSnapshot(store, el('report-name').value, Date.now(), template);
      draw(current.missing ? '保存済み履歴を確認できません。' :
        current.text || analysis.error ? '' : '案件名を入力してください。');
    } catch {
      draw('保存済み履歴を読み取れません。');
    }
  }

  const editControls = ['report-editing', 'report-fields', 'report-editor', 'report-live', 'report-edit-actions'];
  const normalControls = ['report-edit', 'report-preview-row', 'report-normal-actions'];

  function setMode(editing) {
    for (const id of editControls) el(id).hidden = !editing;
    for (const id of normalControls) el(id).hidden = editing;
    refresh();
  }

  function leave() {
    if (!editBase) return true;
    if (saving || (dirty() && !confirm('保存していない報告文を破棄しますか？'))) return false;
    closeEditor();
    return true;
  }

  function closeEditor() {
    editBase = undefined;
    editMessage = '';
    window.removeEventListener('beforeunload', warnBeforeLeaving);
    setMode(false);
  }

  function changeDraft() {
    editMessage = '';
    refresh();
  }

  el('report-edit').addEventListener('click', () => {
    if (editBase || copyBusy) return;
    try {
      editBase = store.loadReportTemplate();
    } catch {
      refresh();
      return;
    }
    editor.value = templateOf(editBase);
    editor.setSelectionRange(0, 0);
    window.addEventListener('beforeunload', warnBeforeLeaving);
    setMode(true);
    editor.focus();
  });

  const insertions = { name: '案件名', sent: '完了', failed: '不可', total: '合計' };
  for (const [id, field] of Object.entries(insertions)) {
    el('report-insert-' + id).addEventListener('click', () => {
      if (!editBase || saving) return;
      editor.setRangeText('{' + field + '}', editor.selectionStart, editor.selectionEnd, 'end');
      editor.focus();
      changeDraft();
    });
  }

  editor.addEventListener('input', changeDraft);
  el('report-cancel').addEventListener('click', () => {
    if (leave()) el('report-edit').focus();
  });
  el('report-reset').addEventListener('click', () => {
    if (!editBase || saving || !confirm('初期テンプレートを編集欄に読み込みますか？ 保存するまでは反映されません。')) return;
    editor.value = DEFAULT_REPORT_TEMPLATE;
    changeDraft();
  });

  el('report-save').addEventListener('click', async () => {
    if (!editBase || saving) return;
    const draft = editor.value;
    const analysis = analyzeReportTemplate(draft);
    if (analysis.error) return;
    if (analysis.missingCountFields.length &&
        !confirm('件数の差し込み項目「' + analysis.missingCountFields.join('・') + '」がありません。このまま保存しますか？')) return;

    saving = true;
    editor.readOnly = true;
    refresh();
    try {
      if (draft === DEFAULT_REPORT_TEMPLATE) await store.resetReportTemplate(editBase);
      else await store.saveReportTemplate(editBase, draft);
      closeEditor();
      el('report-edit').focus();
    } catch (error) {
      editMessage = error.code === 'conflict'
        ? '別の画面でテンプレートが更新されました。下書きは保持しています。内容を控えてから編集を開き直してください。'
        : error.code === 'commit-unknown'
          ? '保存結果を確認できません。下書きは保持しています。内容を控えてから保存済みテンプレートを確認してください。'
          : 'テンプレートを保存できませんでした。下書きは保持しています。';
    } finally {
      saving = false;
      editor.readOnly = false;
      refresh();
    }
  });

  if (!managedNavigation) {
    el('show-report').addEventListener('click', () => {
      el('counter-view').hidden = true;
      el('record-view').hidden = true;
      el('report-view').hidden = false;
      refresh();
    });
    for (const id of ['show-counter', 'show-record']) {
      el(id).addEventListener('click', () => { if (leave()) el('report-view').hidden = true; });
    }
  }
  el('report-name').addEventListener('input', refresh);
  el('report-refresh').addEventListener('click', refresh);

  el('report-copy').addEventListener('click', async () => {
    if (editBase || copyBusy || !current?.text || hasPending()) {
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
    el('report-edit').disabled = true;
    draw('コピーを確認しています。');
    let reason;
    try {
      await copyReport({
        clipboard: navigator.clipboard, Item: globalThis.ClipboardItem,
        validate: () => withoutPendingOperations(locks, () => {
          if (!visible() || editBase || hasPending()) throw new Error('pending-counts');
          const template = templateOf(store.loadReportTemplate());
          const latest = readReportSnapshot(store, el('report-name').value, Date.now(), template);
          if (latest.missing || ['day', 'name', 'template', 'sent', 'failed'].some(key => latest[key] !== expected[key])) {
            throw new Error('report-changed');
          }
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

  return { open: refresh, leave, update() { if (visible() && !copyBusy) refresh(); } };
}
