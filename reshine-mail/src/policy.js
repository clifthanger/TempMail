export const MAX_BYTES = 1024 * 1024;
export function normalizeAlias(value) {
  const alias = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(alias) || alias.includes('..')) throw new Error('Gunakan 1–32 huruf, angka, titik, garis bawah, atau tanda minus.');
  if (['admin','postmaster','abuse','support','security','noreply','no-reply'].includes(alias)) throw new Error('Nama ini dicadangkan.');
  return alias;
}
export function active(inbox, now) { return !!inbox && (!!inbox.owner_key || inbox.expires_at > now); }
export function textFromHtml(html = '') {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();
}
