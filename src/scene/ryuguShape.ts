/**
 * 小惑星リュウグウの形と色（はやぶさ2 の観測をもとにした、おおよその形）。
 *
 * - 赤道の直径 1,004 m・極の直径 875 m の「そろばん玉」形。
 *   断面を |cos 緯度 / a|^1.5 + |sin 緯度 / b|^1.5 = 1 で近似すると、体積は 0.372 km³（観測 0.377 km³）
 * - 表面は大小の岩だらけ。光の反射率（アルベド）は 0.045 と、炭よりも黒い
 *
 * 単位は km。y が自転軸（北極）、着陸地点は +z（赤道の尾根の上）。
 * three.js を使わない純粋関数（テクスチャを作る Web Worker でも使う）。
 */
import { fbm, noise3, smooth, type RGB } from './noise';

/** 赤道の半径 [km] */
export const RYUGU_EQ_KM = 0.502;
/** 極の半径 [km] */
export const RYUGU_POLAR_KM = 0.4375;
/** 重力定数 × 質量 [m³/s²]（JPL SBDB: 3.0×10⁻⁸ km³/s²、質量 4.5 億トン） */
export const RYUGU_GM = 30.0;
const P = 1.5;
const DEG = Math.PI / 180;

/** 経度・緯度 [deg] → 単位ベクトル（three.js の SphereGeometry と同じ向き：x = −cos 経度, z = sin 経度） */
function dirOf(lonDeg: number, latDeg: number): [number, number, number] {
  const lo = lonDeg * DEG;
  const la = latDeg * DEG;
  return [-Math.cos(lo) * Math.cos(la), Math.sin(la), Math.sin(lo) * Math.cos(la)];
}

interface Crater {
  d: readonly [number, number, number];
  /** 角半径 [rad] */
  r: number;
  /** 深さ [km] */
  depth: number;
  cosOuter: number;
}

/** 大きなクレーター（着陸地点 = 経度 90° からは はなしておく） */
const CRATERS: readonly Crater[] = (
  [
    [150, 6, 0.28, 0.03],
    [330, -18, 0.17, 0.016],
    [20, 34, 0.15, 0.012],
    [200, -38, 0.14, 0.011],
    [262, 48, 0.1, 0.008],
    [40, -55, 0.09, 0.007],
  ] as const
).map(([lon, lat, r, depth]) => ({ d: dirOf(lon, lat), r, depth, cosOuter: Math.cos(r * 1.4) }));

/** そろばん玉の形だけ（でこぼこなし）の半径 [km] */
export function ryuguBaseRadius(y: number): number {
  const s = Math.min(1, Math.abs(y));
  const c = Math.sqrt(1 - s * s);
  return 1 / Math.pow(Math.pow(c / RYUGU_EQ_KM, P) + Math.pow(s / RYUGU_POLAR_KM, P), 1 / P);
}

/** 単位ベクトル (x, y, z) の方向の、中心から地面までの距離 [km] */
export function ryuguRadius(x: number, y: number, z: number): number {
  let r = ryuguBaseRadius(y);
  // 着陸地点のまわりは すこし なだらか（はやぶさ2 も 平らな場所を さがして おりた）
  const site = smooth(0.03, 0.3, Math.acos(Math.max(-1, Math.min(1, z))));
  const amp = 0.4 + 0.6 * site;
  r += amp * (0.014 * (fbm(x * 3 + 5, y * 3, z * 3, 4, 301) - 0.5) + 0.005 * (fbm(x * 14, y * 14 + 2, z * 14, 3, 302) - 0.5));
  for (const c of CRATERS) {
    const dot = c.d[0] * x + c.d[1] * y + c.d[2] * z;
    if (dot < c.cosOuter) continue;
    const q = Math.acos(Math.min(1, dot)) / c.r;
    if (q < 1) r -= c.depth * (1 - q * q);
    else r += c.depth * 0.12 * Math.sin(((q - 1) / 0.4) * Math.PI);
  }
  return r;
}

/** 着陸地点（赤道の尾根の上）の、中心からの距離 [km] */
export const RYUGU_SITE_R = ryuguRadius(0, 0, 1);

/** 着陸地点での重力 [m/s²]（地球の 8 万分の 1） */
export const RYUGU_G = RYUGU_GM / (RYUGU_SITE_R * 1000) ** 2;

/**
 * 着陸地点を原点とした、地面の高さ [km]。
 * x：東西、z：南北（−z が北）。中心は (0, −RYUGU_SITE_R, 0)。
 */
export function ryuguHeight(x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < 4; i++) {
    const bz = h + RYUGU_SITE_R;
    const l = Math.hypot(x, z, bz);
    const r = ryuguRadius(x / l, -z / l, bz / l);
    h = Math.sqrt(Math.max(0, r * r - x * x - z * z)) - RYUGU_SITE_R;
  }
  return h;
}

/**
 * 表面の色（sRGB 0–255）。とても黒っぽい灰色に、明るい岩や 黒い岩が まじる。
 * 赤道の尾根と 両極は すこし青白い（新しい表面が出ている）。
 */
export function ryuguAlbedo(x: number, y: number, z: number): RGB {
  const n = fbm(x * 6, y * 6, z * 6, 4, 311);
  let v = 62 + (n - 0.5) * 34;
  // 岩のつぶつぶ
  const b = noise3(x * 70, y * 70, z * 70, 312);
  v += b > 0.72 ? (b - 0.72) * 150 : b < 0.22 ? (b - 0.22) * 90 : 0;
  const lat = Math.asin(Math.max(-1, Math.min(1, y)));
  const fresh = (1 - smooth(0.04, 0.22, Math.abs(lat))) * 0.6 + smooth(1.1, 1.4, Math.abs(lat)) * 0.4;
  // クレーターの中は すこし暗い
  let crater = 0;
  for (const c of CRATERS) {
    const dot = c.d[0] * x + c.d[1] * y + c.d[2] * z;
    if (dot < c.cosOuter) continue;
    crater = Math.max(crater, 1 - smooth(0.6, 1, Math.acos(Math.min(1, dot)) / c.r));
  }
  v *= 1 - crater * 0.15;
  return [v * (1 - fresh * 0.04), v * (1 + fresh * 0.02), v * (1 + fresh * 0.1)];
}
