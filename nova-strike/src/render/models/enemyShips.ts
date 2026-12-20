import {
  AdditiveBlending,
  Color,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { ENEMIES, type CapitalLayout, type SubsystemDef } from '../../data/enemies';
import type { EnemyKind } from '../../data/types';
import { lookRotation } from '../../core/mathx';
import { Rng } from '../../core/rng';
import { Builder, cylZ, hdr, makeShipMaterials, plate, sphere, torusZ, wedge, type ShipMaterials } from './kit';
import { flameGeom, makeFlameMaterial, type EngineFx } from './playerShips';

export interface SubView {
  def: SubsystemDef;
  group: Group;
  alive: Object3D;
  dead: Object3D;
  /** 砲塔の砲身（向きを変える） */
  pivot: Object3D | null;
  /** 動力炉のふた */
  hatch: Object3D[] | null;
}

export interface EnemyModel {
  root: Group;
  body: Group;
  engines: EngineFx[];
  flameMat: ShaderMaterial;
  subs: SubView[];
  /** ボスの前半分・後ろ半分（撃破時に割れる） */
  halves: { front: Group; rear: Group } | null;
  shield: Mesh | null;
  /** 被弾で白く光らせる（小型機のみ個別マテリアル） */
  flashMats: Array<{ mat: { emissive: Color; emissiveIntensity: number }; base: number }>;
}

const VOID_BODY = '#4a505c';
const VOID_ACCENT = '#b3122a';
const VOID_GLOW = '#ff3040';

/** 敵のマテリアルは全艦で共有（作戦をやり直しても作り直さない） */
function markShared(m: ShipMaterials): ShipMaterials {
  for (const mat of Object.values(m)) {
    mat.userData.shared = true;
    const map = (mat as { map?: { userData: Record<string, unknown> } | null }).map;
    if (map) map.userData.shared = true;
  }
  return m;
}

let sharedMats: ShipMaterials | null = null;
function voidMats(): ShipMaterials {
  return (sharedMats ??= markShared(makeShipMaterials(VOID_BODY, VOID_ACCENT, VOID_GLOW, { scale: 1, hullDark: true })));
}

let capitalMats: ShipMaterials | null = null;
function capMats(): ShipMaterials {
  return (capitalMats ??= markShared(makeShipMaterials('#5a606c', VOID_ACCENT, VOID_GLOW, { scale: 0.08, hullDark: true })));
}

/** 弱点（シールド発生装置）は青白く光らせて目立たせる */
const weakGlow = new MeshBasicMaterial({ color: hdr('#7fe0ff', 4) });
const coreGlow = new MeshBasicMaterial({ color: hdr('#ff2a20', 6) });
const hangarGlow = new MeshBasicMaterial({ color: hdr('#ff8a2a', 3) });
const charred = new MeshBasicMaterial({ color: '#120d0c' });

function finish(b: Builder, mats: ShipMaterials, extra: Record<string, Material> = {}): Group {
  return b.build({ ...(mats as unknown as Record<string, Material>), weak: weakGlow, core: coreGlow, hangar: hangarGlow, charred, ...extra });
}

function addEngines(body: Group, list: Array<{ offset: readonly number[]; radius: number }>, flameMat: ShaderMaterial, lenMul: number): EngineFx[] {
  return list.map((e) => {
    const flame = new Mesh(flameGeom, flameMat);
    flame.position.set(e.offset[0], e.offset[1], e.offset[2]);
    flame.scale.set(e.radius * 0.8, e.radius * 0.8, e.radius * lenMul);
    body.add(flame);
    return { flame, radius: e.radius };
  });
}

function fighter(): EnemyModel {
  const b = new Builder();
  b.add('hull', sphere(1, 12, 8), [0, 0, 0], [0, 0, 0], [1.4, 1.15, 3]);
  b.add('glow', sphere(0.45, 10, 6), [0, 0.25, 2.6]);
  // 下に曲がった刃の翼（矢じりのような形）
  b.mirror('dark', plate([[0.8, 2.2], [6.8, -3.2], [6.2, -4.6], [0.8, -2]], 0.35), [0, 0, 0], [0, 0, -0.32]);
  b.mirror('accent', plate([[2.2, 0.6], [6.4, -3.1], [6.1, -3.7], [2.2, 0]], 0.4), [0, 0.02, 0], [0, 0, -0.32]);
  b.mirror('trim', cylZ(0.22, 0.22, 3, 6), [5.4, -2.2, -1.6]);
  b.add('dark', cylZ(1, 0.8, 2.4, 10), [0, 0, -3.4]);
  const mats = voidMats();
  const hull = mats.hull.clone();
  const body = finish(b, mats, { hull });
  const flameMat = makeFlameMaterial(VOID_GLOW);
  const engines = addEngines(body, [{ offset: [0, 0, -4.6], radius: 0.8 }], flameMat, 4);
  const root = new Group();
  root.add(body);
  return { root, body, engines, flameMat, subs: [], halves: null, shield: null, flashMats: [{ mat: hull, base: 0 }] };
}

function gunboat(): EnemyModel {
  const b = new Builder();
  b.add('hull', wedge(8, 6, 26, 0.3, 0.3), [0, 0, -2]);
  b.add('dark', wedge(24, 4, 7, 0.1, 0.2), [0, 0.5, 11]);
  b.mirror('accent', wedge(3, 4.2, 7.2, 0.2, 0.2), [10.5, 0.5, 11]);
  b.add('window', wedge(6, 3, 10, 0.2, 0.2), [0, 4, -3]);
  b.add('trim', cylZ(2.2, 2.2, 1.6, 12), [0, 5.8, 4], [Math.PI / 2, 0, 0]);
  b.add('dark', cylZ(0.4, 0.4, 7, 8), [0.8, 6.4, 7.5]);
  b.add('dark', cylZ(0.4, 0.4, 7, 8), [-0.8, 6.4, 7.5]);
  b.add('dark', wedge(12, 7, 6), [0, 0, -16]);
  b.mirror('glow', wedge(0.4, 5, 8), [4.2, 0, -2]);
  const mats = voidMats();
  const hull = mats.hull.clone();
  const body = finish(b, mats, { hull, glow: new MeshBasicMaterial({ color: hdr('#ff8a2a', 3) }) });
  const flameMat = makeFlameMaterial('#ff7a2a');
  const engines = addEngines(
    body,
    [
      { offset: [3.2, 0, -19.2], radius: 2 },
      { offset: [-3.2, 0, -19.2], radius: 2 },
    ],
    flameMat,
    4,
  );
  const root = new Group();
  root.add(body);
  return { root, body, engines, flameMat, subs: [], halves: null, shield: null, flashMats: [{ mat: hull, base: 0 }] };
}

function missile(): EnemyModel {
  const b = new Builder();
  b.add('trim', cylZ(0.6, 0.6, 4, 8), [0, 0, 0]);
  b.add('glow', sphere(0.7, 8, 6), [0, 0, 2.2]);
  b.mirror('dark', plate([[0.4, -0.8], [1.6, -2], [0.4, -2]], 0.15), [0, 0, 0]);
  const mats = voidMats();
  const body = finish(b, mats);
  const flameMat = makeFlameMaterial('#ff9a4a');
  const engines = addEngines(body, [{ offset: [0, 0, -2], radius: 0.6 }], flameMat, 6);
  const root = new Group();
  root.add(body);
  return { root, body, engines, flameMat, subs: [], halves: null, shield: null, flashMats: [] };
}

const _v = new Vector3();
const _up = new Vector3();
const _qInv = new Quaternion();

/** 部位（砲塔など）のメッシュ */
function buildSub(def: SubsystemDef, mats: ShipMaterials): SubView {
  const group = new Group();
  group.position.set(def.offset[0], def.offset[1], def.offset[2]);
  const r = def.radius;
  // 外向き（上下を強めに）に向ける
  const normal = new Vector3(def.offset[0], def.offset[1] * 1.6, def.offset[2] * 0.15).normalize();
  lookRotation(normal, Math.abs(normal.y) > 0.9 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0), group.quaternion);
  // ここから group のローカル +Z が外向き
  const alive = new Group();
  const dead = new Group();
  let pivot: Object3D | null = null;
  let hatch: Object3D[] | null = null;
  const b = new Builder();
  const mat = { ...(mats as unknown as Record<string, Material>), weak: weakGlow, core: coreGlow, hangar: hangarGlow, charred };
  switch (def.type) {
    case 'turret': {
      b.add('trim', cylZ(r * 0.95, r * 1.1, r * 0.7, 12), [0, 0, r * 0.2]);
      b.add('dark', sphere(r * 0.7, 10, 6), [0, 0, r * 0.6], [0, 0, 0], [1, 1, 0.7]);
      alive.add(b.build(mat));
      const p = new Group();
      p.position.set(0, 0, r * 0.75);
      const bb = new Builder();
      bb.add('dark', wedge(r * 1.1, r * 0.7, r * 1.2), [0, 0, 0]);
      bb.add('trim', cylZ(r * 0.14, r * 0.14, r * 2.4, 8), [r * 0.28, 0, r * 1.5]);
      bb.add('trim', cylZ(r * 0.14, r * 0.14, r * 2.4, 8), [-r * 0.28, 0, r * 1.5]);
      bb.add('glow', torusZ(r * 0.17, r * 0.05, 8), [r * 0.28, 0, r * 2.7]);
      bb.add('glow', torusZ(r * 0.17, r * 0.05, 8), [-r * 0.28, 0, r * 2.7]);
      p.add(bb.build(mat));
      alive.add(p);
      pivot = p;
      break;
    }
    case 'generator':
      b.add('trim', cylZ(r * 0.8, r * 1.1, r * 0.8, 16), [0, 0, 0]);
      b.add('weak', sphere(r * 0.85, 20, 12), [0, 0, r * 0.55]);
      b.add('trim', torusZ(r * 1.05, r * 0.09, 28), [0, 0, r * 0.55]);
      alive.add(b.build(mat));
      break;
    case 'hangar':
      b.add('dark', wedge(r * 2.6, r * 1.6, r * 0.6), [0, 0, 0]);
      b.add('hangar', wedge(r * 2.1, r * 1.1, r * 0.2), [0, 0, r * 0.32]);
      alive.add(b.build(mat));
      break;
    case 'cannon': {
      b.add('trim', cylZ(r * 1.2, r * 1.4, r * 0.8, 16), [0, 0, 0]);
      alive.add(b.build(mat));
      const p = new Group();
      p.position.set(0, 0, r * 0.7);
      const bb = new Builder();
      bb.add('dark', wedge(r * 1.6, r * 1.1, r * 2), [0, 0, 0]);
      bb.add('dark', cylZ(r * 0.5, r * 0.38, r * 5, 14), [0, 0, r * 3]);
      for (let i = 0; i < 4; i++) bb.add('glow', torusZ(r * 0.52, r * 0.07, 14), [0, 0, r * (1.5 + i * 1.0)]);
      bb.add('core', sphere(r * 0.3, 10, 8), [0, 0, r * 5.5]);
      p.add(bb.build(mat));
      alive.add(p);
      pivot = p;
      break;
    }
    case 'core': {
      b.add('dark', torusZ(r * 1.2, r * 0.25, 20), [0, 0, 0]);
      b.add('core', sphere(r * 0.9, 18, 12), [0, 0, 0]);
      alive.add(b.build(mat));
      // 閉じたふた（フェーズ 3 で開く）
      hatch = [];
      for (const side of [1, -1]) {
        const hb = new Builder();
        hb.add('dark', wedge(r * 1.3, r * 2.6, r * 0.5), [side * r * 0.65, 0, r * 0.9]);
        const h = hb.build(mat);
        alive.add(h);
        hatch.push(h);
      }
      break;
    }
  }
  const db = new Builder();
  db.add('charred', wedge(r * 1.4, r * 1.4, r * 0.5, 0.3, 0.3), [0, 0, 0]);
  db.add('dark', wedge(r * 0.5, r * 0.3, r * 0.9), [r * 0.2, 0, r * 0.3], [0.4, 0.3, 0]);
  dead.add(db.build(mat));
  dead.visible = false;
  group.add(alive, dead);
  return { def, group, alive, dead, pivot, hatch };
}

function shieldMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color('#5fd0ff') }, uFlash: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFlash;
      uniform float uTime;
      uniform float uFade;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        float f = 1.0 - abs(dot(vN, vV));
        float rim = pow(f, 3.0);
        // 六角形っぽいエネルギーの縞
        float bands = 0.5 + 0.5 * sin(vP.y * 40.0 + uTime * 3.0) * sin(vP.x * 37.0 - uTime * 2.0) * sin(vP.z * 23.0);
        float a = (rim * 0.55 + bands * 0.06 + uFlash * (0.25 + rim)) * uFade;
        gl_FragColor = vec4(uColor * a * 2.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: FrontSide,
  });
}

/** 戦艦（フリゲート・ボス）：船体ブロック＋ディテール＋部位 */
function capital(kind: 'frigate' | 'dreadnought', layout: CapitalLayout): EnemyModel {
  const mats = capMats();
  const rng = new Rng(kind === 'frigate' ? 3 : 11);
  const split = kind === 'dreadnought' ? -150 : Infinity;
  const front = new Builder();
  const rear = new Builder();
  const pick = (z: number) => (z >= split ? front : rear);
  const style: Record<string, string> = { hull: 'hull', dark: 'dark', deck: 'window', engine: 'dark', tower: 'window' };
  for (const blk of layout.blocks) {
    const [x, y, z] = blk.c;
    const [w, h, d] = blk.s;
    const taper = blk.taper ?? 0;
    const b = pick(z);
    b.add(style[blk.style ?? 'hull'], wedge(w, h, d, taper, taper * 0.4), blk.c);
    // 側面の赤い光の筋（トレンチ）
    if (d > 60 && (blk.style === 'hull' || blk.style === 'dark')) {
      for (const side of [1, -1]) b.add('glow', wedge(0.6, h * 0.08, d * 0.8, taper * 0.5), [x + side * (w / 2) * (1 - taper * 0.3), y - h * 0.15, z - d * 0.05]);
    }
    // 上面のディテール（でこぼこ）
    if (w > 20 && d > 40) {
      const n = Math.min(kind === 'frigate' ? 10 : 34, Math.floor((w * d) / (kind === 'frigate' ? 300 : 3000)));
      for (let i = 0; i < n; i++) {
        const gx = x + (rng.next() - 0.5) * w * (0.8 - taper * 0.5);
        const gz = z + (rng.next() - 0.6) * d * 0.85;
        const gw = 2 + rng.next() * w * 0.15;
        const gd = 2 + rng.next() * d * 0.08;
        const gh = 1 + rng.next() * h * 0.18;
        pick(gz).add(rng.next() < 0.5 ? 'trim' : 'dark', wedge(gw, gh, gd), [gx, y + h / 2 + gh / 2, gz]);
      }
    }
    // 機関部の排気口
    if (blk.style === 'engine') b.add('glow', wedge(w * 0.8, h * 0.08, 1), [x, y - h * 0.3, z - d / 2 - 0.2]);
  }
  const frontGroup = finish(front, mats);
  const rearGroup = finish(rear, mats);
  const body = new Group();
  body.add(frontGroup, rearGroup);

  const subs: SubView[] = [];
  for (const def of layout.subsystems) {
    const sv = buildSub(def, mats);
    (def.offset[2] >= split ? frontGroup : rearGroup).add(sv.group);
    subs.push(sv);
  }

  const flameMat = makeFlameMaterial(VOID_GLOW);
  const engines = addEngines(rearGroup, layout.engines, flameMat, kind === 'frigate' ? 3 : 2.5);

  let shield: Mesh | null = null;
  if (layout.shieldRadii) {
    shield = new Mesh(new SphereGeometry(1, 48, 32), shieldMaterial());
    shield.scale.set(...layout.shieldRadii);
    shield.position.set(0, 20, 0);
    shield.renderOrder = 5;
    body.add(shield);
  }

  const root = new Group();
  root.add(body);
  return { root, body, engines, flameMat, subs, halves: kind === 'dreadnought' ? { front: frontGroup, rear: rearGroup } : null, shield, flashMats: [] };
}

/** 敵のモデルを作る（戦艦はジオメトリが大きいので種類ごとに作り直す） */
export function buildEnemy(kind: EnemyKind): EnemyModel {
  switch (kind) {
    case 'fighter':
      return fighter();
    case 'gunboat':
      return gunboat();
    case 'missile':
      return missile();
    case 'frigate':
    case 'dreadnought':
      return capital(kind, ENEMIES[kind].layout!);
  }
}

/** 砲塔の向きを sim の aim（船体ローカル）に合わせる */
export function aimPivot(sv: SubView, aimLocal: Vector3): void {
  if (!sv.pivot) return;
  // aim を部位グループのローカルへ
  _v.copy(aimLocal).applyQuaternion(_qInv.copy(sv.group.quaternion).invert());
  if (_v.z < 0.05) _v.z = 0.05; // 船体の内側は向かない
  lookRotation(_v.normalize(), _up.set(0, 1, 0), sv.pivot.quaternion);
}
