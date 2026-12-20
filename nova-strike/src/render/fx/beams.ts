import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { Beam } from '../../sim/entities';
import { glowTexture } from '../models/kit';
import type { ParticleSystem } from './particles';

const Y = new Vector3(0, 1, 0);
const _q = new Quaternion();
const _mid = new Vector3();
const _c = new Color();

const beamGeom = new CylinderGeometry(1, 1, 1, 20, 1, true);

function beamMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color() }, uTime: { value: 0 }, uIntensity: { value: 1 }, uLen: { value: 1000 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFres;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFres = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uLen;
      varying vec2 vUv;
      varying float vFres;
      void main() {
        float along = vUv.y * uLen;
        float flow = 0.75 + 0.25 * sin(along * 0.08 - uTime * 60.0) * sin(along * 0.021 + uTime * 13.0);
        float edge = pow(vFres, 1.4);
        float core = pow(vFres, 8.0);
        vec3 c = uColor * edge * flow * 3.0 + vec3(1.0) * core * 4.0;
        float a = edge * uIntensity;
        // 先端に向かって少しだけ弱く
        a *= mix(1.0, 0.55, vUv.y);
        gl_FragColor = vec4(c * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

interface BeamView {
  group: Group;
  outer: Mesh;
  inner: Mesh;
  mat: ShaderMaterial;
  flare: Sprite;
  seen: boolean;
}

/**
 * 極太ビーム（プレイヤーのノヴァ・ビームキャノン、ボスの主砲）と、ボスの主砲の予告線。
 */
export class BeamRenderer {
  readonly group = new Group();
  private views = new Map<number, BeamView>();
  private telegraph: Mesh;
  private chargeGlow: Sprite;
  private time = 0;

  constructor() {
    this.telegraph = new Mesh(
      new CylinderGeometry(1, 1, 1, 8, 1, true),
      new MeshBasicMaterial({ color: new Color(4, 0.3, 0.3), transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false }),
    );
    this.telegraph.visible = false;
    this.chargeGlow = new Sprite(new SpriteMaterial({ map: glowTexture(), color: new Color(6, 0.6, 0.5), blending: AdditiveBlending, depthWrite: false, transparent: true }));
    this.chargeGlow.visible = false;
    this.group.add(this.telegraph, this.chargeGlow);
  }

  update(beams: readonly Beam[], dt: number, sparks: ParticleSystem): void {
    this.time += dt;
    for (const v of this.views.values()) v.seen = false;
    for (const b of beams) {
      let v = this.views.get(b.id);
      if (!v) {
        const mat = beamMaterial();
        mat.uniforms.uColor.value.setHex(b.color);
        const outer = new Mesh(beamGeom, mat);
        const inner = new Mesh(beamGeom, new MeshBasicMaterial({ color: new Color(5, 5, 5), transparent: true, blending: AdditiveBlending, depthWrite: false }));
        const flare = new Sprite(new SpriteMaterial({ map: glowTexture(), color: _c.setHex(b.color).multiplyScalar(5), blending: AdditiveBlending, depthWrite: false, transparent: true }));
        const group = new Group();
        group.add(outer, inner, flare);
        outer.renderOrder = inner.renderOrder = flare.renderOrder = 6;
        this.group.add(group);
        v = { group, outer, inner, mat, flare, seen: true };
        this.views.set(b.id, v);
      }
      v.seen = true;
      const k = b.intensity;
      const w = (b.width / 2) * (0.4 + 0.6 * k) * (1 + Math.sin(this.time * 80) * 0.05);
      _q.setFromUnitVectors(Y, b.dir);
      _mid.copy(b.origin).addScaledVector(b.dir, b.length / 2);
      for (const m of [v.outer, v.inner]) {
        m.position.copy(_mid);
        m.quaternion.copy(_q);
      }
      v.outer.scale.set(w * 1.8, b.length, w * 1.8);
      v.inner.scale.set(w * 0.35, b.length, w * 0.35);
      (v.inner.material as MeshBasicMaterial).opacity = k;
      v.mat.uniforms.uTime.value = this.time;
      v.mat.uniforms.uIntensity.value = k;
      v.mat.uniforms.uLen.value = b.length;
      v.flare.position.copy(b.origin);
      const fs = w * 6 * (0.8 + Math.random() * 0.4);
      v.flare.scale.set(fs, fs, 1);
      // 命中点の火花
      _c.setHex(b.color);
      for (const at of b.impacts) {
        for (let i = 0; i < 3; i++) {
          sparks.spawn({
            x: at.x,
            y: at.y,
            z: at.z,
            vx: (Math.random() - 0.5) * 220,
            vy: (Math.random() - 0.5) * 220,
            vz: (Math.random() - 0.5) * 220,
            life: 0.35,
            size: 2.5 + Math.random() * 3,
            sizeEnd: 0.5,
            r: 3 + _c.r * 3,
            g: 2.5 + _c.g * 3,
            b: 1.5 + _c.b * 3,
            drag: 3,
          });
        }
        sparks.spawn({ x: at.x, y: at.y, z: at.z, life: 0.12, size: w * 5, r: _c.r * 4, g: _c.g * 4, b: _c.b * 4 });
      }
    }
    for (const [id, v] of this.views) {
      if (!v.seen) {
        this.group.remove(v.group);
        v.mat.dispose();
        (v.inner.material as MeshBasicMaterial).dispose();
        (v.flare.material as SpriteMaterial).dispose();
        this.views.delete(id);
      }
    }
  }

  /** ボスの主砲の予告線（progress 0〜1） */
  setTelegraph(active: boolean, origin?: Vector3, dir?: Vector3, progress = 0): void {
    this.telegraph.visible = active;
    this.chargeGlow.visible = active;
    if (!active || !origin || !dir) return;
    const len = 4200;
    _q.setFromUnitVectors(Y, dir);
    this.telegraph.quaternion.copy(_q);
    this.telegraph.position.copy(origin).addScaledVector(dir, len / 2);
    const blink = 0.5 + 0.5 * Math.sin(this.time * (10 + progress * 30));
    const w = 1.2 + progress * 2.5;
    this.telegraph.scale.set(w, len, w);
    (this.telegraph.material as MeshBasicMaterial).opacity = 0.25 + 0.6 * blink * (0.4 + progress * 0.6);
    this.chargeGlow.position.copy(origin).addScaledVector(dir, 140);
    const s = 40 + progress * 160 + blink * 20;
    this.chargeGlow.scale.set(s, s, 1);
  }
}
