/**
 * 「とびこむ／おりる」3D 降下体験のデータ。
 *
 * 高さ（alt, km）の基準：
 * - 木星・土星：気圧が 1 気圧になる高さ（だいたい雲のてっぺん）を 0 とする
 * - 金星・火星：地面を 0 とする
 *
 * 気圧・温度は探査機の観測（ガリレオ、カッシーニ、ベネラ、パーサビアランスなど）と
 * 標準的な大気モデルをもとにした「おおよそ」の値。深い所は推定（もしもの話）。
 */

export type DiveId = 'sun' | 'jupiter' | 'saturn' | 'uranus' | 'neptune' | 'venus' | 'mars' | 'earth' | 'moon' | 'mercury' | 'titan';

/** [高さ km, 気圧 bar, 温度 ℃（不明は NaN）] 高い方から順に */
export type AtmoPoint = readonly [alt: number, bar: number, celsius: number];

/** [高さ km, 空の色(上), 空の色(地平線), もやの色, もやの濃さ /km, 太陽光 0–1, 熱の光 0–1] */
export type EnvPoint = readonly [
  alt: number,
  skyTop: string,
  skyHorizon: string,
  fog: string,
  fogDensity: number,
  sun: number,
  glow: number,
];

export interface CloudLayer {
  top: number;
  bottom: number;
  /** 上面（光が当たる側）の色 */
  color: string;
  /** 下面（かげ）の色 */
  shade: string;
  /** 雲の量（1 = ふつう） */
  amount: number;
  lightning?: boolean;
  /** 熱で光るガス（太陽の光ではなく、熱の光で照らす） */
  hot?: boolean;
}

export interface DiveKey {
  /** 体験の中の時間 [秒] */
  t: number;
  alt: number;
  /** 実際にかかる時間（突入からの経過） [秒] */
  real: number;
  /** 実際の落下の速さ [km/s] */
  speed: number;
  /** カメラの高さの角度 [deg]（90 = 真上から見下ろす、0 = 真横、マイナス = 下から見上げる） */
  pitch: number;
  /** カメラと宇宙飛行士の距離 [m]（省略時は前の値） */
  camDist?: number;
  /** パラシュートを開く(true)・はずす(false) */
  chute?: boolean;
  /** ロケット噴射 */
  jet?: boolean;
  /** 着地して立つ */
  land?: boolean;
  /** 画面に大きく出す数字（例: "−140℃"） */
  big?: string;
  /** 太陽の高さ [deg]（省略時は前の値） */
  sunElev?: number;
  /** 深さゲージに出す短い名前 */
  gauge?: string;
  title?: string;
  text?: string;
  /** 推定（まだ だれも行ったことがない）区間 */
  guess?: boolean;
}

export interface DiveDef {
  id: DiveId;
  /** 高さの表示：雲（1 気圧）基準か、地面基準か */
  /** 高さの基準：雲（1 気圧）・地面・星の表面（光球） */
  datum: 'cloud' | 'ground' | 'star';
  radiusKm: number;
  texture: string;
  atmosphereColor: string;
  /** 観測地点の緯度（環やしま模様の向きに使う） */
  latitudeDeg: number;
  rings?: { innerKm: number; outerKm: number; texture: string };
  /** 大気圏突入で空気が光る高さの範囲 [上, 下]（空気がない星は null） */
  entry: readonly [top: number, bottom: number] | null;
  /** 地表の重力 [m/s²] */
  gravity: number;
  /** 空気のこさによるブレーキ（金星は水の中のように重い） */
  airDrag?: number;
  /** 空に見える太陽の大きさ [度] */
  sunSize?: number;
  /** 空に地球が見える（月） */
  earthInSky?: boolean;
  /** 地表を歩くときのひとこと */
  walkTip?: string;
  /** つばさで はばたいて空を飛べる（タイタン） */
  canFly?: boolean;
  profile: readonly AtmoPoint[];
  env: readonly EnvPoint[];
  clouds: readonly CloudLayer[];
  /** 地面（歩いて探検できる星） */
  terrain?: { kind: 'venus' | 'mars' | 'earth' | 'moon' | 'mercury' | 'titan' };
  /** 太陽のまわりの光の色（昼 / 夕方） */
  sunGlow: readonly [day: string, sunset: string];
  /** 雨・氷のつぶ（なし = null） */
  particles: string | null;
  keys: readonly DiveKey[];
}

const JUPITER: DiveDef = {
  id: 'jupiter',
  datum: 'cloud',
  radiusKm: 71_492,
  texture: 'jupiter',
  atmosphereColor: '#f3dcc0',
  latitudeDeg: 6.5,
  entry: [460, 120],
  gravity: 24.8,
  profile: [
    [300, 1e-6, NaN],
    [150, 0.001, -120],
    [50, 0.1, -163],
    [20, 0.4, -145],
    [0, 1, -108],
    [-30, 2, -70],
    [-70, 5, 0],
    [-100, 9, 50],
    [-150, 22, 152],
    [-400, 150, 500],
    [-1000, 2000, 1400],
  ],
  env: [
    [130000, '#000004', '#000004', '#000004', 0, 1, 0],
    [3000, '#000004', '#050a14', '#1a1a20', 0, 1, 0],
    [400, '#00030a', '#16223a', '#2a2a30', 0.0004, 1, 0],
    [60, '#08122a', '#6a7a96', '#8c8c8e', 0.0025, 1, 0],
    [14, '#34445e', '#cfc7b4', '#d8d0c0', 0.008, 0.95, 0],
    [0, '#a8a290', '#e2dacb', '#dcd3c2', 0.12, 0.7, 0],
    [-12, '#9a907c', '#c8bca4', '#bfb39a', 0.06, 0.5, 0],
    [-30, '#5e4430', '#8e6a48', '#7c5c3e', 0.16, 0.3, 0],
    [-48, '#3a2c22', '#5a4636', '#4c3a2c', 0.06, 0.18, 0],
    [-68, '#26282e', '#3e4048', '#34363e', 0.2, 0.08, 0],
    [-95, '#0e0e12', '#1c1c22', '#18181c', 0.08, 0.02, 0],
    [-150, '#0a0706', '#140c08', '#120a06', 0.06, 0, 0.05],
    [-400, '#1c0804', '#3e1206', '#2e0e04', 0.06, 0, 0.5],
    [-1000, '#461206', '#b0400e', '#7a2808', 0.07, 0, 1],
  ],
  clouds: [
    { top: 14, bottom: -6, color: '#f6efe2', shade: '#b4a68e', amount: 1.1 },
    { top: -24, bottom: -40, color: '#d29c66', shade: '#6a4a30', amount: 1 },
    { top: -62, bottom: -88, color: '#e2e8ee', shade: '#54606c', amount: 1, lightning: true },
    { top: -150, bottom: -1100, color: '#ff8a3a', shade: '#3a0a02', amount: 0.9, hot: true },
  ],
  sunGlow: ['#fff2d6', '#ffd0a0'],
  particles: '#e8f0ff',
  keys: [
    {
      t: 0, alt: 120000, real: 0, speed: 47, pitch: 58, camDist: 7, sunElev: 38, gauge: 'うちゅう',
      title: '{木星|もくせい}へ まっすぐ！',
      text: '{探査機|たんさき}ガリレオと おなじ コースで、{木星|もくせい}に とびこむよ。はやさは {秒速|びょうそく} 47km — {地球|ちきゅう}を 15{分|ふん}で 1しゅう できる はやさ！',
    },
    {
      t: 13, alt: 460, real: 2543, speed: 47, pitch: 60, big: '16,000℃', gauge: '{突入|とつにゅう}',
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: '{空気|くうき}に ぶつかって、まわりが まっかに {光|ひか}る！ ものすごい ブレーキで、からだの {重|おも}さが 230{倍|ばい}にも なるんだ。',
    },
    { t: 18, alt: 150, real: 2600, speed: 4, pitch: 50 },
    {
      t: 24, alt: 50, real: 2723, speed: 0.4, pitch: 12, camDist: 14, chute: true, big: '−163℃', gauge: 'パラシュート',
      title: 'パラシュートを ひらく',
      text: 'ブレーキが おわって、パラシュートを ひらいた。ここからは ゆっくり おりていくよ。{空|そら}は うすい {青|あお}。',
    },
    {
      t: 32, alt: 12, real: 3103, speed: 0.1, pitch: 40, camDist: 8, chute: false, big: '−140℃', gauge: 'しろい{雲|くも}',
      title: 'しろい {雲|くも}の なかへ',
      text: 'パラシュートを はずして、アンモニアの こおりで できた しろい {雲|くも}へ ダイブ！ {木星|もくせい}の しまもようの しろい ところだよ。',
    },
    {
      t: 42, alt: -26, real: 3593, speed: 0.08, pitch: 55, big: '2{気圧|きあつ}', gauge: '{茶色|ちゃいろ}い{雲|くも}',
      title: '{茶色|ちゃいろ}い {雲|くも}',
      text: 'くさった たまごのような においの ガス（{硫化水素|りゅうかすいそ}アンモニウム）で できた {雲|くも}。{太陽|たいよう}の {光|ひかり}が とどかなくなって、くらく なってきた。',
    },
    {
      t: 52, alt: -64, real: 4243, speed: 0.06, pitch: 25, big: '5{気圧|きあつ}', gauge: 'かみなり',
      title: 'かみなりの {雲|くも}',
      text: '{水|みず}の {雲|くも}の なかでは、{地球|ちきゅう}より ずっと {大|おお}きな かみなりが ゴロゴロ。{光|ひか}ってから {音|おと}が とどくまで、すこし じかんが かかるよ。',
    },
    {
      t: 64, alt: -150, real: 5999, speed: 0.035, pitch: 45, big: '22{気圧|きあつ} 150℃', gauge: 'ガリレオの さいご',
      title: 'ガリレオの さいごの {場所|ばしょ}',
      text: '1995{年|ねん}、{探査機|たんさき}ガリレオは ここで {熱|あつ}さと おもさに たえきれず、{通信|つうしん}が とだえた。22{気圧|きあつ}、150℃！',
    },
    {
      t: 75, alt: -400, real: 12243, speed: 0.04, pitch: 60, big: '500℃', gauge: 'まっくら', guess: true,
      title: 'ここから {先|さき}は「もしも」の せかい',
      text: '{人|ひと}が つくった {機械|きかい}は、まだ だれも ここまで きたことがない。あつすぎて、まわりの {空気|くうき}が ぼんやり {光|ひか}りはじめる。',
    },
    {
      t: 87, alt: -1000, real: 27243, speed: 0.04, pitch: 65, big: '1,400℃', gauge: '{液体|えきたい}へ', guess: true,
      title: '{地面|じめん}は どこにも ない',
      text: 'ガスは どんどん こくなって、ドロドロの {液体|えきたい}のように なっていく。{木星|もくせい}には {立|た}てる {地面|じめん}が ないんだ。',
    },
    { t: 94, alt: -1060, real: 28743, speed: 0.04, pitch: 65 },
  ],
};

