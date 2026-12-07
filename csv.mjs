export const CSV_NAME = '営業フォーム記録.csv';

export function recordsCsv(records) {
  const rows = ['日付,送信完了,送信不可,合計,成功率'];
  for (const day of Object.keys(records).sort()) {
    const { sent, failed } = records[day];
    const total = sent + failed;
    const rate = total ? (sent / total * 100).toFixed(1) + '%' : '—';
    rows.push([day, sent, failed, total, rate].join(','));
  }
  return '\ufeff' + rows.join('\r\n');
}
