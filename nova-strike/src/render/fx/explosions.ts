import {
  AdditiveBlending,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Camera,
} from 'three';
import type { SizeClass } from '../../data/types';
import { glowTexture } from '../models/kit';
import type { ParticleSystem } from './particles';

interface Flash {
  sprite: Sprite;
  life: number;
  max: number;
  size: number;
}
interface Ring {
  mesh: Mesh;
  life: number;
  max: number;
  size: number;
  billboard: boolean;
}
interface Debris {
  pos: Vector3;
  vel: Vector3;
  rot: Quaternion;
  spin: Vector3;
  scale: number;
  life: number;
  smoke: number;
}
interface Light {
  light: PointLight;
  life: number;
  max: number;
  power: number;
}

const SIZE: Record<SizeClass, { fire: number; sparks: number; radius: number; flash: number; ring: number; debris: number; time: number }> = {
  S: { fire: 14, sparks: 16, radius: 8, flash: 40, ring: 40, debris: 4, time: 0.8 },
  M: { fire: 30, sparks: 30, radius: 22, flash: 110, ring: 120, debris: 10, time: 1.2 },
  L: { fire: 60, sparks: 60, radius: 70, flash: 380, ring: 420, debris: 22, time: 1.8 },
  BOSS: { fire: 160, sparks: 140, radius: 300, flash: 2400, ring: 2600, debris: 60, time: 3.2 },
};

const _m = new Matrix4();
const _v = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _c = new Color();
const _axis = new Vector3();

/**
 * 爆発：閃光スプライト ＋ 火球と火花（パーティクル） ＋ 煙 ＋ 衝撃波リング ＋ 破片 ＋ 一瞬の光源。
 * 大きさ（S / M / L / BOSS）で量と時間を変える。
 */
export class ExplosionFx {
  readonly group = new Group();
  private flashes: Flash[] = [];
  private rings: Ring[] = [];
  private debris: Debris[] = [];
  private lights: Light[] = [];
  private debrisMesh: InstancedMesh;
  private readonly maxDebris = 260;

