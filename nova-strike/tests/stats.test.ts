import { describe, expect, it } from 'vitest';
import { defaultLoadout, FRAMES, getFrame } from '../src/data/frames';
import { PRIMARIES } from '../src/data/weapons';
import { computeShipStats, primaryDps, statBars } from '../src/sim/loadout';
import type { Loadout } from '../src/data/types';

describe('戦艦の性能計算', () => {
  it('フレームのおすすめ構成は、得意な主砲（あいしょう）を持っている', () => {
    for (const f of FRAMES) {
      const l = defaultLoadout(f.id);
      expect(l.primary).toBe(f.affinity);
      expect(computeShipStats(l).affinity).toBe(true);
    }
  });

  it('あいしょうの良い主砲はダメージが +20%', () => {
    const base = defaultLoadout('stormray');
    const other: Loadout = { ...base, primary: 'scatter' };
    const a = computeShipStats(base);
    const b = computeShipStats(other);
    expect(a.affinity).toBe(true);
    expect(b.affinity).toBe(false);
    expect(a.damageMul / b.damageMul).toBeCloseTo(1.2, 2);
  });

  it('固定値を足してから % をかける（重装甲で装甲が上がり、旋回が下がる）', () => {
    const base = defaultLoadout('houndeye');
    const heavy = computeShipStats({ ...base, armor: 'heavy' });
    const std = computeShipStats({ ...base, armor: 'standard' });
    expect(heavy.hull).toBeGreaterThan(std.hull);
    expect(heavy.turn).toBeLessThan(std.turn);
  });

  it('どの組み合わせでも、ブーストは巡航より 1.5 倍以上速く、値はすべて正', () => {
    for (const f of FRAMES) {
      for (const primary of Object.keys(PRIMARIES) as Loadout['primary'][]) {
        for (const engine of ['standard', 'speed', 'afterburner', 'maneuver'] as const) {
          const s = computeShipStats({ ...defaultLoadout(f.id), primary, engine });
          expect(s.boost).toBeGreaterThanOrEqual(s.cruise * 1.5 - 1e-9);
          for (const v of [s.hull, s.shield, s.cruise, s.turn, s.boostCapacity, s.damageMul]) expect(v).toBeGreaterThan(0);
        }
      }
    }
  });

  it('性能バーは 0〜1 の範囲で、主砲ごとに火力が出る', () => {
    for (const f of FRAMES) {
      const l = defaultLoadout(f.id);
      for (const b of statBars(l)) {
        expect(b.ratio).toBeGreaterThanOrEqual(0);
        expect(b.ratio).toBeLessThanOrEqual(1);
      }
      expect(primaryDps(l)).toBeGreaterThan(40);
    }
  });

  it('フレームは 4 種類で、攻撃のタイプがすべて違う', () => {
    expect(FRAMES.length).toBe(4);
    expect(new Set(FRAMES.map((f) => f.affinity)).size).toBe(4);
    expect(getFrame('novalancer').affinity).toBe('beam');
  });
});
