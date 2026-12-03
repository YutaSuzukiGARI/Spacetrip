/**
 * 「ブラックホールに おちたら？」のデータと計算。
 * 距離はシュワルツシルト半径 rs を 1 とした単位。
 * 数値は一般相対性理論の式（シュワルツシルト解）で計算している。
 */

export type BlackHoleId = 'sgra' | 'stellar';

export interface BHKey {
  /** 体験の時間 [秒] */
  t: number;
  /** 中心からの距離（rs = 1） */
  r: number;
  /** カメラの高さの角度 [deg] */
  pitch?: number;
  /** 宇宙飛行士との距離 [m] */
  camDist?: number;
  /** カメラを横へ回す角度 [deg]（スパゲッティ化を横から見せる） */
  yaw?: number;
  /** ワープ演出の強さ 0–1 */
  warp?: number;
  /** さいごに すいこまれる演出の強さ 0–1 */
  suck?: number;
  gauge?: string;
  title?: string;
  text?: string;
  big?: string;
}

export interface BlackHoleDef {
  id: BlackHoleId;
  name: string;
  short: string;
  /** 太陽の何倍の質量か */
  solarMasses: number;
  /** 地球からの距離（光年） */
  distanceLy: number;
  /** 円盤の内側・外側（rs） */
  disk: readonly [inner: number, outer: number];
  /** スパゲッティ化を見せる（小さなブラックホール） */
  spaghetti: boolean;
  keys: readonly BHKey[];
}

const G = 6.674e-11;
const C = 299_792_458;
const SUN_KG = 1.989e30;
/** 体の長さ [m] */
export const BODY_M = 1.8;

/** シュワルツシルト半径 [km] */
export function schwarzschildKm(solarMasses: number): number {
  return (2 * G * solarMasses * SUN_KG) / (C * C) / 1000;
}

/** 無限遠から自由落下したときの速さ（光速比） */
export function fallSpeed(r: number): number {
  return Math.min(1, Math.sqrt(1 / Math.max(r, 1e-6)));
}

/** 遠くから見た、その場所の時計の進み方（1 = 同じ、0 = 止まって見える） */
export function clockRate(r: number): number {
  return r <= 1 ? 0 : Math.sqrt(1 - 1 / r);
}

/** 頭と足を引っぱる力のちがい（潮汐力）[地球の重力 g の何倍か] */
export function tidalG(solarMasses: number, r: number): number {
  const rm = r * schwarzschildKm(solarMasses) * 1000;
  const gm = G * solarMasses * SUN_KG;
  return (2 * gm * BODY_M) / (rm * rm * rm) / 9.81;
}

/** 中心（特異点）までにかかる、本人の時計での時間 [秒]（無限遠からの自由落下） */
export function timeToCenter(solarMasses: number, r: number): number {
  const rsOverC = (schwarzschildKm(solarMasses) * 1000) / C;
  return (2 / 3) * rsOverC * Math.pow(Math.max(r, 0), 1.5);
}

