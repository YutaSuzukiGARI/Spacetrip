import { Vector3 } from 'three';
import { getFrame } from '../data/frames';
import { PRIMARIES, SECONDARIES, type PrimaryDef, type SecondaryDef } from '../data/weapons';
import type { Loadout } from '../data/types';
import { forwardOf, lerp, randomInCone, rightOf, upOf } from '../core/mathx';
import { Beam, type TargetRef } from './entities';
import type { PlayerInput } from './flight';
import { findTargetInCone, refOf, resolveTarget } from './targeting';
import type { World } from './world';

const _fwd = new Vector3();
const _up = new Vector3();
const _right = new Vector3();
const _muzzle = new Vector3();
const _dir = new Vector3();
const _vel = new Vector3();
const _tmp = new Vector3();

export const LOCK_HOLD_TAP = 0.22;

/** プレイヤーの主砲・副兵装の実行時の状態 */
export class PlayerWeapons {
  readonly primary: PrimaryDef;
  readonly secondary: SecondaryDef;
  private readonly muzzles: [number, number, number][];
  private readonly secMuzzles: [number, number, number][];
  private muzzleIndex = 0;

  /** リピーターの熱（0〜1）とオーバーヒートの残り時間 */
  heat = 0;
  overheated = 0;
  cooldown = 0;
  /** ビームのため時間 */
  charge = 0;
  charging = false;
  beam: Beam | null = null;
  /** ミサイル */
  locks: TargetRef[] = [];
  private lockTimer = 0;
  ammo = 0;
  private reloadTimer = 0;
  private holdTime = 0;
  private prevFire = false;
  /** 副兵装 */
  secCharges: number;
  secTimer = 0;
  private prevSec = false;

  constructor(loadout: Loadout) {
    this.primary = PRIMARIES[loadout.primary];
    this.secondary = SECONDARIES[loadout.secondary];
    const f = getFrame(loadout.frame);
    this.muzzles = f.hardpoints.primary;
    this.secMuzzles = f.hardpoints.secondary;
    this.secCharges = this.secondary.charges;
    if (this.primary.kind === 'missile') this.ammo = this.primary.ammo;
  }

  /** ビームのため具合（0〜1、発射できる量に達していれば minReached） */
  get chargeRatio(): number {
    return this.primary.kind === 'beam' ? Math.min(1, this.charge / this.primary.fullCharge) : 0;
  }

  get secRechargeRatio(): number {
    return this.secCharges >= this.secondary.charges ? 1 : this.secTimer / this.secondary.recharge;
  }

  /** いま撃つと弾が向かう敵（リピーターの照準の表示用）。いなければ null */
  aimLock(world: World): TargetRef | null {
    const w = this.primary;
    if (w.kind !== 'repeater' || !world.player.alive) return null;
    return world.aimDirection(world.player.pos, forwardOf(world.player.quat, _fwd), w.speed, w.range, _dir, w.assist, w.nearAssist);
  }