const SATURN: DiveDef = {
  id: 'saturn',
  datum: 'cloud',
  radiusKm: 60_268,
  texture: 'saturn',
  atmosphereColor: '#f5e6b8',
  latitudeDeg: 32,
  rings: { innerKm: 74_658, outerKm: 136_775, texture: 'saturn-rings' },
  entry: [520, 150],
  gravity: 10.4,
  profile: [
    [2000, 1e-9, NaN],
    [300, 1e-5, NaN],
    [150, 0.003, -170],
    [70, 0.1, -190],
    [0, 1, -139],
    [-40, 1.8, -105],
    [-150, 5, -20],
    [-260, 13, 45],
    [-500, 100, 300],
    [-1000, 1000, 900],
  ],
  env: [
    [120000, '#000004', '#000004', '#000004', 0, 1, 0],
    [3000, '#000004', '#06080e', '#1a1a1c', 0, 1, 0],
    [500, '#01030a', '#1e2436', '#2c2c2a', 0.0004, 1, 0],
    [80, '#0c1424', '#727a8a', '#a09a86', 0.0025, 1, 0],
    [5, '#4a5262', '#d8cca8', '#dccfae', 0.009, 0.9, 0],
    [-15, '#b8ac8a', '#e4d8bc', '#ddd1b2', 0.12, 0.65, 0],
    [-80, '#7a6a4c', '#9c8a66', '#8a7a58', 0.05, 0.35, 0],
    [-150, '#4a3a28', '#6a543a', '#5a4630', 0.16, 0.15, 0],
    [-200, '#262420', '#3a3630', '#302c28', 0.06, 0.06, 0],
    [-260, '#16161a', '#28282e', '#202026', 0.2, 0.02, 0],
    [-500, '#140804', '#2c1006', '#220c04', 0.06, 0, 0.4],
    [-1000, '#3c1206', '#982e0a', '#661e06', 0.07, 0, 1],
  ],
  clouds: [
    { top: -8, bottom: -60, color: '#f4ead0', shade: '#b8a478', amount: 1 },
    { top: -138, bottom: -165, color: '#cca476', shade: '#6a5034', amount: 0.9 },
    { top: -240, bottom: -280, color: '#dadde2', shade: '#545a62', amount: 1, lightning: true },
    { top: -320, bottom: -1100, color: '#ff9a4a', shade: '#2a0a02', amount: 0.9, hot: true },
  ],
  sunGlow: ['#fff4dc', '#ffd8a8'],
  particles: '#f4f0e0',
  keys: [
    {
      t: 0, alt: 110000, real: 0, speed: 34, pitch: 22, camDist: 7, sunElev: 30, gauge: 'うちゅう',
      title: '{土星|どせい}へ とびこむ',
      text: '{土星|どせい}の {環|わ}の {内側|うちがわ}を とおりぬけて、{雲|くも}に むかって おちていくよ。うしろの {空|そら}に {環|わ}が {見|み}えるかな？',
    },
    {
      t: 13, alt: 1500, real: 3190, speed: 34, pitch: 60, gauge: 'カッシーニ',
      title: 'カッシーニが もえつきた {高|たか}さ',
      text: '2017{年|ねん}、{探査機|たんさき}カッシーニは この あたりで {大気|たいき}に ぶつかって もえつき、20{年|ねん}の たびを おえたんだ。',
    },
    {
      t: 20, alt: 520, real: 3219, speed: 34, pitch: 55, gauge: '{突入|とつにゅう}', guess: true,
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'ここからは「もしも」の たび。まわりの {空気|くうき}が まっかに {光|ひか}る！ {土星|どせい}の {大気|たいき}は {木星|もくせい}より ふんわり ひろがっているよ。',
    },
    { t: 25, alt: 160, real: 3286, speed: 3, pitch: 45, guess: true },
    {
      t: 31, alt: 60, real: 3446, speed: 0.3, pitch: -25, camDist: 16, chute: true, big: '−190℃', gauge: '{環|わ}の アーチ', guess: true,
      title: '{空|そら}に かかる {環|わ}',
      text: 'パラシュートで ふわり。{見|み}あげると、{空|そら}いっぱいに {環|わ}が {大|おお}きな アーチを えがいている！',
    },
    {
      t: 41, alt: -20, real: 3946, speed: 0.15, pitch: 40, camDist: 8, chute: false, big: '{時速|じそく}1,800km', gauge: '{強風|きょうふう}', guess: true,
      title: 'ものすごい {風|かぜ}',
      text: 'パラシュートを はずして {雲|くも}の なかへ。{雲|くも}が じそく 1,800kmで ながれていく。{新幹線|しんかんせん}の 6{倍|ばい}いじょうの はやさ！',
    },
    {
      t: 52, alt: -145, real: 5146, speed: 0.1, pitch: 50, big: '−20℃', gauge: '{茶色|ちゃいろ}い{雲|くも}', guess: true,
      title: 'くらい {雲|くも}へ',
      text: '{太陽|たいよう}の {光|ひかり}が とどかなくなって、どんどん くらく なる。{下|した}へ いくほど あたたかく なっていくよ。',
    },
    {
      t: 63, alt: -255, real: 6646, speed: 0.08, pitch: 25, big: '13{気圧|きあつ}', gauge: 'かみなり', guess: true,
      title: 'かみなりの あらし',
      text: '{水|みず}の {雲|くも}では、{地球|ちきゅう}の かみなりの 1{万|まん}{倍|ばい}もの ちからの かみなりが {光|ひか}ることも あるんだ。',
    },
    {
      t: 75, alt: -500, real: 9646, speed: 0.06, pitch: 55, big: '300℃', gauge: 'ダイヤ？', guess: true,
      title: 'ダイヤモンドの {雨|あめ}？',
      text: 'もっと {下|した}では、あつさと おもさで ダイヤモンドの {雨|あめ}が ふっているかも しれない、と かんがえる {科学者|かがくしゃ}も いるよ。',
    },
    {
      t: 87, alt: -1000, real: 18146, speed: 0.05, pitch: 60, big: '900℃', gauge: '{液体|えきたい}へ', guess: true,
      title: '{地面|じめん}は ない',
      text: '{土星|どせい}にも {立|た}てる {地面|じめん}は ない。ガスは だんだん {液体|えきたい}のように なっていくんだ。',
    },
    { t: 94, alt: -1060, real: 19146, speed: 0.05, pitch: 60 },
  ],
};

