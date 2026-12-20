import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { clamp, damp, dampFactor } from '../core/mathx';

const _offset = new Vector3();
const _target = new Vector3();
const _fwd = new Vector3();
const _up = new Vector3();
const _sfwd = new Vector3();
const _shake = new Vector3();

/** なめらかな値ノイズ（揺れ用） */
function noise1(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const h = (n: number) => {
    const x = Math.sin((n + seed * 57.3) * 127.1) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/**
 * 追従カメラ。後ろ上からバネで追い、ブーストで視野角が広がって少し引く。
 * 揺れはトラウマ値方式（揺れ量 = trauma²、時間で減る）。
 */
export class ChaseCamera {
  readonly camera: PerspectiveCamera;
  trauma = 0;
  private readonly pos = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  /** カメラの向き。機体の向きを少し遅れて追う＝曲がると機体と照準がその方向へずれて「自分で動かしている」と感じられる */
  private readonly q = new Quaternion();
  private fov = 72;
  private time = 0;
  private initialized = false;
  baseFov = 72;

  constructor() {
    this.camera = new PerspectiveCamera(72, 1, 0.5, 30000);
  }

  addTrauma(v: number): void {
    this.trauma = clamp(this.trauma + v, 0, 1);
  }

  reset(): void {
    this.initialized = false;
    this.q.identity();
    this.trauma = 0;
  }

  /** shipLen：機体の長さ（大きい艦ほど遠くから） */
  update(dt: number, shipPos: Vector3, shipQuat: Quaternion, shipLen: number, boost: number, speedRatio: number, vel: Vector3): void {
    this.time += dt;
    if (!this.initialized) this.q.copy(shipQuat);
    this.q.slerp(shipQuat, dampFactor(4.5, dt));
    _fwd.set(0, 0, 1).applyQuaternion(this.q);
    _up.set(0, 1, 0).applyQuaternion(this.q);
    _sfwd.set(0, 0, 1).applyQuaternion(shipQuat);
    const back = shipLen * 1.05 + 9 + boost * 6;
    const height = shipLen * 0.24 + 3;
    _offset.copy(_fwd).multiplyScalar(-back).addScaledVector(_up, height);
    _target.copy(shipPos).add(_offset);
    // 速いほど少し遅れる（スピード感）
    _target.addScaledVector(vel, -0.012 * boost);
    if (!this.initialized) {
      this.pos.copy(_target);
      this.up.copy(_up);
      this.initialized = true;
    }
    this.pos.lerp(_target, dampFactor(14, dt));
    this.up.lerp(_up, dampFactor(5, dt)).normalize();

    const cam = this.camera;
    cam.position.copy(this.pos);
    cam.up.copy(this.up);
    // 注視点は「遅れた向き」の先。曲がっている方向とは逆へ少しずらし、機体を画面の曲がる側へ寄せる
    const far = shipLen * 2.2 + 30;
    _target.copy(shipPos).addScaledVector(_fwd, far).addScaledVector(_up, height * 0.45);
    _sfwd.sub(_fwd);
    _target.addScaledVector(_sfwd, -far * 0.45);
    cam.lookAt(_target);

    // 揺れ
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    const s = this.trauma * this.trauma;
    if (s > 1e-4) {
      const t = this.time * 28;
      _shake.set(noise1(t, 1), noise1(t, 2), 0).multiplyScalar(s * 2.2);
      cam.translateX(_shake.x);
      cam.translateY(_shake.y);
      cam.rotateZ(noise1(t, 3) * s * 0.05);
    }

    this.fov = damp(this.fov, this.baseFov + boost * 16 + speedRatio * 4, 4, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
