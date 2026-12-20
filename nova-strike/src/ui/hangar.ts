import { defaultLoadout, FRAMES, getFrame } from '../data/frames';
import { DIFFICULTIES, MISSION_1 } from '../data/missions';
import { ACCENT_COLORS, BODY_COLORS, GLOW_COLORS, PAINT_PRESETS } from '../data/paints';
import { ARMORS, ENGINES, SHIELDS } from '../data/parts';
import type { DifficultyId, Loadout, StatMods } from '../data/types';
import { PRIMARIES, SECONDARIES } from '../data/weapons';
import { statBars } from '../sim/loadout';
import type { SaveData } from '../save';
import { escapeHtml, plain, ruby } from './ruby';

type SlotKey = 'frame' | 'primary' | 'secondary' | 'engine' | 'shield' | 'armor' | 'paint';

const SLOT_LABEL: Record<SlotKey, string> = {
  frame: '{艦体|かんたい}',
  primary: '{主砲|しゅほう}',
  secondary: '{副兵装|ふくへいそう}',
  engine: 'エンジン',
  shield: 'シールド',
  armor: '{装甲|そうこう}',
  paint: 'カラー',
};

const MOD_LABEL: Partial<Record<keyof StatMods, string>> = {
  hullPct: 'そうこう',
  shieldPct: 'シールド',
  shieldRegenPct: 'かいふく',
  shieldDelayPct: 'かいふくまで',
  cruisePct: 'はやさ',
  boostPct: 'ブースト',
  boostCapPct: 'ブーストのながさ',
  turnPct: 'せんかい',
  damagePct: 'こうげき',
};

function modsText(m: StatMods): string {
  const parts: string[] = [];
  for (const [k, label] of Object.entries(MOD_LABEL)) {
    const v = m[k as keyof StatMods];
    if (!v) continue;
    // 「かいふくまで」は短いほうが良い
    const good = k === 'shieldDelayPct' ? v < 0 : v > 0;
    parts.push(`<span class="${good ? 'up' : 'down'}">${label} ${v > 0 ? '+' : ''}${v}%</span>`);
  }
  return parts.join(' ');
}

const $ = (id: string) => document.getElementById(id)!;

/** ハンガー画面：フレームを選び、スロットごとにパーツを付けかえる */
export class HangarUI {
  private slot: SlotKey = 'frame';
  private preview: Loadout | null = null;

