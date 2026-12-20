import type { DamageType, EnemyKind, SizeClass, SubsystemType } from './types';

/**
 * 敵の定義。戦艦（フリゲート・ボス）の船体ブロックと部位は、当たり判定（sim）と
 * 3D モデル（render）が同じデータを使う。座標は機体ローカル（機首 +Z・上 +Y・右 -X、単位 m）。
 */

export interface EnemyWeaponDef {
  rate: number;
  damage: number;
  speed: number;
  range: number;
  /** この角度以内に入ったら撃つ（ラジアン） */
  fireCone: number;
  /** ばらつき（ラジアン） */
  inaccuracy: number;
  damageType: DamageType;
  /** 弾の見た目 */
  bolt: 'bolt' | 'orb';
  color: number;
}

/** 船体ブロック。taper は機首側（+Z 端）の幅の縮み（0 = 箱、1 = くさび） */
export interface HullBlock {
  c: [number, number, number];
  s: [number, number, number];
  taper?: number;
  /** 描画の種類（色やディテール） */
  style?: 'hull' | 'dark' | 'deck' | 'engine' | 'tower';
}

export interface SubsystemDef {
  type: SubsystemType;
  offset: [number, number, number];
  radius: number;
  hp: number;
  /** ボスのシールドが張られているあいだは無敵 */
  protectedByShield?: boolean;
  /** フェーズ 3 まで隠れている（動力炉） */
  hiddenUntilPhase?: number;
  score: number;
  /** 砲塔なら武器 */
  weapon?: EnemyWeaponDef;
}

export interface CapitalLayout {
  blocks: HullBlock[];
  subsystems: SubsystemDef[];
  /** エンジンの噴射口（描画用） */
  engines: Array<{ offset: [number, number, number]; radius: number }>;
  /** シールドの楕円体（描画用） */
  shieldRadii?: [number, number, number];
}

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hull: number;
  shield: number;
  shieldRegen: number;
  radius: number;
  speed: number;
  turn: number;
  score: number;
  size: SizeClass;
  weapon?: EnemyWeaponDef;
  /** 修理アイテムを落とす確率 */
  dropChance: number;
  layout?: CapitalLayout;
}

const DEG = Math.PI / 180;
const RED = 0xff3b30;
const ORANGE = 0xff8a1e;

const turretWeapon = (rate: number, damage: number, range: number): EnemyWeaponDef => ({
  rate,
  damage,
  speed: 720,
  range,
  fireCone: Math.PI,
  inaccuracy: 2 * DEG,
  damageType: 'laser',
  bolt: 'bolt',
  color: RED,
});

export const FRIGATE_LAYOUT: CapitalLayout = {
  blocks: [
    { c: [0, 0, 0], s: [24, 18, 150], style: 'hull' },
    { c: [0, -2, 92], s: [16, 12, 40], taper: 0.85, style: 'hull' },
    { c: [0, 15, -28], s: [12, 14, 26], style: 'tower' },
    { c: [0, 2, -84], s: [32, 22, 18], style: 'engine' },
    { c: [18, -2, -12], s: [12, 10, 74], taper: 0.4, style: 'dark' },
    { c: [-18, -2, -12], s: [12, 10, 74], taper: 0.4, style: 'dark' },
    { c: [0, 10, 20], s: [16, 4, 60], style: 'deck' },
  ],
  subsystems: [
    { type: 'turret', offset: [18, 5, 14], radius: 5.5, hp: 110, score: 250, weapon: turretWeapon(0.8, 3, 1400) },
    { type: 'turret', offset: [-18, 5, 14], radius: 5.5, hp: 110, score: 250, weapon: turretWeapon(0.8, 3, 1400) },
    { type: 'turret', offset: [18, 5, -38], radius: 5.5, hp: 110, score: 250, weapon: turretWeapon(0.8, 3, 1400) },
    { type: 'turret', offset: [-18, 5, -38], radius: 5.5, hp: 110, score: 250, weapon: turretWeapon(0.8, 3, 1400) },
    { type: 'hangar', offset: [0, -10, 18], radius: 8, hp: 260, score: 400 },
  ],
  engines: [
    { offset: [10, 2, -94], radius: 6 },
    { offset: [-10, 2, -94], radius: 6 },
    { offset: [0, 8, -94], radius: 4 },
  ],
};

