// テスト用：ボットで作戦を最後まで回す
import { defaultLoadout } from '../src/data/frames';
import { MISSION_1 } from '../src/data/missions';
import type { DifficultyId, FrameId } from '../src/data/types';
import { STEP } from '../src/core/loop';
import { Bot } from '../src/sim/bot';
import { World } from '../src/sim/world';

export interface RunSummary {
  state: string;
  time: number;
  score: number;
  hull: number;
  wave: number;
  bossPhase: number;
  maxShips: number;
  maxProjectiles: number;
  nan: boolean;
  kills: number;
  damageTaken: number;
  events: Record<string, number>;
}

export function runMission(frame: FrameId, difficulty: DifficultyId = 'normal', seed = 7, maxTime = 600): RunSummary {
  const world = new World({ loadout: defaultLoadout(frame), mission: MISSION_1, difficulty, seed });
  const bot = new Bot();
  const events: Record<string, number> = {};
  world.events.onAny((e) => (events[e.type] = (events[e.type] ?? 0) + 1));
  let maxShips = 0;
  let maxProjectiles = 0;
  let nan = false;
  while (!world.director.finished && world.time < maxTime) {
    world.step(bot.think(world, STEP));
    maxShips = Math.max(maxShips, world.ships.length);
    maxProjectiles = Math.max(maxProjectiles, world.projectiles.length);
    if (world.tick % 30 === 0) {
      for (const s of world.ships) if (!Number.isFinite(s.pos.x + s.pos.y + s.pos.z + s.quat.w)) nan = true;
    }
  }
  return {
    state: world.director.state,
    time: Math.round(world.time),
    score: world.scoring.score,
    hull: Math.round(world.player.hull),
    wave: world.director.waveIndex,
    bossPhase: world.boss?.phase ?? 0,
    maxShips,
    maxProjectiles,
    nan,
    kills: world.scoring.kills,
    damageTaken: Math.round(world.scoring.damageTaken),
    events,
  };
}
