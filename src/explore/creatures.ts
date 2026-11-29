/**
 * 「もしも いきものが その星に いたら？」シミュレータのデータと判定ルール。
 * 宇宙服なしで、からだに何が起きるかを観察する。子ども向けなので、
 * 血やけがの表現はせず、ふくらむ・こおる・かわく などの変化で見せる。
 * 時間や数値は、観測データと生き物の研究にもとづく「おおよそ」の目安。
 */

export type AnimalId = 'cat' | 'penguin' | 'tardigrade';

export interface Animal {
  id: AnimalId;
  name: string;
  icon: string;
  /** 地球での体重 [kg] */
  weightKg: number;
  /** 呼吸に酸素がいる */
  needsO2: boolean;
  /** これより熱いと やけど（空気がある所） [℃] */
  hotC: number;
  /** これより寒いと こごえる（空気がある所） [℃] */
  coldC: number;
  intro: string;
}

export const ANIMALS: Readonly<Record<AnimalId, Animal>> = {
  cat: {
    id: 'cat',
    name: 'ネコ',
    icon: '🐱',
    weightKg: 4,
    needsO2: true,
    hotC: 55,
    coldC: -20,
    intro: 'ふわふわの {毛|け}に つつまれた、{地球|ちきゅう}の なかよし。',
  },
  penguin: {
    id: 'penguin',
    name: 'ペンギン',
    icon: '🐧',
    weightKg: 5,
    needsO2: true,
    hotC: 40,
    coldC: -60,
    intro: '{南極|なんきょく}の −60℃の さむさにも たえる、さむさの チャンピオン。',
  },
  tardigrade: {
    id: 'tardigrade',
    name: 'クマムシ',
    icon: '🔬',
    weightKg: 0.00000001,
    needsO2: false,
    hotC: 150,
    coldC: -272,
    intro: '{大|おお}きさ 0.5mmの {小|ちい}さな いきもの。からだを まるめて「{乾眠|かんみん}」すると、とても つよくなる。',
  },
};

export interface Place {
  bodyId: string;
  /** どこに いるか */
  where: string;
  tempC: number;
  bar: number;
  oxygen: boolean;
  /** 地球を 1 とした重力 */
  gravity: number;
  gas: string;
  toxic?: string;
  /** 強い紫外線 */
  uv?: boolean;
  /** 風 [km/h] */
  windKmh?: number;
  /** 地面がない（ガスの星） */
  noGround?: boolean;
  /** 空の上・地平線の色、地面の色 2 つ */
  sky: readonly [string, string];
  ground: readonly [string, string];
  /** 空の太陽の大きさ（地球 = 1、0 は見えない） */
  sun: number;
}

