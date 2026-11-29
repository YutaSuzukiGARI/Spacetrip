import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Quaternion,
  Vector3,
} from 'three';
import { mulberry32 } from './noise';

const COUNT = 700;
const AHEAD = 600;
const BEHIND = 40;

/** 速度に応じて「光の筋」を流すワープ演出。カメラの子として使う */
export class WarpStreaks {
  readonly object: LineSegments<BufferGeometry, LineBasicMaterial>;
  private particles = new Float32Array(COUNT * 3);
  private positions: Float32Array;
  private colors: Float32Array;
  private rnd = mulberry32(7);
  private q = new Quaternion();
  private forward = new Vector3(0, 0, -1);
  intensity = 0;

  constructor() {
    for (let i = 0; i < COUNT; i++) this.respawn(i, true);
    this.positions = new Float32Array(COUNT * 6);
    this.colors = new Float32Array(COUNT * 6);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new BufferAttribute(this.colors, 3));
    this.object = new LineSegments(
      geo,
      new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
  }

  private respawn(i: number, anywhere: boolean): void {
    const a = this.rnd() * Math.PI * 2;
    const r = 6 + Math.pow(this.rnd(), 0.6) * 90;
    this.particles[i * 3] = Math.cos(a) * r;
    this.particles[i * 3 + 1] = Math.sin(a) * r;
    this.particles[i * 3 + 2] = anywhere ? -this.rnd() * AHEAD : -AHEAD + this.rnd() * 40;
  }

  /**
   * @param dt 実時間 [s]
   * @param velocityCam カメラ空間での速度 [km/s]
   */
  update(dt: number, velocityCam: Vector3): void {
    const speed = velocityCam.length();
    // 3,000 km/s あたりから見え始め、光速の 10 倍付近で最大
    const target = speed > 0 ? Math.min(1, Math.max(0, (Math.log10(speed) - 3.5) / 3)) : 0;
    this.intensity += (target - this.intensity) * (1 - Math.exp(-dt * 5));
    const w = this.intensity;
    this.object.visible = w > 0.01;
    if (!this.object.visible) return;

    // 粒子は局所 -Z 方向へ進む船に対して +Z へ流れる
    if (speed > 1e-6) {
      this.q.setFromUnitVectors(this.forward, velocityCam.clone().normalize());
      this.object.quaternion.slerp(this.q, 1 - Math.exp(-dt * 10));
    }
    const flow = (120 + 2400 * w * w) * dt;
    const len = 2 + 160 * w * w;
    const p = this.particles;
    for (let i = 0; i < COUNT; i++) {
      p[i * 3 + 2] += flow;
      if (p[i * 3 + 2] > BEHIND) this.respawn(i, false);
      const x = p[i * 3];
      const y = p[i * 3 + 1];
      const z = p[i * 3 + 2];
      const o = i * 6;
      this.positions[o] = x;
      this.positions[o + 1] = y;
      this.positions[o + 2] = z;
      this.positions[o + 3] = x;
      this.positions[o + 4] = y;
      this.positions[o + 5] = z - len;
      // 遠くの粒子ほど暗く
      const fadeIn = Math.min(1, (z + AHEAD) / 120);
      const b = w * fadeIn * 0.8;
      this.colors[o] = 0.75 * b;
      this.colors[o + 1] = 0.88 * b;
      this.colors[o + 2] = 1.0 * b;
      this.colors[o + 3] = 0;
      this.colors[o + 4] = 0;
      this.colors[o + 5] = 0;
    }
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.color.needsUpdate = true;
  }
}
