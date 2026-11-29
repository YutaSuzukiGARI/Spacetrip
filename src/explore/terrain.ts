/**
 * 金星・火星の地面。中心（着陸地点）ほど細かく、遠くほど粗い「同心円の格子」で作る。
 * 単位は km。着陸地点 (0, 0) の高さが 0 になるようにしてある。
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { fbm, mulberry32, ridged } from '../scene/noise';

export type TerrainKind = 'venus' | 'mars';

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

interface Crater {
  x: number;
  z: number;
  r: number;
}

function makeCraters(seed: number): Crater[] {
  const rnd = mulberry32(seed);
  const out: Crater[] = [];
  for (let i = 0; i < 260; i++) {
    const dist = 0.3 + Math.pow(rnd(), 1.4) * 300;
    const a = rnd() * Math.PI * 2;
    out.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, r: 0.03 + Math.pow(rnd(), 3) * 3.5 });
  }
  return out;
}

const MARS_CRATERS = makeCraters(77);

/** 地形の高さ [km]（曲率は含まない） */
function rawHeight(kind: TerrainKind, x: number, z: number): number {
  if (kind === 'venus') {
    // 溶岩の平原＋とおくの火山（マート山のような盾状火山）＋しわ状の山地
    // 着陸地点のまわり（半径 数百 m）は平ら。探査機も平らな場所をえらんで着陸する
    const flat = smooth(0.04, 0.8, Math.hypot(x, z));
    let h = 0.35 * (fbm(x / 60, 0.3, z / 60, 5, 11) - 0.5);
    h += 0.06 * flat * (fbm(x / 4, 1.7, z / 4, 4, 12) - 0.5);
    h += 0.0005 * (fbm(x / 0.006, 2.1, z / 0.006, 3, 13) - 0.5);
    // 着地したときに正面（+Z）に見える位置
    const vx = x - 55;
    const vz = z - 160;
    const dv = Math.hypot(vx, vz);
    h += 5.5 * Math.exp(-Math.pow(dv / 48, 1.6)) - 0.6 * Math.exp(-Math.pow(dv / 5, 2));
    const far = smooth(90, 220, Math.hypot(x, z));
    h += far * 1.6 * (ridged(x / 50, 3.3, z / 50, 4, 14) - 0.3);
    return h;
  }
  // 火星（ジェゼロ・クレーターの中に着陸）
  const r = Math.hypot(x, z);
  const flat = smooth(0.04, 0.8, r);
  let h = -0.35 * (1 - smooth(18, 23, r)) + 0.75 * Math.exp(-Math.pow((r - 23) / 3.2, 2));
  h += 0.5 * (fbm(x / 40, 0.5, z / 40, 5, 21) - 0.5) * smooth(15, 40, r);
  h += 0.05 * flat * (fbm(x / 3, 1.5, z / 3, 4, 22) - 0.5);
  h += 0.0006 * (fbm(x / 0.008, 2.5, z / 0.008, 3, 23) - 0.5);
  for (const c of MARS_CRATERS) {
    const d = Math.hypot(x - c.x, z - c.z) / c.r;
    if (d > 1.6) continue;
    const depth = c.r * 0.2;
    if (d < 1) h -= depth * (1 - d * d);
    else h += depth * 0.25 * Math.sin(((d - 1) / 0.6) * Math.PI);
  }
  return h;
}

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
    return rawHeight(this.kind, x, z) - this.h0 - (x * x + z * z) / (2 * this.planetRadius);
  }
}

const PALETTE: Record<TerrainKind, { low: string; high: string; dark: string; rock: string }> = {
  venus: { low: '#4a3a2e', high: '#6c5846', dark: '#2e241c', rock: '#3a2e24' },
  mars: { low: '#a8552e', high: '#c87a4a', dark: '#5e3424', rock: '#8a5034' },
};