  constructor(
    private save: SaveData,
    private onChange: (l: Loadout) => void,
    private onSound: (kind: 'move' | 'select') => void,
  ) {
    $('option-list').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-frame]');
      if (!b) return;
      const id = b.dataset.frame as Loadout['frame'];
      if (id === this.loadout.frame) return;
      // フレームを変えたら、そのフレームのおすすめ構成に（色は引きつぐ）
      const paint = this.loadout.paint;
      const next = defaultLoadout(id);
      if (this.paintCustomized) next.paint = { ...paint };
      this.set(next);
      this.onSound('select');
    });
    $('slot-list').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]');
      if (!b) return;
      this.slot = b.dataset.slot as SlotKey;
      this.onSound('move');
      this.render();
    });
    const opts = $('option-list');
    opts.addEventListener('click', (e) => this.onOption(e));
    opts.addEventListener('pointerover', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-opt]');
      if (!b || this.slot === 'paint' || this.slot === 'frame') return;
      this.preview = { ...this.loadout, [this.slot]: b.dataset.opt };
      this.renderStats();
    });
    opts.addEventListener('pointerleave', () => {
      this.preview = null;
      this.renderStats();
    });
    $('slot-tabs').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-myslot]');
      if (!b) return;
      this.save.slot = Number(b.dataset.myslot);
      this.onSound('select');
      this.onChange(this.loadout);
      this.render();
    });
    $('difficulty').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-diff]');
      if (!b) return;
      this.save.settings.difficulty = b.dataset.diff as DifficultyId;
      this.onSound('move');
      this.render();
      this.onChange(this.loadout);
    });
  }

  private paintCustomized = false;

  get loadout(): Loadout {
    return this.save.slots[this.save.slot];
  }

  private set(l: Loadout): void {
    this.save.slots[this.save.slot] = l;
    this.onChange(l);
    this.render();
  }

  private onOption(e: Event): void {
    const t = e.target as HTMLElement;
    const sw = t.closest<HTMLButtonElement>('[data-color]');
    if (sw) {
      const part = sw.dataset.part as keyof Loadout['paint'];
      this.paintCustomized = true;
      this.set({ ...this.loadout, paint: { ...this.loadout.paint, [part]: sw.dataset.color! } });
      this.onSound('move');
      return;
    }
    const pr = t.closest<HTMLButtonElement>('[data-preset]');
    if (pr) {
      this.paintCustomized = true;
      this.set({ ...this.loadout, paint: { ...PAINT_PRESETS[Number(pr.dataset.preset)].paint } });
      this.onSound('select');
      return;
    }
    const b = t.closest<HTMLButtonElement>('[data-opt]');
    if (!b || this.slot === 'paint' || this.slot === 'frame') return;
    this.preview = null;
    this.set({ ...this.loadout, [this.slot]: b.dataset.opt } as Loadout);
    this.onSound('select');
  }

  render(): void {
    const l = this.loadout;
    const f = getFrame(l.frame);
    document.documentElement.style.setProperty('--glow', l.paint.glow);

    $('slot-tabs').innerHTML = this.save.slots
      .map((s, i) => `<button type="button" role="tab" data-myslot="${i}" aria-selected="${i === this.save.slot}"><span class="st-label">マイ戦艦 </span>${i + 1}<br><small>${escapeHtml(getFrame(s.frame).name)}</small></button>`)
      .join('');

    $('ship-name').textContent = f.code;
    $('ship-type').innerHTML = `${escapeHtml(f.name)} ・ ${ruby(f.typeLabel)}`;

    const valueOf: Record<SlotKey, string> = {
      frame: f.name,
      primary: PRIMARIES[l.primary].name,
      secondary: plain(SECONDARIES[l.secondary].name),
      engine: ENGINES[l.engine].name,
      shield: SHIELDS[l.shield].name,
      armor: plain(ARMORS[l.armor].name),
      paint: '',
    };
    $('slot-list').innerHTML = (Object.keys(SLOT_LABEL) as SlotKey[])
      .map(
        (k) => `<button type="button" class="slot-btn" role="tab" data-slot="${k}" aria-selected="${k === this.slot}" aria-pressed="${k === this.slot}">
          <div class="s-label">${ruby(SLOT_LABEL[k])}</div>
          <div class="s-value">${
            k === 'paint'
              ? `<span style="color:${l.paint.body}">●</span><span style="color:${l.paint.accent}">●</span><span style="color:${l.paint.glow}">●</span>`
              : escapeHtml(valueOf[k])
          }</div>
        </button>`,
      )
      .join('');

    const list = $('option-list');
    const changedTab = list.dataset.slot !== this.slot;
    list.innerHTML = this.optionsHtml(l);
    list.dataset.slot = this.slot;
    if (changedTab) list.scrollTop = 0;
    // 選んだタブが見えるように横スクロール
    $('slot-list').querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const diffs = Object.values(DIFFICULTIES);
    $('difficulty').innerHTML = diffs
      .map((d) => `<button type="button" role="radio" data-diff="${d.id}" aria-checked="${d.id === this.save.settings.difficulty}">${d.name}</button>`)
      .join('');
    const best = this.save.best[`${MISSION_1.id}:${this.save.settings.difficulty}`];
    $('best-score').textContent = best ? `ハイスコア ${best.score.toLocaleString()}（ランク ${best.rank}）` : '';
    this.renderStats();
  }

  private optionsHtml(l: Loadout): string {
    const f = getFrame(l.frame);
    const opt = (id: string, name: string, desc: string, mods: StatMods, selected: boolean, extra = '') =>
      `<button type="button" class="opt" data-opt="${id}" aria-pressed="${selected}">
        <div class="o-name">${ruby(name)}${extra}</div>
        <div class="o-desc">${ruby(desc)}</div>
        <div class="o-delta">${modsText(mods)}</div>
      </button>`;
    switch (this.slot) {
      case 'frame':
        return FRAMES.map(
          (fr) => `<button type="button" class="opt frame-card" data-frame="${fr.id}" aria-pressed="${fr.id === l.frame}" style="--accent:${fr.defaults.paint.glow}">
            <div class="o-name">${escapeHtml(fr.name)} <span class="fc-code">${escapeHtml(fr.code)}</span></div>
            <div class="fc-type">${ruby(fr.typeLabel)}</div>
            <div class="o-desc">${ruby(fr.description)}</div>
          </button>`,
        ).join('');
      case 'primary':
        return Object.values(PRIMARIES)
          .map((w) => opt(w.id, w.name, w.description, w.mods, w.id === l.primary, w.id === f.affinity ? '<span class="aff">あいしょう◎ こうげき+20%</span>' : ''))
          .join('');
      case 'secondary':
        return Object.values(SECONDARIES)
          .map((w) => opt(w.id, w.name, `${w.description}（${w.charges}かい）`, w.mods, w.id === l.secondary))
          .join('');
      case 'engine':
        return Object.values(ENGINES)
          .map((p) => opt(p.id, p.name, p.description, p.mods, p.id === l.engine))
          .join('');
      case 'shield':
        return Object.values(SHIELDS)
          .map((p) => opt(p.id, p.name, p.description, p.mods, p.id === l.shield))
          .join('');
      case 'armor':
        return Object.values(ARMORS)
          .map((p) => opt(p.id, p.name, p.description, p.mods, p.id === l.armor))
          .join('');
      case 'paint': {
        const sw = (part: keyof Loadout['paint'], colors: string[]) =>
          `<div class="swatches">${colors
            .map((c) => `<button type="button" class="swatch" data-part="${part}" data-color="${c}" aria-pressed="${l.paint[part] === c}" style="background:${c}" aria-label="${c}"></button>`)
            .join('')}</div>`;
        return `<div class="preset-row">${PAINT_PRESETS.map(
          (p, i) =>
            `<button type="button" class="preset" data-preset="${i}"><i style="background:${p.paint.body}"></i><i style="background:${p.paint.accent}"></i><i style="background:${p.paint.glow}"></i>${escapeHtml(p.name)}</button>`,
        ).join('')}</div>
          <div class="paint-label">からだ の いろ</div>${sw('body', BODY_COLORS)}
          <div class="paint-label">ライン の いろ</div>${sw('accent', ACCENT_COLORS)}
          <div class="paint-label">ひかり（レーザー・エンジン）の いろ</div>${sw('glow', GLOW_COLORS)}`;
      }
    }
  }

  private renderStats(): void {
    const cur = statBars(this.loadout);
    const pre = this.preview ? statBars(this.preview) : null;
    $('stats').innerHTML = cur
      .map((b, i) => {
        const p = pre?.[i];
        const delta = p ? p.value - b.value : 0;
        return `<div class="stat"><span>${b.label}</span><span class="bar">${p ? `<b style="width:${p.ratio * 100}%"></b>` : ''}<i style="width:${b.ratio * 100}%"></i></span><span class="num">${
          p && delta !== 0 ? `<span class="${delta > 0 ? 'up' : 'down'}">${p.value}</span>` : b.value
        }</span></div>`;
      })
      .join('');
  }
}
