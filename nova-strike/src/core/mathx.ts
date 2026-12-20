import { Quaternion, Vector3 } from 'three';

/** 機体のローカル軸（機首は +Z、上は +Y、右は -X） */
export const FWD = new Vector3(0, 0, 1);
export const UP = new Vector3(0, 1, 0);
export const RIGHT = new Vector3(-1, 0, 0);

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const saturate = (v: number) => clamp(v, 0, 1);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = saturate((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** フレームレートに依存しない指数減衰の補間係数 */
export const dampFactor = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, dampFactor(lambda, dt));

const _v = new Vector3();
const _q = new Quaternion();

/** ローカル軸の向き（ワールド座標）を out に入れる */
export function forwardOf(q: Quaternion, out = new Vector3()): Vector3 {
  return out.set(0, 0, 1).applyQuaternion(q);
}
export function upOf(q: Quaternion, out = new Vector3()): Vector3 {
  return out.set(0, 1, 0).applyQuaternion(q);
}
export function rightOf(q: Quaternion, out = new Vector3()): Vector3 {
  return out.set(-1, 0, 0).applyQuaternion(q);
}

/** ローカル角速度 (x=ピッチ軸, y=ヨー軸, z=ロール軸) で dt 秒まわす */
export function integrateLocalRotation(q: Quaternion, omega: Vector3, dt: number): void {
  const angle = omega.length() * dt;
  if (angle < 1e-9) return;
  _v.copy(omega).normalize();
  _q.setFromAxisAngle(_v, angle);
  q.multiply(_q).normalize();
}

const _target = new Quaternion();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
/** 機首（+Z）を dir に、上（+Y）をなるべく up に向ける回転 */
export function lookRotation(dir: Vector3, up: Vector3, out = new Quaternion()): Quaternion {
  _z.copy(dir).normalize();
  _x.crossVectors(up, _z);
  if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0).cross(_z);
  if (_x.lengthSq() < 1e-8) _x.set(0, 0, 1).cross(_z);
  _x.normalize();
  _y.crossVectors(_z, _x);
  // 列ベクトル (x, y, z) の回転行列 → クォータニオン
  const m00 = _x.x, m01 = _y.x, m02 = _z.x;
  const m10 = _x.y, m11 = _y.y, m12 = _z.y;
  const m20 = _x.z, m21 = _y.z, m22 = _z.z;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
  }
  return out.normalize();
}

/** 機首を dir の向きへ、最大 maxAngle ラジアンだけ近づける */
export function rotateTowards(q: Quaternion, dir: Vector3, up: Vector3, maxAngle: number): void {
  lookRotation(dir, up, _target);
  const angle = q.angleTo(_target);
  if (angle < 1e-6) return;
  q.slerp(_target, Math.min(1, maxAngle / angle));
}

/** 2 つの方向のなす角（ラジアン） */
export function angleBetween(a: Vector3, b: Vector3): number {
  const d = a.dot(b) / Math.sqrt(a.lengthSq() * b.lengthSq() || 1);
  return Math.acos(clamp(d, -1, 1));
}

/**
 * 偏差射撃：等速で動く目標に、弾速 speed の弾を当てるための未来位置。
 * 解けないときは今の位置を返す。
 */
export function leadPoint(
  shooter: Vector3,
  shooterVel: Vector3,
  target: Vector3,
  targetVel: Vector3,
  speed: number,
  out = new Vector3(),
): Vector3 {
  // 相対速度で考える（弾は射手の速度を受け継ぐ）
  const rx = target.x - shooter.x, ry = target.y - shooter.y, rz = target.z - shooter.z;
  const vx = targetVel.x - shooterVel.x, vy = targetVel.y - shooterVel.y, vz = targetVel.z - shooterVel.z;
  const a = vx * vx + vy * vy + vz * vz - speed * speed;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const c = rx * rx + ry * ry + rz * rz;
  let t: number;
  if (Math.abs(a) < 1e-6) {
    t = b !== 0 ? -c / b : 0;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc < 0) return out.copy(target);
    const s = Math.sqrt(disc);
    const t1 = (-b - s) / (2 * a);
    const t2 = (-b + s) / (2 * a);
    t = Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2);
  }
  if (!(t > 0) || t > 10) return out.copy(target);
  return out.set(target.x + vx * t, target.y + vy * t, target.z + vz * t);
}

/** 円すい内のランダムな方向（dir を軸に半角 cone ラジアン） */
export function randomInCone(dir: Vector3, cone: number, r1: number, r2: number, out = new Vector3()): Vector3 {
  const cosT = 1 - r1 * (1 - Math.cos(cone));
  const sinT = Math.sqrt(1 - cosT * cosT);
  const phi = r2 * Math.PI * 2;
  // dir に垂直な 2 軸
  _x.set(Math.abs(dir.x) < 0.9 ? 1 : 0, Math.abs(dir.x) < 0.9 ? 0 : 1, 0).cross(dir).normalize();
  _y.crossVectors(dir, _x);
  return out
    .copy(dir)
    .multiplyScalar(cosT)
    .addScaledVector(_x, Math.cos(phi) * sinT)
    .addScaledVector(_y, Math.sin(phi) * sinT)
    .normalize();
}
