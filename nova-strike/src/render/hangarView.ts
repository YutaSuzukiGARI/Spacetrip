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
      this.model.root.traverse((o) => (o as Mesh).geometry?.dispose());
    }
    this.model = buildPlayerShip(l);
    this.scene.add(this.model.root);
    const f = getFrame(l.frame);
    this.dist = f.length * 2.3 + 14;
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
    this.camera.aspect = w / h;
    // 縦長の画面では引いて全体を見せる
    this.camera.fov = w / h < 1 ? 55 : 38;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, pixelRatio);
  }

  /** 画面の中で戦艦を表示する位置（横長ではやや右寄り） */
  offsetX = 0;
  /** 上下の位置（タイトル画面ではロゴの下に置く） */
  offsetY = 0;
  /** 足もとの光の輪を見せるか */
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
    if (this.offsetX) c.translateX(-this.offsetX * this.dist * 0.35);
    if (this.offsetY) c.translateY(this.offsetY * this.dist * 0.35);
    (this.ring.material as MeshBasicMaterial).opacity = 0.35 + Math.sin(this.time * 2) * 0.1;
    this.sky.sync(c, this.pixelRatio);
    this.post.render(dt);
  }
}
