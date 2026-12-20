import type { FrameId, Loadout, Paint, PrimaryId, ShipStats } from './types';

export interface FrameDef {
  id: FrameId;
  name: string;
  /** 英字の名前（かっこよさ用） */
  code: string;
  /** 攻撃スタイル */
  typeLabel: string;
  /** ふりがな記法 {漢字|かんじ} を使える */
  description: string;
  /** 得意な主砲。積むとダメージ +20% */
  affinity: PrimaryId;
  base: Omit<ShipStats, 'damageMul' | 'affinity'>;
  /** 全長（m）と当たり判定の半径 */
  length: number;
  radius: number;
  defaults: Omit<Loadout, 'frame'>;
  /** 武器・エンジンの取り付け位置（機体ローカル：機首 +Z・上 +Y・右 -X） */
  hardpoints: {
    primary: V3[];
    /** ビームキャノンを積んだときの砲口（中心線上） */
    beam: V3;
    secondary: V3[];
    engines: Array<{ offset: V3; radius: number }>;
  };
}

type V3 = [number, number, number];

const paint = (body: string, accent: string, glow: string): Paint => ({ body, accent, glow });

export const FRAMES: readonly FrameDef[] = [
  {
    id: 'stormray',
    name: 'ストームレイ',
    code: 'STORM RAY',
    typeLabel: 'レーザーマシンガン タイプ',
    description: '{翼|つばさ}の{先|さき}の{連装|れんそう}レーザーで{弾|たま}の{嵐|あらし}をふらせる。バランスがよく {扱|あつか}いやすい。',
    affinity: 'repeater',
    base: { hull: 100, shield: 80, shieldRegen: 16, shieldDelay: 2.5, cruise: 140, boost: 300, boostCapacity: 100, turn: 1.9 },
    length: 28,
    radius: 9,
    hardpoints: {
      primary: [[9.6, -0.4, 3.5], [-9.6, -0.4, 3.5]],
      beam: [0, -2.6, 13],
      secondary: [[0, -2.2, 5]],
      engines: [{ offset: [2.7, 0.3, -13.6], radius: 1.5 }, { offset: [-2.7, 0.3, -13.6], radius: 1.5 }],
    },
    defaults: {
      primary: 'repeater',
      secondary: 'swarm',
      engine: 'standard',
      shield: 'standard',
      armor: 'standard',
      paint: paint('#e8edf5', '#1e9bff', '#38e8ff'),
    },
  },
  {
    id: 'novalancer',
    name: 'ノヴァランサー',
    code: 'NOVA LANCER',
    typeLabel: '{巨大|きょだい}レーザー{砲|ほう} タイプ',
    description: '{艦|かん}の{背骨|せぼね}そのものが{砲身|ほうしん}。ためて{撃|う}つ{極太|ごくぶと}ビームは、{戦艦|せんかん}ごと{全部|ぜんぶ}つらぬく。{重|おも}くて{硬|かた}い。',
    affinity: 'beam',
    base: { hull: 160, shield: 100, shieldRegen: 14, shieldDelay: 3, cruise: 115, boost: 250, boostCapacity: 90, turn: 1.4 },
    length: 40,
    radius: 11,
    hardpoints: {
      primary: [[0, -0.6, 22]],
      beam: [0, -0.6, 22],
      secondary: [[5.4, -1.6, 1], [-5.4, -1.6, 1]],
      engines: [
        { offset: [3.6, 1.3, -19.5], radius: 1.8 },
        { offset: [-3.6, 1.3, -19.5], radius: 1.8 },
        { offset: [3.6, -2.1, -19.5], radius: 1.4 },
        { offset: [-3.6, -2.1, -19.5], radius: 1.4 },
      ],
    },
    defaults: {
      primary: 'beam',
      secondary: 'torpedo',
      engine: 'standard',
      shield: 'heavy',
      armor: 'standard',
      paint: paint('#2a2c33', '#ffb21e', '#ffd84a'),
    },
  },
  {
    id: 'houndeye',
    name: 'ハウンドアイ',
    code: 'HOUND EYE',
    typeLabel: 'マルチロック ミサイル タイプ',
    description: '{両側|りょうがわ}のミサイルポッドで、{最大|さいだい}6{体|たい}を{同時|どうじ}にロックオン。{逃|に}げる{敵|てき}もどこまでも{追|お}いかける。',
    affinity: 'missile',
    base: { hull: 120, shield: 90, shieldRegen: 15, shieldDelay: 2.5, cruise: 130, boost: 280, boostCapacity: 100, turn: 1.7 },
    length: 32,
    radius: 10,
    hardpoints: {
      primary: [[6.8, 0, 5.5], [-6.8, 0, 5.5]],
      beam: [0, -2.4, 13],
      secondary: [[0, -2.3, 7]],
      engines: [{ offset: [0, 0.5, -15.8], radius: 2.4 }, { offset: [4.6, 0, -14.6], radius: 1.2 }, { offset: [-4.6, 0, -14.6], radius: 1.2 }],
    },
    defaults: {
      primary: 'missile',
      secondary: 'emp',
      engine: 'standard',
      shield: 'standard',
      armor: 'standard',
      paint: paint('#6d737c', '#ff6a1e', '#ff9a3c'),
    },
  },
  {
    id: 'blazefang',
    name: 'ブレイズファング',
    code: 'BLAZE FANG',
    typeLabel: '{拡散|かくさん}プラズマ{砲|ほう} タイプ',
    description: '{二股|ふたまた}の{艦首|かんしゅ}からプラズマの{散弾|さんだん}。{近|ちか}づくほど{強|つよ}く、シールドをはがすのが{得意|とくい}。いちばん{速|はや}い。',
    affinity: 'scatter',
    base: { hull: 105, shield: 70, shieldRegen: 18, shieldDelay: 2, cruise: 150, boost: 340, boostCapacity: 110, turn: 2.1 },
    length: 30,
    radius: 9,
    hardpoints: {
      primary: [[3.3, -0.5, 15.5], [-3.3, -0.5, 15.5]],
      beam: [0, -0.8, 14],
      secondary: [[0, -1.7, 4]],
      engines: [{ offset: [0, 0.8, -14.6], radius: 1.8 }, { offset: [3.9, 0, -13.6], radius: 1.4 }, { offset: [-3.9, 0, -13.6], radius: 1.4 }],
    },
    defaults: {
      primary: 'scatter',
      secondary: 'emp',
      engine: 'afterburner',
      shield: 'quick',
      armor: 'standard',
      paint: paint('#1a1a1f', '#ff2a4a', '#ff4ad8'),
    },
  },
];

export function getFrame(id: FrameId): FrameDef {
  const f = FRAMES.find((x) => x.id === id);
  if (!f) throw new Error(`unknown frame ${id}`);
  return f;
}

export function defaultLoadout(id: FrameId): Loadout {
  const f = getFrame(id);
  return { frame: id, ...f.defaults, paint: { ...f.defaults.paint } };
}