  update(world: World, input: PlayerInput, dt: number): void {
    const ship = world.player;
    if (!ship.alive) return;
    forwardOf(ship.quat, _fwd);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const fire = input.firePrimary;
    this.holdTime = fire ? this.holdTime + dt : 0;

    switch (this.primary.kind) {
      case 'repeater': {
        const w = this.primary;
        if (this.overheated > 0) {
          this.overheated -= dt;
          if (this.overheated <= 0) this.heat = 0.35;
        } else {
          this.heat = Math.max(0, this.heat - w.coolRate * dt * (fire ? 0.35 : 1));
          while (fire && this.cooldown <= 0 && this.overheated <= 0) {
            this.fireBolt(world, w.speed, w.range, w.damage, w.spread, 'bolt', 'repeater', w.boltRadius, w);
            this.cooldown += 1 / w.rate;
            this.heat += w.heatPerShot;
            if (this.heat >= 1) {
              this.heat = 1;
              this.overheated = w.overheatTime;
              world.emit({ type: 'overheat' });
            }
          }
        }
        break;
      }
      case 'scatter': {
        const w = this.primary;
        if (fire && this.cooldown <= 0) {
          this.cooldown = 1 / w.rate;
          world.aimDirection(this.nextMuzzle(world, _muzzle), _fwd, w.speed, w.range, _dir);
          const base = _tmp.copy(_dir);
          for (let i = 0; i < w.pellets; i++) {
            const d = randomInCone(base, w.cone, world.rng.next(), world.rng.next(), _vel);
            this.spawnBolt(world, _muzzle, d, w.speed, w.range, w.damage, 'pellet');
          }
          world.scoring.shots += w.pellets;
          world.emit({ type: 'fire', weapon: 'scatter', pos: _muzzle.clone(), dir: base.clone(), team: 'player', ownerId: ship.id, color: world.glowColor });
        }
        break;
      }
      case 'beam': {
        const w = this.primary;
        if (this.beam && !this.beam.alive) {
          this.beam = null;
          this.cooldown = w.cooldown;
        }
        if (this.beam) break;
        if (fire && this.cooldown <= 0) {
          if (!this.charging) {
            this.charging = true;
            this.charge = 0;
            world.emit({ type: 'chargeStart' });
          }
          this.charge = Math.min(w.fullCharge, this.charge + dt);
        } else if (this.charging && !fire) {
          this.charging = false;
          if (this.charge >= w.minCharge) {
            const level = (this.charge - w.minCharge) / (w.fullCharge - w.minCharge);
            this.fireBeam(world, level);
          } else {
            world.emit({ type: 'chargeCancel' });
            // 短く押したら小さな光弾
            this.fireBolt(world, w.tapSpeed, w.range * 0.6, w.tapDamage, 0, 'tap', 'beamTap', 2.2);
            this.cooldown = w.tapCooldown;
          }
          this.charge = 0;
        }
        break;
      }
      case 'missile': {
        const w = this.primary;
        if (this.ammo < w.ammo) {
          this.reloadTimer += dt;
          if (this.reloadTimer >= w.reload) {
            this.reloadTimer = 0;
            this.ammo++;
          }
        }
        // 無効になったロックを外す
        this.locks = this.locks.filter((l) => resolveTarget(world, l));
        if (fire) {
          this.lockTimer += dt;
          if (this.lockTimer >= w.lockInterval && this.locks.length < Math.min(w.maxLocks, this.ammo)) {
            const c = findTargetInCone(world, ship.pos, _fwd, w.lockCone, w.lockRange, (c) =>
              this.locks.some((l) => l.shipId === c.ship.id && l.sub === (c.sub ? c.sub.index : -1)),
            );
            if (c) {
              this.locks.push(refOf(c));
              this.lockTimer = 0;
              world.emit({ type: 'lock', targetId: c.ship.id, count: this.locks.length });
            }
          }
        } else if (this.prevFire) {
          if (this.locks.length > 0) {
            this.fireMissiles(world, this.locks);
          } else if (this.ammo >= 2) {
            // ロックなし：ねらいの先へ 2 発
            const c = findTargetInCone(world, ship.pos, _fwd, w.lockCone * 1.5, w.lockRange);
            const ref = c ? refOf(c) : null;
            this.fireMissiles(world, [ref, ref]);
          }
          this.locks = [];
          this.lockTimer = w.lockInterval;
        }
        break;
      }
    }
    this.prevFire = fire;
    this.updateSecondary(world, input.fireSecondary, dt);
  }

  private nextMuzzle(world: World, out: Vector3): Vector3 {
    const m = this.muzzles[this.muzzleIndex++ % this.muzzles.length];
    return world.localToWorld(world.player, m, out);
  }

  private fireBolt(
    world: World,
    speed: number,
    range: number,
    damage: number,
    spread: number,
    kind: 'bolt' | 'tap',
    weapon: 'repeater' | 'beamTap',
    radius: number,
    guide?: { assist: number; nearAssist: number; homing: number },
  ): void {
    this.nextMuzzle(world, _muzzle);
    const ref = world.aimDirection(_muzzle, _fwd, speed, range, _dir, guide?.assist, guide?.nearAssist);
    if (spread > 0) randomInCone(_dir.clone(), spread, world.rng.next(), world.rng.next(), _dir);
    const p = this.spawnBolt(world, _muzzle, _dir, speed, range, damage, kind);
    p.radius = radius;
    if (ref && guide) {
      p.targetId = ref.shipId;
      p.targetSub = ref.sub;
      p.turnRate = guide.homing;
    }
    world.scoring.shots += 1;
    world.emit({ type: 'fire', weapon, pos: _muzzle.clone(), dir: _dir.clone(), team: 'player', ownerId: world.player.id, color: world.glowColor });
  }

  private spawnBolt(world: World, pos: Vector3, dir: Vector3, speed: number, range: number, damage: number, kind: 'bolt' | 'tap' | 'pellet') {
    const ship = world.player;
    const p = world.spawnProjectile('player', ship.id, kind, pos, _vel.copy(dir).multiplyScalar(speed).add(ship.vel));
    p.life = range / speed;
    p.damage = damage * world.playerStats.damageMul;
    p.damageType = this.primary.damageType;
    p.color = world.glowColor;
    p.radius = kind === 'pellet' ? 1.6 : 1.2;
    return p;
  }

  private fireBeam(world: World, level: number): void {
    const w = this.primary;
    if (w.kind !== 'beam') return;
    const b = new Beam(
      world.nextId++,
      'player',
      world.player.id,
      w.range,
      lerp(w.widthMin, w.widthMax, level),
      w.dps * world.playerStats.damageMul * lerp(0.75, 1.15, level),
      lerp(w.durationMin, w.durationMax, level),
      world.glowColor,
      level,
    );
    world.beams.push(b);
    world.updateBeamOrigin(b);
    world.scoring.shots += 1;
    this.beam = b;
    world.emit({ type: 'beamStart', beamId: b.id, team: 'player', charge: level });
  }

