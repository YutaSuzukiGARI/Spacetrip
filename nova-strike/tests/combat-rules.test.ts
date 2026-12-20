import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { applyDamage } from '../src/sim/damage';
import { boxPenetration, pointSegmentDistSq, segmentBox, segmentSphere } from '../src/sim/collision';
import { COMBO_WINDOW, comboMultiplier, Scoring } from '../src/sim/scoring';
import { leadPoint, lookRotation, forwardOf } from '../src/core/mathx';
import { MISSION_1 } from '../src/data/missions';
import { FixedLoop, STEP } from '../src/core/loop';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

describe('ダメージ', () => {
  it('シールドが先に受ける。プラズマはシールドに強い', () => {
    const t = { hull: 100, shield: 50 };
    const r = applyDamage(t, 20, 'plasma');
    expect(r.absorbed).toBe(true);
    expect(t.shield).toBeCloseTo(50 - 32);
    expect(t.hull).toBe(100);
  });

  it('あふれた分は元のダメージに戻してから装甲の倍率をかける', () => {
    const t = { hull: 100, shield: 10 };
    // 爆発：シールド 0.7 倍、装甲 1.3 倍。30 ダメ → シールドは 10 を受けて (10/0.7) 分を消費
    const r = applyDamage(t, 30, 'explosive');
    expect(r.absorbed).toBe(false);
    expect(t.shield).toBe(0);
    const remaining = 30 - 10 / 0.7;
    expect(t.hull).toBeCloseTo(100 - remaining * 1.3, 5);
  });

  it('装甲は 0 より下がらない', () => {
    const t = { hull: 5, shield: 0 };
    applyDamage(t, 999, 'beam');
    expect(t.hull).toBe(0);
  });
});

describe('当たり判定', () => {
  it('速い弾が 1 ステップで球を飛び越えても当たる', () => {
    expect(segmentSphere(v(0, 0, -100), v(0, 0, 100), v(0, 0, 0), 2)).toBeGreaterThan(0);
    expect(segmentSphere(v(5, 0, -100), v(5, 0, 100), v(0, 0, 0), 2)).toBe(-1);
    expect(segmentSphere(v(0, 0, 0.5), v(0, 0, 100), v(0, 0, 0), 2)).toBe(0);
  });

  it('線分と箱（スラブ法）', () => {
    expect(segmentBox(v(-10, 0, 0), v(10, 0, 0), [0, 0, 0], [1, 1, 1])).toBeCloseTo(0.45);
    expect(segmentBox(v(-10, 3, 0), v(10, 3, 0), [0, 0, 0], [1, 1, 1])).toBe(-1);
    expect(segmentBox(v(-10, 1.5, 0), v(10, 1.5, 0), [0, 0, 0], [1, 1, 1], 1)).toBeGreaterThan(0);
  });

  it('点と線分の距離、箱からの押し出し', () => {
    const t: number[] = [];
    expect(pointSegmentDistSq(v(0, 3, 5), v(0, 0, 0), v(0, 0, 10), t)).toBeCloseTo(9);
    expect(t[0]).toBeCloseTo(0.5);
    const push = new Vector3();
    const pen = boxPenetration(v(0, 1.5, 0), [0, 0, 0], [1, 1, 1], 1, push);
    expect(pen).toBeCloseTo(0.5);
    expect(push.y).toBeGreaterThan(0.9);
  });
});

describe('照準の計算', () => {
  it('偏差射撃：未来位置へ撃つと、等速の目標に当たる', () => {
    const shooter = v(0, 0, 0);
    const target = v(0, 0, 1000);
    const tv = v(80, 0, 0);
    const speed = 900;
    const aim = leadPoint(shooter, v(0, 0, 0), target, tv, speed);
    const t = aim.length() / speed;
    const hitAt = target.clone().addScaledVector(tv, t);
    expect(hitAt.distanceTo(aim)).toBeLessThan(1);
  });

  it('lookRotation は機首（+Z）を指定の方向へ向ける', () => {
    const dir = v(1, 0.5, -0.3).normalize();
    const q = lookRotation(dir, v(0, 1, 0));
    expect(forwardOf(q).distanceTo(dir)).toBeLessThan(1e-5);
  });
});

describe('スコアとコンボ', () => {
  it('4 連続ごとに倍率 +0.5、最大 5 倍', () => {
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(4)).toBe(1.5);
    expect(comboMultiplier(8)).toBe(2);
    expect(comboMultiplier(100)).toBe(5);
  });

  it('コンボは時間切れで途切れる', () => {
    const s = new Scoring();
    s.addKill(100);
    s.addKill(100);
    expect(s.combo).toBe(2);
    s.tick(COMBO_WINDOW + 0.1, true);
    expect(s.combo).toBe(0);
    expect(s.maxCombo).toBe(2);
  });

  it('ランク：クリアしないと C、スコアが高いほど上', () => {
    const s = new Scoring();
    expect(s.result(MISSION_1, false, 1).rank).toBe('C');
    s.score = MISSION_1.rankScores.S;
    expect(s.result(MISSION_1, true, 1).rank).toBe('S');
  });
});

describe('固定ステップ', () => {
  it('実時間に合わせてステップ数が決まり、ヒットストップで遅くなる', () => {
    const loop = new FixedLoop();
    expect(loop.advance(STEP * 3 + 1e-6).steps).toBe(3);
    loop.hitStop(0.1, 0);
    expect(loop.advance(0.05).steps).toBe(0);
    expect(loop.lastScale).toBe(0);
  });
});