export const DREADNOUGHT_LAYOUT: CapitalLayout = {
  blocks: [
    // 背骨
    { c: [0, 0, 0], s: [120, 70, 900], style: 'hull' },
    // 上部甲板と艦橋
    { c: [0, 50, -120], s: [90, 32, 420], style: 'deck' },
    { c: [0, 100, -230], s: [52, 70, 80], style: 'tower' },
    { c: [0, 140, -238], s: [90, 12, 34], style: 'tower' },
    // 三又の艦首
    { c: [0, -4, 570], s: [54, 46, 240], taper: 0.75, style: 'hull' },
    { c: [100, -10, 470], s: [40, 34, 250], taper: 0.85, style: 'dark' },
    { c: [-100, -10, 470], s: [40, 34, 250], taper: 0.85, style: 'dark' },
    { c: [70, -10, 360], s: [70, 28, 70], style: 'dark' },
    { c: [-70, -10, 360], s: [70, 28, 70], style: 'dark' },
    // 下部の翼
    { c: [0, -38, -40], s: [310, 26, 520], taper: 0.35, style: 'dark' },
    // 機関部
    { c: [0, 6, -500], s: [210, 104, 120], style: 'engine' },
    { c: [145, -20, -470], s: [62, 62, 170], style: 'engine' },
    { c: [-145, -20, -470], s: [62, 62, 170], style: 'engine' },
  ],
  subsystems: [
    { type: 'generator', offset: [40, 162, -238], radius: 18, hp: 460, score: 2500 },
    { type: 'generator', offset: [-40, 162, -238], radius: 18, hp: 460, score: 2500 },
    { type: 'turret', offset: [40, 72, -10], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [-40, 72, -10], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [40, 72, -280], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [-40, 72, -280], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [140, -20, 130], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [-140, -20, 130], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [140, -20, -200], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'turret', offset: [-140, -20, -200], radius: 12, hp: 160, score: 500, weapon: turretWeapon(0.7, 3.5, 1900) },
    { type: 'hangar', offset: [90, -54, 40], radius: 22, hp: 520, score: 1500, protectedByShield: true },
    { type: 'hangar', offset: [-90, -54, 40], radius: 22, hp: 520, score: 1500, protectedByShield: true },
    { type: 'cannon', offset: [0, 32, 560], radius: 26, hp: 900, score: 4000, protectedByShield: true },
    { type: 'core', offset: [0, 64, -470], radius: 30, hp: 1200, score: 10000, protectedByShield: true, hiddenUntilPhase: 3 },
  ],
  engines: [
    { offset: [60, 10, -562], radius: 34 },
    { offset: [-60, 10, -562], radius: 34 },
    { offset: [0, 30, -562], radius: 26 },
    { offset: [145, -20, -556], radius: 24 },
    { offset: [-145, -20, -556], radius: 24 },
  ],
  shieldRadii: [380, 230, 780],
};

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  fighter: {
    kind: 'fighter',
    name: 'ヴァイパー',
    hull: 30,
    shield: 0,
    shieldRegen: 0,
    radius: 7,
    speed: 150,
    turn: 1.55,
    score: 100,
    size: 'S',
    dropChance: 0.06,
    weapon: {
      rate: 2.6,
      damage: 2.0,
      speed: 680,
      range: 850,
      fireCone: 9 * DEG,
      inaccuracy: 2.4 * DEG,
      damageType: 'laser',
      bolt: 'bolt',
      color: RED,
    },
  },
  gunboat: {
    kind: 'gunboat',
    name: 'ハンマー',
    hull: 140,
    shield: 60,
    shieldRegen: 6,
    radius: 18,
    speed: 75,
    turn: 0.7,
    score: 300,
    size: 'M',
    dropChance: 0.6,
    weapon: {
      rate: 0.6,
      damage: 6,
      speed: 300,
      range: 1200,
      fireCone: 25 * DEG,
      inaccuracy: 0.8 * DEG,
      damageType: 'plasma',
      bolt: 'orb',
      color: ORANGE,
    },
  },
  frigate: {
    kind: 'frigate',
    name: 'ブレード{級|きゅう}フリゲート',
    hull: 1500,
    shield: 600,
    shieldRegen: 12,
    radius: 100,
    speed: 22,
    turn: 0.12,
    score: 2000,
    size: 'L',
    dropChance: 1,
    layout: FRIGATE_LAYOUT,
  },
  dreadnought: {
    kind: 'dreadnought',
    name: '{超弩級戦艦|ちょうどきゅうせんかん} ヴォルガノン',
    hull: 4800,
    shield: 0,
    shieldRegen: 0,
    radius: 720,
    speed: 14,
    turn: 0.05,
    score: 30000,
    size: 'BOSS',
    dropChance: 0,
    layout: DREADNOUGHT_LAYOUT,
  },
  missile: {
    kind: 'missile',
    name: 'ミサイル',
    hull: 6,
    shield: 0,
    shieldRegen: 0,
    radius: 3,
    speed: 170,
    turn: 1.25,
    score: 50,
    size: 'S',
    dropChance: 0,
  },
};

/** 部位の名前（HUD 用） */
export const SUBSYSTEM_NAMES: Record<SubsystemType, string> = {
  turret: 'ほうとう',
  generator: 'シールド はっせいそうち',
  hangar: 'かくのうこ',
  cannon: 'しゅほう',
  core: 'どうりょくろ',
};
