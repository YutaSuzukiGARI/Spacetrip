import { Vector3 } from 'three';
import { EventBus } from '../core/events';
import { STEP } from '../core/loop';
import { angleBetween, clamp, forwardOf, leadPoint, lookRotation, rightOf, upOf } from '../core/mathx';
import { Rng } from '../core/rng';
import { ENEMIES } from '../data/enemies';
import { getFrame } from '../data/frames';
import { DIFFICULTIES, type DifficultyDef, type MissionDef } from '../data/missions';
import type { DamageType, DifficultyId, EnemyKind, Loadout, ShipStats } from '../data/types';
import { makeAI, updateAI } from './ai';
import { BossController } from './boss';
import { boxPenetration, pointSegmentDistSq, segmentBox, segmentSphere } from './collision';
import { applyDamage, HULL_MUL } from './damage';
import { Director } from './director';
import { Beam, Pickup, Projectile, Ship, type ProjectileKind, type Subsystem, type TargetRef } from './entities';
import type { GameEvent, Team } from './events';
import { emptyInput, PlayerFlight, type PlayerInput } from './flight';
import { computeShipStats } from './loadout';
import { Scoring } from './scoring';
import { coneAt, findTargetInCone, forEachCandidate, refOf, resolveTarget } from './targeting';
import { PlayerWeapons } from './weapons';

export interface WorldOptions {
  loadout: Loadout;
  mission: MissionDef;
  difficulty: DifficultyId;
  seed?: number;
  levelAssist?: boolean;
  /** 追加の照準アシスト（度）。タッチ操作はマウスより細かくねらいにくいので足す */
  extraAimAssist?: number;
}

/** 部位に当たったとき船体へ通るダメージの割合 */
export const SUBSYSTEM_HULL_SHARE = 0.25;
export const MAX_PROJECTILES = 1500;
export const MAX_SHIPS = 120;

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _l0 = new Vector3();
const _l1 = new Vector3();
const _fwd = new Vector3();
const _push = new Vector3();
const _lead = new Vector3();
const _tv = new Vector3();
const _tOut = [0];
const DEG = Math.PI / 180;

interface HitResult {
  t: number;
  sub: number;
}

/** ゲームの状態とルール（描画を知らない） */
export class World {
  readonly events = new EventBus<GameEvent>();
  readonly rng: Rng;
  readonly mission: MissionDef;
  readonly difficulty: DifficultyDef;
  readonly loadout: Loadout;
  readonly playerStats: ShipStats;
  readonly glowColor: number;
  readonly extraAimAssist: number;
  readonly arenaCenter = new Vector3();

  time = 0;
  tick = 0;
  nextId = 1;
  ships: Ship[] = [];
  projectiles: Projectile[] = [];
  beams: Beam[] = [];
  pickups: Pickup[] = [];
  readonly shipById = new Map<number, Ship>();

  readonly player: Ship;
  readonly flight: PlayerFlight;
  readonly weapons: PlayerWeapons;
  readonly scoring: Scoring;
  readonly director: Director;
  boss: BossController | null = null;

  /** HUD のロックオン目標（手動で切り替え、無効なら自動で選び直す） */
  currentTarget: TargetRef | null = null;
  private manualTarget = false;
  private autoTargetTimer = 0;
  outOfBounds = false;
  private playerHitEventTimer = 0;
  private blockedHintTimer = 0;
  /** 最後に入力された操作（HUD 用） */
  lastInput: PlayerInput = emptyInput();

