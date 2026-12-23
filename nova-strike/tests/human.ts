import { Vector3 } from 'three';
import { defaultLoadout } from '../src/data/frames';
import { MISSION_1 } from '../src/data/missions';
import type { DifficultyId, FrameId } from '../src/data/types';
import { angleBetween, clamp, forwardOf } from '../src/core/mathx';
import { emptyInput, type PlayerInput } from '../src/sim/flight';
import { World } from '../src/sim/world';

/**
 * スマホで遊ぶ人のまね。ボットとちがって、
 * 見てから動くまで 0.25 秒かかり、照準は数度ゆれ、敵の未来位置ではなく「今見えている敵」をねらう。
 */
export class Human {
  private targetId = -1;
  private seen: { x: number; y: number; z: number; ang: number }[] = [];
  private nx = 0;
  private ny = 0;
  constructor(private rand: () => number, private wobbleDeg: number) {}

  think(w: World): PlayerInput {
    const inp = emptyInput();
    const p = w.player;
    const fwd = forwardOf(p.quat, new Vector3());
    let t = w.shipById.get(this.targetId);
    if (!t || !t.alive || !t.targetable) {
      let best = Infinity;
      for (const s of w.ships) {
        if (s.team !== 'enemy' || !s.targetable || s.kind === 'missile') continue;
        const to = s.pos.clone().sub(p.pos);
        const score = to.length() * (1 + angleBetween(to, fwd));
        if (score < best) {
          best = score;
          t = s;
          this.targetId = s.id;
        }
      }
    }
    // ゆっくり変わる手ぶれ（標準偏差 wobbleDeg 度）
    const g = () => (this.rand() + this.rand() + this.rand() + this.rand() - 2) * 1.73;
    const k = 1 / 60 / 0.4;
    const a = this.wobbleDeg * (Math.PI / 180) * Math.sqrt(2 * k);
    this.nx += -this.nx * k + g() * a;
    this.ny += -this.ny * k + g() * a;
    if (!t || !t.alive) return inp;
    const to = t.pos.clone().sub(p.pos);
    const ang = angleBetween(to, fwd);
    to.normalize().applyQuaternion(p.invQuat);
    this.seen.push({ x: to.x, y: to.y, z: to.z, ang });
    if (this.seen.length < 16) return inp;
    const s = this.seen.shift()!;
    const behind = s.z < 0;
    inp.steerX = clamp((-s.x + this.nx) * 2.2 + (behind ? (s.x < 0 ? 1 : -1) : 0), -1, 1);
    inp.steerY = clamp((s.y + this.ny) * 2.2, -1, 1);
    inp.firePrimary = s.ang < 0.2 && w.weapons.overheated <= 0;
    return inp;
  }
}

export interface HumanResult {
  shots: number;
  hits: number;
  kills: number;
  firstKill: number;
}

/** ボスの前までの戦闘（最初の seconds 秒）を人間らしく遊んだ結果 */
export function playHuman(frame: FrameId, difficulty: DifficultyId, seed: number, seconds: number, wobbleDeg: number, assist = 3, easySteer = false): HumanResult {
  let s = seed * 7919 + 1;
  const rand = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const w = new World({ loadout: defaultLoadout(frame), mission: MISSION_1, difficulty, seed, extraAimAssist: assist, levelAssist: easySteer });
  const h = new Human(rand, wobbleDeg);
  let kills = 0;
  let firstKill = seconds;
  w.events.on('kill', () => {
    if (!kills++) firstKill = w.time;
  });
  for (let i = 0; i < seconds * 60 && w.player.alive; i++) w.step(h.think(w));
  return { shots: w.scoring.shots, hits: w.scoring.hits, kills, firstKill };
}
