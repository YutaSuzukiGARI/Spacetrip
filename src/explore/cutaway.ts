import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import type { BodyDef } from '../data/bodies';
import type { TextureFactory } from '../scene/textures';
import type { Inside } from './content';

/** 断面（層の同心円）のテクスチャ */
function layerTexture(inside: Inside): CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const R = size / 2;
  for (const layer of inside.layers) {
    const r = layer.outer * R;
    const col = new Color(layer.color);
    const light = col.clone().lerp(new Color('#ffffff'), 0.25).getStyle();
    const dark = col.clone().lerp(new Color('#000000'), 0.15).getStyle();
    const g = ctx.createRadialGradient(R, R, r * 0.6, R, R, r);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(R, R, r, 0, Math.PI * 2);
    ctx.fill();
    if (layer.glow) {
      const gl = ctx.createRadialGradient(R, R, 0, R, R, r);
      gl.addColorStop(0, 'rgba(255,255,230,0.95)');
      gl.addColorStop(1, 'rgba(255,255,230,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(R, R, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(R, R, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * 星を 4 分の 1 だけ切り取って、中の層を見せる 3D 模型。
 * 地中には入らず、外から断面をながめる。
 */
export class Cutaway {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(35, 1, 0.1, 100);
  private model = new Group();
  private running = false;
  private yaw = 0;
  private pitch = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private last = 0;
  private idle = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private textures: TextureFactory,
  ) {
    this.camera.position.set(-3.3, 1.8, 3.3);
    this.camera.lookAt(0, -0.05, 0);
    this.scene.add(this.model);
    this.scene.add(new AmbientLight(0xffffff, 1.1));
    const sun = new DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 2, 4);
    this.scene.add(sun);

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (e.clientX - this.lastX) * 0.008;
      this.pitch = Math.max(-0.6, Math.min(0.6, this.pitch + (e.clientY - this.lastY) * 0.006));
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.idle = 0;
    });
    const end = () => (this.dragging = false);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  private ensureRenderer(): WebGLRenderer {
    if (!this.renderer) {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    }
    return this.renderer;
  }

  show(body: BodyDef, inside: Inside): void {
    for (const child of [...this.model.children]) {
      this.model.remove(child);
      if (child instanceof Mesh) {
        child.geometry.dispose();
        const mat = child.material as MeshStandardMaterial | MeshBasicMaterial;
        if (mat.map && mat.map instanceof CanvasTexture) mat.map.dispose();
        mat.dispose();
      }
    }

    // 外側の殻（4 分の 3 だけ）
    const shellMat =
      body.kind === 'star'
        ? new MeshBasicMaterial({ color: new Color('#ffb040') })
        : new MeshStandardMaterial({ color: new Color(body.color), roughness: 1 });
    const shell = new Mesh(new SphereGeometry(1, 96, 64, Math.PI / 2, Math.PI * 1.5), shellMat);
    this.model.add(shell);
    this.textures.get(body.texture).then((t) => {
      shellMat.map = t;
      shellMat.color.set(0xffffff);
      shellMat.needsUpdate = true;
    });

    // 切り口：2 枚の半円に、層の同心円を貼る
    const tex = layerTexture(inside);
    const faceMat = new MeshBasicMaterial({ map: tex, side: DoubleSide });
    const faceA = new Mesh(new CircleGeometry(1, 128, Math.PI / 2, Math.PI), faceMat);
    const faceB = new Mesh(new CircleGeometry(1, 128, -Math.PI / 2, Math.PI), faceMat.clone());
    faceB.rotation.y = -Math.PI / 2;
    this.model.add(faceA, faceB);

    // 自転でつぶれた形（木星・土星）
    const flat = body.shape ? body.shape[1] / body.shape[0] : 1;
    const hasRings = !!body.rings;
    const k = hasRings ? 0.52 : 1;
    this.model.scale.set(k, k * flat, k);

    if (body.rings) {
      // 環の内側・外側の半径は実際の比率（赤道半径 = 1）
      const re = body.shape ? body.shape[0] : body.radiusKm;
      const inner = body.rings.innerKm / re;
      const outer = body.rings.outerKm / re;
      const geo = new RingGeometry(inner, outer, 256, 2);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - inner) / (outer - inner), 0.5);
      }
      geo.rotateX(-Math.PI / 2);
      const ringMat = new MeshBasicMaterial({ transparent: true, side: DoubleSide, depthWrite: false, opacity: 0 });
      const ring = new Mesh(geo, ringMat);
      // 模型全体の縦つぶれを打ち消して、環は平らなまま
      ring.scale.set(1, 1 / flat, 1);
      this.model.add(ring);
      this.textures.get(body.rings.texture).then((t) => {
        ringMat.map = t;
        ringMat.opacity = 1;
        ringMat.needsUpdate = true;
      });
    }

    this.model.rotation.x = 0;
    this.yaw = 0;
    this.pitch = 0;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.idle += dt;
      this.render(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
  }

  private render(dt: number): void {
    const r = this.ensureRenderer();
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const pr = r.getPixelRatio();
    if (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(h * pr)) {
      r.setSize(w, h, false);
      this.camera.aspect = w / h;
      // 縦長の画面でも星が収まるように
      this.camera.fov = w / h < 1 ? 35 / Math.max(0.55, w / h) : 35;
      this.camera.updateProjectionMatrix();
    }
    // 触っていないときは、ゆっくり左右にゆれて立体感を見せる
    if (this.idle > 2) this.yaw += (Math.sin(this.idle * 0.4) * 0.35 - this.yaw) * (1 - Math.exp(-dt * 0.8));
    this.model.rotation.set(this.pitch, this.yaw, 0);
    r.render(this.scene, this.camera);
  }
}