  constructor(opts: WorldOptions) {
    this.rng = new Rng(opts.seed ?? 12345);
    this.mission = opts.mission;
    this.difficulty = DIFFICULTIES[opts.difficulty];
    this.extraAimAssist = opts.extraAimAssist ?? 0;
    this.loadout = opts.loadout;
    this.playerStats = computeShipStats(opts.loadout);
    this.glowColor = parseInt(opts.loadout.paint.glow.slice(1), 16);
    this.scoring = new Scoring(this.difficulty.scoreMul);

    const frame = getFrame(opts.loadout.frame);
    const st = this.playerStats;
    const p = new Ship(this.nextId++, 'player', 'player', null, frame.radius, st.hull, st.shield);
    p.shieldRegen = st.shieldRegen * this.difficulty.playerRegen;
    p.shieldDelay = st.shieldDelay;
    p.pos.set(0, 0, -this.mission.arenaRadius * 0.45);
    p.quat.identity();
    p.prevPos.copy(p.pos);
    p.prevQuat.copy(p.quat);
    this.player = p;
    this.addShip(p);

    this.flight = new PlayerFlight(st);
    this.flight.levelAssist = opts.levelAssist ?? true;
    this.flight.launch(p);
    this.weapons = new PlayerWeapons(opts.loadout);
    this.director = new Director(this);
  }

  emit(e: GameEvent): void {
    this.events.emit(e);
  }

  // ───────────── 生成 ─────────────

  private addShip(s: Ship): void {
    s.spawnTime = this.time;
    s.updateDerived();
    this.ships.push(s);
    this.shipById.set(s.id, s);
  }

  spawnEnemy(kind: EnemyKind, pos: Vector3, heading: Vector3): Ship {
    const def = ENEMIES[kind];
    const s = new Ship(this.nextId++, 'enemy', kind, def, def.radius, def.hull, def.shield);
    s.pos.copy(pos);
    lookRotation(heading, _a.set(0, 1, 0), s.quat);
    s.prevPos.copy(s.pos);
    s.prevQuat.copy(s.quat);
    s.speed = def.speed;
    forwardOf(s.quat, _fwd);
    s.vel.copy(_fwd).multiplyScalar(s.speed);
    s.shieldDelay = 4;
    makeAI(this, s);
    if (this.ships.length < MAX_SHIPS || kind === 'dreadnought' || kind === 'frigate') this.addShip(s);
    return s;
  }

  registerBoss(ship: Ship): void {
    this.boss = new BossController(ship);
    this.emit({ type: 'bossArrive', id: ship.id, pos: ship.pos.clone() });
  }

  spawnProjectile(team: Team, ownerId: number, kind: ProjectileKind, pos: Vector3, vel: Vector3): Projectile {
    const p = new Projectile(this.nextId++, team, ownerId, kind);
    p.pos.copy(pos);
    p.prev.copy(pos);
    p.vel.copy(vel);
    if (this.projectiles.length < MAX_PROJECTILES) this.projectiles.push(p);
    return p;
  }

  localToWorld(ship: Ship, offset: readonly number[], out: Vector3): Vector3 {
    return out.set(offset[0], offset[1], offset[2]).applyQuaternion(ship.quat).add(ship.pos);
  }

  // ───────────── 照準 ─────────────

  /**
   * ねらいアシスト：照準の近くに敵がいれば、その未来位置へ向けた方向を out に入れる。
   * いなければ fwd のまま。
   */
  aimDirection(origin: Vector3, fwd: Vector3, speed: number, range: number, out: Vector3, weaponAssist = 0, nearAssist = 0): TargetRef | null {
    out.copy(fwd);
    const base = this.difficulty.aimAssist + this.extraAimAssist;
    // エースをマウスやパッドで遊ぶときは、アシストなし（腕だけで当てる）
    if (base <= 0) return null;
    const cone = (base + weaponAssist) * DEG;
    const c = findTargetInCone(this, origin, fwd, cone, range * 1.1, undefined, nearAssist);
    if (!c) return null;
    leadPoint(origin, this.player.vel, c.pos, c.ship.vel, speed, _lead);
    _a.subVectors(_lead, origin).normalize();
    if (angleBetween(_a, fwd) <= coneAt(cone, nearAssist, origin.distanceTo(c.pos)) * 1.3) out.copy(_a);
    return refOf(c);
  }

  /** 近くの目標を最大 n 個（前方を優先） */
  nearestTargets(pos: Vector3, fwd: Vector3, range: number, n: number): TargetRef[] {
    const list: Array<{ ref: TargetRef; score: number }> = [];
    forEachCandidate(this, (c) => {
      _a.subVectors(c.pos, pos);
      const d = _a.length();
      if (d > range) return;
      const front = _a.dot(fwd) / Math.max(d, 1);
      list.push({ ref: refOf(c), score: (d / range) * (1.6 - front) / c.priority });
    });
    list.sort((x, y) => x.score - y.score);
    return list.slice(0, n).map((x) => x.ref);
  }