export const BLACK_HOLES: Readonly<Record<BlackHoleId, BlackHoleDef>> = {
  sgra: {
    id: 'sgra',
    name: 'いて{座|ざ}A*（エースター）',
    short: 'きょだい ブラックホール',
    solarMasses: 4.3e6,
    distanceLy: 26_000,
    disk: [3, 14],
    spaghetti: false,
    keys: [
      {
        t: 0, r: 70, warp: 1, pitch: 6, camDist: 9, gauge: 'ワープ',
        title: '{天|あま}の{川|がわ}{銀河|ぎんが}の {中心|ちゅうしん}へ ワープ！',
        text: '{地球|ちきゅう}から 2{万|まん}6{千|せん}{光年|こうねん}。{天|あま}の{川|がわ}{銀河|ぎんが}の まんなかには、{太陽|たいよう}の 430{万|まん}{倍|ばい}も おもい ブラックホール「いて{座|ざ}A*」が あるんだ。',
      },
      { t: 5, r: 45, warp: 0, pitch: 6 },
      {
        t: 9, r: 32, gauge: 'まっくろな かげ',
        title: 'ブラックホールの すがた',
        text: '{光|ひかり}さえ にげられない まっくろな かげ。まわりを まわる ガスの {円盤|えんばん}は、{重力|じゅうりょく}で {光|ひかり}が まがるので、かげの {上|うえ}にも {下|した}にも {見|み}えるよ。',
      },
      {
        t: 20, r: 12, pitch: 10, gauge: '{光|ひかり}が まがる', big: '{重力|じゅうりょく}レンズ',
        title: '{光|ひかり}が まがる',
        text: 'まわりの {星|ほし}の {光|ひかり}も ぐにゃっと まがって {見|み}える。{重力|じゅうりょく}が レンズのように はたらくんだ。ドラッグで まわりを {見|み}てみよう。',
      },
      {
        t: 31, r: 3.2, pitch: 8, gauge: '{光|ひかり}の リング',
        title: '{光|ひかり}の リング',
        text: 'ブラックホールの すぐ ちかくには、{光|ひかり}が ぐるぐる まわって しまう {場所|ばしょ}（{光子球|こうしきゅう}）が ある。かげの ふちが ほそく {光|ひか}って {見|み}えるのは そのためだよ。',
      },
      {
        t: 42, r: 1.35, gauge: '{時間|じかん}が おそく', big: '{時間|じかん}が おそくなる',
        title: '{時間|じかん}が とまって {見|み}える？',
        text: 'とおくの {友|とも}だちから {見|み}ると、きみの {時計|とけい}は どんどん おそくなって、からだが {赤|あか}く くらく なり、さいごは {地平面|ちへいめん}の {手前|てまえ}で とまって {見|み}える。でも きみ{自身|じしん}は ふつうに おちて いくんだ。',
      },
      {
        t: 54, r: 1.0, gauge: '{地平面|ちへいめん}', big: 'もう もどれない',
        title: '{事象|じしょう}の{地平面|ちへいめん}を こえた！',
        text: '{光|ひかり}の はやさでも ぬけだせない さかいめ。でも いて{座|ざ}A*のような {大|おお}きな ブラックホールなら、こえる ときに なにも かんじないんだ。',
      },
      {
        t: 64, r: 0.5, gauge: '{特異点|とくいてん}へ',
        title: 'どこへ にげても…',
        text: 'ここでは どの むきに うごいても、まんなかの「{特異点|とくいてん}」に ちかづいて しまう。{地平面|ちへいめん}から まんなかまでは、きみの {時計|とけい}で やく 28{秒|びょう}。',
      },
      {
        t: 73, r: 0.15, gauge: 'うしろの {光|ひかり}',
        title: 'まだ そとが {見|み}える',
        text: 'うしろから おいかけて おちてくる {光|ひかり}で、そとの {星|ほし}は まだ {見|み}える。でも こちらから そとへ {光|ひかり}を おくる ことは できない。もう だれにも {見|み}えないんだ。',
      },
      {
        t: 82, r: 0.022, gauge: 'スパゲッティ{化|か}', big: 'スパゲッティ{化|か}！',
        title: 'さいごは のびる',
        text: '{大|おお}きな ブラックホールでも、まんなかの すぐ ちかくでは、あしと あたまを ひっぱる {力|ちから}の ちがいが ぐんぐん {大|おお}きくなる。からだが ほそく {長|なが}く のびていく！',
      },
      {
        t: 89, r: 0.004, suck: 0.15, gauge: 'すいこまれる', big: 'すいこまれた！',
        title: 'すいこまれた！',
        text: 'からだは まんなかの「{特異点|とくいてん}」へ すいこまれて しまった。そこで なにが おきるのかは、いまの {科学|かがく}でも わかっていない なぞ。いつか きみが ときあかす かも しれないね！',
      },
      { t: 96, r: 0.0006, suck: 1 },
    ],
  },
  stellar: {
    id: 'stellar',
    name: '{星|ほし}の ブラックホール',
    short: '{太陽|たいよう}の 10{倍|ばい}',
    solarMasses: 10,
    distanceLy: 7_000,
    disk: [3, 14],
    spaghetti: true,
    keys: [
      {
        t: 0, r: 400, warp: 1, pitch: 6, camDist: 9, gauge: 'ワープ',
        title: '{星|ほし}の ブラックホールへ',
        text: '{大|おお}きな {星|ほし}が さいごに つぶれて できた ブラックホール。おもさは {太陽|たいよう}の 10{倍|ばい}、{大|おお}きさは たった {直径|ちょっけい} 60km（{東京|とうきょう}から {横浜|よこはま}くらい）。',
      },
      { t: 5, r: 260, warp: 0 },
      {
        t: 9, r: 180, yaw: 35, gauge: 'ひっぱる {力|ちから}',
        title: 'あしと あたまで ちがう {力|ちから}',
        text: 'ブラックホールに ちかい あしの ほうが、あたまより つよく ひっぱられる。その ちがい（{潮汐力|ちょうせきりょく}）が どんどん {大|おお}きくなっていく。',
      },
      {
        t: 20, r: 45, yaw: 75, pitch: 4, gauge: 'スパゲッティ{化|か}', big: 'スパゲッティ{化|か}！',
        title: 'からだが のびる！',
        text: 'あしと あたまの ひっぱる {力|ちから}の ちがいが {地球|ちきゅう}の {重力|じゅうりょく}の なん{百|びゃく}{倍|ばい}にも なって、からだが スパゲッティのように {長|なが}く のびて しまう。これを「スパゲッティ{化|か}」と いうんだ。',
      },
      {
        t: 32, r: 24, yaw: 40, gauge: '{小|ちい}さい ほうが…',
        title: '{小|ちい}さい ほうが あぶない',
        text: '{小|ちい}さな ブラックホールほど、{地平面|ちへいめん}の {外|そと}で こうなって しまう。{大|おお}きな「いて{座|ざ}A*」なら、{地平面|ちへいめん}を こえるまで へいき。くらべて みよう！',
      },
      {
        t: 41, r: 5, yaw: 30, gauge: '{光|ひかり}の リング',
        title: 'のびながら おちていく',
        text: '{長|なが}く のびた からだは、{光|ひかり}の リングの なかを ぬけて、まっくろな かげへ まっすぐ おちていく。',
      },
      {
        t: 49, r: 1.0, yaw: 0, gauge: '{地平面|ちへいめん}', big: 'もう もどれない',
        title: '{地平面|ちへいめん}を こえた',
        text: 'ひっぱる {力|ちから}の ちがいは、もう {地球|ちきゅう}の {重力|じゅうりょく}の 1000{万|まん}{倍|ばい}いじょう。ここから まんなかまでは、たった 1{万|まん}ぶんの1{秒|びょう}より みじかい！',
      },
      {
        t: 55, r: 0.12, suck: 0.15, gauge: 'すいこまれる', big: 'すいこまれた！',
        title: 'すいこまれた！',
        text: 'からだは まんなかの「{特異点|とくいてん}」へ すいこまれて しまった。そこで なにが おきるのかは、いまの {科学|かがく}でも わかっていない なぞ なんだ。',
      },
      { t: 62, r: 0.002, suck: 1 },
    ],
  },
};

