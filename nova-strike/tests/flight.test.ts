import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { defaultLoadout } from '../src/data/frames';
import { MISSION_1 } from '../src/data/missions';
import { World } from '../src/sim/world';
import { emptyInput, type PlayerInput } from '../src/sim/flight';
import { forwardOf } from '../src/core/mathx';

const rightY = (w: World) => new Vector3(-1, 0, 0).applyQuaternion(w.player.quat).y;

function make() {
  const w = new World({ loadout: defaultLoadout('stormray'), mission: MISSION_1, difficulty: 'normal', seed: 1 });
  w.player.invulnerable = true;
  return w;
}

describe('かんたん操縦（スマホの標準）', () => {
  it('どう動かしても機体は勝手に傾かない（水平線は水平のまま）', () => {
    const w = make();
    const inputs: Partial<PlayerInput>[] = [{ steerX: 1 }, { steerX: 1, steerY: 1 }, { steerX: -0.6, steerY: -1 }, { steerY: 1 }, {}];
    for (const inp of inputs) {
      for (let i = 0; i < 60; i++) {
        w.step({ ...emptyInput(), ...inp });
        expect(Math.abs(rightY(w))).toBeLessThan(1e-6);
      }
    }
  });

  it('指をはなすと、向きはそのまま（勝手に回らない）', () => {
    const w = make();
    for (let i = 0; i < 40; i++) w.step({ ...emptyInput(), steerX: 1, steerY: 0.4 });
    for (let i = 0; i < 20; i++) w.step(emptyInput()); // 回転のなごりがおさまる
    const before = forwardOf(w.player.quat).clone();
    for (let i = 0; i < 120; i++) w.step(emptyInput());
    expect(forwardOf(w.player.quat).angleTo(before)).toBeLessThan(1e-6);
  });

  it('スティックの右で右へ、上で上へ曲がる', () => {
    const w = make();
    for (let i = 0; i < 30; i++) w.step({ ...emptyInput(), steerX: 1 });
    expect(forwardOf(w.player.quat).x).toBeLessThan(-0.3); // 右は -X
    const w2 = make();
    for (let i = 0; i < 30; i++) w2.step({ ...emptyInput(), steerY: 1 });
    expect(forwardOf(w2.player.quat).y).toBeGreaterThan(0.3);
  });

  it('真上を向きすぎない（宙返りで上下がわからなくならない）', () => {
    const w = make();
    for (let i = 0; i < 300; i++) w.step({ ...emptyInput(), steerY: 1 });
    expect(forwardOf(w.player.quat).y).toBeLessThan(0.99);
  });
});
