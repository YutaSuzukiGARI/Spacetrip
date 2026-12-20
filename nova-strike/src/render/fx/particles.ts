import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  Points,
  ShaderMaterial,
  type Blending,
} from 'three';

/**
 * CPU で動かすパーティクル（リングバッファ）。1 つの Points で描くのでドローコールは 1。
 * 色は「温度」で変わる：1 = 白熱 → 0.6 黄色 → 0.3 赤 → 0 消える（火の玉）。
 * kind 0 = 色そのまま（火花・光）、kind 1 = 温度で冷える（火）、kind 2 = 煙（通常合成側で使う）
 */
export interface SpawnOpts {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  sizeEnd?: number;
  r?: number;
  g?: number;
  b?: number;
  /** 1 秒あたりの速度の減り方 */
  drag?: number;
  kind?: 0 | 1 | 2;
  alpha?: number;
}

export class ParticleSystem {
  readonly points: Points;
  private readonly cap: number;
  private next = 0;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly base: Float32Array;
  private readonly drag: Float32Array;
  private readonly kind: Uint8Array;
  private readonly a0: Float32Array;
  private readonly material: ShaderMaterial;
  private alive = 0;

  constructor(capacity: number, blending: Blending = AdditiveBlending) {
    this.cap = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.s0 = new Float32Array(capacity);
    this.s1 = new Float32Array(capacity);
    this.base = new Float32Array(capacity * 3);
    this.drag = new Float32Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.a0 = new Float32Array(capacity);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 3));
    g.setAttribute('size', new BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new BufferAttribute(this.alpha, 1));
    const additive = blending === AdditiveBlending;
    this.material = new ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float alpha;
        attribute vec3 color;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // カメラの目の前の粒は薄くする（画面をふさぐ大きな玉にならないように）
          vAlpha = alpha * smoothstep(6.0, 30.0, -mv.z);
          gl_PointSize = vAlpha <= 0.0 ? 0.0 : clamp(size * uScale / max(-mv.z, 0.1), 0.0, 320.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: additive
        ? /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d) * 4.0;
          float a = exp(-r * 3.0) * vAlpha;
          gl_FragColor = vec4(vColor * a, a);
        }`
        : /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d) * 4.0;
          float a = smoothstep(1.0, 0.2, r) * vAlpha;
          gl_FragColor = vec4(vColor, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 1;
  }

  /** 画面の高さと視野角から、ワールドの大きさ → ピクセルの係数 */
  setScale(viewportHeight: number, fovDeg: number): void {
    this.material.uniforms.uScale.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  spawn(o: SpawnOpts): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const i3 = i * 3;
    this.pos[i3] = o.x;
    this.pos[i3 + 1] = o.y;
    this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx ?? 0;
    this.vel[i3 + 1] = o.vy ?? 0;
    this.vel[i3 + 2] = o.vz ?? 0;
    this.life[i] = this.maxLife[i] = o.life;
    this.s0[i] = o.size;
    this.s1[i] = o.sizeEnd ?? o.size;
    this.base[i3] = o.r ?? 1;
    this.base[i3 + 1] = o.g ?? 1;
    this.base[i3 + 2] = o.b ?? 1;
    this.drag[i] = o.drag ?? 0;
    this.kind[i] = o.kind ?? 0;
    this.a0[i] = o.alpha ?? 1;
    this.alive++;
  }

  update(dt: number): void {
    if (this.alive <= 0) return;
    let alive = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      alive++;
      const i3 = i * 3;
      const k = this.drag[i] > 0 ? Math.exp(-this.drag[i] * dt) : 1;
      this.vel[i3] *= k;
      this.vel[i3 + 1] *= k;
      this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i]; // 0 → 1
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      const kind = this.kind[i];
      if (kind === 1) {
        // 火：白 → 黄 → 橙 → 暗い赤
        const temp = 1 - t;
        const br = this.base[i3];
        this.col[i3] = br * Math.min(4, 0.6 + temp * 4);
        this.col[i3 + 1] = br * Math.max(0, temp * temp * 3.2 - 0.05);
        this.col[i3 + 2] = br * Math.max(0, temp * temp * temp * 2.4 - 0.2);
        this.alpha[i] = this.a0[i] * Math.min(1, (1 - t) * 1.6) * Math.min(1, t * 12 + 0.3);
      } else {
        this.col[i3] = this.base[i3];
        this.col[i3 + 1] = this.base[i3 + 1];
        this.col[i3 + 2] = this.base[i3 + 2];
        this.alpha[i] = this.a0[i] * (kind === 2 ? Math.min(1, t * 6) * (1 - t) : 1 - t * t);
      }
    }
    this.alive = alive;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.alpha.fill(0);
    this.alive = 0;
    this.points.geometry.attributes.alpha.needsUpdate = true;
  }

  get count(): number {
    return this.alive;
  }
}
