/**
 * 太陽系の天体データ。
 * 惑星の軌道要素は JPL「Approximate Positions of the Planets」(E.M. Standish) の
 * 1800–2050 年向け平均軌道要素 (J2000 黄道座標系) を使用。
 * 各要素は [J2000 時点の値, 1 ユリウス世紀あたりの変化量]。
 */

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'asteroid';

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
  /** 公転面の傾き（X 軸まわり, 親の赤道面を使わない場合） [deg] */
  inclinationDeg: number;
  /** 親天体の赤道面を公転する（ガリレオ衛星・タイタン） */
  equatorial?: boolean;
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
  /** 天体名のふりがな */
  reading?: string;
  nameEn: string;
  kind: BodyKind;
  radiusKm: number;
  /** 自転周期 [時間]（負の値は逆回転） */
  rotationHours: number;
  axialTiltDeg: number;
  /** 自転軸の北極の向き（IAU, J2000 赤道座標の赤経・赤緯 [deg]） */
  pole?: readonly [ra: number, dec: number];
  /** 本初子午線の角度 W = W0 + rate × 日数（IAU） [deg, deg/day] */
  meridian?: readonly [w0: number, ratePerDay: number];
  /** 赤道半径と極半径 [km]（ガス惑星は自転で平たくつぶれている） */
  shape?: readonly [equatorialKm: number, polarKm: number];
  /** 地形の凹凸（標高データ） */
  bumpTexture?: string;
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
  /** 子ども向けの豆知識。`{漢字|かんじ}` でふりがなを付ける */
  facts: ReadonlyArray<readonly [label: string, value: string]>;
  description: string;
}

