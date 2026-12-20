import { getFrame } from '../data/frames';
import { ARMORS, ENGINES, SHIELDS } from '../data/parts';
import { PRIMARIES, SECONDARIES } from '../data/weapons';
import type { Loadout, ShipStats, StatMods } from '../data/types';

export const AFFINITY_BONUS = 0.2;

const MOD_KEYS: (keyof StatMods)[] = [
  'hull',
  'shield',
  'hullPct',
  'shieldPct',
  'shieldRegenPct',
  'shieldDelayPct',
  'cruisePct',
  'boostPct',
  'boostCapPct',
  'turnPct',
  'damagePct',
];

export function sumMods(list: StatMods[]): Required<StatMods> {
  const out = Object.fromEntries(MOD_KEYS.map((k) => [k, 0])) as Required<StatMods>;
  for (const m of list) for (const k of MOD_KEYS) out[k] += m[k] ?? 0;
  return out;
}

/** ロードアウトに積んだパーツの補正一覧 */
export function loadoutMods(l: Loadout): StatMods[] {
  return [PRIMARIES[l.primary].mods, SECONDARIES[l.secondary].mods, ENGINES[l.engine].mods, SHIELDS[l.shield].mods, ARMORS[l.armor].mods];
}

const pct = (v: number) => Math.max(0.1, 1 + v / 100);

/** フレームの基本値 → 固定値の加算 → % 補正 の順で最終性能を出す（純粋関数） */
export function computeShipStats(l: Loadout): ShipStats {
  const f = getFrame(l.frame);
  const m = sumMods(loadoutMods(l));
  const affinity = f.affinity === l.primary;
  const boost = f.base.boost * pct(m.boostPct);
  const cruise = f.base.cruise * pct(m.cruisePct);
  return {
    hull: Math.round((f.base.hull + m.hull) * pct(m.hullPct)),
    shield: Math.round((f.base.shield + m.shield) * pct(m.shieldPct)),
    shieldRegen: f.base.shieldRegen * pct(m.shieldRegenPct),
    shieldDelay: f.base.shieldDelay * pct(m.shieldDelayPct),
    cruise,
    // ブーストは必ず巡航より速い
    boost: Math.max(boost, cruise * 1.5),
    boostCapacity: f.base.boostCapacity * pct(m.boostCapPct),
    turn: f.base.turn * pct(m.turnPct),
    damageMul: pct(m.damagePct) * (affinity ? 1 + AFFINITY_BONUS : 1),
    affinity,
  };
}

/** 主砲のおおよその毎秒ダメージ（UI の比較用） */
export function primaryDps(l: Loadout, stats = computeShipStats(l)): number {
  const w = PRIMARIES[l.primary];
  let dps: number;
  switch (w.kind) {
    case 'repeater': {
      // 過熱を考慮した持続 DPS
      const heatTime = 1 / (w.heatPerShot * w.rate);
      const coolTime = 1 / w.coolRate + w.overheatTime;
      const duty = heatTime / (heatTime + coolTime * 0.5);
      dps = w.rate * w.damage * Math.min(1, duty + 0.35);
      break;
    }
    case 'beam':
      dps = (w.dps * w.durationMax) / (w.fullCharge + w.durationMax + w.cooldown);
      break;
    case 'missile':
      dps = w.damage / w.reload;
      break;
    case 'scatter':
      dps = w.rate * w.pellets * w.damage * 0.75;
      break;
  }
  return dps * stats.damageMul;
}

export interface StatBar {
  key: string;
  label: string;
  value: number;
  /** 0〜1 */
  ratio: number;
}

/** ハンガーで見せるステータスバー */
export function statBars(l: Loadout): StatBar[] {
  const s = computeShipStats(l);
  const w = PRIMARIES[l.primary];
  const range = w.kind === 'beam' ? w.range : w.kind === 'missile' ? w.lockRange : w.range;
  const bar = (key: string, label: string, value: number, max: number): StatBar => ({
    key,
    label,
    value: Math.round(value),
    ratio: Math.max(0.03, Math.min(1, value / max)),
  });
  return [
    bar('dps', 'こうげき', primaryDps(l, s), 220),
    bar('range', 'しゃてい', range, 2600),
    bar('hull', 'そうこう', s.hull, 260),
    bar('shield', 'シールド', s.shield, 180),
    bar('speed', 'はやさ', s.cruise, 180),
    bar('boost', 'ブースト', s.boost, 440),
    bar('turn', 'せんかい', s.turn * 100, 270),
  ];
}
