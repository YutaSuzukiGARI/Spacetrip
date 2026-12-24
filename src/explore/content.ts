/**
 * 「おりてみる」「なかを のぞく」の子ども向けコンテンツ。
 * 文章は `{漢字|かんじ}` 記法でふりがなを付ける。
 * 中身（層）の半径は、いまの科学で考えられているおおよその値。
 */

export type SceneKind = 'sun' | 'mars' | 'venus' | 'jupiter' | 'saturn' | 'rings' | 'moon' | 'earth' | 'mercury' | 'uranus' | 'neptune' | 'titan' | 'ryugu' | 'pluto';
export type ExploreMode = 'visit' | 'rings' | 'inside' | 'life';

export interface Step {
  title: string;
  text: string;
}

export interface Visit {
  scene: SceneKind;
  /** 3D の降下体験（dives.ts）で見せる */
  dive?: boolean;
  title: string;
  facts: ReadonlyArray<readonly [icon: string, label: string, value: string]>;
  steps: readonly Step[];
}

export interface Layer {
  name: string;
  note: string;
  color: string;
  /** 外側の半径（星の半径を 1 とした割合） */
  outer: number;
  /** 中心がとても熱い層は光らせる */
  glow?: boolean;
}

export interface Inside {
  caption: string;
  /** 外側から順に */
  layers: readonly Layer[];
}

export interface Experience {
  visit?: Visit;
  rings?: Visit;
  inside?: Inside;
}

const MARS: Visit = {
  scene: 'mars',
  title: '{火星|かせい}に おりてみよう',
  facts: [
    ['🌡️', 'きおん', 'へいきん −63℃'],
    ['⚖️', 'おもさ', '30kgの{子|こ}は 11kg'],
    ['🌅', 'そらの いろ', 'ひるは きいろっぽい ちゃいろ'],
    ['🕐', '1{日|にち}', '24{時間|じかん}40{分|ぷん}'],
  ],
  dive: true,
  steps: [],
};

const VENUS: Visit = {
  scene: 'venus',
  title: '{金星|きんせい}に おりてみよう',
  facts: [
    ['🌡️', 'きおん', 'やく 465℃'],
    ['🎈', '{空気|くうき}の おもさ', '{地球|ちきゅう}の 92{倍|ばい}'],
    ['⚖️', 'おもさ', '30kgの{子|こ}は 27kg'],
    ['🌅', 'そらの いろ', 'くらい オレンジ'],
  ],
  dive: true,
  steps: [],
};

const JUPITER: Visit = {
  scene: 'jupiter',
  title: '{木星|もくせい}に とびこもう',
  facts: [
    ['🌡️', 'きおん', '{雲|くも}の うえで −110℃'],
    ['⚖️', 'おもさ', '30kgの{子|こ}は 76kg'],
    ['💨', '{風|かぜ}', 'じそく 500km いじょう'],
    ['🕐', '1{日|にち}', 'やく 10{時間|じかん}'],
  ],
  dive: true,
  steps: [],
};

const SATURN: Visit = {
  scene: 'saturn',
  title: '{土星|どせい}に とびこもう',
  facts: [
    ['🌡️', 'きおん', '{雲|くも}の うえで −140℃'],
    ['⚖️', 'おもさ', '30kgの{子|こ}は 32kg'],
    ['💨', '{風|かぜ}', 'じそく 1,800km'],
    ['🛁', 'かるさ', '{水|みず}に うかぶ'],
  ],
  dive: true,
  steps: [],
};

