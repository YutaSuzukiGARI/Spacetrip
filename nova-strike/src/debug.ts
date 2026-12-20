import type { Game } from './game';

/**
 * 自動テスト（ブラウザ）・調整用のフック。`window.__nova` から使う。
 * 本番でも害はない（ゲームの状態を読む・進めるだけ）。
 */
export function installDebug(game: Game): void {
  const api = {
    game,
    state() {
      const w = game.world;
      return {
        screen: game.screen,
        frameMs: Math.round(game.frameMs * 100) / 100,
        mission: w
          ? {
              time: Math.round(w.time * 10) / 10,
              director: w.director.state,
              wave: w.director.waveIndex,
              ships: w.ships.length,
              projectiles: w.projectiles.length,
              score: w.scoring.score,
              hull: Math.round(w.player.hull),
              alive: w.player.alive,
              bossPhase: w.boss?.phase ?? 0,
              bossHull: w.boss ? Math.round(w.boss.ship.hull) : 0,
            }
          : null,
        result: game.lastResult,
      };
    },
    start(opts: { frame?: string; autoplay?: boolean; seed?: number; difficulty?: 'easy' | 'normal' | 'ace' } = {}) {
      if (opts.difficulty) game.save.settings.difficulty = opts.difficulty;
      if (opts.frame) {
        const slot = game.save.slots.findIndex((l) => l.frame === opts.frame);
        if (slot >= 0) game.save.slot = slot;
      }
      game.startMission({ autoplay: opts.autoplay, seed: opts.seed });
    },
    skipToBoss() {
      game.world?.director.skipToBoss();
    },
    god(on = true) {
      if (game.world) game.world.player.invulnerable = on;
    },
    hangar() {
      game.goHangar();
    },
    /** ボスを倒したことにして結果画面へ（画面の確認用） */
    finish() {
      game.world?.director.onBossKilled();
    },
  };
  (window as unknown as { __nova: typeof api }).__nova = api;
}
