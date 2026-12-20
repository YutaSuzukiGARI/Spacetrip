import type { DifficultyId, EnemyKind } from './types';

/** ステージの見た目（太陽系の星を背景に使う） */
export interface StageDef {
  id: string;
  name: string;
  /** public/textures/ の惑星テクスチャ */
  planet: { texture: string; radius: number; position: [number, number, number]; tilt: number; atmosphere: string; rings?: boolean };
  moons: Array<{ texture: string; radius: number; position: [number, number, number] }>;
  /** 星雲の色（3 色） */
  nebula: [string, string, string];
  sunDirection: [number, number, number];
  sunColor: string;
  ambient: string;
}

export interface SpawnDef {
  kind: EnemyKind;
  count: number;
  formation: 'vee' | 'line' | 'ring' | 'single';
  /** プレイヤーからの距離（m） */
  distance: number;
  /** プレイヤーの正面からの方位（度）。正面 0、右 90 */
  bearing: number;
  /** 上下（度） */
  elevation?: number;
  /** 遅れて出てくる（秒） */
  delay?: number;
}

export interface WaveDef {
  label: string;
  message: string;
  spawns: SpawnDef[];
  /** 残りがこれ以下か、timeout 秒たったら次へ */
  advanceAtRemaining: number;
  timeout?: number;
  boss?: boolean;
}

export interface MissionDef {
  id: string;
  name: string;
  briefing: string;
  stage: StageDef;
  waves: WaveDef[];
  /** 戦域の半径（m） */
  arenaRadius: number;
  /** ランクの目安（スコア） */
  rankScores: { S: number; A: number; B: number };
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  enemyDamage: number;
  enemyFireRate: number;
  /** 敵の弾のばらつきの倍率 */
  enemySpread: number;
  /** ねらいアシストの円すい（度）。0 でオフ */
  aimAssist: number;
  playerRegen: number;
  scoreMul: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  easy: { id: 'easy', name: 'やさしい', enemyDamage: 0.45, enemyFireRate: 0.7, enemySpread: 1.8, aimAssist: 9, playerRegen: 1.4, scoreMul: 0.8 },
  normal: { id: 'normal', name: 'ふつう', enemyDamage: 1, enemyFireRate: 1, enemySpread: 1, aimAssist: 5, playerRegen: 1, scoreMul: 1 },
  ace: { id: 'ace', name: 'エース', enemyDamage: 1.3, enemyFireRate: 1.25, enemySpread: 0.6, aimAssist: 0, playerRegen: 0.85, scoreMul: 1.5 },
};

export const STAGE_JUPITER: StageDef = {
  id: 'jupiter',
  name: '{木星|もくせい}の{軌道|きどう}',
  planet: { texture: 'jupiter.jpg', radius: 26000, position: [-30000, -9000, 52000], tilt: 0.05, atmosphere: '#ffcf9a' },
  moons: [
    { texture: 'io.jpg', radius: 1500, position: [9000, 2600, 30000] },
    { texture: 'europa.jpg', radius: 900, position: [26000, 7000, 46000] },
  ],
  nebula: ['#5b1aa8', '#ff3f8e', '#18b6ff'],
  sunDirection: [0.55, 0.35, -0.75],
  sunColor: '#fff1d6',
  ambient: '#3a2f5a',
};

export const MISSION_1: MissionDef = {
  id: 'm1',
  name: '{作戦|さくせん}1 ヴォイド{艦隊|かんたい}を{迎|むか}え{撃|う}て',
  briefing: '{木星|もくせい}の{近|ちか}くに ヴォイド{軍団|ぐんだん}の{艦隊|かんたい}があらわれた！ {戦闘機|せんとうき}をけちらし、{巨大戦艦|きょだいせんかん}を{撃破|げきは}せよ！',
  stage: STAGE_JUPITER,
  arenaRadius: 5200,
  rankScores: { S: 100000, A: 75000, B: 50000 },
  waves: [
    {
      label: 'WAVE 1',
      message: '{戦闘機|せんとうき}がくるぞ！',
      advanceAtRemaining: 1,
      timeout: 45,
      spawns: [
        { kind: 'fighter', count: 3, formation: 'vee', distance: 1500, bearing: -12 },
        { kind: 'fighter', count: 3, formation: 'vee', distance: 1700, bearing: 18, elevation: 6, delay: 2 },
      ],
    },
    {
      label: 'WAVE 2',
      message: '{砲艦|ほうかん}もいる！ {修理|しゅうり}アイテムを{落|お}とすぞ',
      advanceAtRemaining: 2,
      timeout: 60,
      spawns: [
        { kind: 'fighter', count: 4, formation: 'vee', distance: 1600, bearing: 30 },
        { kind: 'gunboat', count: 2, formation: 'line', distance: 1900, bearing: 0, elevation: -4 },
        { kind: 'fighter', count: 4, formation: 'vee', distance: 1600, bearing: -40, delay: 6 },
      ],
    },
    {
      label: 'WAVE 3',
      message: 'フリゲート{接近|せっきん}！ {砲塔|ほうとう}をこわせ',
      advanceAtRemaining: 0,
      spawns: [
        { kind: 'frigate', count: 1, formation: 'single', distance: 2200, bearing: 10 },
        { kind: 'fighter', count: 4, formation: 'vee', distance: 1700, bearing: -10, delay: 3 },
      ],
    },
    {
      label: 'BOSS',
      message: '{超弩級戦艦|ちょうどきゅうせんかん} ヴォルガノン {出現|しゅつげん}！',
      advanceAtRemaining: 0,
      boss: true,
      spawns: [
        { kind: 'dreadnought', count: 1, formation: 'single', distance: 3000, bearing: 0 },
        { kind: 'fighter', count: 3, formation: 'vee', distance: 1500, bearing: 25, delay: 4 },
        { kind: 'fighter', count: 3, formation: 'vee', distance: 1500, bearing: -25, delay: 4 },
      ],
    },
  ],
};

export const MISSIONS: readonly MissionDef[] = [MISSION_1];
