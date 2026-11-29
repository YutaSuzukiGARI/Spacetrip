/**
 * 太陽系の天体データ。
 * 惑星の軌道要素は JPL「Approximate Positions of the Planets」(E.M. Standish) の
 * 1800–2050 年向け平均軌道要素 (J2000 黄道座標系) を使用。
 * 各要素は [J2000 時点の値, 1 ユリウス世紀あたりの変化量]。
 */

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon';

export type Element = readonly [value: number, ratePerCentury: number];

export interface OrbitalElements {
  /** 軌道長半径 [AU] */
  a: Element;
  /** 離心率 */
  e: Element;
  /** 軌道傾斜角 [deg] */
  I: Element;
  /** 平均黄経 [deg] */
  L: Element;
  /** 近日点黄経 [deg] */
  peri: Element;
  /** 昇交点黄経 [deg] */
  node: Element;
}

export interface MoonOrbit {
  parent: string;
  radiusKm: number;
  periodDays: number;
  /** 公転面の傾き（親天体と同じく X 軸まわりに回転） [deg] */
  inclinationDeg: number;
  /** J2000 時点の公転角 [deg] */
  phaseDeg: number;
}

export interface RingDef {
  innerKm: number;
  outerKm: number;
  texture: string;
  opacity: number;
}

export interface AtmosphereDef {
  color: string;
  strength: number;
  /** 惑星半径に対する大気球の倍率 */
  scale: number;
}

export interface BodyDef {
  id: string;
  name: string;
  nameEn: string;
  kind: BodyKind;
  radiusKm: number;
  /** 自転周期 [時間]（負の値は逆回転） */
  rotationHours: number;
  axialTiltDeg: number;
  /** 衛星が常に同じ面を親天体へ向けるか */
  tidallyLocked?: boolean;
  elements?: OrbitalElements;
  moon?: MoonOrbit;
  /** ラベル・軌道線・プレースホルダの色 */
  color: string;
  texture: string;
  cloudTexture?: string;
  roughnessTexture?: string;
  atmosphere?: AtmosphereDef;
  rings?: RingDef;
  /** 到着時に天体からどれだけ離れて止まるか（半径の倍数） */
  viewDistance: number;
  /** キーボードショートカット */
  key?: string;
  facts: ReadonlyArray<readonly [label: string, value: string]>;
  description: string;
}