const VENUS: DiveDef = {
  id: 'venus',
  datum: 'ground',
  radiusKm: 6_051.8,
  texture: 'venus',
  atmosphereColor: '#ffdca0',
  latitudeDeg: -7.5,
  entry: [130, 70],
  gravity: 8.87,
  airDrag: 0.16,
  walkTip: '{空気|くうき}が とても こくて おもいので、{水|みず}の {中|なか}みたいに うごきが ゆっくりに なるよ。ジャンプも ふんわり。',
  profile: [
    [250, 1e-9, NaN],
    [130, 1e-6, NaN],
    [100, 3e-5, -100],
    [80, 0.005, -80],
    [70, 0.035, -43],
    [60, 0.24, -10],
    [55, 0.53, 27],
    [50, 1.07, 75],
    [48, 1.3, 95],
    [40, 3.5, 140],
    [30, 9.6, 220],
    [20, 22.5, 300],
    [10, 47, 385],
    [0, 92, 465],
  ],
  env: [
    [20000, '#000004', '#000004', '#000004', 0, 1, 0],
    [250, '#000004', '#0c1018', '#20201e', 0, 1, 0],
    [110, '#03081a', '#7a869c', '#c8c8c4', 0.001, 1, 0],
    [74, '#3e5070', '#ece6d6', '#f2ebda', 0.006, 1, 0],
    [64, '#e6dcc2', '#f2e8cc', '#efe4c6', 0.14, 0.8, 0],
    [54, '#d2b67c', '#dec58e', '#d8bd84', 0.18, 0.55, 0],
    [48.5, '#b88e4c', '#cba060', '#c39656', 0.2, 0.4, 0],
    [44, '#a87a3c', '#c6924c', '#b88844', 0.03, 0.36, 0],
    [25, '#9a6630', '#c88a44', '#b47a38', 0.016, 0.32, 0],
    [0, '#7e4416', '#c8803c', '#a86a2a', 0.011, 0.3, 0.06],
  ],
  clouds: [
    { top: 70, bottom: 57, color: '#fbf5e4', shade: '#d6c69a', amount: 1 },
    { top: 57, bottom: 51, color: '#ecd8a2', shade: '#a8884a', amount: 0.9 },
    { top: 51, bottom: 48, color: '#dcbc74', shade: '#8a6a30', amount: 1.2 },
  ],
  terrain: { kind: 'venus' },
  sunGlow: ['#fff6e0', '#ffd090'],
  particles: '#fff0b0',
  keys: [
    {
      t: 0, alt: 15000, real: 0, speed: 11, pitch: 55, camDist: 7, sunElev: 35, gauge: 'うちゅう',
      title: '{金星|きんせい}の {地面|じめん}を めざそう',
      text: '{探査機|たんさき}ベネラ13{号|ごう}と おなじように、ぶあつい {雲|くも}の {下|した}の {地面|じめん}まで おりていくよ。',
    },
    {
      t: 11, alt: 130, real: 1350, speed: 11, pitch: 60, gauge: '{突入|とつにゅう}',
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'まわりが まっかに {光|ひか}る！ {秒速|びょうそく} 11kmから、いっきに ブレーキが かかるよ。',
    },
    {
      t: 19, alt: 76, real: 1489, speed: 0.2, pitch: 15, camDist: 14, chute: true, big: '−40℃', gauge: 'まぶしい{雲|くも}',
      title: 'まぶしい {雲|くも}の うみ',
      text: '{金星|きんせい}を つつむ {硫酸|りゅうさん}の {雲|くも}。{太陽|たいよう}の {光|ひかり}を はねかえして、まっしろに かがやいている。',
    },
    {
      t: 30, alt: 55, real: 1959, speed: 0.03, pitch: 20, big: '27℃', gauge: '{地球|ちきゅう}に にた{高|たか}さ',
      title: '{地球|ちきゅう}に にている {高|たか}さ',
      text: 'この {高|たか}さは、きおんも {空気|くうき}の おもさも {地球|ちきゅう}と ほぼ おなじ。でも まわりは {硫酸|りゅうさん}の {雲|くも}だらけ！',
    },
    {
      t: 40, alt: 46, real: 2389, speed: 0.02, pitch: 45, camDist: 8, chute: false, big: '100℃', gauge: '{雲|くも}の {下|した}',
      title: '{雲|くも}を ぬけた！',
      text: 'パラシュートを はずして、{雲|くも}の {下|した}へ。オレンジいろに かすんだ せかいで、{太陽|たいよう}は もう {見|み}えない。とおくに {大|おお}きな {火山|かざん}が {見|み}えるかな？',
    },
    {
      t: 52, alt: 18, real: 3739, speed: 0.012, pitch: 35, big: '300℃', gauge: 'あつい！',
      title: 'どんどん あつく、おもく',
      text: '300℃、22{気圧|きあつ}。{下|した}へ いくほど {空気|くうき}が おもく なって、ゆっくりとしか おちられない。',
    },
    {
      t: 63, alt: 0.00095, real: 4939, speed: 0.008, pitch: 8, camDist: 6, land: true, big: '465℃ 92{気圧|きあつ}', gauge: '{地面|じめん}',
      title: '{金星|きんせい}の {地面|じめん}に {到着|とうちゃく}！',
      text: '465℃、92{気圧|きあつ}。ベネラ13{号|ごう}は ここで 2{時間|じかん} がんばって、カラー{写真|しゃしん}を {地球|ちきゅう}に おくったんだ。ドラッグで まわりを {見|み}てみよう。',
    },
    { t: 78, alt: 0.00095, real: 5839, speed: 0, pitch: 8 },
  ],
};

const MARS: DiveDef = {
  id: 'mars',
  datum: 'ground',
  radiusKm: 3_389.5,
  texture: 'mars',
  atmosphereColor: '#f0a070',
  latitudeDeg: 18.4,
  entry: [125, 30],
  gravity: 3.71,
  airDrag: 0.0002,
  sunSize: 0.35,
  walkTip: '{重力|じゅうりょく}は {地球|ちきゅう}の 0.38{倍|ばい}。{地球|ちきゅう}の 2.6{倍|ばい} たかく ジャンプ できるよ。{赤|あか}い すなに あしあとも のこるね。',
  profile: [
    [200, 1e-9, NaN],
    [125, 1e-7, NaN],
    [80, 1e-5, -130],
    [40, 0.00035, -110],
    [20, 0.0018, -90],
    [10, 0.0033, -75],
    [0, 0.0061, -63],
  ],
  env: [
    [12000, '#000004', '#000004', '#000004', 0, 1, 0],
    [200, '#000004', '#0c0808', '#1a1414', 0, 1, 0],
    [80, '#04030a', '#4a3430', '#7a5e50', 0.0012, 1, 0],
    [30, '#2e2426', '#c09474', '#c49c7a', 0.004, 1, 0],
    [0, '#a87c5c', '#e2be96', '#d6ae86', 0.008, 1, 0],
  ],
  clouds: [{ top: 34, bottom: 28, color: '#f0e6dc', shade: '#b8a090', amount: 0.25 }],
  terrain: { kind: 'mars' },
  sunGlow: ['#fff2e0', '#7aa6e6'],
  particles: null,
  keys: [
    {
      t: 0, alt: 9000, real: 0, speed: 5.4, pitch: 55, camDist: 7, sunElev: 42, gauge: 'うちゅう',
      title: '{火星|かせい}に {着陸|ちゃくりく}しよう',
      text: '{探査車|たんさしゃ}パーサビアランスと おなじ ルートで、{火星|かせい}の {地面|じめん}を めざすよ。「{恐怖|きょうふ}の 7{分間|ふんかん}」の はじまり！',
    },
    { t: 10, alt: 125, real: 1640, speed: 5.4, pitch: 60, gauge: '{突入|とつにゅう}' },
    {
      t: 16, alt: 45, real: 1706, speed: 2, pitch: 55, big: '1,300℃', gauge: '{熱|ねつ}で まっか',
      title: '{熱|ねつ}で まっかに！',
      text: '{空気|くうき}に ぶつかって、{熱|ねつ}を ふせぐ たて（ヒートシールド）は 1,300℃いじょうに なる。',
    },
    {
      t: 25, alt: 11, real: 1866, speed: 0.45, pitch: 15, camDist: 14, chute: true, big: '−90℃', gauge: 'パラシュート',
      title: 'パラシュートを ひらく',
      text: '{音|おと}より はやい スピードで、{大|おお}きな パラシュートを ひらいた！ {下|した}に ジェゼロ・クレーターが {見|み}えてきた。',
    },
    {
      t: 35, alt: 2.1, real: 2006, speed: 0.08, pitch: 25, camDist: 9, chute: false, jet: true, gauge: 'ロケット',
      title: 'ロケットで ブレーキ',
      text: 'パラシュートを きりはなして、ロケットを ふかしながら ゆっくり おりていく。',
    },
    {
      t: 45, alt: 0.00095, real: 2046, speed: 0.00075, pitch: 8, camDist: 6, land: true, jet: false, big: '−63℃', gauge: '{着陸|ちゃくりく}',
      title: '{着陸|ちゃくりく} せいこう！',
      text: 'スカイクレーンで そっと おろして、{着陸|ちゃくりく}！ {赤|あか}い すなと {岩|いわ}の せかいへ ようこそ。ドラッグで まわりを {見|み}てみよう。',
    },
    { t: 57, alt: 0.00095, real: 2226, speed: 0, pitch: 6, sunElev: 30 },
    {
      t: 67, alt: 0.00095, real: 21626, speed: 0, pitch: 4, sunElev: 2, gauge: '{夕焼|ゆうや}け',
      title: '{火星|かせい}の {夕焼|ゆうや}けは {青|あお}い！',
      text: '{日|ひ}が しずむと、{太陽|たいよう}の まわりが {青|あお}く なる。こまかい すなぼこりが {青|あお}い {光|ひかり}を {太陽|たいよう}の まわりに あつめるからだよ。',
    },
    { t: 81, alt: 0.00095, real: 23126, speed: 0, pitch: 4, sunElev: -4 },
  ],
};


