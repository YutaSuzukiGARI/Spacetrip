import { Matrix4, Quaternion, Vector3 } from 'three';
import { BODIES, BODY_BY_ID, type BodyDef, type OrbitalElements } from '../data/bodies';
import { AU_KM } from './units';

const DEG = Math.PI / 180;
const J2000_JD = 2_451_545.0;
const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JD = 2_440_587.5;

export function julianDate(timeMs: number): number {
  return timeMs / MS_PER_DAY + UNIX_EPOCH_JD;
}

/** J2000 からの経過日数 */
export function daysSinceJ2000(timeMs: number): number {
  return julianDate(timeMs) - J2000_JD;
}

/** 角度を (-180, 180] の範囲へ */
export function wrapDegrees(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** ケプラー方程式 M = E − e·sin E をニュートン法で解く（ラジアン）。 */
export function solveKepler(meanAnomaly: number, e: number): number {
  let E = e < 0.8 ? meanAnomaly : Math.PI * Math.sign(meanAnomaly || 1);
  for (let i = 0; i < 30; i++) {
    const f = E - e * Math.sin(E) - meanAnomaly;
    const dE = f / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

export interface ElementsAt {
  a: number;
  e: number;
  I: number;
  /** 近日点引数 ω [rad] */
  argPeri: number;
  /** 昇交点黄経 Ω [rad] */
  node: number;
  /** 平均近点角 M [rad] */
  M: number;
}

export function elementsAt(el: OrbitalElements, timeMs: number): ElementsAt {
  const T = daysSinceJ2000(timeMs) / 36_525;
  const v = (x: readonly [number, number]) => x[0] + x[1] * T;
  const L = v(el.L);
  const peri = v(el.peri);
  const node = v(el.node);
  return {
    a: v(el.a),
    e: v(el.e),
    I: v(el.I) * DEG,
    argPeri: (peri - node) * DEG,
    node: node * DEG,
    M: wrapDegrees(L - peri) * DEG,
  };
}

/**
 * 黄道座標 (x, y, z) [AU] をシーン座標 [km] へ。
 * シーンは Y 軸が上（黄道北極）で、黄道面が XZ 平面。
 */
export function eclipticToScene(x: number, y: number, z: number, out = new Vector3()): Vector3 {
  return out.set(x * AU_KM, z * AU_KM, -y * AU_KM);
}

/** 軌道要素と離心近点角 E から、日心黄道座標上の位置 [AU] を求める。 */
export function orbitPointEcliptic(k: ElementsAt, E: number): [number, number, number] {
  const xp = k.a * (Math.cos(E) - k.e);
  const yp = k.a * Math.sqrt(1 - k.e * k.e) * Math.sin(E);
  const cw = Math.cos(k.argPeri);
  const sw = Math.sin(k.argPeri);
  const cO = Math.cos(k.node);
  const sO = Math.sin(k.node);
  const cI = Math.cos(k.I);
  const sI = Math.sin(k.I);
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

/** 惑星の日心位置（シーン座標, km） */
export function planetPosition(el: OrbitalElements, timeMs: number, out = new Vector3()): Vector3 {
  const k = elementsAt(el, timeMs);
  const E = solveKepler(k.M, k.e);
  const [x, y, z] = orbitPointEcliptic(k, E);
  return eclipticToScene(x, y, z, out);
}

/** 公転面の傾きを X 軸まわりの回転として適用（自転軸の傾きと同じ向き） */
export function tiltAboutX(v: Vector3, angleRad: number): Vector3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const y = v.y * c - v.z * s;
  const z = v.y * s + v.z * c;
  return v.set(v.x, y, z);
}

/** 衛星の公転角 [rad] */
export function moonAngle(body: BodyDef, timeMs: number): number {
  const m = body.moon;
  if (!m) return 0;
  const days = daysSinceJ2000(timeMs);
  return (m.phaseDeg + (360 * days) / m.periodDays) * DEG;
}

const OBLIQUITY = 23.4392911 * DEG;

/** J2000 赤道座標の単位ベクトル → シーン座標（黄道面 = XZ, 北 = +Y） */
export function equatorialToScene(x: number, y: number, z: number, out = new Vector3()): Vector3 {
  const c = Math.cos(OBLIQUITY);
  const s = Math.sin(OBLIQUITY);
  const ye = y * c + z * s;
  const ze = -y * s + z * c;
  return out.set(x, ze, -ye);
}

/** 赤経・赤緯 [deg] → シーン座標の単位ベクトル */
export function raDecToScene(raDeg: number, decDeg: number, out = new Vector3()): Vector3 {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  return equatorialToScene(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), out);
}

const poleCache = new Map<string, { pole: Vector3; node: Vector3 }>();

/**
 * 自転軸（北極）の向きと、赤道が地球の赤道面と交わる方向（W の基準）。
 * 軸の情報がない天体は黄道の北極を使う。
 */
export function poleFrame(body: BodyDef): { pole: Vector3; node: Vector3 } {
  let f = poleCache.get(body.id);
  if (!f) {
    const [ra, dec] = body.pole ?? [270, 66.56];
    const pole = raDecToScene(ra, dec);
    // ICRF の北（z）と極ベクトルの外積が昇交点の方向
    const a = ra * DEG;
    const node = equatorialToScene(-Math.sin(a), Math.cos(a), 0).normalize();
    f = { pole, node };
    poleCache.set(body.id, f);
  }
  return f;
}

/**
 * 月の地心位置（Meeus の簡略式, 誤差は経度でおよそ 0.3°）。
 * 満ち欠けや、地球から見える位置が実際の空とほぼ合う。
 */
export function moonGeocentric(timeMs: number, out = new Vector3()): Vector3 {
  const d = daysSinceJ2000(timeMs);
  const Lp = 218.316 + 13.176396 * d;
  const Mp = (134.963 + 13.064993 * d) * DEG;
  const F = (93.272 + 13.22935 * d) * DEG;
  const D = (297.85 + 12.190749 * d) * DEG;
  const M = (357.529 + 0.98560028 * d) * DEG;
  const lon =
    (Lp +
      6.289 * Math.sin(Mp) +
      1.274 * Math.sin(2 * D - Mp) +
      0.658 * Math.sin(2 * D) +
      0.214 * Math.sin(2 * Mp) -
      0.186 * Math.sin(M) -
      0.114 * Math.sin(2 * F)) *
    DEG;
  const lat = (5.128 * Math.sin(F) + 0.28 * Math.sin(Mp + F) + 0.277 * Math.sin(Mp - F) + 0.173 * Math.sin(2 * D - F)) * DEG;
  const dist = 385_001 - 20_905 * Math.cos(Mp) - 3_699 * Math.cos(2 * D - Mp) - 2_956 * Math.cos(2 * D);
  const x = Math.cos(lat) * Math.cos(lon);
  const y = Math.cos(lat) * Math.sin(lon);
  const z = Math.sin(lat);
  return out.set(x * dist, z * dist, -y * dist);
}

/** 親天体から見た衛星の相対位置 [km] */
export function moonOffset(body: BodyDef, timeMs: number, out = new Vector3()): Vector3 {
  const m = body.moon;
  if (!m) return out.set(0, 0, 0);
  if (body.id === 'moon') return moonGeocentric(timeMs, out);
  const th = moonAngle(body, timeMs);
  if (m.equatorial) {
    // 親天体の赤道面を回る
    const parent = BODY_BY_ID.get(m.parent);
    if (parent) {
      const { pole, node } = poleFrame(parent);
      const side = new Vector3().crossVectors(pole, node);
      return out
        .copy(node)
        .multiplyScalar(Math.cos(th) * m.radiusKm)
        .addScaledVector(side, Math.sin(th) * m.radiusKm);
    }
  }
  out.set(Math.cos(th) * m.radiusKm, 0, -Math.sin(th) * m.radiusKm);
  return tiltAboutX(out, m.inclinationDeg * DEG);
}

const _x = new Vector3();
const _z = new Vector3();
const _m = new Matrix4();

/**
 * 天体の向き（自転軸＋自転）を求める。
 * テクスチャの経度 0° がメッシュの +X、北極が +Y になる前提。
 * - IAU の本初子午線 W があればそれを使う（地球は実際の昼夜と一致する）
 * - 潮汐固定の衛星は、経度 0° を親天体に向ける
 */
export function bodyOrientation(
  body: BodyDef,
  timeMs: number,
  positions: ReadonlyMap<string, Vector3>,
  out = new Quaternion(),
): Quaternion {
  const { pole, node } = poleFrame(body);
  if (body.tidallyLocked && body.moon) {
    const self = positions.get(body.id);
    const parent = positions.get(body.moon.parent);
    if (self && parent) {
      _x.copy(parent).sub(self);
      _x.addScaledVector(pole, -_x.dot(pole));
      if (_x.lengthSq() > 1e-9) _x.normalize();
      else _x.copy(node);
    }
  } else {
    let W: number;
    if (body.meridian) W = (body.meridian[0] + body.meridian[1] * daysSinceJ2000(timeMs)) * DEG;
    else W = spinAngle(body, timeMs);
    const side = _z.crossVectors(pole, node);
    _x.copy(node).multiplyScalar(Math.cos(W)).addScaledVector(side, Math.sin(W));
  }
  _z.crossVectors(_x, pole);
  _m.makeBasis(_x, pole, _z);
  return out.setFromRotationMatrix(_m);
}

/** 天体の自転角 [rad] */
export function spinAngle(body: BodyDef, timeMs: number): number {
  if (body.tidallyLocked && body.moon) return moonAngle(body, timeMs) + Math.PI;
  const hours = daysSinceJ2000(timeMs) * 24;
  const turns = hours / body.rotationHours;
  return (turns - Math.floor(turns)) * Math.PI * 2;
}

/**
 * すべての天体の日心位置 [km] を計算する。
 * 衛星は親天体より後ろに並んでいる前提（BODIES の順序）。
 */
export function computePositions(
  timeMs: number,
  out: Map<string, Vector3> = new Map(),
  bodies: readonly BodyDef[] = BODIES,
): Map<string, Vector3> {
  for (const body of bodies) {
    let p = out.get(body.id);
    if (!p) {
      p = new Vector3();
      out.set(body.id, p);
    }
    if (body.elements) {
      planetPosition(body.elements, timeMs, p);
    } else if (body.moon) {
      const parent = out.get(body.moon.parent);
      if (!parent) throw new Error(`Parent ${body.moon.parent} must precede ${body.id}`);
      moonOffset(body, timeMs, p).add(parent);
    } else {
      p.set(0, 0, 0);
    }
  }
  return out;
}

/** 軌道線の頂点（日心, km）を作る */
export function orbitPath(el: OrbitalElements, timeMs: number, segments = 512): Float32Array {
  const k = elementsAt(el, timeMs);
  const arr = new Float32Array((segments + 1) * 3);
  const v = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const E = (i / segments) * Math.PI * 2;
    const [x, y, z] = orbitPointEcliptic(k, E);
    eclipticToScene(x, y, z, v);
    arr[i * 3] = v.x;
    arr[i * 3 + 1] = v.y;
    arr[i * 3 + 2] = v.z;
  }
  return arr;
}
