/** ゲーム全体で使うデータの型（data/ の定義と sim/ のルールが共有する） */

export type DamageType = 'laser' | 'plasma' | 'explosive' | 'beam';
export type FrameId = 'stormray' | 'novalancer' | 'houndeye' | 'blazefang';
export type PrimaryId = 'repeater' | 'beam' | 'missile' | 'scatter';
export type SecondaryId = 'torpedo' | 'emp' | 'swarm';
export type EngineId = 'standard' | 'speed' | 'afterburner' | 'maneuver';
export type ShieldId = 'standard' | 'heavy' | 'quick';
export type ArmorId = 'standard' | 'heavy' | 'light';
export type DifficultyId = 'easy' | 'normal' | 'ace';

/** 色はすべて '#rrggbb' */
export interface Paint {
  body: string;
  accent: string;
  glow: string;
}

export interface Loadout {
  frame: FrameId;
  primary: PrimaryId;
  secondary: SecondaryId;
  engine: EngineId;
  shield: ShieldId;
  armor: ArmorId;
  paint: Paint;
}

/** 最終的な戦艦の性能 */
export interface ShipStats {
  hull: number;
  shield: number;
  /** シールド回復（毎秒） */
  shieldRegen: number;
  /** 被弾してから回復が始まるまで（秒） */
  shieldDelay: number;
  /** 巡航速度 m/s */
  cruise: number;
  /** ブースト速度 m/s */
  boost: number;
  /** ブーストエネルギー量（1 秒で 30 消費） */
  boostCapacity: number;
  /** 旋回の速さ rad/s */
  turn: number;
  /** 主砲・副兵装のダメージ倍率 */
  damageMul: number;
  /** フレームと主砲の相性が良いか */
  affinity: boolean;
}

/** パーツの補正。固定値を足してから % をかける */
export interface StatMods {
  hull?: number;
  shield?: number;
  hullPct?: number;
  shieldPct?: number;
  shieldRegenPct?: number;
  shieldDelayPct?: number;
  cruisePct?: number;
  boostPct?: number;
  boostCapPct?: number;
  turnPct?: number;
  damagePct?: number;
}

/** UI で見せる性能（0〜10 の目安） */
export interface WeaponRating {
  power: number;
  rate: number;
  range: number;
}

export type EnemyKind = 'fighter' | 'gunboat' | 'frigate' | 'dreadnought' | 'missile';
export type SizeClass = 'S' | 'M' | 'L' | 'BOSS';
export type SubsystemType = 'turret' | 'generator' | 'hangar' | 'cannon' | 'core';
