/**
 * 地面のある星（地球・月・水星・金星・火星）の地表。単位は km、着陸地点 (0, 0) の高さが 0。
 *
 * - 近く（半径 600 m）：歩いて探検できるよう、数 m おきの細かい格子
 * - 遠く（〜900 km）：中心ほど細かい同心円の格子で、地平線まで
 * どちらも同じ高さの関数から作り、惑星の丸みで遠くほど下がる。
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { fbm, mulberry32, ridged } from '../scene/noise';
import { boulderGeometry } from '../scene/ryugu';
import { RYUGU_SITE_R, ryuguAlbedo, ryuguHeight } from '../scene/ryuguShape';

export type TerrainKind = 'venus' | 'mars' | 'earth' | 'moon' | 'mercury' | 'titan' | 'ryugu' | 'pluto';

/** 歩いて行ける範囲 [km] */
export const WALK_RADIUS = 0.55;
const NEAR_R = 0.6;
/** リュウグウは小さいので、歩ける範囲もせまい（まわりは すぐ 下り坂） */
const RYUGU_WALK = 0.09;
const RYUGU_NEAR = 0.16;

export function walkRadiusFor(kind: TerrainKind): number {
  return kind === 'ryugu' ? RYUGU_WALK : WALK_RADIUS;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// ───────────────────────── クレーター ─────────────────────────

interface Crater {
  x: number;
  z: number;
  r: number;
}

/** クレーターを格子に分けて、近くのものだけ調べる */
class CraterField {
  private cells = new Map<string, Crater[]>();
  constructor(
    craters: Crater[],
    private cell: number,
  ) {
    for (const c of craters) {
      const ext = c.r * 1.7;
      for (let i = Math.floor((c.x - ext) / cell); i <= Math.floor((c.x + ext) / cell); i++) {
        for (let j = Math.floor((c.z - ext) / cell); j <= Math.floor((c.z + ext) / cell); j++) {
          const k = `${i},${j}`;
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(c);
        }
      }
    }
  }

  height(x: number, z: number): number {
    const list = this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`);
    if (!list) return 0;
    let h = 0;
    for (const c of list) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d > 1.6) continue;
      const depth = c.r * 0.2;
      if (d < 1) h -= depth * (1 - d * d);
      else h += depth * 0.25 * Math.sin(((d - 1) / 0.6) * Math.PI);
    }
    return h;
  }
}

/**
 * @param big 遠くの大きなクレーターの数
 * @param small 着陸地点のまわり（歩いて行ける所）の小さなクレーターの数
 */
function craterField(seed: number, big: number, small: number, maxR: number): CraterField {
  const rnd = mulberry32(seed);
  const out: Crater[] = [];
  for (let i = 0; i < big; i++) {
    const r = 0.04 + Math.pow(rnd(), 3) * maxR;
    // 着陸地点（歩ける範囲）には大きなクレーターをかけない
    const dist = r * 1.7 + 0.9 + Math.pow(rnd(), 1.3) * 300;
    const a = rnd() * Math.PI * 2;
    out.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, r });
  }
  for (let i = 0; i < small; i++) {
    const dist = 0.045 + rnd() * 0.5;
    const a = rnd() * Math.PI * 2;
    out.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, r: 0.003 + Math.pow(rnd(), 2) * 0.018 });
  }
  return new CraterField(out, 1);
}

const FIELDS: Partial<Record<TerrainKind, CraterField>> = {};
function field(kind: TerrainKind): CraterField {
  let f = FIELDS[kind];
  if (!f) {
    f =
      kind === 'moon'
        ? craterField(91, 520, 55, 4)
        : kind === 'mercury'
          ? craterField(92, 460, 45, 4.5)
          : kind === 'mars'
            ? craterField(77, 260, 18, 3.5)
            : new CraterField([], 1);
    FIELDS[kind] = f;
  }
  return f;
}

/**
 * 冥王星の「スプートニク平原」の セル（こおった窒素が ゆっくり かきまぜられて できる、
 * はば 20km ほどの 多角形）の さかいめまでの きょり [km]。
 * 着陸地点（原点）は セルの まんなかに なるようにする。
 */
export function plutoCellEdge(x: number, z: number): number {
  const S = 18;
  const gx = x / S + 0.5;
  const gz = z / S + 0.5;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  let d1 = 9;
  let d2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cz = iz + j;
      let h = Math.imul(cx * 73856093, 1) ^ Math.imul(cz * 19349663, 1);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const center = cx === 0 && cz === 0;
      const fx = center ? 0.5 : 0.15 + 0.7 * (((h >>> 8) & 1023) / 1023);
      const fz = center ? 0.5 : 0.15 + 0.7 * (((h >>> 18) & 1023) / 1023);
      const d = Math.hypot(cx + fx - gx, cz + fz - gz);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  }
  return ((d2 - d1) / 2) * S;
}

/** 地形の高さ [km]（丸みは含まない） */
function rawHeight(kind: TerrainKind, x: number, z: number): number {
  const r = Math.hypot(x, z);
  // 着陸地点のまわりは平ら。探査機も平らな場所をえらんで着陸する
  const flat = smooth(0.04, 0.8, r);
  switch (kind) {
    case 'venus': {
      // 溶岩の平原＋とおくの火山（マート山のような盾状火山）＋しわ状の山地
      let h = 0.35 * (fbm(x / 60, 0.3, z / 60, 5, 11) - 0.5);
      h += 0.06 * flat * (fbm(x / 4, 1.7, z / 4, 4, 12) - 0.5);
      h += 0.0005 * (fbm(x / 0.006, 2.1, z / 0.006, 3, 13) - 0.5);
      const dv = Math.hypot(x - 55, z - 160);
      h += 5.5 * Math.exp(-Math.pow(dv / 48, 1.6)) - 0.6 * Math.exp(-Math.pow(dv / 5, 2));
      h += smooth(90, 220, r) * 1.6 * (ridged(x / 50, 3.3, z / 50, 4, 14) - 0.3);
      return h;
    }
    case 'mars': {
      // ジェゼロ・クレーターの中
      let h = -0.35 * (1 - smooth(18, 23, r)) + 0.75 * Math.exp(-Math.pow((r - 23) / 3.2, 2));
      h += 0.5 * (fbm(x / 40, 0.5, z / 40, 5, 21) - 0.5) * smooth(15, 40, r);
      h += 0.05 * flat * (fbm(x / 3, 1.5, z / 3, 4, 22) - 0.5);
      h += 0.0006 * (fbm(x / 0.008, 2.5, z / 0.008, 3, 23) - 0.5);
      return h + field(kind).height(x, z);
    }
    case 'moon': {
      // アポロ17号のような谷：両側に高い山（マッシフ）
      let h = 0.08 * flat * (fbm(x / 5, 0.5, z / 5, 4, 31) - 0.5);
      h += 0.0004 * (fbm(x / 0.005, 1.5, z / 0.005, 3, 32) - 0.5);
      h += 2.1 * Math.exp(-Math.pow(Math.hypot(x + 9, z - 14) / 5, 2)) + 1.8 * Math.exp(-Math.pow(Math.hypot(x - 12, z - 6) / 4.5, 2));
      h += smooth(25, 80, r) * 1.5 * (fbm(x / 30, 2.5, z / 30, 4, 33) - 0.4);
      return h + field(kind).height(x, z);
    }
    case 'mercury': {
      let h = 0.1 * flat * (fbm(x / 6, 0.7, z / 6, 4, 41) - 0.5);
      h += 0.0004 * (fbm(x / 0.005, 1.1, z / 0.005, 3, 42) - 0.5);
      // しわのような長いがけ（断層のがけ）
      const s = x * 0.8 + z * 0.6 - 9 + 1.5 * Math.sin(z / 7);
      h += 1.2 * smooth(0, 3, s) * (1 - smooth(3, 30, s) * 0.4);
      h += smooth(40, 120, r) * 1.2 * (fbm(x / 35, 3.1, z / 35, 4, 43) - 0.4);
      return h + field(kind).height(x, z);
    }
    case 'titan': {
      // ホイヘンスの着陸地点：こおりの小石の平原。とおくに砂丘（東西に長い）と丘
      let h = 0.05 * flat * (fbm(x / 5, 0.9, z / 5, 4, 71) - 0.5);
      h += 0.0004 * (fbm(x / 0.006, 1.3, z / 0.006, 3, 72) - 0.5);
      const dune = Math.pow(0.5 + 0.5 * Math.sin(z / 1.6 + 2 * fbm(x / 8, 2, z / 8, 2, 73)), 3);
      h += smooth(1.5, 6, r) * 0.08 * dune;
      h += smooth(20, 70, r) * 0.6 * (fbm(x / 25, 3.3, z / 25, 4, 74) - 0.4);
      // メタンの湖のくぼみ
      for (const [lx, lz, lr] of TITAN_LAKES) {
        const d = Math.hypot(x - lx, z - lz) / lr;
        if (d < 1.4) h -= 0.004 * (1 - smooth(0.7, 1.4, d));
      }
      return h;
    }
    case 'ryugu': {
      // そろばん玉の形（丸みも ふくむ）＋ 小石や すなの でこぼこ
      let h = ryuguHeight(x, z);
      h += 0.0004 * (fbm(x / 0.004, 2.7, z / 0.004, 3, 81) - 0.5);
      h += 0.0007 * (fbm(x / 0.014, 3.1, z / 0.014, 3, 82) - 0.5);
      return h;
    }
    case 'pluto': {
      // スプートニク平原：こおった窒素の なめらかな 平原。セルの さかいめは みぞに なる
      let h = 0.006 * flat * (fbm(x / 3, 0.4, z / 3, 3, 91) - 0.5);
      h += 0.0003 * (fbm(x / 0.006, 1.4, z / 0.006, 3, 92) - 0.5);
      h -= 0.07 * Math.exp(-Math.pow(plutoCellEdge(x, z) / 0.9, 2));
      // 窒素が 気体に なって できた 小さな くぼみ
      h -= 0.012 * smooth(0.62, 0.75, fbm(x / 0.35, 3.3, z / 0.35, 2, 94)) * smooth(0.5, 2, r);
      // 前の ほう（北）に、水の氷の ブロックが あつまった 山なみ（窒素の氷に うかんでいる）
      const dm = x * 0.35 + z * 0.94;
      h += smooth(26, 38, dm) * 3.2 * Math.pow(ridged(x / 9, 4.4, z / 9, 4, 95), 1.6);
      return h;
    }
    case 'earth': {
      // 草原と なだらかな丘、とおくに富士山
      let h = 0.12 * flat * (fbm(x / 6, 0.2, z / 6, 4, 51) - 0.5);
      h += 0.0006 * (fbm(x / 0.01, 1.2, z / 0.01, 3, 52) - 0.5);
      h += smooth(10, 40, r) * 0.6 * (fbm(x / 25, 2.2, z / 25, 5, 53) - 0.45);
      const d = Math.hypot(x - 30, z - 78);
      if (d < 22) h += 3.6 * Math.pow(1 - d / 22, 1.55) - 0.18 * Math.exp(-Math.pow(d / 0.5, 2));
      return h;
    }
  }
}

/** タイタンのメタンの湖 [x, z, 半径]（km） */
export const TITAN_LAKES: ReadonlyArray<readonly [number, number, number]> = [
  [0.09, 0.07, 0.045],
  [-0.2, 0.25, 0.08],
];

export class TerrainHeight {
  private h0: number;
  constructor(
    readonly kind: TerrainKind,
    readonly planetRadius: number,
  ) {
    this.h0 = rawHeight(kind, 0, 0);
  }

  /** 着陸地点を 0 とした高さ（惑星の丸みを含む） */
  at(x: number, z: number): number {
    // リュウグウは 形そのものから高さを出すので、丸みは もう入っている
    if (this.kind === 'ryugu') return rawHeight(this.kind, x, z) - this.h0;
    return rawHeight(this.kind, x, z) - this.h0 - (x * x + z * z) / (2 * this.planetRadius);
  }
}

// ───────────────────────── 見た目 ─────────────────────────

interface Palette {
  low: string;
  high: string;
  dark: string;
  rock: string;
}

const PALETTE: Record<TerrainKind, Palette> = {
  venus: { low: '#4a3a2e', high: '#6c5846', dark: '#2e241c', rock: '#3a2e24' },
  mars: { low: '#a8552e', high: '#c87a4a', dark: '#5e3424', rock: '#8a5034' },
  moon: { low: '#8a8a86', high: '#b4b2ac', dark: '#5c5c5a', rock: '#7a7874' },
  mercury: { low: '#7c746a', high: '#a49a8c', dark: '#4e4840', rock: '#6a625a' },
  earth: { low: '#4f7a34', high: '#7a9a46', dark: '#3a5a26', rock: '#7a756c' },
  titan: { low: '#8a6236', high: '#a87c48', dark: '#54381e', rock: '#e0d4c0' },
  ryugu: { low: '#3e3c3a', high: '#4a4846', dark: '#2a2928', rock: '#ffffff' },
  pluto: { low: '#eee5dc', high: '#fbf7f2', dark: '#dccbbb', rock: '#e4ddd4' },
};

function vertexColor(kind: TerrainKind, x: number, z: number, y: number, slope: number, out: Color): void {
  if (kind === 'ryugu') {
    // 遠くに見える リュウグウ全体の色（テクスチャ）と つながるように、同じ色の関数を使う
    const bx = x;
    const by = -z;
    const bz = y + RYUGU_SITE_R;
    const l = Math.hypot(bx, by, bz);
    const [r, g, b] = ryuguAlbedo(bx / l, by / l, bz / l);
    const k = 0.85 + 0.3 * fbm(x / 0.003, 6.1, z / 0.003, 2, 83);
    out.setRGB((r / 255) * k, (g / 255) * k, (b / 255) * k, SRGBColorSpace);
    return;
  }
  const pal = PALETTE[kind];
  const n = fbm(x / 1.5, 4.4, z / 1.5, 3, 61);
  const patch = fbm(x / 25, 5.5, z / 25, 3, 62);
  out.set(pal.low).lerp(new Color(pal.high), Math.min(1, Math.max(0, n * 1.4 - 0.2)));
  out.lerp(new Color(pal.dark), smooth(0.55, 0.75, patch) * 0.7);
  if (kind === 'earth') {
    // 山の斜面は土と岩、高い所は雪
    out.lerp(new Color('#7a6a52'), smooth(0.15, 0.45, slope));
    out.lerp(new Color('#f4f6fa'), smooth(2.4, 2.9, y + (n - 0.5) * 0.4));
  }
  if (kind === 'moon') out.lerp(new Color('#4e4e4e'), smooth(0.58, 0.7, fbm(x / 40, 7.7, z / 40, 3, 63)) * 0.5);
  if (kind === 'pluto') {
    // セルの さかいめは すこし よごれた色。山は 赤茶色（ソリンという ちりが つもる）
    out.lerp(new Color('#cbb39c'), Math.exp(-Math.pow(plutoCellEdge(x, z) / 1.4, 2)) * 0.7);
    out.lerp(new Color('#9a7a62'), smooth(0.25, 0.9, y) * (0.55 + 0.35 * smooth(0.1, 0.5, slope)));
  }
}

export interface TerrainBuild {
  group: Group;
  height: TerrainHeight;
  /** 表示している地面の高さ（歩くときに足をつける高さ） */
  sample: (x: number, z: number) => number;
  /** ぶつかる物（木・大きな岩） [x, z, 半径] */
  obstacles: Array<[number, number, number]>;
  /** メタンの湖 [x, z, 半径, 湖面の高さ]（km） */
  lakes: Array<readonly [number, number, number, number]>;
  /** 歩ける範囲 [km] */
  walkRadius: number;
}

export function buildTerrain(kind: TerrainKind, planetRadius: number, lowDetail: boolean): TerrainBuild {
  const height = new TerrainHeight(kind, planetRadius);
  const group = new Group();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const c = new Color();

  const finish = (pos: Float32Array, idx: number[]): Mesh => {
    const col = new Float32Array(pos.length);
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const e = 0.01;
      const slope = kind === 'ryugu' ? 0 : Math.hypot(height.at(x + e, z) - y, height.at(x, z + e) - y) / e;
      vertexColor(kind, x, z, y, slope, c);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new Mesh(geo, mat);
    m.frustumCulled = false;
    return m;
  };

  // 近く：等間隔の同心円（歩ける範囲）
  const ryugu = kind === 'ryugu';
  const nearR = ryugu ? RYUGU_NEAR : NEAR_R;
  const dr = ryugu ? (lowDetail ? 0.0025 : 0.0016) : lowDetail ? 0.006 : 0.004;
  const nRings = Math.round(nearR / dr);
  const nSegs = ryugu ? (lowDetail ? 180 : 260) : lowDetail ? 240 : 360;
  const nearPos = new Float32Array((1 + nRings * nSegs) * 3);
  nearPos.set([0, height.at(0, 0), 0], 0);
  for (let ri = 1; ri <= nRings; ri++) {
    const r = ri * dr;
    for (let si = 0; si < nSegs; si++) {
      const a = (si / nSegs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      nearPos.set([x, height.at(x, z), z], (1 + (ri - 1) * nSegs + si) * 3);
    }
  }
  const nearIdx: number[] = [];
  for (let si = 0; si < nSegs; si++) nearIdx.push(0, 1 + ((si + 1) % nSegs), 1 + si);
  for (let ri = 0; ri < nRings - 1; ri++) {
    for (let si = 0; si < nSegs; si++) {
      const a = 1 + ri * nSegs + si;
      const b = 1 + ri * nSegs + ((si + 1) % nSegs);
      const cc = 1 + (ri + 1) * nSegs + si;
      const d = 1 + (ri + 1) * nSegs + ((si + 1) % nSegs);
      nearIdx.push(a, b, cc, b, d, cc);
    }
  }
  group.add(finish(nearPos, nearIdx));

  // 遠く：中心ほど細かい同心円（近くの格子と少し重ね、少しだけ下げてすき間を隠す）
  // （リュウグウは 星ぜんたいの メッシュが 遠くを うけもつ）
  if (!ryugu) addFar();
  function addFar(): void {
  const fRings = lowDetail ? 90 : 120;
  const fSegs = lowDetail ? 180 : 256;
  const r0 = NEAR_R - 0.02;
  const k = Math.pow(900 / r0, 1 / (fRings - 1));
  const farPos = new Float32Array(fRings * fSegs * 3);
  for (let ri = 0; ri < fRings; ri++) {
    const r = r0 * Math.pow(k, ri);
    const sink = ri < 3 ? 0.00008 : 0;
    for (let si = 0; si < fSegs; si++) {
      const a = (si / fSegs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      farPos.set([x, height.at(x, z) - sink, z], (ri * fSegs + si) * 3);
    }
  }
  const farIdx: number[] = [];
  for (let ri = 0; ri < fRings - 1; ri++) {
    for (let si = 0; si < fSegs; si++) {
      const a = ri * fSegs + si;
      const b = ri * fSegs + ((si + 1) % fSegs);
      const cc = (ri + 1) * fSegs + si;
      const d = (ri + 1) * fSegs + ((si + 1) % fSegs);
      farIdx.push(a, b, cc, b, d, cc);
    }
  }
  group.add(finish(farPos, farIdx));
  }

  /** 近くの格子と同じ補間で、表示どおりの高さを返す */
  const sample = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    if (r >= nearR - dr) return height.at(x, z);
    let a = Math.atan2(z, x);
    if (a < 0) a += Math.PI * 2;
    const fs = (a / (Math.PI * 2)) * nSegs;
    const s0 = Math.floor(fs) % nSegs;
    const s1 = (s0 + 1) % nSegs;
    const ts = fs - Math.floor(fs);
    const fr = r / dr;
    const ri = Math.floor(fr);
    const tr = fr - ri;
    const hAt = (ring: number, seg: number) => (ring === 0 ? nearPos[1] : nearPos[(1 + (ring - 1) * nSegs + seg) * 3 + 1]);
    const h0 = hAt(ri, s0) + (hAt(ri, s1) - hAt(ri, s0)) * ts;
    const h1 = hAt(ri + 1, s0) + (hAt(ri + 1, s1) - hAt(ri + 1, s0)) * ts;
    return h0 + (h1 - h0) * tr;
  };

  const obstacles: Array<[number, number, number]> = [];
  const rnd = mulberry32(kind.length * 131);
  const m4 = new Matrix4();
  const q = new Quaternion();
  const v = new Vector3();
  const sc = new Vector3();

  if (kind === 'earth') {
    // 木（幹＋三角の葉）
    const n = lowDetail ? 140 : 260;
    const trunks = new InstancedMesh(new CylinderGeometry(0.00012, 0.00018, 0.0016, 6), new MeshStandardMaterial({ color: '#5a3e26', roughness: 1 }), n);
    const leaves = new InstancedMesh(new ConeGeometry(0.0014, 0.0042, 8), new MeshStandardMaterial({ color: '#2f6a2a', roughness: 0.9 }), n);
    for (let i = 0; i < n; i++) {
      const dist = 0.03 + Math.pow(rnd(), 0.8) * 0.5;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const s = 0.7 + rnd() * 0.8;
      const y = sample(x, z);
      q.identity();
      m4.compose(v.set(x, y + 0.0008 * s, z), q, sc.set(s, s, s));
      trunks.setMatrixAt(i, m4);
      m4.compose(v.set(x, y + 0.0035 * s, z), q, sc.set(s, s, s));
      leaves.setMatrixAt(i, m4);
      obstacles.push([x, z, 0.0004 * s]);
    }
    trunks.frustumCulled = false;
    leaves.frustumCulled = false;
    group.add(trunks, leaves);
  }

  // 岩（小さな石が多く、大きな岩は少ない）
  const rockGeo = new DodecahedronGeometry(1, 1);
  const p = rockGeo.attributes.position;
  // 同じ頂点（面どうしで共有）には同じゆがみを与えて、すき間ができないようにする
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const s = 0.75 + 0.5 * fbm(x * 1.7 + 3, y * 1.7, z * 1.7, 2, 41);
    p.setXYZ(i, x * s, y * s * 0.65, z * s);
  }
  rockGeo.computeVertexNormals();
  const rockCount = kind === 'earth' ? 60 : kind === 'pluto' ? 50 : kind === 'titan' ? (lowDetail ? 260 : 420) : ryugu ? (lowDetail ? 520 : 900) : lowDetail ? 180 : 320;
  const rocks = new InstancedMesh(ryugu ? boulderGeometry(5) : rockGeo, new MeshStandardMaterial({ color: new Color(PALETTE[kind].rock), roughness: 1 }), rockCount);
  for (let i = 0; i < rockCount; i++) {
    if (ryugu) {
      // リュウグウ：どこまでも 岩だらけ（小石から 家くらいの 大岩まで）。
      // 着陸地点のまわりだけは 小石ばかり（はやぶさ2 も こういう場所を さがして おりた）
      const big = rnd() < 0.02;
      const size = big ? 0.0025 + rnd() * 0.0035 : 0.00008 * Math.pow(25, Math.pow(rnd(), 2.4));
      const clear = big ? 0.03 : size > 0.0005 ? 0.012 : 0.003;
      const dist = clear + (0.15 - clear) * Math.pow(rnd(), 1.6);
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      v.set(x, sample(x, z) + size * 0.15, z);
      q.setFromAxisAngle(new Vector3(0, 1, 0), rnd() * Math.PI * 2);
      sc.set(size * (0.8 + rnd() * 0.6), size * (0.55 + rnd() * 0.35), size * (0.8 + rnd() * 0.6));
      m4.compose(v, q, sc);
      rocks.setMatrixAt(i, m4);
      const k = rnd();
      rocks.setColorAt(i, new Color().setRGB(0.07, 0.067, 0.064).multiplyScalar(k > 0.93 ? 2 : 0.75 + k * 0.5));
      if (size > 0.0004) obstacles.push([x, z, size * 0.85]);
      continue;
    }
    const dist = 0.01 * Math.pow(0.55 / 0.01, rnd());
    const a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    const size = 0.00005 * Math.pow(18, Math.pow(rnd(), 2.6)) * (kind === 'venus' ? 1.4 : kind === 'titan' ? 0.7 : 1);
    if (kind === 'titan' && TITAN_LAKES.some(([lx, lz, lr]) => Math.hypot(x - lx, z - lz) < lr * 1.2)) {
      m4.compose(v.set(0, -1, 0), q, sc.set(0, 0, 0));
      rocks.setMatrixAt(i, m4);
      continue;
    }
    v.set(x, sample(x, z) + size * 0.2, z);
    q.setFromAxisAngle(new Vector3(0, 1, 0), rnd() * Math.PI * 2);
    sc.set(size * (0.8 + rnd() * 0.6), size * (kind === 'venus' ? 0.45 : 0.8), size * (0.8 + rnd() * 0.6));
    m4.compose(v, q, sc);
    rocks.setMatrixAt(i, m4);
    if (size > 0.0003) obstacles.push([x, z, size * 0.9]);
  }
  rocks.frustumCulled = false;
  group.add(rocks);

  const lakes: Array<readonly [number, number, number, number]> = [];
  if (kind === 'titan') {
    // メタンの湖：くろく、つるっと光る
    // こい オレンジの空が うつって、にぶく 光る
    const lakeMat = new MeshStandardMaterial({ color: '#140e0a', emissive: '#3a2412', emissiveIntensity: 0.45, roughness: 0.08, metalness: 0 });
    for (const [lx, lz, lr] of TITAN_LAKES) {
      const geo = new CircleGeometry(lr * 1.05, 64);
      geo.rotateX(-Math.PI / 2);
      const lake = new Mesh(geo, lakeMat);
      lake.position.set(lx, height.at(lx, lz) + 0.0025, lz);
      group.add(lake);
      lakes.push([lx, lz, lr * 1.05, lake.position.y]);
    }
  }

  return { group, height, sample, obstacles, lakes, walkRadius: walkRadiusFor(kind) };
}
