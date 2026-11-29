import { Vector3 } from 'three';
import { BODIES, type BodyDef, type OrbitalElements } from '../data/bodies';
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

/** 親天体から見た衛星の相対位置 [km] */
export function moonOffset(body: BodyDef, timeMs: number, out = new Vector3()): Vector3 {
  const m = body.moon;
  if (!m) return out.set(0, 0, 0);
  const th = moonAngle(body, timeMs);
  out.set(Math.cos(th) * m.radiusKm, 0, -Math.sin(th) * m.radiusKm);
  return tiltAboutX(out, m.inclinationDeg * DEG);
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
