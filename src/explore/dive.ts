/**
 * 惑星への降下体験（三人称）。
 * 宇宙飛行士を原点に置き、惑星・雲・地面の方を動かす（浮動原点）。単位は km。
 */
import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Line,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Plane,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  CanvasTexture,
  CircleGeometry,
  RepeatWrapping,
  Vector3,
  Vector4,
  WebGLRenderer,
  FogExp2,
} from 'three';
import { getBody } from '../data/bodies';
import { mulberry32, fbm } from '../scene/noise';
import { createAtmosphereMaterial } from '../scene/shaders';
import type { TextureFactory } from '../scene/textures';
import { autoCollapse, toggleOnTap } from '../ui/collapse';
import { ruby } from '../ui/ruby';
import { Astronaut, type AstroState } from './astronaut';
import { DiveAudio } from './diveAudio';
import { atmosphereAt, diveStateAt, envAt, plasmaAt, povLook, type DiveDef, type DiveState } from './dives';
import { SunExtras, sunSurfaceMaterial } from './sunDive';
import { WALK_RADIUS, buildTerrain } from './terrain';
import { buildRyugu } from '../scene/ryugu';
import { planetMaterial, setPlanetMap, setPlanetRoughness, updatePlanetMaterial } from './planetLook';
import { CloudVolume, isVolumetric, type CloudFrame } from './cloudVolume';
import { ShadowMesh } from 'three/examples/jsm/objects/ShadowMesh.js';

