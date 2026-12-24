/**
 * 降下体験の主人公：アプリ独自のデザインの宇宙飛行士（白い宇宙服＋オレンジのライン＋金色のバイザー）。
 * 単位は km（身長 1.8 m = 0.0018 km）。原点は腰。
 *
 * ポーズ
 * - dive：うつぶせで手足を広げたスカイダイビング
 * - hang：パラシュートにぶら下がる
 * - stand：地面に立って両手を広げる
 * - fly：タイタンで つばさを はばたいて とぶ
 * - pov：じぶんの目で 見るとき。足を下にして まっすぐ おちる（足と くつだけ 見える）
 */
import {
  AdditiveBlending,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  MeshStandardMaterial,
  SphereGeometry,
  BoxGeometry,
  DoubleSide,
  Shape,
  ShapeGeometry,
} from 'three';

const M = 0.001; // 1 m を km で

interface Limb {
  upper: Group;
  lower: Group;
}

interface Pose {
  body: number; // 体の前後の傾き（-π/2 でうつぶせ）
  shoulder: number; // 腕を横に上げる角度
  shoulderFwd: number;
  elbow: number;
  hip: number; // 脚を開く角度
  hipFwd: number;
  knee: number;
}

export type AstroState = 'dive' | 'hang' | 'stand' | 'walk' | 'air' | 'fly' | 'pov';