  private updateTargeting(input: PlayerInput, dt: number): void {
    const p = this.player;
    forwardOf(p.quat, _fwd);
    if (input.cycleTarget) {
      // 視線に近い順に並べて次へ
      const list: Array<{ ref: TargetRef; ang: number }> = [];
      forEachCandidate(this, (c) => {
        _a.subVectors(c.pos, p.pos);
        const d = _a.length();
        if (d > 5000) return;
        const ang = angleBetween(_a, _fwd);
        if (ang < 70 * DEG) list.push({ ref: refOf(c), ang: ang / c.priority });
      });
      list.sort((x, y) => x.ang - y.ang);
      if (list.length) {
        const cur = this.currentTarget;
        const idx = cur ? list.findIndex((x) => x.ref.shipId === cur.shipId && x.ref.sub === cur.sub) : -1;
        this.currentTarget = list[(idx + 1) % list.length].ref;
        this.manualTarget = true;
      }
    }
    if (!resolveTarget(this, this.currentTarget)) {
      this.currentTarget = null;
      this.manualTarget = false;
    }
    this.autoTargetTimer -= dt;
    if (!this.manualTarget && this.autoTargetTimer <= 0) {
      this.autoTargetTimer = 0.25;
      const c = findTargetInCone(this, p.pos, _fwd, 28 * DEG, 4500);
      if (c) this.currentTarget = refOf(c);
    }
  }

  // ───────────── 1 ステップ ─────────────