const UP = new Vector3(0, 1, 0);
/** 腰の高さ（地面から） [km] */
const PELVIS = 0.00095;
/** ジャンプの初速 [m/s]：地球で約 50 cm とべる強さ */
const JUMP_V = 3.13;
const WALK_SPEED = 1.7;
const EARTH_JUMP = (JUMP_V * JUMP_V) / (2 * 9.81);
/** はばたいて とぶとき（タイタン） */
const FLY_SPEED = 4.5;
const FLAP_TIME = 0.45;
/** これより高いと うまく とべない [m] */
const FLY_CEILING = 70;
/** リュウグウ：岩に つかまりながら すすむ はやさ [m/s] */
const CRAWL_SPEED = 0.8;
/** リュウグウ：「そーっと ジャンプ」の はやさ [m/s]（地球なら 0.3 mm しか とべない） */
const SOFT_JUMP_V = 0.08;
/** リュウグウ：うちゅうへ とびだしたあと、ロケットで もどってくるまでの時間 [秒] */
const RETURN_TIME = 7;
/** リュウグウ：ここまで はなれたら ロケットで もどる [m] */
const ESCAPE_TURN = 1500;

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function fmt(n: number, digits = 0): string {
  return n.toLocaleString('ja-JP', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

// ───────────────────────── 表示用の文字 ─────────────────────────

/** 大きな数を「万」「億」で（例：6100000 → 610{万|まん}） */
export function jpNum(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  const g = (v: number) => v.toLocaleString('ja-JP', { maximumFractionDigits: v < 10 ? 1 : 0, useGrouping: false });
  if (a >= 1e8) return `${sign}${g(a / 1e8)}{億|おく}`;
  if (a >= 1e4) return `${sign}${g(a / 1e4)}{万|まん}`;
  return `${sign}${fmt(a, a < 10 ? 1 : 0)}`;
}

export function temperatureText(celsius: number): string {
  if (Number.isNaN(celsius)) return '—';
  return Math.abs(celsius) >= 1e4 ? `${jpNum(celsius)}℃` : `${fmt(celsius)}℃`;
}

export function altitudeText(def: DiveDef, alt: number, landed: boolean): string {
  if (def.datum === 'star') {
    if (alt >= 0) return `{表面|ひょうめん}まで ${jpNum(alt)} km`;
    return `{中心|ちゅうしん}まで ${jpNum(Math.max(0, def.radiusKm + alt))} km`;
  }
  if (def.datum === 'ground') {
    if (landed || alt < 0.0012) return '{着陸|ちゃくりく}！';
    if (alt < 1) return `{地面|じめん}まで ${fmt(alt * 1000)} m`;
    return `{地面|じめん}まで ${fmt(alt, alt < 10 ? 1 : 0)} km`;
  }
  const a = Math.abs(alt);
  const v = `${fmt(a, a < 10 ? 1 : 0)} km`;
  return alt >= 0 ? `{雲|くも}の {上|うえ} ${v}` : `{雲|くも}の {下|した} ${v}`;
}

export function pressureText(bar: number): { main: string; sub: string } {
  if (bar < 1e-4) return { main: 'ほぼ 0', sub: 'うちゅうと おなじ' };
  const main = bar < 0.01 ? bar.toPrecision(2) : bar < 10 ? fmt(bar, 2) : bar >= 1e4 ? jpNum(bar) : fmt(bar);
  let sub: string;
  if (bar >= 1e4) sub = `{地球|ちきゅう}の ${jpNum(bar)}{倍|ばい}`;
  else if (bar >= 1.5) sub = `{地球|ちきゅう}の ${fmt(bar)}{倍|ばい}`;
  else if (bar > 0.67) sub = '{地球|ちきゅう}と おなじくらい';
  else sub = `{地球|ちきゅう}の ${fmt(1 / bar)}ぶんの1`;
  return { main: `${main} {気圧|きあつ}`, sub };
}

export function speedText(kms: number): string {
  if (kms <= 0) return 'とまっている';
  // とても ゆっくり（リュウグウへの 着陸）は 秒速 ○ cm
  if (kms < 0.001) return `{秒速|びょうそく} ${fmt(kms * 100_000)} cm`;
  if (kms >= 1) return `{秒速|びょうそく} ${fmt(kms, kms < 10 ? 1 : 0)} km`;
  return `{時速|じそく} ${fmt(kms * 3600)} km`;
}

/** 動画のような まんなかの数字：「雲まで 6,000 km」 */
export function countText(def: DiveDef, alt: number): string {
  const dist = (km: number) => {
    const a = Math.max(0, km);
    if (a >= 100_000) return `${jpNum(a)} km`;
    if (a >= 10) return `${fmt(a)} km`;
    if (a >= 1) return `${fmt(a, 1)} km`;
    const m = a * 1000;
    return `${fmt(m, m < 10 ? 1 : 0)} m`;
  };
  if (def.datum === 'ground') return `{地面|じめん}まで ${dist(alt - PELVIS)}`;
  const name = def.datum === 'star' ? '{表面|ひょうめん}' : '{雲|くも}';
  return alt >= 0 ? `${name}まで ${dist(alt)}` : `${name}の {下|した} ${dist(-alt)}`;
}

/** 時速（動画のように km/h で） */
export function kmhText(kms: number): string {
  const v = kms * 3600;
  return `{時速|じそく} ${v >= 100_000 ? jpNum(v) : fmt(v, v < 10 ? 1 : 0)} km`;
}

export function elapsedText(sec: number): string {
  const s = Math.max(0, sec);
  if (s < 60) return `${fmt(s)}{秒|びょう}`;
  if (s < 3600) return `${Math.floor(s / 60)}{分|ふん}${Math.floor(s % 60)}{秒|びょう}`;
  return `${Math.floor(s / 3600)}{時間|じかん}${Math.floor((s % 3600) / 60)}{分|ふん}`;
}

// ───────────────────────── 雲のスプライト ─────────────────────────

function puffTexture(): CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const r = Math.sqrt(u * u + v * v) * 2;
      const n = fbm(u * 5 + 3, v * 5 + 7, 0.5, 5, 9);
      const a = Math.max(0, Math.min(1, (1 - r) * 1.6 * (0.45 + n)));
      const o = (y * size + x) * 4;
      // 上側（光の当たる側）を少し明るく
      const shade = 200 + 55 * Math.max(0, Math.min(1, 0.6 - v * 1.2 + (n - 0.5)));
      img.data[o] = shade;
      img.data[o + 1] = shade;
      img.data[o + 2] = shade;
      img.data[o + 3] = Math.round(Math.pow(a, 1.3) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** くり返しても継ぎ目の出ないノイズ（雲の海の細かい模様用） */
function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (a: number, b: number) => {
    const ax = ((a % period) + period) % period;
    const by = ((b % period) + period) % period;
    let n = Math.imul(ax, 374761393) ^ Math.imul(by, 668265263) ^ Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
  return a + (b - a) * v;
}

function deckTexture(color: string, shade: string): CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const a = new Color(shade);
  const b = new Color(color);
  const tmp = new Color();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0;
      let amp = 1;
      let norm = 0;
      for (let o = 0; o < 6; o++) {
        const p = 4 << o;
        // 東西方向（x）に少し引きのばした模様
        n += amp * tileNoise((x / size) * p, (y / size) * p * 2, p, 7 + o);
        norm += amp;
        amp *= 0.5;
      }
      n /= norm;
      const t = Math.min(1, Math.max(0, (n - 0.25) * 1.5));
      tmp.copy(a).lerp(b, t);
      const o = (y * size + x) * 4;
      img.data[o] = tmp.r * 255;
      img.data[o + 1] = tmp.g * 255;
      img.data[o + 2] = tmp.b * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** 雲のてっぺんの「雲の海」。惑星の丸みに合わせて端を下げる */
function deckMaterial(map: CanvasTexture, planetRadius: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uR: { value: planetRadius },
      uOffset: { value: 0 },
      uLight: { value: 1 },
      uOpacity: { value: 1 },
      uFogColor: { value: new Color() },
      uFogDensity: { value: 0 },
      uEdge: { value: 6000 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uR;
      varying vec2 vXZ;
      varying float vDepth;
      void main() {
        vec3 p = position;
        float r2 = dot(p.xz, p.xz);
        p.y -= r2 / (2.0 * uR);
        vXZ = p.xz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform float uOffset, uLight, uOpacity, uFogDensity, uEdge;
      uniform vec3 uFogColor;
      varying vec2 vXZ;
      varying float vDepth;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vXZ + vec2(uOffset, 0.0);
        vec3 a = texture2D(uMap, p / 420.0).rgb;
        vec3 b = texture2D(uMap, p / 37.0 + 0.31).rgb;
        vec3 col = mix(a, b, 0.45);
        // しま模様（東西にのびる帯）
        col *= 0.86 + 0.14 * sin(vXZ.y / 260.0) + 0.06 * sin(vXZ.y / 61.0 + 1.3);
        col *= uLight;
        float f = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
        col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
        float edge = 1.0 - smoothstep(uEdge * 0.55, uEdge, length(vXZ));
        gl_FragColor = vec4(col, uOpacity * edge);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

function cloudMaterial(map: CanvasTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uFogColor: { value: new Color() },
      uFogDensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aCenter;
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aRot;
      attribute float aStretch;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vDepth;
      void main() {
        vUv = uv;
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = viewMatrix * vec4(aCenter, 1.0);
        float c = cos(aRot), s = sin(aRot);
        vec2 q = position.xy * vec2(aStretch, 1.0);
        vec2 p = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
        mv.xy += p * aSize;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vDepth;
      void main() {
        #include <logdepthbuf_fragment>
        vec4 t = texture2D(uMap, vUv);
        float a = t.a * vAlpha;
        if (a < 0.003) discard;
        vec3 col = vColor * t.rgb;
        float f = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
        col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

function skyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTop: { value: new Color() },
      uHorizon: { value: new Color() },
      uBelow: { value: new Color() },
      uSunDir: { value: new Vector3(0, 1, 0) },
      uGlow: { value: new Color() },
      uGlowStrength: { value: 0 },
      uDisk: { value: 0 },
      uDiskCos: { value: new Vector3(0.99996, 0.99998, 0) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uTop, uHorizon, uBelow, uSunDir, uGlow;
      uniform float uGlowStrength, uDisk;
      uniform vec3 uDiskCos;
      varying vec3 vDir;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
        col = mix(col, uBelow, smoothstep(0.0, -0.25, h));
        float mu = max(dot(d, uSunDir), 0.0);
        col += uGlow * (pow(mu, 6.0) * 0.6 + pow(mu, 60.0) * 1.2) * uGlowStrength;
        col = mix(col, vec3(1.0, 0.99, 0.95), smoothstep(uDiskCos.x, uDiskCos.y, mu) * uDisk);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
}

function plasmaMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz);
        vP = position;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uI, uTime;
      varying vec3 vN, vV, vP;
      void main() {
        #include <logdepthbuf_fragment>
        float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        // 進む方向（下側）ほど明るい衝撃波
        float front = smoothstep(0.0, -0.004, vP.y);
        float flick = 0.85 + 0.15 * sin(uTime * 40.0 + vP.x * 3000.0);
        float a = (pow(rim, 1.6) * 0.8 + front * 0.6) * uI * flick;
        vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.95, 0.8), front);
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
}

interface Sprite {
  layer: number;
  fx: number;
  fz: number;
  fy: number;
  size: number;
  box: number;
  rot: number;
  spin: number;
  stretch: number;
}

/** 体験の終わりや操作のためのコールバック */
export interface DiveHost {
  onInside: (() => void) | null;
  onExit: () => void;
}

export class DiveScene {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(62, 1, 1e-5, 2e6);
  private world = new Group();
  private sky = new Mesh(new SphereGeometry(5e5, 32, 16), skyMaterial());
  private stars: Points;
  private sun = new DirectionalLight(0xffffff, 2.5);
  private hemi = new HemisphereLight(0xffffff, 0x000000, 0.6);
  private ambient = new AmbientLight(0xffffff, 0.08);
  private flashLight = new PointLight(0xc8dcff, 0, 0, 0);
  private astronaut = new Astronaut();
  /** 地面に落ちる宇宙飛行士の影（太陽の向きに合わせて地面に投影） */
  private shadows: ShadowMesh[] = [];
  /** 影のもとの部品（かくした部品の影は出さない） */
  private shadowSrc: Mesh[] = [];
  /** じぶんの目で 見る（足ごしに 下を見る）か、うしろから 見るか */
  private firstPerson = true;
  private povShown = false;
  private lastLine = -2;
  private lineAge = 99;
  private shadowPlane = new Plane(new Vector3(0, 1, 0), 0);
  private sunPos4 = new Vector4();
  private shadowSunI = 0;
  private sunAz = 0.55;
  private plasma = new Mesh(new SphereGeometry(0.0034, 32, 16), plasmaMaterial());
  private streaks: LineSegments<BufferGeometry, LineBasicMaterial>;
  private streakPts: Float32Array;
  private bolt: Line<BufferGeometry, LineBasicMaterial>;
  private planet: Mesh<BufferGeometry, MeshStandardMaterial | ShaderMaterial> | null = null;
  /** 太陽のコロナとプロミネンス */
  private sunExtras: SunExtras | null = null;
  /** タイタンのメタンの湖 [x, z, 半径, 湖面の高さ] */
  private lakes: Array<readonly [number, number, number, number]> = [];
  private atmo: Mesh<SphereGeometry, ShaderMaterial> | null = null;
  /** 足の下の星の表面（planetLook.ts） */
  private planetLook: ShaderMaterial | null = null;
  private planetSun = new Color();
  private planetAmb = new Color();
  /** 立体の雲（cloudVolume.ts） */
  private volume: CloudVolume | null = null;
  private volumeOn = false;
  private cloudFrame: CloudFrame | null = null;
  private rings: Mesh<RingGeometry, MeshBasicMaterial> | null = null;
  private terrain: Group | null = null;
  private terrainSample: ((x: number, z: number) => number) | null = null;
  private obstacles: Array<[number, number, number]> = [];
  private footprints: InstancedMesh | null = null;
  private printCount = 0;
  private earthSky: Mesh<SphereGeometry, MeshStandardMaterial> | null = null;
  private cloudShell: Mesh<SphereGeometry, MeshStandardMaterial> | null = null;
  /** 地表を歩いているか */
  private walking = false;
  private walk = {
    x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, ground: true, heading: 0,
    jumpBase: 0, jumpMax: 0, jumped: false, best: 0, phase: 0, walked: 0, side: 1, warned: false,
    /** はばたいて とんでいる（タイタン） */
    flying: false, flewOnce: false, lakeWarned: false,
    /** リュウグウ：空中にいた時間 [秒]・そーっと ジャンプか・うちゅうへ とびだした（1）／ロケットで もどる（2） */
    air: 0, bestAir: 0, soft: false, escape: 0, escT: 0, escH0: 0, escCaption: 0,
  };
  /** リュウグウ：空中にいるあいだの 時間の はやおくり */
  private warp = 1;
  /** リュウグウ：次のジャンプが「そーっと」か */
  private jumpSoft = false;
  /** 歩ける範囲 [km] */
  private walkRadius = WALK_RADIUS;
  /** ジャンプボタンを おしつづけている（タイタンでは はばたきつづける） */
  private jumpHeld = false;
  /** さいごに はばたいてからの時間 */
  private flapT = 9;
  /** とんでいる高さに合わせて カメラを引く */
  private camLift = 0;
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  /** ジャンプボタンを押してから少しの間は、着地したらすぐとぶ（はねている最中に押しても反応する） */
  private jumpBuffer = 0;
  private walkDist = 0.0055;
  private clouds: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
  private deck: Mesh<CircleGeometry, ShaderMaterial> | null = null;
  private deckTop = 0;
  private sprites: Sprite[] = [];
  private puff = puffTexture();
  private audio = new DiveAudio();
  private def: DiveDef | null = null;
  private running = false;
  private playing = true;
  private t = 0;
  private last = 0;
  private time = 0;
  private prevAlt = 0;
  private yaw = 0;
  private pitchOffset = 0;
  private dragging = false;
  private lx = 0;
  private ly = 0;
  private wind = 0;
  private flash = 0;
  private nextFlash = 3;
  private boltAge = 9;
  private lastKey = -1;
  private lastCaption = -2;
  private landedSound = false;
  private lowDetail: boolean;
  private hudTimer = 0;
  private sunDir = new Vector3();
  private tmp = new Vector3();
  host: DiveHost | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private textures: TextureFactory,
  ) {
    this.lowDetail = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
    this.scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.ambient, this.flashLight);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.world);
    this.scene.add(this.astronaut.root);
    for (const m of this.astronaut.shadowCasters()) {
      const sh = new ShadowMesh(m);
      sh.renderOrder = 1;
      this.shadows.push(sh);
      this.shadowSrc.push(m);
      this.scene.add(sh);
    }
    this.plasma.scale.set(1, 1.35, 1);
    this.plasma.position.y = -0.0008;
    this.plasma.renderOrder = 5;
    this.plasma.frustumCulled = false;
    this.scene.add(this.plasma);

    // 星
    const rnd = mulberry32(42);
    const sp = new Float32Array(2400 * 3);
    for (let i = 0; i < 2400; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      sp.set([Math.cos(a) * r * 4e5, u * 4e5, Math.sin(a) * r * 4e5], i * 3);
    }
    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(sp, 3));
    this.stars = new Points(sg, new PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xffffff, transparent: true, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.scene.add(this.stars);

    // 雨・氷・火花のすじ
    const N = 320;
    this.streakPts = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this.streakPts.set([(rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.06], i * 3);
    const lg = new BufferGeometry();
    lg.setAttribute('position', new BufferAttribute(new Float32Array(N * 6), 3));
    this.streaks = new LineSegments(lg, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);

    // いなずま
    this.bolt = new Line(
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(16 * 3), 3)),
      new LineBasicMaterial({ color: 0xeef4ff, transparent: true, opacity: 0, fog: false, blending: AdditiveBlending }),
    );
    this.bolt.frustumCulled = false;
    this.scene.add(this.bolt);

    this.scene.fog = new FogExp2(0x000000, 0);

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lx = e.clientX;
      this.ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw -= (e.clientX - this.lx) * 0.006;
      this.pitchOffset = Math.max(-80, Math.min(80, this.pitchOffset + (e.clientY - this.ly) * 0.25));
      this.lx = e.clientX;
      this.ly = e.clientY;
    });
    const end = () => (this.dragging = false);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    autoCollapse($('dv-caption'));
    toggleOnTap($('dv-gauges'));
    $('dv-play').addEventListener('click', () => this.setPlaying(!this.playing));
    $('dv-skip').addEventListener('click', () => this.skip());
    $('dv-replay').addEventListener('click', () => this.restart());
    $('dv-again').addEventListener('click', () => this.restart());
    $('dv-sound').addEventListener('click', () => {
      this.audio.setMuted(!this.audio.muted);
      $('dv-sound').textContent = this.audio.muted ? '🔇' : '🔊';
    });
    $('dv-inside').addEventListener('click', () => this.host?.onInside?.());
    $('dv-view').addEventListener('click', () => this.setView(!this.firstPerson));
    this.setView(true);
    $('dv-walk').addEventListener('click', () => this.startWalk());
    $('dv-walk2').addEventListener('click', () => this.startWalk());
    this.bindWalkControls();
    $('dv-exit').addEventListener('click', () => this.host?.onExit());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.running) this.setPlaying(false);
    });
  }

  private ensureRenderer(): WebGLRenderer {
    if (!this.renderer) {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, logarithmicDepthBuffer: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowDetail ? 1.25 : 1.75));
      this.volume = new CloudVolume(this.lowDetail);
    }
    return this.renderer;
  }

  /** 体験を始める（クリックの中で呼ぶこと：音を出すため） */
  start(def: DiveDef, hasInside: boolean): void {
    this.ensureRenderer();
    if (this.def?.id !== def.id) this.build(def);
    this.def = def;
    $('dv-inside').hidden = !hasInside;
    $('dv-walk2').hidden = !def.terrain;
    $('dv-jump').innerHTML = def.canFly ? 'ジャンプ<small>はばたく</small>' : 'ジャンプ';
    $('dv-jump2').hidden = !def.smallBody;
    $('dv-keys').innerHTML = ruby(
      def.smallBody
        ? 'WASD・やじるしキー：すすむ ／ スペース：ジャンプ ／ Z：そーっと ジャンプ ／ ドラッグ：まわりを {見|み}る'
        : `WASD・やじるしキー：あるく ／ スペース：${def.canFly ? 'ジャンプ・はばたく（おしつづける）' : 'ジャンプ'} ／ ドラッグ：まわりを {見|み}る`,
    );
    this.audio.start();
    this.restart();
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.loop);
    }
  }

  stop(): void {
    this.running = false;
    this.audio.stop();
  }

  private restart(): void {
    this.walking = false;
    this.jumpHeld = false;
    this.warp = 1;
    this.astronaut.setWings(false);
    this.sunAz = 0.55;
    $('dive-hud').classList.remove('walking');
    $('dv-walkui').hidden = true;
    this.astronaut.root.rotation.y = 0;
    this.t = 0;
    this.yaw = 0;
    this.pitchOffset = 0;
    this.lastKey = -1;
    this.lastCaption = -2;
    this.lastLine = -2;
    this.lineAge = 99;
    this.landedSound = false;
    this.prevAlt = this.def ? diveStateAt(this.def, 0).alt : 0;
    $('dv-end').hidden = true;
    this.setPlaying(true);
  }

  /** じぶんの目 ⇄ うしろから */
  private setView(first: boolean): void {
    this.firstPerson = first;
    this.pitchOffset = 0;
    const b = $('dv-view');
    b.innerHTML = first ? '🎥<span> うしろから</span>' : '👀<span> じぶんの<ruby>目<rt>め</rt></ruby></span>';
    b.setAttribute('aria-label', first ? 'うしろから 見る' : 'じぶんの 目で 見る');
  }

  private setPlaying(p: boolean): void {
    this.playing = p;
    $('dv-play').textContent = p ? '⏸' : '▶';
    $('dv-play').setAttribute('aria-label', p ? 'とめる' : 'うごかす');
  }

  /** 次の字幕まで進める */
  private skip(): void {
    if (!this.def) return;
    const next = this.def.keys.find((k) => k.title && k.t > this.t + 0.05);
    this.t = next ? next.t : this.def.keys[this.def.keys.length - 1].t;
    this.prevAlt = diveStateAt(this.def, this.t).alt;
  }

  // ───────────────────────── 組み立て ─────────────────────────

  private build(def: DiveDef): void {
    for (const o of [this.planet, this.atmo, this.rings, this.terrain, this.deck, this.footprints, this.cloudShell, this.sunExtras?.group]) if (o) this.world.remove(o);
    this.sunExtras = null;
    this.planetLook = null;
    this.lakes = [];
    // 太陽は とても大きいので、遠くまで描く
    this.camera.far = def.datum === 'star' ? 3e7 : 2e6;
    this.camera.updateProjectionMatrix();
    this.astronaut.setWings(false);
    if (this.clouds) this.scene.remove(this.clouds);
    if (this.earthSky) this.scene.remove(this.earthSky);
    this.earthSky = null;
    this.cloudShell = null;
    this.footprints = null;
    this.printCount = 0;
    // 空の太陽の大きさ（見やすいよう最低 0.35°）
    const half = ((Math.max(0.35, def.sunSize ?? 0.35) / 2) * Math.PI) / 180;
    this.sky.material.uniforms.uDiskCos.value.set(Math.cos(half * 1.12), Math.cos(half * 0.88), 0);

    const body = getBody(def.id);
    // 観測地点の真上が +Y になるように、惑星の北極を傾ける（北は -Z 側）
    const lat = (def.latitudeDeg * Math.PI) / 180;
    const localPole = new Vector3(0, Math.sin(lat), -Math.cos(lat));
    const orient = new Quaternion().setFromUnitVectors(UP, localPole);
    // 地図の 横いち siteU が 足もとに くるように、星を 北極の まわりに まわす
    if (def.siteU !== undefined) orient.multiply(new Quaternion().setFromAxisAngle(UP, Math.PI / 2 - 2 * Math.PI * def.siteU));

    const R = def.radiusKm;
    if (def.datum === 'star') {
      // 太陽：自分で光る表面と、コロナ・プロミネンス
      const sm = sunSurfaceMaterial(R, this.lowDetail);
      this.planet = new Mesh(new SphereGeometry(R, 256, 128), sm);
      this.textures.get(def.texture).then((t) => {
        sm.uniforms.uMap.value = t;
        sm.uniforms.uHasMap.value = 1;
      });
      this.sunExtras = new SunExtras(R);
      this.sunExtras.group.position.set(0, -R, 0);
      this.world.add(this.sunExtras.group);
    } else if (def.smallBody) {
      // リュウグウ：そろばん玉の形。着陸地点のまわりは細かい地面（terrain）が うけもつので、すこし下げておく
      const mat = new MeshStandardMaterial({ color: new Color(body.color), roughness: 1 });
      this.planet = buildRyugu(mat, this.lowDetail ? 220 : 360, this.lowDetail ? 110 : 180, {
        sink: 0.0006,
        boulders: this.lowDetail ? 260 : 420,
        avoidSite: 0.34,
      }) as Mesh<BufferGeometry, MeshStandardMaterial>;
      this.textures.get(def.texture).then((t) => {
        mat.map = t;
        mat.color.set(0xffffff);
        mat.needsUpdate = true;
      });
    } else {
      // 足の下の星：近づいても ぼやけないように、こまかい もようを たす
      const mat = planetMaterial(def.id, body.color, R);
      this.planet = new Mesh(new SphereGeometry(R, 256, 128), mat);
      this.textures.get(def.texture).then((t) => setPlanetMap(mat, t));
      if (def.id === 'earth') this.textures.get('earth-rough').then((t) => setPlanetRoughness(mat, t));
      this.planetLook = mat;
    }
    this.planet.position.set(0, -R, 0);
    this.planet.quaternion.copy(orient);
    this.planet.frustumCulled = false;
    this.world.add(this.planet);

    // 地球は宇宙から雲も見える
    if (body.cloudTexture) {
      const cm = new MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 1, depthWrite: false });
      this.cloudShell = new Mesh(new SphereGeometry(R * 1.0015, 192, 96), cm);
      this.cloudShell.position.copy(this.planet.position);
      this.cloudShell.quaternion.copy(orient);
      this.cloudShell.frustumCulled = false;
      this.textures.get(body.cloudTexture).then((t) => {
        cm.map = t;
        cm.opacity = 1;
        cm.needsUpdate = true;
      });
      this.world.add(this.cloudShell);
    }

    // 月の空に浮かぶ地球
    if (def.earthInSky) {
      const em = new MeshStandardMaterial({ color: '#4a7ac0', roughness: 0.9, fog: false });
      this.earthSky = new Mesh(new SphereGeometry(6_371, 64, 32), em);
      const e = (38 * Math.PI) / 180;
      const a = -0.35;
      this.earthSky.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(384_400);
      this.earthSky.rotation.set(0.4, 2.2, 0);
      this.earthSky.frustumCulled = false;
      this.textures.get('earth').then((t) => {
        em.map = t;
        em.color.set(0xffffff);
        em.needsUpdate = true;
      });
      this.scene.add(this.earthSky);
    }

    this.atmo = new Mesh(new SphereGeometry(R * 1.012, 128, 64), createAtmosphereMaterial(def.atmosphereColor, 1.2));
    this.atmo.position.copy(this.planet.position);
    this.atmo.frustumCulled = false;
    this.world.add(this.atmo);

    this.rings = null;
    if (def.rings) {
      const { innerKm: a, outerKm: b } = def.rings;
      const geo = new RingGeometry(a, b, 512, 2);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - a) / (b - a), 0.5);
      geo.rotateX(-Math.PI / 2);
      const rm = new MeshBasicMaterial({ transparent: true, side: DoubleSide, depthWrite: false, fog: false, opacity: 0 });
      this.rings = new Mesh(geo, rm);
      this.rings.position.copy(this.planet.position);
      this.rings.quaternion.copy(orient);
      this.rings.frustumCulled = false;
      this.textures.get(def.rings.texture).then((t) => {
        rm.map = t;
        rm.needsUpdate = true;
      });
      this.world.add(this.rings);
    }

    this.terrain = null;
    this.terrainSample = null;
    this.obstacles = [];
    if (def.terrain) {
      const tb = buildTerrain(def.terrain.kind, R, this.lowDetail);
      this.terrain = tb.group;
      this.terrainSample = tb.sample;
      this.obstacles = tb.obstacles;
      this.lakes = tb.lakes;
      this.walkRadius = tb.walkRadius;
      this.world.add(tb.group);
      // 足あと（砂やほこりの地面だけ）
      const kind = def.terrain.kind;
      if (kind === 'moon' || kind === 'mars' || kind === 'mercury' || kind === 'titan' || kind === 'ryugu' || kind === 'pluto') {
        const fg = new PlaneGeometry(0.00011, 0.00029);
        fg.rotateX(-Math.PI / 2);
        const col = kind === 'moon' ? '#4c4c4a' : kind === 'mars' ? '#6a3220' : kind === 'titan' ? '#4a3420' : kind === 'ryugu' ? '#1e1d1c' : kind === 'pluto' ? '#c2b4a6' : '#46403a';
        const fm = new MeshStandardMaterial({ color: col, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
        this.footprints = new InstancedMesh(fg, fm, 400);
        this.footprints.count = 0;
        this.footprints.frustumCulled = false;
        this.world.add(this.footprints);
      }
    }

    // 立体の雲
    this.volumeOn = this.volume?.setDive(def) ?? false;
    const flat = (layer: (typeof def.clouds)[number]) => !(this.volumeOn && isVolumetric(layer));

    // 雲の海（いちばん上の雲の層。立体の雲で かけない ぶあつい もやのとき）
    this.deck = null;
    const topLayer = def.clouds[0];
    if (topLayer && topLayer.amount >= 0.8 && def.datum !== 'star' && flat(topLayer)) {
      const dm = deckMaterial(deckTexture(topLayer.color, topLayer.shade), R);
      const dgeo = new CircleGeometry(6000, 160, 0, Math.PI * 2);
      dgeo.rotateX(-Math.PI / 2);
      this.deck = new Mesh(dgeo, dm);
      this.deck.position.y = topLayer.top - 4;
      this.deck.frustumCulled = false;
      this.deck.renderOrder = 2;
      this.deckTop = topLayer.top;
      this.world.add(this.deck);
    }

    // 雲のスプライト
    const rnd = mulberry32(def.id.length * 977);
    this.sprites = [];
    const base = this.lowDetail ? 230 : 420;
    def.clouds.forEach((layer, li) => {
      if (!flat(layer)) return;
      const n = Math.round(base * layer.amount);
      for (let i = 0; i < n; i++) {
        const size = 0.12 * Math.pow(18 / 0.12, Math.pow(rnd(), 0.7));
        this.sprites.push({
          layer: li,
          fx: rnd(),
          fz: rnd(),
          fy: rnd(),
          size,
          box: Math.min(140, Math.max(0.8, size * 6)),
          rot: (rnd() - 0.5) * 0.5,
          spin: (rnd() - 0.5) * 0.03,
          stretch: 1.3 + rnd() * 1.4,
        });
      }
    });
    const count = this.sprites.length;
    const geo = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    geo.setAttribute('aCenter', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSize', new InstancedBufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aColor', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aAlpha', new InstancedBufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aRot', new InstancedBufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aStretch', new InstancedBufferAttribute(new Float32Array(count), 1));
    geo.instanceCount = count;
    this.clouds = new Mesh(geo, cloudMaterial(this.puff));
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 3;
    this.scene.add(this.clouds);
  }

  // ───────────────────────── 毎フレーム ─────────────────────────

  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.frame(dt);
    requestAnimationFrame(this.loop);
  };

  private frame(dt: number): void {
    const def = this.def;
    const r = this.renderer;
    if (!def || !r) return;
    const end = def.keys[def.keys.length - 1].t;
    if (this.playing && !this.walking) this.t = Math.min(end, this.t + dt);
    const st = diveStateAt(def, this.t);
    const env = envAt(def, st.alt);
    // 歩いているときの位置（km）
    let px = 0;
    let pz = 0;
    let alt = st.alt;
    if (this.walking) {
      if (def.smallBody) this.updateSmallBody(def, dt);
      else this.updateWalk(def, dt);
      px = this.walk.x;
      pz = this.walk.z;
      alt = this.walk.y;
    }
    const plasma = plasmaAt(def, st.alt);
    const fallRate = dt > 0 && this.playing ? Math.max(0, (this.prevAlt - st.alt) / dt) : 0;
    this.prevAlt = st.alt;

    // 太陽の高さと、夕方の暗さ
    const elev = (st.sunElev * Math.PI) / 180;
    const day = smooth(-3, 12, st.sunElev);
    const sunset = 1 - smooth(0, 18, st.sunElev);
    // 歩くときは太陽をカメラの後ろ（左）へ回して、影が前に落ちて見えるようにする
    const sunAzTarget = this.walking ? Math.PI + 0.6 : 0.55;
    this.sunAz += (sunAzTarget - this.sunAz) * (1 - Math.exp(-dt * 2));
    this.sunDir.set(Math.sin(this.sunAz) * Math.cos(elev), Math.sin(elev), Math.cos(this.sunAz) * Math.cos(elev)).normalize();
    // 太陽に とびこむときは、光は足もとの太陽から来る
    const star = def.datum === 'star';
    if (star) this.sunDir.set(0.3, -0.85, 0.42).normalize();
    const skyVis = Math.max(0, 1 - env.fogDensity / 0.02);

    // 雲の中にいるか
    let inCloud = 0;
    let lightningLayer = -1;
    def.clouds.forEach((c, i) => {
      if (st.alt <= c.top && st.alt >= c.bottom) inCloud = Math.max(inCloud, c.amount > 0.5 ? 1 : 0.4);
      if (c.lightning && st.alt <= c.top + 25 && st.alt >= c.bottom - 25) lightningLayer = i;
    });

    // ── 光と空
    const glowCol = new Color(def.datum === 'star' ? '#ffa030' : '#ff5a1a');
    const fogCol = new Color(env.fog).lerp(glowCol, env.glow * 0.55);
    const top = new Color(env.skyTop).multiplyScalar(0.25 + 0.75 * day).lerp(glowCol, env.glow * 0.3);
    const hor = new Color(env.skyHorizon).multiplyScalar(0.3 + 0.7 * day).lerp(glowCol, env.glow * 0.45);
    if (sunset > 0 && def.datum === 'ground') hor.lerp(new Color(def.sunGlow[1]).multiplyScalar(0.35), sunset * 0.4 * (1 - st.alt / 50));
    const sky = this.sky.material.uniforms;
    sky.uTop.value.copy(top);
    sky.uHorizon.value.copy(hor);
    sky.uBelow.value.copy(fogCol);
    sky.uSunDir.value.copy(this.sunDir);
    sky.uGlow.value.set(def.sunGlow[0]).lerp(new Color(def.sunGlow[1]), sunset);
    sky.uGlowStrength.value = star ? 0 : skyVis * (0.5 + sunset * 1.2) * smooth(-6, 0, st.sunElev);
    sky.uDisk.value = star ? 0 : skyVis * smooth(-1.5, 0.5, st.sunElev);
    (this.stars.material as PointsMaterial).opacity = skyVis * Math.max(0, 1 - (top.r + top.g + top.b) * 1.6);

    const scene = this.scene;
    (scene.fog as FogExp2).color.copy(fogCol);
    (scene.fog as FogExp2).density = env.fogDensity;
    r.setClearColor(fogCol);

    const sunI = env.sun * day;
    this.shadowSunI = sunI;
    this.sun.position.copy(this.sunDir).multiplyScalar(100);
    this.sun.color.set('#ffffff').lerp(new Color(env.skyHorizon), 0.35 * (1 - env.sun)).lerp(new Color('#ffb070'), sunset * 0.6);
    this.sun.intensity = 2.6 * sunI;
    this.hemi.color.copy(hor);
    this.hemi.groundColor.copy(fogCol).lerp(glowCol, env.glow);
    this.hemi.intensity = 0.25 + 0.9 * Math.max(sunI, env.glow * 0.8);
    this.ambient.intensity = 0.06 + plasma * 0.6;
    this.ambient.color.set(plasma > 0.05 ? '#ffb080' : '#ffffff');

    // ── 惑星・地面・環
    this.world.position.set(-px, -alt, -pz);
    const ground = def.datum === 'ground';
    const small = !!def.smallBody;
    if (this.planet) {
      // 地面のある星は、近くでは細かい地面だけ。小さなリュウグウは いつも星ぜんたいが見える
      this.planet.visible = small || !ground || st.alt > 35;
      this.planet.position.y = -def.radiusKm - (ground && !small && st.alt < 90 ? 0.6 : 0);
    }
    if (this.cloudShell) this.cloudShell.visible = st.alt > 12;
    if (this.planet && star) (this.planet.material as ShaderMaterial).uniforms.uTime.value = this.time;
    if (this.planetLook) {
      // three.js の MeshStandardMaterial と おなじ明るさ（光 ÷ π）。夜の がわは 暗く
      this.planetSun.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
      this.planetAmb.copy(this.hemi.color).multiplyScalar((this.hemi.intensity * 0.25) / Math.PI);
      updatePlanetMaterial(this.planetLook, this.sunDir, this.planetSun, this.planetAmb, this.time);
    }
    this.sunExtras?.update(this.time, st.alt);
    if (this.atmo) {
      this.atmo.visible = st.alt > 150 && !star;
      const dir = this.tmp.copy(this.sunDir).transformDirection(this.camera.matrixWorldInverse);
      this.atmo.material.uniforms.uSunDirView.value.copy(dir);
    }
    if (this.terrain) this.terrain.visible = st.alt < 90;
    if (this.deck) {
      const u = this.deck.material.uniforms;
      const fade = smooth(this.deckTop - 1, this.deckTop + 25, st.alt) * (1 - smooth(5000, 14000, st.alt));
      this.deck.visible = fade > 0.01;
      u.uOpacity.value = fade;
      u.uLight.value = 0.35 + 0.95 * sunI;
      u.uOffset.value = this.time * (def.id === 'saturn' ? 0.5 : 0.15);
      u.uFogColor.value.copy(fogCol);
      u.uFogDensity.value = env.fogDensity;
    }
    if (this.rings) this.rings.material.opacity = Math.min(1, skyVis * 1.1) * 0.95;

    // ── いなずま
    this.flash *= Math.exp(-dt * 7);
    this.boltAge += dt;
    if (lightningLayer >= 0 && this.playing) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) this.strike(def, st, lightningLayer);
    }
    const flick = this.boltAge < 0.35 ? (Math.sin(this.boltAge * 60) > -0.3 ? 1 : 0.3) : 1;
    this.bolt.material.opacity = Math.max(0, 1 - this.boltAge / 0.35) * flick;
    this.flashLight.intensity = this.flash * 6;

    // ── 宇宙飛行士
    // じぶんの目で 見るのは おちている あいだだけ（着陸したら うしろから）
    const pov = this.firstPerson && !this.walking && !st.land;
    if (pov !== this.povShown) {
      this.povShown = pov;
      this.astronaut.setFirstPerson(pov);
      this.pitchOffset = 0;
    }
    this.lineAge += dt;
    const heat = Math.min(1, plasma * 0.8 + env.glow * 0.9);
    const windiness = st.land ? 0.05 : Math.min(1, 0.25 + plasma + inCloud * 0.4);
    this.wind += (windiness - this.wind) * (1 - Math.exp(-dt * 2));
    if (this.walking) {
      const W = this.walk;
      const hs = Math.hypot(W.vx, W.vz);
      const above = W.y - (this.terrainSample!(W.x, W.z) + PELVIS);
      const state: AstroState = W.flying ? 'fly' : !W.ground && above > 0.0001 ? 'air' : hs > 0.25 ? 'walk' : 'stand';
      // はばたき：さいしょに腕を上げ、いきおいよく打ちおろす
      this.flapT += dt;
      const beat = W.flying ? (this.flapT < FLAP_TIME ? 0.6 * Math.cos((2 * Math.PI * this.flapT) / FLAP_TIME) : 0.08 * Math.sin(this.time * 2)) : 0;
      const stride = small ? Math.min(1, hs / CRAWL_SPEED) * 0.55 : Math.min(1, hs / 1.6);
      this.astronaut.update(dt, this.time, state, false, W.escape === 2, W.flying ? 0.15 : 0.03, 0, { phase: W.phase, amount: W.flying ? 0 : stride }, beat);
      this.astronaut.root.rotation.y = W.heading;
    } else {
      const state: AstroState = st.land ? 'stand' : pov ? 'pov' : st.chute ? 'hang' : 'dive';
      this.astronaut.update(dt, this.time, state, st.chute, st.jet, this.wind, heat);
      // じぶんの目のときは、見まわすと からだも いっしょに回る（足が いつも 画面の下に）
      this.astronaut.root.rotation.y = pov ? this.yaw : 0;
    }

    // 大気圏突入の光
    const pm = this.plasma.material.uniforms;
    pm.uI.value = plasma;
    pm.uTime.value = this.time;
    this.plasma.visible = plasma > 0.01;

    // ── カメラ（宇宙飛行士のまわりを回る）
    // 高く とんだら カメラを引いて、地面が見えるように
    // （リュウグウでは うちゅうへ とびだすので、もっと大きく引いて 上から見下ろす）
    const airM = this.walking ? Math.max(0, (this.walk.y - (this.terrainSample?.(this.walk.x, this.walk.z) ?? 0) - PELVIS) * 1000) : 0;
    const liftTarget = !this.walking ? 0 : small ? Math.min(1, Math.log10(1 + airM / 3) / 3) : Math.min(1, Math.max(0, airM - 2) / 40);
    this.camLift += (liftTarget - this.camLift) * (1 - Math.exp(-dt * 1.5));
    const dist = this.walking ? this.walkDist * (1 + this.camLift * (small ? 13 : 1.4)) : st.camDist * 0.001;
    const basePitch = this.walking ? 14 + this.camLift * (small ? 58 : 22) : st.pitch;
    const el = (Math.max(-75, Math.min(85, basePitch + this.pitchOffset)) * Math.PI) / 180;
    const az = Math.PI + this.yaw;
    const shake = (plasma * (star ? 0.0015 : 0.004) + inCloud * (star ? 0.0002 : 0.0006) + (st.jet ? 0.0006 : 0)) * (this.playing ? 1 : 0);
    if (pov) this.povCamera(def, st, shake);
    else this.chaseCamera(st, alt, px, pz, small, dist, el, az, shake);

    this.updateClouds(def, st, env, sunI, inCloud, px, pz);
    this.updateStreaks(def, dt, fallRate, plasma, inCloud, st);

    // ── 画面サイズ
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const pr = r.getPixelRatio();
    if (w && h && (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(h * pr))) {
      r.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.fov = w / h < 1 ? 78 : 62;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
    this.updateShadow(st.sunElev, alt, px, pz);
    r.render(scene, this.camera);
    if (this.volumeOn && this.volume) {
      const fade = this.volume.activeAt(alt);
      if (fade > 0.001) {
        const f = (this.cloudFrame ??= {
          camera: this.camera, near: 0, camAlt: 0, px: 0, pz: 0, sunDir: this.sunDir,
          sunCol: new Color(), ambTop: new Color(), ambBot: new Color(), fogCol: new Color(),
          fogDen: 0, flashPos: this.flashLight.position, flash: 0, time: 0, fade: 0,
        });
        f.near = pov ? 0.0025 : dist + 0.004;
        f.camAlt = alt;
        f.px = px;
        f.pz = pz;
        f.sunCol.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.42);
        f.ambTop.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * 0.42);
        f.ambBot.copy(this.hemi.groundColor).multiplyScalar(this.hemi.intensity * 0.3);
        f.fogCol.copy(fogCol);
        f.fogDen = env.fogDensity * 0.3;
        f.flash = this.flash;
        f.time = this.time;
        f.fade = fade;
        this.volume.render(r, f);
      }
    }

    // ── 音
    this.audio.update(Math.min(1, 0.1 + plasma + inCloud * 0.35 + (st.land ? 0 : 0.15) + (st.jet ? 0.3 : 0)), Math.min(1, plasma * 0.8 + inCloud * 0.3), Math.min(1, plasma * 0.9 + env.glow * 0.5 + (st.jet ? 0.5 : 0)));
    if (st.land && !this.landedSound && !this.walking) {
      this.landedSound = true;
      this.audio.thud();
    }

    // ── 画面の表示
    $('dv-plasma').style.opacity = String(plasma * 0.85);
    $('dv-flash').style.opacity = String(Math.min(0.55, this.flash * 0.5));
    $('dv-heat').style.opacity = String(env.glow * (def.datum === 'star' ? 0.25 : 0.7));
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.updateHud(def, st);
    }
  }

  /** うしろから 宇宙飛行士を 見る カメラ */
  private chaseCamera(st: DiveState, alt: number, px: number, pz: number, small: boolean, dist: number, el: number, az: number, shake: number): void {
    this.camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
    this.camera.position.x += (Math.random() - 0.5) * shake * dist * 10;
    this.camera.position.y += (Math.random() - 0.5) * shake * dist * 10;
    let lookY = st.land || this.walking ? 0.0004 : st.chute ? 0.0012 : 0;
    // 小さなリュウグウは 真下にあるので、おりていく あいだや 高く とんだときは 少し下を見て、
    // 宇宙飛行士と リュウグウの両方を 画面に入れる
    const lookDown = !small ? 0 : this.walking ? 0.5 * this.camLift : st.land ? 0 : 0.4;
    if (lookDown > 0 && el > 0.05) {
      const view = el + lookDown * (Math.PI / 2 - el);
      lookY = -(dist * Math.cos(el) * Math.tan(view) - dist * Math.sin(el));
    }
    // 地面にもぐらない（カメラの真下の地面より 0.6 m 上）
    if (this.terrainSample && alt < 0.2) {
      const gy = this.terrainSample(px + this.camera.position.x, pz + this.camera.position.z) - alt;
      this.camera.position.y = Math.max(this.camera.position.y, gy + 0.0006);
    }
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, lookY, 0);
  }

  /** じぶんの目：胸の前から、じぶんの 足と くつごしに 下を見る */
  private povCamera(def: DiveDef, st: DiveState, shake: number): void {
    const deg = Math.PI / 180;
    const look = Math.max(8, Math.min(90, povLook(def, st.alt) + this.pitchOffset));
    const l = (look + (Math.random() - 0.5) * shake * 300) * deg;
    const yaw = this.yaw + (Math.random() - 0.5) * shake * 4;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const cam = this.camera;
    cam.position.set(fx * 0.00035, 0.00045, fz * 0.00035);
    cam.up.set(fx * Math.sin(l), Math.cos(l), fz * Math.sin(l));
    cam.lookAt(cam.position.x + fx * Math.cos(l), cam.position.y - Math.sin(l), cam.position.z + fz * Math.cos(l));
  }

  // ───────────────────────── 地表の探検 ─────────────────────────

  private bindWalkControls(): void {
    const stick = $('dv-stick');
    const knob = $('dv-knob');
    let id = -1;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const l = Math.hypot(dx, dy);
      if (l > 1) {
        dx /= l;
        dy /= l;
      }
      this.stick.x = dx;
      this.stick.y = -dy;
      knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      stick.setPointerCapture(id);
      move(e);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) move(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      this.stick.x = 0;
      this.stick.y = 0;
      knob.style.transform = '';
    };
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
    const jumpBtn = $('dv-jump');
    jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      jumpBtn.setPointerCapture(e.pointerId);
      this.jumpHeld = true;
      this.requestJump();
    });
    const release = () => (this.jumpHeld = false);
    jumpBtn.addEventListener('pointerup', release);
    jumpBtn.addEventListener('pointercancel', release);
    jumpBtn.addEventListener('lostpointercapture', release);
    // リュウグウ：そーっと ジャンプ
    $('dv-jump2').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.requestJump(true);
    });

    window.addEventListener('keydown', (e) => {
      if (!this.walking || !this.running) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) {
        this.jumpHeld = true;
        this.requestJump();
      }
      if (e.code === 'KeyZ' && !e.repeat && this.def?.smallBody) this.requestJump(true);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.jumpHeld = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.jumpHeld = false;
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.walking) return;
        e.preventDefault();
        this.walkDist = Math.min(0.02, Math.max(0.0025, this.walkDist * Math.exp(e.deltaY * 0.0012)));
      },
      { passive: false },
    );
  }

  /** 歩いて ぴょんぴょん はねている最中に押したら、次に着地したときにとぶ */
  private requestJump(soft = false): void {
    const W = this.walk;
    // リュウグウ：空中では けれない（一度 とんだら、おりてくるまで まつしかない）
    if (this.def?.smallBody) {
      if (!this.walking || !W.ground || W.escape) return;
      this.jumpSoft = soft;
      this.jumpBuffer = 0.2;
      return;
    }
    // タイタンでは、空中で おすと はばたく
    if (this.def?.canFly && this.walking && !W.ground) {
      this.flap();
      return;
    }
    this.jumpBuffer = !W.ground && !W.jumped ? 2.5 : 0.45;
  }

  /** つばさで 空気を おして 上へ（タイタン：こい空気と よわい重力だから とべる） */
  private flap(): void {
    const def = this.def;
    if (!def || !this.terrainSample || this.flapT < 0.18) return;
    const W = this.walk;
    const height = (W.y - (this.terrainSample(W.x, W.z) + PELVIS)) * 1000;
    // 高くなるほど うまく とべない（くたびれる）
    const lift = 1 - smooth(FLY_CEILING - 25, FLY_CEILING, height);
    W.vy = Math.min(4.5, Math.max(W.vy, -0.5) + 2.4 * lift);
    this.flapT = 0;
    this.audio.flap();
    if (!W.flying) {
      W.flying = true;
      W.jumped = true;
      if (!W.flewOnce) {
        W.flewOnce = true;
        this.caption(
          'とんだ！',
          'ジャンプボタンを おしつづけると はばたきつづけて、{上|うえ}へ のぼっていく。はなすと グライダーのように ゆっくり おりてくるよ。スティックで すすむ むきを かえよう。',
        );
      }
    }
  }

  /** 着地したあと、歩いて探検する */
  private startWalk(): void {
    const def = this.def;
    if (!def?.terrain || !this.terrainSample) return;
    const landing = def.keys.find((k) => k.land);
    if (landing) this.t = landing.t + 0.5;
    this.walking = true;
    this.setPlaying(true);
    const W = this.walk;
    Object.assign(W, {
      x: 0, z: 0, vx: 0, vz: 0, vy: 0, ground: true, heading: 0, jumpBase: 0, jumpMax: 0, jumped: false, best: 0, phase: 0, walked: 0, warned: false,
      flying: false, flewOnce: false, lakeWarned: false,
      air: 0, bestAir: 0, soft: false, escape: 0, escT: 0, escH0: 0, escCaption: 0,
    });
    W.y = this.terrainSample(0, 0) + PELVIS;
    this.warp = 1;
    this.flapT = 9;
    this.camLift = 0;
    this.jumpHeld = false;
    this.astronaut.setWings(!!def.canFly);
    this.yaw = 0;
    this.pitchOffset = 0;
    this.walkDist = 0.0055;
    $('dive-hud').classList.add('walking');
    $('dv-walkui').hidden = false;
    $('dv-end').hidden = true;
    this.caption('あるいて たんけん！', def.walkTip ?? 'スティックで あるいて、ジャンプボタンで ジャンプ！');
  }

  private caption(title: string, text: string): void {
    const cap = $('dv-caption');
    cap.classList.remove('show');
    void cap.offsetWidth;
    $('dv-cap-title').innerHTML = ruby(title);
    $('dv-cap-text').innerHTML = ruby(text);
    cap.classList.add('show');
  }

  private bigText(text: string): void {
    const big = $('dv-big');
    big.classList.remove('show');
    void big.offsetWidth;
    big.innerHTML = ruby(text);
    big.classList.add('show');
  }

  private updateWalk(def: DiveDef, dt: number): void {
    const sample = this.terrainSample!;
    const W = this.walk;
    const g = def.gravity;

    // 入力（カメラから見た向き）
    const [mx, mz] = this.moveInput();
    const speed = W.flying ? FLY_SPEED : WALK_SPEED;
    const dvx = mx * speed;
    const dvz = mz * speed;
    const grip = 1 - Math.exp(-dt * (W.ground ? 8 : W.flying ? 1.5 : 1.2));
    W.vx += (dvx - W.vx) * grip;
    W.vz += (dvz - W.vz) * grip;

    // ジャンプ（同じ強さでも、重力が小さいほど高くとべる）
    if (this.jumpBuffer > 0 && W.ground) {
      this.jumpBuffer = 0;
      W.vy = JUMP_V;
      W.ground = false;
      W.jumpBase = W.y;
      W.jumpMax = W.y;
      W.jumped = true;
      this.audio.thud();
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (def.canFly && this.jumpHeld) {
      // おしつづけると、地面では ジャンプ、空中では はばたきつづける
      if (W.ground) this.jumpBuffer = 0.1;
      else if (this.flapT >= FLAP_TIME) this.flap();
    }
    // 重力が小さい星では、歩くと自然にぴょんぴょん はねる（アポロの宇宙飛行士のように）
    if (W.ground && g < 4 && Math.hypot(dvx, dvz) > 0.4) {
      W.vy = 1.0;
      W.ground = false;
      W.jumpBase = W.y;
      W.jumpMax = W.y;
      W.jumped = false;
    }
    // 重力の計算は細かい時間に区切って正確に（コマ落ちしても同じ高さまでとぶ）
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (!W.ground) W.vy -= g * h;
      // つばさを広げていると、パラシュートのように ゆっくり おりる
      if (W.flying && W.vy < -1.4) W.vy += (-1.4 - W.vy) * (1 - Math.exp(-h * 3));
      // こい空気のブレーキ（金星）
      if (def.airDrag) {
        const sp = Math.hypot(W.vx, W.vy, W.vz);
        const f = Math.exp(-def.airDrag * sp * h);
        W.vx *= f;
        W.vy *= f;
        W.vz *= f;
      }
      let [nx, nz] = this.avoidObstacles(W.x + (W.vx * h) / 1000, W.z + (W.vz * h) / 1000);
      // メタンの湖には 入れない（からだが しずんでしまう）
      for (const [lx, lz, lr, ly] of this.lakes) {
        const dx = nx - lx;
        const dz = nz - lz;
        const d = Math.hypot(dx, dz);
        if (d >= lr || d < 1e-9) continue;
        const ux = dx / d;
        const uz = dz / d;
        if (W.ground) {
          nx = lx + ux * lr;
          nz = lz + uz * lr;
        } else if (W.y - PELVIS - ly < 0.002) {
          // 湖に おちそうになったら、つばさで はばたいて 岸へ
          W.vy = Math.max(W.vy, 1.6);
          const out = W.vx * ux + W.vz * uz;
          if (out < 2) {
            W.vx += (2 - out) * ux;
            W.vz += (2 - out) * uz;
          }
          if (!W.flying) {
            W.flying = true;
            W.jumped = true;
            this.flapT = 0;
          }
        } else continue;
        if (!W.lakeWarned) {
          W.lakeWarned = true;
          this.caption(
            'メタンの {湖|みずうみ}だ！',
            'くろく {光|ひか}るのは えきたいの メタン（−180℃）。{水|みず}より かるいので、{人|ひと}は うかばずに しずんで しまう。つばさで {上|うえ}を とんで ながめよう！',
          );
        }
      }
      if (W.lakeWarned && this.lakes.every(([lx, lz, lr]) => Math.hypot(nx - lx, nz - lz) > lr + 0.03)) W.lakeWarned = false;
      [W.x, W.z] = this.keepInside(nx, nz);

      const gy = sample(W.x, W.z) + PELVIS;
      if (W.ground) {
        W.y = gy;
        continue;
      }
      W.y += (W.vy * h) / 1000;
      W.jumpMax = Math.max(W.jumpMax, W.y);
      if (W.y <= gy) {
        W.y = gy;
        W.ground = true;
        W.vy = 0;
        const jh = (W.jumpMax - W.jumpBase) * 1000;
        if (W.flying) {
          W.flying = false;
          W.best = Math.max(W.best, jh);
          this.bigText(`${fmt(jh, jh < 10 ? 1 : 0)} m まで とんだ！`);
          this.caption(
            `${fmt(jh, jh < 10 ? 1 : 0)} m の {高|たか}さまで とんだ！`,
            'タイタンは {空気|くうき}が こくて（{地球|ちきゅう}の 4{倍|ばい}）、{重力|じゅうりょく}が よわい（{地球|ちきゅう}の 7ぶんの1）。だから つばさで {空気|くうき}を おせば、{人|ひと}も {鳥|とり}のように とべる。{地球|ちきゅう}では {人|ひと}の うでの {力|ちから}では とても むりなんだ。',
          );
        } else if (W.jumped && jh > 0.2) {
          W.best = Math.max(W.best, jh);
          const ratio = jh / EARTH_JUMP;
          this.bigText(`ジャンプ ${fmt(jh, 1)} m！`);
          this.caption(
            `${fmt(jh, 1)} m とべた！`,
            def.id === 'earth'
              ? 'これが {地球|ちきゅう}での ジャンプ。ほかの {星|ほし}でも ためして くらべて みよう！'
              : `{地球|ちきゅう}なら ${fmt(EARTH_JUMP, 1)} m。${ratio >= 1.05 ? `${fmt(ratio, 1)}{倍|ばい}も たかく とべたね！` : '{地球|ちきゅう}と あまり かわらない。{重力|じゅうりょく}が {地球|ちきゅう}と ほぼ おなじなんだ。'}`,
          );
        }
        this.addFootprints(2);
      }
    }

    // 向きと足の動き
    const hs = Math.hypot(W.vx, W.vz);
    if (hs > 0.2) {
      const target = Math.atan2(W.vx, W.vz);
      let d = target - W.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      W.heading += d * (1 - Math.exp(-dt * 10));
    }
    W.phase += hs * dt * 3.4;
    if (W.ground) {
      W.walked += hs * dt;
      if (W.walked > 0.7) {
        W.walked = 0;
        this.addFootprints(1);
      }
    }
  }

  /** スティックとキーの入力を、カメラから見た向きの 地面の方向 (x, z) にする（長さ 0〜1） */
  private moveInput(): [number, number] {
    let ix = this.stick.x;
    let iy = this.stick.y;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) iy += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iy -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    const il = Math.hypot(ix, iy);
    if (il > 1) {
      ix /= il;
      iy /= il;
    }
    const az = Math.PI + this.yaw;
    return [-Math.sin(az) * iy + Math.cos(az) * ix, -Math.cos(az) * iy - Math.sin(az) * ix];
  }

  /** 木や大きな岩には めりこまない */
  private avoidObstacles(nx: number, nz: number): [number, number] {
    for (const [ox, oz, or] of this.obstacles) {
      const dx = nx - ox;
      const dz = nz - oz;
      const min = or + 0.0003;
      if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
      const d = Math.hypot(dx, dz);
      if (d < min && d > 1e-9) {
        nx = ox + (dx / d) * min;
        nz = oz + (dz / d) * min;
      }
    }
    return [nx, nz];
  }

  /** 歩ける範囲から 出ないようにする */
  private keepInside(nx: number, nz: number): [number, number] {
    const W = this.walk;
    const R = this.walkRadius;
    const rr = Math.hypot(nx, nz);
    if (rr > R) {
      nx *= R / rr;
      nz *= R / rr;
      if (!W.warned) {
        W.warned = true;
        this.caption('ここまで！', 'これより {先|さき}は とおすぎるよ。{着陸|ちゃくりく}した {場所|ばしょ}の ほうへ もどろう。');
      }
    } else if (rr < R * 0.9) W.warned = false;
    return [nx, nz];
  }

  /**
   * 小さな星（リュウグウ）の上での動き。
   * 重力は とても よわく（地球の 8 万分の 1）、中心からはなれるほど さらに よわくなる。
   * - ジャンプ（地球と同じ 秒速 3.1 m）：にげだす はやさ（秒速 0.35 m）より はやいので、うちゅうへ とびだす
   * - そーっと ジャンプ（秒速 8 cm）：30 m ちかく 上がって、25 分くらい かけて おりてくる
   * 空中にいるあいだは 時間を はやおくり する。
   */
  private updateSmallBody(def: DiveDef, dt: number): void {
    const sample = this.terrainSample!;
    const W = this.walk;
    const gm = def.smallBody!.gm;
    const Rs = def.radiusKm;

    // ロケットで もどってくる
    if (W.escape === 2) {
      this.warp = 1;
      W.escT += dt;
      const k = Math.min(1, W.escT / RETURN_TIME);
      const e = k * k * (3 - 2 * k);
      const gy = sample(W.x, W.z) + PELVIS;
      // 高さは 対数で へらす（とおくでは はやく、ちかくでは ゆっくり）
      W.y = gy + Math.expm1(Math.log1p(W.escH0) * (1 - e)) / 1000;
      W.vx = 0;
      W.vy = 0;
      W.vz = 0;
      if (k >= 1) {
        W.y = gy;
        W.ground = true;
        W.escape = 0;
        this.audio.thud();
        this.addFootprints(2);
        this.caption(
          'ただいま！',
          'リュウグウでは、{地球|ちきゅう}と おなじ ちからで ジャンプすると うちゅうへ とびだして しまう。こんどは「そーっと ジャンプ」を ためして みよう！',
        );
      }
      return;
    }

    // 岩に つかまりながら すすむ（空中では どうにも できない）
    if (W.ground) {
      const [mx, mz] = this.moveInput();
      const grip = 1 - Math.exp(-dt * 6);
      W.vx += (mx * CRAWL_SPEED - W.vx) * grip;
      W.vz += (mz * CRAWL_SPEED - W.vz) * grip;
    }

    // ジャンプ
    if (this.jumpBuffer > 0 && W.ground) {
      this.jumpBuffer = 0;
      const soft = this.jumpSoft;
      // すすんでいる むきへ すこしだけ とぶ
      const hs = Math.hypot(W.vx, W.vz);
      const side = hs > 0.05 ? (soft ? 0.02 : 0.05) / hs : 0;
      W.vx *= side;
      W.vz *= side;
      W.vy = soft ? SOFT_JUMP_V : JUMP_V;
      W.ground = false;
      W.jumpBase = W.y;
      W.jumpMax = W.y;
      W.jumped = true;
      W.soft = soft;
      W.air = 0;
      W.escCaption = 0;
      this.audio.thud();
      if (soft) {
        this.caption('そーっと ジャンプ！', '{秒速|びょうそく} 8cm — ありが あるくくらいの はやさで けったよ。おちてくるまで ながいので、{時間|じかん}を はやおくり して みよう。');
      } else {
        W.escape = 1;
        this.bigText('うちゅうへ とびだした！');
        this.caption(
          'あっ！ つよく けりすぎた！',
          `{地球|ちきゅう}と おなじ ちからで ジャンプすると {秒速|びょうそく} 3m。でも リュウグウから にげだすのに ひつような はやさは {秒速|びょうそく} ${fmt(this.escapeSpeed(def) * 100)}cm だけ。もう おちて こない…！`,
        );
      }
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // 空中にいるあいだは 時間を はやおくり（そーっと：60 倍、とびだした：高さに おうじて どんどん）
    const upM = (W.y - W.jumpBase) * 1000;
    const warpTarget = W.ground ? 1 : W.soft ? (W.air < 1.5 ? 1 : 60) : Math.min(120, Math.max(1, upM / 4));
    this.warp = W.ground ? 1 : this.warp + (warpTarget - this.warp) * (1 - Math.exp(-dt * 1.2));

    const simDt = dt * this.warp;
    const steps = Math.min(600, Math.max(1, Math.ceil(simDt / (1 / 240))));
    const h = simDt / steps;
    for (let i = 0; i < steps; i++) {
      if (!W.ground) {
        // 中心（0, −Rs, 0）に むかう 重力。はなれるほど よわくなる
        const cx = W.x * 1000;
        const cy = (W.y + Rs) * 1000;
        const cz = W.z * 1000;
        const r = Math.hypot(cx, cy, cz);
        const a = gm / (r * r * r);
        W.vx -= a * cx * h;
        W.vy -= a * cy * h;
        W.vz -= a * cz * h;
        W.air += h;
      }
      const [nx, nz] = this.avoidObstacles(W.x + (W.vx * h) / 1000, W.z + (W.vz * h) / 1000);
      [W.x, W.z] = this.keepInside(nx, nz);
      const gy = sample(W.x, W.z) + PELVIS;
      if (W.ground) {
        W.y = gy;
        continue;
      }
      W.y += (W.vy * h) / 1000;
      W.jumpMax = Math.max(W.jumpMax, W.y);
      if (W.y <= gy && W.vy <= 0) {
        // そっと おりる（はねかえらない）
        W.y = gy;
        W.ground = true;
        W.vx = 0;
        W.vy = 0;
        W.vz = 0;
        const jh = (W.jumpMax - W.jumpBase) * 1000;
        W.best = Math.max(W.best, jh);
        W.bestAir = Math.max(W.bestAir, W.air);
        this.audio.thud();
        this.addFootprints(2);
        this.bigText(`${fmt(jh, jh < 10 ? 1 : 0)} m ジャンプ！`);
        const earthMm = ((SOFT_JUMP_V * SOFT_JUMP_V) / (2 * 9.81)) * 1000;
        this.caption(
          `${fmt(jh, jh < 10 ? 1 : 0)} m も とべた！`,
          `{地球|ちきゅう}なら ${fmt(earthMm, 1)}mm しか とべない よわい ちからでも、ここでは ${fmt(jh, jh < 10 ? 1 : 0)} m！ おりてくるまで ${elapsedText(W.air)}も かかったよ。`,
        );
        break;
      }
    }

    // とびだしたら、とおくまで 行ったところで ロケットで もどる
    if (W.escape === 1) {
      const up = (W.y - W.jumpBase) * 1000;
      if (up > 120 && W.escCaption === 0) {
        W.escCaption = 1;
        this.caption(
          'リュウグウが どんどん {小|ちい}さく なる…',
          '{時間|じかん}を はやおくり しているよ。リュウグウの {重力|じゅうりょく}は よわすぎて、とびだした からだを ひきもどせない。',
        );
      }
      if (up > ESCAPE_TURN) {
        W.escape = 2;
        W.escT = 0;
        W.escH0 = Math.max(0, (W.y - (sample(W.x, W.z) + PELVIS)) * 1000);
        this.bigText('ロケットで もどるよ！');
      }
    }

    // 向きと足の動き
    const hs = Math.hypot(W.vx, W.vz);
    if (W.ground && hs > 0.1) {
      const target = Math.atan2(W.vx, W.vz);
      let d = target - W.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      W.heading += d * (1 - Math.exp(-dt * 6));
    }
    if (W.ground) {
      W.phase += hs * dt * 9;
      W.walked += hs * dt;
      if (W.walked > 0.5) {
        W.walked = 0;
        this.addFootprints(1);
      }
    }
  }

  /** 小さな星から にげだす はやさ [m/s] */
  private escapeSpeed(def: DiveDef): number {
    return def.smallBody ? Math.sqrt((2 * def.smallBody.gm) / (def.radiusKm * 1000)) : 0;
  }

  /**
   * 宇宙飛行士の影を、太陽と反対側の地面に落とす。
   * ジャンプすると影がはなれていくので、どれくらい高くとんだかが わかる。
   */
  private updateShadow(sunElev: number, alt: number, px: number, pz: number): void {
    const sample = this.terrainSample;
    const strength = sample ? Math.min(1, this.shadowSunI * 1.3) * smooth(0.5, 6, sunElev) * (1 - smooth(0.02, 0.08, alt)) : 0;
    const show = strength > 0.02;
    const shown = (o: Mesh) => {
      for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    this.shadows.forEach((sh, i) => (sh.visible = show && shown(this.shadowSrc[i])));
    if (!show || !sample) return;
    const d = this.sunDir;
    // 足もとの地面の高さ（宇宙飛行士の腰が原点）
    const footY = -PELVIS;
    let groundY = sample(px, pz) - alt;
    // 影ができる場所（太陽の反対方向へ、高さに応じてずれる）の地面に合わせる
    const h = Math.max(0, footY - groundY);
    const k = h / Math.max(0.05, d.y);
    groundY = sample(px - d.x * k, pz - d.z * k) - alt;
    this.shadowPlane.constant = groundY + 0.00002;
    this.sunPos4.set(d.x, d.y, d.z, 0);
    this.astronaut.root.updateMatrixWorld(true);
    const opacity = 0.6 * strength;
    for (const sh of this.shadows) {
      sh.update(this.shadowPlane, this.sunPos4);
      (sh.material as MeshBasicMaterial).opacity = opacity;
    }
  }

  /** 足あとを残す（空気も風もない月では、何十年も消えない） */
  private addFootprints(n: number): void {
    const fp = this.footprints;
    if (!fp || !this.terrainSample) return;
    const W = this.walk;
    const m = new Matrix4();
    const q = new Quaternion().setFromAxisAngle(UP, W.heading);
    for (let i = 0; i < n; i++) {
      W.side = -W.side;
      const ox = Math.cos(W.heading) * 0.00012 * W.side;
      const oz = -Math.sin(W.heading) * 0.00012 * W.side;
      const x = W.x + ox;
      const z = W.z + oz;
      m.compose(new Vector3(x, this.terrainSample(x, z) + 0.000004, z), q, new Vector3(1, 1, 1));
      fp.setMatrixAt(this.printCount % 400, m);
      this.printCount++;
    }
    fp.count = Math.min(400, this.printCount);
    fp.instanceMatrix.needsUpdate = true;
  }

  private strike(def: DiveDef, st: DiveState, li: number): void {
    const layer = def.clouds[li];
    this.nextFlash = 1.2 + Math.random() * 3.2;
    const dist = 1.5 + Math.random() * 9;
    const ang = Math.random() * Math.PI * 2;
    const by = (layer.top + layer.bottom) / 2 - st.alt + (Math.random() - 0.5) * 6;
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist;
    const arr = this.bolt.geometry.attributes.position.array as Float32Array;
    let x = bx;
    let z = bz;
    const len = 2 + Math.random() * 5;
    for (let i = 0; i < 16; i++) {
      arr.set([x, by + len / 2 - (len * i) / 15, z], i * 3);
      x += (Math.random() - 0.5) * 0.6;
      z += (Math.random() - 0.5) * 0.6;
    }
    this.bolt.geometry.attributes.position.needsUpdate = true;
    this.boltAge = 0;
    this.flash = Math.max(0.4, 1.2 - dist / 12);
    this.flashLight.position.set(bx, by, bz);
    // 光ってから音が届くまでの時間
    this.audio.thunder(Math.min(5, dist * 0.6), Math.max(0.25, 1 - dist / 14));
  }

  private updateClouds(def: DiveDef, st: DiveState, env: ReturnType<typeof envAt>, sunI: number, inCloud: number, px = 0, pz = 0): void {
    const mesh = this.clouds;
    if (!mesh) return;
    const geo = mesh.geometry;
    const cen = geo.attributes.aCenter.array as Float32Array;
    const size = geo.attributes.aSize.array as Float32Array;
    const col = geo.attributes.aColor.array as Float32Array;
    const alpha = geo.attributes.aAlpha.array as Float32Array;
    const rot = geo.attributes.aRot.array as Float32Array;
    const stretch = geo.attributes.aStretch.array as Float32Array;
    const cam = this.camera.position;
    // 風で雲が横に流れる（土星はとくに速い）
    const windX = this.time * (def.id === 'saturn' ? 0.35 : 0.12);
    const glow = new Color('#ff6a2a');
    const flashPos = this.flashLight.position;

    const items: Array<{ i: number; d: number; x: number; y: number; z: number; a: number; c: Color; s: number; r: number; st: number }> = [];
    const layers = def.clouds;
    this.sprites.forEach((sp, i) => {
      const L = layers[sp.layer];
      const b = sp.box;
      const wrap = (f: number, shift: number) => {
        const v = (((f * 2 * b + shift) % (2 * b)) + 2 * b) % (2 * b);
        return v - b;
      };
      const x = wrap(sp.fx, windX - px);
      const z = wrap(sp.fz, -pz);
      // 厚い層（熱いガス）は、宇宙飛行士のまわりにだけ置く
      const thick = L.top - L.bottom > 8 * b;
      let y: number;
      if (thick) {
        const wy = wrap(sp.fy, -st.alt);
        y = wy;
        if (st.alt + y > L.top || st.alt + y < L.bottom) return;
      } else {
        y = L.bottom + sp.fy * (L.top - L.bottom) - st.alt;
      }
      const dx = x - cam.x;
      const dy = y - cam.y;
      const dz = z - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let a = 0.85;
      // 近すぎる雲は透明にして、通りぬける感じに
      a *= smooth(sp.size * 0.15, sp.size * 0.9, d);
      // 箱のはしでパッと消えないように
      a *= 1 - smooth(0.7 * b, b, Math.max(Math.abs(x), Math.abs(z)));
      // 宇宙から遠く見下ろしているときは雲を出さない（惑星の模様に任せる）
      a *= 1 - smooth(L.top + 60, L.top + 180, st.alt);
      if (a < 0.004) return;
      const vf = L.hot ? 0.5 + 0.5 * Math.sin(sp.fx * 40 + this.time * 0.3) : Math.pow(sp.fy, 0.7);
      const c = new Color(L.shade).lerp(new Color(L.color), vf);
      let light = L.hot ? 0.25 + 1.1 * env.glow : 0.32 + 1.05 * sunI * (0.6 + 0.5 * vf);
      if (this.flash > 0.02) {
        const fd = Math.hypot(x - flashPos.x, y - flashPos.y, z - flashPos.z);
        light += this.flash * 2.2 * Math.max(0, 1 - fd / 14);
      }
      c.multiplyScalar(light);
      if (!L.hot) c.lerp(glow, env.glow * 0.7);
      items.push({ i, d, x, y, z, a: L.hot ? a * 0.8 : a, c, s: sp.size, r: sp.rot + this.time * sp.spin, st: sp.stretch });
    });
    items.sort((p, q) => q.d - p.d);
    items.forEach((it, k) => {
      cen[k * 3] = it.x;
      cen[k * 3 + 1] = it.y;
      cen[k * 3 + 2] = it.z;
      size[k] = it.s;
      col[k * 3] = it.c.r;
      col[k * 3 + 1] = it.c.g;
      col[k * 3 + 2] = it.c.b;
      alpha[k] = it.a;
      rot[k] = it.r;
      stretch[k] = it.st;
    });
    geo.instanceCount = items.length;
    for (const n of ['aCenter', 'aSize', 'aColor', 'aAlpha', 'aRot', 'aStretch']) geo.attributes[n].needsUpdate = true;
    const u = mesh.material.uniforms;
    u.uFogColor.value.copy((this.scene.fog as FogExp2).color);
    u.uFogDensity.value = env.fogDensity * (0.6 + 0.4 * (1 - inCloud));
  }

  private updateStreaks(def: DiveDef, dt: number, fallRate: number, plasma: number, inCloud: number, st: DiveState): void {
    const N = this.streakPts.length / 3;
    const p = this.streakPts;
    const out = this.streaks.geometry.attributes.position.array as Float32Array;
    const vis = 0.03 + 0.22 * smooth(0, 3, Math.log10(1 + fallRate * 50));
    const v = st.land ? 0 : vis;
    const len = Math.min(0.018, 0.0015 + v * 0.04);
    for (let i = 0; i < N; i++) {
      p[i * 3 + 1] += v * dt;
      if (p[i * 3 + 1] > 0.04) p[i * 3 + 1] -= 0.08;
      const x = p[i * 3];
      const y = p[i * 3 + 1];
      const z = p[i * 3 + 2];
      out.set([x, y, z, x, y - len, z], i * 6);
    }
    this.streaks.geometry.attributes.position.needsUpdate = true;
    const m = this.streaks.material;
    const base = def.particles ? 0.03 + inCloud * 0.4 : 0.02;
    m.opacity = st.land || def.smallBody ? 0 : Math.min(0.85, base * (def.entry && st.alt > def.entry[0] ? 0.3 : 1) + plasma * 0.8);
    m.color.set(plasma > 0.2 ? '#ffc890' : def.particles ?? '#ffffff');
  }

  // ───────────────────────── 画面の文字 ─────────────────────────

  private updateHud(def: DiveDef, st: DiveState): void {
    const rows: Array<[string, string, string?]> = [];
    if (this.walking && def.smallBody) {
      const W = this.walk;
      const g = def.gravity / 9.81;
      const air = Math.max(0, (W.y - (this.terrainSample!(W.x, W.z) + PELVIS)) * 1000);
      // （スマホでは 上の 4 つだけ 見せる）
      rows.push(['{重力|じゅうりょく}', `{地球|ちきゅう}の ${jpNum(Math.round(1 / g / 1000) * 1000)}ぶんの1`]);
      rows.push(['いまの {高|たか}さ', air >= 1000 ? `${fmt(air / 1000, 2)} km` : `${fmt(air, air < 10 ? 1 : 0)} m`]);
      if (!W.ground || W.escape) rows.push(['ういている じかん', elapsedText(W.air), this.warp > 1.5 ? `はやおくり ×${Math.round(this.warp)}` : undefined]);
      else rows.push(['ジャンプ', W.best > 0 ? `さいこう ${fmt(W.best, W.best < 10 ? 1 : 0)} m` : 'まだ とんでいない', W.bestAir > 0 ? `${elapsedText(W.bestAir)} ういていた` : undefined]);
      rows.push(['にげだす はやさ', `{秒速|びょうそく} ${fmt(this.escapeSpeed(def) * 100)} cm`, 'これより はやいと もどれない']);
      rows.push(['30kgの{子|こ}の おもさ', `${fmt(30_000 * g, 1)} g`, '1{円玉|えんだま}より かるい']);
      rows.push(['{着陸|ちゃくりく}した {場所|ばしょ}から', `${fmt(Math.hypot(W.x, W.z) * 1000)} m`]);
    } else if (this.walking) {
      const W = this.walk;
      const g = def.gravity / 9.81;
      const atm = atmosphereAt(def, 0);
      const air = Math.max(0, (W.y - (this.terrainSample!(W.x, W.z) + PELVIS)) * 1000);
      rows.push(['{重力|じゅうりょく}', `{地球|ちきゅう}の ${fmt(g, 2)}{倍|ばい}`, g < 0.2 ? `（${Math.round(1 / g)}ぶんの1）` : undefined]);
      rows.push(['30kgの{子|こ}の おもさ', `${fmt(30 * g, 1)} kg`]);
      if (def.canFly) rows.push(['とんだ {高|たか}さ', W.best > 0 ? `さいこう ${fmt(W.best, W.best < 10 ? 1 : 0)} m` : 'まだ とんでいない', '{地球|ちきゅう}では とべない']);
      else rows.push(['ジャンプ', W.best > 0 ? `さいこう ${fmt(W.best, 1)} m` : 'まだ とんでいない', `{地球|ちきゅう}なら ${fmt(EARTH_JUMP, 1)} m`]);
      rows.push(['いまの {高|たか}さ', `${fmt(air, 1)} m`]);
      rows.push(['おんど', temperatureText(atm.celsius)]);
      rows.push(['{着陸|ちゃくりく}した {場所|ばしょ}から', `${fmt(Math.hypot(W.x, W.z) * 1000)} m`]);
    } else {
      const atm = atmosphereAt(def, st.alt);
      const p = pressureText(atm.bar);
      rows.push(['たかさ', altitudeText(def, st.alt, st.land)]);
      rows.push(['{気圧|きあつ}', p.main, p.sub]);
      rows.push(['おんど', temperatureText(atm.celsius)]);
      rows.push(['はやさ', speedText(st.speed)]);
      rows.push(['ほんとうの じかん', elapsedText(st.real)]);
    }
    setHtml(
      $('dv-gauges'),
      rows.map(([l, v, sub]) => `<div><dt>${ruby(l)}</dt><dd>${ruby(v)}${sub ? `<small>${ruby(sub)}</small>` : ''}</dd></div>`).join(''),
    );
    $('dv-guess').hidden = !st.guess || this.walking;
    // 動画のような まんなかの数字（雲まで ○○ km・時速 ○○ km・ひとこと）
    const showCount = !this.walking && !st.land && !st.done;
    // 着陸したら 大きな文字は 上へ（宇宙飛行士に かさならない）
    $('dv-big').classList.toggle('up', !showCount);
    $('dv-count').hidden = !showCount;
    if (showCount) {
      setHtml($('dv-count-main'), ruby(countText(def, st.alt)));
      setHtml($('dv-count-speed'), ruby(kmhText(st.speed)));
      if (st.lineIndex !== this.lastLine) {
        this.lastLine = st.lineIndex;
        this.lineAge = 0;
        setHtml($('dv-count-line'), st.lineIndex >= 0 ? ruby(def.keys[st.lineIndex].line ?? '') : '');
      }
      $('dv-count-line').classList.toggle('show', st.lineIndex >= 0 && this.lineAge < 9);
    }
    $('dv-walk').hidden = !(def.terrain && st.land) || this.walking;
    if (this.walking) {
      $('dv-end').hidden = true;
      return;
    }

    // 深さゲージ
    const marks = $('dv-marks');
    if (marks.dataset.def !== def.id) {
      marks.dataset.def = def.id;
      marks.replaceChildren();
      const n = def.keys.length - 1;
      def.keys.forEach((k, i) => {
        if (!k.gauge) return;
        const d = document.createElement('div');
        d.className = 'dv-mark';
        d.style.top = `${(i / n) * 100}%`;
        d.dataset.i = String(i);
        d.innerHTML = `<span>${ruby(k.gauge)}</span>`;
        marks.appendChild(d);
      });
    }
    const n = def.keys.length - 1;
    $('dv-marker').style.top = `${(st.gaugePos / n) * 100}%`;
    marks.querySelectorAll<HTMLElement>('.dv-mark').forEach((m) => m.classList.toggle('past', Number(m.dataset.i) <= st.keyIndex));

    // 字幕
    if (st.captionIndex !== this.lastCaption) {
      this.lastCaption = st.captionIndex;
      const cap = $('dv-caption');
      const k = st.captionIndex >= 0 ? def.keys[st.captionIndex] : null;
      cap.classList.remove('show');
      if (k?.title) {
        void cap.offsetWidth;
        $('dv-cap-title').innerHTML = ruby(k.title);
        $('dv-cap-text').innerHTML = ruby(k.text ?? '');
        cap.classList.add('show');
      }
    }
    // 大きな数字
    if (st.keyIndex !== this.lastKey) {
      const prev = this.lastKey;
      this.lastKey = st.keyIndex;
      const k = def.keys[st.keyIndex];
      if (k.big && prev !== -1) {
        const big = $('dv-big');
        big.classList.remove('show');
        void big.offsetWidth;
        big.innerHTML = ruby(k.big);
        big.classList.add('show');
      }
    }
    $('dv-end').hidden = !st.done;
  }
}

function setHtml(el: HTMLElement, html: string): void {
  if (el.dataset.h !== html) {
    el.innerHTML = html;
    el.dataset.h = html;
  }
}
