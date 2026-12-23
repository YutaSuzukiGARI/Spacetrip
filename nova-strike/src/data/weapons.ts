import type { DamageType, PrimaryId, SecondaryId, StatMods, WeaponRating } from './types';

interface WeaponBase {
  name: string;
  code: string;
  description: string;
  damageType: DamageType;
  /** 重さなどによる性能への影響 */
  mods: StatMods;
  rating: WeaponRating;
}

export interface RepeaterDef extends WeaponBase {
  id: 'repeater';
  kind: 'repeater';
  rate: number;
  damage: number;
  speed: number;
  range: number;
  heatPerShot: number;
  coolRate: number;
  overheatTime: number;
  spread: number;
  /** 弾の当たりの太さ（m） */
  boltRadius: number;
  /** ねらいアシストの上乗せ（度） */
  assist: number;
  /** 近い敵はすぐ照準から外れるので、照準からこの距離（m）以内を通る敵もねらう */
  nearAssist: number;
  /** ねらった敵へ弾が曲がる速さ（ラジアン/秒）。よける敵にも当たるように */
  homing: number;
}

export interface BeamDef extends WeaponBase {
  id: 'beam';
  kind: 'beam';
  /** これ以上ためると発射できる（秒） */
  minCharge: number;
  fullCharge: number;
  dps: number;
  durationMin: number;
  durationMax: number;
  widthMin: number;
  widthMax: number;
  range: number;
  cooldown: number;
  /** 短く押したときの光弾 */
  tapDamage: number;
  tapSpeed: number;
  tapCooldown: number;
}

export interface MissileDef extends WeaponBase {
  id: 'missile';
  kind: 'missile';
  lockInterval: number;
  maxLocks: number;
  /** ロックできる円すいの半角（ラジアン）と距離 */
  lockCone: number;
  lockRange: number;
  damage: number;
  speed: number;
  maxSpeed: number;
  turnRate: number;
  lifetime: number;
  ammo: number;
  reload: number;
}

export interface ScatterDef extends WeaponBase {
  id: 'scatter';
  kind: 'scatter';
  rate: number;
  pellets: number;
  cone: number;
  damage: number;
  speed: number;
  range: number;
}

export type PrimaryDef = RepeaterDef | BeamDef | MissileDef | ScatterDef;

const DEG = Math.PI / 180;

export const PRIMARIES: Record<PrimaryId, PrimaryDef> = {
  repeater: {
    id: 'repeater',
    kind: 'repeater',
    name: 'レーザーリピーター',
    code: 'LASER REPEATER',
    description: '{押|お}しっぱなしで{連射|れんしゃ}。{撃|う}ちすぎると{熱|ねつ}でオーバーヒート。',
    damageType: 'laser',
    mods: {},
    rating: { power: 4, rate: 9, range: 7 },
    rate: 14,
    damage: 6,
    speed: 1500,
    range: 1650,
    heatPerShot: 0.022,
    coolRate: 0.38,
    overheatTime: 1.5,
    spread: 0.3 * DEG,
    boltRadius: 3,
    assist: 3,
    nearAssist: 45,
    homing: 0.9,
  },
  beam: {
    id: 'beam',
    kind: 'beam',
    name: 'ノヴァ・ビームキャノン',
    code: 'NOVA BEAM CANNON',
    description: '{押|お}してためて、はなすと{極太|ごくぶと}ビーム。{一直線|いっちょくせん}の{敵|てき}を{全部|ぜんぶ}つらぬく。',
    damageType: 'beam',
    mods: { cruisePct: -6, turnPct: -8 },
    rating: { power: 10, rate: 2, range: 9 },
    minCharge: 0.6,
    fullCharge: 2.0,
    dps: 420,
    durationMin: 0.8,
    durationMax: 1.6,
    widthMin: 4,
    widthMax: 10,
    range: 2600,
    cooldown: 2.2,
    tapDamage: 22,
    tapSpeed: 1100,
    tapCooldown: 0.28,
  },
  missile: {
    id: 'missile',
    kind: 'missile',
    name: 'マルチロック・ミサイル',
    code: 'MULTI-LOCK MISSILE',
    description: '{押|お}したまま{照準|しょうじゅん}で{敵|てき}をなぞってロック。はなすと{全部|ぜんぶ}に{追尾|ついび}ミサイル。',
    damageType: 'explosive',
    mods: { cruisePct: -3 },
    rating: { power: 7, rate: 5, range: 10 },
    lockInterval: 0.16,
    maxLocks: 6,
    lockCone: 16 * DEG,
    lockRange: 2200,
    damage: 48,
    speed: 360,
    maxSpeed: 560,
    turnRate: 3.6,
    lifetime: 6,
    ammo: 12,
    reload: 0.55,
  },
  scatter: {
    id: 'scatter',
    kind: 'scatter',
    name: 'プラズマ・スキャッター',
    code: 'PLASMA SCATTER',
    description: 'プラズマの{散弾|さんだん}。{近|ちか}いほど{全弾|ぜんだん}{当|あ}たって{強|つよ}い。シールドに1.6{倍|ばい}。',
    damageType: 'plasma',
    mods: { turnPct: 4 },
    rating: { power: 8, rate: 6, range: 4 },
    rate: 3.2,
    pellets: 8,
    cone: 3.2 * DEG,
    damage: 7.5,
    speed: 760,
    range: 650,
  },
};