  step(input: PlayerInput, dt = STEP): void {
    this.time += dt;
    this.tick++;
    this.lastInput = input;
    for (const s of this.ships) {
      s.prevPos.copy(s.pos);
      s.prevQuat.copy(s.quat);
    }
    for (const pk of this.pickups) pk.prev.copy(pk.pos);

    const p = this.player;
    if (p.alive) {
      const steered = this.applyBounds(input);
      p.invuln = Math.max(0, p.invuln - dt);
      this.flight.update(p, steered, dt, { dodge: (dir) => this.emit({ type: 'dodge', dir }) });
      this.updateTargeting(input, dt);
    } else {
      p.vel.multiplyScalar(1 - 0.5 * dt);
    }

    // AI
    for (const s of this.ships) if (s.team === 'enemy') updateAI(this, s, dt);
    this.boss?.update(this, dt);

    // 移動
    for (const s of this.ships) {
      if (!s.alive && s !== p) continue;
      s.pos.addScaledVector(s.vel, dt);
      s.updateDerived();
      if (s.bumpCooldown > 0) s.bumpCooldown -= dt;
    }

    // 武器
    if (p.alive) this.weapons.update(this, input, dt);
    this.updateBeams(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    if (p.alive) this.playerContacts();

    // シールド回復
    for (const s of this.ships) {
      if (!s.alive || s.shieldMax <= 0) continue;
      if (this.time - s.lastHitTime > s.shieldDelay) s.shield = Math.min(s.shieldMax, s.shield + s.shieldRegen * dt);
    }

    this.playerHitEventTimer -= dt;
    this.blockedHintTimer -= dt;
    this.director.update(dt);
    this.scoring.tick(dt, !this.director.finished && this.director.state !== 'intro');
    this.cleanup();
  }

  /** 戦域の外では中心へ向けて自動で操縦する */
  private applyBounds(input: PlayerInput): PlayerInput {
    const p = this.player;
    _a.subVectors(this.arenaCenter, p.pos);
    const dist = _a.length();
    const over = dist - this.mission.arenaRadius;
    const out = over > 0;
    if (out !== this.outOfBounds) {
      this.outOfBounds = out;
      this.emit({ type: 'outOfBounds', active: out });
    }
    if (!out) return input;
    // 操作をうばわない：さわっていないときだけしっかり戻す。操作中は弱く押し戻すだけ
    const touching = Math.hypot(input.steerX, input.steerY) > 0.2;
    const w = clamp(over / 900, 0.1, 1) * (touching ? 0.35 : 1);
    _a.normalize().applyQuaternion(p.invQuat);
    // ローカル：右は -X、上は +Y
    const sx = clamp(-_a.x * 3 + (_a.z < 0 ? 1 : 0), -1, 1);
    const sy = clamp(_a.y * 3, -1, 1);
    return { ...input, steerX: input.steerX * (1 - w) + sx * w, steerY: input.steerY * (1 - w) + sy * w };
  }

  // ───────────── 当たり判定 ─────────────

  /** 線分 p0→p1（太さ pad）が船のどこに当たるか */
  hitTest(ship: Ship, p0: Vector3, p1: Vector3, pad: number): HitResult | null {
    const tb = segmentSphere(p0, p1, ship.pos, ship.radius + pad);
    if (tb < 0) return null;
    const layout = ship.layout;
    if (!layout) return { t: tb, sub: -1 };
    let best = Infinity;
    let sub = -1;
    for (const s of ship.subsystems) {
      if (!s.active) continue;
      const t = segmentSphere(p0, p1, s.worldPos, s.def.radius + pad);
      if (t >= 0 && t < best) {
        best = t;
        sub = s.index;
      }
    }
    _l0.subVectors(p0, ship.pos).applyQuaternion(ship.invQuat);
    _l1.subVectors(p1, ship.pos).applyQuaternion(ship.invQuat);
    for (const b of layout.blocks) {
      const t = segmentBox(_l0, _l1, b.c, halfSize(b.s), pad);
      // 部位と同じくらいの距離なら部位を優先
      if (t >= 0 && t < best - 0.002) {
        best = t;
        sub = -1;
      }
    }
    return best <= 1 ? { t: best, sub } : null;
  }

  private updateProjectiles(dt: number): void {
    const enemies = this.ships.filter((s) => s.team === 'enemy' && s.targetable);
    const p = this.player;
    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      pr.prev.copy(pr.pos);
      pr.age += dt;
      pr.life -= dt;
      if (pr.turnRate > 0) {
        if (pr.kind === 'bolt') this.trackBolt(pr, dt);
        else this.home(pr, dt);
      }
      pr.pos.addScaledVector(pr.vel, dt);

      let hitShip: Ship | null = null;
      let hit: HitResult | null = null;
      if (pr.team === 'player') {
        for (const s of enemies) {
          if (!s.alive) continue;
          const h = this.hitTest(s, pr.prev, pr.pos, pr.radius);
          if (h && (!hit || h.t < hit.t)) {
            hit = h;
            hitShip = s;
          }
        }
      } else if (p.alive && p.invuln <= 0) {
        const h = this.hitTest(p, pr.prev, pr.pos, pr.radius);
        if (h) {
          hit = h;
          hitShip = p;
        }
      }

      if (hit && hitShip) {
        pr.alive = false;
        const at = _c.copy(pr.prev).lerp(pr.pos, hit.t).clone();
        if (hitShip === p) {
          this.damagePlayer(pr.damage, pr.damageType, at);
        } else {
          this.scoring.hits++;
          this.damageEnemy(hitShip, pr.damage, pr.damageType, at, hit.sub, true);
        }
        if (pr.splash > 0) this.splash(at, pr.splash, pr.damage * 0.5, hitShip);
        if (pr.kind === 'missile' || pr.kind === 'micro' || pr.kind === 'torpedo') {
          this.emit({ type: 'explosion', pos: at, radius: pr.kind === 'torpedo' ? pr.splash : 12, size: pr.kind === 'torpedo' ? 'L' : 'S' });
        }
      } else if (pr.life <= 0) {
        pr.alive = false;
        if (pr.kind === 'torpedo') {
          this.splash(pr.pos, pr.splash, pr.damage * 0.5, null);
          this.emit({ type: 'explosion', pos: pr.pos.clone(), radius: pr.splash, size: 'L' });
        } else if (pr.kind === 'missile' || pr.kind === 'micro') {
          this.emit({ type: 'explosion', pos: pr.pos.clone(), radius: 8, size: 'S' });
        }
      }
    }
  }