const RINGS: Visit = {
  scene: 'rings',
  title: '{土星|どせい}の {環|わ}に はいってみよう',
  facts: [
    ['🧊', 'できているもの', 'こおりの つぶ'],
    ['📏', 'はば', '7{万|まん}km いじょう'],
    ['📄', 'あつさ', '10m〜1kmくらい'],
    ['🪨', 'つぶの {大|おお}きさ', 'すなつぶ〜{家|いえ}くらい'],
  ],
  steps: [
    {
      title: '{環|わ}に ちかづく',
      text: '{遠|とお}くから {見|み}ると、{環|わ}は 1まいの {大|おお}きな レコードの ように {見|み}える。でも ほんとうは…？',
    },
    {
      title: '{環|わ}の なかへ',
      text: '{環|わ}の しょうたいは、かぞえきれないほどの こおりの つぶ！ すなつぶくらいの {小|ちい}さな ものから、{家|いえ}ほどの {大|おお}きさの ものまで あるんだ。',
    },
    {
      title: 'ちかくで {見|み}ると',
      text: 'つぶの ほとんどは {水|みず}の こおり。ゆきだまのように きらきら {光|ひか}りながら、みんな おなじ むきに {土星|どせい}の まわりを まわっているよ。',
    },
    {
      title: '{環|わ}は ぺらぺら',
      text: '{環|わ}の はばは 7{万|まん}km いじょう あるのに、あつさは うすい ところで 10m くらい。{紙|かみ}1まいの あつさに ちぢめたら、はばは 600m にも なるよ！',
    },
  ],
};

const MOON: Visit = {
  scene: 'moon',
  title: '{月|つき}に おりてみよう',
  facts: [],
  dive: true,
  steps: [],
};

const URANUS: Visit = {
  scene: 'uranus',
  title: '{天王星|てんのうせい}に とびこもう',
  facts: [],
  dive: true,
  steps: [],
};

const NEPTUNE: Visit = {
  scene: 'neptune',
  title: '{海王星|かいおうせい}に とびこもう',
  facts: [],
  dive: true,
  steps: [],
};

const EARTH: Visit = {
  scene: 'earth',
  title: '{地球|ちきゅう}に かえろう',
  facts: [],
  dive: true,
  steps: [],
};

const MERCURY: Visit = {
  scene: 'mercury',
  title: '{水星|すいせい}に おりてみよう',
  facts: [],
  dive: true,
  steps: [],
};

const SUN: Visit = {
  scene: 'sun',
  title: '{太陽|たいよう}に とびこもう',
  facts: [],
  dive: true,
  steps: [],
};

const TITAN: Visit = {
  scene: 'titan',
  title: 'タイタンに おりて とんでみよう',
  facts: [],
  dive: true,
  steps: [],
};

const RYUGU: Visit = {
  scene: 'ryugu',
  title: 'リュウグウに おりて ジャンプ',
  facts: [],
  dive: true,
  steps: [],
};

const PLUTO: Visit = {
  scene: 'pluto',
  title: '{冥王星|めいおうせい}の ハートに おりよう',
  facts: [],
  dive: true,
  steps: [],
};