export const PLACES: Readonly<Record<string, Place>> = {
  earth: { bodyId: 'earth', where: '{草原|そうげん}', tempC: 15, bar: 1, oxygen: true, gravity: 1, gas: '{窒素|ちっそ}と {酸素|さんそ}', sky: ['#3a78d4', '#c0d8f2'], ground: ['#5a8a3a', '#3f6a2a'], sun: 1 },
  moon: { bodyId: 'moon', where: 'ひるの {月面|げつめん}', tempC: 120, bar: 0, oxygen: false, gravity: 0.165, gas: 'なし（{真空|しんくう}）', uv: true, sky: ['#000000', '#05050a'], ground: ['#a8a8a4', '#6e6e6c'], sun: 1 },
  mercury: { bodyId: 'mercury', where: 'ひるの {水星|すいせい}', tempC: 430, bar: 0, oxygen: false, gravity: 0.38, gas: 'なし（{真空|しんくう}）', uv: true, sky: ['#000000', '#08070a'], ground: ['#9a9084', '#5e564e'], sun: 2.8 },
  venus: { bodyId: 'venus', where: '{金星|きんせい}の {地面|じめん}', tempC: 465, bar: 92, oxygen: false, gravity: 0.9, gas: '{二酸化炭素|にさんかたんそ}', toxic: '{硫酸|りゅうさん}の {雲|くも}', sky: ['#8a4a1c', '#e09a48'], ground: ['#6a3a1e', '#2e170c'], sun: 0 },
  mars: { bodyId: 'mars', where: '{火星|かせい}の {地面|じめん}', tempC: -63, bar: 0.006, oxygen: false, gravity: 0.38, gas: '{二酸化炭素|にさんかたんそ}（とても うすい）', uv: true, sky: ['#b4835c', '#e8c49a'], ground: ['#b0603a', '#7a3a20'], sun: 0.65 },
  jupiter: { bodyId: 'jupiter', where: '{雲|くも}の {上|うえ}（1{気圧|きあつ}の {高|たか}さ）', tempC: -108, bar: 1, oxygen: false, gravity: 2.53, gas: '{水素|すいそ}と ヘリウム', toxic: 'アンモニア', windKmh: 500, noGround: true, sky: ['#34445e', '#cfc7b4'], ground: ['#e8dcc4', '#b07a52'], sun: 0.19 },
  saturn: { bodyId: 'saturn', where: '{雲|くも}の {上|うえ}（1{気圧|きあつ}の {高|たか}さ）', tempC: -139, bar: 1, oxygen: false, gravity: 1.07, gas: '{水素|すいそ}と ヘリウム', toxic: 'アンモニア', windKmh: 1800, noGround: true, sky: ['#4a5262', '#d8cca8'], ground: ['#f0e2b8', '#c8a868'], sun: 0.1 },
  uranus: { bodyId: 'uranus', where: '{雲|くも}の {上|うえ}（1{気圧|きあつ}の {高|たか}さ）', tempC: -197, bar: 1, oxygen: false, gravity: 0.9, gas: '{水素|すいそ}・ヘリウム・メタン', toxic: '{硫化水素|りゅうかすいそ}', windKmh: 900, noGround: true, sky: ['#3a7a8c', '#a8dce2'], ground: ['#c8f0f4', '#7ab4be'], sun: 0.05 },
  neptune: { bodyId: 'neptune', where: '{雲|くも}の {上|うえ}（1{気圧|きあつ}の {高|たか}さ）', tempC: -201, bar: 1, oxygen: false, gravity: 1.14, gas: '{水素|すいそ}・ヘリウム・メタン', toxic: '{硫化水素|りゅうかすいそ}', windKmh: 2100, noGround: true, sky: ['#14307a', '#5a84d8'], ground: ['#8ab0f0', '#3a5aa8'], sun: 0.03 },
  titan: { bodyId: 'titan', where: 'タイタンの {地面|じめん}', tempC: -179, bar: 1.5, oxygen: false, gravity: 0.14, gas: '{窒素|ちっそ}', toxic: 'メタン', sky: ['#8a5a20', '#d8a050'], ground: ['#7a5a3a', '#4a3420'], sun: 0 },
  pluto: { bodyId: 'pluto', where: '{冥王星|めいおうせい}の こおりの {平原|へいげん}', tempC: -230, bar: 0.00001, oxygen: false, gravity: 0.063, gas: 'ほぼ なし', uv: false, sky: ['#000000', '#0a0a14'], ground: ['#efe8e0', '#b8a898'], sun: 0.03 },
};

export type Effect = 'heavy' | 'floaty' | 'hot' | 'cold' | 'swell' | 'squish' | 'gasp' | 'sleep' | 'tun' | 'blown' | 'sunburn' | 'smell' | 'noground' | 'happy' | 'frozen' | 'iced' | 'dry' | 'burn';

export interface LifeEvent {
  /** バリアをはずしてからの時間 [秒] */
  t: number;
  icon: string;
  title: string;
  text: string;
  effect: Effect;
  /** 1 = いのちが あぶない */
  danger: number;
}

export interface LifeResult {
  events: LifeEvent[];
  /** いのちが あぶなくなる時間（へいきなら null） */
  criticalAt: number | null;
  /** その場で たえられたか */
  survives: boolean;
  summary: string;
  /** 「このままだと ○○ まで やく ○秒」 */
  timeText: string;
}

/** Armstrong 限界：これより気圧が低いと、体温(37℃)で体の水分が沸騰する */
export const ARMSTRONG_BAR = 0.063;

function fmtKg(kg: number): string {
  if (kg < 0.001) return 'ほぼ 0';
  return `${kg.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}kg`;
}

