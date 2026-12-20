import type { DamageType } from '../data/types';

/** ダメージ種別ごとの、シールドと装甲への倍率 */
export const SHIELD_MUL: Record<DamageType, number> = { laser: 1, plasma: 1.6, explosive: 0.7, beam: 1.2 };
export const HULL_MUL: Record<DamageType, number> = { laser: 1, plasma: 0.8, explosive: 1.3, beam: 1 };

export interface Damageable {
  hull: number;
  shield: number;
}

export interface DamageResult {
  shieldDamage: number;
  hullDamage: number;
  /** シールドだけで受けきった */
  absorbed: boolean;
}

/**
 * シールドが先に受け、あふれた分が装甲へ。あふれた分は「元のダメージ」に戻してから装甲の倍率をかける。
 */
export function applyDamage(t: Damageable, amount: number, type: DamageType): DamageResult {
  let shieldDamage = 0;
  let remaining = amount;
  if (t.shield > 0) {
    const sd = amount * SHIELD_MUL[type];
    if (sd <= t.shield) {
      t.shield -= sd;
      return { shieldDamage: sd, hullDamage: 0, absorbed: true };
    }
    shieldDamage = t.shield;
    remaining = (sd - t.shield) / SHIELD_MUL[type];
    t.shield = 0;
  }
  const hullDamage = Math.min(t.hull, remaining * HULL_MUL[type]);
  t.hull -= hullDamage;
  return { shieldDamage, hullDamage, absorbed: false };
}