const EARTH: DiveDef = {
  id: 'earth',
  datum: 'ground',
  radiusKm: 6_371,
  texture: 'earth',
  atmosphereColor: '#7fb6ff',
  latitudeDeg: 35.3,
  entry: [100, 40],
  gravity: 9.81,
  airDrag: 0.006,
  sunSize: 0.53,
  walkTip: 'これが ふだんの {重力|じゅうりょく}。ジャンプの {高|たか}さを おぼえて、ほかの {星|ほし}と くらべて みよう！',
  profile: [
    [400, 1e-12, NaN],
    [100, 3.2e-7, -78],
    [80, 1e-5, -88],
    [50, 0.0008, -2],
    [30, 0.012, -46],
    [20, 0.055, -56],
    [11, 0.227, -56],
    [5, 0.54, -17],
    [1.5, 0.85, 5],
    [0, 1.013, 15],
  ],
  env: [
    [40000, '#000004', '#000004', '#000004', 0, 1, 0],
    [400, '#000004', '#06102a', '#101830', 0, 1, 0],
    [100, '#020814', '#1e3c7a', '#3a5a9a', 0.0005, 1, 0],
    [40, '#071a44', '#5a86c8', '#8eaee0', 0.001, 1, 0],
    [12, '#1a4a9a', '#9cc0ea', '#bcd4f0', 0.002, 1, 0],
    [3, '#2f66c4', '#b4d0f0', '#c8dcf4', 0.006, 1, 0],
    [2, '#7a96c0', '#dfe8f4', '#e4ecf6', 0.12, 0.9, 0],
    [1.2, '#3a74d0', '#bcd6f2', '#c6daf2', 0.006, 1, 0],
    [0, '#3a78d4', '#c0d8f2', '#cadcf2', 0.004, 1, 0],
  ],
  clouds: [
    { top: 10, bottom: 8.6, color: '#ffffff', shade: '#c8d4e4', amount: 0.3 },
    { top: 2.8, bottom: 1.3, color: '#ffffff', shade: '#9aa8bc', amount: 0.75 },
  ],
  terrain: { kind: 'earth' },
  sunGlow: ['#fff8e8', '#ffb070'],
  particles: null,
  keys: [
    {
      t: 0, alt: 400, real: 0, speed: 7.7, pitch: 55, camDist: 7, sunElev: 50, gauge: 'うちゅう',
      title: '{地球|ちきゅう}へ かえろう',
      text: '{国際宇宙|こくさいうちゅう}ステーションと おなじ {高|たか}さ（400km）から、ソユーズ{宇宙船|うちゅうせん}のように {地球|ちきゅう}へ もどるよ。',
    },
    {
      t: 10, alt: 100, real: 1800, speed: 7.6, pitch: 58, gauge: '{突入|とつにゅう}', big: '1,500℃',
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'まわりの {空気|くうき}が おしつぶされて、1,500℃くらいに あつくなる。{流|なが}れ{星|ぼし}と おなじように {光|ひか}って {見|み}えるんだ。',
    },
    { t: 16, alt: 40, real: 2100, speed: 1.2, pitch: 45 },
    {
      t: 22, alt: 10.5, real: 2280, speed: 0.23, pitch: 15, camDist: 14, chute: true, big: '−53℃', gauge: 'パラシュート',
      title: 'パラシュートを ひらく',
      text: '{高|たか}さ 10kmで パラシュートを ひらいた。ジェット{機|き}が とぶのと おなじくらいの {高|たか}さだよ。',
    },
    {
      t: 32, alt: 2.2, real: 2900, speed: 0.007, pitch: 20, gauge: 'わたぐも',
      title: 'わたぐものような {雲|くも}',
      text: '{水|みず}の つぶで できた、ふわふわの {雲|くも}を ぬけていくよ。',
    },
    {
      t: 42, alt: 0.00095, real: 3180, speed: 0.0015, pitch: 8, camDist: 6, land: true, chute: false, big: '15℃', gauge: '{着陸|ちゃくりく}',
      title: 'ただいま、{地球|ちきゅう}！',
      text: 'やさしい {重力|じゅうりょく}、すえる {空気|くうき}、{青|あお}い {空|そら}。とおくに {富士山|ふじさん}が {見|み}えるね。',
    },
    { t: 52, alt: 0.00095, real: 3300, speed: 0, pitch: 8 },
  ],
};

const MOON: DiveDef = {
  id: 'moon',
  datum: 'ground',
  radiusKm: 1_737.4,
  texture: 'moon',
  atmosphereColor: '#000000',
  latitudeDeg: 20.2,
  entry: null,
  gravity: 1.62,
  sunSize: 0.53,
  earthInSky: true,
  walkTip: '{重力|じゅうりょく}は {地球|ちきゅう}の 6ぶんの1。ジャンプすると {地球|ちきゅう}の 6{倍|ばい} たかく とべるよ！ あるくと あしあとが のこるね。',
  profile: [
    [200, 1e-15, NaN],
    [0.02, 1e-15, 120],
    [0, 1e-15, 120],
  ],
  env: [
    [20000, '#000000', '#000000', '#000000', 0, 1, 0],
    [0, '#000000', '#000000', '#000000', 0, 1, 0],
  ],
  clouds: [],
  terrain: { kind: 'moon' },
  sunGlow: ['#ffffff', '#ffffff'],
  particles: null,
  keys: [
    {
      t: 0, alt: 110, real: 0, speed: 1.63, pitch: 50, sunElev: 22, gauge: 'つきの まわり',
      title: '{月|つき}の まわりを まわる',
      text: 'アポロ{宇宙船|うちゅうせん}のように、{月|つき}の まわりを まわりながら {着陸|ちゃくりく}の じゅんびを するよ。{空気|くうき}が ないので、ひるでも {空|そら}は まっくら。',
    },
    {
      t: 9, alt: 15, real: 3600, speed: 1.7, pitch: 45, jet: true, gauge: 'エンジン',
      title: 'エンジン {点火|てんか}！',
      text: '{空気|くうき}が ないので、パラシュートは つかえない。ロケットを ふかして ブレーキを かけるよ。',
    },
    {
      t: 20, alt: 1.5, real: 4080, speed: 0.02, pitch: 35, gauge: '{岩|いわ}を よける',
      title: '{岩|いわ}を よけて…',
      text: '1969{年|ねん}、アポロ11{号|ごう}の アームストロング{船長|せんちょう}は、{大|おお}きな {岩|いわ}だらけの {場所|ばしょ}を よけて、じぶんで そうじゅうして {着陸|ちゃくりく}したんだ。',
    },
    {
      t: 30, alt: 0.00095, real: 4350, speed: 0.0006, pitch: 8, camDist: 6, land: true, jet: false, gauge: '{着陸|ちゃくりく}', big: '6ぶんの1の {重力|じゅうりょく}',
      title: '{月面|げつめん} {着陸|ちゃくりく}！',
      text: '{空|そら}には {青|あお}い {地球|ちきゅう}。「あるいて たんけん」で ジャンプして みよう！',
    },
    { t: 40, alt: 0.00095, real: 4500, speed: 0, pitch: 10 },
  ],
};