  /** レーザー弾：ねらった敵の動きに合わせて少しだけ曲がる。ほかの敵へは移らず、通りすぎたら追わない */
  private trackBolt(pr: Projectile, dt: number): void {
    if (!resolveTarget(this, { shipId: pr.targetId, sub: pr.targetSub }, _a)) {
      pr.turnRate = 0;
      return;
    }
    const speed = pr.vel.length();
    _b.subVectors(_a, pr.pos);
    if (_b.dot(pr.vel) <= 0) {
      pr.turnRate = 0;
      return;
    }
    _b.addScaledVector(this.shipById.get(pr.targetId)!.vel, _b.length() / speed).normalize();
    _c.copy(pr.vel).divideScalar(speed);
    const ang = _c.angleTo(_b);
    if (ang > 1e-4) _c.lerp(_b, Math.min(1, (pr.turnRate * dt) / ang)).normalize();
    pr.vel.copy(_c).multiplyScalar(speed);
  }

  /** 追尾弾：目標の未来位置へ曲がる。目標を失ったら前方の別の敵を探す */
  private home(pr: Projectile, dt: number): void {
    const speed = pr.vel.length();
    if (pr.accel > 0) {
      const ns = Math.min(pr.maxSpeed, speed + pr.accel * dt);
      pr.vel.multiplyScalar(ns / Math.max(speed, 1));
    }
    if (pr.age < 0.15) return;
    const ref = pr.targetId >= 0 ? { shipId: pr.targetId, sub: pr.targetSub } : null;
    if (!resolveTarget(this, ref, _a)) {
      if (pr.targetId >= 0 || pr.kind === 'micro') {
        _fwd.copy(pr.vel).normalize();
        const c = findTargetInCone(this, pr.pos, _fwd, 35 * DEG, 1500);
        if (c) {
          pr.targetId = c.ship.id;
          pr.targetSub = c.sub ? c.sub.index : -1;
        } else {
          pr.targetId = -1;
        }
      }
      return;
    }
    const target = this.shipById.get(pr.targetId)!;
    const s = pr.vel.length();
    const tt = _a.distanceTo(pr.pos) / Math.max(s, 1);
    _a.addScaledVector(target.vel, Math.min(tt, 2) * 0.7);
    _b.subVectors(_a, pr.pos).normalize();
    _c.copy(pr.vel).normalize();
    const ang = _c.angleTo(_b);
    if (ang > 1e-4) {
      const t = Math.min(1, (pr.turnRate * dt) / ang);
      _c.lerp(_b, t).normalize();
    }
    pr.vel.copy(_c).multiplyScalar(s);
  }

  private splash(at: Vector3, radius: number, damage: number, except: Ship | null): void {
    for (const s of this.ships) {
      if (s.team !== 'enemy' || !s.targetable || s === except) continue;
      const d = s.pos.distanceTo(at) - s.radius;
      if (d < radius) this.damageEnemy(s, damage * (1 - Math.max(0, d) / radius), 'explosive', at, -1, false);
    }
  }

  updateBeamOrigin(b: Beam): void {
    const owner = this.shipById.get(b.ownerId);
    if (!owner) return;
    if (owner === this.player) {
      this.localToWorld(owner, getFrame(this.loadout.frame).hardpoints.beam, b.origin);
    } else {
      b.origin.copy(owner.pos);
    }
    forwardOf(owner.quat, b.dir);
  }

