import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
  type ShaderMaterial,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';

/**
 * 機体の形を手続きで作るための道具箱。
 * 部品（箱・くさび・円柱…）をマテリアルごとにまとめて 1 つのジオメトリに結合し、ドローコールを減らす。
 */

// ───────────── Canvas テクスチャ ─────────────

let panelTex: CanvasTexture | null = null;
/** 装甲パネルの模様（白地に継ぎ目。色はマテリアルの color でつける） */
export function panelTexture(): CanvasTexture {
  if (panelTex) return panelTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rng = new Rng(42);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, size, size);
  // 大小のパネル
  for (let i = 0; i < 140; i++) {
    const w = rng.pick([32, 64, 64, 96, 128]);
    const h = rng.pick([16, 32, 32, 64]);
    const x = Math.floor(rng.next() * (size / 16)) * 16;
    const y = Math.floor(rng.next() * (size / 16)) * 16;
    const v = 190 + Math.floor(rng.next() * 60);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(40,40,40,0.55)';
    g.lineWidth = 1.5;
    g.strokeRect(x + 0.5, y + 0.5, w, h);
  }
  // 細かいディテール
  for (let i = 0; i < 260; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    g.fillStyle = rng.next() < 0.5 ? 'rgba(60,60,60,0.5)' : 'rgba(255,255,255,0.45)';
    g.fillRect(x, y, 2 + rng.next() * 6, 2 + rng.next() * 3);
  }
  panelTex = new CanvasTexture(c);
  panelTex.userData.shared = true;
  panelTex.wrapS = panelTex.wrapT = RepeatWrapping;
  panelTex.colorSpace = SRGBColorSpace;
  panelTex.anisotropy = 4;
  return panelTex;
}

let windowTex: CanvasTexture | null = null;
/** 戦艦の窓の灯り（黒地に小さな光の列） */
export function windowTexture(): CanvasTexture {
  if (windowTex) return windowTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rng = new Rng(7);
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  for (let row = 0; row < size; row += 12) {
    if (rng.next() < 0.55) continue;
    let x = rng.next() * 40;
    while (x < size) {
      const len = 2 + Math.floor(rng.next() * 10);
      if (rng.next() < 0.6) {
        const v = 150 + Math.floor(rng.next() * 105);
        g.fillStyle = `rgb(${v},${Math.floor(v * 0.85)},${Math.floor(v * 0.6)})`;
        for (let k = 0; k < len; k++) g.fillRect(x + k * 4, row, 2, 2);
      }
      x += len * 4 + 8 + rng.next() * 40;
    }
  }
  windowTex = new CanvasTexture(c);
  windowTex.userData.shared = true;
  windowTex.wrapS = windowTex.wrapT = RepeatWrapping;
  windowTex.colorSpace = SRGBColorSpace;
  return windowTex;
}

let glowTex: CanvasTexture | null = null;
/** やわらかい光の玉（スプライト・閃光用） */
export function glowTexture(): CanvasTexture {
  if (glowTex) return glowTex;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  glowTex = new CanvasTexture(c);
  glowTex.userData.shared = true;
  return glowTex;
}

// ───────────── マテリアル ─────────────

export type MatKey = 'hull' | 'accent' | 'dark' | 'glass' | 'glow' | 'engine' | 'trim' | 'window';

export interface ShipMaterials {
  hull: MeshStandardMaterial;
  accent: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  trim: MeshStandardMaterial;
  window: MeshStandardMaterial;
  /** ブルームで光る（HDR） */
  glow: MeshBasicMaterial;
  engine: MeshBasicMaterial;
}

/** HDR の明るさを持った色（ブルームに乗る） */
export function hdr(hex: string | number, intensity: number): Color {
  return new Color(hex).multiplyScalar(intensity);
}

export function makeShipMaterials(body: string, accent: string, glow: string, opts: { scale?: number; hullDark?: boolean } = {}): ShipMaterials {
  const tex = panelTexture();
  const repeat = opts.scale ?? 1;
  const map = tex.clone();
  map.repeat.set(repeat, repeat);
  map.needsUpdate = true;
  const win = windowTexture().clone();
  win.repeat.set(repeat * 0.5, repeat * 0.5);
  win.needsUpdate = true;
  return {
    hull: new MeshStandardMaterial({ color: body, map, metalness: 0.55, roughness: 0.42, flatShading: true }),
    accent: new MeshStandardMaterial({
      color: accent,
      metalness: 0.35,
      roughness: 0.35,
      emissive: new Color(accent),
      emissiveIntensity: 0.35,
      flatShading: true,
    }),
    dark: new MeshStandardMaterial({ color: opts.hullDark ? '#15171c' : '#2b2f37', map, metalness: 0.7, roughness: 0.5, flatShading: true }),
    glass: new MeshStandardMaterial({ color: '#0b1420', metalness: 0.9, roughness: 0.08, emissive: new Color(glow), emissiveIntensity: 0.25 }),
    trim: new MeshStandardMaterial({ color: '#8a919c', metalness: 0.85, roughness: 0.3, flatShading: true }),
    window: new MeshStandardMaterial({
      color: body,
      map,
      metalness: 0.5,
      roughness: 0.45,
      emissive: new Color('#ffffff'),
      emissiveMap: win,
      emissiveIntensity: 2.2,
      flatShading: true,
    }),
    glow: new MeshBasicMaterial({ color: hdr(glow, 3.2), toneMapped: true }),
    engine: new MeshBasicMaterial({ color: hdr(glow, 2.2) }),
  };
}

