import { describe, expect, it } from 'vitest';
import { TITAN_LAKES, TerrainHeight, WALK_RADIUS } from '../src/explore/terrain';

describe('地形', () => {
  for (const kind of ['earth', 'moon', 'mercury', 'venus', 'mars', 'titan'] as const) {
    it(`${kind}：着陸地点は高さ 0、歩ける範囲はなだらか`, () => {
      const h = new TerrainHeight(kind, 3000);
      expect(h.at(0, 0)).toBeCloseTo(0, 9);
      let min = Infinity;
      let max = -Infinity;
      for (let i = -20; i <= 20; i++) {
        for (let j = -20; j <= 20; j++) {
          const x = (i / 20) * WALK_RADIUS;
          const z = (j / 20) * WALK_RADIUS;
          if (Math.hypot(x, z) > WALK_RADIUS) continue;
          const v = h.at(x, z);
          expect(Number.isFinite(v)).toBe(true);
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      // 歩ける範囲の高低差は 40 m 以内
      expect(max - min).toBeLessThan(0.04);
    });
  }

  it('タイタン：メタンの湖は着陸地点から歩いて行ける所にあり、くぼんでいる', () => {
    const h = new TerrainHeight('titan', 2574.7);
    for (const [x, z, r] of TITAN_LAKES) {
      expect(Math.hypot(x, z) + r).toBeLessThan(WALK_RADIUS);
      // 着陸地点は湖の外
      expect(Math.hypot(x, z)).toBeGreaterThan(r * 1.3);
      expect(h.at(x, z)).toBeLessThan(h.at(x + r * 2, z) - 0.002);
    }
  });
});
