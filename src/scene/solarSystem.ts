import {
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type ShaderMaterial,
} from 'three';
import { BODIES, frameRadiusKm, type BodyDef } from '../data/bodies';
import { bodyOrientation, moonOffset, orbitPath, poleFrame } from '../sim/orbits';
import { ryuguBoulders, ryuguGeometry } from './ryugu';
import { smoothstep } from '../sim/warp';
import { createAtmosphereMaterial, createRingMaterial, createSunMaterial } from './shaders';
import type { TextureFactory } from './textures';


export interface BodyVisual {
  def: BodyDef;
  /** 天体の中心（ワールドグループ内の日心座標） */
  group: Group;
  /** 自転軸の傾き */
  tilt: Group;
  mesh: Mesh;
  clouds?: Mesh;
  atmosphere?: Mesh<SphereGeometry, ShaderMaterial>;
  rings?: Mesh<RingGeometry, ShaderMaterial>;
  orbitLine?: Line<BufferGeometry, LineBasicMaterial>;
  /** 衛星の軌道線は親天体に付いて動く */
  orbitGroup?: Group;
}

function glowTexture(inner: string, outer: string): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.18, outer);
  g.addColorStop(0.45, 'rgba(255,140,40,0.12)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** RingGeometry の UV を半径方向 (u) に貼り直す */
function radialRingGeometry(inner: number, outer: number): RingGeometry {
  const geo = new RingGeometry(inner, outer, 256, 4);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function circlePoints(radius: number, segments: number): Float32Array {
  const arr = new Float32Array((segments + 1) * 3);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    arr[i * 3] = Math.cos(a) * radius;
    arr[i * 3 + 1] = 0;
    arr[i * 3 + 2] = -Math.sin(a) * radius;
  }
  return arr;
}

export class SolarSystemView {
  /** 浮動原点：毎フレーム -船の位置 に置く */
  readonly world = new Group();
  readonly visuals = new Map<string, BodyVisual>();
  private sunGlowNear: Sprite;
  private sunGlowFar: Sprite;
  private sunMaterial: ShaderMaterial;
  private tmp = new Vector3();
  private tmp2 = new Vector3();
  orbitsVisible = true;

  constructor(textures: TextureFactory, timeMs: number) {
    const light = new PointLight(0xffffff, 3.4, 0, 0);
    this.world.add(light);
    this.world.add(new AmbientLight(0xffffff, 0.12));

    this.sunMaterial = createSunMaterial(null);
    this.sunGlowNear = new Sprite(
      new SpriteMaterial({
        map: glowTexture('rgba(255,250,230,1)', 'rgba(255,200,90,0.55)'),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.sunGlowFar = new Sprite(
      new SpriteMaterial({
        map: glowTexture('rgba(255,255,245,1)', 'rgba(255,220,150,0.35)'),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );

    for (const def of BODIES) this.visuals.set(def.id, this.createBody(def, textures, timeMs));
  }

  private createBody(def: BodyDef, textures: TextureFactory, timeMs: number): BodyVisual {
    const group = new Group();
    group.name = def.id;
    // 自転軸の傾きと自転は毎フレーム bodyOrientation で決める
    const tilt = new Group();
    group.add(tilt);

    const big = def.radiusKm > 20_000;
    // リュウグウは まるくない（そろばん玉の形）
    const geo = def.id === 'ryugu' ? ryuguGeometry(160, 80) : new SphereGeometry(def.radiusKm, big ? 160 : 96, big ? 80 : 48);
    let mesh: Mesh;

    if (def.kind === 'star') {
      mesh = new Mesh(geo, this.sunMaterial);
      textures.get(def.texture).then((t) => {
        this.sunMaterial.uniforms.uMap.value = t;
        this.sunMaterial.uniforms.uHasMap.value = 1;
      });
      this.sunGlowNear.scale.setScalar(def.radiusKm * 7);
      group.add(this.sunGlowNear, this.sunGlowFar);
    } else {
      const mat = new MeshStandardMaterial({
        color: new Color(def.color),
        roughness: 1,
        metalness: 0,
      });
      mesh = new Mesh(geo, mat);
      textures.get(def.texture).then((t) => {
        mat.map = t;
        mat.color.set(0xffffff);
        mat.needsUpdate = true;
      });
      if (def.id === 'ryugu') {
        const { rocks, otohime } = ryuguBoulders(300, 0);
        mesh.add(rocks, otohime);
      }
      if (def.roughnessTexture) {
        textures.get(def.roughnessTexture).then((t) => {
          mat.roughnessMap = t;
          mat.needsUpdate = true;
        });
      }
    }
    tilt.add(mesh);
    // 木星・土星などは自転で赤道方向にふくらんでいる
    const shape = def.shape ? [def.shape[0] / def.radiusKm, def.shape[1] / def.radiusKm] : [1, 1];
    mesh.scale.set(shape[0], shape[1], shape[0]);
    if (def.bumpTexture && mesh.material instanceof MeshStandardMaterial) {
      const mat = mesh.material;
      textures.get(def.bumpTexture).then((t) => {
        mat.bumpMap = t;
        mat.bumpScale = 3;
        mat.needsUpdate = true;
      });
    }

    const visual: BodyVisual = { def, group, tilt, mesh };

    if (def.cloudTexture) {
      const cmat = new MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 1, depthWrite: false });
      const clouds = new Mesh(new SphereGeometry(def.radiusKm * 1.006, 128, 64), cmat);
      textures.get(def.cloudTexture).then((t) => {
        cmat.map = t;
        cmat.opacity = 1;
        cmat.needsUpdate = true;
      });
      clouds.scale.copy(mesh.scale);
      tilt.add(clouds);
      visual.clouds = clouds;
    }

    if (def.atmosphere) {
      const amat = createAtmosphereMaterial(def.atmosphere.color, def.atmosphere.strength);
      const atmo = new Mesh(new SphereGeometry(def.radiusKm * def.atmosphere.scale, 96, 48), amat);
      atmo.renderOrder = 2;
      atmo.scale.copy(mesh.scale);
      tilt.add(atmo);
      visual.atmosphere = atmo;
    }

    if (def.rings) {
      const rmat = createRingMaterial(def.rings.opacity);
      rmat.uniforms.uPlanetRadius.value = def.shape ? def.shape[0] : def.radiusKm;
      const rings = new Mesh(radialRingGeometry(def.rings.innerKm, def.rings.outerKm), rmat);
      rings.renderOrder = 1;
      textures.get(def.rings.texture).then((t) => {
        rmat.uniforms.uMap.value = t;
        rmat.uniforms.uOpacity.value = rmat.uniforms.uTargetOpacity.value;
      });
      tilt.add(rings);
      visual.rings = rings;
    }

    if (def.elements) {
      const geo2 = new BufferGeometry();
      geo2.setAttribute('position', new BufferAttribute(orbitPath(def.elements, timeMs, 720), 3));
      const line = new Line(
        geo2,
        new LineBasicMaterial({ color: new Color(def.color), transparent: true, opacity: 0.3, depthWrite: false }),
      );
      line.frustumCulled = false;
      this.world.add(line);
      visual.orbitLine = line;
    } else if (def.moon) {
      // 軌道面の向きは毎フレーム update で合わせる
      const orbitGroup = new Group();
      const geo2 = new BufferGeometry();
      geo2.setAttribute('position', new BufferAttribute(circlePoints(def.moon.radiusKm, 256), 3));
      const line = new Line(
        geo2,
        new LineBasicMaterial({ color: new Color(def.color), transparent: true, opacity: 0.3, depthWrite: false }),
      );
      line.frustumCulled = false;
      orbitGroup.add(line);
      this.world.add(orbitGroup);
      visual.orbitLine = line;
      visual.orbitGroup = orbitGroup;
    }

    this.world.add(group);
    return visual;
  }

  private orbitNormal = new Vector3();
  private up = new Vector3(0, 1, 0);

  /** 衛星の軌道線を、実際の公転面に合わせる */
  private alignMoonOrbit(v: BodyVisual, timeMs: number): void {
    const m = v.def.moon!;
    if (m.equatorial) {
      this.orbitNormal.copy(poleFrame(BODIES.find((b) => b.id === m.parent)!).pole);
    } else {
      const a = moonOffset(v.def, timeMs, this.tmp);
      const b = moonOffset(v.def, timeMs + 3_600_000, this.tmp2);
      this.orbitNormal.crossVectors(a, b).normalize();
    }
    v.orbitGroup!.quaternion.setFromUnitVectors(this.up, this.orbitNormal);
  }

  /** 毎フレームの更新。positions は日心座標 [km] */
  update(positions: ReadonlyMap<string, Vector3>, timeMs: number, ship: Vector3, camera: Camera): void {
    this.world.position.copy(ship).negate();
    const sunPos = positions.get('sun')!;

    for (const v of this.visuals.values()) {
      const p = positions.get(v.def.id)!;
      v.group.position.copy(p);
      bodyOrientation(v.def, timeMs, positions, v.tilt.quaternion);
      if (v.clouds) {
        // 雲は地表より少し速く流れる（240 時間で 1 周追い越す）
        const drift = (timeMs / 3_600_000 / 240) % 1;
        v.clouds.rotation.y = drift * Math.PI * 2;
      }

      if (v.atmosphere) {
        // 太陽方向をビュー空間で渡す
        const dir = this.tmp.copy(sunPos).sub(p).normalize().transformDirection(camera.matrixWorldInverse);
        v.atmosphere.material.uniforms.uSunDirView.value.copy(dir);
      }

      if (v.rings) {
        const u = v.rings.material.uniforms;
        u.uSunView.value.copy(sunPos).sub(ship).applyMatrix4(camera.matrixWorldInverse);
        u.uPlanetView.value.copy(p).sub(ship).applyMatrix4(camera.matrixWorldInverse);
      }

      const shipDist = this.tmp2.copy(ship).sub(p).length();
      if (v.orbitLine) {
        const mat = v.orbitLine.material;
        let fade: number;
        if (v.def.moon) {
          const parent = positions.get(v.def.moon.parent)!;
          v.orbitGroup!.position.copy(parent);
          this.alignMoonOrbit(v, timeMs);
          const d = ship.distanceTo(parent);
          fade = 1 - smoothstep((d / v.def.moon.radiusKm - 8) / 30);
        } else {
          // 惑星に近づくと軌道線の精度不足が目立つので薄くする
          const fr = frameRadiusKm(v.def);
          fade = smoothstep((shipDist / fr - 0.02) / 0.3);
        }
        mat.opacity = (v.def.moon ? 0.28 : 0.3) * fade;
        v.orbitLine.visible = this.orbitsVisible && mat.opacity > 0.01;
      }

      if (v.def.kind === 'star') {
        const far = Math.max(v.def.radiusKm * 14, shipDist * 0.055);
        this.sunGlowFar.scale.setScalar(far);
        (this.sunGlowFar.material as SpriteMaterial).opacity = 0.9;
        (this.sunGlowNear.material as SpriteMaterial).opacity = 1 - smoothstep((shipDist / v.def.radiusKm - 40) / 400) * 0.5;
      }
    }
  }
}
