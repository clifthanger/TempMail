export const MAX_BYTES = 1024 * 1024;
export function normalizeAlias(value) {
  const alias = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(alias) || alias.includes('..')) throw new Error('Gunakan 1–32 huruf, angka, titik, garis bawah, atau tanda minus.');
  if (['admin','postmaster','abuse','support','security','noreply','no-reply'].includes(alias)) throw new Error('Nama ini dicadangkan.');
  return alias;
}
export function active(inbox, now) { return !!inbox && (!!inbox.owner_key || inbox.expires_at > now); }
export function textFromHtml(html = '') {
  let str = html;
  str = str.replace(/\r?\n/g, '\u0001')
    .replace(/<\!\-\-.*?\->/gi, ' ')
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|table|tr|td|th)\b[^>]*>/gi, '\n\n')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/^.*<body\b[^>]*>/i, '')
    .replace(/^.*<\/head\b[^>]*>/i, '')
    .replace(/^.*<\!doctype\b[^>]*>/i, '')
    .replace(/<\/body\b[^>]*>[\s\S]*$/i, '')
    .replace(/<a\b[^>]*href\s*=\s*["']?([^\s"']+)[^>]*>/gi, ' ($1) ')
    .replace(/<\/?(span|em|i|strong|b|u|a)\b[^>]*>/gi, '')
    .replace(/<li\b[^>]*>[\n\u0001\s]*/gi, '* ')
    .replace(/<hr\b[^>]*>/g, '\n-------------\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\u0001/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/^\s+$/gm, '')
    .replace(/\n\n+/g, '\n\n')
    .replace(/^\n+/, '\n')
    .replace(/\n+$/, '\n')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(d))
    .replace(/&nbsp;/g, ' ');
  return str;
}