export interface TorpedoDef extends WeaponBase {
  id: 'torpedo';
  kind: 'torpedo';
  damage: number;
  splash: number;
  speed: number;
  turnRate: number;
  charges: number;
  recharge: number;
}
export interface EmpDef extends WeaponBase {
  id: 'emp';
  kind: 'emp';
  radius: number;
  damage: number;
  stun: number;
  charges: number;
  recharge: number;
}
export interface SwarmDef extends WeaponBase {
  id: 'swarm';
  kind: 'swarm';
  count: number;
  damage: number;
  speed: number;
  turnRate: number;
  charges: number;
  recharge: number;
}
export type SecondaryDef = TorpedoDef | EmpDef | SwarmDef;

export const SECONDARIES: Record<SecondaryId, SecondaryDef> = {
  torpedo: {
    id: 'torpedo',
    kind: 'torpedo',
    name: 'プロトン{魚雷|ぎょらい}',
    code: 'PROTON TORPEDO',
    description: '{大|おお}きな{爆発|ばくはつ}で{戦艦|せんかん}に{大|だい}ダメージ。ロック{中|ちゅう}の{敵|てき}へゆっくり{曲|ま}がる。',
    damageType: 'explosive',
    mods: { cruisePct: -2 },
    rating: { power: 10, rate: 2, range: 8 },
    damage: 420,
    splash: 70,
    speed: 300,
    turnRate: 0.9,
    charges: 3,
    recharge: 12,
  },
  emp: {
    id: 'emp',
    kind: 'emp',
    name: 'EMPノヴァ',
    code: 'EMP NOVA',
    description: 'まわり{全部|ぜんぶ}に{電撃|でんげき}。シールドをはがし、{戦闘機|せんとうき}をしびれさせる。',
    damageType: 'plasma',
    mods: {},
    rating: { power: 5, rate: 2, range: 4 },
    radius: 450,
    damage: 40,
    stun: 3.5,
    charges: 2,
    recharge: 18,
  },
  swarm: {
    id: 'swarm',
    kind: 'swarm',
    name: 'マイクロミサイル・スウォーム',
    code: 'MICRO SWARM',
    description: '12{発|はつ}の{小|ちい}さな{追尾|ついび}ミサイルが、{近|ちか}くの{敵|てき}へ{勝手|かって}に{飛|と}んでいく。',
    damageType: 'explosive',
    mods: {},
    rating: { power: 6, rate: 3, range: 7 },
    count: 12,
    damage: 22,
    speed: 420,
    turnRate: 4.5,
    charges: 2,
    recharge: 14,
  },
};