  private fireMissiles(world: World, targets: (TargetRef | null)[]): void {
    const w = this.primary;
    if (w.kind !== 'missile') return;
    const ship = world.player;
    upOf(ship.quat, _up);
    rightOf(ship.quat, _right);
    const n = Math.min(targets.length, this.ammo);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const m = this.muzzles[i % this.muzzles.length];
      world.localToWorld(ship, m, _muzzle);
      // 扇のように左右・上へ散ってから目標へ曲がる
      const spreadAngle = (0.35 + 0.12 * Math.floor(i / 2)) * side;
      _dir
        .copy(_fwd)
        .multiplyScalar(Math.cos(spreadAngle))
        .addScaledVector(_right, Math.sin(spreadAngle))
        .addScaledVector(_up, 0.25 + 0.08 * i)
        .normalize();
      const p = world.spawnProjectile('player', ship.id, 'missile', _muzzle, _vel.copy(_dir).multiplyScalar(w.speed * 0.55).add(ship.vel));
      p.life = w.lifetime;
      p.damage = w.damage * world.playerStats.damageMul;
      p.damageType = 'explosive';
      p.color = world.glowColor;
      p.radius = 2.2;
      p.turnRate = w.turnRate;
      p.maxSpeed = w.maxSpeed + ship.speed * 0.5;
      p.accel = 700;
      const t = targets[i];
      if (t) {
        p.targetId = t.shipId;
        p.targetSub = t.sub;
      }
      world.scoring.shots += 1;
    }
    this.ammo -= n;
    world.emit({ type: 'missileVolley', count: n });
    world.emit({ type: 'fire', weapon: 'missile', pos: ship.pos.clone(), dir: _fwd.clone(), team: 'player', ownerId: ship.id, color: world.glowColor });
  }

  private updateSecondary(world: World, pressed: boolean, dt: number): void {
    const w = this.secondary;
    if (this.secCharges < w.charges) {
      this.secTimer += dt;
      if (this.secTimer >= w.recharge) {
        this.secTimer = 0;
        this.secCharges++;
      }
    }
    const edge = pressed && !this.prevSec;
    this.prevSec = pressed;
    if (!edge || this.secCharges <= 0) return;
    this.secCharges--;
    const ship = world.player;
    forwardOf(ship.quat, _fwd);
    const dmg = world.playerStats.damageMul;
    switch (w.kind) {
      case 'torpedo': {
        world.localToWorld(ship, this.secMuzzles[0], _muzzle);
        const target = world.currentTarget ?? (() => {
          const c = findTargetInCone(world, ship.pos, _fwd, 0.5, 3500);
          return c ? refOf(c) : null;
        })();
        const p = world.spawnProjectile('player', ship.id, 'torpedo', _muzzle, _vel.copy(_fwd).multiplyScalar(w.speed + ship.speed * 0.7));
        p.life = 8;
        p.damage = w.damage * dmg;
        p.damageType = 'explosive';
        p.splash = w.splash;
        p.radius = 4;
        p.turnRate = w.turnRate;
        p.maxSpeed = w.speed + ship.speed * 0.7;
        p.color = world.glowColor;
        if (target) {
          p.targetId = target.shipId;
          p.targetSub = target.sub;
        }
        world.scoring.shots += 1;
        world.emit({ type: 'fire', weapon: 'torpedo', pos: _muzzle.clone(), dir: _fwd.clone(), team: 'player', ownerId: ship.id, color: world.glowColor });
        break;
      }
      case 'emp': {
        world.empBurst(ship.pos, w.radius, w.damage * dmg, w.stun);
        break;
      }
      case 'swarm': {
        const targets = world.nearestTargets(ship.pos, _fwd, 1900, 6);
        upOf(ship.quat, _up);
        rightOf(ship.quat, _right);
        for (let i = 0; i < w.count; i++) {
          const a = (i / w.count) * Math.PI * 2;
          _dir
            .copy(_fwd)
            .multiplyScalar(0.4)
            .addScaledVector(_right, Math.cos(a))
            .addScaledVector(_up, Math.sin(a))
            .normalize();
          world.localToWorld(ship, this.secMuzzles[0], _muzzle);
          const p = world.spawnProjectile('player', ship.id, 'micro', _muzzle, _vel.copy(_dir).multiplyScalar(w.speed * 0.5).add(ship.vel));
          p.life = 5;
          p.damage = w.damage * dmg;
          p.damageType = 'explosive';
          p.radius = 1.8;
          p.turnRate = w.turnRate;
          p.maxSpeed = w.speed + ship.speed * 0.6;
          p.accel = 900;
          p.color = world.glowColor;
          const t = targets[i % Math.max(1, targets.length)];
          if (t) {
            p.targetId = t.shipId;
            p.targetSub = t.sub;
          }
          world.scoring.shots += 1;
        }
        world.emit({ type: 'fire', weapon: 'swarm', pos: ship.pos.clone(), dir: _fwd.clone(), team: 'player', ownerId: ship.id, color: world.glowColor });
        break;
      }
    }
  }
}
