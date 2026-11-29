import { Vector3 } from 'three';

/**
 * ワープ航法の軌道計画。
 *
 * - 出発天体 B のまわりから、距離を指数関数的に伸ばしながら B と目的地 T の中点まで進む
 * - 中点からは T までの距離を指数関数的に縮め、最後に到着方向へ回り込む
 *
 * 距離を対数空間で補間するので、38 万 km 先の月へも 45 億 km 先の海王星へも、
 * 数秒でなめらかに到着できる。距離は常に半径より大きく保たれるので天体に衝突しない。
 */

export interface WarpSegments {
  /** 出発区間が終わる進行度 (0–1) */
  split: number;
  /** 出発区間での対数距離の増分 ln(half / r0) */
  L0: number;
  /** 到着区間での対数距離の減少量 ln(half / d1) */
  L1: number;
  /** 出発天体を使わず、目的地へ直接寄っていく単純モード */
  direct: boolean;
}

export function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** ワープ所要時間 [秒]：距離の比の対数に比例 */
export function warpDuration(startDistance: number, arrivalDistance: number): number {
  const ratio = Math.max(1, startDistance / Math.max(1e-6, arrivalDistance));
  return Math.min(9, Math.max(2.5, 2.2 + 0.85 * Math.log10(ratio)));
}

/**
 * @param r0  出発天体からの現在距離
 * @param half 出発天体と目的地の中点までの距離
 * @param d1  到着時の目的地からの距離
 */
export function planSegments(r0: number, half: number, d1: number): WarpSegments {
  if (!(r0 < half * 0.7) || !(d1 < half * 0.7)) {
    return { split: 0, L0: 0, L1: 0, direct: true };
  }
  const L0 = Math.log(half / r0);
  const L1 = Math.log(half / d1);
  return { split: L0 / (L0 + L1), L0, L1, direct: false };
}

/** 方向ベクトルの球面線形補間（真逆の場合も安定） */
export function slerpDirection(a: Vector3, b: Vector3, t: number, out = new Vector3()): Vector3 {
  const dot = Math.min(1, Math.max(-1, a.dot(b)));
  if (dot > 0.9995) return out.copy(a).lerp(b, t).normalize();
  const theta = Math.acos(dot);
  let perp: Vector3;
  if (dot < -0.9995) {
    const helper = Math.abs(a.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    perp = helper.sub(a.clone().multiplyScalar(helper.dot(a))).normalize();
  } else {
    perp = b.clone().sub(a.clone().multiplyScalar(dot)).normalize();
  }
  const ang = theta * t;
  return out.copy(a).multiplyScalar(Math.cos(ang)).addScaledVector(perp, Math.sin(ang)).normalize();
}

export interface WarpFrameInput {
  /** 0–1 の進行度（すでにイージング済み） */
  s: number;
  seg: WarpSegments;
  /** 出発天体の現在位置 */
  departure: Vector3;
  /** 目的地の現在位置 */
  target: Vector3;
  /** 出発時の B→船 方向 */
  departureDir: Vector3;
  /** 出発時の B からの距離 */
  r0: number;
  /** direct モード時の出発距離（目的地から） */
  d0: number;
  /** direct モード時の出発方向（目的地→船） */
  startDir: Vector3;
  /** 到着時の 目的地→船 方向 */
  arrivalDir: Vector3;
  /** 到着時の目的地からの距離 */
  d1: number;
}

/** ワープ中の船の位置を求める */
export function warpPosition(w: WarpFrameInput, out = new Vector3()): Vector3 {
  const s = Math.min(1, Math.max(0, w.s));
  const dir = new Vector3();

  if (w.seg.direct) {
    const d = w.d0 * Math.pow(w.d1 / w.d0, s);
    slerpDirection(w.startDir, w.arrivalDir, smoothstep((s - 0.2) / 0.8), dir);
    return out.copy(w.target).addScaledVector(dir, d);
  }

  const toTarget = w.target.clone().sub(w.departure);
  const half = toTarget.length() / 2;
  const toTargetDir = toTarget.normalize();

  if (s <= w.seg.split) {
    const k = w.seg.split > 0 ? s / w.seg.split : 1;
    const d = w.r0 * Math.exp(w.seg.L0 * k);
    // 出発区間では序盤のうちに進行方向へ向きを変える
    slerpDirection(w.departureDir, toTargetDir, smoothstep(k * 1.6), dir);
    // 対数補間の終点を現在の中点にぴったり合わせる
    const exact = w.r0 * Math.exp(w.seg.L0);
    const dist = d * (half / exact);
    return out.copy(w.departure).addScaledVector(dir, dist);
  }

  const k = (s - w.seg.split) / (1 - w.seg.split);
  const startHalf = w.d1 * Math.exp(w.seg.L1);
  const d = w.d1 * Math.exp(w.seg.L1 * (1 - k)) * (half / startHalf) ** (1 - k);
  const fromTarget = toTargetDir.clone().negate();
  slerpDirection(fromTarget, w.arrivalDir, smoothstep((k - 0.35) / 0.65), dir);
  return out.copy(w.target).addScaledVector(dir, d);
}

/**
 * 到着方向：昼側から見えるよう太陽方向に寄せ、少し上から見下ろす。
 * 出発側の成分を残すので、到着直前に目的地を突き抜けることはない。
 */
export function arrivalDirection(fromTarget: Vector3, sunDir: Vector3 | null, out = new Vector3()): Vector3 {
  out.copy(fromTarget);
  if (sunDir) out.addScaledVector(sunDir, 0.9);
  out.y += 0.35 * out.length() + 0.05;
  if (out.lengthSq() < 1e-12) out.set(0, 0.3, 1);
  return out.normalize();
}