  private updateBeams(dt: number): void {
    for (const b of this.beams) {
      b.time += dt;
      if (b.follow) this.updateBeamOrigin(b);
      b.impacts.length = 0;
      const halfW = (b.width / 2) * Math.max(0.35, b.intensity);
      const end = _b.copy(b.origin).addScaledVector(b.dir, b.length);
      const dmg = b.dps * dt;
      if (b.team === 'player') {
        let any = false;
        for (const s of this.ships) {
          if (s.team !== 'enemy' || !s.targetable) continue;
          const r = s.radius + halfW;
          if (pointSegmentDistSq(s.pos, b.origin, end) > r * r) continue;
          if (s.layout) {
            for (const sub of s.subsystems) {
              if (!sub.active) continue;
              const rr = sub.def.radius + halfW;
              if (pointSegmentDistSq(sub.worldPos, b.origin, end) <= rr * rr) {
                any = true;
                this.beamHit(b, s, dmg, sub.worldPos, sub.index);
              }
            }
            _l0.subVectors(b.origin, s.pos).applyQuaternion(s.invQuat);
            _l1.subVectors(end, s.pos).applyQuaternion(s.invQuat);
            let tmin = Infinity;
            for (const blk of s.layout.blocks) {
              const t = segmentBox(_l0, _l1, blk.c, halfSize(blk.s), halfW * 0.5);
              if (t >= 0 && t < tmin) tmin = t;
            }
            if (tmin <= 1) {
              any = true;
              const at = _c.copy(b.origin).lerp(end, tmin);
              this.beamHit(b, s, dmg, at, -1);
            }
          } else {
            any = true;
            pointSegmentDistSq(s.pos, b.origin, end, _tOut);
            this.beamHit(b, s, dmg, _c.copy(b.origin).lerp(end, _tOut[0]), -1);
          }
        }
        if (any && !b.hitAny) {
          b.hitAny = true;
          this.scoring.hits++;
        }
      } else {
        const p = this.player;
        const r = halfW + p.radius;
        if (p.alive && b.time > 0.05 && pointSegmentDistSq(p.pos, b.origin, end, _tOut) <= r * r) {
          this.damagePlayer(dmg, 'beam', b.origin);
          b.impacts.push(_c.copy(b.origin).lerp(end, _tOut[0]).clone());
        }
      }
    }
    for (const b of this.beams) if (!b.alive) this.emit({ type: 'beamEnd', beamId: b.id, team: b.team });
    this.beams = this.beams.filter((b) => b.alive);
  }

  private beamHit(b: Beam, s: Ship, dmg: number, at: Vector3, sub: number): void {
    const key = s.id * 64 + (sub + 1);
    const last = b.hitThrottle.get(key) ?? -1;
    const emit = this.time - last >= 0.09;
    if (emit) b.hitThrottle.set(key, this.time);
    if (b.impacts.length < 10) b.impacts.push(at.clone());
    this.damageEnemy(s, dmg, 'beam', at, sub, emit);
  }

  // ───────────── ダメージ ─────────────

  damageEnemy(ship: Ship, amount: number, type: DamageType, at: Vector3, subIndex: number, emit: boolean): void {
    if (!ship.targetable) return;
    let blocked = ship.invulnerable;
    let shield = false;
    let isSub = false;
    if (!blocked) {
      if (subIndex >= 0) {
        const sub = ship.subsystems[subIndex];
        isSub = true;
        if (sub.def.protectedByShield && ship.shieldBlocks) {
          blocked = true;
        } else {
          sub.hp -= amount * HULL_MUL[type];
          if (!ship.shieldBlocks) ship.hull = Math.max(0, ship.hull - amount * SUBSYSTEM_HULL_SHARE * HULL_MUL[type]);
          if (sub.hp <= 0) this.destroySubsystem(ship, sub);
        }
      } else if (ship.shieldBlocks) {
        blocked = true;
      } else {
        const r = applyDamage(ship, amount, type);
        shield = r.absorbed || r.shieldDamage > 0;
      }
    }
    ship.lastHitTime = this.time;
    if (emit) {
      this.emit({
        type: 'hit',
        pos: at.clone(),
        targetId: ship.id,
        targetTeam: 'enemy',
        shield: shield || blocked,
        damage: amount,
        blocked,
        subsystem: isSub,
        damageType: type,
      });
    }
    if (blocked && ship.shieldBlocks && this.blockedHintTimer <= 0) {
      this.blockedHintTimer = 2.5;
      this.emit({ type: 'shieldBlocked', pos: at.clone() });
    }
    if (ship.hull <= 0 && ship.kind !== 'dreadnought') this.killShip(ship, this.player);
  }

