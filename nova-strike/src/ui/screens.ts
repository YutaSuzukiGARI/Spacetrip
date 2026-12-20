import { DIFFICULTIES } from '../data/missions';
import type { MissionResult } from '../sim/scoring';
import type { Settings } from '../save';
import { ruby } from './ruby';

const $ = (id: string) => document.getElementById(id)!;

export type ScreenId = 'title' | 'hangar' | 'mission' | 'result' | 'pause';

/** 画面の切り替え（body[data-screen] と section の hidden） */
export function showScreen(id: ScreenId): void {
  const map: Record<string, boolean> = {
    title: id === 'title',
    hangar: id === 'hangar',
    hud: id === 'mission' || id === 'pause' || id === 'result',
    pause: id === 'pause',
    result: id === 'result',
  };
  for (const [sec, on] of Object.entries(map)) $(sec).hidden = !on;
  document.body.dataset.screen = id === 'pause' || id === 'result' ? 'mission' : id;
}

type SettingKey = 'sound' | 'music' | 'invertY' | 'levelAssist' | 'quality';

const SETTING_LABEL: Record<SettingKey, (s: Settings) => string> = {
  sound: (s) => `{効果音|こうかおん}：${s.sound ? 'ON' : 'OFF'}`,
  music: (s) => `BGM：${s.music ? 'ON' : 'OFF'}`,
  invertY: (s) => `{上下|じょうげ}{反転|はんてん}：${s.invertY ? 'ON' : 'OFF'}`,
  levelAssist: (s) => `{水平|すいへい}アシスト：${s.levelAssist ? 'ON' : 'OFF'}`,
  quality: (s) => `{画質|がしつ}：${s.quality === 'auto' ? 'じどう' : s.quality === 'high' ? 'たかい' : 'かるい'}`,
};

/** ポーズ画面の設定ボタン */
export function renderSettings(settings: Settings, onChange: (key: SettingKey) => void): void {
  const el = $('settings');
  el.innerHTML = (Object.keys(SETTING_LABEL) as SettingKey[])
    .map((k) => {
      const on = k === 'quality' ? settings.quality !== 'low' : !!settings[k];
      return `<button type="button" class="toggle" data-setting="${k}" aria-pressed="${on}">${ruby(SETTING_LABEL[k](settings))}</button>`;
    })
    .join('');
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-setting]');
    if (!b) return;
    onChange(b.dataset.setting as SettingKey);
  };
}

export function toggleSetting(s: Settings, key: SettingKey): void {
  if (key === 'quality') s.quality = s.quality === 'auto' ? 'high' : s.quality === 'high' ? 'low' : 'auto';
  else s[key] = !s[key];
}

/** 操作説明（ポーズ画面） */
export function renderHelp(touch: boolean): void {
  const rows = touch
    ? [
        ['ひだり{半分|はんぶん}を なぞる', 'そうじゅう'],
        ['{主砲|しゅほう}', 'こうげき（ビームは ためて はなす）'],
        ['とくしゅ', '{副兵装|ふくへいそう}'],
        ['ブースト', 'かそく'],
        ['かいひ', 'くるっと よける（{一瞬|いっしゅん} むてき）'],
      ]
    : [
        ['マウス / {矢印|やじるし}キー', 'そうじゅう'],
        ['{左|ひだり}クリック / J / Z', '{主砲|しゅほう}（ビーム：ためて はなす ／ ミサイル：おしたまま ロック）'],
        ['{右|みぎ}クリック / K / C', '{副兵装|ふくへいそう}'],
        ['W / Space / Shift', 'ブースト'],
        ['S / X', 'ブレーキ（{小回|こまわ}り）'],
        ['A・D / Q・E', 'ロール（かたむき）'],
        ['A A / D D / F', 'かいひ ロール（{一瞬|いっしゅん} むてき）'],
        ['Tab / R / ホイール{押|お}し', 'ねらう{敵|てき}を かえる'],
        ['Esc / P', 'ポーズ'],
        ['ゲームパッド', 'スティック＋RT {主砲|しゅほう}・LT {副兵装|ふくへいそう}・A ブースト・X かいひ'],
      ];
  $('help').innerHTML = `<table>${rows.map(([a, b]) => `<tr><td>${ruby(a)}</td><td>${ruby(b)}</td></tr>`).join('')}</table>`;
}

/** 結果画面。数字はカウントアップして出す */
export function renderResult(r: MissionResult, difficulty: string, newRecord: boolean, onDone: () => void): () => void {
  $('result-title').innerHTML = r.cleared ? 'MISSION COMPLETE' : 'MISSION FAILED';
  $('result-title').style.color = r.cleared ? '#9affd8' : '#ff8a7a';
  const rankEl = $('result-rank');
  rankEl.textContent = '';
  rankEl.className = 'rank';
  $('result-record').hidden = true;
  const diffName = DIFFICULTIES[difficulty as keyof typeof DIFFICULTIES]?.name ?? difficulty;
  const mm = Math.floor(r.time / 60);
  const ss = Math.floor(r.time % 60)
    .toString()
    .padStart(2, '0');
  const rows: Array<[string, number | string, string?]> = [
    ['むずかしさ', ruby(diffName)],
    ['げきは スコア', r.score],
    ['タイム ボーナス', r.timeBonus],
    ['そうこう ボーナス', r.hullBonus],
    ['ごうけい', r.total, 'total'],
    ['タイム', `${mm}:${ss}`],
    ['げきは', `${r.kills}`],
    ['さいだい コンボ', `${r.maxCombo}`],
    ['めいちゅうりつ', `${Math.round(r.accuracy * 100)}%`],
  ];
  const dl = $('result-stats');
  dl.innerHTML = rows
    .map(([k, v, cls], i) => `<dt class="${cls ?? ''}">${ruby(k)}</dt><dd class="${cls ?? ''}" data-i="${i}" data-v="${typeof v === 'number' ? v : ''}">${typeof v === 'number' ? '0' : v}</dd>`)
    .join('');
  const nums = [...dl.querySelectorAll<HTMLElement>('dd[data-v]')].filter((d) => d.dataset.v !== '');
  let t = 0;
  let raf = 0;
  let last = performance.now();
  let done = false;
  const DURATION = 1.4;
  const tick = (now: number) => {
    t += Math.min(0.1, (now - last) / 1000);
    last = now;
    const k = Math.min(1, t / DURATION);
    const e = 1 - Math.pow(1 - k, 3);
    for (const d of nums) d.textContent = Math.round(Number(d.dataset.v) * e).toLocaleString();
    if (k < 1) {
      raf = requestAnimationFrame(tick);
    } else if (!done) {
      done = true;
      rankEl.textContent = r.rank;
      rankEl.className = `rank r-${r.rank}`;
      $('result-record').hidden = !newRecord;
      onDone();
    }
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
