import type { Vector3 } from 'three';
import { BODIES, frameRadiusKm, type BodyDef } from '../data/bodies';

/**
 * 宇宙船の位置から「基準天体」を選ぶ。
 * 基準天体の範囲内にいる間、船はその天体と一緒に移動する
 * （時間を早送りしても地球に置いていかれない）。
 * 範囲が重なる場合は最も小さい範囲（例: 地球より月）を優先する。
 */
export function chooseFrameBody(
  ship: Vector3,
  positions: ReadonlyMap<string, Vector3>,
  bodies: readonly BodyDef[] = BODIES,
): BodyDef {
  let best = bodies[0];
  let bestRadius = Number.POSITIVE_INFINITY;
  for (const body of bodies) {
    const p = positions.get(body.id);
    if (!p) continue;
    const r = frameRadiusKm(body);
    if (ship.distanceTo(p) < r && r < bestRadius) {
      best = body;
      bestRadius = r;
    }
  }
  return best;
}

export interface NearestInfo {
  body: BodyDef;
  /** 天体表面からの高度 [km] */
  altitude: number;
  /** 天体中心からの距離 [km] */
  distance: number;
}

/** 表面に最も近い天体 */
export function nearestBody(
  ship: Vector3,
  positions: ReadonlyMap<string, Vector3>,
  bodies: readonly BodyDef[] = BODIES,
): NearestInfo {
  let best: NearestInfo | null = null;
  for (const body of bodies) {
    const p = positions.get(body.id);
    if (!p) continue;
    const distance = ship.distanceTo(p);
    const altitude = distance - body.radiusKm;
    if (!best || altitude < best.altitude) best = { body, altitude, distance };
  }
  if (!best) throw new Error('No bodies');
  return best;
}
