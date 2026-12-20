import { Vector3 } from 'three';

/**
 * 線分 p0→p1 と球（中心 c・半径 r）の最初の交点のパラメータ t（0〜1）。当たらなければ -1。
 * 始点が球の中にあるときは 0。高速の弾がすり抜けないように、1 ステップの移動を線分で判定する。
 */
export function segmentSphere(p0: Vector3, p1: Vector3, c: Vector3, r: number): number {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const fx = p0.x - c.x, fy = p0.y - c.y, fz = p0.z - c.z;
  const cc = fx * fx + fy * fy + fz * fz - r * r;
  if (cc <= 0) return 0;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-12) return -1;
  const b = fx * dx + fy * dy + fz * dz;
  if (b > 0) return -1;
  const disc = b * b - a * cc;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= 1 ? Math.max(0, t) : -1;
}

/** 点 c と線分 p0→p1 の距離の 2 乗。tOut[0] に最近点のパラメータ */
export function pointSegmentDistSq(c: Vector3, p0: Vector3, p1: Vector3, tOut?: number[]): number {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const a = dx * dx + dy * dy + dz * dz;
  let t = a > 0 ? ((c.x - p0.x) * dx + (c.y - p0.y) * dy + (c.z - p0.z) * dz) / a : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  if (tOut) tOut[0] = t;
  const x = p0.x + dx * t - c.x, y = p0.y + dy * t - c.y, z = p0.z + dz * t - c.z;
  return x * x + y * y + z * z;
}

/**
 * 線分 p0→p1（ローカル座標）と、中心 c・半分の大きさ h の箱（少し太らせて pad）の最初の交点 t。
 * 当たらなければ -1（スラブ法）。
 */
export function segmentBox(
  p0: Vector3,
  p1: Vector3,
  c: readonly number[],
  h: readonly number[],
  pad = 0,
): number {
  let tmin = 0;
  let tmax = 1;
  const o = [p0.x - c[0], p0.y - c[1], p0.z - c[2]];
  const d = [p1.x - p0.x, p1.y - p0.y, p1.z - p0.z];
  for (let i = 0; i < 3; i++) {
    const hi = h[i] + pad;
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < -hi || o[i] > hi) return -1;
    } else {
      const inv = 1 / d[i];
      let t1 = (-hi - o[i]) * inv;
      let t2 = (hi - o[i]) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

/** 箱（ローカル）の表面で点 p にいちばん近い点と、めり込み量（外なら負） */
export function boxPenetration(
  p: Vector3,
  c: readonly number[],
  h: readonly number[],
  radius: number,
  pushOut: Vector3,
): number {
  const lx = p.x - c[0], ly = p.y - c[1], lz = p.z - c[2];
  const qx = Math.max(-h[0], Math.min(h[0], lx));
  const qy = Math.max(-h[1], Math.min(h[1], ly));
  const qz = Math.max(-h[2], Math.min(h[2], lz));
  const dx = lx - qx, dy = ly - qy, dz = lz - qz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    pushOut.set(dx / d, dy / d, dz / d);
    return radius - d;
  }
  // 中心が箱の中：いちばん近い面から押し出す
  const ex = h[0] - Math.abs(lx), ey = h[1] - Math.abs(ly), ez = h[2] - Math.abs(lz);
  if (ex <= ey && ex <= ez) pushOut.set(Math.sign(lx) || 1, 0, 0);
  else if (ey <= ez) pushOut.set(0, Math.sign(ly) || 1, 0);
  else pushOut.set(0, 0, Math.sign(lz) || 1);
  return radius + Math.min(ex, ey, ez);
}
