const tokyo = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
});

export function tokyoDay(now) {
  const parts = Object.fromEntries(tokyo.formatToParts(now).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

function counts(records, day) {
  return records[day] ?? { sent: 0, failed: 0 };
}

function apply(records, { day, field, delta }) {
  const current = counts(records, day);
  const next = { ...current, [field]: Math.max(0, current[field] + delta) };
  if (!Number.isSafeInteger(next.sent + next.failed)) return null;
  if (next[field] === current[field]) return records;
  return { ...records, [day]: next };
}

export function createCounter({ store, now = Date.now, render, holdPending, onOperation }) {
  let saved;
  let displayed = {};
  let queue = [];
  let nextId = 0;
  let active;
  let lease;
  let problem;
  let mode = 'checking';
  let preview;
  let previewRows;
  let day = tokyoDay(now());

  function publish() {
    render({
      day,
      mode,
      problem,
      pending: queue.length,
      saved: saved && counts(saved.value, day),
      shown: saved && counts(displayed, day),
      preview: previewRows,
    });
  }

  function notifyOperation(operation, outcome) {
    try { onOperation?.({ ...operation, outcome }); } catch { /* Observers cannot interrupt counting or saving. */ }
  }

  function load() {
    try {
      saved = store.loadRecords();
      displayed = saved.value;
    } catch (error) {
      problem = error.code ?? 'read-failed';
    }
  }

  function setWritable(available) {
    if (problem && !saved) mode = 'readonly';
    else if (!available) {
      mode = 'readonly';
      problem = 'lock-unavailable';
    } else if (saved?.status === 'missing') mode = 'new';
    else mode = 'ready';
    publish();
  }

  async function flush() {
    if (holdPending) {
      try {
        lease ??= holdPending();
        await lease.ready;
      } catch {
        lease?.release();
        lease = undefined;
        problem = 'lock-unavailable';
        mode = 'readonly';
        notifyOperation(queue[0], 'failed');
        publish();
        return;
      }
    }
    while (queue.length && mode === 'ready') {
      const operation = queue[0];
      const candidate = apply(saved.value, operation);
      let outcome = candidate === saved.value ? 'unchanged' : 'saved';
      try {
        saved = await store.saveRecords(saved, candidate);
        queue.shift();
        if (!queue.length) {
          lease?.release();
          lease = undefined;
        }
      } catch (error) {
        problem = error.code ?? 'commit-unknown';
        mode = problem === 'lock-unavailable' ? 'readonly' : 'paused';
        outcome = 'failed';
      }
      notifyOperation(operation, outcome);
      publish();
    }
  }

  function run() {
    if (active) return active;
    active = Promise.resolve().then(flush).finally(() => { active = undefined; });
    return active;
  }

  function confirm(field, delta) {
    day = tokyoDay(now());
    if (mode !== 'ready' || !['sent', 'failed'].includes(field) || ![-1, 1].includes(delta)) {
      publish();
      return;
    }
    const operation = { id: ++nextId, day, field, delta };
    const candidate = apply(displayed, operation);
    if (!candidate || candidate === displayed) {
      publish();
      return;
    }
    displayed = candidate;
    queue.push(operation);
    notifyOperation(operation, 'accepted');
    publish();
    return run();
  }

  function reviewConflict() {
    if (!['conflict', 'review-failed'].includes(problem) || active) return;
    try {
      const latest = store.loadRecords();
      if (latest.status !== 'loaded') throw new Error('History is missing.');
      let result = latest.value;
      for (const operation of queue) {
        result = apply(result, operation);
        if (!result) throw new Error('Count exceeds safe integer range.');
      }
      preview = { latest, result };
      previewRows = [...new Set(queue.map(operation => operation.day))].map(key => ({
        day: key, saved: counts(latest.value, key), proposed: counts(result, key),
      }));
    } catch {
      preview = undefined;
      previewRows = undefined;
      problem = 'review-failed';
    }
    publish();
  }

  function approveConflict() {
    if (!preview || active) return;
    saved = preview.latest;
    displayed = preview.result;
    preview = undefined;
    previewRows = undefined;
    problem = undefined;
    mode = 'ready';
    publish();
    return run();
  }

  function retry() {
    if (!['write-failed', 'read-failed', 'lock-unavailable'].includes(problem) ||
        !queue.length || active) return;
    problem = undefined;
    mode = 'ready';
    publish();
    return run();
  }

  function enableNewRecords() {
    if (mode !== 'new') return;
    mode = 'ready';
    publish();
  }

  load();
  publish();
  return {
    setWritable, enableNewRecords, confirm, retry, reviewConflict, approveConflict,
    refreshSaved() {
      if (queue.length || mode !== 'ready') return;
      try {
        const latest = store.loadRecords();
        if (latest.status === 'missing' && saved.status === 'loaded') {
          problem = 'read-failed';
          mode = 'readonly';
        } else {
          saved = latest;
          displayed = latest.value;
        }
      } catch (error) {
        problem = error.code ?? 'read-failed';
        mode = 'readonly';
      }
      publish();
    },
    refreshDay() {
      const current = tokyoDay(now());
      if (current !== day) {
        day = current;
        publish();
      }
    },
  };
}
