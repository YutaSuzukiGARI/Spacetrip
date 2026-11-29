/**
 * ふりがな記法 `{漢字|かんじ}` を <ruby> に変換する。
 * それ以外の文字は HTML エスケープするので、データ側に HTML を書く必要はない。
 */
function escapeHtml(s: string): string {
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

/** ふりがなを取り除いた文字列（title 属性や読み上げ用） */
export function plain(text: string): string {
  return text.replace(RUBY, '$1');
}

/** 天体名にふりがなを付ける */
export function nameHtml(name: string, reading?: string): string {
  return reading ? ruby(`{${name}|${reading}}`) : escapeHtml(name);
}

/** 要素の中身をふりがな付きテキストにする */
export function setRuby(el: Element, text: string): void {
  el.innerHTML = ruby(text);
}