const MERCURY: DiveDef = {
  id: 'mercury',
  datum: 'ground',
  radiusKm: 2_439.7,
  texture: 'mercury',
  atmosphereColor: '#000000',
  latitudeDeg: 10,
  entry: null,
  gravity: 3.7,
  sunSize: 1.4,
  walkTip: '{重力|じゅうりょく}は {地球|ちきゅう}の 0.38{倍|ばい}。{空|そら}の {大|おお}きな {太陽|たいよう}を {見|み}ながら ジャンプ！',
  profile: [
    [3000, 1e-15, NaN],
    [0.02, 1e-15, 430],
    [0, 1e-15, 430],
  ],
  env: [
    [20000, '#000000', '#000000', '#000000', 0, 1, 0],
    [0, '#000000', '#000000', '#000000', 0, 1, 0],
  ],
  clouds: [],
  terrain: { kind: 'mercury' },
  sunGlow: ['#fff6e8', '#fff0d8'],
  particles: null,
  keys: [
    {
      t: 0, alt: 3000, real: 0, speed: 4, pitch: 50, sunElev: 28, gauge: 'うちゅう',
      title: '{水星|すいせい}へ',
      text: '{太陽|たいよう}に いちばん {近|ちか}い {星|ほし}。{太陽|たいよう}が {地球|ちきゅう}から {見|み}るより 2〜3{倍|ばい} {大|おお}きく {見|み}えるよ！',
    },
    {
      t: 10, alt: 120, real: 900, speed: 3, pitch: 45, jet: true, gauge: 'ロケット',
      title: 'ロケットで ブレーキ',
      text: '{水星|すいせい}にも {空気|くうき}が ほとんど ない。{探査機|たんさき}メッセンジャーは 2015{年|ねん}に {水星|すいせい}に しょうとつして ミッションを おえたけど、きみは ロケットで そっと おりよう。',
    },
    {
      t: 20, alt: 3, real: 1300, speed: 0.06, pitch: 35, gauge: 'がけ',
      title: '{長|なが}い がけ',
      text: '{水星|すいせい}が ひえて ちぢんだときに できた、なん{百|びゃく}kmも つづく がけが あるんだ。',
    },
    {
      t: 30, alt: 0.00095, real: 1500, speed: 0.0008, pitch: 8, camDist: 6, land: true, jet: false, gauge: '{着陸|ちゃくりく}', big: '430℃',
      title: '{水星|すいせい}に {着陸|ちゃくりく}！',
      text: 'ひるは 430℃、よるは −180℃。きびしい {星|ほし}だね。「あるいて たんけん」で ジャンプして みよう！',
    },
    { t: 40, alt: 0.00095, real: 1600, speed: 0, pitch: 10 },
  ],
};

const URANUS: DiveDef = {
  id: 'uranus',
  datum: 'cloud',
  radiusKm: 25_559,
  texture: 'uranus',
  atmosphereColor: '#b8f0ff',
  latitudeDeg: -20,
  rings: { innerKm: 41_800, outerKm: 51_200, texture: 'uranus-rings' },
  entry: [420, 130],
  gravity: 8.87,
  profile: [
    [3000, 1e-9, NaN],
    [400, 1e-6, NaN],
    [150, 1e-4, NaN],
    [100, 0.002, -180],
    [50, 0.1, -224],
    [20, 0.4, -212],
    [0, 1, -197],
    [-30, 2.5, -175],
    [-70, 8, -130],
    [-150, 30, -40],
    [-250, 100, 30],
    [-500, 600, 500],
    [-1000, 5000, 1500],
  ],
  env: [
    [100000, '#000004', '#000004', '#000004', 0, 1, 0],
    [3000, '#000004', '#060c14', '#141c20', 0, 1, 0],
    [400, '#00030a', '#14303a', '#203a40', 0.0004, 1, 0],
    [60, '#0a2a3a', '#6aa8b8', '#88c0c8', 0.0025, 0.9, 0],
    [5, '#3a7a8c', '#a8dce2', '#b4e0e4', 0.01, 0.6, 0],
    [-15, '#5a9aa4', '#8cc4c8', '#90c4c8', 0.12, 0.4, 0],
    [-40, '#2e5a62', '#4a7a80', '#40707a', 0.05, 0.2, 0],
    [-70, '#1a2c30', '#2a4046', '#24383c', 0.16, 0.08, 0],
    [-150, '#0a1012', '#141c1e', '#101618', 0.05, 0.02, 0],
    [-260, '#0a0a0c', '#16161a', '#121214', 0.18, 0, 0.05],
    [-500, '#160806', '#341208', '#260c06', 0.06, 0, 0.4],
    [-1000, '#3a1206', '#902c0a', '#601c06', 0.07, 0, 1],
  ],
  clouds: [
    { top: 2, bottom: -18, color: '#e4fbff', shade: '#7ab4be', amount: 1 },
    { top: -45, bottom: -72, color: '#cfd8cc', shade: '#4a5a58', amount: 0.9 },
    { top: -215, bottom: -260, color: '#dfe6ec', shade: '#4c5660', amount: 1, lightning: true },
    { top: -300, bottom: -1100, color: '#ff9a4a', shade: '#2a0a02', amount: 0.9, hot: true },
  ],
  sunGlow: ['#f4fbff', '#c8f0ff'],
  particles: '#e8fbff',
  keys: [
    {
      t: 0, alt: 60000, real: 0, speed: 22, pitch: 55, camDist: 7, sunElev: 30, gauge: 'うちゅう',
      title: '{天王星|てんのうせい}へ とびこもう',
      text: 'まだ どの {探査機|たんさき}も はいったことの ない {天王星|てんのうせい}。よこだおしで まわる ふしぎな {星|ほし}へ、{秒速|びょうそく} 22kmで おちていくよ。',
    },
    {
      t: 13, alt: 420, real: 2700, speed: 22, pitch: 60, gauge: '{突入|とつにゅう}', guess: true,
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'まわりが まっかに {光|ひか}る！ ここからは まだ だれも {見|み}たことの ない「もしも」の せかい。',
    },
    { t: 18, alt: 150, real: 2760, speed: 3, pitch: 50, guess: true },
    {
      t: 24, alt: 50, real: 2900, speed: 0.3, pitch: 12, camDist: 14, chute: true, big: '−224℃', gauge: 'いちばん さむい', guess: true,
      title: 'いちばん さむい {空|そら}',
      text: '{天王星|てんのうせい}の {空|そら}は −224℃。{太陽系|たいようけい}の {惑星|わくせい}で いちばん さむい {大気|たいき}なんだ。{空|そら}は うすい {水色|みずいろ}。',
    },
    {
      t: 34, alt: -5, real: 3300, speed: 0.12, pitch: 40, camDist: 8, chute: false, big: '−195℃', gauge: 'メタンの{雲|くも}', guess: true,
      title: 'メタンの {雲|くも}',
      text: 'パラシュートを はずして {雲|くも}の なかへ。メタンが {赤|あか}い {光|ひかり}を すいこむので、{天王星|てんのうせい}は {青緑色|あおみどりいろ}に {見|み}えるんだ。',
    },
    {
      t: 45, alt: -58, real: 4000, speed: 0.08, pitch: 50, big: '8{気圧|きあつ}', gauge: 'くさい{雲|くも}', guess: true,
      title: 'くさい においの {雲|くも}',
      text: 'くさった たまごの においの ガス（{硫化水素|りゅうかすいそ}）で できた {雲|くも}。{太陽|たいよう}の {光|ひかり}が とどかなくなってきた。',
    },
    {
      t: 57, alt: -235, real: 6500, speed: 0.06, pitch: 25, big: '100{気圧|きあつ}', gauge: 'かみなり', guess: true,
      title: '{水|みず}の {雲|くも}と かみなり',
      text: 'ずっと {下|した}には {水|みず}の {雲|くも}が あって、かみなりが {光|ひか}っていると かんがえられている。',
    },
    {
      t: 70, alt: -500, real: 10500, speed: 0.06, pitch: 55, big: '500℃', gauge: 'こおりの マントル', guess: true,
      title: '「こおり」の マントルへ',
      text: '「こおり」と よばれるけど、ほんとうは {水|みず}や アンモニアが ものすごく あつく おされた ドロドロの {液体|えきたい}。ダイヤモンドの {雨|あめ}が ふっているかも しれない！',
    },
    {
      t: 83, alt: -1000, real: 19000, speed: 0.05, pitch: 60, big: '1,500℃', gauge: '{液体|えきたい}へ', guess: true,
      title: '{地面|じめん}は ない',
      text: '{天王星|てんのうせい}にも {立|た}てる {地面|じめん}は ない。いつか ほんものの {探査機|たんさき}が とびこんで、たしかめる {日|ひ}が くるかも！',
    },
    { t: 90, alt: -1060, real: 20000, speed: 0.05, pitch: 60 },
  ],
};