export const BODIES: readonly BodyDef[] = [
  {
    id: 'sun',
    name: '太陽',
    reading: 'たいよう',
    nameEn: 'Sun',
    kind: 'star',
    radiusKm: 695_700,
    rotationHours: 609.12,
    axialTiltDeg: 7.25,
    pole: [286.13, 63.87],
    meridian: [84.176, 14.1844],
    color: '#ffcc66',
    texture: 'sun',
    viewDistance: 6,
    key: '0',
    facts: [['{大|おお}きさ', '{地球|ちきゅう}が 109こ ならぶ はば'], ['{表面|ひょうめん}の {温度|おんど}', 'やく 5,500℃'], ['{中心|ちゅうしん}の {温度|おんど}', 'やく 1,500{万|まん}℃'], ['{光|ひかり}が {地球|ちきゅう}に とどくまで', 'やく 8{分|ふん}20{秒|びょう}']],
    description: '{太陽系|たいようけい}の まんなかで もえている {星|ほし}。{太陽系|たいようけい}の {重|おも}さの 99.8%は {太陽|たいよう}なんだ。ぜったいに {直接|ちょくせつ} {見|み}ては いけないよ！',
  },
  {
    id: 'mercury',
    name: '水星',
    reading: 'すいせい',
    nameEn: 'Mercury',
    kind: 'planet',
    radiusKm: 2_439.7,
    rotationHours: 1_407.6,
    axialTiltDeg: 0.03,
    pole: [281.0103, 61.4155],
    meridian: [329.5988, 6.1385108],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}の 0.4{倍|ばい}（いちばん {小|ちい}さい {惑星|わくせい}）'], ['{太陽|たいよう}からの きょり', 'やく 5,800{万|まん}km'], ['1{年|ねん}の ながさ', '88{日|にち}'], ['{温度|おんど}', 'ひる 430℃ ／ よる −180℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 11kg']],
    description: '{太陽|たいよう}に いちばん {近|ちか}い {惑星|わくせい}。{空気|くうき}が ほとんど ないので、ひるは とても あつく、よるは とても さむいよ。',
  },
  {
    id: 'venus',
    name: '金星',
    reading: 'きんせい',
    nameEn: 'Venus',
    kind: 'planet',
    radiusKm: 6_051.8,
    rotationHours: -5_832.5,
    axialTiltDeg: 177.4,
    pole: [272.76, 67.16],
    meridian: [160.2, -1.4813688],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}と ほぼ おなじ'], ['{太陽|たいよう}からの きょり', 'やく 1{億|おく}800{万|まん}km'], ['1{年|ねん}の ながさ', '225{日|にち}'], ['{温度|おんど}', 'やく 465℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 27kg']],
    description: 'あつい {雲|くも}に つつまれた、{太陽系|たいようけい}で いちばん あつい {惑星|わくせい}。{太陽|たいよう}が {西|にし}から のぼる ふしぎな {星|ほし}だよ。',
  },
  {
    id: 'earth',
    name: '地球',
    reading: 'ちきゅう',
    nameEn: 'Earth',
    kind: 'planet',
    radiusKm: 6_371,
    rotationHours: 23.9345,
    axialTiltDeg: 23.44,
    pole: [0, 90],
    meridian: [190.147, 360.9856235],
    shape: [6_378.1, 6_356.8],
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
    facts: [['{大|おお}きさ', 'まわりを 1しゅう やく 4{万|まん}km'], ['{太陽|たいよう}からの きょり', 'やく 1{億|おく}5,000{万|まん}km'], ['1{年|ねん}の ながさ', '365{日|にち}'], ['{温度|おんど}', 'へいきん やく 15℃']],
    description: 'わたしたちが すんでいる {星|ほし}。{水|みず}の {海|うみ}と {生|い}き{物|もの}が いる ことが わかっている、ただ ひとつの {星|ほし}だよ。',
  },
  {
    id: 'moon',
    name: '月',
    reading: 'つき',
    nameEn: 'Moon',
    kind: 'moon',
    radiusKm: 1_737.4,
    rotationHours: 655.7,
    axialTiltDeg: 6.68,
    pole: [269.9949, 66.5392],
    bumpTexture: 'moon-bump',
    tidallyLocked: true,
    moon: { parent: 'earth', radiusKm: 384_400, periodDays: 27.321661, inclinationDeg: 5.145, phaseDeg: 218.316 },
    color: '#cfcfcf',
    texture: 'moon',
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{地球|ちきゅう}の やく 4ぶんの1'], ['{地球|ちきゅう}からの きょり', 'やく 38{万|まん}km'], ['{温度|おんど}', 'ひる 120℃ ／ よる −170℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 5kg']],
    description: '{地球|ちきゅう}の まわりを まわる {衛星|えいせい}。いつも おなじ {面|めん}を {地球|ちきゅう}に むけているので、うらがわは {地球|ちきゅう}から {見|み}えないんだ。',
  },
  {
    // 軌道要素：JPL Small-Body Database（元期 JD 2461200.5）を J2000 の平均黄経に直したもの
    id: 'ryugu',
    name: 'リュウグウ',
    nameEn: 'Ryugu',
    kind: 'asteroid',
    radiusKm: 0.448,
    rotationHours: 7.63262,
    axialTiltDeg: 171.6,
    // 自転軸（はやぶさ2 の観測）。ほかの惑星とは さかさまに まわっている
    pole: [96.3956, -66.3937],
    elements: {
      a: [1.190918932702464, 0],
      e: [0.1910730046480051, 0],
      I: [5.866442486408568, 0],
      L: [42.80408417774288, 27_699.44064948343],
      peri: [102.89870621143336, 0],
      node: [251.2897123995624, 0],
    },
    color: '#8c8680',
    texture: 'ryugu',
    viewDistance: 6,
    facts: [['なかま', '{小惑星|しょうわくせい}'], ['{大|おお}きさ', 'はば やく 1km'], ['かたち', 'そろばんの {玉|たま}（コマ）みたい'], ['1{日|にち}の ながさ', '7{時間|じかん}38{分|ぷん}'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 0.4g']],
    description: '{日本|にっぽん}の {探査機|たんさき}「はやぶさ2」が {着陸|ちゃくりく}して、すなを {地球|ちきゅう}へ もちかえった {小惑星|しょうわくせい}。その すなからは、{生|い}きものの もとに なる アミノ{酸|さん}も {見|み}つかったんだ。',
  },
  {
    id: 'mars',
    name: '火星',
    reading: 'かせい',
    nameEn: 'Mars',
    kind: 'planet',
    radiusKm: 3_389.5,
    rotationHours: 24.6229,
    axialTiltDeg: 25.19,
    pole: [317.681, 52.887],
    meridian: [176.049, 350.891983],
    shape: [3_396.2, 3_376.2],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}の やく はんぶん'], ['{太陽|たいよう}からの きょり', 'やく 2{億|おく}2,800{万|まん}km'], ['1{年|ねん}の ながさ', '687{日|にち}（{地球|ちきゅう}の やく 2{年|ねん}）'], ['1{日|にち}の ながさ', '24{時間|じかん}40{分|ぷん}'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 11kg']],
    description: 'さびた {鉄|てつ}を ふくむ {赤|あか}い すなに おおわれた {惑星|わくせい}。エベレストの 2{倍|ばい}いじょう たかい {火山|かざん}「オリンポス{山|さん}」が あるよ。',
  },
  {
    id: 'jupiter',
    name: '木星',
    reading: 'もくせい',
    nameEn: 'Jupiter',
    kind: 'planet',
    radiusKm: 69_911,
    rotationHours: 9.925,
    axialTiltDeg: 3.13,
    pole: [268.057, 64.495],
    meridian: [284.95, 870.536],
    shape: [71_492, 66_854],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}が 11こ ならぶ はば'], ['{太陽|たいよう}からの きょり', 'やく 7{億|おく}8,000{万|まん}km'], ['1{年|ねん}の ながさ', 'やく 12{年|ねん}'], ['1{日|にち}の ながさ', 'やく 10{時間|じかん}'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 76kg']],
    description: '{太陽系|たいようけい}で いちばん {大|おお}きな {惑星|わくせい}。{地球|ちきゅう}より {大|おお}きな うずまき「{大赤斑|だいせきはん}」が、なん{百|びゃく}{年|ねん}も まわりつづけているよ。',
  },
  {
    id: 'io',
    name: 'イオ',
    nameEn: 'Io',
    kind: 'moon',
    radiusKm: 1_821.6,
    rotationHours: 42.46,
    axialTiltDeg: 0,
    pole: [268.05, 64.5],
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 421_700, periodDays: 1.769138, inclinationDeg: 3.13, phaseDeg: 106, equatorial: true },
    color: '#e8d36a',
    texture: 'io',
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{月|つき}より すこし {大|おお}きい'], ['{木星|もくせい}からの きょり', 'やく 42{万|まん}km'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 5.5kg']],
    description: '{太陽系|たいようけい}で いちばん {火山|かざん}が かつどうしている {星|ほし}。きいろいのは {硫黄|いおう}の いろなんだ。',
  },
  {
    id: 'europa',
    name: 'エウロパ',
    nameEn: 'Europa',
    kind: 'moon',
    radiusKm: 1_560.8,
    rotationHours: 85.23,
    axialTiltDeg: 0.1,
    pole: [268.08, 64.51],
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 671_034, periodDays: 3.551181, inclinationDeg: 3.6, phaseDeg: 176, equatorial: true },
    color: '#d8cbb0',
    texture: 'europa',
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{月|つき}より すこし {小|ちい}さい'], ['{木星|もくせい}からの きょり', 'やく 67{万|まん}km'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 4kg']],
    description: 'こおりの {地面|じめん}の {下|した}に、{大|おお}きな {海|うみ}が あると かんがえられている。{生|い}き{物|もの}が いるかも しれない、と {注目|ちゅうもく}されているよ。',
  },
  {
    id: 'ganymede',
    name: 'ガニメデ',
    nameEn: 'Ganymede',
    kind: 'moon',
    radiusKm: 2_634.1,
    rotationHours: 171.7,
    axialTiltDeg: 0.2,
    pole: [268.2, 64.57],
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 1_070_412, periodDays: 7.154553, inclinationDeg: 3.3, phaseDeg: 121, equatorial: true },
    color: '#b8ab98',
    texture: 'ganymede',
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{水星|すいせい}より {大|おお}きい！'], ['{木星|もくせい}からの きょり', 'やく 107{万|まん}km'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 4.4kg']],
    description: '{太陽系|たいようけい}で いちばん {大|おお}きな {衛星|えいせい}。{惑星|わくせい}の {水星|すいせい}よりも {大|おお}きいんだ。',
  },
  {
    id: 'callisto',
    name: 'カリスト',
    nameEn: 'Callisto',
    kind: 'moon',
    radiusKm: 2_410.3,
    rotationHours: 400.5,
    axialTiltDeg: 0,
    pole: [268.72, 64.83],
    tidallyLocked: true,
    moon: { parent: 'jupiter', radiusKm: 1_882_709, periodDays: 16.689018, inclinationDeg: 2.9, phaseDeg: 300, equatorial: true },
    color: '#8c7f70',
    texture: 'callisto',
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{水星|すいせい}と ほぼ おなじ'], ['{木星|もくせい}からの きょり', 'やく 188{万|まん}km'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 3.8kg']],
    description: 'クレーターだらけの {衛星|えいせい}。なん{十|じゅう}{億|おく}{年|ねん}も ほとんど かわっていない、とても ふるい {地面|じめん}だよ。',
  },
  {
    id: 'saturn',
    name: '土星',
    reading: 'どせい',
    nameEn: 'Saturn',
    kind: 'planet',
    radiusKm: 58_232,
    rotationHours: 10.56,
    axialTiltDeg: 26.73,
    pole: [40.589, 83.537],
    meridian: [38.9, 810.7939024],
    shape: [60_268, 54_364],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}が 9こ ならぶ はば'], ['{太陽|たいよう}からの きょり', 'やく 14{億|おく}3,000{万|まん}km'], ['1{年|ねん}の ながさ', 'やく 29{年|ねん}'], ['1{日|にち}の ながさ', 'やく 10{時間|じかん}半'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 32kg']],
    description: 'こおりの つぶで できた、きれいな {環|わ}を もつ {惑星|わくせい}。とても かるくて、{大|おお}きな プールが あれば {水|みず}に うかぶんだ。',
  },
  {
    id: 'titan',
    name: 'タイタン',
    nameEn: 'Titan',
    kind: 'moon',
    radiusKm: 2_574.7,
    rotationHours: 382.7,
    axialTiltDeg: 0.3,
    pole: [39.4827, 83.4279],
    tidallyLocked: true,
    moon: { parent: 'saturn', radiusKm: 1_221_870, periodDays: 15.945, inclinationDeg: 26.73, phaseDeg: 30, equatorial: true },
    color: '#e0a650',
    texture: 'titan',
    atmosphere: { color: '#ffb35c', strength: 1.3, scale: 1.06 },
    viewDistance: 3.5,
    facts: [['{大|おお}きさ', '{水星|すいせい}より {大|おお}きい'], ['{土星|どせい}からの きょり', 'やく 122{万|まん}km'], ['{温度|おんど}', 'やく −180℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 4kg']],
    description: 'ぶあつい {空気|くうき}に つつまれた {衛星|えいせい}。メタンの {雨|あめ}が ふって、{川|かわ}や {湖|みずうみ}が あるんだ。',
  },
  {
    id: 'uranus',
    name: '天王星',
    reading: 'てんのうせい',
    nameEn: 'Uranus',
    kind: 'planet',
    radiusKm: 25_362,
    rotationHours: -17.24,
    axialTiltDeg: 97.77,
    pole: [257.311, -15.175],
    meridian: [203.81, -501.1600928],
    shape: [25_559, 24_973],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}が 4こ ならぶ はば'], ['{太陽|たいよう}からの きょり', 'やく 28{億|おく}7,000{万|まん}km'], ['1{年|ねん}の ながさ', '84{年|ねん}'], ['{温度|おんど}', 'やく −195℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 27kg']],
    description: 'よこだおしに なったまま、ころがるように {太陽|たいよう}の まわりを まわっている {惑星|わくせい}。だから 42{年|ねん}も ひるが つづく ところが あるんだ。',
  },
  {
    id: 'neptune',
    name: '海王星',
    reading: 'かいおうせい',
    nameEn: 'Neptune',
    kind: 'planet',
    radiusKm: 24_622,
    rotationHours: 16.11,
    axialTiltDeg: 28.32,
    pole: [299.36, 43.46],
    meridian: [249.978, 541.1397757],
    shape: [24_764, 24_341],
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
    facts: [['{大|おお}きさ', '{地球|ちきゅう}が 4こ ならぶ はば'], ['{太陽|たいよう}からの きょり', 'やく 45{億|おく}km'], ['1{年|ねん}の ながさ', '165{年|ねん}'], ['{温度|おんど}', 'やく −200℃'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 34kg']],
    description: '{太陽|たいよう}から いちばん {遠|とお}い {惑星|わくせい}。じそく 2,000km いじょうの、{太陽系|たいようけい}で いちばん つよい {風|かぜ}が ふいているよ。',
  },
  {
    id: 'pluto',
    name: '冥王星',
    reading: 'めいおうせい',
    nameEn: 'Pluto',
    kind: 'dwarf',
    radiusKm: 1_188.3,
    rotationHours: -153.29,
    axialTiltDeg: 122.53,
    pole: [132.993, -6.163],
    meridian: [302.695, 56.3625225],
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
    facts: [['なかま', '{準惑星|じゅんわくせい}'], ['{大|おお}きさ', '{月|つき}より {小|ちい}さい'], ['{太陽|たいよう}からの きょり', 'やく 59{億|おく}km'], ['1{年|ねん}の ながさ', '248{年|ねん}'], ['おもさ', '{体重|たいじゅう}30kgの{子|こ}なら 2kg']],
    description: '2006{年|ねん}に「{準惑星|じゅんわくせい}」の なかまに なった {星|ほし}。ハートの かたちを した しろい こおりの {平原|へいげん}が あるよ。',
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
