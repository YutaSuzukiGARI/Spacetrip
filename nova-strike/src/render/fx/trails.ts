import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3, type Camera } from 'three';

const _side = new Vector3();
const _toCam = new Vector3();
const _dir = new Vector3();

/** 1 本の光の尾（過去の位置を覚えて、カメラに向いた帯にする） */
export class Trail {
  readonly points: Vector3[] = [];
  active = true;
  constructor(
    readonly length: number,
    public width: number,
    readonly color: Color,
  ) {}

  push(p: Vector3): void {
    if (this.points.length >= this.length) {
      const old = this.points.pop()!;
      this.points.unshift(old.copy(p));
    } else {
      this.points.unshift(p.clone());
    }
  }

  reset(): void {
    this.points.length = 0;
  }
}

/** たくさんの尾を 1 つのメッシュでまとめて描く */
export class TrailRenderer {
  readonly mesh: Mesh;
  private trails = new Set<Trail>();
  private readonly maxVerts: number;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly alpha: Float32Array;

  constructor(maxSegments = 4000) {
    this.maxVerts = maxSegments * 6;
    this.pos = new Float32Array(this.maxVerts * 3);
    this.col = new Float32Array(this.maxVerts * 3);
    this.alpha = new Float32Array(this.maxVerts);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 3));
    g.setAttribute('alpha', new BufferAttribute(this.alpha, 1));
    const mat = new ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 color;
        attribute float alpha;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDepth;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDepth;
        void main() {
          // カメラのすぐ前の尾は消す（自機の尾が画面いっぱいに広がらないように）
          float a = vAlpha * smoothstep(12.0, 70.0, vDepth);
          gl_FragColor = vec4(vColor * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  add(t: Trail): Trail {
    this.trails.add(t);
    return t;
  }

  remove(t: Trail): void {
    this.trails.delete(t);
  }

  clear(): void {
    this.trails.clear();
  }

  update(camera: Camera): void {
    let v = 0;
    const cam = camera.position;
    for (const t of this.trails) {
      const pts = t.points;
      if (pts.length < 2 || !t.active) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        if (v + 6 > this.maxVerts) break;
        const a = pts[i];
        const b = pts[i + 1];
        _dir.subVectors(a, b);
        if (_dir.lengthSq() < 1e-6) continue;
        _toCam.subVectors(cam, a);
        _side.crossVectors(_dir, _toCam).normalize();
        const k0 = 1 - i / (pts.length - 1);
        const k1 = 1 - (i + 1) / (pts.length - 1);
        const w0 = t.width * k0;
        const w1 = t.width * k1;
        const quad = [
          [a, w0, k0],
          [a, -w0, k0],
          [b, w1, k1],
          [a, -w0, k0],
          [b, -w1, k1],
          [b, w1, k1],
        ] as const;
        for (const [p, w, k] of quad) {
          const i3 = v * 3;
          this.pos[i3] = p.x + _side.x * w;
          this.pos[i3 + 1] = p.y + _side.y * w;
          this.pos[i3 + 2] = p.z + _side.z * w;
          this.col[i3] = t.color.r;
          this.col[i3 + 1] = t.color.g;
          this.col[i3 + 2] = t.color.b;
          this.alpha[v] = k * k;
          v++;
        }
      }
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, v);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }
}
