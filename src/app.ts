import { MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Timer, Vector3, WebGLRenderer } from 'three';
import { BODIES, GRAND_TOUR, getBody, type BodyDef } from './data/bodies';
import { chooseFrameBody, nearestBody } from './sim/frames';
import { computePositions } from './sim/orbits';
import { SPEED_LEVELS, TIME_SCALES } from './sim/settings';
import {
  arrivalDirection,
  planSegments,
  smoothstep,
  warpDuration,
  warpPosition,
  type WarpSegments,
} from './sim/warp';
import { SolarSystemView } from './scene/solarSystem';
import { createStarfield } from './scene/starfield';
import { TextureFactory } from './scene/textures';
import { WarpStreaks } from './scene/warpEffect';
import { Explorer } from './explore/explorer';
import type { ExploreMode } from './explore/content';
import { Hud } from './ui/hud';
import { Input } from './ui/input';
import { Labels } from './ui/labels';

export type Mode = 'orbit' | 'free' | 'warp';

const UP = new Vector3(0, 1, 0);
const BASE_FOV = 60;
const TOUR_PAUSE_S = 7;

interface WarpState {
  target: BodyDef;
  departure: BodyDef;
  seg: WarpSegments;
  r0: number;
  d0: number;
  d1: number;
  departureDir: Vector3;
  startDir: Vector3;
  arrivalDir: Vector3;
  duration: number;
  elapsed: number;
  q0: Quaternion;
}

interface OrbitState {
  target: BodyDef;
  dist: number;
  yaw: number;
  pitch: number;
}

export class App {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private timer = new Timer();
  private textures: TextureFactory;
  private view: SolarSystemView;
  private streaks = new WarpStreaks();
  private labels: Labels;
  private hud: Hud;
  private input: Input;
  private explorer: Explorer;

  simTimeMs = Date.now();
  timeScaleIndex = 2;
  paused = false;

  readonly positions = new Map<string, Vector3>();
  readonly ship = new Vector3();
  readonly shipQuat = new Quaternion();

  mode: Mode = 'orbit';
  selectedId: string | null = 'earth';
  speedLevel = 5;
  autoBrake = true;
  private orbit: OrbitState;
  private warp: WarpState | null = null;
  private freeFrame: BodyDef = getBody('earth');
  private freeOffset = new Vector3();
  private freeVelocity = new Vector3();
  braking = false;

  tour: { index: number; waitLeft: number } | null = null;

  /** 計測した速度（基準天体に対する） */
  measuredSpeed = 0;
  private prevRel = new Vector3();
  private prevRefId = '';
  private velocityWorld = new Vector3();

