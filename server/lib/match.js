// Pure helpers (no Firebase) so they are easy to test.
const norm = (s) => String(s || '').toLowerCase().normalize('NFKC').trim();

/** Does `text` trigger an automation with these keywords? Empty keywords = match everything. */
function matches(text, keywords, matchType = 'contains') {
  const t = norm(text);
  if (!t) return false;
  const list = (keywords || []).map(norm).filter(Boolean);
  if (!list.length) return true;
  if (matchType === 'exact') return list.includes(t);
  return list.some((k) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(k)}($|[^\\p{L}\\p{N}])`, 'u').test(t));
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Fill {{name}} placeholders. */
function render(template, vars = {}) {
  return String(template || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '');
}

function pickReply(list) {
  const l = (list || []).filter(Boolean);
  return l.length ? l[Math.floor(Math.random() * l.length)] : null;
}
module.exports = { matches, render, pickReply };
