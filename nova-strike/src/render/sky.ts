import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  AmbientLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import type { StageDef } from '../data/missions';
import { Rng } from '../core/rng';
import { disposeObject, glowTexture } from './models/kit';

const SKY_R = 900000;

function nebulaMaterial(colors: [string, string, string]): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uC1: { value: new Color(colors[0]) },
      uC2: { value: new Color(colors[1]) },
      uC3: { value: new Color(colors[2]) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uC1;
      uniform vec3 uC2;
      uniform vec3 uC3;
      varying vec3 vDir;
      // 3D 値ノイズ
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir);
        // 天の川のような帯
        float band = exp(-pow(dot(d, normalize(vec3(0.25, 1.0, 0.15))) * 2.6, 2.0));
        float n1 = fbm(d * 2.2 + vec3(1.7, 0.3, 2.1));
        float n2 = fbm(d * 4.5 + vec3(n1 * 1.8));
        float dens = smoothstep(0.35, 0.85, n2) * (0.35 + band * 0.9);
        vec3 col = mix(uC1, uC2, smoothstep(0.3, 0.75, n1));
        col = mix(col, uC3, smoothstep(0.55, 0.9, fbm(d * 3.1 + 5.0)) * 0.8);
        vec3 c = col * dens * 0.55;
        // 暗い塵の筋
        c *= 1.0 - smoothstep(0.55, 0.8, fbm(d * 7.0 + 11.0)) * 0.6 * band;
        c += vec3(0.008, 0.01, 0.025);
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: BackSide,
    depthWrite: false,
  });
}

