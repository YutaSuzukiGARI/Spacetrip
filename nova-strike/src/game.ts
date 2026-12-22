import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer } from 'three';
import { bindSfx } from './audio/bindings';
import { Sfx } from './audio/sfx';
import { FixedLoop, STEP } from './core/loop';
import { MISSION_1 } from './data/missions';
import type { Loadout } from './data/types';
import { BattleView, type Quality } from './render/view';
import { HangarView } from './render/hangarView';
import { loadSave, writeSave, type SaveData } from './save';
import { Bot } from './sim/bot';
import type { GameEvent } from './sim/events';
import type { MissionResult } from './sim/scoring';
import { World } from './sim/world';
import { HangarUI } from './ui/hangar';
import { Hud } from './ui/hud';
import { InputManager } from './ui/input';
import { Overlay } from './ui/overlay';
import { renderHelp, renderResult, renderSettings, showScreen, toggleSetting, type ScreenId } from './ui/screens';

const $ = (id: string) => document.getElementById(id)!;

/** 撃破の重さごとのヒットストップ（実時間・秒, 時間倍率） */
const HIT_STOP: Record<string, [number, number]> = {
  S: [0.035, 0.08],
  M: [0.07, 0.05],
  L: [0.14, 0.03],
  sub: [0.06, 0.08],
  boss: [0.3, 0.02],
};

/**
 * ゲーム全体：画面の切り替え（タイトル → ハンガー → 出撃 → 結果）と、毎フレームのループ。
 * sim は固定ステップで進め、描画・HUD は毎フレーム。
 */
