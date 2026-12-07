export function createMissionLog(render, {
  schedule = setTimeout, cancel = clearTimeout, duration = 4000,
} = {}) {
  const entries = new Map();

  function clear(key) {
    const entry = entries.get(key);
    if (!entry) return;
    if (entry.timer !== undefined) cancel(entry.timer);
    entries.delete(key);
    render([...entries.values()]);
  }

  function show(key, kind, text) {
    const previous = entries.get(key);
    if (previous?.kind === kind && previous.text === text && kind === 'error') return;
    if (previous?.timer !== undefined) cancel(previous.timer);
    const entry = { key, kind, text };
    entries.set(key, entry);
    if (kind !== 'error') {
      entry.timer = schedule(() => {
        if (entries.get(key) === entry) clear(key);
      }, duration);
    }
    render([...entries.values()]);
  }

  return { show, clear };
}
