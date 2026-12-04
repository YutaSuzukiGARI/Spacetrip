/**
 * 小さな画面（スマホ）で、文字のパネルが けしきを かくさないようにする しかけ。
 */

/** スマホの たて・よこ どちらでも「小さな画面」とみなす条件（style.css と同じ） */
const COMPACT_QUERY = '(max-width: 640px), (max-height: 500px)';

/** いま 小さな画面か（テストなど window が ない ときは false） */
export function isCompact(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(COMPACT_QUERY).matches;
}

/**
 * 字幕を、読みおわるころに 見出しだけへ たたむ（小さな画面のときだけ）。
 * 新しい字幕が出たら また ひらく。タップで ひらく／たたむ。
 */
export function autoCollapse(el: HTMLElement): void {
  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    if (!isCompact()) return;
    // ふりがなも数えるので、文字数より すこし長め
    const len = Math.min(320, (el.textContent ?? '').length);
    timer = window.setTimeout(() => el.classList.add('mini'), 3500 + len * 45);
  };
  const hasShow = (cls: string | null) => (cls ?? '').split(/\s+/).includes('show');
  new MutationObserver((records) => {
    const shown = el.classList.contains('show');
    if (!shown) {
      window.clearTimeout(timer);
      return;
    }
    // 「show」が はずれて また ついた＝新しい字幕
    if (records.some((r) => !hasShow(r.oldValue))) {
      el.classList.remove('mini');
      schedule();
    }
  }).observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  el.addEventListener('click', () => {
    if (!el.classList.contains('show')) return;
    if (el.classList.toggle('mini')) window.clearTimeout(timer);
    else schedule();
  });
}

/** タップで くわしい表示（.open）を きりかえる（計器など） */
export function toggleOnTap(el: HTMLElement): void {
  el.addEventListener('click', () => {
    if (isCompact()) el.classList.toggle('open');
  });
}
