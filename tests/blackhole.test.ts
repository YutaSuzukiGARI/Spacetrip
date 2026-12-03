import { describe, expect, it } from 'vitest';
import { BLACK_HOLES, bhStateAt, clockRate, fallSpeed, schwarzschildKm, tidalG, timeToCenter } from '../src/exo/blackhole';
import { bigNum, timeText } from '../src/exo/blackholeScene';

describe('ブラックホールの計算', () => {
  it('シュワルツシルト半径：太陽 3 km、いて座A* は約 1,270 万 km', () => {
    expect(schwarzschildKm(1)).toBeCloseTo(2.95, 1);
    expect(schwarzschildKm(4.3e6) / 1e4).toBeCloseTo(1270, -1);
  });

  it('いて座A*：地平面から中心まで本人の時計で約 28 秒', () => {
    expect(timeToCenter(4.3e6, 1)).toBeGreaterThan(26);
    expect(timeToCenter(4.3e6, 1)).toBeLessThan(30);
  });

  it('いて座A* の地平面ではほとんど引きのばされない。星のブラックホールは外側で何百 g にもなる', () => {
    expect(tidalG(4.3e6, 1)).toBeLessThan(0.001);
    expect(tidalG(10, 45)).toBeGreaterThan(100);
    expect(tidalG(10, 1)).toBeGreaterThan(1e6);
  });

  it('速さと時計', () => {
    expect(fallSpeed(4)).toBeCloseTo(0.5, 6);
    expect(fallSpeed(1)).toBe(1);
    expect(clockRate(1)).toBe(0);
    expect(clockRate(100)).toBeCloseTo(0.995, 3);
  });
});

describe('落下のタイムライン', () => {
  for (const def of Object.values(BLACK_HOLES)) {
    it(`${def.id}：近づくだけで、もどらない`, () => {
      for (let i = 1; i < def.keys.length; i++) {
        expect(def.keys[i].t).toBeGreaterThan(def.keys[i - 1].t);
        expect(def.keys[i].r).toBeLessThanOrEqual(def.keys[i - 1].r);
      }
      const end = def.keys[def.keys.length - 1].t;
      let prev = Infinity;
      for (let t = 0; t <= end; t += 0.1) {
        const s = bhStateAt(def, t);
        expect(s.r).toBeLessThanOrEqual(prev + 1e-9);
        expect(s.r).toBeGreaterThan(0);
        prev = s.r;
      }
      expect(bhStateAt(def, end).done).toBe(true);
      for (const k of def.keys) if (k.title) expect((k.text ?? '').length).toBeGreaterThan(10);
    });
  }

  it('どちらも地平面をこえて、さいごは まんなかへ すいこまれる', () => {
    for (const def of Object.values(BLACK_HOLES)) {
      const keys = def.keys;
      expect(Math.min(...keys.map((k) => k.r))).toBeLessThan(0.01);
      const end = keys[keys.length - 1].t;
      expect(bhStateAt(def, end).suck).toBe(1);
      expect(bhStateAt(def, 0).suck).toBe(0);
      // すいこまれる演出は、地平面をこえてから
      for (let t = 0; t <= end; t += 0.1) {
        const s = bhStateAt(def, t);
        if (s.suck > 0) expect(s.r).toBeLessThan(1);
      }
    }
  });

  it('星のブラックホールは地平面の外でスパゲッティ化、いて座A* は中心のすぐ近くで', () => {
    expect(tidalG(10, 45)).toBeGreaterThan(8);
    expect(tidalG(4.3e6, 0.15)).toBeLessThan(8);
    expect(tidalG(4.3e6, 0.004)).toBeGreaterThan(800);
  });

  it('大きな数は 万・億・兆', () => {
    expect(bigNum(290_868)).toBe('29{万|まん}');
    expect(bigNum(3.2e12)).toBe('3.2{兆|ちょう}');
    expect(bigNum(5.5)).toBe('5.5');
  });

  it('中心までの時間の表示', () => {
    expect(timeText(timeToCenter(4.3e6, 1))).toBe('28{秒|びょう}');
    expect(timeText(timeToCenter(10, 1))).toBe('1{万|まん}ぶんの1{秒|びょう}より みじかい');
    expect(timeText(timeToCenter(10, 400))).toBe('0.53{秒|びょう}');
  });
});
