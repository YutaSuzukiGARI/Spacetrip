import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { getBody } from '../src/data/bodies';
import { chooseFrameBody } from '../src/sim/frames';
import { computePositions } from '../src/sim/orbits';
import {
  arrivalDirection,
  planSegments,
  slerpDirection,
  smoothstep,
  warpDuration,
  warpPosition,
  type WarpFrameInput,
} from '../src/sim/warp';

function plan(shipOffset: Vector3, departureId: string, targetId: string) {
  const positions = computePositions(Date.UTC(2026, 10, 29));
  const B = positions.get(departureId)!;
  const T = positions.get(targetId)!;
  const target = getBody(targetId);
  const ship = B.clone().add(shipOffset);
  const r0 = ship.distanceTo(B);
  const d1 = target.radiusKm * target.viewDistance;
  const half = B.distanceTo(T) / 2;
  const seg = planSegments(r0, half, d1);
  const startDir = ship.clone().sub(T).normalize();
  const fromTarget = seg.direct ? startDir.clone() : B.clone().sub(T).normalize();
  const input: WarpFrameInput = {
    s: 0,
    seg,
    departure: B,
    target: T,
    departureDir: ship.clone().sub(B).normalize(),
    r0,
    d0: ship.distanceTo(T),
    startDir,
    arrivalDir: arrivalDirection(fromTarget, positions.get('sun')!.clone().sub(T).normalize()),
    d1,
  };
  return { input, ship, B, T, target, departure: getBody(departureId) };
}

describe('warp path', () => {
  const cases: Array<[string, string, Vector3]> = [
    ['earth', 'moon', new Vector3(20_000, 3_000, 0)],
    ['earth', 'neptune', new Vector3(0, 5_000, 21_000)],
    ['jupiter', 'earth', new Vector3(-250_000, 0, 0)],
    ['sun', 'pluto', new Vector3(0, 0, 5_000_000)],
    ['earth', 'sun', new Vector3(-30_000, 0, 0)],
  ];

  for (const [from, to, offset] of cases) {
    it(`${from} → ${to}: 出発点から始まり、到着距離で終わり、天体にぶつからない`, () => {
      const { input, ship, T, target, departure, B } = plan(offset, from, to);
      expect(warpPosition({ ...input, s: 0 }).distanceTo(ship)).toBeLessThan(ship.distanceTo(T) * 1e-6 + 1);
      const end = warpPosition({ ...input, s: 1 });
      expect(end.distanceTo(T)).toBeCloseTo(input.d1, 0);

      let prev = warpPosition({ ...input, s: 0 });
      for (let i = 1; i <= 400; i++) {
        const p = warpPosition({ ...input, s: i / 400 });
        expect(p.distanceTo(T)).toBeGreaterThan(target.radiusKm * 1.01);
        expect(p.distanceTo(B)).toBeGreaterThan(departure.radiusKm * 1.01);
        // 途中で飛び飛びにならない（連続性）
        const jump = p.distanceTo(prev);
        expect(jump).toBeLessThan(Math.max(ship.distanceTo(T), 1) * 0.08);
        prev = p;
      }
    });
  }

  it('出発天体と目的地が同じなら direct モード', () => {
    expect(planSegments(1, 0, 1).direct).toBe(true);
  });

  it('所要時間は 2.5〜9 秒', () => {
    expect(warpDuration(1e4, 1e4)).toBe(2.5);
    expect(warpDuration(4.5e9, 7e4)).toBeLessThanOrEqual(9);
    expect(warpDuration(4.5e9, 7e4)).toBeGreaterThan(warpDuration(3.8e5, 6e3));
  });

  it('smoothstep の端点', () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(2)).toBe(1);
  });

  it('slerpDirection は真逆でも単位ベクトルを返す', () => {
    const a = new Vector3(1, 0, 0);
    const b = new Vector3(-1, 0, 0);
    const m = slerpDirection(a, b, 0.5);
    expect(m.length()).toBeCloseTo(1, 6);
    expect(Math.abs(m.dot(a))).toBeLessThan(1e-6);
  });
});

describe('chooseFrameBody', () => {
  it('地球の近くなら地球、月の近くなら月、深宇宙なら太陽', () => {
    const positions = computePositions(Date.UTC(2026, 10, 29));
    const earth = positions.get('earth')!;
    const moon = positions.get('moon')!;
    expect(chooseFrameBody(earth.clone().add(new Vector3(20_000, 0, 0)), positions).id).toBe('earth');
    expect(chooseFrameBody(moon.clone().add(new Vector3(5_000, 0, 0)), positions).id).toBe('moon');
    expect(chooseFrameBody(new Vector3(3e9, 2e9, 0), positions).id).toBe('sun');
  });
});
