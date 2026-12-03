import { describe, expect, it } from 'vitest';
import { getBody } from '../src/data/bodies';
import { speedText } from '../src/explore/dive';
import { DIVES } from '../src/explore/dives';
import { TerrainHeight, walkRadiusFor } from '../src/explore/terrain';
import { RYUGU_G, RYUGU_GM, RYUGU_POLAR_KM, RYUGU_SITE_R, ryuguBaseRadius, ryuguHeight, ryuguRadius } from '../src/scene/ryuguShape';
import { elementsAt } from '../src/sim/orbits';

const DEG = Math.PI / 180;

describe('リュウグウの形（はやぶさ2 の観測）', () => {
  it('赤道の直径 約 1,004 m・極の直径 約 875 m', () => {
    expect(2 * ryuguBaseRadius(0) * 1000).toBeCloseTo(1004, 0);
    expect(2 * ryuguBaseRadius(1) * 1000).toBeCloseTo(875, 0);
    // でこぼこを入れても ±20 m 以内
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      expect(Math.abs(ryuguRadius(Math.cos(a), 0, Math.sin(a)) - 0.502)).toBeLessThan(0.035);
    }
    expect(Math.abs(ryuguRadius(0, 1, 0) - RYUGU_POLAR_KM)).toBeLessThan(0.02);
  });

  it('体積は 約 0.377 km³', () => {
    let v = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const lat = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI;
      v += ryuguBaseRadius(Math.sin(lat)) ** 3 * Math.cos(lat) * (Math.PI / n);
    }
    v *= (2 * Math.PI) / 3;
    expect(Math.abs(v - 0.377) / 0.377).toBeLessThan(0.03);
  });

  it('着陸地点は高さ 0 で、まわりは 下り坂（小さな星は すぐ 丸くなる）', () => {
    expect(ryuguHeight(0, 0)).toBeCloseTo(0, 9);
    const h = new TerrainHeight('ryugu', RYUGU_SITE_R);
    expect(h.at(0, 0)).toBeCloseTo(0, 9);
    const R = walkRadiusFor('ryugu');
    expect(R).toBeLessThan(0.1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const y = ryuguHeight(Math.cos(a) * R, Math.sin(a) * R);
      expect(y).toBeLessThan(-0.003);
      expect(y).toBeGreaterThan(-0.045);
    }
  });
});

describe('リュウグウの重力', () => {
  it('地球の 約 8 万分の 1、体重 30kg の子は 0.4 g', () => {
    expect(9.81 / RYUGU_G).toBeGreaterThan(75_000);
    expect(9.81 / RYUGU_G).toBeLessThan(90_000);
    expect((30_000 * RYUGU_G) / 9.81).toBeCloseTo(0.36, 1);
    expect(DIVES.ryugu.gravity).toBe(RYUGU_G);
  });

  it('にげだす はやさは 秒速 約 35 cm。地球と同じ ジャンプ（秒速 3.1 m）なら 宇宙へ とびだす', () => {
    const vesc = Math.sqrt((2 * RYUGU_GM) / (RYUGU_SITE_R * 1000));
    expect(vesc).toBeCloseTo(0.35, 2);
    expect(3.13).toBeGreaterThan(vesc * 5);
  });

  it('秒速 8 cm の そーっと ジャンプは 約 28 m 上がって、約 24 分で おりてくる', () => {
    const Rs = RYUGU_SITE_R * 1000;
    let y = 0;
    let v = 0.08;
    let t = 0;
    let top = 0;
    const h = 1 / 60;
    while (t < 7200) {
      const r = Rs + y;
      v -= (RYUGU_GM / (r * r)) * h;
      y += v * h;
      t += h;
      top = Math.max(top, y);
      if (y <= 0) break;
    }
    expect(top).toBeGreaterThan(25);
    expect(top).toBeLessThan(32);
    expect(t / 60).toBeGreaterThan(20);
    expect(t / 60).toBeLessThan(28);
  });

  it('おりていく はやさを cm で 表す', () => {
    expect(speedText(0.0001)).toBe('{秒速|びょうそく} 10 cm');
  });
});

describe('リュウグウの軌道（JPL Small-Body Database）', () => {
  it('元期 2026-06-27（JD 2461200.5）の 平均近点角 62.34°', () => {
    const t = (2_461_200.5 - 2_440_587.5) * 86_400_000;
    const el = elementsAt(getBody('ryugu').elements!, t);
    let M = (el.M / DEG) % 360;
    if (M < 0) M += 360;
    expect(M).toBeCloseTo(62.34, 1);
    expect(el.a).toBeCloseTo(1.1909, 3);
    expect(el.e).toBeCloseTo(0.1911, 3);
  });
});
