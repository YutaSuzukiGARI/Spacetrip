import { defaultLoadout, FRAMES } from './data/frames';
import { ARMORS, ENGINES, SHIELDS } from './data/parts';
import { PRIMARIES, SECONDARIES } from './data/weapons';
import type { DifficultyId, Loadout } from './data/types';

export interface Settings {
  difficulty: DifficultyId;
  sound: boolean;
  music: boolean;
  volume: number;
  quality: 'auto' | 'low' | 'high';
  invertY: boolean;
  /** かんたん操縦（水平固定）。標準はオフ＝手動操縦 */
  easySteer: boolean;
}

export interface SaveData {
  version: 1;
  slots: Loadout[];
  slot: number;
  settings: Settings;
  /** `${missionId}:${difficulty}` → { score, rank } */
  best: Record<string, { score: number; rank: string }>;
}

const KEY = 'nova-strike/v1';
const HEX = /^#[0-9a-f]{6}$/i;

export const defaultSettings = (): Settings => ({
  difficulty: 'normal',
  sound: true,
  music: true,
  volume: 0.8,
  quality: 'auto',
  invertY: false,
  easySteer: false,
});

export function defaultSave(): SaveData {
  return {
    version: 1,
    slots: [defaultLoadout('stormray'), defaultLoadout('novalancer'), defaultLoadout('houndeye')],
    slot: 0,
    settings: defaultSettings(),
    best: {},
  };
}

/** 壊れた・古いデータでも遊べるように、1 項目ずつ確かめて直す */
export function sanitizeLoadout(raw: unknown, fallback: Loadout): Loadout {
  const r = (raw ?? {}) as Partial<Loadout>;
  const frame = FRAMES.some((f) => f.id === r.frame) ? r.frame! : fallback.frame;
  const base = defaultLoadout(frame);
  const pick = <T extends string>(v: unknown, table: Record<string, unknown>, d: T): T => (typeof v === 'string' && v in table ? (v as T) : d);
  const paint = (r.paint ?? {}) as Partial<Loadout['paint']>;
  return {
    frame,
    primary: pick(r.primary, PRIMARIES, base.primary),
    secondary: pick(r.secondary, SECONDARIES, base.secondary),
    engine: pick(r.engine, ENGINES, base.engine),
    shield: pick(r.shield, SHIELDS, base.shield),
    armor: pick(r.armor, ARMORS, base.armor),
    paint: {
      body: HEX.test(paint.body ?? '') ? paint.body! : base.paint.body,
      accent: HEX.test(paint.accent ?? '') ? paint.accent! : base.paint.accent,
      glow: HEX.test(paint.glow ?? '') ? paint.glow! : base.paint.glow,
    },
  };
}

export function sanitizeSave(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SaveData>;
  const slots = Array.isArray(r.slots) ? r.slots : [];
  d.slots = d.slots.map((fb, i) => sanitizeLoadout(slots[i], fb));
  d.slot = Number.isInteger(r.slot) && r.slot! >= 0 && r.slot! < d.slots.length ? r.slot! : 0;
  const s = (r.settings ?? {}) as Partial<Settings>;
  d.settings = {
    difficulty: s.difficulty === 'easy' || s.difficulty === 'ace' ? s.difficulty : 'normal',
    sound: s.sound !== false,
    music: s.music !== false,
    volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : 0.8,
    quality: s.quality === 'low' || s.quality === 'high' ? s.quality : 'auto',
    invertY: s.invertY === true,
    easySteer: s.easySteer === true,
  };
  if (r.best && typeof r.best === 'object') {
    for (const [k, v] of Object.entries(r.best)) {
      if (v && typeof v.score === 'number' && typeof v.rank === 'string') d.best[k] = { score: v.score, rank: v.rank };
    }
  }
  return d;
}

export function loadSave(): SaveData {
  try {
    const s = localStorage.getItem(KEY);
    return sanitizeSave(s ? JSON.parse(s) : null);
  } catch {
    return defaultSave();
  }
}

export function writeSave(d: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // 保存できない環境（プライベートモードなど）でも遊べる
  }
}
