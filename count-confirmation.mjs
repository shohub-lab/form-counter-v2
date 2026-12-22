const holdMs = 30_000;
const fields = ['sent', 'failed'];

export function createCountConfirmation({
  now = Date.now, schedule = setTimeout, cancel = clearTimeout, onChange,
} = {}) {
  const deadlines = { sent: null, failed: null };
  let day;
  let style;
  let palette;
  let visible = false;
  let latestAccepted = 0;
  let ignoreThrough = 0;
  let timer;

  function notify(savedField, change) {
    try { onChange?.({ ...deadlines }, savedField, change); } catch { /* Drawing cannot affect confirmation state. */ }
  }

  function refresh(time) {
    let changed = false;
    for (const field of fields) {
      if (deadlines[field] !== null && deadlines[field] <= time) {
        deadlines[field] = null;
        changed = true;
      }
    }

    const next = visible ? Math.min(...fields.map(field => deadlines[field] ?? Infinity)) : Infinity;
    if ((timer?.due ?? Infinity) !== next) {
      if (timer) cancel(timer.handle);
      timer = undefined;
      if (Number.isFinite(next)) {
        const scheduled = { due: next };
        timer = scheduled;
        scheduled.handle = schedule(() => {
          if (timer !== scheduled) return;
          timer = undefined;
          if (refresh(now())) notify(undefined, { type: 'expired' });
        }, next - time);
      }
    }
    return changed;
  }

  return {
    sync(context) {
      const reset = context.reset || day !== context.day || style !== context.style;
      const visibilityChanged = visible !== context.visible;
      const paletteChanged = palette !== context.palette;
      if (reset) {
        ignoreThrough = latestAccepted;
        for (const field of fields) deadlines[field] = null;
      }
      ({ day, style, palette, visible } = context);
      const expired = refresh(now());
      if (reset || expired || visibilityChanged || paletteChanged) {
        notify(undefined, reset ? { type: 'reset' } : paletteChanged ? { type: 'palette' } : undefined);
      }
    },

    operation({ id, day: operationDay, field, outcome }) {
      if (outcome === 'accepted') {
        latestAccepted = id;
        return;
      }
      if ((style !== 'standard' && style !== 'metallic') || operationDay !== day || id <= ignoreThrough || outcome === 'unchanged') return;
      const time = now();
      deadlines[field] = outcome === 'saved' ? time + holdMs : null;
      refresh(time);
      notify(visible && outcome === 'saved' ? field : undefined, { type: outcome, field });
    },
  };
}