export const EXPERIENCES: Readonly<Record<string, Experience>> = {
  pluto: {
    visit: PLUTO,
    inside: {
      caption: '{冥王星|めいおうせい}は {岩|いわ}と {氷|こおり}で できた {小|ちい}さな {星|ほし}。こおりの {下|した}に {海|うみ}が かくれているかもしれない。',
      layers: [
        { name: '{氷|こおり}の {地殻|ちかく}', note: '{水|みず}の {氷|こおり}が、{岩|いわ}のように かたく こおっている', color: '#e6ddd2', outer: 1 },
        { name: '{海|うみ}？', note: '{水|みず}の {海|うみ}が あるかもしれない（まだ たしかめられていない）', color: '#3e6eb0', outer: 0.8 },
        { name: '{岩|いわ}の コア', note: '{星|ほし}の まんなかの、{岩|いわ}の かたまり', color: '#8a6a50', outer: 0.72 },
      ],
    },
  },
  titan: {
    visit: TITAN,
  },
  ryugu: {
    visit: RYUGU,
  },
  sun: {
    visit: SUN,
    inside: {
      caption: '{太陽|たいよう}の {中心|ちゅうしん}で うまれた {光|ひかり}は、{外|そと}に でるまで なんまん{年|ねん}も かかるんだ。',
      layers: [
        { name: '{対流層|たいりゅうそう}', note: 'おなべの おゆのように、ぐつぐつ うごいて {熱|ねつ}を はこぶ', color: '#ff8a30', outer: 1 },
        { name: '{放射層|ほうしゃそう}', note: '{光|ひかり}が ぶつかりながら、ゆっくり {外|そと}へ すすむ', color: '#ffc060', outer: 0.7 },
        { name: '{中心核|ちゅうしんかく}', note: '1,500{万|まん}℃！ ここで {光|ひかり}と {熱|ねつ}が うまれる', color: '#fff4c0', outer: 0.25, glow: true },
      ],
    },
  },
  venus: {
    visit: VENUS,
    inside: {
      caption: '{金星|きんせい}の なかは {地球|ちきゅう}と よく にた つくり。でも {外|そと}がわは あつい {雲|くも}に おおわれているよ。',
      layers: [
        { name: '{地殻|ちかく}', note: '{火山|かざん}から でた {岩|いわ}で できた うすい かわ', color: '#8a6a50', outer: 1 },
        { name: 'マントル', note: 'あつくて ゆっくり うごく {岩|いわ}', color: '#d07a40', outer: 0.985 },
        { name: 'コア', note: '{鉄|てつ}で できた {中心|ちゅうしん}', color: '#f0c050', outer: 0.52, glow: true },
      ],
    },
  },
  uranus: {
    visit: URANUS,
    inside: {
      caption: '{天王星|てんのうせい}は「{氷|こおり}の {巨大惑星|きょだいわくせい}」。なかの ほとんどは、{水|みず}や アンモニアが あつく おされた ドロドロの そうだよ。',
      layers: [
        { name: '{大気|たいき}', note: '{水素|すいそ}・ヘリウム・メタン。メタンで {青緑色|あおみどりいろ}に {見|み}える', color: '#a8e4ec', outer: 1 },
        { name: '「こおり」の マントル', note: '{水|みず}・アンモニア・メタンの、あつい ドロドロの {液体|えきたい}', color: '#4a8ac8', outer: 0.8 },
        { name: 'コア', note: '{岩|いわ}と {鉄|てつ}。{地球|ちきゅう}くらいの {大|おお}きさ', color: '#c87a4a', outer: 0.2, glow: true },
      ],
    },
  },
  neptune: {
    visit: NEPTUNE,
    inside: {
      caption: '{海王星|かいおうせい}も「{氷|こおり}の {巨大惑星|きょだいわくせい}」。{天王星|てんのうせい}と よく にた つくりだと かんがえられているよ。',
      layers: [
        { name: '{大気|たいき}', note: '{水素|すいそ}・ヘリウム・メタン。こい {青|あお}', color: '#5a7ae8', outer: 1 },
        { name: '「こおり」の マントル', note: '{水|みず}・アンモニア・メタンの、あつい ドロドロの {液体|えきたい}', color: '#2a4aa0', outer: 0.85 },
        { name: 'コア', note: '{岩|いわ}と {鉄|てつ}', color: '#c87a4a', outer: 0.25, glow: true },
      ],
    },
  },
  mercury: {
    visit: MERCURY,
    inside: {
      caption: '{水星|すいせい}は {中心|ちゅうしん}の {鉄|てつ}の コアが とても {大|おお}きい。{星|ほし}の {半径|はんけい}の 8わりも あるんだ。',
      layers: [
        { name: '{地殻|ちかく}', note: 'クレーターだらけの かたい かわ', color: '#8a8278', outer: 1 },
        { name: 'マントル', note: 'うすい {岩|いわ}の {層|そう}', color: '#b07a50', outer: 0.985 },
        { name: 'コア', note: 'とても {大|おお}きな {鉄|てつ}の かたまり', color: '#f0c050', outer: 0.83, glow: true },
      ],
    },
  },
  earth: {
    visit: EARTH,
    inside: {
      caption: 'わたしたちの {足|あし}の {下|した}は こんなふう。{地震|じしん}の ゆれかたを しらべて わかったんだ。',
      layers: [
        { name: '{地殻|ちかく}', note: 'わたしたちが {立|た}っている かたい かわ', color: '#6b8f4e', outer: 1 },
        { name: 'マントル', note: 'あつい {岩|いわ}。とても ゆっくり うごいている', color: '#d9773a', outer: 0.99 },
        { name: '{外核|がいかく}', note: 'どろどろに とけた {鉄|てつ}', color: '#f0a030', outer: 0.55 },
        { name: '{内核|ないかく}', note: 'かたい {鉄|てつ}。{太陽|たいよう}の {表面|ひょうめん}と おなじくらい あつい', color: '#ffe080', outer: 0.19, glow: true },
      ],
    },
  },
  moon: {
    visit: MOON,
    inside: {
      caption: '{月|つき}の なかにも {小|ちい}さな {鉄|てつ}の コアが あると かんがえられているよ。',
      layers: [
        { name: '{地殻|ちかく}', note: 'はいいろの {岩|いわ}と すな', color: '#b8b8b0', outer: 1 },
        { name: 'マントル', note: 'かたい {岩|いわ}', color: '#8a7a6a', outer: 0.97 },
        { name: 'コア', note: '{小|ちい}さな {鉄|てつ}の かたまり', color: '#d09048', outer: 0.2 },
      ],
    },
  },
  mars: {
    visit: MARS,
    inside: {
      caption: '{火星|かせい}の {中心|ちゅうしん}には とけた {鉄|てつ}の コアが ある。{探査機|たんさき}インサイトが「{火星|かせい}の {地震|じしん}」を はかって わかったんだ。',
      layers: [
        { name: '{地殻|ちかく}', note: '{赤|あか}い すなと {岩|いわ}の かわ', color: '#c8643c', outer: 1 },
        { name: 'マントル', note: 'あつい {岩|いわ}', color: '#d98a4a', outer: 0.985 },
        { name: 'コア', note: 'とけた {鉄|てつ}', color: '#f0c050', outer: 0.54, glow: true },
      ],
    },
  },
  jupiter: {
    visit: JUPITER,
    inside: {
      caption: '{木星|もくせい}は ほとんどが {水素|すいそ}で できた ガスの {星|ほし}。{中心|ちゅうしん}は 2{万|まん}℃くらいと かんがえられているよ。',
      layers: [
        { name: '{雲|くも}', note: 'アンモニアなどの {雲|くも}。しまもようの {正体|しょうたい}', color: '#f0dcb8', outer: 1 },
        { name: '{水素|すいそ}の ガス', note: '{下|した}へ いくほど こくなり、{液体|えきたい}のように なる', color: '#d9a46c', outer: 0.97 },
        { name: '{金属|きんぞく}のような {水素|すいそ}', note: 'ものすごい {力|ちから}で おされて、{電気|でんき}を とおすように なった {水素|すいそ}', color: '#9070c0', outer: 0.8 },
        { name: '{中心|ちゅうしん}', note: '{岩|いわ}や こおり。くわしい ことは まだ なぞ', color: '#d05a4a', outer: 0.2, glow: true },
      ],
    },
  },
  saturn: {
    visit: SATURN,
    rings: RINGS,
    inside: {
      caption: '{土星|どせい}も ほとんどが {水素|すいそ}と ヘリウム。{星|ほし}ぜんたいを ならすと {水|みず}より かるいんだ。',
      layers: [
        { name: '{雲|くも}', note: 'うすい きいろの {雲|くも}', color: '#f3e3b4', outer: 1 },
        { name: '{水素|すいそ}の ガス', note: '{下|した}へ いくほど {液体|えきたい}のように なる', color: '#e0c080', outer: 0.97 },
        { name: '{金属|きんぞく}のような {水素|すいそ}', note: 'ぎゅうぎゅうに おされた {水素|すいそ}', color: '#9080c0', outer: 0.5 },
        { name: '{中心|ちゅうしん}', note: '{岩|いわ}や こおり', color: '#c05a4a', outer: 0.22, glow: true },
      ],
    },
  },
};

export function experienceFor(id: string): Experience | undefined {
  return EXPERIENCES[id];
}
