export const DEFAULT_REPORT_TEMPLATE = [
  'お疲れ様です。',
  '本日は{案件名}様案件{合計}件(完了{完了}件、不可{不可}件)入力しました。',
  '明日もよろしくお願いいたします。',
].join('\n');

export const REPORT_TEMPLATE_LIMIT = 1000;

const countFields = ['完了', '不可', '合計'];
const allowedFields = new Set(['案件名', ...countFields]);

export function analyzeReportTemplate(template) {
  if (typeof template !== 'string') return { error: 'invalid-type' };
  const characterCount = [...template].length;
  if (characterCount > REPORT_TEMPLATE_LIMIT) return { characterCount, error: 'too-long' };
  if (!template.trim()) return { characterCount, error: 'empty' };

  const fields = new Set();
  const parts = [];
  for (const [part] of template.matchAll(/[^{}]+|\{[^{}]*\}|[{}]/gu)) {
    if (part === '{' || part === '}') return { characterCount, error: 'unmatched-brace' };
    if (part.startsWith('{')) {
      const field = part.slice(1, -1);
      if (!allowedFields.has(field)) return { characterCount, error: 'unknown-field' };
      fields.add(field);
      parts.push({ field });
    } else {
      parts.push({ text: part });
    }
  }

  return { characterCount, fields, parts, missingCountFields: countFields.filter(field => !fields.has(field)) };
}

export function renderReportTemplate(template, name, { sent, failed }) {
  const analysis = analyzeReportTemplate(template);
  if (analysis.error) return '';
  const customer = analysis.fields.has('案件名') ? name.trim() : '';
  if (analysis.fields.has('案件名') && (!customer || /[\r\n\u2028\u2029]/.test(customer))) return '';
  const values = { 案件名: customer, 完了: sent, 不可: failed, 合計: sent + failed };
  return analysis.parts.map(part => part.text ?? values[part.field]).join('');
}
