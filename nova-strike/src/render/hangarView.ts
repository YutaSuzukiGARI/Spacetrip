import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { getFrame } from '../data/frames';
import { MISSION_1 } from '../data/missions';
import type { Loadout } from '../data/types';
import { buildPlayerShip, setEngineThrottle, type PlayerModel } from './models/playerShips';
import { disposeObject } from './models/kit';
import { PostFx } from './post';
import { Sky } from './sky';

/** ハンガー（格納庫）：選んだ戦艦を木星と星雲の前でくるくる回して見せる */
export class HangarView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.5, 5000);
  private sky: Sky;
  private post: PostFx;
  private model: PlayerModel | null = null;
  private ring: Mesh;
  private yaw = 0.7;
  private pitch = 0.18;
  private dist = 70;
  private autoSpin = true;
  private time = 0;
  private boost = 0;
  private pixelRatio = 1;

  constructor(renderer: WebGLRenderer) {
    this.sky = new Sky(MISSION_1.stage);
    this.scene.environment = this.sky.makeEnvironment(renderer);
    const key = new DirectionalLight(this.sky.sunColor, 3.2);
    key.position.set(30, 40, -20);
    const rim = new DirectionalLight(new Color('#6fb8ff'), 2.2);
    rim.position.set(-40, 10, 40);
    this.scene.add(key, rim, new HemisphereLight(new Color('#8a6cff'), new Color('#20182a'), 0.6));
    this.ring = new Mesh(
      new RingGeometry(0.9, 1, 96),
      new MeshBasicMaterial({ color: new Color(0.6, 1.4, 2.4), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.scene.add(this.ring);
    this.post = new PostFx(renderer, this.sky.scene, this.sky.camera, this.scene, this.camera, 0.5);
    this.post.bloom.strength = 0.7;
    this.post.final.uniforms.uVignette.value = 0.5;
  }

  setLoadout(l: Loadout): void {
    if (this.model) {
      this.scene.remove(this.model.root);
      disposeObject(this.model.root);
    }
    this.model = buildPlayerShip(l);
    this.scene.add(this.model.root);
    const f = getFrame(l.frame);
    this.shipLength = f.length;
    this.fitDistance();
    this.ring.scale.setScalar(f.length * 0.75);
    this.ring.position.y = -f.length * 0.18;
    this.boost = 1;
  }

  drag(dx: number, dy: number): void {
    this.autoSpin = false;
    this.yaw -= dx * 0.008;
    this.pitch = Math.max(-0.6, Math.min(0.9, this.pitch + dy * 0.006));
  }

  resize(w: number, h: number, pixelRatio: number): void {
    this.pixelRatio = pixelRatio;
    this.viewW = w;
    this.viewH = h;
    this.camera.aspect = w / h;
    // 縦長の画面では引いて全体を見せる
    this.camera.fov = w / h < 1 ? 55 : 38;
    this.applyViewOffset();
    this.post.setSize(w, h, pixelRatio);
    this.fitDistance();
  }

  /** 戦艦を見せる場所（ハンガーではパネルのあいだ）。null で画面の中央 */
  setStage(rect: { left: number; top: number; width: number; height: number } | null): void {
    this.stage = rect && rect.width > 40 && rect.height > 40 ? { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, w: rect.width, h: rect.height } : null;
    this.applyViewOffset();
    this.fitDistance();
  }

  private applyViewOffset(): void {
    const w = this.viewW;
    const h = this.viewH;
    const cx = this.stage ? this.stage.cx : w / 2;
    const cy = (this.stage ? this.stage.cy : h / 2) + this.offsetY * h;
    // 投影の中心を、ずらしたい場所へ動かす
    this.camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    this.camera.updateProjectionMatrix();
  }

  /** 戦艦の長さが、見せる場所の幅に収まる距離 */
  private fitDistance(): void {
    const c = this.camera;
    const stageW = this.stage ? this.stage.w : this.viewW;
    const stageH = this.stage ? this.stage.h : this.viewH;
    const vt = Math.tan((c.fov * Math.PI) / 360);
    const ht = vt * (this.viewW / this.viewH);
    const fracW = Math.min(1, stageW / this.viewW) * 0.8;
    const fracH = Math.min(1, stageH / this.viewH) * 0.9;
    const L = this.shipLength * 1.05;
    const dW = L / (2 * ht * fracW);
    const dH = (L * 0.6) / (2 * vt * fracH);
    this.dist = Math.max(this.shipLength * 1.6, dW, dH);
  }

  /** 戦艦を表示する画面上の中心（ピクセル）。null なら画面の中央 */
  private stage: { cx: number; cy: number; w: number; h: number } | null = null;
  private viewW = 1;
  private viewH = 1;
  private shipLength = 20;
  /** 上下の位置（タイトル画面ではロゴの下に置く。画面の高さに対する割合） */
  offsetY = 0;
  /** 足もとの光の輪を見せるか */
  private lastOffsetY = 0;
  set showRing(v: boolean) {
    this.ring.visible = v;
  }

  render(dt: number): void {
    this.time += dt;
    if (this.autoSpin) this.yaw += dt * 0.25;
    this.boost = Math.max(0, this.boost - dt * 0.8);
    if (this.model) {
      this.model.body.position.y = Math.sin(this.time * 1.2) * 0.4;
      this.model.body.rotation.z = Math.sin(this.time * 0.8) * 0.05;
      setEngineThrottle(this.model, 0.5 + Math.sin(this.time * 3) * 0.1, this.boost, this.time);
    }
    const c = this.camera;
    const target = new Vector3(0, 0, 0);
    c.position.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)).multiplyScalar(this.dist);
    c.lookAt(target);
    if (this.lastOffsetY !== this.offsetY) {
      this.lastOffsetY = this.offsetY;
      this.applyViewOffset();
    }
    (this.ring.material as MeshBasicMaterial).opacity = 0.35 + Math.sin(this.time * 2) * 0.1;
    this.sky.sync(c, this.pixelRatio);
    this.post.render(dt);
  }
}
