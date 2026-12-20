import { AdditiveBlending, BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three';

const _v = new Vector3();

/**
 * 宇宙のちり。カメラのまわりの箱の中で循環させ、速度に比例して伸ばす＝スピード線。
 * 止まっていると点、ブーストすると長い光の筋になる。
 */
export class SpaceDust {
  readonly lines: LineSegments;
  private readonly n: number;
  private readonly base: Float32Array;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly box = 700;

  constructor(count = 600) {
    this.n = count;
    this.base = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) this.base[i] = Math.random() * this.box;
    this.pos = new Float32Array(count * 6);
    this.col = new Float32Array(count * 6);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 3));
    this.lines = new LineSegments(
      g,
      new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }),
    );
    this.lines.frustumCulled = false;
  }

  /** stretch は速度ベクトルに掛ける秒数（ブースト時に長く） */
  update(cam: Vector3, vel: Vector3, stretch: number, brightness: number): void {
    const B = this.box;
    const half = B / 2;
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;
      // カメラ位置を基準に箱の中へ折り返す
      const x = ((((this.base[i3] - cam.x) % B) + B) % B) - half + cam.x;
      const y = ((((this.base[i3 + 1] - cam.y) % B) + B) % B) - half + cam.y;
      const z = ((((this.base[i3 + 2] - cam.z) % B) + B) % B) - half + cam.z;
      const o = i * 6;
      this.pos[o] = x;
      this.pos[o + 1] = y;
      this.pos[o + 2] = z;
      this.pos[o + 3] = x - vel.x * stretch;
      this.pos[o + 4] = y - vel.y * stretch;
      this.pos[o + 5] = z - vel.z * stretch;
      // 遠いちりは暗く（箱の境目でパッと消えないように）
      _v.set(x - cam.x, y - cam.y, z - cam.z);
      const fade = Math.max(0, 1 - _v.length() / half) * brightness;
      this.col[o] = 0.7 * fade;
      this.col[o + 1] = 0.85 * fade;
      this.col[o + 2] = 1.2 * fade;
      this.col[o + 3] = 0;
      this.col[o + 4] = 0;
      this.col[o + 5] = 0;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lines.geometry.attributes.color.needsUpdate = true;
  }
}
