import { Vector3 } from 'three';
import { forwardOf, rotateTowards } from '../core/mathx';
import { Beam, type CapitalAI, type Ship } from './entities';
import type { World } from './world';

export const CANNON_CHARGE = 3.0;
export const CANNON_FIRE = 2.2;
export const CANNON_INTERVAL = 15;
export const PHASE3_HULL = 0.35;
export const DEATH_TIME = 4.6;

const _to = new Vector3();
const _up = new Vector3(0, 1, 0);
const _fwd = new Vector3();

/**
 * ボス（超弩級戦艦）のフェーズと大技。
 * 1: シールド（発生装置 2 基を壊すまで船体は無敵）
 * 2: シールド消失、格納庫から戦闘機、主砲チャージ
 * 3: 船体 35% 以下で動力炉が露出、ミサイル弾幕
 */
export class BossController {
  phase = 1;
  cannonState: 'idle' | 'charging' | 'firing' = 'idle';
  cannonTimer = 0;
  private nextCannon = 9;
  /** 主砲の向き（ワールド） */
  readonly cannonDir = new Vector3();
  readonly cannonOrigin = new Vector3();
  private cannonBeam: Beam | null = null;
  private missileTimer = 0;
  dyingTime = -1;
  private chainTimer = 0;
  private broken = false;
  finished = false;

  constructor(readonly ship: Ship) {
    ship.shieldBlocks = true;
  }

  private get ai(): CapitalAI {
    return this.ship.ai as CapitalAI;
  }

  private sub(type: string) {
    return this.ship.subsystems.filter((s) => s.def.type === type);
  }

  get cannonAlive(): boolean {
    return this.sub('cannon').some((s) => !s.destroyed);
  }

  /** 主砲の予告線を出すか（描画・HUD・ボット用） */
  get telegraphing(): boolean {
    return this.cannonState === 'charging';
  }

  update(world: World, dt: number): void {
    const ship = this.ship;
    if (this.dyingTime >= 0) return this.updateDeath(world, dt);

    // フェーズ遷移
    if (this.phase === 1 && this.sub('generator').every((s) => s.destroyed)) {
      this.phase = 2;
      ship.shieldBlocks = false;
      this.ai.hangarsActive = true;
      this.ai.fireRateMul = 1.15;
      this.nextCannon = 6;
      world.emit({ type: 'bossPhase', phase: 2 });
    }
    if (this.phase === 2 && ship.hull <= ship.hullMax * PHASE3_HULL) {
      this.phase = 3;
      for (const s of this.sub('core')) s.hidden = false;
      this.ai.fireRateMul = 1.35;
      this.missileTimer = 2;
      world.emit({ type: 'bossPhase', phase: 3 });
    }
    if (ship.hull <= 0 || this.sub('core').some((s) => s.destroyed)) {
      this.startDeath(world);
      return;
    }

    // 主砲
    const cannon = this.sub('cannon')[0];
    if (this.phase >= 2 && cannon && !cannon.destroyed) {
      this.cannonOrigin.copy(cannon.worldPos);
      this.cannonTimer += dt;
      if (this.cannonState === 'idle' && this.cannonTimer >= this.nextCannon && world.player.alive) {
        this.cannonState = 'charging';
        this.cannonTimer = 0;
        this.cannonDir.subVectors(world.player.pos, this.cannonOrigin).normalize();
        world.emit({ type: 'bossCannonCharge' });
      } else if (this.cannonState === 'charging') {
        // 最後の 0.7 秒は向きを固定（よけるチャンス）
        if (this.cannonTimer < CANNON_CHARGE - 0.7) this.track(world, 0.5, dt);
        if (this.cannonTimer >= CANNON_CHARGE) {
          this.cannonState = 'firing';
          this.cannonTimer = 0;
          const b = new Beam(world.nextId++, 'enemy', ship.id, 4200, 34, 45 * world.difficulty.enemyDamage, CANNON_FIRE, 0xff2a3a, 1);
          b.follow = false;
          b.origin.copy(this.cannonOrigin);
          b.dir.copy(this.cannonDir);
          world.beams.push(b);
          this.cannonBeam = b;
          world.emit({ type: 'beamStart', beamId: b.id, team: 'enemy', charge: 1 });
          world.emit({ type: 'bossCannonFire' });
        }
      } else if (this.cannonState === 'firing') {
        this.track(world, 0.045, dt);
        if (this.cannonBeam) {
          this.cannonBeam.origin.copy(this.cannonOrigin);
          this.cannonBeam.dir.copy(this.cannonDir);
        }
        if (this.cannonTimer >= CANNON_FIRE) {
          this.cannonState = 'idle';
          this.cannonTimer = 0;
          this.nextCannon = CANNON_INTERVAL - (this.phase === 3 ? 4 : 0);
          this.cannonBeam = null;
        }
      }
    } else if (this.cannonState !== 'idle') {
      // 主砲が壊れたら中断
      this.cannonState = 'idle';
      if (this.cannonBeam) this.cannonBeam.time = this.cannonBeam.duration;
      this.cannonBeam = null;
    }

    // ミサイル弾幕
    if (this.phase === 3) {
      this.missileTimer -= dt;
      if (this.missileTimer <= 0) {
        this.missileTimer = 9;
        this.launchMissiles(world, 4);
      }
    }
  }