  constructor(
    private fire: ParticleSystem,
    private smoke: ParticleSystem,
  ) {
    for (let i = 0; i < 24; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: AdditiveBlending, depthWrite: false, transparent: true }));
      sprite.visible = false;
      sprite.renderOrder = 7;
      this.group.add(sprite);
      this.flashes.push({ sprite, life: 0, max: 1, size: 1 });
    }
    const ringGeom = new RingGeometry(0.82, 1, 48, 1);
    for (let i = 0; i < 14; i++) {
      const mesh = new Mesh(
        ringGeom,
        new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      );
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.group.add(mesh);
      this.rings.push({ mesh, life: 0, max: 1, size: 1, billboard: true });
    }
    this.debrisMesh = new InstancedMesh(
      new DodecahedronGeometry(1, 0),
      new MeshStandardMaterial({ color: '#3a3d44', metalness: 0.6, roughness: 0.55, flatShading: true, emissive: new Color('#ff5a1a'), emissiveIntensity: 0.6 }),
      this.maxDebris,
    );
    this.debrisMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.count = 0;
    this.group.add(this.debrisMesh);
    for (let i = 0; i < 4; i++) {
      // ライトの数が変わるとシェーダーが作り直されて止まるので、常に表示して明るさだけ変える
      const light = new PointLight(0xffaa55, 0, 600, 1.6);
      this.group.add(light);
      this.lights.push({ light, life: 0, max: 1, power: 0 });
    }
  }

  /** 爆発させる。tint は閃光の色（敵は赤橙、プレイヤーの弾は弾の色など） */
  explode(pos: Vector3, size: SizeClass, vel?: Vector3, tint = 0xffb060, scale = 1): void {
    const cfg = SIZE[size];
    const r = cfg.radius * scale;
    const vx = vel ? vel.x * 0.3 : 0, vy = vel ? vel.y * 0.3 : 0, vz = vel ? vel.z * 0.3 : 0;
    // 火球
    for (let i = 0; i < cfg.fire; i++) {
      _v.randomDirection().multiplyScalar(Math.random() * r * 0.4);
      const sp = r * (0.8 + Math.random() * 1.8);
      this.fire.spawn({
        x: pos.x + _v.x,
        y: pos.y + _v.y,
        z: pos.z + _v.z,
        vx: vx + _v.x * 2 + (Math.random() - 0.5) * sp,
        vy: vy + _v.y * 2 + (Math.random() - 0.5) * sp,
        vz: vz + _v.z * 2 + (Math.random() - 0.5) * sp,
        life: cfg.time * (0.5 + Math.random() * 0.6),
        size: r * (0.5 + Math.random() * 0.7),
        sizeEnd: r * (1.1 + Math.random() * 0.9),
        r: 1 + Math.random() * 0.4,
        drag: 2.5,
        kind: 1,
      });
    }
    // 火花（速く飛ぶ細い光）
    for (let i = 0; i < cfg.sparks; i++) {
      _v.randomDirection();
      const sp = r * (5 + Math.random() * 9);
      this.fire.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: vx + _v.x * sp,
        vy: vy + _v.y * sp,
        vz: vz + _v.z * sp,
        life: 0.3 + Math.random() * 0.6,
        size: Math.max(1.5, r * 0.09),
        sizeEnd: 0.3,
        r: 5,
        g: 3.6,
        b: 1.8,
        drag: 1.5,
      });
    }
    // 煙
    const nSmoke = Math.ceil(cfg.fire * 0.5);
    for (let i = 0; i < nSmoke; i++) {
      _v.randomDirection();
      this.smoke.spawn({
        x: pos.x + _v.x * r * 0.4,
        y: pos.y + _v.y * r * 0.4,
        z: pos.z + _v.z * r * 0.4,
        vx: vx + _v.x * r * 0.8,
        vy: vy + _v.y * r * 0.8,
        vz: vz + _v.z * r * 0.8,
        life: cfg.time * 2.2,
        size: r * 0.6,
        sizeEnd: r * 2.4,
        r: 0.16,
        g: 0.15,
        b: 0.17,
        drag: 1.2,
        kind: 2,
        alpha: 0.6,
      });
    }
    this.flash(pos, cfg.flash * scale, cfg.time * 0.45, tint);
    this.flash(pos, cfg.flash * scale * 0.35, cfg.time * 0.25, 0xffffff);
    if (size !== 'S' || Math.random() < 0.5) this.ring(pos, cfg.ring * scale, cfg.time * 0.7, tint, size === 'S');
    if (size === 'L' || size === 'BOSS') this.ring(pos, cfg.ring * scale * 0.7, cfg.time * 0.9, 0x9fdcff, false);
    for (let i = 0; i < cfg.debris; i++) this.addDebris(pos, vel, r, size);
    this.light(pos, size === 'BOSS' ? 60 : size === 'L' ? 30 : size === 'M' ? 12 : 5, cfg.time * 0.5, r * 12);
  }

  /** 小さな命中の火花 */
  sparks(pos: Vector3, color: number, count: number, speed = 120, size = 2): void {
    _c.setHex(color);
    for (let i = 0; i < count; i++) {
      _v.randomDirection();
      this.fire.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: _v.x * speed * (0.4 + Math.random()),
        vy: _v.y * speed * (0.4 + Math.random()),
        vz: _v.z * speed * (0.4 + Math.random()),
        life: 0.2 + Math.random() * 0.25,
        size,
        sizeEnd: 0.3,
        r: 1.5 + _c.r * 3,
        g: 1.5 + _c.g * 3,
        b: 1.5 + _c.b * 3,
        drag: 3,
      });
    }
  }

  flash(pos: Vector3, size: number, time: number, color: number): void {
    const f = this.flashes.find((x) => x.life <= 0) ?? this.flashes[0];
    f.sprite.visible = true;
    f.sprite.position.copy(pos);
    (f.sprite.material as SpriteMaterial).color.setHex(color).multiplyScalar(4);
    f.life = f.max = time;
    f.size = size;
  }

  ring(pos: Vector3, size: number, time: number, color: number, billboard: boolean): void {
    const r = this.rings.find((x) => x.life <= 0) ?? this.rings[0];
    r.mesh.visible = true;
    r.mesh.position.copy(pos);
    (r.mesh.material as MeshBasicMaterial).color.setHex(color).multiplyScalar(3);
    r.life = r.max = time;
    r.size = size;
    r.billboard = billboard;
    if (!billboard) r.mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), _axis.randomDirection());
  }

  private light(pos: Vector3, power: number, time: number, range: number): void {
    const l = this.lights.find((x) => x.life <= 0) ?? this.lights.reduce((a, b) => (a.power < b.power ? a : b));
    l.light.position.copy(pos);
    l.light.distance = range;
    l.life = l.max = time;
    l.power = power;
  }

  private addDebris(pos: Vector3, vel: Vector3 | undefined, r: number, size: SizeClass): void {
    if (this.debris.length >= this.maxDebris) this.debris.shift();
    _v.randomDirection();
    const sp = r * (1.5 + Math.random() * 3);
    this.debris.push({
      pos: pos.clone().addScaledVector(_v, r * 0.3),
      vel: _v.clone().multiplyScalar(sp).add(vel ? vel.clone().multiplyScalar(0.4) : new Vector3()),
      rot: new Quaternion().setFromAxisAngle(_axis.randomDirection(), Math.random() * 6),
      spin: new Vector3().randomDirection().multiplyScalar(2 + Math.random() * 6),
      scale: (size === 'BOSS' ? 6 : size === 'L' ? 2.5 : size === 'M' ? 1.4 : 0.7) * (0.4 + Math.random()),
      life: 2.5 + Math.random() * 2,
      smoke: 0,
    });
  }

  update(dt: number, camera: Camera): void {
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.sprite.visible = false;
        continue;
      }
      const t = 1 - f.life / f.max;
      const s = f.size * (0.4 + t * 0.9);
      f.sprite.scale.set(s, s, 1);
      (f.sprite.material as SpriteMaterial).opacity = (1 - t) * (1 - t);
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.max;
      const s = r.size * (0.1 + Math.sqrt(t));
      r.mesh.scale.set(s, s, s);
      if (r.billboard) r.mesh.quaternion.copy(camera.quaternion);
      (r.mesh.material as MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }
    for (const l of this.lights) {
      if (l.life <= 0) continue;
      l.life -= dt;
      if (l.life <= 0) {
        l.light.intensity = 0;
        continue;
      }
      const t = l.life / l.max;
      l.light.intensity = l.power * t * t * 1000;
    }
    let n = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.debris.splice(i, 1);
        continue;
      }
      d.pos.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(1 - 0.3 * dt);
      _q.setFromAxisAngle(_axis.copy(d.spin).normalize(), d.spin.length() * dt);
      d.rot.premultiply(_q);
      const fade = Math.min(1, d.life * 2);
      _m.compose(d.pos, d.rot, _s.setScalar(d.scale * fade));
      this.debrisMesh.setMatrixAt(n++, _m);
      d.smoke -= dt;
      if (d.smoke <= 0 && d.life > 1.2) {
        d.smoke = 0.06;
        this.fire.spawn({ x: d.pos.x, y: d.pos.y, z: d.pos.z, life: 0.35, size: d.scale * 2.2, sizeEnd: d.scale * 0.5, r: 1, kind: 1 });
      }
    }
    this.debrisMesh.count = n;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const f of this.flashes) {
      f.life = 0;
      f.sprite.visible = false;
    }
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
    for (const l of this.lights) {
      l.life = 0;
      l.light.intensity = 0;
    }
    this.debris.length = 0;
    this.debrisMesh.count = 0;
  }
}
