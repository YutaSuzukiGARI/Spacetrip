import type { ArmorId, EngineId, ShieldId, StatMods } from './types';

export interface PartDef<Id extends string> {
  id: Id;
  name: string;
  description: string;
  mods: StatMods;
}

export const ENGINES: Record<EngineId, PartDef<EngineId>> = {
  standard: { id: 'standard', name: 'スタンダード', description: 'クセのない{標準|ひょうじゅん}エンジン。', mods: {} },
  speed: {
    id: 'speed',
    name: 'ハイスピード',
    description: 'ふだんの{速|はや}さがアップ。そのかわり{曲|ま}がりにくい。',
    mods: { cruisePct: 15, boostPct: 8, turnPct: -6 },
  },
  afterburner: {
    id: 'afterburner',
    name: 'アフターバーナー',
    description: 'ブーストが{超|ちょう}{強力|きょうりょく}で{長持|ながも}ち。ふだんは{少|すこ}し{遅|おそ}い。',
    mods: { boostPct: 22, boostCapPct: 45, cruisePct: -5 },
  },
  maneuver: {
    id: 'maneuver',
    name: 'マニューバ',
    description: 'くるっと{小回|こまわ}りがきく。{速|はや}さは{少|すこ}し{落|お}ちる。',
    mods: { turnPct: 22, cruisePct: -5, boostPct: -4 },
  },
};

export const SHIELDS: Record<ShieldId, PartDef<ShieldId>> = {
  standard: { id: 'standard', name: 'スタンダード', description: 'バランスのよいシールド。', mods: {} },
  heavy: {
    id: 'heavy',
    name: 'ヘビー',
    description: 'シールドがぶあつい。{回復|かいふく}はゆっくりで、{少|すこ}し{重|おも}い。',
    mods: { shieldPct: 60, shieldRegenPct: -20, cruisePct: -4 },
  },
  quick: {
    id: 'quick',
    name: 'クイック',
    description: 'すぐに{回復|かいふく}するシールド。うすめ。',
    mods: { shieldPct: -20, shieldRegenPct: 60, shieldDelayPct: -40 },
  },
};

export const ARMORS: Record<ArmorId, PartDef<ArmorId>> = {
  standard: { id: 'standard', name: 'スタンダード', description: 'ふつうの{装甲|そうこう}。', mods: {} },
  heavy: {
    id: 'heavy',
    name: '{重装甲|じゅうそうこう}',
    description: 'とても{硬|かた}い。そのぶん{重|おも}くて{遅|おそ}い。',
    mods: { hullPct: 50, cruisePct: -8, turnPct: -8, boostPct: -5 },
  },
  light: {
    id: 'light',
    name: '{軽量|けいりょう}',
    description: '{軽|かる}くて{速|はや}い。こわれやすいので{注意|ちゅうい}。',
    mods: { hullPct: -25, cruisePct: 6, turnPct: 10, boostPct: 4 },
  },
};