const POSES: Record<AstroState, Pose> = {
  dive: { body: Math.PI / 2 - 0.12, shoulder: 1.75, shoulderFwd: 0.35, elbow: 0.75, hip: 0.32, hipFwd: -0.15, knee: 0.9 },
  hang: { body: 0.05, shoulder: 2.75, shoulderFwd: 0.1, elbow: 0.35, hip: 0.06, hipFwd: 0.15, knee: 0.25 },
  stand: { body: 0, shoulder: 1.3, shoulderFwd: -0.1, elbow: 0.12, hip: 0.07, hipFwd: 0, knee: 0.04 },
  walk: { body: 0.08, shoulder: 0.25, shoulderFwd: 0, elbow: 0.35, hip: 0.05, hipFwd: 0, knee: 0.15 },
  air: { body: 0.05, shoulder: 2.3, shoulderFwd: 0.2, elbow: 0.3, hip: 0.12, hipFwd: 0.5, knee: 1.0 },
  // 体を前にたおし、腕を広げて つばさを ほぼ水平に
  fly: { body: 1.2, shoulder: 1.5, shoulderFwd: 0.1, elbow: 0.08, hip: 0.25, hipFwd: -0.25, knee: 0.25 },
  // 足を下にして、すこし ひらいて おちる
  pov: { body: 0, shoulder: 1.4, shoulderFwd: 0.2, elbow: 0.4, hip: 0.16, hipFwd: 0.38, knee: 0.12 },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class Astronaut {
  readonly root = new Group();
  private body = new Group();
  private arms: [Limb, Limb];
  private legs: [Limb, Limb];
  private suit: MeshStandardMaterial;
  private chute = new Group();
  private flame: Mesh;
  /** タイタン用のつばさ（腕につける） */
  private wings: Mesh[] = [];
  private pose: Pose = { ...POSES.dive };
  /** じぶんの目で 見るときに かくす 上半身（ヘルメット・胴体・うで） */
  private upperBody: Object3D[] = [];
  private chuteOpen = 0;
  private jet = 0;

  constructor() {
    this.suit = new MeshStandardMaterial({ color: new Color('#f1f0ec'), roughness: 0.65, metalness: 0 });
    const joint = new MeshStandardMaterial({ color: new Color('#9aa0a8'), roughness: 0.5, metalness: 0.3 });
    const accent = new MeshStandardMaterial({ color: new Color('#ff8a3d'), roughness: 0.5, emissive: new Color('#ff6a1a'), emissiveIntensity: 0.15 });
    const visor = new MeshStandardMaterial({ color: new Color('#d8a640'), roughness: 0.12, metalness: 1, envMapIntensity: 1 });
    const light = new MeshBasicMaterial({ color: new Color('#7fd4ff') });

    const sole = new MeshStandardMaterial({ color: new Color('#26272b'), roughness: 0.9, metalness: 0 });
    const bootMat = new MeshStandardMaterial({ color: new Color('#6e727a'), roughness: 0.7, metalness: 0.1 });
    const mesh = (geo: BufferGeometry, mat: MeshStandardMaterial | MeshBasicMaterial, x = 0, y = 0, z = 0) => {
      const m = new Mesh(geo, mat);
      m.position.set(x * M, y * M, z * M);
      return m;
    };
    const upper = (o: Object3D) => {
      this.upperBody.push(o);
      return o;
    };

    // 胴体とバックパック（顔は +Z 向き、背中は -Z）
    this.body.add(upper(mesh(new CapsuleGeometry(0.21 * M, 0.42 * M, 6, 12), this.suit, 0, 0.32, 0)));
    this.body.add(upper(mesh(new BoxGeometry(0.44 * M, 0.55 * M, 0.22 * M), this.suit, 0, 0.38, -0.25)));
    this.body.add(upper(mesh(new BoxGeometry(0.46 * M, 0.08 * M, 0.24 * M), accent, 0, 0.6, -0.25)));
    this.body.add(upper(mesh(new CylinderGeometry(0.235 * M, 0.235 * M, 0.06 * M, 16), accent, 0, 0.12, 0)));
    // 胸のライト（アプリの色）
    this.body.add(upper(mesh(new SphereGeometry(0.035 * M, 10, 8), light, 0.09, 0.5, 0.2)));
    // ヘルメットとバイザー
    this.body.add(upper(mesh(new SphereGeometry(0.2 * M, 20, 16), this.suit, 0, 0.84, 0)));
    const vis = new Mesh(new SphereGeometry(0.205 * M, 20, 14, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.38), visor);
    vis.position.set(0, 0.84 * M, 0);
    vis.rotation.y = Math.PI / 2;
    this.body.add(upper(vis));

    const makeLimb = (side: number, top: [number, number, number], r1: number, l1: number, r2: number, l2: number, isLeg: boolean): Limb => {
      const upper = new Group();
      upper.position.set(top[0] * M * side, top[1] * M, top[2] * M);
      const u = mesh(new CapsuleGeometry(r1 * M, l1 * M, 4, 10), this.suit, 0, -(l1 / 2 + r1 * 0.6), 0);
      upper.add(u);
      upper.add(mesh(new SphereGeometry(r1 * 1.08 * M, 10, 8), joint, 0, 0, 0));
      const lower = new Group();
      lower.position.set(0, -(l1 + r1 * 1.1) * M, 0);
      lower.add(mesh(new CapsuleGeometry(r2 * M, l2 * M, 4, 10), this.suit, 0, -(l2 / 2 + r2 * 0.6), 0));
      lower.add(mesh(new CylinderGeometry(r2 * 1.12 * M, r2 * 1.12 * M, 0.05 * M, 12), accent, 0, -0.04, 0));
      if (isLeg) {
        // まるい くつ
        const boot = mesh(new CapsuleGeometry(0.064 * M, 0.14 * M, 4, 10), bootMat, 0, -(l2 + r2 + 0.04), 0.045);
        boot.rotation.x = Math.PI / 2;
        boot.scale.set(1.08, 1, 0.82);
        lower.add(boot);
        // くつぞこ（うすく、まるく）
        const so = mesh(new CapsuleGeometry(0.06 * M, 0.15 * M, 3, 10), sole, 0, -(l2 + r2 + 0.075), 0.045);
        so.rotation.x = Math.PI / 2;
        so.scale.set(1.1, 1, 0.35);
        lower.add(so);
      }
      else lower.add(mesh(new SphereGeometry(r2 * 1.25 * M, 10, 8), joint, 0, -(l2 + r2 * 1.2), 0));
      upper.add(lower);
      this.body.add(upper);
      return { upper, lower };
    };

    this.arms = [
      makeLimb(-1, [0.27, 0.58, 0], 0.075, 0.26, 0.068, 0.24, false),
      makeLimb(1, [0.27, 0.58, 0], 0.075, 0.26, 0.068, 0.24, false),
    ];
    for (const a of this.arms) this.upperBody.push(a.upper);
    this.legs = [
      makeLimb(-1, [0.12, 0.02, 0], 0.095, 0.36, 0.085, 0.34, true),
      makeLimb(1, [0.12, 0.02, 0], 0.095, 0.36, 0.085, 0.34, true),
    ];
    this.root.add(this.body);

    // つばさ：腕から手の先までと、腕と体のあいだに広がる まく（ムササビや コウモリのように）。
    // 腕の座標では、腕が -Y。まくは 体の がわ（右腕は -X、左腕は +X）へ広がる
    const wingMat = new MeshStandardMaterial({ color: new Color('#ff8a3d'), roughness: 0.7, side: DoubleSide, transparent: true, opacity: 0.94 });
    const ribMat = new MeshStandardMaterial({ color: new Color('#f4f2ee'), roughness: 0.6 });
    // [腕にそった位置, 体の がわへの はば]（m）
    const outline: Array<[number, number]> = [
      [0, 0.04], [-0.65, 0.07], [-1.15, 0.03], [-1.65, -0.08], [-1.52, -0.34], [-1.18, -0.56], [-0.72, -0.72], [-0.28, -0.74], [0, -0.5],
    ];
    this.arms.forEach((arm, i) => {
      const s = i === 0 ? -1 : 1;
      const shape = new Shape();
      outline.forEach(([y, w], k) => (k === 0 ? shape.moveTo(s * w * M, y * M) : shape.lineTo(s * w * M, y * M)));
      shape.closePath();
      const wing = new Mesh(new ShapeGeometry(shape), wingMat);
      wing.position.z = -0.03 * M;
      // 白い ほね（羽の すじ）
      for (const [y, w] of [[-1.65, -0.08], [-1.18, -0.56], [-0.6, -0.73]] as const) {
        const len = Math.hypot(y, w);
        const rib = new Mesh(new CylinderGeometry(0.014 * M, 0.02 * M, len * M, 5), ribMat);
        rib.position.set((s * w * M) / 2, (y * M) / 2, 0);
        rib.rotation.z = Math.atan2(-s * w, y) + Math.PI;
        wing.add(rib);
      }
      wing.visible = false;
      arm.upper.add(wing);
      this.wings.push(wing);
    });

    // パラシュート（オレンジと白のしま）
    const canopyMat = new MeshStandardMaterial({ color: new Color('#ff8a3d'), roughness: 0.8, side: DoubleSide, transparent: true });
    const canopyMat2 = new MeshStandardMaterial({ color: new Color('#f4f2ee'), roughness: 0.8, side: DoubleSide, transparent: true });
    const gores = 12;
    const theta = Math.PI * 0.42;
    for (let i = 0; i < gores; i++) {
      const g = new Mesh(
        new SphereGeometry(3.6 * M, 4, 10, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores, 0, theta),
        i % 2 ? canopyMat : canopyMat2,
      );
      g.position.y = 5.2 * M;
      g.scale.y = 0.55;
      this.chute.add(g);
    }
    // ふちから肩へのびるひも
    const rimR = Math.sin(theta) * 3.6;
    const rimY = 5.2 + Math.cos(theta) * 3.6 * 0.55;
    const pts: number[] = [];
    for (let i = 0; i < gores; i++) {
      const a = (i / gores) * Math.PI * 2;
      pts.push(Math.cos(a) * rimR * M, rimY * M, Math.sin(a) * rimR * M, 0, 0.62 * M, -0.2 * M);
    }
    const lines = new LineSegments(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pts, 3)),
      new LineBasicMaterial({ color: new Color('#d8d8d8') }),
    );
    this.chute.add(lines);
    this.chute.visible = false;
    this.root.add(this.chute);

    // ロケットの炎（バックパックの下）
    this.flame = new Mesh(
      new ConeGeometry(0.12 * M, 1.1 * M, 12, 1, true),
      new MeshBasicMaterial({ color: new Color('#ffb060'), transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }),
    );
    this.flame.rotation.x = Math.PI;
    this.flame.position.set(0, -0.35 * M, -0.25 * M);
    this.flame.visible = false;
    this.body.add(this.flame);

    this.root.traverse((o) => {
      o.frustumCulled = false;
    });
  }

  /** 影を落とす部品（体・手足・ヘルメット・つばさ。炎とパラシュートは除く） */
  shadowCasters(): Mesh[] {
    const out: Mesh[] = [];
    this.body.traverse((o) => {
      if (o instanceof Mesh && o !== this.flame) out.push(o);
    });
    return out;
  }

  /** じぶんの目で 見る（上半身を かくして、足と くつだけに する） */
  setFirstPerson(on: boolean): void {
    for (const o of this.upperBody) o.visible = !on;
  }

  /** つばさを つける・はずす */
  setWings(on: boolean): void {
    for (const w of this.wings) w.visible = on;
  }

  /**
   * @param t 時間
   * @param state ポーズ
   * @param stride 歩くときの足の振り（位相 [rad] と大きさ 0–1）
   * @param wind 手足のばたつき 0–1
   * @param heat 宇宙服が熱で光る強さ 0–1
   * @param beat はばたきで腕を上下させる角度 [rad]
   */
  update(
    dt: number,
    t: number,
    state: AstroState,
    chute: boolean,
    jet: boolean,
    wind: number,
    heat: number,
    stride: { phase: number; amount: number } = { phase: 0, amount: 0 },
    beat = 0,
  ): void {
    const target = POSES[state];
    const k = 1 - Math.exp(-dt * 2.5);
    for (const key of Object.keys(target) as Array<keyof Pose>) this.pose[key] = lerp(this.pose[key], target[key], k);
    const p = this.pose;
    const flutter = wind * (state === 'dive' ? 1 : state === 'pov' ? 0.55 : 0.35);
    const w = (f: number, ph: number) => Math.sin(t * f + ph) * flutter;

    this.body.rotation.set(p.body + w(2.3, 0) * 0.05, w(1.1, 1) * 0.08, w(1.7, 2) * 0.06);
    // 歩くときは左右の足と腕を交互にふる
    const swing = (i: number) => Math.sin(stride.phase + (i === 0 ? 0 : Math.PI)) * stride.amount;
    this.arms.forEach((arm, i) => {
      const s = i === 0 ? -1 : 1;
      arm.upper.rotation.set(-p.shoulderFwd + w(7.1, i) * 0.12 + swing(1 - i) * 0.6, 0, s * (p.shoulder + beat + w(5.3, i * 2) * 0.15));
      arm.lower.rotation.set(-p.elbow + w(8.7, i + 3) * 0.12, 0, 0);
    });
    this.legs.forEach((leg, i) => {
      const s = i === 0 ? -1 : 1;
      leg.upper.rotation.set(-p.hipFwd + w(6.3, i + 5) * 0.1 - swing(i) * 0.7, 0, s * (p.hip + w(4.1, i) * 0.08));
      leg.lower.rotation.set(p.knee + w(7.7, i + 7) * 0.12 + Math.max(0, swing(i)) * 0.9, 0, 0);
    });

    // パラシュートはふわっと開く
    this.chuteOpen = lerp(this.chuteOpen, chute ? 1 : 0, 1 - Math.exp(-dt * (chute ? 1.8 : 4)));
    this.chute.visible = this.chuteOpen > 0.02;
    const c = this.chuteOpen;
    this.chute.scale.set(0.15 + 0.85 * c, 0.4 + 0.6 * c, 0.15 + 0.85 * c);
    this.chute.rotation.set(w(0.9, 0) * 0.08, t * 0.1, w(0.7, 1) * 0.08);

    this.jet = lerp(this.jet, jet ? 1 : 0, 1 - Math.exp(-dt * 6));
    this.flame.visible = this.jet > 0.02;
    this.flame.scale.set(1, (0.6 + 0.4 * Math.sin(t * 40) * 0.5 + 0.4) * this.jet, 1);

    // 熱で宇宙服が赤く光る
    this.suit.emissive.setRGB(1, 0.35, 0.08).multiplyScalar(heat * 0.9);
  }
}
