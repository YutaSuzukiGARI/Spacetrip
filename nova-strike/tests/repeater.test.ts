import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { defaultLoadout } from '../src/data/frames';
import { MISSION_1 } from '../src/data/missions';
import { World } from '../src/sim/world';
import { playHuman } from './human';

describe('レーザーマシンガンは、スマホの人の操作でもちゃんと当たる', () => {
  for (const [difficulty, wobble, min] of [['normal', 3, 0.5], ['normal', 5, 0.45], ['easy', 5, 0.5]] as const) {
    it(`${difficulty}・手ぶれ ${wobble} 度で命中率 ${min * 100}% 以上`, () => {
      let shots = 0;
      let hits = 0;
      let kills = 0;
      for (let seed = 21; seed <= 26; seed++) {
        const r = playHuman('stormray', difficulty, seed, 75, wobble);
        shots += r.shots;
        hits += r.hits;
        kills += r.kills;
      }
      expect(shots).toBeGreaterThan(600);
      expect(hits / shots).toBeGreaterThan(min);
      expect(kills / 6).toBeGreaterThan(12);
    }, 30_000);
  }

  it('照準から大きく外れた敵はねらわない。エースでアシストなしなら、ねらいは付かない', () => {
    const lock = (difficulty: 'normal' | 'ace', x: number, z: number) => {
      const w = new World({ loadout: defaultLoadout('stormray'), mission: MISSION_1, difficulty, seed: 1 });
      w.spawnEnemy('fighter', w.player.pos.clone().add(new Vector3(x, 0, z)), new Vector3(0, 0, 1));
      return w.weapons.aimLock(w);
    };
    expect(lock('normal', 0, 1000)).not.toBeNull();
    expect(lock('normal', 60, 200)).not.toBeNull(); // 近くは広め
    expect(lock('normal', 400, 1000)).toBeNull();
    expect(lock('normal', 0, -300)).toBeNull(); // 後ろ
    expect(lock('ace', 0, 1000)).toBeNull();
  });
});
