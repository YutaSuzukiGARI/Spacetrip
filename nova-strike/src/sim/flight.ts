import { Vector3 } from 'three';
import type { ShipStats } from '../data/types';
import { clamp, damp, dampFactor, forwardOf, integrateLocalRotation, rightOf, UP } from '../core/mathx';
import type { Ship } from './entities';

/** 1 ステップぶんのプレイヤーの操作（入力デバイスやボットから作る） */
export interface PlayerInput {
  /** -1〜1。右・上が正 */
  steerX: number;
  steerY: number;
  /** -1〜1。右ロールが正 */
  roll: number;
  boost: boolean;
  brake: boolean;
  firePrimary: boolean;
  fireSecondary: boolean;
  /** 回避ロール（押した瞬間だけ -1 / 1） */
  dodge: number;
  /** 目標切替（押した瞬間だけ true） */
  cycleTarget: boolean;
}

export const emptyInput = (): PlayerInput => ({
  steerX: 0,
  steerY: 0,
  roll: 0,
  boost: false,
  brake: false,
  firePrimary: false,
  fireSecondary: false,
  dodge: 0,
  cycleTarget: false,
});

export const BOOST_DRAIN = 30;
export const BOOST_REGEN = 22;
export const DODGE_TIME = 0.55;
export const DODGE_INVULN = 0.42;
export const DODGE_COOLDOWN = 1.05;
export const DODGE_SPEED = 190;

const _fwd = new Vector3();
const _right = new Vector3();
const _desired = new Vector3();
const _omega = new Vector3();

/** プレイヤー戦艦の飛行モデル（アーケード寄り。少しだけ横すべりする） */
export class PlayerFlight {
  boostEnergy: number;
  boostLock = false;
  private boostIdle = 0;
  dodgeTime = 0;
  dodgeCooldown = 0;
  dodgeDir = 0;
  private dodgeVel = new Vector3();
  private baseVel = new Vector3();
  /** 姿勢アシスト（ロール入力がないとき水平に戻す） */
  levelAssist = true;

  constructor(private stats: ShipStats) {
    this.boostEnergy = stats.boostCapacity;
  }

  /** 出撃時：巡航速度で機首方向へ進んでいる状態にする */
  launch(ship: Ship): void {
    ship.speed = this.stats.cruise;
    forwardOf(ship.quat, _fwd);
    this.baseVel.copy(_fwd).multiplyScalar(ship.speed);
    ship.vel.copy(this.baseVel);
  }

  /** 船体にぶつかったとき：めり込む向きの速度を消す */
  cancelVelocityAlong(normal: Vector3): void {
    const d = this.baseVel.dot(normal);
    if (d < 0) this.baseVel.addScaledVector(normal, -d * 1.3);
  }

  get boostRatio(): number {
    return this.boostEnergy / this.stats.boostCapacity;
  }

  update(ship: Ship, input: PlayerInput, dt: number, events: { dodge: (dir: number) => void }): void {
    const st = this.stats;
    // ブースト
    const wantBoost = input.boost && !input.brake;
    if (this.boostLock && this.boostEnergy > st.boostCapacity * 0.2) this.boostLock = false;
    const boosting = wantBoost && !this.boostLock && this.boostEnergy > 0;
    if (boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - BOOST_DRAIN * dt);
      if (this.boostEnergy <= 0) this.boostLock = true;
      this.boostIdle = 0;
    } else {
      this.boostIdle += dt;
      if (this.boostIdle > 0.6) this.boostEnergy = Math.min(st.boostCapacity, this.boostEnergy + BOOST_REGEN * dt);
    }
    ship.boosting = boosting;

    // 旋回：ブレーキ中は小回り、ブースト中は大回り
    const turn = st.turn * (input.brake ? 1.4 : 1) * (boosting ? 0.8 : 1);
    _omega.set(-input.steerY * turn, -input.steerX * turn * 0.92, input.roll * 2.8);
    if (this.levelAssist && Math.abs(input.roll) < 0.1) {
      forwardOf(ship.quat, _fwd);
      rightOf(ship.quat, _right);
      const horizon = 1 - Math.abs(_fwd.dot(UP));
      _omega.z += clamp(_right.dot(UP), -1, 1) * 1.8 * horizon;
    }
    const resp = 9;
    ship.angVel.x = damp(ship.angVel.x, _omega.x, resp, dt);
    ship.angVel.y = damp(ship.angVel.y, _omega.y, resp, dt);
    ship.angVel.z = damp(ship.angVel.z, _omega.z, resp * 0.8, dt);
    integrateLocalRotation(ship.quat, ship.angVel, dt);

    // 速さ
    const target = boosting ? st.boost : input.brake ? st.cruise * 0.45 : st.cruise;
    ship.speed = damp(ship.speed, target, boosting ? 2.6 : input.brake ? 3 : 1.6, dt);

    // 回避ロール
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (input.dodge !== 0 && this.dodgeCooldown <= 0 && this.dodgeTime <= 0) {
      this.dodgeTime = DODGE_TIME;
      this.dodgeDir = Math.sign(input.dodge);
      this.dodgeCooldown = DODGE_COOLDOWN;
      ship.invuln = Math.max(ship.invuln, DODGE_INVULN);
      rightOf(ship.quat, _right);
      this.dodgeVel.copy(_right).multiplyScalar(DODGE_SPEED * this.dodgeDir);
      events.dodge(this.dodgeDir);
    }
    if (this.dodgeTime > 0) {
      this.dodgeTime = Math.max(0, this.dodgeTime - dt);
      ship.spin = this.dodgeDir * Math.PI * 2 * (1 - this.dodgeTime / DODGE_TIME);
    } else {
      ship.spin = 0;
    }
    this.dodgeVel.multiplyScalar(1 - dampFactor(4.5, dt));

    // 速度：機首方向へ少し遅れて向く（横すべり）＋回避ロールの横移動
    forwardOf(ship.quat, _fwd);
    _desired.copy(_fwd).multiplyScalar(ship.speed);
    this.baseVel.lerp(_desired, dampFactor(boosting ? 7 : 5, dt));
    ship.vel.copy(this.baseVel).add(this.dodgeVel);

    // 見た目の傾き
    ship.bank = damp(ship.bank, clamp(-ship.angVel.y * 0.55, -0.85, 0.85), 6, dt);
  }
}