/** 生き物と場所から、何が起きるかを時間順に決める */
export function simulate(animalId: AnimalId, placeId: string): LifeResult {
  const a = ANIMALS[animalId];
  const p = PLACES[placeId];
  if (!p) throw new Error(`unknown place ${placeId}`);
  const ev: LifeEvent[] = [];
  const add = (e: LifeEvent) => ev.push(e);

  if (p.noGround) {
    add({ t: 0.3, icon: '☁️', effect: 'noground', danger: 0, title: '{地面|じめん}が ない！', text: 'ガスの {星|ほし}には {立|た}てる {地面|じめん}が ない。いまは「もしもの ゆか」に のせているよ。ほんとうは {下|した}へ {下|した}へ しずんでいく。' });
  }

  // 重力（クマムシは軽すぎて関係ない）
  if (animalId !== 'tardigrade' && (p.gravity > 1.25 || p.gravity < 0.75)) {
    const w = a.weightKg * p.gravity;
    add(
      p.gravity > 1
        ? { t: 0.6, icon: '⬇️', effect: 'heavy', danger: 0, title: `からだが おもい！ ${fmtKg(w)}`, text: `{重力|じゅうりょく}が {地球|ちきゅう}の ${p.gravity.toFixed(1)}{倍|ばい}。${fmtKg(a.weightKg)}の からだが ${fmtKg(w)}に なって、{立|た}つのも たいへん。` }
        : { t: 0.6, icon: '🎈', effect: 'floaty', danger: 0, title: `からだが かるい！ ${fmtKg(w)}`, text: `{重力|じゅうりょく}が {地球|ちきゅう}の ${p.gravity < 0.1 ? 'ほんの すこし' : `${p.gravity.toFixed(2)}{倍|ばい}`}。ジャンプしたら ふわ〜っと とんでいくよ。` },
    );
  }

  if (animalId === 'tardigrade') return tardigrade(p, ev);

  if (placeId === 'earth') {
    return {
      events: [{ t: 0.5, icon: '😊', effect: 'happy', danger: 0, title: 'へいき！', text: animalId === 'penguin' ? 'ペンギンには すこし あたたかいけど、いきも できるし だいじょうぶ。' : 'いきが できて、ちょうど いい {温度|おんど}。{地球|ちきゅう}は いきものに やさしい {星|ほし}だね。' }],
      criticalAt: null,
      survives: true,
      summary: '{地球|ちきゅう}は、いきものが くらせる ゆいいつの {星|ほし}。{空気|くうき}・{水|みず}・ちょうど いい {温度|おんど}が そろっているんだ。',
      timeText: 'ずっと くらせる',
    };
  }

  // 気圧
  let critical = Infinity;
  let criticalWhat = '';
  const crit = (t: number, what: string) => {
    if (t < critical) {
      critical = t;
      criticalWhat = what;
    }
  };

  if (p.bar < ARMSTRONG_BAR) {
    add({ t: 1, icon: '💨', effect: 'gasp', danger: 0.5, title: '{空気|くうき}が ない！', text: `ここの {気圧|きあつ}は {地球|ちきゅう}の ${p.bar === 0 ? '0' : `${Math.round(1 / p.bar).toLocaleString('ja-JP')}ぶんの1`}。いきを すうことが できない。` });
    add({ t: 6, icon: '🫧', effect: 'swell', danger: 0.7, title: 'からだが ふくらむ', text: '{空気|くうき}が うすいと、{水|みず}は 37℃でも ふっとうする。からだの {中|なか}の {水分|すいぶん}が あわに なって、からだが ぷくっと ふくらんでしまう。' });
    add({ t: 13, icon: '😵', effect: 'sleep', danger: 1, title: 'きを うしなう', text: '{血|ち}の {中|なか}の {酸素|さんそ}が なくなって、15{秒|びょう}くらいで きを うしなってしまう。' });
    add({ t: 40, icon: '🏜️', effect: 'dry', danger: 1, title: 'からだが かわいていく', text: '{目|め}や くち、ひふから {水分|すいぶん}が どんどん {宇宙|うちゅう}へ にげていく。からだは しだいに からからに。' });
    crit(13, 'きを うしなう');
  } else if (p.bar > 20) {
    add({ t: 0.4, icon: '🗜️', effect: 'squish', danger: 0.8, title: 'ぎゅうっと おされる！', text: `${Math.round(p.bar)}{気圧|きあつ}は、{海|うみ}の ${Math.round(p.bar * 10)}mの ふかさと おなじ。{空気|くうき}が からだを ぎゅうっと おしつける。` });
  }

  // 温度
  if (p.tempC > a.hotC) {
    const inVacuum = p.bar < ARMSTRONG_BAR;
    // 真空では熱は太陽の光でしか伝わらないので、少しゆっくり
    const t = p.tempC > 300 ? (inVacuum ? 3 : 0.8) : inVacuum ? 20 : 4;
    if (p.tempC > 300) {
      if (!inVacuum) add({ t: 3, icon: '♨️', effect: 'dry', danger: 1, title: '{水分|すいぶん}が いっきに じょうはつ', text: 'からだの {水分|すいぶん}が ゆげに なって、どんどん ぬけていく。' });
      add({ t: inVacuum ? 25 : 10, icon: '⚫', effect: 'burn', danger: 1, title: 'まっくろに こげる', text: `${p.tempC}℃では、からだが こげて しまう。${inVacuum ? '{空気|くうき}が ないので ほのおは でないけど、{太陽|たいよう}の {熱|ねつ}で こげていく。' : ''}` });
    }
    add({ t, icon: '🔥', effect: 'hot', danger: 1, title: 'あつすぎる！', text: p.tempC > 300 ? `${p.tempC}℃は ピザを やく オーブンより あつい。いっしゅんで ひどい やけどを してしまう。` : `ひなたは ${p.tempC}℃。{真空|しんくう}でも {太陽|たいよう}の {光|ひかり}で からだが どんどん あつくなる。` });
    crit(t, 'あつさで あぶない');
  } else if (p.tempC < a.coldC) {
    const thick = p.bar >= 0.5;
    if (thick) {
      add({ t: 2.5, icon: '🥶', effect: 'cold', danger: 0.6, title: 'さむい！ こおりはじめる', text: `${p.tempC}℃の こい {空気|くうき}は、どんどん からだの {熱|ねつ}を うばう。${animalId === 'penguin' ? 'ペンギンでも たえられない さむさ。' : 'ふわふわの {毛|け}でも ふせげない。'}` });
      add({ t: 18, icon: '🧊', effect: 'frozen', danger: 1, title: 'からだが こおる', text: 'て や あしの さきから こおって、うごけなく なってしまう。' });
      add({ t: 70, icon: '🧊', effect: 'iced', danger: 1, title: 'カチカチの こおりの ぞう', text: `からだの {中|なか}まで こおって、こおりの ぞうのように かたまってしまった。` });
      crit(18, 'こおって うごけなくなる');
    } else {
      add({ t: 9, icon: '❄️', effect: 'cold', danger: 0.4, title: 'すこしずつ ひえていく', text: `${p.tempC}℃でも、{空気|くうき}が ほとんど ないと {熱|ねつ}は にげにくい。{魔法瓶|まほうびん}と おなじで、いっきに こおることは ないんだ。` });
      add({ t: 90, icon: '🧊', effect: 'iced', danger: 1, title: 'なん{時間|じかん}も かけて こおる', text: 'ゆっくり ゆっくり ひえて、さいごは カチカチに こおってしまう。' });
    }
  } else if (animalId === 'penguin' && p.tempC < -20 && p.tempC >= a.coldC) {
    add({ t: 2, icon: '🐧', effect: 'happy', danger: 0, title: 'さむさは へっちゃら！', text: `${p.tempC}℃でも、ペンギンなら あつい {羽|はね}と {脂肪|しぼう}で たえられる。` });
  }

  // 呼吸（空気はあるが酸素がない）
  if (a.needsO2 && !p.oxygen && p.bar >= ARMSTRONG_BAR && p.bar <= 20) {
    add({ t: 1.5, icon: '😮‍💨', effect: 'gasp', danger: 0.6, title: 'いきが できない！', text: `ここの {空気|くうき}は ${p.gas}。いきを すう {酸素|さんそ}が ない。` });
    add({ t: 35, icon: '😵', effect: 'sleep', danger: 1, title: 'きを うしなう', text: 'いきを とめて いられるのは、ほんの すこしの あいだだけ。' });
    crit(35, 'きを うしなう');
  } else if (a.needsO2 && !p.oxygen && p.bar > 20) {
    add({ t: 1.5, icon: '😮‍💨', effect: 'gasp', danger: 0.6, title: 'いきが できない！', text: `{空気|くうき}は ${p.gas}ばかりで、{酸素|さんそ}が ない。` });
  }

  if (p.toxic) add({ t: 2.2, icon: '🤢', effect: 'smell', danger: 0.4, title: 'くさい・どくの ガス', text: `${p.toxic}が まじっていて、はなや のどが いたくなる。` });
  if (p.windKmh && p.windKmh >= 300) add({ t: 1.2, icon: '🌪️', effect: 'blown', danger: 0.6, title: `{時速|じそく}${p.windKmh.toLocaleString('ja-JP')}kmの {風|かぜ}！`, text: '{台風|たいふう}の なん{倍|ばい}もの {風|かぜ}で、ふきとばされてしまう。' });
  if (p.uv) add({ t: 4, icon: '☀️', effect: 'sunburn', danger: 0.4, title: 'つよい {紫外線|しがいせん}', text: '{空気|くうき}の バリアが ないので、{太陽|たいよう}の {紫外線|しがいせん}が そのまま とどいて、ひどい ひやけを する。' });

  ev.sort((x, y) => x.t - y.t);
  const criticalAt = Number.isFinite(critical) ? critical : null;
  return {
    events: ev,
    criticalAt,
    survives: false,
    summary:
      criticalAt === null
        ? `ここでは ${a.name}は くらせない。{空気|くうき}や {温度|おんど}が いきものに あわないんだ。`
        : `${a.name}は、わずか ${criticalAt < 1 ? '1' : Math.round(criticalAt)}{秒|びょう}ほどで ${criticalWhat}。{宇宙服|うちゅうふく}なしでは、からだは この {星|ほし}に たえられない。だから ほんものの {宇宙飛行士|うちゅうひこうし}は {宇宙服|うちゅうふく}で {空気|くうき}・{温度|おんど}・{気圧|きあつ}を まもっているんだよ。`,
    timeText: criticalAt === null ? 'ながくは いられない' : `${criticalWhat}まで やく ${criticalAt < 1 ? '1' : Math.round(criticalAt)}{秒|びょう}`,
  };
}