  private track(world: World, rate: number, dt: number): void {
    _to.subVectors(world.player.pos, this.cannonOrigin).normalize();
    const angle = this.cannonDir.angleTo(_to);
    if (angle > 1e-4) {
      const t = Math.min(1, (rate * dt) / angle);
      this.cannonDir.lerp(_to, t).normalize();
    }
  }

  private launchMissiles(world: World, count: number): void {
    const ship = this.ship;
    forwardOf(ship.quat, _fwd);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const pos = new Vector3(side * 60, 80, -100 - i * 40).applyQuaternion(ship.quat).add(ship.pos);
      const dir = new Vector3(side * 0.6, 1, 0).applyQuaternion(ship.quat).normalize();
      const m = world.spawnEnemy('missile', pos, dir);
      m.speed = 90;
      rotateTowards(m.quat, dir, _up, 1);
    }
    world.emit({ type: 'bossMissiles', count });
  }

  private startDeath(world: World): void {
    const ship = this.ship;
    this.dyingTime = 0;
    ship.dying = true;
    ship.invulnerable = true;
    ship.shieldBlocks = false;
    this.cannonState = 'idle';
    if (this.cannonBeam) this.cannonBeam.time = this.cannonBeam.duration;
    world.emit({ type: 'bossDying', pos: ship.pos.clone() });
  }

  private updateDeath(world: World, dt: number): void {
    const ship = this.ship;
    this.dyingTime += dt;
    this.chainTimer -= dt;
    const layout = ship.layout!;
    if (this.chainTimer <= 0 && this.dyingTime < DEATH_TIME - 0.4) {
      this.chainTimer = world.rng.range(0.07, 0.2);
      const b = world.rng.pick(layout.blocks);
      const p = new Vector3(
        b.c[0] + (world.rng.next() - 0.5) * b.s[0],
        b.c[1] + (world.rng.next() - 0.5) * b.s[1],
        b.c[2] + (world.rng.next() - 0.5) * b.s[2],
      )
        .applyQuaternion(ship.quat)
        .add(ship.pos);
      world.emit({ type: 'bossChain', pos: p, size: world.rng.next() < 0.25 ? 'L' : 'M' });
    }
    if (!this.broken && this.dyingTime >= DEATH_TIME * 0.5) {
      this.broken = true;
      world.emit({ type: 'bossBreak', id: ship.id });
    }
    if (this.dyingTime >= DEATH_TIME && !this.finished) {
      this.finished = true;
      world.killShip(ship, null);
    }
  }
}
