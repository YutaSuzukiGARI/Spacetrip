/**
 * 小惑星リュウグウの 3D モデル（そろばん玉の形 ＋ 表面の大きな岩 ＋ 南極の大岩「オトヒメ」）。
 * 太陽系の画面と、着陸体験の両方で使う。単位は km、y が自転軸。
 */
import {
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, mulberry32 } from './noise';
import { ryuguRadius } from './ryuguShape';

/** でこぼこの岩の形（頂点を共有させて、なめらかな かげに する） */
export function boulderGeometry(seed: number, flat = 0.7): BufferGeometry {
  const base = new DodecahedronGeometry(1, 2);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const geo = mergeVertices(base);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const s = 0.7 + 0.5 * fbm(x * 1.3 + seed, y * 1.3, z * 1.3, 3, 41 + seed) + 0.08 * fbm(x * 5, y * 5 + seed, z * 5, 2, 43);
    p.setXYZ(i, x * s, y * s * flat, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * そろばん玉の形のメッシュ用ジオメトリ。
 * @param sink 地面をすこし下げる量 [km]（着陸地点の細かい地面と重ならないように）
 */
export function ryuguGeometry(widthSegs: number, heightSegs: number, sink = 0): BufferGeometry {
  const geo = new SphereGeometry(1, widthSegs, heightSegs);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const d = new Vector3();
  const t1 = new Vector3();
  const t2 = new Vector3();
  const q = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const e = 0.5 / widthSegs;
  const surface = (dir: Vector3, out: Vector3) => {
    q.copy(dir).normalize();
    return out.copy(q).multiplyScalar(ryuguRadius(q.x, q.y, q.z) - sink);
  };
  const p0 = new Vector3();
  const tmp = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    surface(d, p0);
    // 法線は となりの点との差から求める（つなぎ目でも なめらかに）
    t1.set(-d.z, 0, d.x);
    if (t1.lengthSq() < 1e-10) t1.set(1, 0, 0);
    t1.normalize();
    t2.crossVectors(d, t1);
    surface(tmp.copy(d).addScaledVector(t1, e), a);
    a.sub(surface(tmp.copy(d).addScaledVector(t1, -e), b));
    surface(tmp.copy(d).addScaledVector(t2, e), b);
    b.sub(surface(tmp.copy(d).addScaledVector(t2, -e), c));
    const n = tmp.crossVectors(b, a).normalize();
    if (n.dot(d) < 0) n.negate();
    pos.setXYZ(i, p0.x, p0.y, p0.z);
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 表面に ころがる 大きな岩（はば 4〜40 m）と、南極の大岩オトヒメ（長さ 160 m）。
 * @param avoidSite 着陸地点（+z）から この角度 [rad] 以内には置かない
 */
export function ryuguBoulders(count: number, avoidSite: number, sink = 0): { rocks: InstancedMesh; otohime: Mesh } {
  const rnd = mulberry32(2018);
  const mat = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0 });
  const rocks = new InstancedMesh(boulderGeometry(3), mat, count);
  const m = new Matrix4();
  const quat = new Quaternion();
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const dir = new Vector3();
  const v = new Vector3();
  const sc = new Vector3();
  const col = new Color();
  const cosAvoid = Math.cos(avoidSite);
  for (let i = 0; i < count; i++) {
    let tries = 0;
    do {
      const u = rnd() * 2 - 1;
      const t = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      dir.set(s * Math.cos(t), u, s * Math.sin(t));
    } while (dir.z > cosAvoid && ++tries < 20);
    const size = 0.002 + 0.018 * Math.pow(rnd(), 3.2);
    v.copy(dir).multiplyScalar(ryuguRadius(dir.x, dir.y, dir.z) - sink - size * 0.3);
    quat.setFromUnitVectors(up, dir).multiply(spin.setFromAxisAngle(up, rnd() * Math.PI * 2));
    sc.set(size * (0.8 + rnd() * 0.5), size * (0.6 + rnd() * 0.3), size * (0.8 + rnd() * 0.5));
    m.compose(v, quat, sc);
    rocks.setMatrixAt(i, m);
    // 黒い岩が多く、ときどき 明るい岩がある
    const k = rnd();
    rocks.setColorAt(i, col.setRGB(0.07, 0.067, 0.064).multiplyScalar(k > 0.92 ? 2 : 0.75 + k * 0.5));
  }
  rocks.frustumCulled = false;

  // オトヒメ（南極にある いちばん大きな岩）
  const oto = new Mesh(boulderGeometry(7, 0.55), new MeshStandardMaterial({ color: '#3a3836', roughness: 1, metalness: 0 }));
  dir.set(0.12, -1, 0.05).normalize();
  oto.position.copy(dir).multiplyScalar(ryuguRadius(dir.x, dir.y, dir.z) - sink - 0.006);
  oto.quaternion.setFromUnitVectors(up, dir).multiply(spin.setFromAxisAngle(up, 0.7));
  oto.scale.set(0.08, 0.04, 0.052);
  oto.frustumCulled = false;
  return { rocks, otohime: oto };
}

/** リュウグウのメッシュ（岩つき） */
export function buildRyugu(material: Material, widthSegs: number, heightSegs: number, opts: { sink?: number; boulders?: number; avoidSite?: number } = {}): Mesh {
  const sink = opts.sink ?? 0;
  const mesh = new Mesh(ryuguGeometry(widthSegs, heightSegs, sink), material);
  const { rocks, otohime } = ryuguBoulders(opts.boulders ?? 360, opts.avoidSite ?? 0, sink);
  mesh.add(rocks, otohime);
  return mesh;
}