const NEPTUNE: DiveDef = {
  id: 'neptune',
  datum: 'cloud',
  radiusKm: 24_764,
  texture: 'neptune',
  atmosphereColor: '#7d9cff',
  latitudeDeg: -22,
  entry: [420, 130],
  gravity: 11.15,
  profile: [
    [3000, 1e-9, NaN],
    [400, 1e-6, NaN],
    [150, 1e-4, NaN],
    [100, 0.002, -170],
    [45, 0.1, -218],
    [20, 0.4, -210],
    [0, 1, -201],
    [-25, 2, -185],
    [-60, 6, -145],
    [-150, 40, -30],
    [-250, 120, 40],
    [-500, 700, 600],
    [-1000, 6000, 1600],
  ],
  env: [
    [100000, '#000004', '#000004', '#000004', 0, 1, 0],
    [3000, '#000004', '#04081a', '#0c1224', 0, 1, 0],
    [400, '#00020c', '#0e1c4a', '#16224a', 0.0004, 1, 0],
    [60, '#040c30', '#2a4ea8', '#4064b8', 0.0025, 0.9, 0],
    [5, '#14307a', '#5a84d8', '#6a8ed8', 0.01, 0.55, 0],
    [-15, '#2a4ea0', '#4a72c4', '#4a70c0', 0.12, 0.35, 0],
    [-40, '#16285a', '#24407a', '#203a70', 0.05, 0.18, 0],
    [-70, '#0c1430', '#18244a', '#141e40', 0.16, 0.07, 0],
    [-150, '#06080e', '#0e121c', '#0a0e16', 0.05, 0.02, 0],
    [-260, '#08080c', '#121218', '#0e0e14', 0.18, 0, 0.05],
    [-500, '#160806', '#341208', '#260c06', 0.06, 0, 0.4],
    [-1000, '#3a1206', '#902c0a', '#601c06', 0.07, 0, 1],
  ],
  clouds: [
    { top: 2, bottom: -18, color: '#c8dcff', shade: '#3a5aa8', amount: 1 },
    { top: 48, bottom: 40, color: '#ffffff', shade: '#a8c0f0', amount: 0.3 },
    { top: -45, bottom: -72, color: '#c4ccd8', shade: '#3a4458', amount: 0.9 },
    { top: -215, bottom: -260, color: '#d8dee8', shade: '#444c5a', amount: 1, lightning: true },
    { top: -300, bottom: -1100, color: '#ff9a4a', shade: '#2a0a02', amount: 0.9, hot: true },
  ],
  sunGlow: ['#f0f6ff', '#b8d0ff'],
  particles: '#dfeaff',
  keys: [
    {
      t: 0, alt: 60000, real: 0, speed: 24, pitch: 55, camDist: 7, sunElev: 30, gauge: 'うちゅう',
      title: '{海王星|かいおうせい}へ とびこもう',
      text: '{太陽|たいよう}から いちばん {遠|とお}い {惑星|わくせい}。1989{年|ねん}に {探査機|たんさき}ボイジャー2{号|ごう}が そばを とおった だけで、まだ だれも なかへ はいったことが ないんだ。',
    },
    {
      t: 13, alt: 420, real: 2500, speed: 24, pitch: 60, gauge: '{突入|とつにゅう}', guess: true,
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'まわりが まっかに {光|ひか}る！ ここからは「もしも」の せかい。{太陽|たいよう}の {光|ひかり}は {地球|ちきゅう}の 900ぶんの1しか とどかない。',
    },
    { t: 18, alt: 150, real: 2560, speed: 3, pitch: 50, guess: true },
    {
      t: 24, alt: 55, real: 2700, speed: 0.3, pitch: -20, camDist: 14, chute: true, big: '−218℃', gauge: 'しろい すじ{雲|ぐも}', guess: true,
      title: 'しろい すじ{雲|ぐも}',
      text: '{青|あお}い {空|そら}に、メタンの こおりで できた しろい すじ{雲|ぐも}が うかんでいる。ボイジャー2{号|ごう}も、{雲|くも}が {下|した}の {雲|くも}に {影|かげ}を おとしているのを {写真|しゃしん}に とったよ。',
    },
    {
      t: 35, alt: 10, real: 3100, speed: 0.12, pitch: 40, camDist: 8, chute: false, big: '{時速|じそく}2,100km', gauge: 'もうれつな{風|かぜ}', guess: true,
      title: '{太陽系|たいようけい}で いちばん つよい {風|かぜ}',
      text: 'パラシュートを はずすと、{時速|じそく} 2,100kmの {風|かぜ}に ながされる！ {音|おと}の はやさよりも はやい {風|かぜ}だよ。',
    },
    {
      t: 46, alt: -58, real: 3900, speed: 0.08, pitch: 50, big: '6{気圧|きあつ}', gauge: 'くらい{雲|くも}', guess: true,
      title: 'くらい {雲|くも}',
      text: '{大|おお}きな くろい うずまき「{大暗斑|だいあんはん}」は、この あたりまで {深|ふか}く のびているのかも しれない。',
    },
    {
      t: 58, alt: -235, real: 6500, speed: 0.06, pitch: 25, big: '120{気圧|きあつ}', gauge: 'かみなり', guess: true,
      title: '{水|みず}の {雲|くも}と かみなり',
      text: 'ボイジャー2{号|ごう}は {海王星|かいおうせい}の かみなりの {電波|でんぱ}も とらえたよ。',
    },
    {
      t: 71, alt: -500, real: 10500, speed: 0.06, pitch: 55, big: '600℃', gauge: 'こおりの マントル', guess: true,
      title: 'ダイヤモンドの {雨|あめ}？',
      text: 'あつくて おもい ドロドロの「こおり」の そう。メタンが こわれて ダイヤモンドが できて、{雨|あめ}のように ふっているかも しれない、と かんがえられているよ。',
    },
    {
      t: 84, alt: -1000, real: 19000, speed: 0.05, pitch: 60, big: '1,600℃', gauge: '{液体|えきたい}へ', guess: true,
      title: '{地面|じめん}は ない',
      text: '{海王星|かいおうせい}にも {立|た}てる {地面|じめん}は ない。{太陽|たいよう}から とおく はなれた、つめたくて あつい ふしぎな {星|ほし}なんだ。',
    },
    { t: 91, alt: -1060, real: 20000, speed: 0.05, pitch: 60 },
  ],
};