  private tmpM = new Matrix4();
  private tmpQ = new Quaternion();
  private tmpV = new Vector3();
  private tmpV2 = new Vector3();
  private dragYaw = 0;
  private dragPitch = 0;
  private hudTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 1);

    this.camera = new PerspectiveCamera(BASE_FOV, 1, 0.5, 1e13);
    this.scene.add(this.camera);
    this.camera.add(this.streaks.object);
    this.scene.add(createStarfield());

    this.textures = new TextureFactory(this.renderer.capabilities.getMaxAnisotropy());
    computePositions(this.simTimeMs, this.positions);
    this.view = new SolarSystemView(this.textures, this.simTimeMs);
    this.scene.add(this.view.world);

    this.labels = new Labels(
      document.getElementById('labels')!,
      (id) => this.select(id),
      (id) => this.warpTo(id),
    );
    this.hud = new Hud(this);
    this.hud.setLoading(this.textures.done, this.textures.total);
    this.textures.onProgress = (done, total) => this.hud.setLoading(done, total);
    this.explorer = new Explorer(this.textures);
    this.hud.onExplore = (id, mode) => this.openExplore(id, mode);
    this.hud.onBlackHole = () => {
      if (this.mode === 'warp') this.cancelWarp();
      this.explorer.openBlackHole();
    };

    const earth = getBody('earth');
    this.orbit = { target: earth, dist: earth.radiusKm * 3.4, yaw: 0, pitch: 0.18 };
    this.aimOrbitAtSun(this.orbit);

    this.input = new Input(canvas, {
      onKey: (code, ev) => this.handleKey(code, ev),
      onDrag: (dx, dy) => this.handleDrag(dx, dy),
      onZoom: (f) => this.handleZoom(f),
      onUserActivity: () => {},
    });

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  start(): void {
    this.timer.connect(document);
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ───────────────────────── 操作 ─────────────────────────

  /** 「おりてみる」などの体験画面を開く。開いている間は宇宙の描画を止める */
  openExplore(id: string, mode: ExploreMode): void {
    if (this.mode === 'warp') return;
    this.explorer.open(id, mode);
  }

  get exploring(): boolean {
    return this.explorer.isOpen;
  }

  select(id: string): void {
    this.selectedId = id;
    this.hud.showInfo(getBody(id));
  }

  /** 目的地へワープ開始 */
  warpTo(id: string, fromTour = false): void {
    if (!fromTour) this.tour = null;
    const target = getBody(id);
    const T = this.positions.get(id)!;
    const departure = chooseFrameBody(this.ship, this.positions);
    const B = this.positions.get(departure.id)!;
    const d1 = target.radiusKm * target.viewDistance;
    const d0 = Math.max(this.ship.distanceTo(T), target.radiusKm * 1.05);
    const r0 = this.ship.distanceTo(B);
    const half = B.distanceTo(T) / 2;
    const seg = departure.id === id ? planSegments(1, 0, 1) : planSegments(r0, half, d1);

    const startDir = this.ship.clone().sub(T).normalize();
    const departureDir = r0 > 0 ? this.ship.clone().sub(B).normalize() : startDir.clone();
    const fromTarget = seg.direct ? startDir.clone() : B.clone().sub(T).normalize();
    const sunDir = target.kind === 'star' ? null : this.positions.get('sun')!.clone().sub(T).normalize();

    this.warp = {
      target,
      departure,
      seg,
      r0,
      d0,
      d1,
      departureDir,
      startDir,
      arrivalDir: arrivalDirection(fromTarget, sunDir),
      duration: warpDuration(d0, d1),
      elapsed: 0,
      q0: this.shipQuat.clone(),
    };
    this.mode = 'warp';
    this.selectedId = id;
    this.hud.showInfo(target, true);
  }

  cancelWarp(): void {
    if (this.mode !== 'warp') return;
    this.warp = null;
    this.enterFree();
  }

  startTour(): void {
    this.tour = { index: 0, waitLeft: 0 };
    this.warpTo(GRAND_TOUR[0], true);
  }

  stopTour(): void {
    this.tour = null;
  }

  /** 自由飛行中にその場で止まる */
  stopShip(): void {
    this.freeVelocity.set(0, 0, 0);
  }

  enterFree(): void {
    if (this.mode !== 'free') {
      // 操縦ボタンが隠れないよう、情報カードは閉じる（名前を押すとまた開ける）
      this.hud.hideInfo();
      this.hud.toast('🕹️ ▲ボタン（または W キー）で すすむよ。ドラッグで むきを かえよう');
    }
    this.mode = 'free';
    this.freeFrame = chooseFrameBody(this.ship, this.positions);
    this.freeOffset.copy(this.ship).sub(this.positions.get(this.freeFrame.id)!);
    this.freeVelocity.set(0, 0, 0);
  }

  enterOrbit(target: BodyDef): void {
    const T = this.positions.get(target.id)!;
    const rel = this.tmpV.copy(this.ship).sub(T);
    const dist = Math.max(rel.length(), target.radiusKm * 1.2);
    rel.normalize();
    this.orbit = {
      target,
      dist,
      yaw: Math.atan2(rel.x, rel.z),
      pitch: Math.asin(MathUtils.clamp(rel.y, -1, 1)),
    };
    this.orbit.pitch = MathUtils.clamp(this.orbit.pitch, -1.48, 1.48);
    this.mode = 'orbit';
    this.selectedId = target.id;
    this.measuredSpeed = 0;
    this.prevRefId = '';
  }

  toggleMode(): void {
    this.tour = null;
    if (this.mode === 'warp') this.cancelWarp();
    else if (this.mode === 'orbit') this.enterFree();
    else this.enterOrbit(getBody(this.selectedId ?? chooseFrameBody(this.ship, this.positions).id));
  }

  setTouchForward(v: number): void {
    this.input.touchForward = v;
    if (v !== 0 && this.mode === 'orbit') {
      this.tour = null;
      this.enterFree();
    }
  }

  setSpeedLevel(level: number): void {
    this.speedLevel = MathUtils.clamp(Math.round(level), 0, SPEED_LEVELS.length - 1);
  }

  changeTimeScale(delta: number): void {
    this.timeScaleIndex = MathUtils.clamp(this.timeScaleIndex + delta, 0, TIME_SCALES.length - 1);
    this.paused = false;
  }

  resetTime(): void {
    this.simTimeMs = Date.now();
    this.timeScaleIndex = 0;
    this.paused = false;
  }

  setOrbitsVisible(v: boolean): void {
    this.view.orbitsVisible = v;
  }

  get orbitsVisible(): boolean {
    return this.view.orbitsVisible;
  }

  setLabelsVisible(v: boolean): void {
    this.labels.visible = v;
  }

  get labelsVisible(): boolean {
    return this.labels.visible;
  }

  get warpInfo(): { target: BodyDef; remaining: number; distance: number } | null {
    if (!this.warp) return null;
    const T = this.positions.get(this.warp.target.id)!;
    return {
      target: this.warp.target,
      remaining: Math.max(0, this.warp.duration - this.warp.elapsed),
      distance: this.ship.distanceTo(T) - this.warp.target.radiusKm,
    };
  }

  get orbitTarget(): BodyDef {
    return this.orbit.target;
  }

  get frameBody(): BodyDef {
    return this.mode === 'free' ? this.freeFrame : this.mode === 'warp' ? this.warp!.target : this.orbit.target;
  }

  /** 現在地からワープした場合の所要時間 */
  estimateWarp(id: string): number {
    const target = getBody(id);
    const T = this.positions.get(id)!;
    return warpDuration(this.ship.distanceTo(T), target.radiusKm * target.viewDistance);
  }

  private handleKey(code: string, ev: KeyboardEvent): void {
    if (this.explorer.isOpen) return;
    const digit = /^Digit(\d)$/.exec(code) ?? /^Numpad(\d)$/.exec(code);
    if (digit) {
      const body = BODIES.find((b) => b.key === digit[1]);
      if (body) this.warpTo(body.id);
      return;
    }
    switch (code) {
      case 'Space':
      case 'Escape':
        if (this.hud.closeOverlays()) return;
        this.tour = null;
        if (this.mode === 'warp') this.cancelWarp();
        else if (this.mode === 'free') this.freeVelocity.set(0, 0, 0);
        return;
      case 'Enter':
        if (this.selectedId && this.mode !== 'warp') this.warpTo(this.selectedId);
        return;
      case 'KeyO':
        this.toggleMode();
        return;
      case 'KeyH':
      case 'Slash':
        this.hud.toggleHelp();
        return;
      case 'KeyL':
        this.setLabelsVisible(!this.labelsVisible);
        this.hud.refreshToggles();
        return;
      case 'KeyK':
        this.setOrbitsVisible(!this.orbitsVisible);
        this.hud.refreshToggles();
        return;
      case 'KeyT':
        if (this.tour) this.stopTour();
        else this.startTour();
        return;
      case 'Equal':
      case 'NumpadAdd':
      case 'BracketRight':
        this.setSpeedLevel(this.speedLevel + 1);
        return;
      case 'Minus':
      case 'NumpadSubtract':
      case 'BracketLeft':
        this.setSpeedLevel(this.speedLevel - 1);
        return;
      case 'Period':
        this.changeTimeScale(1);
        return;
      case 'Comma':
        this.changeTimeScale(-1);
        return;
      case 'KeyP':
        this.paused = !this.paused;
        return;
    }
    // 移動キーで自由飛行へ切り替え
    if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'ArrowUp', 'ArrowDown'].includes(code) && !ev.shiftKey) {
      this.tour = null;
      if (this.mode === 'orbit') this.enterFree();
    }
  }

  private handleDrag(dx: number, dy: number): void {
    if (this.tour && this.mode === 'orbit') this.tour = null;
    this.dragYaw += dx;
    this.dragPitch += dy;
  }

  private handleZoom(factor: number): void {
    if (this.mode === 'orbit') {
      const r = this.orbit.target.radiusKm;
      // 小さな小惑星では、カメラの手前の描かない範囲（0.5 km）にめりこまないように
      this.orbit.dist = MathUtils.clamp(this.orbit.dist * factor, Math.max(r * 1.08, r + 1.2), r * 50_000);
    } else if (this.mode === 'free') {
      if (factor < 0.98) this.setSpeedLevel(this.speedLevel + 1);
      else if (factor > 1.02) this.setSpeedLevel(this.speedLevel - 1);
    }
  }

  private aimOrbitAtSun(o: OrbitState): void {
    const T = this.positions.get(o.target.id)!;
    const sun = this.positions.get('sun')!;
    const d = this.tmpV.copy(sun).sub(T).normalize();
    // 少しだけ横にずらして、昼と夜の境目も見えるようにする
    o.yaw = Math.atan2(d.x, d.z) + 0.75;
  }

  // ───────────────────────── 更新 ─────────────────────────

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame(timestamp: number): void {
    this.timer.update(timestamp);
    const dt = Math.min(0.1, this.timer.getDelta());
    // 体験画面を見ている間は、宇宙の時間も描画も止めておく（ツアーも待つ）
    if (this.explorer.isOpen) return;
    if (!this.paused) this.simTimeMs += dt * 1000 * TIME_SCALES[this.timeScaleIndex][0];
    computePositions(this.simTimeMs, this.positions);

    if (this.mode === 'warp') this.updateWarp(dt);
    else if (this.mode === 'orbit') this.updateOrbit(dt);
    else this.updateFree(dt);
    this.dragYaw = 0;
    this.dragPitch = 0;

    this.updateTour(dt);
    this.measureSpeed(dt);

    // カメラは常に原点（浮動原点）。世界の方を動かす
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.copy(this.shipQuat);
    const fov = BASE_FOV + 14 * this.streaks.intensity;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    this.view.update(this.positions, this.simTimeMs, this.ship, this.camera);
    const vCam = this.tmpV2.copy(this.velocityWorld).applyQuaternion(this.tmpQ.copy(this.shipQuat).invert());
    this.streaks.update(dt, vCam);

    this.renderer.render(this.scene, this.camera);

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.labels.update(this.camera, this.positions, this.ship, this.selectedId, w, h);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.hud.update();
    }
  }

  private lookAt(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
    this.tmpM.lookAt(from, to, UP);
    return out.setFromRotationMatrix(this.tmpM);
  }

  private updateWarp(dt: number): void {
    const w = this.warp!;
    w.elapsed += dt;
    const u = Math.min(1, w.elapsed / w.duration);
    const T = this.positions.get(w.target.id)!;
    const B = this.positions.get(w.departure.id)!;
    warpPosition(
      {
        s: smoothstep(u),
        seg: w.seg,
        departure: B,
        target: T,
        departureDir: w.departureDir,
        r0: w.r0,
        d0: w.d0,
        startDir: w.startDir,
        arrivalDir: w.arrivalDir,
        d1: w.d1,
      },
      this.ship,
    );
    const look = this.lookAt(this.ship, T, this.tmpQ);
    this.shipQuat.copy(w.q0).slerp(look, smoothstep(u / 0.22));
    if (u >= 1) {
      this.warp = null;
      this.enterOrbit(w.target);
      this.hud.arrived(w.target);
      if (this.tour) this.tour.waitLeft = TOUR_PAUSE_S;
    }
  }

  private updateOrbit(dt: number): void {
    const o = this.orbit;
    o.yaw -= this.dragYaw * 0.005;
    o.pitch = MathUtils.clamp(o.pitch + this.dragPitch * 0.005, -1.48, 1.48);
    if (this.tour) o.yaw += dt * 0.07;
    // キーでも回せるように
    if (this.input.isDown('ArrowLeft')) o.yaw -= dt * 0.8;
    if (this.input.isDown('ArrowRight')) o.yaw += dt * 0.8;
    const T = this.positions.get(o.target.id)!;
    const cp = Math.cos(o.pitch);
    this.ship.set(Math.sin(o.yaw) * cp, Math.sin(o.pitch), Math.cos(o.yaw) * cp).multiplyScalar(o.dist).add(T);
    const look = this.lookAt(this.ship, T, this.tmpQ);
    // 自由飛行・ワープから戻ったときの向きの変化をなめらかに
    this.shipQuat.slerp(look, 1 - Math.exp(-dt * 8));
  }

  private updateFree(dt: number): void {
    // 視点
    const look = 0.0035;
    if (this.dragYaw || this.dragPitch) {
      const qy = this.tmpQ.setFromAxisAngle(this.tmpV.set(0, 1, 0), -this.dragYaw * look);
      this.shipQuat.multiply(qy);
      const qp = this.tmpQ.setFromAxisAngle(this.tmpV.set(1, 0, 0), -this.dragPitch * look);
      this.shipQuat.multiply(qp);
    }
    const roll = (this.input.isDown('KeyQ') ? 1 : 0) - (this.input.isDown('KeyE') ? 1 : 0);
    if (roll) this.shipQuat.multiply(this.tmpQ.setFromAxisAngle(this.tmpV.set(0, 0, 1), roll * dt * 1.2));
    const turn = (this.input.isDown('ArrowLeft') ? 1 : 0) - (this.input.isDown('ArrowRight') ? 1 : 0);
    if (turn) this.shipQuat.multiply(this.tmpQ.setFromAxisAngle(this.tmpV.set(0, 1, 0), turn * dt * 0.9));
    this.shipQuat.normalize();

    // 推進
    const fwd =
      (this.input.isDown('KeyW', 'ArrowUp') ? 1 : 0) - (this.input.isDown('KeyS', 'ArrowDown') ? 1 : 0) + this.input.touchForward;
    const side = (this.input.isDown('KeyD') ? 1 : 0) - (this.input.isDown('KeyA') ? 1 : 0);
    const up = (this.input.isDown('KeyR') ? 1 : 0) - (this.input.isDown('KeyF') ? 1 : 0);
    const dir = this.tmpV.set(side, up, -fwd);
    if (dir.lengthSq() > 1) dir.normalize();
    dir.applyQuaternion(this.shipQuat);

    let speed = SPEED_LEVELS[this.speedLevel] * (this.input.isDown('ShiftLeft', 'ShiftRight') ? 10 : 1);
    const near = nearestBody(this.ship, this.positions);
    this.braking = false;
    if (this.autoBrake) {
      const limit = Math.max(2, near.altitude * 1.2);
      if (speed > limit) {
        speed = limit;
        this.braking = dir.lengthSq() > 0;
      }
    }
    const targetV = dir.multiplyScalar(speed);
    this.freeVelocity.lerp(targetV, 1 - Math.exp(-dt * 3.5));
    this.freeOffset.addScaledVector(this.freeVelocity, dt);

    const F = this.positions.get(this.freeFrame.id)!;
    this.ship.copy(F).add(this.freeOffset);

    // 衝突回避
    const P = this.positions.get(near.body.id)!;
    const minDist = near.body.radiusKm * 1.002 + 2;
    const rel = this.tmpV2.copy(this.ship).sub(P);
    if (rel.length() < minDist) {
      rel.setLength(minDist);
      this.ship.copy(P).add(rel);
      const n = rel.normalize();
      const inward = this.freeVelocity.dot(n);
      if (inward < 0) this.freeVelocity.addScaledVector(n, -inward);
      this.freeOffset.copy(this.ship).sub(F);
    }

    // 基準天体の切り替え
    const frame = chooseFrameBody(this.ship, this.positions);
    if (frame.id !== this.freeFrame.id) {
      this.freeFrame = frame;
      this.freeOffset.copy(this.ship).sub(this.positions.get(frame.id)!);
    }
  }

  private updateTour(dt: number): void {
    const t = this.tour;
    if (!t || this.mode !== 'orbit') return;
    t.waitLeft -= dt;
    if (t.waitLeft <= 0) {
      t.index++;
      if (t.index >= GRAND_TOUR.length) {
        this.tour = null;
        this.hud.toast('🎉 {太陽系|たいようけい}ツアー かんりょう！ おつかれさま！');
        return;
      }
      this.warpTo(GRAND_TOUR[t.index], true);
    }
  }

  private measureSpeed(dt: number): void {
    const ref = this.mode === 'warp' ? this.warp!.target : this.mode === 'free' ? this.freeFrame : this.orbit.target;
    const rel = this.tmpV.copy(this.ship).sub(this.positions.get(ref.id)!);
    if (ref.id === this.prevRefId && dt > 0) {
      this.velocityWorld.copy(rel).sub(this.prevRel).divideScalar(dt);
      const v = this.velocityWorld.length();
      this.measuredSpeed += (v - this.measuredSpeed) * (1 - Math.exp(-dt * 8));
    } else {
      this.velocityWorld.set(0, 0, 0);
    }
    this.prevRel.copy(rel);
    this.prevRefId = ref.id;
  }
}
