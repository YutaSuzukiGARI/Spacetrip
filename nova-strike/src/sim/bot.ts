import { Vector3 } from 'three';
import { angleBetween, clamp, forwardOf } from '../core/mathx';
import type { TargetRef } from './entities';
import { emptyInput, type PlayerInput } from './flight';
import { forEachCandidate, refOf, resolveTarget } from './targeting';
import type { World } from './world';

const _fwd = new Vector3();
const _to = new Vector3();
const _local = new Vector3();
const _lead = new Vector3();
const _tmp = new Vector3();

/**
 * 自動操縦。テスト（全フレームで作戦をクリアできるか）とタイトル画面のデモに使う。
 * 人間と同じ PlayerInput を作るだけで、ルールには手を出さない。
 */
export class Bot {
  private target: TargetRef | null = null;
  private retarget = 0;
  private holdTime = 0;
  private dodgeCooldown = 0;
  private evadeTimer = 0;
  private secTimer = 4;
  private readonly evadeDir = new Vector3();

  think(world: World, dt: number): PlayerInput {
    const input = emptyInput();
    const p = world.player;
    if (!p.alive) return input;
    forwardOf(p.quat, _fwd);
    this.retarget -= dt;
    this.dodgeCooldown -= dt;

    if (!resolveTarget(world, this.target) || this.retarget <= 0) {
      this.target = this.pickTarget(world);
      this.retarget = 1.5;
    }

    // ボスの主砲：予告線・ビームから横へ逃げる
    const boss = world.boss;
    let escape: Vector3 | null = null;
    if (boss && boss.cannonState !== 'idle') {
      _tmp.subVectors(p.pos, boss.cannonOrigin);
      const along = _tmp.dot(boss.cannonDir);
      const off = _tmp.addScaledVector(boss.cannonDir, -along);
      const d = off.length();
      if (d < 260) {
        if (d < 1) off.set(0, 1, 0);
        escape = p.pos.clone().addScaledVector(off.normalize(), 600);
        input.boost = true;
        if (d < 60 && this.dodgeCooldown <= 0) {
          _local.copy(off).applyQuaternion(p.invQuat);
          input.dodge = _local.x < 0 ? 1 : -1;
          this.dodgeCooldown = 1.2;
        }
      }
    }

    let aimTo: Vector3 | null = null;
    if (this.target && resolveTarget(world, this.target, _to)) {
      const speed = this.projectileSpeed(world);
      world.leadFor(this.target, speed, _lead);
      aimTo = _lead.clone();
    }

    // 戦艦の船体にぶつかりそうなら離れる
    for (const s of world.ships) {
      if (!s.layout || !s.alive) continue;
      _tmp.subVectors(p.pos, s.pos);
      const d = _tmp.length();
      if (d < s.radius * 0.55 + 140 && this.evadeTimer <= 0) {
        this.evadeTimer = 2.2;
        this.evadeDir.copy(_tmp).normalize().add(new Vector3(0, 0.8, 0)).normalize();
      }
    }
    if (this.evadeTimer > 0) {
      this.evadeTimer -= dt;
      aimTo = _tmp.copy(p.pos).addScaledVector(this.evadeDir, 500).clone();
    }

    if (escape) aimTo = escape;
    if (aimTo) {
      _local.subVectors(aimTo, p.pos);
      const dist = _local.length();
      const ang = angleBetween(_local, _fwd);
      _local.normalize().applyQuaternion(p.invQuat);
      // 右は -X、上は +Y。真後ろなら大きく回る
      input.steerX = clamp(-_local.x * 4 + (_local.z < -0.2 ? 1 : 0), -1, 1);
      input.steerY = clamp(_local.y * 4, -1, 1);
      input.brake = ang > 0.9 && dist < 900;
      input.boost = input.boost || (dist > 1300 && ang < 0.4);
      this.fire(world, input, ang, dist, dt);
    } else {
      input.steerX = 0.3;
    }
    this.secTimer -= dt;
    if (world.weapons.secCharges > 0 && this.target && aimTo && this.secTimer <= 0) {
      input.fireSecondary = true;
      this.secTimer = 6;
    }
    return input;
  }

  private projectileSpeed(world: World): number {
    const w = world.weapons.primary;
    return w.kind === 'beam' ? 1e5 : w.kind === 'missile' ? w.maxSpeed : w.speed;
  }

  private fire(world: World, input: PlayerInput, ang: number, dist: number, dt: number): void {
    const w = world.weapons.primary;
    switch (w.kind) {
      case 'repeater':
        input.firePrimary = ang < 0.08 && dist < w.range && world.weapons.overheated <= 0;
        break;
      case 'scatter':
        input.firePrimary = ang < 0.1 && dist < w.range * 0.9;
        break;
      case 'beam': {
        // ためて、ねらいが合ったらはなす
        const ready = world.weapons.charge >= w.fullCharge * 0.95;
        if (world.weapons.beam) {
          input.firePrimary = false;
        } else if (!ready) {
          input.firePrimary = true;
        } else {
          input.firePrimary = !(ang < 0.05 && dist < w.range);
        }
        break;
      }
      case 'missile': {
        this.holdTime += dt;
        const locks = world.weapons.locks.length;
        input.firePrimary = !(locks >= 3 || (locks > 0 && this.holdTime > 1.4)) && world.weapons.ammo > 0;
        if (!input.firePrimary) this.holdTime = 0;
        break;
      }
    }
  }

  private pickTarget(world: World): TargetRef | null {
    let best: TargetRef | null = null;
    let bestScore = Infinity;
    const p = world.player;
    forEachCandidate(world, (c) => {
      const d = c.pos.distanceTo(p.pos);
      // 戦闘機に追われていたら先に戦闘機、それ以外は弱点優先
      let score = d / c.priority;
      if (c.sub?.def.protectedByShield && c.ship.shieldBlocks) score *= 50;
      const beam = world.weapons.primary.kind === 'beam';
      if (c.ship.kind === 'fighter' && d < 700) score *= beam ? 1.5 : 0.4;
      if (c.ship.kind === 'missile' && d < 600) score *= 0.3;
      // ボスのシールドが消えたら、ボスを最優先（ザコを追いかけて離れすぎない）
      const boss = world.boss;
      if (boss && !boss.ship.shieldBlocks && c.ship !== boss.ship && c.ship.kind !== 'missile') score *= d < 250 ? 1.5 : 6;
      if (score < bestScore) {
        bestScore = score;
        best = refOf(c);
      }
    });
    return best;
  }
}