// ───────────── ジオメトリ ─────────────

/**
 * くさび形の箱。taperX / taperY は機首側（+Z 端）での幅・高さの縮み（0 = 箱、1 = とがる）。
 * taperBack は後ろ側の縮み。
 */
export function wedge(w: number, h: number, d: number, taperX = 0, taperY = 0, taperBack = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d, 1, 1, 1).toNonIndexed();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z > 0) {
      pos.setX(i, pos.getX(i) * (1 - taperX));
      pos.setY(i, pos.getY(i) * (1 - taperY));
    } else if (taperBack > 0) {
      pos.setX(i, pos.getX(i) * (1 - taperBack));
      pos.setY(i, pos.getY(i) * (1 - taperBack));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Z 方向を向いた円柱（長さ len） */
export function cylZ(r1: number, r2: number, len: number, seg = 12): BufferGeometry {
  const g = new CylinderGeometry(r2, r1, len, seg, 1);
  g.rotateX(Math.PI / 2); // +Y → +Z（r2 が +Z 側）
  return g.toNonIndexed();
}

export function coneZ(r: number, len: number, seg = 12): BufferGeometry {
  const g = new ConeGeometry(r, len, seg, 1);
  g.rotateX(Math.PI / 2);
  return g.toNonIndexed();
}

export function sphere(r: number, w = 16, h = 10): BufferGeometry {
  return new SphereGeometry(r, w, h).toNonIndexed();
}

export function torusZ(r: number, tube: number, seg = 24): BufferGeometry {
  return new TorusGeometry(r, tube, 6, seg).toNonIndexed();
}

/** XZ 平面の多角形を厚さ t で押し出す（翼など） */
export function plate(points: Array<[number, number]>, t: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, z] of points.slice(1)) shape.lineTo(x, z);
  shape.closePath();
  const g = new ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // shape の (x, y) → (x, z)、押し出し方向 → y
  g.rotateX(Math.PI / 2);
  g.translate(0, t / 2, 0);
  return g.index ? g.toNonIndexed() : g;
}

// ───────────── ビルダー ─────────────

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _s = new Vector3();
const _p = new Vector3();

export class Builder {
  private parts = new Map<MatKey | string, BufferGeometry[]>();

  add(
    key: MatKey | string,
    geom: BufferGeometry,
    pos: readonly number[] = [0, 0, 0],
    rot: readonly number[] = [0, 0, 0],
    scale: readonly number[] = [1, 1, 1],
  ): this {
    _q.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q, _s.set(scale[0], scale[1], scale[2]));
    const g = (geom.index ? geom.toNonIndexed() : geom.clone()).applyMatrix4(_m);
    // 鏡像（行列式が負）では三角形の向きが裏返るので、頂点の順番を入れかえて戻す
    if (_m.determinant() < 0) flipWinding(g);
    // 結合のために属性をそろえる
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    }
    let list = this.parts.get(key);
    if (!list) this.parts.set(key, (list = []));
    list.push(g);
    return this;
  }

  /** 左右対称に置く（X を反転した鏡像も足す） */
  mirror(key: MatKey | string, geom: BufferGeometry, pos: readonly number[], rot: readonly number[] = [0, 0, 0], scale: readonly number[] = [1, 1, 1]): this {
    this.add(key, geom, pos, rot, scale);
    this.add(key, geom, [-pos[0], pos[1], pos[2]], [rot[0], -rot[1], -rot[2]], [-scale[0], scale[1], scale[2]]);
    return this;
  }

  build(materials: Record<string, Material>): Group {
    const group = new Group();
    for (const [key, list] of this.parts) {
      const mat = materials[key];
      if (!mat || !list.length) continue;
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, mat);
      mesh.name = String(key);
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return group;
  }
}

function flipWinding(g: BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name];
    const n = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i + 2 < a.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const i1 = (i + 1) * n + k;
        const i2 = (i + 2) * n + k;
        const t = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = t;
      }
    }
    a.needsUpdate = true;
  }
}

/** Group 以下のジオメトリを全部破棄 */
export function disposeTree(obj: Group | Mesh): void {
  obj.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) m.geometry.dispose();
  });
}

function disposeTextureProps(holder: Record<string, unknown>): void {
  for (const v of Object.values(holder)) {
    const t = (v && typeof v === 'object' && 'value' in (v as object) ? (v as { value: unknown }).value : v) as Texture | null;
    if (t && (t as Texture).isTexture && !t.userData.shared) t.dispose();
  }
}

/**
 * 3D オブジェクト以下を GPU から解放する（ジオメトリ・マテリアル・テクスチャ）。
 * userData.shared が付いた共有のマテリアル・テクスチャは残す。
 */
export function disposeObject(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as Material[];
    for (const mat of mats) {
      if (mat.userData.shared) continue;
      disposeTextureProps(mat as unknown as Record<string, unknown>);
      const uniforms = (mat as ShaderMaterial).uniforms;
      if (uniforms) disposeTextureProps(uniforms as unknown as Record<string, unknown>);
      mat.dispose();
    }
  });
}