/** 地面のメッシュと岩をまとめたグループ */
export function buildTerrain(kind: TerrainKind, planetRadius: number, lowDetail: boolean): { group: Group; height: TerrainHeight } {
  const height = new TerrainHeight(kind, planetRadius);
  const rings = lowDetail ? 110 : 150;
  const segs = lowDetail ? 128 : 200;
  const r0 = 0.0004;
  const rMax = 700;
  const k = Math.pow(rMax / r0, 1 / (rings - 1));
  const count = 1 + rings * segs;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const pal = PALETTE[kind];
  const cLow = new Color(pal.low);
  const cHigh = new Color(pal.high);
  const cDark = new Color(pal.dark);
  const tmp = new Color();

  const put = (i: number, x: number, z: number) => {
    const y = height.at(x, z);
    pos.set([x, y, z], i * 3);
    const n = fbm(x / 1.5, 4.4, z / 1.5, 3, 31);
    const patch = fbm(x / 25, 5.5, z / 25, 3, 32);
    tmp.copy(cLow).lerp(cHigh, Math.min(1, Math.max(0, n * 1.4 - 0.2)));
    tmp.lerp(cDark, smooth(0.55, 0.75, patch) * 0.7);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  };

  put(0, 0, 0);
  for (let ri = 0; ri < rings; ri++) {
    const r = r0 * Math.pow(k, ri);
    for (let si = 0; si < segs; si++) {
      const a = (si / segs) * Math.PI * 2;
      put(1 + ri * segs + si, Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  const idx: number[] = [];
  for (let si = 0; si < segs; si++) idx.push(0, 1 + ((si + 1) % segs), 1 + si);
  for (let ri = 0; ri < rings - 1; ri++) {
    for (let si = 0; si < segs; si++) {
      const a = 1 + ri * segs + si;
      const b = 1 + ri * segs + ((si + 1) % segs);
      const c = 1 + (ri + 1) * segs + si;
      const d = 1 + (ri + 1) * segs + ((si + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ground = new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  ground.frustumCulled = false;

  const group = new Group();
  group.add(ground);

  // 着陸地点のまわりの岩（大きさ 10cm〜2m）
  const rockGeo = new DodecahedronGeometry(1, 1);
  const p = rockGeo.attributes.position;
  const rnd = mulberry32(kind === 'mars' ? 5 : 6);
  // 同じ頂点（面どうしで共有）には同じゆがみを与えて、すき間ができないようにする
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const s = 0.75 + 0.5 * fbm(x * 1.7 + 3, y * 1.7, z * 1.7, 2, 41);
    p.setXYZ(i, x * s, y * s * 0.65, z * s);
  }
  rockGeo.computeVertexNormals();
  const rockCount = lowDetail ? 160 : 300;
  const rocks = new InstancedMesh(
    rockGeo,
    new MeshStandardMaterial({ color: new Color(pal.rock), roughness: 1 }),
    rockCount,
  );
  const m = new Matrix4();
  const q = new Quaternion();
  const v = new Vector3();
  const sc = new Vector3();
  for (let i = 0; i < rockCount; i++) {
    const dist = 0.01 * Math.pow(0.5 / 0.01, rnd());
    const a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    // 小さな石が多く、大きな岩は少ない（5cm〜80cm）
    const size = 0.00005 * Math.pow(16, Math.pow(rnd(), 2.6)) * (kind === 'venus' ? 1.4 : 1);
    v.set(x, height.at(x, z) + size * 0.25, z);
    q.setFromAxisAngle(new Vector3(0, 1, 0), rnd() * Math.PI * 2);
    sc.set(size * (0.8 + rnd() * 0.6), size * (kind === 'venus' ? 0.45 : 0.8), size * (0.8 + rnd() * 0.6));
    m.compose(v, q, sc);
    rocks.setMatrixAt(i, m);
  }
  rocks.frustumCulled = false;
  group.add(rocks);
  return { group, height };
}