const SUN: DiveDef = {
  id: 'sun',
  datum: 'star',
  radiusKm: 695_700,
  texture: 'sun',
  atmosphereColor: '#ffb040',
  latitudeDeg: 10,
  entry: [400, -60_000],
  gravity: 274,
  profile: [
    [7_000_000, 1e-15, 1_000_000],
    [2_000_000, 1e-13, 1_500_000],
    [10_000, 1e-9, 1_000_000],
    [2_000, 1e-6, 10_000],
    [500, 0.001, 4_200],
    [0, 0.1, 5_500],
    [-1_000, 1, 10_000],
    [-50_000, 20_000, 100_000],
    [-200_000, 60_000_000, 2_200_000],
    [-450_000, 3_000_000_000, 7_000_000],
    [-695_000, 250_000_000_000, 15_000_000],
  ],
  env: [
    [7_000_000, '#000004', '#000004', '#000000', 0, 1, 0],
    [2_000_000, '#000004', '#120804', '#000000', 0, 1, 0.05],
    [300_000, '#050101', '#5a2008', '#200802', 0, 1, 0.25],
    [20_000, '#140502', '#c05a18', '#ff8020', 0.00002, 1, 0.55],
    [0, '#ffb060', '#ffe0a0', '#ffc070', 0.0008, 1, 0.9],
    [-5_000, '#ffc070', '#ffd890', '#ffd080', 0.04, 1, 0.9],
    [-200_000, '#ff9a40', '#ffb860', '#ffa850', 0.05, 1, 0.8],
    [-480_000, '#fff0c0', '#fff4d0', '#fff0c0', 0.05, 1, 0.55],
    [-695_000, '#fffaf0', '#fff6e0', '#fffaf0', 0.05, 1, 0.3],
  ],
  clouds: [
    { top: 0, bottom: -2_000, color: '#fff1c0', shade: '#e07a20', amount: 1, hot: true },
    { top: -2_000, bottom: -200_000, color: '#ffb040', shade: '#c03000', amount: 1, hot: true },
    { top: -200_000, bottom: -480_000, color: '#fff0b0', shade: '#ff9020', amount: 0.8, hot: true },
    { top: -480_000, bottom: -700_000, color: '#ffffff', shade: '#ffe080', amount: 0.8, hot: true },
  ],
  sunGlow: ['#fff0d0', '#ffd080'],
  particles: '#ffd080',
  keys: [
    {
      t: 0, alt: 6_100_000, real: 0, speed: 190, pitch: 55, camDist: 7, sunElev: 40, gauge: 'うちゅう',
      title: '{太陽|たいよう}に とびこもう',
      text: '{探査機|たんさき}パーカー・ソーラー・プローブが 2024{年|ねん}に いちばん ちかづいた {場所|ばしょ}から スタート。ほんとうは ちかづくだけで とけて しまうので、「もしもの スーパー{宇宙服|うちゅうふく}」で いくよ。',
    },
    {
      t: 11, alt: 2_000_000, real: 14_000, speed: 300, pitch: 55, gauge: 'コロナ', big: '100{万|まん}℃',
      title: 'コロナの なか',
      text: '{太陽|たいよう}の まわりの うすい ガス「コロナ」は、なんと 100{万|まん}℃いじょう。{表面|ひょうめん}より ずっと あついのに、なぜ そうなるのかは まだ なぞなんだ。',
    },
    {
      t: 22, alt: 250_000, real: 18_000, speed: 520, pitch: 20, gauge: 'プロミネンス',
      title: 'ほのおの アーチ',
      text: '{表面|ひょうめん}から ふきあがる ガスの アーチ「プロミネンス」。{地球|ちきゅう}が なんこも はいるほど {大|おお}きいんだ。',
    },
    {
      t: 33, alt: 3_000, real: 18_500, speed: 610, pitch: 50, gauge: '{表面|ひょうめん}', big: '5,500℃',
      title: '{太陽|たいよう}の {表面|ひょうめん}',
      text: 'つぶつぶの もようは、なべの おゆが にえたつように、あつい ガスが わきあがっては しずむ「{粒状斑|りゅうじょうはん}」。1こが {日本|にほん}くらいの {大|おお}きさだよ。くろい「{黒点|こくてん}」は すこし ひくい 4,000℃。',
    },
    { t: 40, alt: 500, real: 18_550, speed: 600, pitch: 50 },
    {
      t: 44, alt: -20_000, real: 18_600, speed: 1, pitch: 50, gauge: 'まぶしい きり', guess: true,
      title: 'なにも {見|み}えない！',
      text: 'ここからは「もしも」の せかい。{太陽|たいよう}の なかは {光|ひかり}が ぶつかりあって ちらばり、まぶしい きりの なかに いるように なにも {見|み}えない。',
    },
    {
      t: 55, alt: -200_000, real: 30_000, speed: 1, pitch: 45, gauge: '{対流層|たいりゅうそう}', big: '200{万|まん}℃', guess: true,
      title: 'ぐつぐつ うごく {対流層|たいりゅうそう}',
      text: '{太陽|たいよう}の {外|そと}がわ 20{万|まん}kmは、あつい ガスが ぐるぐる まわって {熱|ねつ}を はこぶ「{対流層|たいりゅうそう}」。',
    },
    {
      t: 66, alt: -450_000, real: 40_000, speed: 1, pitch: 50, gauge: '{放射層|ほうしゃそう}', big: '700{万|まん}℃', guess: true,
      title: '{光|ひかり}の めいろ',
      text: 'ここ「{放射層|ほうしゃそう}」では、{光|ひかり}が ガスに なんども ぶつかりながら すすむ。{中心|ちゅうしん}で うまれた {光|ひかり}が {外|そと}に でるまで、なんと なん{万|まん}{年|ねん}も かかるんだ。',
    },
    {
      t: 78, alt: -680_000, real: 50_000, speed: 1, pitch: 55, gauge: '{中心核|ちゅうしんかく}', big: '1500{万|まん}℃', guess: true,
      title: '{太陽|たいよう}の {中心|ちゅうしん}',
      text: '1500{万|まん}℃、{地球|ちきゅう}の 2500{億|おく}{倍|ばい}の おもさ。ここで {水素|すいそ}が くっついて ヘリウムに かわり、{光|ひかり}と {熱|ねつ}が うまれる（{核融合|かくゆうごう}）。{地球|ちきゅう}を てらす {光|ひかり}の ふるさとだよ。',
    },
    { t: 86, alt: -694_000, real: 52_000, speed: 1, pitch: 55 },
  ],
};

const TITAN: DiveDef = {
  id: 'titan',
  datum: 'ground',
  radiusKm: 2_574.7,
  texture: 'titan',
  atmosphereColor: '#ffb35c',
  latitudeDeg: -10.3,
  entry: [1_270, 350],
  gravity: 1.352,
  airDrag: 0.02,
  canFly: true,
  sunSize: 0.06,
  walkTip: 'タイタンは {空気|くうき}が {地球|ちきゅう}の 4{倍|ばい} こくて、{重力|じゅうりょく}は 7ぶんの1。じつは つばさを つけて はばたけば、{人間|にんげん}でも {空|そら}を とべるんだ！ ジャンプボタンを くりかえし おしてみよう。',
  profile: [
    [20_000, 1e-12, NaN],
    [1_270, 1e-9, NaN],
    [500, 1e-5, -110],
    [250, 0.001, -95],
    [150, 0.006, -120],
    [80, 0.03, -175],
    [42, 0.13, -203],
    [20, 0.45, -195],
    [10, 0.85, -186],
    [0, 1.47, -179],
  ],
  env: [
    [20_000, '#000004', '#000004', '#000004', 0, 1, 0],
    [1_500, '#000004', '#0a0604', '#100804', 0, 1, 0],
    [600, '#0a0608', '#5a3a1a', '#7a4a1e', 0.0008, 1, 0],
    [250, '#3a2210', '#b06a28', '#b0702a', 0.004, 0.8, 0],
    [100, '#6a4018', '#c88a3a', '#c08038', 0.01, 0.6, 0],
    [40, '#8a5a28', '#c89048', '#b88040', 0.016, 0.5, 0],
    [0, '#9a6a34', '#c8955a', '#b08048', 0.022, 0.6, 0],
  ],
  clouds: [
    { top: 300, bottom: 120, color: '#e0a050', shade: '#8a5020', amount: 0.85 },
    { top: 30, bottom: 18, color: '#f0e0c8', shade: '#a08060', amount: 0.35 },
  ],
  terrain: { kind: 'titan' },
  sunGlow: ['#ffe0b0', '#ffb070'],
  particles: null,
  keys: [
    {
      t: 0, alt: 15_000, real: 0, speed: 6, pitch: 55, camDist: 7, sunElev: 40, gauge: 'うちゅう',
      title: 'タイタンへ',
      text: '{土星|どせい}の いちばん {大|おお}きな {衛星|えいせい}。2005{年|ねん}に {探査機|たんさき}ホイヘンスが おりた、{人間|にんげん}が {地球|ちきゅう}から いちばん とおくに {着陸|ちゃくりく}させた {場所|ばしょ}なんだ。',
    },
    {
      t: 11, alt: 1_270, real: 2_400, speed: 6, pitch: 60, gauge: '{突入|とつにゅう}',
      title: '{大気圏|たいきけん}に {突入|とつにゅう}！',
      text: 'ホイヘンスと おなじ {秒速|びょうそく} 6kmで {空気|くうき}に つっこむ。まわりが まっかに {光|ひか}る！',
    },
    {
      t: 18, alt: 300, real: 2_600, speed: 0.4, pitch: 45, gauge: 'オレンジの もや',
      title: 'オレンジいろの もや',
      text: 'タイタンは こい オレンジいろの もやに つつまれて いて、{宇宙|うちゅう}からは {地面|じめん}が {見|み}えない。もやの もとは、{太陽|たいよう}の {光|ひかり}で できた {油|あぶら}のような つぶ なんだ。',
    },
    {
      t: 24, alt: 160, real: 2_700, speed: 0.08, pitch: 15, camDist: 14, chute: true, gauge: 'パラシュート', big: '−120℃',
      title: 'パラシュートを ひらく',
      text: '{空気|くうき}が こくて {重力|じゅうりょく}が よわいので、ふわ〜っと ゆっくり おりていく。ホイヘンスも 2{時間|じかん}{半|はん}かけて おりたんだ。',
    },
    {
      t: 35, alt: 40, real: 6_000, speed: 0.01, pitch: 20, gauge: 'メタンの{雲|くも}', big: '−203℃',
      title: 'メタンの {雲|くも}',
      text: 'ここが タイタンで いちばん さむい {高|たか}さ。{地球|ちきゅう}の {雲|くも}は {水|みず}だけど、タイタンの {雲|くも}は メタン。メタンの {雨|あめ}も ふるよ。',
    },
    {
      t: 46, alt: 6, real: 10_500, speed: 0.005, pitch: 35, gauge: '{川|かわ}と {湖|みずうみ}',
      title: '{川|かわ}と {湖|みずうみ}が {見|み}えてきた',
      text: 'くろっぽい すなの {丘|おか}（{砂丘|さきゅう}）や、メタンの {雨|あめ}が つくった {川|かわ}の あと、メタンの {湖|みずうみ}が {見|み}える。{地球|ちきゅう}いがいで {湖|みずうみ}が ある ただ ひとつの {星|ほし}なんだ。',
    },
    {
      t: 56, alt: 0.00095, real: 12_100, speed: 0.0045, pitch: 8, camDist: 6, land: true, chute: false, gauge: '{着陸|ちゃくりく}', big: '−179℃',
      title: 'タイタンに {着陸|ちゃくりく}！',
      text: '{地面|じめん}には こおりの {小石|こいし}が ころころ。「あるいて たんけん」で、ジャンプボタンを くりかえし おして はばたいて みよう！',
    },
    { t: 66, alt: 0.00095, real: 12_300, speed: 0, pitch: 8 },
  ],
};

