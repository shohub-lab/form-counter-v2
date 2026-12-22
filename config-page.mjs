import { createConfig, defaults } from './config.mjs';

export function mountConfig({ store, log, isWritable, apply, previewSound }) {
  const el = id => document.getElementById(id);
  const config = createConfig(store);
  let failed = false;
  let conflicted = false;
  let uncertain = false;
  const status = message => { el('config-status').textContent = message; };

  function draw() {
    const readonly = !isWritable() || failed || conflicted || uncertain;
    const draft = config.draft;
    for (const [key, value] of Object.entries(draft)) {
      const control = el('config-' + key);
      if (typeof value === 'boolean') control.checked = value;
      else control.value = value;
      control.disabled = readonly || config.busy;
    }
    el('config-sound-preview').disabled = !previewSound || !draft.sound || !draft.volume;
    el('config-volume-value').textContent = draft.volume + '%';
    el('config-save').disabled = readonly || config.busy || !config.dirty;
    el('config-reset').disabled = readonly || config.busy;
    el('config-reload').hidden = !conflicted && !failed;
  }

  function load() {
    if (uncertain) return;
    try {
      config.load();
      apply(config.applied);
      failed = false;
      conflicted = false;
      status(isWritable() ? '' : 'この環境では設定を閲覧できます。設定の保存には安全な保存環境が必要です。');
      log.clear('config');
    } catch {
      failed = true;
      status('設定を読み取れないため、書込みを停止しました。');
      log.show('config', 'error', '設定を読み取れません。');
    }
    draw();
  }

  for (const [key, fallback] of Object.entries(defaults)) {
    const control = el('config-' + key);
    control.addEventListener('input', () => {
      config.set(key, typeof fallback === 'boolean' ? control.checked :
        key === 'volume' ? Number(control.value) : control.value);
      draw();
    });
  }
  el('config-sound-preview').addEventListener('click', async () => {
    if (el('config-sound-preview').disabled) return;
    const played = await previewSound(el('config-sound-kind').value, config.draft);
    el('config-sound-status').textContent = played ? '' : 'この環境では試聴できませんでした。';
  });
  el('config-reset').addEventListener('click', () => {
    if (el('config-reset').disabled) return;
    config.reset();
    status('初期値を下書きに反映しました。適用するには保存してください。');
    draw();
  });
  el('config-reload').addEventListener('click', () => {
    if (!config.dirty || window.confirm('下書きを破棄して最新の設定を読み込みますか？')) load();
  });
  el('config-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (el('config-save').disabled) return;
    const saving = config.save();
    draw();
    try {
      const result = await saving;
      if (result) {
        apply(config.applied, result);
        const message = result === 'reset' ? '設定を初期化しました。' : '設定を保存しました。';
        log.show('config', result === 'reset' ? 'reset' : 'success', message);
        status(message);
      }
    } catch (error) {
      conflicted = error.code === 'conflict';
      uncertain = error.code === 'commit-unknown';
      const message = conflicted ? '設定が別の画面で更新されました。下書きを保持しています。' :
        uncertain ? '設定の保存結果が不明です。再保存を停止しました。' :
        '設定を保存できません。下書きを保持しています。';
      log.show('config', 'error', message);
      status(message);
    } finally {
      draw();
    }
  });
  return {
    load,
    update: draw,
    leave() {
      if (config.busy) return false;
      if (config.dirty && !window.confirm('保存していない設定を破棄して戻りますか？')) return false;
      config.discard();
      return true;
    },
  };
}
