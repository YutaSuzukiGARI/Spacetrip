import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
  type Material,
} from 'three';
import { getFrame } from '../../data/frames';
import type { Loadout, PrimaryId, SecondaryId } from '../../data/types';
import { Builder, coneZ, cylZ, makeShipMaterials, plate, sphere, torusZ, wedge, type ShipMaterials } from './kit';

/** エンジンの炎（加算合成のシェーダー。uIntensity で伸び縮み） */
export function makeFlameMaterial(color: string | number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uIntensity: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFres;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFres = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFres;
      void main() {
        float along = 1.0 - vUv.y; // 1 = 根元, 0 = 先
        float flick = 0.85 + 0.15 * sin(uTime * 60.0 + vUv.x * 30.0);
        float a = pow(along, 1.6) * pow(vFres, 1.5) * flick;
        vec3 c = mix(uColor, vec3(1.0), pow(along, 4.0) * 0.45);
        gl_FragColor = vec4(c * a * uIntensity * 2.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

/** 機首 +Z、炎は -Z 方向へ伸びる長さ 1 の円すい */
const flameGeom = (() => {
  const g = new ConeGeometry(1, 1, 16, 1, true);
  g.rotateX(-Math.PI / 2); // 先端を -Z へ
  g.translate(0, 0, -0.5);
  return g;
})();

export interface EngineFx {
  flame: Mesh;
  radius: number;
}

export interface PlayerModel {
  /** 位置・向きを入れる外側 */
  root: Group;
  /** 傾き・回避ロールを入れる内側 */
  body: Group;
  engines: EngineFx[];
  flameMat: ShaderMaterial;
  materials: ShipMaterials;
  length: number;
}

type B = Builder;

function frameStormRay(b: B): void {
  // 胴体と機首
  b.add('hull', wedge(4.4, 2.6, 20, 0.55, 0.45), [0, 0, 1]);
  b.add('hull', coneZ(1.25, 6, 8), [0, -0.1, 13.5], [0, 0, Math.PI / 8]);
  b.add('dark', wedge(5.2, 1.4, 12, 0.3, 0, 0.1), [0, -1.4, -3]);
  b.add('glass', sphere(1, 12, 8), [0, 1.35, 5], [0, 0, 0], [1.1, 0.75, 3.2]);
  // 主翼（後退翼）と翼端のパイロン
  b.mirror('hull', plate([[1.8, 5], [9.8, 0.5], [9.8, -3.2], [1.8, -5]], 0.6), [0, -0.4, 0]);
  b.mirror('accent', plate([[2.2, 4.2], [9.6, 0.4], [9.6, -0.3], [2.2, 3.2]], 0.66), [0, -0.38, 0]);
  b.mirror('dark', wedge(1.2, 1.3, 8, 0.4, 0.3), [9.6, -0.4, -0.5]);
  // 尾翼
  b.mirror('hull', plate([[0, 0], [3.2, -2.6], [3.2, -4.2], [0, -3.6]], 0.4), [1.8, 1.4, -6.5], [0, 0, 1.2]);
  b.mirror('accent', wedge(0.3, 0.3, 14), [1.6, 1.32, -1]);
  // エンジン
  b.mirror('dark', cylZ(1.7, 1.4, 6.5, 12), [2.7, 0.3, -10.4]);
  b.mirror('trim', torusZ(1.55, 0.22, 16), [2.7, 0.3, -13.5]);
  b.mirror('engine', cylZ(1.2, 1.2, 0.2, 12), [2.7, 0.3, -13.6]);
}

function frameNovaLancer(b: B): void {
  // 背骨（砲身の土台）と艦体
  b.add('hull', wedge(7.2, 4.2, 20, 0.45, 0.35, 0.1), [0, 0.4, -7]);
  b.add('dark', wedge(3.2, 3, 30, 0.35, 0.2), [0, -0.6, 7]);
  b.mirror('hull', wedge(3.2, 3.4, 18, 0.6, 0.3, 0.15), [5, 0, -5], [0, 0.06, 0]);
  b.mirror('accent', wedge(3.3, 0.5, 15, 0.6, 0), [5, 1.7, -5.5], [0, 0.06, 0]);
  // 大きな安定翼
  b.mirror('hull', plate([[5, -6], [13, -11], [13, -15], [5, -16]], 0.7), [0, 0.6, 0], [0, 0, 0.12]);
  b.mirror('accent', plate([[11.8, -10.4], [13, -11], [13, -15], [11.8, -15.3]], 0.75), [0, 0.6, 0], [0, 0, 0.12]);
  // 艦橋
  b.add('hull', wedge(2.6, 1.8, 5, 0.3, 0.3), [0, 3.1, -3]);
  b.add('glass', wedge(2.2, 0.6, 1.6, 0.2, 0.2), [0, 3.3, -0.6]);
  // 4 連エンジン
  for (const [x, y, r] of [
    [3.6, 1.3, 1.8],
    [-3.6, 1.3, 1.8],
    [3.6, -2.1, 1.4],
    [-3.6, -2.1, 1.4],
  ]) {
    b.add('dark', cylZ(r * 1.1, r * 0.9, 5, 12), [x, y, -17]);
    b.add('trim', torusZ(r, 0.2, 16), [x, y, -19.4]);
    b.add('engine', cylZ(r * 0.75, r * 0.75, 0.2, 12), [x, y, -19.5]);
  }
}

function frameHoundEye(b: B): void {
  b.add('hull', wedge(6, 3, 24, 0.7, 0.5), [0, 0, 0]);
  b.add('hull', plate([[0, 11], [12.5, -11], [3, -13], [-3, -13], [-12.5, -11]], 0.8), [0, -0.6, 0]);
  b.mirror('accent', plate([[2.6, 6], [12.4, -10.6], [11.2, -10.9], [2, 4]], 0.85), [0, -0.58, 0]);
  b.add('dark', wedge(7.5, 1.4, 16, 0.4, 0.2), [0, -1.4, -2]);
  // ハウンドの「目」
  b.add('glass', sphere(1, 12, 8), [0, 1.3, 4], [0, 0, 0], [1.3, 0.8, 3]);
  b.add('glow', sphere(0.55, 10, 8), [0, 1.0, 9.6]);
  // 双尾翼
  b.mirror('hull', plate([[0, 0], [2.6, -3], [2.6, -5], [0, -4.4]], 0.4), [3.2, 1.2, -8], [0, 0, 1.0]);
  // エンジン
  b.add('dark', cylZ(2.6, 2.2, 6, 14), [0, 0.5, -12.6]);
  b.add('trim', torusZ(2.35, 0.25, 18), [0, 0.5, -15.6]);
  b.add('engine', cylZ(1.8, 1.8, 0.2, 14), [0, 0.5, -15.7]);
  b.mirror('dark', cylZ(1.3, 1.1, 4, 10), [4.6, 0, -12.6]);
  b.mirror('engine', cylZ(0.9, 0.9, 0.2, 10), [4.6, 0, -14.7]);
}

function frameBlazeFang(b: B): void {
  // 二股の牙
  b.mirror('hull', wedge(2.6, 2.4, 26, 0.85, 0.6), [3.3, -0.3, 2.5]);
  b.mirror('glow', wedge(0.25, 0.25, 20, 0.6, 0), [3.3, 0.95, 3]);
  b.mirror('dark', wedge(2.8, 1, 18, 0.7, 0.2), [3.3, -1.4, 0]);
  // 中央の操縦席
  b.add('hull', wedge(3.8, 2.8, 15, 0.5, 0.4), [0, 0.3, -5]);
  b.add('glass', sphere(1, 12, 8), [0, 1.7, -2], [0, 0, 0], [1, 0.7, 2.6]);
  // 接続翼と V 字の尾翼
  b.add('hull', plate([[-6.5, -1], [6.5, -1], [7.5, -9], [-7.5, -9]], 0.8), [0, -0.2, 0]);
  b.mirror('accent', plate([[0, 0], [3.4, -3], [3.4, -5.2], [0, -4.4]], 0.45), [5.8, 0.6, -6.5], [0, 0, 0.55]);
  b.mirror('hull', plate([[0, 0], [3.2, -3], [3.2, -5], [0, -4.4]], 0.4), [5.8, 0.6, -6.6], [0, 0, 0.55]);
  // エンジン
  b.add('dark', cylZ(2, 1.7, 5, 12), [0, 0.8, -12]);
  b.add('trim', torusZ(1.85, 0.22, 16), [0, 0.8, -14.5]);
  b.add('engine', cylZ(1.4, 1.4, 0.2, 12), [0, 0.8, -14.6]);
  b.mirror('dark', cylZ(1.6, 1.3, 4.5, 12), [3.9, 0, -11.4]);
  b.mirror('engine', cylZ(1.05, 1.05, 0.2, 12), [3.9, 0, -13.6]);
}

/** 主砲の形（取り付け位置ごとに置く） */
function primaryMesh(b: B, id: PrimaryId, at: readonly number[], beamAt: readonly number[], frameId: string): void {
  const [x, y, z] = at;
  switch (id) {
    case 'repeater':
      b.add('dark', wedge(1.5, 1.2, 4, 0.3, 0.3), [x, y, z - 2]);
      b.add('trim', cylZ(0.22, 0.22, 5, 8), [x + 0.35, y + 0.1, z + 1.8]);
      b.add('trim', cylZ(0.22, 0.22, 5, 8), [x - 0.35, y + 0.1, z + 1.8]);
      b.add('glow', torusZ(0.45, 0.1, 12), [x, y + 0.1, z + 3.9]);
      break;
    case 'scatter':
      b.add('dark', wedge(2, 1.6, 3.5, 0.2, 0.2), [x, y, z - 1.5]);
      for (const [dx, dy] of [
        [0.45, 0.3],
        [-0.45, 0.3],
        [0, -0.4],
      ])
        b.add('trim', cylZ(0.35, 0.3, 3, 8), [x + dx, y + dy, z + 1.2]);
      b.add('glow', wedge(1.6, 0.18, 2.6), [x, y + 0.85, z - 1.6]);
      break;
    case 'missile':
      b.add('dark', wedge(3, 2.4, 8, 0.15, 0.15), [x, y, z - 2]);
      for (let i = 0; i < 6; i++) {
        const dx = (i % 3) - 1;
        const dy = i < 3 ? 0.5 : -0.5;
        b.add('trim', cylZ(0.36, 0.36, 0.4, 8), [x + dx * 0.85, y + dy, z + 2.05]);
        b.add('glow', cylZ(0.2, 0.2, 0.3, 8), [x + dx * 0.85, y + dy, z + 2.1]);
      }
      b.add('accent', wedge(3.05, 0.35, 6), [x, y + 1.15, z - 2.5]);
      break;
    case 'beam': {
      // 中心線の太い砲身（ノヴァランサーは背骨そのものが砲身）
      const [bx, by, bz] = beamAt;
      const len = frameId === 'novalancer' ? 26 : 16;
      b.add('dark', cylZ(1.35, 1.1, len, 14), [bx, by, bz - len / 2]);
      for (let i = 0; i < 5; i++) b.add('glow', torusZ(1.4, 0.18, 16), [bx, by, bz - 1.5 - i * (len / 6)]);
      b.add('trim', cylZ(1.5, 1.25, 1.6, 14), [bx, by, bz - 0.6]);
      break;
    }
  }
}

function secondaryMesh(b: B, id: SecondaryId, at: readonly number[]): void {
  const [x, y, z] = at;
  switch (id) {
    case 'torpedo':
      b.add('dark', wedge(2.6, 1, 5, 0.3, 0.2), [x, y, z]);
      b.add('glow', cylZ(0.3, 0.3, 0.3, 8), [x + 0.6, y, z + 2.6]);
      b.add('glow', cylZ(0.3, 0.3, 0.3, 8), [x - 0.6, y, z + 2.6]);
      break;
    case 'emp':
      b.add('trim', torusZ(1.2, 0.2, 16), [x, y - 0.2, z], [Math.PI / 2, 0, 0]);
      b.add('glow', sphere(0.5, 10, 8), [x, y - 0.2, z]);
      break;
    case 'swarm':
      b.add('dark', wedge(3, 0.9, 3.5, 0.2, 0.1), [x, y, z]);
      for (let i = 0; i < 4; i++) b.add('glow', cylZ(0.16, 0.16, 0.2, 6), [x - 1.05 + i * 0.7, y, z + 1.8]);
      break;
  }
}

/** ロードアウトから戦艦の 3D モデルを作る（ハンガーとゲームで共通） */
export function buildPlayerShip(l: Loadout): PlayerModel {
  const frame = getFrame(l.frame);
  const b = new Builder();
  switch (l.frame) {
    case 'stormray':
      frameStormRay(b);
      break;
    case 'novalancer':
      frameNovaLancer(b);
      break;
    case 'houndeye':
      frameHoundEye(b);
      break;
    case 'blazefang':
      frameBlazeFang(b);
      break;
  }
  if (l.primary === 'beam') primaryMesh(b, 'beam', [0, 0, 0], frame.hardpoints.beam, l.frame);
  else for (const hp of frame.hardpoints.primary) primaryMesh(b, l.primary, hp, frame.hardpoints.beam, l.frame);
  secondaryMesh(b, l.secondary, frame.hardpoints.secondary[0]);
  // 装甲の違いが見えるように：重装甲は追加装甲板、軽量はフィン
  if (l.armor === 'heavy') {
    b.mirror('trim', wedge(1.2, frame.length * 0.08, frame.length * 0.35, 0.3, 0.2), [frame.radius * 0.38, 0, -frame.length * 0.08]);
  } else if (l.armor === 'light') {
    b.mirror('accent', plate([[0, 0], [1.6, -2], [1.6, -3], [0, -2.4]], 0.25), [frame.radius * 0.3, frame.length * 0.06, -frame.length * 0.32], [0, 0, 0.9]);
  }

  const materials = makeShipMaterials(l.paint.body, l.paint.accent, l.paint.glow, { scale: 0.6 });
  const body = b.build(materials as unknown as Record<string, Material>);
  const root = new Group();
  root.add(body);

  const flameMat = makeFlameMaterial(l.paint.glow);
  const engines: EngineFx[] = [];
  for (const e of frame.hardpoints.engines) {
    const flame = new Mesh(flameGeom, flameMat);
    flame.position.set(e.offset[0], e.offset[1], e.offset[2] - 0.1);
    flame.scale.set(e.radius * 0.8, e.radius * 0.8, e.radius * 4);
    flame.renderOrder = 2;
    body.add(flame);
    engines.push({ flame, radius: e.radius });
  }
  return { root, body, engines, flameMat, materials, length: frame.length };
}

/** エンジンの炎の長さ（throttle 0〜1、boost で大きく） */
export function setEngineThrottle(m: { engines: EngineFx[]; flameMat: ShaderMaterial }, throttle: number, boost: number, time: number): void {
  m.flameMat.uniforms.uIntensity.value = 0.7 + boost * 0.8;
  m.flameMat.uniforms.uTime.value = time;
  for (const e of m.engines) {
    const len = e.radius * (3 + throttle * 2 + boost * 9);
    e.flame.scale.set(e.radius * (0.75 + boost * 0.15), e.radius * (0.75 + boost * 0.15), len);
  }
}

export { flameGeom };
