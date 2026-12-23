import { Vector3 } from 'three';
import type { Ship, Subsystem, TargetRef } from './entities';
import type { World } from './world';

const _d = new Vector3();

/** 照準で選べる目標（戦艦は部位ごと、それ以外は船の中心） */
export interface Candidate {
  ship: Ship;
  sub: Subsystem | null;
  pos: Vector3;
  /** 今ねらうべき弱点なら大きい（ボスのフェーズに応じて） */
  priority: number;
}

export function forEachCandidate(world: World, fn: (c: Candidate) => void): void {
  for (const s of world.ships) {
    if (s.team !== 'enemy' || !s.targetable) continue;
    if (s.subsystems.length) {
      // 船体そのもの（部位を全部壊しても、船体はねらえる）
      fn({ ship: s, sub: null, pos: s.pos, priority: s.shieldBlocks ? 0.05 : s.kind === 'dreadnought' ? 0.5 : 0.7 });
      for (const sub of s.subsystems) {
        if (!sub.active) continue;
        let priority = 1;
        if (sub.def.type === 'generator' || sub.def.type === 'core') priority = 3;
        else if (sub.def.type === 'cannon') priority = 1.5;
        if (sub.def.protectedByShield && s.shieldBlocks) priority = 0.2;
        fn({ ship: s, sub, pos: sub.worldPos, priority });
      }
    } else {
      fn({ ship: s, sub: null, pos: s.pos, priority: s.kind === 'missile' ? 1.4 : 1 });
    }
  }
}

export function refOf(c: Candidate): TargetRef {
  return { shipId: c.ship.id, sub: c.sub ? c.sub.index : -1 };
}

/** 目標がまだ有効か。有効なら位置を out に入れて true */
export function resolveTarget(world: World, ref: TargetRef | null, out?: Vector3): boolean {
  if (!ref) return false;
  const s = world.shipById.get(ref.shipId);
  if (!s || !s.targetable) return false;
  if (ref.sub >= 0) {
    const sub = s.subsystems[ref.sub];
    if (!sub || !sub.active) return false;
    out?.copy(sub.worldPos);
  } else {
    out?.copy(s.pos);
  }
  return true;
}

/** 近い目標へ広げるときの円すいの上限（ラジアン） */
const NEAR_CONE_MAX = 0.4;

export function coneAt(cone: number, nearRadius: number, dist: number): number {
  return nearRadius > 0 ? Math.max(cone, Math.min(NEAR_CONE_MAX, cone + Math.atan(nearRadius / dist))) : cone;
}

/**
 * 視線（origin から dir）にいちばん近い目標。cone はラジアンの半角。
 * 角度のずれ・距離・優先度で点数をつける。
 * nearRadius（m）を渡すと、近い目標ほど円すいが広がる（上限 NEAR_CONE_MAX）。
 */
export function findTargetInCone(
  world: World,
  origin: Vector3,
  dir: Vector3,
  cone: number,
  maxRange: number,
  exclude?: (c: Candidate) => boolean,
  nearRadius = 0,
): Candidate | null {
  let best: Candidate | null = null;
  let bestScore = Infinity;
  forEachCandidate(world, (c) => {
    if (exclude?.(c)) return;
    _d.subVectors(c.pos, origin);
    const dist = _d.length();
    if (dist > maxRange || dist < 1) return;
    const limit = coneAt(cone, nearRadius, dist);
    const ang = Math.acos(Math.max(-1, Math.min(1, _d.dot(dir) / dist)));
    if (ang > limit) return;
    const score = (ang / Math.max(limit, 1e-3) + (dist / maxRange) * 0.35) / c.priority;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  });
  return best;
}

export function targetVelocity(world: World, ref: TargetRef, out: Vector3): Vector3 {
  const s = world.shipById.get(ref.shipId);
  return s ? out.copy(s.vel) : out.set(0, 0, 0);
}
