import { describe, expect, it } from 'vitest';
import { defaultLoadout, FRAMES } from '../src/data/frames';
import { MISSION_1 } from '../src/data/missions';
import { World } from '../src/sim/world';
import { emptyInput } from '../src/sim/flight';
import { runMission } from './sim-run';

describe('作戦の進行（ディレクター）', () => {
  it('イントロ → WAVE 1 で敵が前方に出る', () => {
    const w = new World({ loadout: defaultLoadout('stormray'), mission: MISSION_1, difficulty: 'normal', seed: 1 });
    expect(w.director.state).toBe('intro');
    for (let i = 0; i < 60 * 3.2; i++) w.step(emptyInput());
    expect(w.director.state).toBe('wave');
    const enemies = w.ships.filter((s) => s.team === 'enemy');
    expect(enemies.length).toBeGreaterThan(0);
    // 敵は戦域の中
    for (const e of enemies) expect(e.pos.length()).toBeLessThan(MISSION_1.arenaRadius);
  });

  it('ボスへ飛ばすと、警告のあとボスが現れる（フェーズ 1 はシールドで守られている）', () => {
    const w = new World({ loadout: defaultLoadout('stormray'), mission: MISSION_1, difficulty: 'normal', seed: 2 });
    for (let i = 0; i < 60 * 4; i++) w.step(emptyInput());
    w.director.skipToBoss();
    expect(w.director.state).toBe('bossWarning');
    for (let i = 0; i < 60 * 2; i++) w.step(emptyInput());
    expect(w.director.state).toBe('boss');
    expect(w.boss).not.toBeNull();
    expect(w.boss!.phase).toBe(1);
    expect(w.boss!.ship.shieldBlocks).toBe(true);
  });

  it('出現する敵はワープの合図（warpIn）を出す。ボスは専用演出なので出さない', () => {
    const w = new World({ loadout: defaultLoadout('stormray'), mission: MISSION_1, difficulty: 'normal', seed: 3 });
    const warped = new Set<number>();
    w.events.on('warpIn', (e) => warped.add(e.id));
    for (let i = 0; i < 60 * 4; i++) w.step(emptyInput());
    const enemies = w.ships.filter((s) => s.team === 'enemy' && s.kind !== 'missile');
    expect(enemies.length).toBeGreaterThan(0);
    for (const e of enemies) expect(warped.has(e.id)).toBe(true);
    w.director.skipToBoss();
    for (let i = 0; i < 60 * 2; i++) w.step(emptyInput());
    expect(warped.has(w.boss!.ship.id)).toBe(false);
  });

  it('同じシードなら同じ結果になる（決定的）', () => {
    const a = runMission('houndeye', 'normal', 11, 90);
    const b = runMission('houndeye', 'normal', 11, 90);
    expect(a.score).toBe(b.score);
    expect(a.hull).toBe(b.hull);
    expect(a.kills).toBe(b.kills);
  });
});

describe('ボットで全フレームが作戦をクリアできる（バランスと安定性の確認）', () => {
  for (const f of FRAMES) {
    it(`${f.id}：ふつうでクリア、NaN なし、弾と船の数が上限内`, () => {
      const r = runMission(f.id, 'normal', 7, 600);
      expect(r.nan).toBe(false);
      expect(r.state).toBe('complete');
      expect(r.maxShips).toBeLessThan(60);
      expect(r.maxProjectiles).toBeLessThan(400);
      expect(r.events.bossPhase).toBeGreaterThanOrEqual(2);
      expect(r.events.bossBreak).toBe(1);
      expect(r.time).toBeLessThan(560);
    }, 60_000);
  }

  it('やさしいでは、装甲が半分以上残ってクリアできる', () => {
    const r = runMission('novalancer', 'easy', 3, 600);
    expect(r.state).toBe('complete');
    expect(r.hull).toBeGreaterThan(50);
  }, 60_000);
});
