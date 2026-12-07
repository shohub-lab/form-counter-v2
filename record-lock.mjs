const name = 'form-counter-pwa-prod-pending-operations';

export function holdPendingOperations(locks) {
  let resolveReady;
  let rejectReady;
  let release;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const held = new Promise(resolve => { release = resolve; });
  try {
    locks.request(name, { mode: 'shared' }, async () => {
      resolveReady();
      await held;
    }).catch(rejectReady);
  } catch (error) {
    rejectReady(error);
  }
  return { ready, release };
}

export function withoutPendingOperations(locks, save) {
  return locks.request(name, { mode: 'exclusive', ifAvailable: true }, async lock => {
    if (!lock) throw new Error('pending-counts');
    return save();
  });
}
