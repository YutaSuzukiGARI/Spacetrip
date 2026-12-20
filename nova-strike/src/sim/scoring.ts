import type { MissionDef } from '../data/missions';

export const COMBO_WINDOW = 3.5;
export const MAX_MULTIPLIER = 5;

/** コンボ数からスコア倍率（4 コンボごとに +0.5、最大 ×5） */
export function comboMultiplier(combo: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(combo / 4) * 0.5);
}

export type Rank = 'S' | 'A' | 'B' | 'C';

export interface MissionResult {
  cleared: boolean;
  score: number;
  timeBonus: number;
  hullBonus: number;
  total: number;
  time: number;
  kills: number;
  maxCombo: number;
  accuracy: number;
  damageTaken: number;
  rank: Rank;
}

export class Scoring {
  score = 0;
  combo = 0;
  comboTimer = 0;
  maxCombo = 0;
  kills = 0;
  shots = 0;
  hits = 0;
  damageTaken = 0;
  time = 0;

  constructor(private scoreMul = 1) {}

  get multiplier(): number {
    return comboMultiplier(this.combo);
  }

  /** 撃破を記録して、入ったスコアを返す */
  addKill(base: number): { points: number; combo: number } {
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = COMBO_WINDOW;
    this.kills++;
    const points = Math.round(base * comboMultiplier(this.combo) * this.scoreMul);
    this.score += points;
    return { points, combo: this.combo };
  }

  tick(dt: number, running: boolean): void {
    if (running) this.time += dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }

  result(mission: MissionDef, cleared: boolean, hullRatio: number): MissionResult {
    const timeBonus = cleared ? Math.max(0, Math.round((540 - this.time) * 40)) : 0;
    const hullBonus = cleared ? Math.round(Math.max(0, hullRatio) * 10000) : 0;
    const total = this.score + timeBonus + hullBonus;
    const r = mission.rankScores;
    const rank: Rank = !cleared ? 'C' : total >= r.S ? 'S' : total >= r.A ? 'A' : total >= r.B ? 'B' : 'C';
    return {
      cleared,
      score: this.score,
      timeBonus,
      hullBonus,
      total,
      time: this.time,
      kills: this.kills,
      maxCombo: this.maxCombo,
      accuracy: this.shots > 0 ? Math.min(1, this.hits / this.shots) : 0,
      damageTaken: Math.round(this.damageTaken),
      rank,
    };
  }
}