function tardigrade(p: Place, ev: LifeEvent[]): LifeResult {
  const a = ANIMALS.tardigrade;
  if (p.bodyId === 'earth') {
    return {
      events: [{ t: 0.5, icon: '😊', effect: 'happy', danger: 0, title: 'げんきに あるいている', text: 'コケの {中|なか}の {水|みず}の なかで、8{本|ほん}の あしで のそのそ あるいているよ。' }],
      criticalAt: null,
      survives: true,
      summary: 'クマムシは {地球|ちきゅう}の どこにでも いる。{道|みち}ばたの コケの {中|なか}にも いるかも！',
      timeText: 'ずっと くらせる',
    };
  }
  ev.push({ t: 1, icon: '💤', effect: 'tun', danger: 0, title: 'まるまって「{乾眠|かんみん}」！', text: 'からだの {水|みず}を ぬいて、たるのような かたちに まるまった。こうなると いきを しなくても だいじょうぶ。' });
  if (p.tempC > a.hotC) {
    ev.push({ t: 3, icon: '🔥', effect: 'hot', danger: 1, title: 'クマムシでも むり！', text: `${p.tempC}℃は、つよい クマムシでも たえられない あつさ。` });
    ev.push({ t: 8, icon: '⚫', effect: 'burn', danger: 1, title: 'こげて しまう', text: '{乾眠|かんみん}していても、この あつさでは からだが こわれてしまう。' });
    return { events: ev, criticalAt: 3, survives: false, summary: `さすがの クマムシも、${p.tempC}℃には たえられない。`, timeText: 'やく 3{秒|びょう}' };
  }
  if (p.bar < ARMSTRONG_BAR) ev.push({ t: 3, icon: '🛡️', effect: 'tun', danger: 0, title: '{真空|しんくう}でも へいき！', text: '2007{年|ねん}、ほんとうに クマムシを {宇宙|うちゅう}の {真空|しんくう}に 10{日|か}も だした {実験|じっけん}が あって、{地球|ちきゅう}に もどったら いきかえったんだ！' });
  if (p.tempC < -100) ev.push({ t: 5, icon: '❄️', effect: 'tun', danger: 0, title: `${p.tempC}℃でも たえる`, text: 'クマムシは −272℃（ほぼ いちばん つめたい {温度|おんど}）にも たえた {記録|きろく}が ある。' });
  if (p.windKmh) ev.push({ t: 4, icon: '🌪️', effect: 'blown', danger: 0, title: 'ふきとばされても…', text: '{小|ちい}さくて かるいので、{風|かぜ}に のって とんでいく。でも からだは こわれない。' });
  if (p.uv) ev.push({ t: 7, icon: '☀️', effect: 'sunburn', danger: 0, title: '{紫外線|しがいせん}は にがて', text: 'つよい {紫外線|しがいせん}を ながく あびると、クマムシも こわれて しまう。かげに いれば だいじょうぶ。' });
  ev.sort((x, y) => x.t - y.t);
  return {
    events: ev,
    criticalAt: null,
    survives: true,
    summary: 'クマムシは {乾眠|かんみん}で たえられた！ でも ねむっている だけで、ここで ふえたり ごはんを たべたりは できないよ。',
    timeText: 'ねむったまま たえられる',
  };
}

export function lifePlaceFor(bodyId: string): Place | undefined {
  return PLACES[bodyId];
}