  private destroySubsystem(ship: Ship, sub: Subsystem): void {
    sub.destroyed = true;
    sub.hp = 0;
    const { points, combo } = this.scoring.addKill(sub.def.score);
    this.emit({ type: 'subsystemDestroyed', shipId: ship.id, index: sub.index, subType: sub.def.type, pos: sub.worldPos.clone(), score: points, combo });
    // 戦艦の部位はときどき修理アイテムを落とす（シールド発生装置は必ず）
    if (sub.def.type !== 'core' && (sub.def.type === 'generator' || this.rng.next() < 0.35)) this.dropPickup(sub.worldPos, ship.vel);
    // 部位の破壊は船体にもひびく
    if (!ship.shieldBlocks || sub.def.type === 'generator') ship.hull = Math.max(ship.def?.size === 'BOSS' ? 1 : 0, ship.hull - ship.hullMax * 0.03);
  }

  damagePlayer(amount: number, type: DamageType, from: Vector3): void {
    const p = this.player;
    if (!p.alive || p.invuln > 0 || p.invulnerable) return;
    // ボスをたおしたあとの大爆発の最中や作戦終了後は、もうやられない
    if (this.director.finished || (this.boss && this.boss.dyingTime >= 0)) return;
    const r = applyDamage(p, amount, type);
    p.lastHitTime = this.time;
    this.scoring.damageTaken += amount;
    if (this.playerHitEventTimer <= 0 || r.hullDamage > 3) {
      this.playerHitEventTimer = 0.08;
      this.emit({ type: 'playerHit', damage: amount, shield: r.absorbed, from: from.clone() });
    }
    if (p.hull <= 0) {
      p.alive = false;
      this.weapons.beam && (this.weapons.beam.time = this.weapons.beam.duration);
      this.emit({ type: 'playerDown', pos: p.pos.clone() });
    }
  }

  killShip(ship: Ship, _killer: Ship | null): void {
    if (!ship.alive) return;
    ship.alive = false;
    ship.dying = false;
    if (ship.team === 'player') return;
    const def = ship.def!;
    const { points, combo } = this.scoring.addKill(def.score);
    this.emit({
      type: 'kill',
      id: ship.id,
      kind: ship.kind,
      pos: ship.pos.clone(),
      vel: ship.vel.clone(),
      size: def.size,
      score: points,
      combo,
      radius: ship.radius,
    });
    if (this.rng.next() < def.dropChance) this.dropPickup(ship.pos, ship.vel);
    if (this.boss && ship === this.boss.ship) this.director.onBossKilled();
  }

  private dropPickup(pos: Vector3, vel: Vector3): void {
    const pk = new Pickup(this.nextId++, 'repair');
    pk.pos.copy(pos);
    pk.prev.copy(pos);
    pk.vel.copy(vel).multiplyScalar(0.2);
    this.pickups.push(pk);
  }

  /** スコアなしで消える（時間切れのミサイルなど） */
  destroyQuietly(ship: Ship): void {
    ship.alive = false;
    this.emit({ type: 'explosion', pos: ship.pos.clone(), radius: 6, size: 'S' });
  }

  missileImpact(ship: Ship, damage: number): void {
    ship.alive = false;
    this.damagePlayer(damage, 'explosive', ship.pos);
    this.emit({ type: 'explosion', pos: ship.pos.clone(), radius: 14, size: 'S' });
  }

  empBurst(pos: Vector3, radius: number, damage: number, stun: number): void {
    this.emit({ type: 'emp', pos: pos.clone(), radius });
    for (const s of this.ships) {
      if (s.team !== 'enemy' || !s.targetable) continue;
      const d = s.pos.distanceTo(pos) - s.radius;
      if (d > radius) continue;
      if (s.kind === 'missile') {
        this.killShip(s, this.player);
        continue;
      }
      if (!s.shieldBlocks) s.shield = 0;
      if (s.kind === 'fighter' || s.kind === 'gunboat') s.stun = stun;
      this.damageEnemy(s, damage, 'plasma', s.pos, -1, true);
    }
  }

  // ───────────── 接触・アイテム ─────────────