export const BODIES: readonly BodyDef[] = [
  {
    id: 'sun',
    name: '太陽',
    nameEn: 'Sun',
    kind: 'star',
    radiusKm: 695_700,
    rotationHours: 609.12,
    axialTiltDeg: 7.25,
    color: '#ffcc66',
    texture: 'sun',
    viewDistance: 6,
    key: '0',
    facts: [
      ['種類', '恒星（G 型主系列星）'],
      ['直径', '約 139 万 km（地球の約 109 倍）'],
      ['表面温度', '約 5,500 ℃'],
      ['自転周期', '約 25 日（赤道付近）'],
    ],
    description: '太陽系の全質量の 99.8% を占める中心の星。太陽の光が地球に届くまで約 8 分 20 秒かかります。',
  },
  {
    id: 'mercury',
    name: '水星',
    nameEn: 'Mercury',
    kind: 'planet',
    radiusKm: 2_439.7,
    rotationHours: 1_407.6,
    axialTiltDeg: 0.03,
    elements: {
      a: [0.38709927, 0.00000037],
      e: [0.20563593, 0.00001906],
      I: [7.00497902, -0.00594749],
      L: [252.2503235, 149472.67411175],
      peri: [77.45779628, 0.16047689],
      node: [48.33076593, -0.12534081],
    },
    color: '#b5aca2',
    texture: 'mercury',
    viewDistance: 3.2,
    key: '1',
    facts: [
      ['直径', '4,879 km'],
      ['太陽からの平均距離', '0.39 AU（約 5,800 万 km）'],
      ['公転周期', '88 日'],
      ['自転周期', '58.6 日'],
      ['表面温度', '−180 〜 430 ℃'],
    ],
    description: '太陽に最も近く、最も小さな惑星。大気がほとんどないため、昼と夜の温度差が極端に大きくなります。',
  },
  {
    id: 'venus',
    name: '金星',
    nameEn: 'Venus',
    kind: 'planet',
    radiusKm: 6_051.8,
    rotationHours: -5_832.5,
    axialTiltDeg: 177.4,
    elements: {
      a: [0.72333566, 0.0000039],
      e: [0.00677672, -0.00004107],
      I: [3.39467605, -0.0007889],
      L: [181.9790995, 58517.81538729],
      peri: [131.60246718, 0.00268329],
      node: [76.67984255, -0.27769418],
    },
    color: '#e8cf9a',
    texture: 'venus',
    atmosphere: { color: '#ffdca0', strength: 1.1, scale: 1.035 },
    viewDistance: 3.2,
    key: '2',
    facts: [
      ['直径', '12,104 km'],
      ['太陽からの平均距離', '0.72 AU（約 1 億 820 万 km）'],
      ['公転周期', '225 日'],
      ['自転周期', '243 日（逆回転）'],
      ['表面温度', '約 465 ℃'],
    ],
    description: '分厚い二酸化炭素の大気による温室効果で、太陽系で最も熱い惑星。ほかの惑星とは逆向きに自転しています。',
  },
  {
    id: 'earth',
    name: '地球',
    nameEn: 'Earth',
    kind: 'planet',
    radiusKm: 6_371,
    rotationHours: 23.9345,
    axialTiltDeg: 23.44,
    elements: {
      // 地球・月系の重心
      a: [1.00000261, 0.00000562],
      e: [0.01671123, -0.00004392],
      I: [-0.00001531, -0.01294668],
      L: [100.46457166, 35999.37244981],
      peri: [102.93768193, 0.32327364],
      node: [0, 0],
    },
    color: '#6fa8ff',
    texture: 'earth',
    cloudTexture: 'earth-clouds',
    roughnessTexture: 'earth-rough',
    atmosphere: { color: '#7fb6ff', strength: 1.4, scale: 1.03 },
    viewDistance: 3.2,
    key: '3',
    facts: [
      ['直径', '12,742 km'],
      ['太陽からの平均距離', '1.00 AU（約 1 億 4,960 万 km）'],
      ['公転周期', '365.26 日'],
      ['自転周期', '23 時間 56 分'],
      ['平均気温', '約 15 ℃'],
    ],
    description: '液体の水と生命が確認されている唯一の天体。私たちの旅の出発点です。',
  },
  {
    id: 'moon',
    name: '月',
    nameEn: 'Moon',
    kind: 'moon',
    radiusKm: 1_737.4,
    rotationHours: 655.7,
    axialTiltDeg: 6.68,
    tidallyLocked: true,
    moon: { parent: 'earth', radiusKm: 384_400, periodDays: 27.321661, inclinationDeg: 5.145, phaseDeg: 218.316 },
    color: '#cfcfcf',
    texture: 'moon',
    viewDistance: 3.5,
    facts: [
      ['直径', '3,475 km'],
      ['地球からの距離', '約 38 万 km'],
      ['公転周期', '27.3 日'],
    ],
    description: '地球の唯一の衛星。自転と公転の周期が同じなので、いつも同じ面を地球に向けています。',
  },
  {
    id: 'mars',
    name: '火星',
    nameEn: 'Mars',
    kind: 'planet',
    radiusKm: 3_389.5,
    rotationHours: 24.6229,
    axialTiltDeg: 25.19,
    elements: {
      a: [1.52371034, 0.00001847],
      e: [0.0933941, 0.00007882],
      I: [1.84969142, -0.00813131],
      L: [-4.55343205, 19140.30268499],
      peri: [-23.94362959, 0.44441088],
      node: [49.55953891, -0.29257343],
    },
    color: '#e07a4f',
    texture: 'mars',
    atmosphere: { color: '#f0a070', strength: 0.5, scale: 1.02 },
    viewDistance: 3.2,
    key: '4',
    facts: [
      ['直径', '6,779 km'],
      ['太陽からの平均距離', '1.52 AU（約 2 億 2,790 万 km）'],
      ['公転周期', '687 日'],
      ['自転周期', '24 時間 37 分'],
      ['平均気温', '約 −63 ℃'],
    ],
    description: '酸化鉄を含む赤い大地の惑星。太陽系最大の火山「オリンポス山」は高さ約 22 km にもなります。',
  },
  {
    id: 'jupiter',
    name: '木星',
    nameEn: 'Jupiter',
    kind: 'planet',
    radiusKm: 69_911,
    rotationHours: 9.925,
    axialTiltDeg: 3.13,
    elements: {
      a: [5.202887, -0.00011607],
      e: [0.04838624, -0.00013253],
      I: [1.30439695, -0.00183714],
      L: [34.39644051, 3034.74612775],
      peri: [14.72847983, 0.21252668],
      node: [100.47390909, 0.20469106],
    },
    color: '#d9b38c',
    texture: 'jupiter',
    atmosphere: { color: '#f3dcc0', strength: 0.5, scale: 1.015 },
    viewDistance: 3.2,
    key: '5',
    facts: [
      ['直径', '139,820 km（地球の約 11 倍）'],
      ['太陽からの平均距離', '5.20 AU（約 7 億 7,850 万 km）'],
      ['公転周期', '11.9 年'],
      ['自転周期', '9 時間 56 分'],
      ['主な衛星', 'イオ・エウロパ・ガニメデ・カリスト'],
    ],
    description: '太陽系最大の惑星。地球がすっぽり入るほどの巨大な嵐「大赤斑」が、数百年にわたって渦を巻いています。',
  },
  {
    id: 'io',
    name: 'イオ',
    nameEn: 'Io',
    kind: 'moon',
    radiusKm: 1_821.6,
    rotationHours: 42.46,
    axialTiltDeg: 0,
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 421_700, periodDays: 1.769138, inclinationDeg: 3.13, phaseDeg: 106 },
    color: '#e8d36a',
    texture: 'io',
    viewDistance: 3.5,
    facts: [
      ['直径', '3,643 km'],
      ['木星からの距離', '約 42 万 km'],
      ['公転周期', '1.77 日'],
    ],
    description: '太陽系で最も火山活動が活発な天体。硫黄を含む噴煙が数百 km の高さまで噴き上がります。',
  },
  {
    id: 'europa',
    name: 'エウロパ',
    nameEn: 'Europa',
    kind: 'moon',
    radiusKm: 1_560.8,
    rotationHours: 85.23,
    axialTiltDeg: 0.1,
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 671_034, periodDays: 3.551181, inclinationDeg: 3.6, phaseDeg: 176 },
    color: '#d8cbb0',
    texture: 'europa',
    viewDistance: 3.5,
    facts: [
      ['直径', '3,122 km'],
      ['木星からの距離', '約 67 万 km'],
      ['公転周期', '3.55 日'],
    ],
    description: '氷の地殻の下に、地球の海よりも多い量の液体の水があると考えられている衛星。生命探査の有力候補です。',
  },
  {
    id: 'ganymede',
    name: 'ガニメデ',
    nameEn: 'Ganymede',
    kind: 'moon',
    radiusKm: 2_634.1,
    rotationHours: 171.7,
    axialTiltDeg: 0.2,
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 1_070_412, periodDays: 7.154553, inclinationDeg: 3.3, phaseDeg: 121 },
    color: '#b8ab98',
    texture: 'ganymede',
    viewDistance: 3.5,
    facts: [
      ['直径', '5,268 km'],
      ['木星からの距離', '約 107 万 km'],
      ['公転周期', '7.15 日'],
    ],
    description: '太陽系最大の衛星で、惑星である水星よりも大きい天体。独自の磁場を持っています。',
  },
  {
    id: 'callisto',
    name: 'カリスト',
    nameEn: 'Callisto',
    kind: 'moon',
    radiusKm: 2_410.3,
    rotationHours: 400.5,
    axialTiltDeg: 0,
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 1_882_709, periodDays: 16.689018, inclinationDeg: 2.9, phaseDeg: 300 },
    color: '#8c7f70',
    texture: 'callisto',
    viewDistance: 3.5,
    facts: [
      ['直径', '4,821 km'],
      ['木星からの距離', '約 188 万 km'],
      ['公転周期', '16.7 日'],
    ],
    description: '表面がクレーターで埋め尽くされた、太陽系で最も古い地表を持つ天体のひとつです。',
  },
  {
    id: 'saturn',
    name: '土星',
    nameEn: 'Saturn',
    kind: 'planet',
    radiusKm: 58_232,
    rotationHours: 10.56,
    axialTiltDeg: 26.73,
    elements: {
      a: [9.53667594, -0.0012506],
      e: [0.05386179, -0.00050991],
      I: [2.48599187, 0.00193609],
      L: [49.95424423, 1222.49362201],
      peri: [92.59887831, -0.41897216],
      node: [113.66242448, -0.28867794],
    },
    color: '#e6cf8f',
    texture: 'saturn',
    atmosphere: { color: '#f5e6b8', strength: 0.45, scale: 1.015 },
    rings: { innerKm: 74_658, outerKm: 136_775, texture: 'saturn-rings', opacity: 1 },
    viewDistance: 5.5,
    key: '6',
    facts: [
      ['直径', '116,460 km'],
      ['太陽からの平均距離', '9.54 AU（約 14 億 3,400 万 km）'],
      ['公転周期', '29.5 年'],
      ['自転周期', '10 時間 33 分'],
      ['主な衛星', 'タイタン'],
    ],
    description: '氷と岩の粒でできた壮大な環を持つ惑星。密度が水よりも小さく、巨大なプールがあれば浮かぶほどです。',
  },
  {
    id: 'titan',
    name: 'タイタン',
    nameEn: 'Titan',
    kind: 'moon',
    radiusKm: 2_574.7,
    rotationHours: 382.7,
    axialTiltDeg: 0.3,
    tidallyLocked: true,
    moon: { parent: 'saturn', radiusKm: 1_221_870, periodDays: 15.945, inclinationDeg: 26.73, phaseDeg: 30 },
    color: '#e0a650',
    texture: 'titan',
    atmosphere: { color: '#ffb35c', strength: 1.3, scale: 1.06 },
    viewDistance: 3.5,
    facts: [
      ['直径', '5,150 km'],
      ['土星からの距離', '約 122 万 km'],
      ['公転周期', '15.9 日'],
    ],
    description: '濃い窒素の大気に包まれた衛星。地表にはメタンやエタンの湖や川が広がっています。',
  },
  {
    id: 'uranus',
    name: '天王星',
    nameEn: 'Uranus',
    kind: 'planet',
    radiusKm: 25_362,
    rotationHours: -17.24,
    axialTiltDeg: 97.77,
    elements: {
      a: [19.18916464, -0.00196176],
      e: [0.04725744, -0.00004397],
      I: [0.77263783, -0.00242939],
      L: [313.23810451, 428.48202785],
      peri: [170.9542763, 0.40805281],
      node: [74.01692503, 0.04240589],
    },
    color: '#a8e0e8',
    texture: 'uranus',
    atmosphere: { color: '#b8f0ff', strength: 0.7, scale: 1.02 },
    rings: { innerKm: 41_800, outerKm: 51_200, texture: 'uranus-rings', opacity: 0.7 },
    viewDistance: 3.6,
    key: '7',
    facts: [
      ['直径', '50,724 km'],
      ['太陽からの平均距離', '19.2 AU（約 28 億 7,100 万 km）'],
      ['公転周期', '84 年'],
      ['自転周期', '17 時間 14 分（逆回転）'],
    ],
    description: '自転軸が約 98° も傾いていて、横倒しのまま転がるように太陽のまわりを回っている氷の巨大惑星です。',
  },
  {
    id: 'neptune',
    name: '海王星',
    nameEn: 'Neptune',
    kind: 'planet',
    radiusKm: 24_622,
    rotationHours: 16.11,
    axialTiltDeg: 28.32,
    elements: {
      a: [30.06992276, 0.00026291],
      e: [0.00859048, 0.00005105],
      I: [1.77004347, 0.00035372],
      L: [-55.12002969, 218.45945325],
      peri: [44.96476227, -0.32241464],
      node: [131.78422574, -0.00508664],
    },
    color: '#5b7cff',
    texture: 'neptune',
    atmosphere: { color: '#7d9cff', strength: 0.8, scale: 1.02 },
    viewDistance: 3.2,
    key: '8',
    facts: [
      ['直径', '49,244 km'],
      ['太陽からの平均距離', '30.1 AU（約 44 億 9,500 万 km）'],
      ['公転周期', '165 年'],
      ['自転周期', '16 時間 6 分'],
    ],
    description: '太陽系で最も強い風（時速 2,000 km 以上）が吹き荒れる、深い青色の惑星。太陽の光が届くまで約 4 時間かかります。',
  },
  {
    id: 'pluto',
    name: '冥王星',
    nameEn: 'Pluto',
    kind: 'dwarf',
    radiusKm: 1_188.3,
    rotationHours: -153.29,
    axialTiltDeg: 122.53,
    elements: {
      a: [39.48211675, -0.00031596],
      e: [0.2488273, 0.0000517],
      I: [17.14001206, 0.00004818],
      L: [238.92903833, 145.20780515],
      peri: [224.06891629, -0.04062942],
      node: [110.30393684, -0.01183482],
    },
    color: '#d9bfa0',
    texture: 'pluto',
    viewDistance: 3.5,
    key: '9',
    facts: [
      ['種類', '準惑星'],
      ['直径', '2,377 km'],
      ['太陽からの平均距離', '39.5 AU（約 59 億 km）'],
      ['公転周期', '248 年'],
      ['自転周期', '6.4 日（逆回転）'],
    ],
    description: '2006 年に惑星から準惑星へ分類が変わった天体。ハート形の白い氷原「トンボー領域」が有名です。',
  },
];

export const BODY_BY_ID: ReadonlyMap<string, BodyDef> = new Map(BODIES.map((b) => [b.id, b]));

export function getBody(id: string): BodyDef {
  const body = BODY_BY_ID.get(id);
  if (!body) throw new Error(`Unknown body: ${id}`);
  return body;
}

/** グランドツアーで巡る順番 */
export const GRAND_TOUR: readonly string[] = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'jupiter',
  'europa',
  'saturn',
  'titan',
  'uranus',
  'neptune',
  'pluto',
];

/**
 * この天体の「基準座標系」になる範囲 [km]。
 * 範囲内にいる間、宇宙船はその天体と一緒に動く。
 */
export function frameRadiusKm(body: BodyDef): number {
  switch (body.kind) {
    case 'star':
      return Number.POSITIVE_INFINITY;
    case 'moon':
      return Math.min(body.radiusKm * 80, (body.moon?.radiusKm ?? Infinity) * 0.45);
    default:
      return body.radiusKm * 1000;
  }
}
