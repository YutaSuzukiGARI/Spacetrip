import { Vector3 } from 'three';
import type { SpawnDef, WaveDef } from '../data/missions';
import { forwardOf, lookRotation, rightOf } from '../core/mathx';
import type { World } from './world';

export type DirectorState = 'intro' | 'wave' | 'interlude' | 'bossWarning' | 'boss' | 'complete' | 'failed';

export const INTRO_TIME = 3;
export const INTERLUDE_TIME = 2;
export const BOSS_WARNING_TIME = 4;
export const END_DELAY = 3.5;

const _fwd = new Vector3();
const _right = new Vector3();
const _up = new Vector3(0, 1, 0);

/** 作戦スクリプト（ウェーブの進行）を実行する */
export class Director {
  state: DirectorState = 'intro';
  waveIndex = -1;
  timer = 0;
  private pending: Array<{ spawn: SpawnDef; at: number }> = [];
  private endTimer = -1;
  private bossKilled = false;

  constructor(private world: World) {}

  get wave(): WaveDef | null {
    return this.world.mission.waves[this.waveIndex] ?? null;
  }

  get finished(): boolean {
    return this.state === 'complete' || this.state === 'failed';
  }

  /** このウェーブの敵の残り（まだ出ていない分も含む） */
  remaining(): number {
    let n = 0;
    for (const s of this.world.ships) {
      if (s.alive && s.team === 'enemy' && s.wave === this.waveIndex && s.kind !== 'missile') n++;
    }
    for (const p of this.pending) n += p.spawn.count;
    return n;
  }

  onBossKilled(): void {
    this.bossKilled = true;
  }

  update(dt: number): void {
    const w = this.world;
    this.timer += dt;

    if (this.state === 'complete' || this.state === 'failed') return;

    if (!w.player.alive && this.endTimer < 0) {
      this.endTimer = END_DELAY;
    }
    if (this.bossKilled && this.endTimer < 0) {
      this.endTimer = END_DELAY;
    }
    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.state = w.player.alive && this.bossKilled ? 'complete' : 'failed';
        w.emit({ type: this.state === 'complete' ? 'missionComplete' : 'missionFailed' });
      }
      if (!w.player.alive) return;
    }

    switch (this.state) {
      case 'intro':
        if (this.timer >= INTRO_TIME) this.startWave(0);
        break;
      case 'interlude':
        if (this.timer >= INTERLUDE_TIME) this.startWave(this.waveIndex + 1);
        break;
      case 'bossWarning':
        if (this.timer >= BOSS_WARNING_TIME) this.startWave(this.waveIndex + 1);
        break;
      case 'wave':
      case 'boss': {
        this.processPending();
        const wave = this.wave!;
        if (this.state === 'boss') break;
        const timedOut = wave.timeout !== undefined && this.timer >= wave.timeout;
        if ((this.pending.length === 0 && this.remaining() <= wave.advanceAtRemaining) || timedOut) {
          const next = w.mission.waves[this.waveIndex + 1];
          if (!next) {
            // ボスのいない作戦：全滅させたらクリア
            this.bossKilled = true;
          } else if (next.boss) {
            this.state = 'bossWarning';
            this.timer = 0;
            w.emit({ type: 'bossWarning' });
          } else {
            this.state = 'interlude';
            this.timer = 0;
          }
        }
        break;
      }
    }
  }

  /** テスト・デバッグ用：今の敵を消して、ボス戦の直前へ飛ぶ */
  skipToBoss(): void {
    const w = this.world;
    const bossIndex = w.mission.waves.findIndex((x) => x.boss);
    if (bossIndex < 0 || this.state === 'boss' || this.finished) return;
    for (const s of w.ships) if (s.team === 'enemy' && s.alive) w.destroyQuietly(s);
    this.pending = [];
    this.waveIndex = bossIndex - 1;
    this.state = 'bossWarning';
    this.timer = BOSS_WARNING_TIME - 1;
    w.emit({ type: 'bossWarning' });
  }

  private startWave(i: number): void {
    const wave = this.world.mission.waves[i];
    if (!wave) return;
    this.waveIndex = i;
    this.timer = 0;
    this.state = wave.boss ? 'boss' : 'wave';
    this.pending = wave.spawns.map((spawn) => ({ spawn, at: spawn.delay ?? 0 }));
    this.world.emit({ type: 'wave', index: i, label: wave.label, message: wave.message });
    this.processPending();
  }

  private processPending(): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.timer >= this.pending[i].at) {
        this.spawnGroup(this.pending[i].spawn);
        this.pending.splice(i, 1);
      }
    }
  }

  /** 編隊をプレイヤーの前方（方位・仰角・距離）に出す */
  spawnGroup(s: SpawnDef): void {
    const w = this.world;
    const player = w.player;
    forwardOf(player.quat, _fwd);
    // 水平面での方位で決める（真上・真下を向いていても破綻しない）
    _fwd.y *= 0.3;
    if (_fwd.lengthSq() < 1e-4) _fwd.set(0, 0, 1);
    _fwd.normalize();
    const yaw = (-s.bearing * Math.PI) / 180;
    const el = ((s.elevation ?? 0) * Math.PI) / 180;
    const dir = _fwd.clone().applyAxisAngle(_up, yaw);
    dir.y += Math.sin(el);
    dir.normalize();
    const center = player.pos.clone().addScaledVector(dir, s.distance);
    // 戦域の中に収める
    const fromArena = center.clone().sub(w.arenaCenter);
    const maxR = w.mission.arenaRadius * 0.8;
    if (fromArena.length() > maxR) center.copy(w.arenaCenter).addScaledVector(fromArena.normalize(), maxR);

    const toPlayer = player.pos.clone().sub(center).normalize();
    const q = lookRotation(toPlayer, _up);
    rightOf(q, _right);
    const back = toPlayer.clone().negate();

    for (let i = 0; i < s.count; i++) {
      const pos = center.clone();
      let heading = toPlayer.clone();
      switch (s.formation) {
        case 'vee': {
          const row = Math.ceil(i / 2);
          const side = i % 2 === 0 ? 1 : -1;
          pos.addScaledVector(_right, row * 45 * side).addScaledVector(back, row * 40);
          break;
        }
        case 'line':
          pos.addScaledVector(_right, (i - (s.count - 1) / 2) * 120);
          break;
        case 'ring': {
          const a = (i / s.count) * Math.PI * 2;
          pos.addScaledVector(_right, Math.cos(a) * 120).add(new Vector3(0, Math.sin(a) * 120, 0));
          break;
        }
        case 'single':
          break;
      }
      if (s.kind === 'frigate' || s.kind === 'dreadnought') {
        // 戦艦は横腹を見せながら進む（かっこいい角度）
        heading = toPlayer.clone().applyAxisAngle(_up, s.kind === 'dreadnought' ? 0.9 : 1.2);
        heading.y = 0;
        heading.normalize();
      }
      const ship = w.spawnEnemy(s.kind, pos, heading);
      ship.wave = this.waveIndex;
      if (s.kind === 'dreadnought') w.registerBoss(ship);
      else w.emit({ type: 'warpIn', id: ship.id, pos: ship.pos.clone(), size: ship.def?.size ?? 'S' });
    }
  }
}
