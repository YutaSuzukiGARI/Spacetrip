/** ふりがな記法 `{漢字|かんじ}` を <ruby> にする（それ以外は HTML エスケープ） */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;

export function ruby(text: string): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(RUBY)) {
    out += escapeHtml(text.slice(last, m.index));
    out += `<ruby>${escapeHtml(m[1])}<rt>${escapeHtml(m[2])}</rt></ruby>`;
    last = m.index! + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

/** ふりがなを外した文字列 */
export function plain(text: string): string {
  return text.replace(RUBY, '$1');
}
