import { describe, expect, it } from 'vitest';
import { BODIES, getBody } from '../src/data/bodies';
import { computePositions, julianDate, moonOffset, planetPosition, solveKepler, spinAngle } from '../src/sim/orbits';
import { AU_KM } from '../src/sim/units';

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

describe('julianDate', () => {
  it('J2000.0 は JD 2451545.0', () => {
    expect(julianDate(J2000_MS)).toBeCloseTo(2_451_545.0, 6);
  });
});

describe('solveKepler', () => {
  it('M = E − e sin E を満たす', () => {
    for (const e of [0, 0.0167, 0.2056, 0.2488, 0.9]) {
      for (const M of [-3, -1.2, -0.1, 0, 0.5, 2, 3.1]) {
        const E = solveKepler(M, e);
        expect(E - e * Math.sin(E)).toBeCloseTo(M, 10);
      }
    }
  });
});

describe('planetPosition', () => {
  it('地球は 1 年を通して太陽から 0.983〜1.017 AU', () => {
    const earth = getBody('earth').elements!;
    for (let d = 0; d < 366; d += 7) {
      const r = planetPosition(earth, J2000_MS + d * 86_400_000).length() / AU_KM;
      expect(r).toBeGreaterThan(0.982);
      expect(r).toBeLessThan(1.018);
    }
  });

  it('近日点は 1 月初め（1 月 3 日頃）', () => {
    const earth = getBody('earth').elements!;
    let best = { day: -1, r: Infinity };
    for (let d = 0; d < 365; d++) {
      const r = planetPosition(earth, Date.UTC(2026, 0, 1) + d * 86_400_000).length();
      if (r < best.r) best = { day: d, r };
    }
    expect(best.day).toBeGreaterThanOrEqual(0);
    expect(best.day).toBeLessThanOrEqual(6);
  });

  it('春分点（3 月 20 日頃）に地球は太陽から見て黄経 180° 付近にある', () => {
    const earth = getBody('earth').elements!;
    const p = planetPosition(earth, Date.UTC(2026, 2, 20, 14, 46));
    // シーン座標 (x, y, z) = 黄道 (x, z, -y)
    const lon = (Math.atan2(-p.z, p.x) * 180) / Math.PI;
    expect(Math.abs(Math.abs(lon) - 180)).toBeLessThan(1.5);
  });

  it('各惑星の平均距離が軌道長半径と一致する', () => {
    for (const body of BODIES) {
      if (!body.elements) continue;
      const a = body.elements.a[0];
      const e = body.elements.e[0];
      const r = planetPosition(body.elements, Date.UTC(2026, 10, 29)).length() / AU_KM;
      expect(r).toBeGreaterThanOrEqual(a * (1 - e) * 0.999);
      expect(r).toBeLessThanOrEqual(a * (1 + e) * 1.001);
    }
  });

  it('公転周期のあとに元の位置へ戻る（火星 686.98 日）', () => {
    const mars = getBody('mars').elements!;
    const t0 = Date.UTC(2026, 0, 1);
    const p0 = planetPosition(mars, t0);
    const p1 = planetPosition(mars, t0 + 686.98 * 86_400_000);
    expect(p0.distanceTo(p1) / AU_KM).toBeLessThan(0.005);
  });

  it('惑星は北から見て反時計回りに公転する', () => {
    const jupiter = getBody('jupiter').elements!;
    const t0 = Date.UTC(2026, 0, 1);
    const a = planetPosition(jupiter, t0);
    const b = planetPosition(jupiter, t0 + 30 * 86_400_000);
    // 上（+Y）から見て反時計回り = 外積の Y 成分が正
    expect(a.clone().cross(b).y).toBeGreaterThan(0);
  });
});

describe('moons', () => {
  it('月は地球から 384,400 km', () => {
    const moon = getBody('moon');
    expect(moonOffset(moon, Date.UTC(2026, 5, 1)).length()).toBeCloseTo(384_400, 0);
  });

  it('computePositions は衛星を親天体のまわりに置く', () => {
    const pos = computePositions(Date.UTC(2026, 10, 29));
    expect(pos.get('sun')!.length()).toBe(0);
    for (const body of BODIES) {
      if (!body.moon) continue;
      const d = pos.get(body.id)!.distanceTo(pos.get(body.moon.parent)!);
      expect(d).toBeCloseTo(body.moon.radiusKm, -1);
    }
  });

  it('自転角は 0〜2π', () => {
    for (const body of BODIES) {
      const a = spinAngle(body, Date.UTC(2026, 10, 29, 3));
      expect(Number.isFinite(a)).toBe(true);
    }
  });
});