function stars(count: number): Points {
  const rng = new Rng(99);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    v.set(rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1).normalize().multiplyScalar(SKY_R * 0.9);
    pos.set([v.x, v.y, v.z], i * 3);
    const t = rng.next();
    const c = t < 0.15 ? [1, 0.75, 0.6] : t < 0.4 ? [0.75, 0.85, 1] : [1, 1, 1];
    const b = 0.5 + rng.next() * rng.next() * 3.5;
    col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
    size[i] = 1 + rng.next() * rng.next() * 3.5;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('size', new BufferAttribute(size, 1));
  const mat = new ShaderMaterial({
    uniforms: { uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute vec3 color;
      uniform float uPx;
      varying vec3 vColor;
      void main() {
        vColor = color;
        gl_PointSize = size * uPx;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = exp(-dot(d, d) * 16.0);
        gl_FragColor = vec4(vColor * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const p = new Points(g, mat);
  p.frustumCulled = false;
  return p;
}

function atmosphere(color: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uSun: { value: new Vector3(1, 0, 0) } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWN;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vWN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSun;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWN;
      void main() {
        float rim = pow(1.0 - abs(dot(vN, vV)), 3.0);
        float lit = clamp(dot(vWN, uSun) * 0.8 + 0.35, 0.0, 1.0);
        float a = rim * lit;
        gl_FragColor = vec4(uColor * a * 1.6, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: BackSide,
  });
}

/**
 * 遠景（星雲・星・惑星・太陽）。メインのシーンとは別のシーンとカメラで先に描く
 * （惑星は何十 km も先なので、近くの戦艦と同じ深度バッファだと精度が足りない）。
 */
export class Sky {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 200, SKY_R * 2);
  readonly sunDir: Vector3;
  readonly sunColor: Color;
  readonly ambient: Color;
  private starPoints: Points;
  private planet: Mesh | null = null;
  private nebula: Mesh;

  constructor(stage: StageDef, loader = new TextureLoader()) {
    this.sunDir = new Vector3(...stage.sunDirection).normalize();
    this.sunColor = new Color(stage.sunColor);
    this.ambient = new Color(stage.ambient);
    this.nebula = new Mesh(new SphereGeometry(SKY_R, 48, 24), nebulaMaterial(stage.nebula));
    this.nebula.frustumCulled = false;
    this.scene.add(this.nebula);
    this.starPoints = stars(5000);
    this.scene.add(this.starPoints);

    const sun = new DirectionalLight(this.sunColor, 3.2);
    sun.position.copy(this.sunDir);
    this.scene.add(sun, new AmbientLight(this.ambient, 0.25));

    const load = (file: string): Texture => {
      const t = loader.load(`${import.meta.env.BASE_URL}textures/${file}`);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };

    const p = stage.planet;
    this.planet = new Mesh(new SphereGeometry(p.radius, 96, 48), new MeshStandardMaterial({ map: load(p.texture), roughness: 0.9, metalness: 0 }));
    this.planet.position.set(...p.position);
    this.planet.rotation.set(p.tilt, 0.6, 0);
    this.scene.add(this.planet);
    const atm = new Mesh(new SphereGeometry(p.radius * 1.035, 64, 32), atmosphere(p.atmosphere));
    (atm.material as ShaderMaterial).uniforms.uSun.value.copy(this.sunDir);
    atm.position.copy(this.planet.position);
    this.scene.add(atm);
    for (const m of stage.moons) {
      const moon = new Mesh(new SphereGeometry(m.radius, 48, 24), new MeshStandardMaterial({ map: load(m.texture), roughness: 1 }));
      moon.position.set(...m.position);
      this.scene.add(moon);
    }
    // 太陽（遠くの明るい光）
    const sunSprite = new Sprite(new SpriteMaterial({ map: glowTexture(), color: new Color(this.sunColor).multiplyScalar(6), blending: AdditiveBlending, depthWrite: false }));
    sunSprite.position.copy(this.sunDir).multiplyScalar(SKY_R * 0.8);
    sunSprite.scale.setScalar(SKY_R * 0.08);
    this.scene.add(sunSprite);
    const halo = new Sprite(new SpriteMaterial({ map: glowTexture(), color: new Color(this.sunColor).multiplyScalar(0.6), blending: AdditiveBlending, depthWrite: false }));
    halo.position.copy(sunSprite.position);
    halo.scale.setScalar(SKY_R * 0.5);
    this.scene.add(halo);
  }

  /** メインカメラに合わせる（位置も同じ：近くの惑星は動くと少しずれて見える＝スピード感） */
  sync(main: PerspectiveCamera, pixelRatio: number): void {
    this.camera.position.copy(main.position);
    this.camera.quaternion.copy(main.quaternion);
    this.camera.fov = main.fov;
    this.camera.aspect = main.aspect;
    this.camera.updateProjectionMatrix();
    this.nebula.position.copy(main.position);
    this.starPoints.position.copy(main.position);
    (this.starPoints.material as ShaderMaterial).uniforms.uPx.value = pixelRatio;
    if (this.planet) this.planet.rotation.y += 0.00002;
  }

  /** 星雲だけを映した環境マップ（金属の船体に星雲の色が映り込む） */
  makeEnvironment(renderer: WebGLRenderer): Texture {
    const s = new Scene();
    s.add(new Mesh(this.nebula.geometry, this.nebula.material));
    // 太陽の方向に明るいところをつくる
    const glow = new Mesh(new SphereGeometry(SKY_R * 0.12, 16, 8), new MeshStandardMaterial({ emissive: this.sunColor, emissiveIntensity: 8, color: 0 }));
    glow.position.copy(this.sunDir).multiplyScalar(SKY_R * 0.7);
    s.add(glow);
    const pm = new PMREMGenerator(renderer);
    const rt = pm.fromScene(s, 0, 1000, SKY_R * 2);
    pm.dispose();
    glow.geometry.dispose();
    (glow.material as MeshStandardMaterial).dispose();
    this.envTarget?.dispose();
    this.envTarget = rt;
    return rt.texture;
  }

  private envTarget: WebGLRenderTarget | null = null;

  dispose(): void {
    disposeObject(this.scene);
    this.envTarget?.dispose();
    this.envTarget = null;
  }

}
