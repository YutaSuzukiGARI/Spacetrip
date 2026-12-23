import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Projectile } from '../../sim/entities';
import type { ParticleSystem } from './particles';

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _d = new Vector3();
const _c = new Color();
const Z = new Vector3(0, 0, 1);

/**
 * 弾の描画。レーザーは「色のついた外側＋白い芯」の 2 層、プラズマ弾は光る玉、
 * ミサイル・魚雷は本体＋煙と炎の尾（パーティクル）。すべて InstancedMesh。
 */
export class BoltRenderer {
  readonly group = new Object3D();
  private outer: InstancedMesh;
  private core: InstancedMesh;
  private orbs: InstancedMesh;
  private missiles: InstancedMesh;
  private readonly cap: number;
  private trailTimer = 0;

  constructor(capacity = 1600) {
    this.cap = capacity;
    const capsule = new CylinderGeometry(1, 1, 1, 8, 1, false);
    capsule.rotateX(Math.PI / 2);
    this.outer = new InstancedMesh(
      capsule,
      new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }),
      capacity,
    );
    this.core = new InstancedMesh(capsule, new MeshBasicMaterial({ color: new Color(3, 3, 3), depthWrite: false }), capacity);
    this.orbs = new InstancedMesh(
      new SphereGeometry(1, 12, 8),
      new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false }),
      400,
    );
    this.missiles = new InstancedMesh(
      (() => {
        const g = new CylinderGeometry(0.35, 0.5, 3, 6);
        g.rotateX(Math.PI / 2);
        return g;
      })(),
      new MeshStandardMaterial({ color: '#d8dde5', metalness: 0.6, roughness: 0.4 }),
      400,
    );
    for (const m of [this.outer, this.core, this.orbs, this.missiles]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    this.outer.renderOrder = 4;
    this.core.renderOrder = 4;
    this.orbs.renderOrder = 4;
  }

  update(list: readonly Projectile[], alpha: number, dt: number, particles: ParticleSystem, smoke: ParticleSystem): void {
    let nb = 0;
    let no = 0;
    let nm = 0;
    this.trailTimer += dt;
    const emit = this.trailTimer > 1 / 60;
    if (emit) this.trailTimer = 0;
    for (const pr of list) {
      if (!pr.alive) continue;
      _p.copy(pr.prev).lerp(pr.pos, alpha);
      _d.copy(pr.vel);
      const speed = _d.length();
      if (speed < 1e-3) continue;
      _d.divideScalar(speed);
      _q.setFromUnitVectors(Z, _d);
      switch (pr.kind) {
        case 'bolt':
        case 'tap':
        case 'pellet': {
          if (nb >= this.cap) break;
          const player = pr.team === 'player';
          const len = pr.kind === 'pellet' ? 9 : pr.kind === 'tap' ? 22 : player ? 30 : 14;
          const w = pr.kind === 'tap' ? 1.6 : pr.kind === 'pellet' ? 1.0 : player ? 0.95 : 0.9;
          // 発射直後は短く（銃口から伸びる）
          const grow = Math.min(1, pr.age * 30 + 0.2);
          _s.set(w, w, len * grow);
          _m.compose(_p.addScaledVector(_d, (-len * grow) / 2), _q, _s);
          this.outer.setMatrixAt(nb, _m);
          _c.setHex(pr.color).multiplyScalar(2.2);
          this.outer.setColorAt(nb, _c);
          _s.set(w * 0.35, w * 0.35, len * grow * 0.9);
          _m.compose(_p, _q, _s);
          this.core.setMatrixAt(nb, _m);
          nb++;
          break;
        }
        case 'orb': {
          if (no >= 400) break;
          const r = 3.4 + Math.sin(pr.age * 30) * 0.6;
          _m.compose(_p, _q, _s.set(r, r, r * 1.6));
          this.orbs.setMatrixAt(no, _m);
          _c.setHex(pr.color).multiplyScalar(3);
          this.orbs.setColorAt(no, _c);
          no++;
          break;
        }
        case 'missile':
        case 'micro':
        case 'torpedo': {
          if (pr.kind === 'torpedo') {
            if (no < 400) {
              const r = 4.5 + Math.sin(pr.age * 25) * 0.8;
              _m.compose(_p, _q, _s.set(r, r, r));
              this.orbs.setMatrixAt(no, _m);
              _c.setHex(pr.color).multiplyScalar(4);
              this.orbs.setColorAt(no, _c);
              no++;
            }
          } else if (nm < 400) {
            const sc = pr.kind === 'micro' ? 0.7 : 1;
            _m.compose(_p, _q, _s.set(sc, sc, sc));
            this.missiles.setMatrixAt(nm, _m);
            nm++;
          }
          if (emit) {
            // 炎と煙の尾
            const back = pr.kind === 'torpedo' ? 4 : 2;
            const x = _p.x - _d.x * back, y = _p.y - _d.y * back, z = _p.z - _d.z * back;
            _c.setHex(pr.color);
            particles.spawn({ x, y, z, life: 0.25, size: pr.kind === 'torpedo' ? 7 : 3.2, sizeEnd: 1, r: _c.r * 3, g: _c.g * 3, b: _c.b * 3 });
            particles.spawn({ x, y, z, life: 0.18, size: 1.6, r: 4, g: 3.2, b: 2 });
            smoke.spawn({
              x,
              y,
              z,
              vx: (Math.random() - 0.5) * 6,
              vy: (Math.random() - 0.5) * 6,
              vz: (Math.random() - 0.5) * 6,
              life: pr.kind === 'micro' ? 0.6 : 1.1,
              size: 2.5,
              sizeEnd: 9,
              r: 0.55,
              g: 0.55,
              b: 0.6,
              kind: 2,
              alpha: 0.45,
            });
          }
          break;
        }
      }
    }
    this.outer.count = nb;
    this.core.count = nb;
    this.orbs.count = no;
    this.missiles.count = nm;
    for (const m of [this.outer, this.core, this.orbs, this.missiles]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
