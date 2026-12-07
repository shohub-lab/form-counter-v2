export function summarizeRecords(records, month = '') {
  const days = Object.keys(records).sort().filter(day => {
    const { sent, failed } = records[day];
    return sent + failed > 0 && (!month || day.startsWith(month + '-'));
  });
  const rows = (month ? days : days.slice(-7)).map(day => ({ day, ...records[day] }));
  let sent = 0n;
  let failed = 0n;
  for (const row of rows) {
    sent += BigInt(row.sent);
    failed += BigInt(row.failed);
  }
  const total = sent + failed;
  return {
    rows, sent, failed, total,
    average: rows.length ? decimal(total * 10n, BigInt(rows.length)) : '—',
    rate: total ? decimal(sent * 1000n, total) + '%' : '—',
  };
}

function decimal(numerator, denominator) {
  const tenths = (2n * numerator + denominator) / (2n * denominator);
  return (tenths / 10n) + '.' + (tenths % 10n);
}

export function parseCounts(sentText, failedText) {
  const values = [sentText, failedText];
  if (!values.every(value => /^\d+$/.test(value))) return null;
  const [sent, failed] = values.map(Number);
  return Number.isSafeInteger(sent + failed) ? { sent, failed } : null;
}

export async function savePastRecord(store, base, day, today, counts, hasPending) {
  if (hasPending()) throw new Error('pending-counts');
  if (!base || day >= today || !Object.hasOwn(base.value, day)) throw new Error('invalid-day');
  if (!counts) throw new Error('invalid-counts');
  return store.saveRecords(base, { ...base.value, [day]: counts });
}