export class Game {
  readonly renderer: WebGLRenderer;
  readonly input: InputManager;
  readonly sfx = new Sfx();
  readonly save: SaveData;
  private hangarView: HangarView;
  private hangarUI: HangarUI;
  private hud = new Hud();
  private overlay: Overlay;
  private loop = new FixedLoop();
  screen: ScreenId = 'title';
  world: World | null = null;
  view: BattleView | null = null;
  /** 自動操縦（デモ・テスト用） */
  bot: Bot | null = null;
  private unbind: Array<() => void> = [];
  private last = performance.now();
  private slowmo = 0;
  private resultTimer = -1;
  private stopCount: (() => void) | null = null;
  private touch: boolean;
  private quality: Quality;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private dragging: { x: number; y: number; id: number } | null = null;
  /** 毎フレームの処理時間（計測用） */
  frameMs = 0;
  seed = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.save = loadSave();
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    document.body.classList.toggle('touch', this.touch);
    this.quality = this.resolveQuality();

    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.input = new InputManager(canvas);
    this.input.onPause = () => this.togglePause();
    this.overlay = new Overlay($('overlay') as HTMLCanvasElement, $('radar') as HTMLCanvasElement);
    this.overlay.touchUI = this.touch;
    this.hangarView = new HangarView(this.renderer);
    this.hangarUI = new HangarUI(
      this.save,
      (l) => this.onLoadoutChange(l),
      (k) => this.sfx.ui(k),
    );
    this.applySettings();
    this.bindDom();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.hangarView.setLoadout(this.hangarUI.loadout);
    this.goTitle();
    requestAnimationFrame(this.frame);
  }

  // ───────────── 設定 ─────────────

  private resolveQuality(): Quality {
    const q = this.save.settings.quality;
    if (q === 'low' || q === 'high') return q;
    const small = Math.min(screen.width, screen.height) < 700;
    return this.touch || small ? 'low' : 'high';
  }

  private applySettings(): void {
    const s = this.save.settings;
    this.sfx.soundOn = s.sound;
    this.sfx.musicOn = s.music;
    this.sfx.volume = s.volume;
    this.sfx.applyVolumes();
    this.input.invertY = s.invertY;
    if (this.world) this.world.flight.levelAssist = s.easySteer;
    const q = this.resolveQuality();
    if (q !== this.quality) {
      this.quality = q;
      this.resize();
    }
    renderSettings(s, (k) => {
      toggleSetting(s, k);
      this.sfx.ui('move');
      writeSave(this.save);
      this.applySettings();
    });
  }

  private onLoadoutChange(l: Loadout): void {
    this.hangarView.setLoadout(l);
    writeSave(this.save);
  }

  // ───────────── DOM ─────────────

  private bindDom(): void {
    const click = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
    const unlockOnce = () => this.sfx.unlock();
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);

    click('btn-start', () => this.goHangar());
    $('title').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.goHangar();
    });
    click('btn-hangar-back', () => {
      this.sfx.ui('back');
      this.goTitle();
    });
    click('btn-launch', () => this.startMission());
    click('btn-pause', () => this.togglePause());
    click('btn-resume', () => this.togglePause());
    click('btn-retry', () => this.startMission());
    click('btn-to-hangar', () => this.goHangar());
    click('btn-again', () => this.startMission());
    click('btn-result-hangar', () => this.goHangar());

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.goHangar();
      } else if (this.screen === 'hangar' && e.code === 'Enter' && !(e.target as HTMLElement).closest?.('button')) {
        this.startMission();
      } else if (this.screen === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) {
        this.togglePause();
      } else if (this.screen === 'result' && e.code === 'Enter' && this.resultTimer < 0) {
        this.startMission();
      }
    });
    // ウィンドウを離れたら自動でポーズ
    window.addEventListener('blur', () => {
      if (this.screen === 'mission' && !this.bot) this.togglePause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'mission' && !this.bot) this.togglePause();
    });

    // ハンガーの戦艦をドラッグで回す
    const stage = $('hangar-stage');
    stage.addEventListener('pointerdown', (e) => {
      this.dragging = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.dragging.id) return;
      this.hangarView.drag(e.clientX - this.dragging.x, e.clientY - this.dragging.y);
      this.dragging.x = e.clientX;
      this.dragging.y = e.clientY;
    });
    window.addEventListener('pointerup', () => (this.dragging = null));

    for (const [id, key] of [
      ['t-fire', 'fire'],
      ['t-special', 'special'],
      ['t-boost', 'boost'],
      ['t-dodge', 'dodge'],
    ] as const) {
      this.input.bindTouchButton($(id), key);
    }
    renderHelp(this.touch);
  }

  /** スマホを縦にしている（戦闘は止めて「よこむきに」と出す） */
  private portraitBlock = false;

  private updateOrientation(): void {
    const block = this.touch && this.h > this.w && (this.screen === 'mission' || this.screen === 'pause');
    if (block !== this.portraitBlock) {
      this.portraitBlock = block;
      $('rotate').hidden = !block;
      this.input.enabled = !block && this.screen === 'mission';
      if (!block) this.last = performance.now();
      if (block) this.sfx.stopAll();
    }
  }

  /** スマホ：出撃のときに全画面＋よこむき固定をためす（対応していない端末では何もしない） */
  private requestLandscape(): void {
    if (!this.touch) return;
    const el = document.documentElement as HTMLElement & { requestFullscreen?: (o?: FullscreenOptions) => Promise<void> };
    // iPad は全画面中に指を下へすべらせると全画面が終わってしまう（スティック操作とぶつかる）ので使わない
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (ios || document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => {});
  }

  private resize(): void {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const maxDpr = this.quality === 'low' ? 1.25 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.hangarView.resize(this.w, this.h, this.dpr);
    this.layoutHangarView();
    this.view?.resize(this.w, this.h, this.dpr);
    this.overlay.resize(this.w, this.h, Math.min(window.devicePixelRatio || 1, 2));
    this.updateOrientation();
  }

  /** タイトルではロゴの下に小さく、ハンガーでは右寄りに戦艦を置く */
  private layoutHangarView(): void {
    const title = this.screen === 'title';
    this.hangarView.offsetY = title ? (window.innerHeight < 340 ? 0.44 : 0.3) : 0;
    this.hangarView.showRing = !title;
    const stage = $('hangar-stage');
    if (title || stage.offsetParent === null) {
      this.hangarView.setStage(null);
    } else {
      // 名前・性能バーにかぶらない場所に戦艦を置く
      // よこむき：左下の性能バーの分だけ右へ。たてむき：名前の下〜性能バーの上
      const r = stage.getBoundingClientRect();
      const st = $('stats').getBoundingClientRect();
      const name = $('ship-type').getBoundingClientRect();
      if (this.w > this.h) {
        const shift = Math.min(st.width * 0.45, r.width * 0.2);
        this.hangarView.setStage({ left: r.left + shift, top: r.top, width: r.width - shift, height: r.height });
      } else {
        const top = Math.min(name.bottom, r.top + r.height * 0.4);
        const bottom = Math.max(top + 60, st.top);
        this.hangarView.setStage({ left: r.left, top, width: r.width, height: bottom - top });
      }
    }
  }

  // ───────────── 画面 ─────────────

  private setScreen(id: ScreenId): void {
    this.screen = id;
    showScreen(id);
    this.layoutHangarView();
    this.input.enabled = id === 'mission';
    this.portraitBlock = false;
    $('rotate').hidden = true;
    this.updateOrientation();
  }

  goTitle(): void {
    this.endWorld();
    this.setScreen('title');
    this.sfx.setMusic(0);
  }

  goHangar(): void {
    this.endWorld();
    this.sfx.ui('select');
    this.hangarUI.render();
    this.hangarView.setLoadout(this.hangarUI.loadout);
    this.setScreen('hangar');
    this.sfx.setMusic(0);
  }

  startMission(opts: { seed?: number; autoplay?: boolean } = {}): void {
    this.endWorld();
    this.sfx.unlock();
    this.sfx.ui('start');
    this.requestLandscape();
    writeSave(this.save);
    const s = this.save.settings;
    this.seed = opts.seed ?? (Date.now() & 0xffffff);
    const world = new World({
      loadout: structuredClone(this.hangarUI.loadout),
      mission: MISSION_1,
      difficulty: s.difficulty,
      seed: this.seed,
      levelAssist: s.easySteer,
      extraAimAssist: this.touch ? 3 : 0,
    });
    this.world = world;
    this.view = new BattleView(this.renderer, world, this.quality);
    this.view.resize(this.w, this.h, this.dpr);
    this.bot = opts.autoplay ? new Bot() : null;
    this.loop.reset();
    this.slowmo = 0;
    this.resultTimer = -1;
    this.unbind.push(bindSfx(world, this.sfx));
    this.unbind.push(world.events.onAny((e) => this.onEvent(e)));
    this.hud.attach(world, this.touch);
    this.overlay.attach(world);
    this.setScreen('mission');
    this.sfx.setMusic(1);
    this.last = performance.now();
  }

  private endWorld(): void {
    this.stopCount?.();
    this.stopCount = null;
    for (const u of this.unbind) u();
    this.unbind.length = 0;
    this.hud.detach();
    this.overlay.detach();
    this.sfx.stopAll();
    this.view?.dispose();
    this.view = null;
    this.world = null;
    this.bot = null;
  }

  togglePause(): void {
    if (this.screen === 'mission') {
      this.setScreen('pause');
      this.sfx.stopAll();
      this.sfx.setMusic(-1);
      this.applySettings();
    } else if (this.screen === 'pause') {
      this.setScreen('mission');
      this.sfx.setMusic(this.world?.boss ? 2 : 1);
      this.last = performance.now();
    }
  }

  // ───────────── イベント（手ごたえの演出） ─────────────

  private onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'kill': {
        if (e.kind === 'missile') break;
        const [d, sc] = HIT_STOP[e.size === 'BOSS' ? 'boss' : e.size];
        this.loop.hitStop(d, sc);
        break;
      }
      case 'subsystemDestroyed':
        this.loop.hitStop(...HIT_STOP.sub);
        break;
      case 'bossDying':
        this.slowmo = 2.6;
        break;
      case 'bossBreak':
        this.loop.hitStop(...HIT_STOP.boss);
        break;
      case 'missionComplete':
      case 'missionFailed':
        this.resultTimer = 1.8;
        break;
      default:
        break;
    }
  }

  private finishMission(): void {
    const w = this.world!;
    const cleared = w.director.state === 'complete';
    const r: MissionResult = w.scoring.result(w.mission, cleared, w.player.hull / w.player.hullMax);
    const key = `${w.mission.id}:${this.save.settings.difficulty}`;
    const prev = this.save.best[key];
    const newRecord = cleared && (!prev || r.total > prev.score);
    if (newRecord) {
      this.save.best[key] = { score: r.total, rank: r.rank };
      writeSave(this.save);
    }
    this.lastResult = r;
    this.setScreen('result');
    this.stopCount = renderResult(r, this.save.settings.difficulty, newRecord, () => this.sfx.ui('select'));
  }

  lastResult: MissionResult | null = null;

  // ───────────── 毎フレーム ─────────────

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const t0 = performance.now();
    const dtReal = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;

    if (this.world && this.view && this.portraitBlock) {
      this.view.render(1, 0);
    } else if (this.world && this.view && (this.screen === 'mission' || this.screen === 'result')) {
      this.updateMission(dtReal);
    } else if (this.world && this.view && this.screen === 'pause') {
      this.view.render(1, 0);
    } else {
      this.hangarView.render(dtReal);
    }
    this.frameMs = this.frameMs * 0.9 + (performance.now() - t0) * 0.1;
  };

  private updateMission(dtReal: number): void {
    const world = this.world!;
    const view = this.view!;

    // ボス撃破のスローモーション
    if (this.slowmo > 0) {
      this.slowmo -= dtReal;
      // 最後の 0.5 秒で元の速さへ戻す
      this.loop.timeScale = this.slowmo > 0.5 ? 0.35 : this.slowmo > 0 ? 0.35 + 0.65 * (1 - this.slowmo / 0.5) : 1;
    }
    const { steps, alpha } = this.loop.advance(dtReal);
    for (let i = 0; i < steps; i++) {
      const input = this.bot ? this.bot.think(world, STEP) : this.input.sample();
      world.step(input, STEP);
      this.input.consumeEdges();
    }
    const dt = dtReal * this.loop.lastScale;
    view.render(alpha, dt);
    this.hud.update(world, dtReal);
    this.overlay.draw(world, view, this.input, dtReal);

    if (this.resultTimer > 0 && this.screen === 'mission') {
      this.resultTimer -= dtReal;
      if (this.resultTimer <= 0) this.finishMission();
    }
  }
}