  private playerContacts(): void {
    const p = this.player;
    for (const s of this.ships) {
      if (s === p || !s.alive) continue;
      if (s.layout) {
        // 戦艦の船体：押し戻し＋少しダメージ
        if (p.pos.distanceTo(s.pos) > s.radius + p.radius + 50) continue;
        _l0.subVectors(p.pos, s.pos).applyQuaternion(s.invQuat);
        for (const b of s.layout.blocks) {
          const pen = boxPenetration(_l0, b.c, halfSize(b.s), p.radius, _push);
          if (pen > 0) {
            _push.applyQuaternion(s.quat);
            p.pos.addScaledVector(_push, pen + 0.5);
            this.flight.cancelVelocityAlong(_push);
            p.vel.addScaledVector(_push, Math.max(0, -p.vel.dot(_push)));
            if (p.bumpCooldown <= 0) {
              p.bumpCooldown = 0.6;
              this.emit({ type: 'bump', pos: p.pos.clone() });
              this.damagePlayer(6, 'laser', s.pos);
            }
            _l0.subVectors(p.pos, s.pos).applyQuaternion(s.invQuat);
          }
        }
      } else if (s.team === 'enemy' && s.kind !== 'missile' && s.targetable) {
        // 戦闘機・砲艦への体当たり
        const r = s.radius + p.radius * 0.8;
        if (p.pos.distanceToSquared(s.pos) < r * r) {
          this.damageEnemy(s, s.kind === 'fighter' ? 999 : 60, 'explosive', s.pos, -1, true);
          this.damagePlayer(s.kind === 'fighter' ? 10 : 20, 'explosive', s.pos);
        }
      }
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (const pk of this.pickups) {
      pk.life -= dt;
      if (pk.life <= 0) pk.alive = false;
      if (!pk.alive) continue;
      _a.subVectors(p.pos, pk.pos);
      const d = _a.length();
      if (p.alive && d < 260) pk.vel.lerp(_a.normalize().multiplyScalar(420).add(p.vel), Math.min(1, 6 * dt));
      else pk.vel.multiplyScalar(1 - 0.5 * dt);
      pk.pos.addScaledVector(pk.vel, dt);
      if (p.alive && d < p.radius + 14) {
        pk.alive = false;
        p.hull = Math.min(p.hullMax, p.hull + p.hullMax * 0.3);
        p.shield = p.shieldMax;
        this.emit({ type: 'pickup', kind: pk.kind, pos: pk.pos.clone() });
      }
    }
  }

  private cleanup(): void {
    if (this.projectiles.some((p) => !p.alive)) this.projectiles = this.projectiles.filter((p) => p.alive);
    if (this.pickups.some((p) => !p.alive)) this.pickups = this.pickups.filter((p) => p.alive);
    if (this.ships.some((s) => !s.alive && s !== this.player)) {
      this.ships = this.ships.filter((s) => {
        if (s.alive || s === this.player) return true;
        this.shipById.delete(s.id);
        return false;
      });
    }
  }

  // ───────────── 便利 ─────────────

  /** プレイヤーから見た目標の方向（HUD・ボット用） */
  playerAxes(fwd: Vector3, up: Vector3, right: Vector3): void {
    forwardOf(this.player.quat, fwd);
    upOf(this.player.quat, up);
    rightOf(this.player.quat, right);
  }

  targetVelocity(ref: TargetRef, out: Vector3): Vector3 {
    const s = this.shipById.get(ref.shipId);
    return s ? out.copy(s.vel) : out.set(0, 0, 0);
  }

  /** 目標の未来位置（HUD のリードマーカー用） */
  leadFor(ref: TargetRef, speed: number, out: Vector3): boolean {
    if (!resolveTarget(this, ref, _a)) return false;
    this.targetVelocity(ref, _tv);
    leadPoint(this.player.pos, this.player.vel, _a, _tv, speed, out);
    return true;
  }
}

const halfCache = new WeakMap<readonly number[], number[]>();
function halfSize(s: readonly number[]): number[] {
  let h = halfCache.get(s);
  if (!h) {
    h = [s[0] / 2, s[1] / 2, s[2] / 2];
    halfCache.set(s, h);
  }
  return h;
}