/** 単調な 3 次補間（行きすぎない） */
function monotone(xs: readonly number[], ys: readonly number[], x: number): number {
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
      m[i] = m[i + 1] = 0;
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
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
}

export interface BHState {
  r: number;
  pitch: number;
  camDist: number;
  yaw: number;
  warp: number;
  suck: number;
  captionIndex: number;
  keyIndex: number;
  gaugePos: number;
  done: boolean;
}

export function bhStateAt(def: BlackHoleDef, t: number): BHState {
  const k = def.keys;
  const ts = k.map((x) => x.t);
  // 距離は対数で補間（遠い所は速く、近い所はゆっくり）
  const r = Math.exp(monotone(ts, k.map((x) => Math.log(x.r)), t));
  let i = 0;
  while (i < k.length - 2 && t > k[i + 1].t) i++;
  const f = Math.min(1, Math.max(0, (t - k[i].t) / (k[i + 1].t - k[i].t)));
  let pitch = 6;
  let camDist = 9;
  let yaw = 0;
  let warp = 0;
  let suck = 0;
  let captionIndex = -1;
  let keyIndex = 0;
  for (let j = 0; j < k.length; j++) {
    if (t < k[j].t) break;
    keyIndex = j;
    if (k[j].title) captionIndex = j;
    pitch = k[j].pitch ?? pitch;
    camDist = k[j].camDist ?? camDist;
    yaw = k[j].yaw ?? yaw;
    warp = k[j].warp ?? warp;
    suck = k[j].suck ?? suck;
  }
  const next = k[Math.min(k.length - 1, keyIndex + 1)];
  const lerp = (a: number, b: number) => a + (b - a) * f;
  return {
    r,
    pitch: lerp(pitch, next.pitch ?? pitch),
    camDist: lerp(camDist, next.camDist ?? camDist),
    yaw: lerp(yaw, next.yaw ?? yaw),
    warp: lerp(warp, next.warp ?? warp),
    // すいこまれる演出は、suck が書かれたキーから始める
    suck: k[keyIndex].suck !== undefined ? lerp(suck, next.suck ?? suck) : suck,
    captionIndex,
    keyIndex,
    gaugePos: i + f,
    done: t >= k[k.length - 1].t,
  };
}