export const DIVES: Readonly<Record<DiveId, DiveDef>> = {
  sun: SUN,
  titan: TITAN,
  jupiter: JUPITER,
  saturn: SATURN,
  uranus: URANUS,
  neptune: NEPTUNE,
  venus: VENUS,
  mars: MARS,
  earth: EARTH,
  moon: MOON,
  mercury: MERCURY,
};

// ───────────────────────── 補間 ─────────────────────────

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 高さ → 気圧・温度（気圧は対数で補間） */
export function atmosphereAt(def: DiveDef, alt: number): { bar: number; celsius: number } {
  const p = def.profile;
  if (alt >= p[0][0]) return { bar: p[0][1], celsius: p[0][2] };
  for (let i = 0; i < p.length - 1; i++) {
    const [a0, p0, t0] = p[i];
    const [a1, p1, t1] = p[i + 1];
    if (alt <= a0 && alt >= a1) {
      const k = (a0 - alt) / (a0 - a1);
      const bar = Math.exp(lerp(Math.log(p0), Math.log(p1), k));
      // 温度がわからない（とても高い所）区間は表示しない
      const celsius = Number.isNaN(t0) || Number.isNaN(t1) ? NaN : lerp(t0, t1, k);
      return { bar, celsius };
    }
  }
  const last = p[p.length - 1];
  return { bar: last[1], celsius: last[2] };
}

/** 単調な 3 次補間（Fritsch–Carlson）。高さが行き過ぎて戻ったりしない */
function monotoneCubic(xs: readonly number[], ys: readonly number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      m[i] = tau * a * d[i];
      m[i + 1] = tau * b * d[i];
    }
  }
  let i = 0;
  while (x > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i];
  const t = (x - xs[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  );
}

export interface DiveState {
  alt: number;
  real: number;
  speed: number;
  pitch: number;
  sunElev: number;
  /** 直近の字幕つきキー */
  captionIndex: number;
  /** 深さゲージの位置（キーの番号を実数にしたもの） */
  gaugePos: number;
  guess: boolean;
  done: boolean;
  /** 最後に通りすぎたキーの番号 */
  keyIndex: number;
  camDist: number;
  chute: boolean;
  jet: boolean;
  land: boolean;
}

/** 体験の時間 t [秒] での状態 */
export function diveStateAt(def: DiveDef, t: number): DiveState {
  const k = def.keys;
  const ts = k.map((x) => x.t);
  // 高い所は対数的に縮めると、宇宙からの接近がなめらかになる
  const sAlt = k.map((x) => Math.sign(x.alt) * Math.log1p(Math.abs(x.alt)));
  const s = monotoneCubic(ts, sAlt, t);
  const alt = Math.sign(s) * Math.expm1(Math.abs(s));

  let i = 0;
  while (i < k.length - 2 && t > k[i + 1].t) i++;
  const a = k[i];
  const b = k[i + 1];
  const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  let sunA = def.keys[0].sunElev ?? 40;
  for (let j = 0; j <= i; j++) sunA = k[j].sunElev ?? sunA;
  const sunB = b.sunElev ?? sunA;
  let captionIndex = -1;
  let keyIndex = 0;
  let camDist = 7;
  let chute = false;
  let jet = false;
  let land = false;
  for (let j = 0; j < k.length; j++) {
    if (t < k[j].t) break;
    keyIndex = j;
    if (k[j].title) captionIndex = j;
    camDist = k[j].camDist ?? camDist;
    chute = k[j].chute ?? chute;
    jet = k[j].jet ?? jet;
    land = k[j].land ?? land;
  }
  // カメラの距離は次のキーに向けてなめらかに変える
  const nextDist = b.camDist ?? camDist;
  return {
    alt,
    real: lerp(a.real, b.real, f),
    speed: lerp(a.speed, b.speed, f),
    pitch: lerp(a.pitch, b.pitch, f),
    sunElev: lerp(sunA, sunB, f),
    captionIndex,
    gaugePos: i + f,
    guess: !!(t >= a.t && a.guess),
    done: t >= k[k.length - 1].t,
    keyIndex,
    camDist: lerp(camDist, nextDist, f * f),
    chute,
    jet,
    land,
  };
}

export interface EnvState {
  skyTop: string;
  skyHorizon: string;
  fog: string;
  fogDensity: number;
  sun: number;
  glow: number;
}

function mixHex(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((sh) => Math.round(lerp((x >> sh) & 255, (y >> sh) & 255, t)));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** 高さ → 空・もや・光の状態 */
export function envAt(def: DiveDef, alt: number): EnvState {
  const e = def.env;
  const pick = (p: EnvPoint): EnvState => ({ skyTop: p[1], skyHorizon: p[2], fog: p[3], fogDensity: p[4], sun: p[5], glow: p[6] });
  if (alt >= e[0][0]) return pick(e[0]);
  for (let i = 0; i < e.length - 1; i++) {
    const a = e[i];
    const b = e[i + 1];
    if (alt <= a[0] && alt >= b[0]) {
      const f = (a[0] - alt) / (a[0] - b[0]);
      return {
        skyTop: mixHex(a[1], b[1], f),
        skyHorizon: mixHex(a[2], b[2], f),
        fog: mixHex(a[3], b[3], f),
        fogDensity: lerp(a[4], b[4], f),
        sun: lerp(a[5], b[5], f),
        glow: lerp(a[6], b[6], f),
      };
    }
  }
  return pick(e[e.length - 1]);
}

/** 大気圏突入で空気が光る強さ（0–1） */
export function plasmaAt(def: DiveDef, alt: number): number {
  if (!def.entry) return 0;
  const [top, bottom] = def.entry;
  if (alt > top || alt < bottom) return 0;
  const x = (top - alt) / (top - bottom);
  return Math.sin(Math.PI * Math.pow(x, 0.7));
}
