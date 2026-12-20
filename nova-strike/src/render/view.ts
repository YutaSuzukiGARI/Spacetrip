import {
  AdditiveBlending,
  Color,
  Group,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  OctahedronGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { getFrame } from '../data/frames';
import type { EnemyKind, SizeClass } from '../data/types';
import type { Ship } from '../sim/entities';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/world';
import { CANNON_CHARGE } from '../sim/boss';
import { ChaseCamera } from './camera';
import { BeamRenderer } from './fx/beams';
import { BoltRenderer } from './fx/bolts';
import { SpaceDust } from './fx/dust';
import { ExplosionFx } from './fx/explosions';
import { ParticleSystem } from './fx/particles';
import { Trail, TrailRenderer } from './fx/trails';
import { aimPivot, buildEnemy, type EnemyModel } from './models/enemyShips';
import { disposeObject, glowTexture } from './models/kit';
import { buildPlayerShip, setEngineThrottle, type PlayerModel } from './models/playerShips';
import { PostFx } from './post';
import { Sky } from './sky';

export type Quality = 'low' | 'high';

interface ShipView {
  ship: Ship;
  model: PlayerModel | EnemyModel;
  isPlayer: boolean;
  flash: number;
  trails: Trail[];
  /** 出現演出（ワープアウト）の残り時間 */
  warp: number;
  smokeTimer: number;
  shieldFade: number;
  hatchOpen: number;
  breakT: number;
}

interface Wreck {
  view: ShipView;
  time: number;
  life: number;
  vel: Vector3;
  spin: Vector3;
  chain: number;
}

const _p = new Vector3();
const _q = new Quaternion();
const _v = new Vector3();
const _v2 = new Vector3();

/**
 * sim（World）の状態を three.js のシーンへ映す。sim のイベントを購読して演出を出す。
 */
export class BattleView {
  readonly scene = new Scene();
  readonly cam = new ChaseCamera();
  readonly sky: Sky;
  private post: PostFx;
  private fire: ParticleSystem;
  private smoke: ParticleSystem;
  private bolts = new BoltRenderer();
  private beams = new BeamRenderer();
  private explosions: ExplosionFx;
  private trails = new TrailRenderer();
  private dust = new SpaceDust();
  private views = new Map<number, ShipView>();
  private wrecks: Wreck[] = [];
  private pickups = new Map<number, Group>();
  private pickupGeom = new OctahedronGeometry(3.2, 0);
  private playerShield: Mesh;
  private playerShieldFlash = 0;
  private time = 0;
  private unsub: () => void;
  /** 仕上げの演出量 */
  damageFlash = 0;
  whiteFlash = 0;
  private aberration = 0;
  private boostSmooth = 0;
  /** 出撃直後のワープアウト演出の残り時間 */
  private introWarp = 1.8;
  /** 字幕のかわりの合図（画面のふちの光）：警報・修理・場外 */
  private alertTimer = 0;
  private healFlash = 0;
  private outOfBounds = false;
  /** これから現れる敵のワープ演出（id → 長さ） */
  private pendingWarp = new Map<number, number>();
  private height = 1;
  private pixelRatio = 1;

  constructor(
    renderer: WebGLRenderer,
    private world: World,
    quality: Quality,
  ) {
    this.sky = new Sky(world.mission.stage);
    const env = this.sky.makeEnvironment(renderer);
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.9;
    const sun = new DirectionalLight(this.sky.sunColor, 3.4);
    sun.position.copy(this.sky.sunDir).multiplyScalar(1000);
    const hemi = new HemisphereLight(new Color(world.mission.stage.nebula[2]).multiplyScalar(0.6), this.sky.ambient, 0.7);
    this.scene.add(sun, hemi);

    const cap = quality === 'low' ? 4000 : 9000;
    this.fire = new ParticleSystem(cap, AdditiveBlending);
    this.smoke = new ParticleSystem(Math.floor(cap / 2), NormalBlending);
    this.explosions = new ExplosionFx(this.fire, this.smoke);
    this.scene.add(this.smoke.points, this.fire.points, this.bolts.group, this.beams.group, this.explosions.group, this.trails.mesh, this.dust.lines);

    this.playerShield = new Mesh(
      new SphereGeometry(1, 24, 16),
      new ShaderMaterial({
        uniforms: { uColor: { value: new Color('#6fd8ff') }, uA: { value: 0 } },
        vertexShader: /* glsl */ `
          varying float vF;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vF = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uA; varying float vF;
          void main() { float a = pow(vF, 2.5) * uA; gl_FragColor = vec4(uColor * a * 2.5, a); }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.playerShield.renderOrder = 8;
    this.scene.add(this.playerShield);

    this.post = new PostFx(renderer, this.sky.scene, this.sky.camera, this.scene, this.cam.camera, quality === 'low' ? 0.35 : 0.5);
    this.unsub = world.events.onAny((e) => this.onEvent(e));
  }

  resize(w: number, h: number, pixelRatio: number): void {
    this.height = h;
    this.pixelRatio = pixelRatio;
    this.cam.camera.aspect = w / h;
    this.cam.camera.updateProjectionMatrix();
    this.post.setSize(w, h, pixelRatio);
  }

  dispose(): void {
    this.unsub();
    this.scene.environment?.dispose();
    this.post.dispose();
    for (const w of this.wrecks) this.scene.remove(w.view.model.root);
    disposeObject(this.scene);
    this.pickupGeom.dispose();
    this.sky.dispose();
  }

  /** 画面のふちの光で状況を知らせる（警報・主砲チャージ・場外・修理・ピンチ） */
  private updateEdge(dt: number): void {
    const w = this.world;
    const t = this.time;
    let r = 0;
    let g = 0;
    let b = 0;
    const add = (amt: number, cr: number, cg: number, cb: number) => {
      r += amt * cr;
      g += amt * cg;
      b += amt * cb;
    };
    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      add(Math.pow(0.5 + 0.5 * Math.sin(t * 9), 2) * 0.9, 1.4, 0.08, 0.05);
    }
    const boss = w.boss;
    if (boss && boss.telegraphing) {
      const prog = boss.cannonTimer / CANNON_CHARGE;
      add((0.5 + 0.5 * Math.sin(t * (8 + prog * 18))) * (0.35 + prog * 0.5), 1.4, 0.1, 0.06);
    }
    if (this.outOfBounds) add((0.5 + 0.5 * Math.sin(t * 5)) * 0.6, 1.2, 0.6, 0.05);
    const p = w.player;
    if (p.alive && p.hull / p.hullMax < 0.25) add(Math.pow(Math.max(0, Math.sin(t * 5.5)), 6) * 0.5, 1.2, 0.05, 0.05);
    if (this.healFlash > 0) {
      this.healFlash = Math.max(0, this.healFlash - dt * 1.4);
      add(this.healFlash * 0.8, 0.2, 1.3, 0.4);
    }
    const amt = Math.max(r, g, b);
    const u = this.post.final.uniforms;
    u.uEdge.value = amt;
    if (amt > 1e-3) u.uEdgeColor.value.setRGB(r / amt, g / amt, b / amt);
  }

  /** 3D 座標 → 画面座標（HUD 用）。画面の後ろなら z > 1 */
  project(p: Vector3, out: Vector3): Vector3 {
    return out.copy(p).project(this.cam.camera);
  }

  /** 描画上（補間後）の船の位置と向き。見つからなければ null */
  renderTransform(id: number): { pos: Vector3; quat: Quaternion } | null {
    const v = this.views.get(id);
    return v ? { pos: v.model.root.position, quat: v.model.root.quaternion } : null;
  }

  get camera() {
    return this.cam.camera;
  }

  // ───────────── イベント → 演出 ─────────────

  private distFactor(pos: Vector3): number {
    const d = pos.distanceTo(this.cam.camera.position);
    return Math.max(0, 1 - d / 1500);
  }

  private onEvent(e: GameEvent): void {
    const w = this.world;
    switch (e.type) {
      case 'hit':
        if (e.blocked) {
          // シールドではじかれた：青い波紋（字幕なしで「効いていない」とわかる）
          this.explosions.sparks(e.pos, 0x7fe0ff, 4, 80, 3);
          this.explosions.ring(e.pos, 60, 0.35, 0x6fd8ff, true);
          const v = this.views.get(e.targetId);
          if (v && 'shield' in v.model && v.model.shield) v.shieldFade = 1;
        } else if (e.shield) {
          this.explosions.sparks(e.pos, 0x6fd8ff, 5, 90, 2.4);
        } else {
          this.explosions.sparks(e.pos, w.glowColor, e.damageType === 'beam' ? 2 : 6, 130, 2.2);
          if (e.damage >= 20) this.explosions.flash(e.pos, 18, 0.12, 0xffc080);
        }
        {
          const v = this.views.get(e.targetId);
          if (v) v.flash = 1;
        }
        break;
      case 'kill': {
        const size: SizeClass = e.size;
        const v = this.views.get(e.id);
        if (size === 'BOSS') {
          this.explosions.explode(e.pos, 'BOSS', e.vel, 0xffc070);
          this.whiteFlash = 1.2;
          this.cam.addTrauma(1);
          if (v) this.makeWreck(v, 10, e.vel);
        } else if (size === 'L') {
          this.explosions.explode(e.pos, 'L', e.vel, 0xffa050);
          this.cam.addTrauma(0.5 * this.distFactor(e.pos) + 0.2);
          if (v) this.makeWreck(v, 2.2, e.vel);
        } else {
          this.explosions.explode(e.pos, size, e.vel, e.kind === 'missile' ? 0xffa060 : 0xff9040);
          this.cam.addTrauma((size === 'M' ? 0.35 : 0.15) * this.distFactor(e.pos));
        }
        break;
      }
      case 'subsystemDestroyed': {
        const ship = w.shipById.get(e.shipId);
        const v = this.views.get(e.shipId);
        if (v && 'subs' in v.model) {
          const sv = v.model.subs[e.index];
          if (sv) {
            sv.alive.visible = false;
            sv.dead.visible = true;
          }
        }
        const big = e.subType === 'generator' || e.subType === 'cannon' || e.subType === 'core';
        this.explosions.explode(e.pos, big ? 'L' : 'M', ship?.vel, e.subType === 'generator' ? 0x8fe8ff : 0xffa050, big ? 0.8 : 1);
        this.cam.addTrauma(big ? 0.45 : 0.2);
        break;
      }
      case 'playerHit':
        this.cam.addTrauma(e.shield ? 0.12 : 0.28);
        if (e.shield) this.playerShieldFlash = 1;
        else {
          this.damageFlash = Math.min(1, this.damageFlash + 0.55);
          this.explosions.sparks(w.player.pos, 0xff6030, 10, 60, 2);
        }
        break;
      case 'playerDown':
        this.explosions.explode(e.pos, 'L', w.player.vel, 0xffa050, 0.6);
        this.cam.addTrauma(1);
        this.damageFlash = 1;
        {
          const v = this.views.get(w.player.id);
          if (v) v.model.root.visible = false;
        }
        break;
      case 'explosion':
        this.explosions.explode(e.pos, e.size, undefined, 0xffb060, e.size === 'L' ? e.radius / 70 : 1);
        if (e.size === 'L') this.cam.addTrauma(0.25 * this.distFactor(e.pos));
        break;
      case 'emp':
        this.explosions.ring(e.pos, e.radius * 2, 0.6, 0x6fd8ff, false);
        this.explosions.ring(e.pos, e.radius * 1.6, 0.5, 0xc0a0ff, true);
        this.explosions.flash(e.pos, e.radius, 0.4, 0x7fc8ff);
        this.cam.addTrauma(0.3);
        break;
      case 'beamStart':
        if (e.team === 'player') this.cam.addTrauma(0.35 + e.charge * 0.35);
        else this.cam.addTrauma(0.6);
        break;
      case 'dodge':
        break;
      case 'bump':
        this.cam.addTrauma(0.4);
        this.explosions.sparks(e.pos, 0xffc080, 14, 90, 2.5);
        break;
      case 'pickup':
        this.healFlash = 1;
        this.explosions.flash(e.pos, 50, 0.4, 0x5cff8a);
        this.explosions.ring(e.pos, 40, 0.4, 0x5cff8a, true);
        break;
      case 'warpIn': {
        // 敵の出現：光って、前後に伸びた姿から実体化する
        const big = e.size === 'L';
        this.explosions.flash(e.pos, big ? 900 : e.size === 'M' ? 120 : 60, big ? 0.7 : 0.35, 0xbfe0ff);
        this.explosions.ring(e.pos, big ? 700 : 70, big ? 0.8 : 0.4, 0x9fd0ff, true);
        this.pendingWarp.set(e.id, big ? 1.4 : 0.7);
        break;
      }
      case 'bossWarning':
        this.alertTimer = 4.2;
        this.cam.addTrauma(0.25);
        break;
      case 'outOfBounds':
        this.outOfBounds = e.active;
        break;
      case 'bossArrive': {
        // ワープアウト：閃光＋光の筋
        this.explosions.flash(e.pos, 3500, 1.2, 0xbfe0ff);
        this.explosions.ring(e.pos, 2400, 1.4, 0x9fd0ff, true);
        this.cam.addTrauma(0.5);
        const v = this.views.get(e.id);
        if (v) v.warp = 1.4;
        break;
      }
      case 'bossPhase':
        if (e.phase === 2) {
          // シールド崩壊
          const boss = w.boss?.ship;
          if (boss) {
            this.explosions.ring(boss.pos, 1800, 1.1, 0x6fd8ff, true);
            this.explosions.ring(boss.pos, 1500, 1.0, 0x6fd8ff, false);
            this.explosions.flash(boss.pos, 2500, 0.6, 0x7fd8ff);
          }
          this.cam.addTrauma(0.5);
        } else if (e.phase === 3) {
          this.cam.addTrauma(0.4);
        }
        break;
      case 'bossChain':
        this.explosions.explode(e.pos, e.size, w.boss?.ship.vel, 0xffa050, e.size === 'L' ? 0.7 : 1.6);
        this.cam.addTrauma(0.15);
        break;
      case 'bossBreak': {
        const v = this.views.get(e.id);
        if (v) v.breakT = 0.001;
        this.cam.addTrauma(0.8);
        this.whiteFlash = 0.5;
        break;
      }
      case 'bossCannonFire':
        this.cam.addTrauma(0.5);
        break;
      default:
        break;
    }
  }

  private makeWreck(v: ShipView, life: number, vel: Vector3): void {
    this.views.delete(v.ship.id);
    for (const t of v.trails) this.trails.remove(t);
    this.wrecks.push({
      view: v,
      time: 0,
      life,
      vel: vel.clone().multiplyScalar(0.5),
      spin: new Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.5).multiplyScalar(v.ship.kind === 'dreadnought' ? 0.1 : 1),
      chain: 0,
    });
  }

  // ───────────── 船のビュー ─────────────

  private createView(s: Ship): ShipView {
    let model: PlayerModel | EnemyModel;
    const trails: Trail[] = [];
    if (s.team === 'player') {
      const pm = buildPlayerShip(this.world.loadout);
      model = pm;
      const glow = new Color(this.world.loadout.paint.glow).multiplyScalar(0.9);
      for (const e of getFrame(this.world.loadout.frame).hardpoints.engines) {
        const t = this.trails.add(new Trail(16, e.radius * 0.55, glow));
        (t as Trail & { offset?: number[] }).offset = e.offset;
        trails.push(t);
      }
    } else {
      model = buildEnemy(s.kind as EnemyKind);
      if (s.kind === 'fighter') {
        const t = this.trails.add(new Trail(14, 0.9, new Color(1.6, 0.3, 0.25)));
        (t as Trail & { offset?: number[] }).offset = [0, 0, -4.8];
        trails.push(t);
      }
    }
    this.scene.add(model.root);
    const warp = this.pendingWarp.get(s.id) ?? 0;
    this.pendingWarp.delete(s.id);
    const v: ShipView = { ship: s, model, isPlayer: s.team === 'player', flash: 0, trails, warp, smokeTimer: 0, shieldFade: 0, hatchOpen: 0, breakT: 0 };
    this.views.set(s.id, v);
    return v;
  }

  private removeView(v: ShipView): void {
    this.scene.remove(v.model.root);
    for (const t of v.trails) this.trails.remove(t);
    disposeObject(v.model.root);
  }

  private updateView(v: ShipView, alpha: number, dt: number): void {
    const s = v.ship;
    const root = v.model.root;
    _p.copy(s.prevPos).lerp(s.pos, alpha);
    _q.copy(s.prevQuat).slerp(s.quat, alpha);
    root.position.copy(_p);
    root.quaternion.copy(_q);
    v.model.body.rotation.z = s.bank + s.spin;

    // ワープアウト：前後に引き伸ばされた姿から元に戻る
    if (v.warp > 0) {
      v.warp = Math.max(0, v.warp - dt);
      const k = Math.min(1, v.warp / 1.4);
      const len = s.layout ? 800 : 120;
      v.model.body.scale.set(1, 1, 1 + k * k * 8);
      v.model.body.position.z = -k * k * len;
    }

    // エンジン
    const boost = s.boosting ? 1 : 0;
    setEngineThrottle(v.model, 0.6, v.isPlayer ? this.boostSmooth : boost, this.time);

    // 被弾フラッシュ
    if ('flashMats' in v.model && v.model.flashMats.length) {
      v.flash = Math.max(0, v.flash - dt * 7);
      for (const f of v.model.flashMats) {
        f.mat.emissive.setRGB(1, 0.9, 0.8);
        f.mat.emissiveIntensity = f.base + v.flash * 2.5;
      }
    }

    // 戦艦：砲塔・部位・シールド・損傷の煙
    if ('subs' in v.model && v.model.subs.length) {
      const m = v.model;
      for (let i = 0; i < m.subs.length; i++) {
        const sv = m.subs[i];
        const sub = s.subsystems[i];
        if (!sub) continue;
        if (sv.def.type === 'turret') aimPivot(sv, sub.aim);
        if (sv.def.type === 'cannon' && this.world.boss && this.world.boss.ship === s) {
          _v.copy(this.world.boss.cannonDir).applyQuaternion(s.invQuat);
          aimPivot(sv, _v);
        }
        if (sv.hatch) {
          const open = sub.hidden ? 0 : 1;
          v.hatchOpen += (open - v.hatchOpen) * Math.min(1, dt * 1.5);
          sv.hatch.forEach((h, i) => (h.position.x = (i === 0 ? 1 : -1) * v.hatchOpen * sv.def.radius * 1.6));
        }
        if (sub.destroyed) {
          sv.alive.visible = false;
          sv.dead.visible = true;
          // 壊れた部位から火と煙
          if (Math.random() < dt * 6) {
            sv.group.getWorldPosition(_v);
            this.smoke.spawn({ x: _v.x, y: _v.y, z: _v.z, vx: (Math.random() - 0.5) * 8, vy: 6 + Math.random() * 8, vz: (Math.random() - 0.5) * 8, life: 2.4, size: sv.def.radius, sizeEnd: sv.def.radius * 4, r: 0.15, g: 0.14, b: 0.15, kind: 2, alpha: 0.5 });
            this.fire.spawn({ x: _v.x, y: _v.y, z: _v.z, life: 0.5, size: sv.def.radius * 1.2, sizeEnd: sv.def.radius * 0.3, r: 1, kind: 1 });
          }
        }
      }
      if (m.shield) {
        const mat = m.shield.material as ShaderMaterial;
        const active = s.shieldBlocks;
        v.shieldFade = Math.max(0, v.shieldFade - dt * 3);
        mat.uniforms.uTime.value = this.time;
        mat.uniforms.uFlash.value = v.shieldFade;
        const target = active ? 1 : 0;
        const cur = mat.uniforms.uFade.value as number;
        mat.uniforms.uFade.value = cur + (target - cur) * Math.min(1, dt * (active ? 2 : 4));
        m.shield.visible = mat.uniforms.uFade.value > 0.01;
        if (!active) m.shield.scale.multiplyScalar(1 + dt * 0.4);
      }
      // 損傷がひどいと船体から煙
      const dmg = 1 - s.hull / s.hullMax;
      v.smokeTimer -= dt;
      if (dmg > 0.3 && v.smokeTimer <= 0 && s.layout) {
        v.smokeTimer = 0.25 / dmg;
        const b = s.layout.blocks[Math.floor(Math.random() * s.layout.blocks.length)];
        _v.set(b.c[0] + (Math.random() - 0.5) * b.s[0], b.c[1] + b.s[1] / 2, b.c[2] + (Math.random() - 0.5) * b.s[2]).applyQuaternion(s.quat).add(s.pos);
        const r = Math.min(40, s.radius * 0.05);
        this.fire.spawn({ x: _v.x, y: _v.y, z: _v.z, life: 0.8, size: r, sizeEnd: r * 2, r: 1, kind: 1 });
        this.smoke.spawn({ x: _v.x, y: _v.y, z: _v.z, vy: r, life: 3, size: r, sizeEnd: r * 5, r: 0.12, g: 0.11, b: 0.12, kind: 2, alpha: 0.55 });
      }
      // ボスが割れる
      if (m.halves && v.breakT > 0) this.updateBreak(m, v, dt);
    }

    // 光の尾
    for (const t of v.trails) {
      const off = (t as Trail & { offset?: number[] }).offset ?? [0, 0, 0];
      _v.set(off[0], off[1], off[2]).applyQuaternion(_q).add(_p);
      t.push(_v);
      t.active = root.visible;
    }
  }

  private updateBreak(m: EnemyModel, v: ShipView, dt: number): void {
    if (!m.halves) return;
    v.breakT += dt;
    const t = v.breakT;
    m.halves.front.position.set(0, -t * 6, t * 22);
    m.halves.front.rotation.set(t * 0.035, 0, t * 0.02);
    m.halves.rear.position.set(0, t * 4, -t * 14);
    m.halves.rear.rotation.set(-t * 0.025, 0, -t * 0.015);
    // 割れ目から炎
    if (Math.random() < dt * 30) {
      _v.set((Math.random() - 0.5) * 200, (Math.random() - 0.5) * 80, -150 + (Math.random() - 0.5) * 40).applyQuaternion(v.model.root.quaternion).add(v.model.root.position);
      this.fire.spawn({ x: _v.x, y: _v.y, z: _v.z, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, vz: (Math.random() - 0.5) * 60, life: 1.4, size: 30, sizeEnd: 70, r: 1.2, kind: 1, drag: 0.5 });
    }
  }

  private updateWrecks(dt: number): void {
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.time += dt;
      const root = w.view.model.root;
      root.position.addScaledVector(w.vel, dt);
      root.rotateX(w.spin.x * dt);
      root.rotateY(w.spin.y * dt);
      root.rotateZ(w.spin.z * dt);
      const m = w.view.model;
      if ('halves' in m && m.halves) this.updateBreak(m, w.view, dt);
      w.chain -= dt;
      const s = w.view.ship;
      if (w.chain <= 0 && s.layout && w.time < w.life - 0.3) {
        w.chain = s.kind === 'dreadnought' ? 0.25 : 0.18;
        const b = s.layout.blocks[Math.floor(Math.random() * s.layout.blocks.length)];
        _v.set(b.c[0] + (Math.random() - 0.5) * b.s[0], b.c[1] + (Math.random() - 0.5) * b.s[1], b.c[2] + (Math.random() - 0.5) * b.s[2]).applyQuaternion(root.quaternion).add(root.position);
        this.explosions.explode(_v, 'M', w.vel, 0xffa050, s.kind === 'dreadnought' ? 2.5 : 1.2);
      }
      if (w.time >= w.life) {
        if (s.kind === 'frigate') {
          this.explosions.explode(root.position, 'L', w.vel, 0xffc070, 1.3);
          this.cam.addTrauma(0.3 * this.distFactor(root.position) + 0.1);
        }
        this.removeView(w.view);
        this.wrecks.splice(i, 1);
      }
    }
  }

  private updatePickups(alpha: number): void {
    const seen = new Set<number>();
    for (const pk of this.world.pickups) {
      seen.add(pk.id);
      let g = this.pickups.get(pk.id);
      if (!g) {
        g = new Group();
        const core = new Mesh(this.pickupGeom, new MeshBasicMaterial({ color: new Color(0.6, 4, 1.4) }));
        const halo = new Sprite(new SpriteMaterial({ map: glowTexture(), color: new Color(0.4, 3, 1), blending: AdditiveBlending, depthWrite: false, transparent: true }));
        halo.scale.setScalar(30);
        g.add(core, halo);
        this.scene.add(g);
        this.pickups.set(pk.id, g);
      }
      g.position.copy(pk.prev).lerp(pk.pos, alpha);
      g.rotation.y = this.time * 3;
      g.rotation.x = this.time * 1.3;
      const s = 1 + Math.sin(this.time * 8) * 0.15;
      g.scale.setScalar(s * (pk.life < 3 ? (Math.sin(this.time * 20) > 0 ? 1 : 0.3) : 1));
    }
    for (const [id, g] of this.pickups) {
      if (!seen.has(id)) {
        this.scene.remove(g);
        this.pickups.delete(id);
      }
    }
  }

  // ───────────── 毎フレーム ─────────────

  render(alpha: number, dt: number): void {
    this.time += dt;
    const w = this.world;

    // 船
    const alive = new Set<number>();
    for (const s of w.ships) {
      if (!s.alive && s !== w.player) continue;
      alive.add(s.id);
      const v = this.views.get(s.id) ?? this.createView(s);
      this.updateView(v, alpha, dt);
    }
    for (const [id, v] of this.views) {
      if (!alive.has(id)) {
        this.removeView(v);
        this.views.delete(id);
      }
    }
    this.updateWrecks(dt);
    this.updatePickups(alpha);

    // カメラ
    const p = w.player;
    const pv = this.views.get(p.id);
    this.boostSmooth += ((p.boosting ? 1 : 0) - this.boostSmooth) * Math.min(1, dt * 4);
    // ワープアウト：最初は星が線になって流れ、画角が広く、白く光ってから通常の宇宙へ
    const warpK = this.introWarp > 0 ? Math.min(1, this.introWarp / 1.2) : 0;
    if (this.introWarp > 0) {
      if (this.introWarp === 1.8) this.whiteFlash = 0.5;
      this.introWarp = Math.max(0, this.introWarp - dt);
    }
    const boostFx = Math.max(this.boostSmooth, warpK * 2.2);
    if (pv) {
      const speedRatio = Math.min(1, p.vel.length() / 300);
      this.cam.update(dt, pv.model.root.position, pv.model.root.quaternion, getFrame(w.loadout.frame).length, boostFx, speedRatio, p.vel);
      this.playerShield.position.copy(pv.model.root.position);
      this.playerShield.scale.setScalar(getFrame(w.loadout.frame).radius * 1.6);
    }
    this.playerShieldFlash = Math.max(0, this.playerShieldFlash - dt * 4);
    (this.playerShield.material as ShaderMaterial).uniforms.uA.value = this.playerShieldFlash;
    this.playerShield.visible = this.playerShieldFlash > 0.01 && p.alive;

    // 弾・ビーム・予告線
    this.bolts.update(w.projectiles, alpha, dt, this.fire, this.smoke);
    this.beams.update(w.beams, dt, this.fire);
    const boss = w.boss;
    if (boss && boss.telegraphing) this.beams.setTelegraph(true, boss.cannonOrigin, boss.cannonDir, boss.cannonTimer / CANNON_CHARGE);
    else this.beams.setTelegraph(false);

    // パーティクル・爆発・尾・ちり
    const cam = this.cam.camera;
    this.fire.setScale(this.height * this.pixelRatio, cam.fov);
    this.smoke.setScale(this.height * this.pixelRatio, cam.fov);
    this.fire.update(dt);
    this.smoke.update(dt);
    this.explosions.update(dt, cam);
    this.trails.update(cam);
    _v2.copy(p.vel);
    this.dust.update(cam.position, _v2, 0.012 + boostFx * 0.05, 0.6 + boostFx * 0.8);

    // 仕上げ
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    this.whiteFlash = Math.max(0, this.whiteFlash - dt * 0.9);
    this.aberration += (boostFx * 1 + this.damageFlash * 1.5 - this.aberration) * Math.min(1, dt * 6);
    this.updateEdge(dt);
    const u = this.post.final.uniforms;
    u.uAberration.value = this.aberration;
    u.uDamage.value = this.damageFlash;
    u.uWhite.value = Math.min(1, this.whiteFlash * this.whiteFlash);

    this.sky.sync(cam, this.pixelRatio);
    this.post.render(dt);
  }
}
