import { Quaternion, Vector3 } from 'three';
import type { CapitalLayout, EnemyDef, SubsystemDef } from '../data/enemies';
import type { DamageType } from '../data/types';
import type { ShipKind, Team } from './events';

/** 戦艦の部位（砲塔・シールド発生装置・格納庫・主砲・動力炉） */
export class Subsystem {
  hp: number;
  readonly hpMax: number;
  destroyed = false;
  hidden: boolean;
  /** ワールド座標（毎ステップ更新） */
  readonly worldPos = new Vector3();
  /** 外向きの向き（ローカル）。砲塔が船体の内側を撃たないようにする */
  readonly normal: Vector3;
  /** 砲塔のねらう向き（ローカル、描画で砲身を回す） */
  readonly aim = new Vector3(0, 0, 1);
  cooldown = 0;
  spawnTimer = 0;
  readonly spawned: number[] = [];

  constructor(
    readonly def: SubsystemDef,
    readonly index: number,
  ) {
    this.hp = this.hpMax = def.hp;
    this.hidden = def.hiddenUntilPhase !== undefined;
    const [x, y, z] = def.offset;
    // 中心線からの向き（上下方向を強めに）
    this.normal = new Vector3(x, y * 1.6, z * 0.15).normalize();
    this.cooldown = (index % 5) * 0.37;
  }

  get active(): boolean {
    return !this.destroyed && !this.hidden;
  }
}

export interface FighterAI {
  type: 'fighter';
  state: 'attack' | 'break';
  timer: number;
  breakDir: Vector3;
  cooldown: number;
  burst: number;
  /** 少しずつ違う動きにするための個性 */
  seed: number;
}
export interface GunboatAI {
  type: 'gunboat';
  cooldown: number;
  orbitSign: number;
}
export interface CapitalAI {
  type: 'capital';
  fireRateMul: number;
  hangarsActive: boolean;
  hangarInterval: number;
  hangarMax: number;
}
export interface MissileAI {
  type: 'missile';
  life: number;
}
export type AIState = FighterAI | GunboatAI | CapitalAI | MissileAI;

export class Ship {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly quat = new Quaternion();
  readonly invQuat = new Quaternion();
  readonly prevPos = new Vector3();
  readonly prevQuat = new Quaternion();
  /** ローカル角速度（x ピッチ、y ヨー、z ロール） */
  readonly angVel = new Vector3();
  speed = 0;
  radius: number;
  hull: number;
  hullMax: number;
  shield: number;
  shieldMax: number;
  shieldRegen: number;
  shieldDelay = 3;
  lastHitTime = -99;
  alive = true;
  /** ボスの撃破演出中 */
  dying = false;
  stun = 0;
  /** 回避ロールの無敵時間など */
  invuln = 0;
  /** 何をしても効かない（撃破演出中など） */
  invulnerable = false;
  /** ボスのシールド：船体と保護された部位を守る */
  shieldBlocks = false;
  readonly subsystems: Subsystem[] = [];
  ai: AIState | null = null;
  /** 描画用：旋回で機体を傾ける量（ラジアン）と回避ロールの回転 */
  bank = 0;
  spin = 0;
  boosting = false;
  /** 出現時刻 */
  spawnTime = 0;
  /** どのウェーブで出たか（-1 = 増援など） */
  wave = -1;
  /** 体当たりダメージのクールダウン */
  bumpCooldown = 0;

  constructor(
    readonly id: number,
    readonly team: Team,
    readonly kind: ShipKind,
    readonly def: EnemyDef | null,
    radius: number,
    hull: number,
    shield: number,
  ) {
    this.radius = radius;
    this.hull = this.hullMax = hull;
    this.shield = this.shieldMax = shield;
    this.shieldRegen = def?.shieldRegen ?? 0;
    if (def?.layout) def.layout.subsystems.forEach((s, i) => this.subsystems.push(new Subsystem(s, i)));
  }

  get layout(): CapitalLayout | undefined {
    return this.def?.layout;
  }

  get targetable(): boolean {
    return this.alive && !this.dying;
  }

  /** 部位のワールド座標などを更新 */
  updateDerived(): void {
    this.invQuat.copy(this.quat).invert();
    for (const s of this.subsystems) {
      s.worldPos.set(s.def.offset[0], s.def.offset[1], s.def.offset[2]).applyQuaternion(this.quat).add(this.pos);
    }
  }
}

export type ProjectileKind = 'bolt' | 'tap' | 'pellet' | 'orb' | 'missile' | 'micro' | 'torpedo';

export class Projectile {
  readonly pos = new Vector3();
  readonly prev = new Vector3();
  readonly vel = new Vector3();
  alive = true;
  life = 1;
  radius = 1;
  damage = 1;
  damageType: DamageType = 'laser';
  color = 0xffffff;
  /** 追尾：目標の船 ID と部位（-1 は船の中心） */
  targetId = -1;
  targetSub = -1;
  turnRate = 0;
  maxSpeed = 0;
  accel = 0;
  splash = 0;
  /** 発射からの経過時間（追尾の開始を遅らせる） */
  age = 0;

  constructor(
    readonly id: number,
    readonly team: Team,
    readonly ownerId: number,
    readonly kind: ProjectileKind,
  ) {}
}

export class Beam {
  readonly origin = new Vector3();
  readonly dir = new Vector3(0, 0, 1);
  time = 0;
  /** 発射した船に追従する（プレイヤーのビーム） */
  follow = true;
  /** 命中した位置（描画で火花を出す） */
  readonly impacts: Vector3[] = [];
  /** 目標ごとの「hit」イベントの間引き */
  readonly hitThrottle = new Map<number, number>();
  hitAny = false;

  constructor(
    readonly id: number,
    readonly team: Team,
    readonly ownerId: number,
    public length: number,
    public width: number,
    public dps: number,
    public duration: number,
    public color: number,
    public charge: number,
  ) {}

  get alive(): boolean {
    return this.time < this.duration;
  }

  /** 発射直後に太くなり、最後に細くなる */
  get intensity(): number {
    const a = Math.min(1, this.time / 0.12);
    const b = Math.min(1, (this.duration - this.time) / 0.25);
    return Math.max(0, Math.min(a, b));
  }
}

export class Pickup {
  readonly pos = new Vector3();
  readonly prev = new Vector3();
  readonly vel = new Vector3();
  alive = true;
  life = 18;

  constructor(
    readonly id: number,
    readonly kind: 'repair',
  ) {}
}

/** 照準の目標：船と部位（-1 = 船の中心） */
export interface TargetRef {
  shipId: number;
  sub: number;
}
