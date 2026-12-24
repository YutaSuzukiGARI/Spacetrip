/**
 * 立体の雲（レイマーチング）。
 *
 * 画面の 1 ピクセルごとに、目から 雲の層の中へ 光の すじを のばして、
 * 雲の こさを すこしずつ たしていく。太陽の光が 雲の中を とおるときの かげ、
 * ふちが 光る「シルバーライニング」、いなずまの光も 計算する。
 *
 * - 雲の形は 3D の もようテクスチャ（Perlin-Worley ノイズ）から つくる
 * - 星は まるいので、層は「放物面」で 近似する（近くでは 球とほぼ おなじ）
 * - 重いので、画面の半分の大きさで 計算してから 引きのばして かさねる
 * - 宇宙飛行士より 手前には 雲を かかない（体が かくれない）
 */
import {
  BufferGeometry,
  Color,
  CustomBlending,
  Data3DTexture,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  Matrix3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RGFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import type { CloudLayer, DiveDef } from './dives';
import { mulberry32 } from '../scene/noise';

/** 立体の雲で かく層か（熱で光るガスや、ぶあつい もやは べつの方法で かく） */
export function isVolumetric(layer: CloudLayer): boolean {
  return !layer.hot && layer.top - layer.bottom <= 80 && layer.amount > 0.05;
}

const MAX_LAYERS = 4;

// ───────────────────────── 3D の もよう ─────────────────────────

/** くりかえしても つなぎめが 見えない Worley ノイズ（1 = 点の上） */
function worley(N: number, cells: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const pts = new Float32Array(cells * cells * cells * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = rnd();
  const out = new Float32Array(N * N * N);
  const s = cells / N;
  let o = 0;
  for (let z = 0; z < N; z++) {
    const pz = (z + 0.5) * s;
    const cz = Math.floor(pz);
    for (let y = 0; y < N; y++) {
      const py = (y + 0.5) * s;
      const cy = Math.floor(py);
      for (let x = 0; x < N; x++) {
        const px = (x + 0.5) * s;
        const cx = Math.floor(px);
        let best = 9;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = cz + dz;
          const iz = (nz + cells) % cells;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            const iy = (ny + cells) % cells;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              const ix = (nx + cells) % cells;
              const k = ((iz * cells + iy) * cells + ix) * 3;
              const ex = nx + pts[k] - px;
              const ey = ny + pts[k + 1] - py;
              const ez = nz + pts[k + 2] - pz;
              const d = ex * ex + ey * ey + ez * ez;
              if (d < best) best = d;
            }
          }
        }
        out[o++] = 1 - Math.min(1, Math.sqrt(best));
      }
    }
  }
  return out;
}

/** くりかえしても つなぎめが 見えない パーリンノイズ（だいたい −1〜1） */
function perlin(N: number, period: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const g = new Float32Array(period * period * period * 3);
  for (let i = 0; i < g.length; i += 3) {
    const th = rnd() * Math.PI * 2;
    const z = rnd() * 2 - 1;
    const r = Math.sqrt(1 - z * z);
    g[i] = r * Math.cos(th);
    g[i + 1] = r * Math.sin(th);
    g[i + 2] = z;
  }
  const out = new Float32Array(N * N * N);
  const s = period / N;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const dot = (ix: number, iy: number, iz: number, fx: number, fy: number, fz: number) => {
    const k = ((((iz % period) * period + (iy % period)) * period + (ix % period)) * 3) | 0;
    return g[k] * fx + g[k + 1] * fy + g[k + 2] * fz;
  };
  let o = 0;
  for (let z = 0; z < N; z++) {
    const pz = (z + 0.5) * s;
    const iz = Math.floor(pz);
    const fz = pz - iz;
    const wz = fade(fz);
    for (let y = 0; y < N; y++) {
      const py = (y + 0.5) * s;
      const iy = Math.floor(py);
      const fy = py - iy;
      const wy = fade(fy);
      for (let x = 0; x < N; x++) {
        const px = (x + 0.5) * s;
        const ix = Math.floor(px);
        const fx = px - ix;
        const wx = fade(fx);
        const x0 = dot(ix, iy, iz, fx, fy, fz) + wx * (dot(ix + 1, iy, iz, fx - 1, fy, fz) - dot(ix, iy, iz, fx, fy, fz));
        const x1 = dot(ix, iy + 1, iz, fx, fy - 1, fz) + wx * (dot(ix + 1, iy + 1, iz, fx - 1, fy - 1, fz) - dot(ix, iy + 1, iz, fx, fy - 1, fz));
        const x2 = dot(ix, iy, iz + 1, fx, fy, fz - 1) + wx * (dot(ix + 1, iy, iz + 1, fx - 1, fy, fz - 1) - dot(ix, iy, iz + 1, fx, fy, fz - 1));
        const x3 =
          dot(ix, iy + 1, iz + 1, fx, fy - 1, fz - 1) + wx * (dot(ix + 1, iy + 1, iz + 1, fx - 1, fy - 1, fz - 1) - dot(ix, iy + 1, iz + 1, fx, fy - 1, fz - 1));
        const y0 = x0 + wy * (x1 - x0);
        const y1 = x2 + wy * (x3 - x2);
        out[o++] = y0 + wz * (y1 - y0);
      }
    }
  }
  return out;
}

function normalize01(a: Float32Array): void {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of a) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const k = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k;
}

let noiseCache: Data3DTexture | null = null;

/**
 * R：Perlin-Worley（もこもこした 雲の かたまり）
 * G：こまかい Worley（ふちを けずって、わたのように する）
 */
export function cloudNoise(N = 64): Data3DTexture {
  if (noiseCache) return noiseCache;
  const p1 = perlin(N, 4, 11);
  const p2 = perlin(N, 8, 12);
  const p3 = perlin(N, 16, 13);
  const w4 = worley(N, 4, 21);
  const w8 = worley(N, 8, 22);
  const w16 = worley(N, 16, 23);
  const n = N * N * N;
  const per = new Float32Array(n);
  const base = new Float32Array(n);
  const det = new Float32Array(n);
  for (let i = 0; i < n; i++) per[i] = p1[i] + 0.5 * p2[i] + 0.25 * p3[i];
  normalize01(per);
  for (let i = 0; i < n; i++) {
    const wf = w4[i] * 0.625 + w8[i] * 0.25 + w16[i] * 0.125;
    // パーリンの値を、Worley 〜 1 の あいだに おしこめる（もこもこ ＋ ゆらぎ）
    base[i] = wf + per[i] * (1 - wf) * 0.9 - 0.25 * (1 - per[i]);
    det[i] = w8[i] * 0.55 + w16[i] * 0.3 + w4[i] * 0.15;
  }
  normalize01(base);
  normalize01(det);
  const data = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) {
    data[i * 2] = Math.round(base[i] * 255);
    data[i * 2 + 1] = Math.round(det[i] * 255);
  }
  const t = new Data3DTexture(data, N, N, N);
  t.format = RGFormat;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  noiseCache = t;
  return t;
}

// ───────────────────────── シェーダー ─────────────────────────

const SHARED = /* glsl */ `
  #define MAX_LAYERS ${MAX_LAYERS}
  uniform vec2 uProjScale;
  uniform mat3 uCamRot;
  uniform vec3 uUp;
  uniform float uH0;
  uniform float uRho;
  uniform float uNear;
  uniform float uFloor;
  uniform int uCount;
  uniform float uBot[MAX_LAYERS];
  uniform float uTop[MAX_LAYERS];
  uniform float uMaxDist[MAX_LAYERS];
  varying vec2 vUv;

  vec3 viewRay(vec2 uv) {
    vec2 n = (uv * 2.0 - 1.0) * uProjScale;
    return normalize(uCamRot * vec3(n, -1.0));
  }

  // 高さ h(t) = h0 + mu t + a t²（a = (1 − mu²) / 2ρ）が H になる t
  bool shellRoots(float H, float mu, float a, out float r1, out float r2) {
    float c = uH0 - H;
    float disc = mu * mu - 4.0 * a * c;
    if (disc < 0.0) return false;
    float s = sqrt(disc);
    float q = -0.5 * (mu + (mu >= 0.0 ? s : -s));
    float ra = q / a;
    float rb = abs(q) > 1e-12 ? c / q : 1e30;
    r1 = min(ra, rb);
    r2 = max(ra, rb);
    return true;
  }

  // 光のすじが 層 [Hb, Ht] の中を とおる 最初の区間
  vec2 layerSpan(float Hb, float Ht, float mu, float a, float tMin, float tMax) {
    float u1, u2, l1, l2;
    if (!shellRoots(Ht, mu, a, u1, u2)) return vec2(1.0, 0.0);
    float s0 = max(u1, tMin);
    float s1 = min(u2, tMax);
    if (shellRoots(Hb, mu, a, l1, l2)) {
      if (s0 < l1) s1 = min(s1, l1);
      else if (s0 < l2) s0 = l2;
    }
    return vec2(s0, s1);
  }

  // 地面（ground のときだけ）にぶつかる t
  float floorHit(float mu, float a) {
    float r1, r2;
    if (uFloor > -1e5 && uH0 > uFloor && shellRoots(uFloor, mu, a, r1, r2) && r1 > 0.0) return r1;
    return 1e30;
  }
`;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const MARCH_FRAG = /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  ${SHARED}
  uniform sampler3D uNoise;
  uniform vec3 uCamPos;
  uniform vec2 uOffset;
  uniform float uCov[MAX_LAYERS];
  uniform float uExt[MAX_LAYERS];
  uniform float uTile[MAX_LAYERS];
  uniform float uFlat[MAX_LAYERS];
  uniform vec3 uColTop[MAX_LAYERS];
  uniform vec3 uColBot[MAX_LAYERS];
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uAmbTop;
  uniform vec3 uAmbBot;
  uniform vec3 uFogCol;
  uniform float uFogDen;
  uniform vec3 uFlashPos;
  uniform float uFlash;
  uniform float uFlashR;
  uniform float uFade;
  uniform float uSharp;
  uniform float uFrame;
  uniform int uSteps;
  uniform int uLightSteps;

  // 歩はばを ピクセルごとに ずらす（しま模様が 出ないよう、規則のない ばらつき）
  float jitterAt(vec2 p, float f) {
    vec3 q = fract(vec3(p.xyx + f * 17.31) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  // 雲の こさ（0〜1）。hf = 層の中の高さ（0 = 下、1 = 上）
  float density(vec3 p, float hh, int li, float fine) {
    float Hb = uBot[li];
    float Ht = uTop[li];
    float hf = (hh - Hb) / (Ht - Hb);
    if (hf <= 0.0 || hf >= 1.0) return 0.0;
    float tile = uTile[li];
    vec3 q = vec3(p.x + uOffset.x, hh * (2.2 + uFlat[li] * 3.0), p.z + uOffset.y) / tile;
    // 大きな「天気」：雲が多い ところと 少ない ところ
    float wx = texture(uNoise, vec3(q.xz * 0.11, 0.37)).r;
    float cov = clamp(uCov[li] * (0.45 + 1.1 * wx), 0.0, 1.0);
    // 層の中の形：下は ひらたく、上は まるく もこもこ
    float shape = smoothstep(0.0, mix(0.25, 0.08, uFlat[li]), hf) * (1.0 - smoothstep(mix(0.45, 0.8, uFlat[li]), 1.0, hf));
    // 大きな もこもこ ＋ 中くらいの もこもこ（近づいても のっぺりしない）
    float base = texture(uNoise, q).r;
    if (fine > -0.5) base = base * 0.6 + texture(uNoise, q * 3.3 + vec3(0.13, 0.41, 0.77)).r * 0.4;
    // 高さで「雲の量」を へらす（うすい もやではなく、くっきりした 雲の かたまりに なる）
    float covH = cov * shape;
    float d = clamp((base - (1.0 - covH)) * uSharp, 0.0, 1.0);
    if (fine > 0.01 && d > 0.0) {
      float det = texture(uNoise, q * 4.1 + vec3(0.31, 0.17, 0.53)).g;
      float er = mix(1.0 - det, det, clamp(hf * 2.0, 0.0, 1.0)) * 0.42 * fine;
      d = clamp((d - er) / (1.0 - er), 0.0, 1.0);
      if (fine > 0.3 && d > 0.0) {
        // いちばん こまかい ふち（カリフラワーのような でこぼこ）
        float det2 = texture(uNoise, q * 13.7 + vec3(0.71, 0.29, 0.11)).g;
        float er2 = det2 * 0.3 * fine;
        d = clamp((d - er2) / (1.0 - er2), 0.0, 1.0);
      }
    }
    return d;
  }

  float hg(float c, float g) {
    float g2 = g * g;
    return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
  }

  void main() {
    vec3 d = viewRay(vUv);
    float mu = dot(d, uUp);
    float a = max((1.0 - mu * mu) / (2.0 * uRho), 1e-12);
    float tEnd = floorHit(mu, a);
    float muL = dot(uSunDir, uUp);
    float cosS = dot(d, uSunDir);
    float phase = mix(1.0, 0.6 * hg(cosS, 0.6) + 0.4 * hg(cosS, -0.2), 0.45);
    float jitter = jitterAt(gl_FragCoord.xy, uFrame);

    // 層を 近い じゅんに ならべる
    vec2 span[MAX_LAYERS];
    int idx[MAX_LAYERS];
    int n = 0;
    for (int i = 0; i < MAX_LAYERS; i++) {
      if (i >= uCount) break;
      vec2 s = layerSpan(uBot[i], uTop[i], mu, a, uNear, min(tEnd, uMaxDist[i]));
      if (s.y > s.x) {
        span[n] = s;
        idx[n] = i;
        n++;
      }
    }
    for (int i = 0; i < MAX_LAYERS - 1; i++) {
      for (int j = 0; j < MAX_LAYERS - 1; j++) {
        if (j + 1 < n && span[j + 1].x < span[j].x) {
          vec2 ts = span[j]; span[j] = span[j + 1]; span[j + 1] = ts;
          int ti = idx[j]; idx[j] = idx[j + 1]; idx[j + 1] = ti;
        }
      }
    }

    vec3 col = vec3(0.0);
    float T = 1.0;
    for (int k = 0; k < MAX_LAYERS; k++) {
      if (k >= n || T < 0.02) break;
      int li = idx[k];
      float t0 = span[k].x;
      float t1 = span[k].y;
      float Hb = uBot[li];
      float Ht = uTop[li];
      float ext = uExt[li];
      float thick = Ht - Hb;
      float steps = float(uSteps);
      // 近くは こまかく、とおくは あらく（きょりに ひれいした 歩はば）
      float ta = max(t0, 0.02 * thick);
      float lr = log(max(t1, ta * 1.0001) / ta);
      float lStep = thick * 0.02;
      for (int s = 0; s < 64; s++) {
        if (s >= uSteps || T < 0.02) break;
        float t = ta * exp(lr * (float(s) + jitter) / steps);
        float dt = t * lr / steps;
        vec3 p = uCamPos + d * t;
        float hh = uH0 + mu * t + a * t * t;
        // こまかい もようは 近くだけ（とおくでは ざらざらに なる）
        float fine = 1.0 - smoothstep(thick * 1.5, thick * 7.0, t);
        float den = density(p, hh, li, fine);
        // とおくの雲は うすく（星の もように まかせる）
        den *= 1.0 - smoothstep(uMaxDist[li] * 0.35, uMaxDist[li], t);
        if (den < 0.003) continue;
        float hf = clamp((hh - Hb) / thick, 0.0, 1.0);
        // 太陽の ほうへ すこし すすんで、どれだけ 光が さえぎられるか
        float od = 0.0;
        vec3 lp = p;
        float lh = hh;
        float ls = lStep;
        for (int j = 0; j < 6; j++) {
          if (j >= uLightSteps) break;
          lp += uSunDir * ls;
          lh += muL * ls;
          od += density(lp, lh, li, j == 0 ? 0.0 : -1.0) * ls;
          ls *= 2.2;
        }
        // 雲の中で 光は なんども はねかえるので、かげは うすめに
        float tauL = od * ext * 0.5;
        float beer = 0.65 * exp(-tauL) + 0.35 * exp(-tauL * 0.05);
        float powder = 1.0 - exp(-den * ext * thick * 0.05);
        vec3 alb = mix(uColBot[li], uColTop[li], smoothstep(0.0, 1.0, hf));
        vec3 sunL = uSunCol * beer * phase * mix(0.55, 1.0, powder) * step(-0.2, muL);
        vec3 amb = mix(uAmbBot, uAmbTop, hf) * (0.75 + 0.45 * hf);
        vec3 L = alb * (sunL + amb);
        if (uFlash > 0.001) {
          float fd = length(p - uFlashPos);
          L += vec3(0.8, 0.88, 1.0) * uFlash * 5.0 * exp(-fd / uFlashR);
        }
        // とおくの雲は 空気の色に まぎれる（シーンの もやと おなじ式）
        float f = 1.0 - exp(-uFogDen * uFogDen * t * t);
        L = mix(L, uFogCol, clamp(f, 0.0, 1.0));
        float sigma = den * ext;
        float Ts = exp(-sigma * dt);
        col += T * L * (1.0 - Ts);
        T *= Ts;
      }
    }
    float alpha = (1.0 - T) * uFade;
    gl_FragColor = vec4(col * uFade, alpha);
  }
`;

const COMP_FRAG = /* glsl */ `
  precision highp float;
  ${SHARED}
  uniform sampler2D uTex;
  uniform vec2 uTexel;
  uniform vec3 uCamFwd;
  uniform float uLogFC;

  vec3 toSRGB(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  void main() {
    // ほんの すこし ぼかして、ざらざらを おさえる
    vec4 c = texture2D(uTex, vUv) * 0.6;
    c += texture2D(uTex, vUv + vec2(uTexel.x, uTexel.y) * 0.5) * 0.1;
    c += texture2D(uTex, vUv + vec2(-uTexel.x, uTexel.y) * 0.5) * 0.1;
    c += texture2D(uTex, vUv + vec2(uTexel.x, -uTexel.y) * 0.5) * 0.1;
    c += texture2D(uTex, vUv + vec2(-uTexel.x, -uTexel.y) * 0.5) * 0.1;
    if (c.a < 0.003) discard;
    vec3 d = viewRay(vUv);
    float mu = dot(d, uUp);
    float a = max((1.0 - mu * mu) / (2.0 * uRho), 1e-12);
    float tEnd = floorHit(mu, a);
    float tIn = 1e30;
    for (int i = 0; i < MAX_LAYERS; i++) {
      if (i >= uCount) break;
      vec2 s = layerSpan(uBot[i], uTop[i], mu, a, uNear, min(tEnd, uMaxDist[i]));
      if (s.y > s.x) tIn = min(tIn, s.x);
    }
    if (tIn > 1e29) tIn = uNear;
    float z = max(1e-4, tIn * dot(d, uCamFwd));
    gl_FragDepth = log2(1.0 + z) * uLogFC * 0.5;
    vec3 rgb = toSRGB(c.rgb / c.a) * c.a;
    gl_FragColor = vec4(rgb, c.a);
  }
`;

function fullscreenTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

export interface CloudFrame {
  camera: PerspectiveCamera;
  /** 宇宙飛行士より 手前は かかない [km] */
  near: number;
  /** カメラの高さ（基準面から） [km] */
  camAlt: number;
  /** 歩いた ぶんの ずれ [km] */
  px: number;
  pz: number;
  sunDir: Vector3;
  sunCol: Color;
  ambTop: Color;
  ambBot: Color;
  fogCol: Color;
  fogDen: number;
  flashPos: Vector3;
  flash: number;
  time: number;
  /** 0〜1：宇宙から 近づくときに だんだん 出す */
  fade: number;
}

export class CloudVolume {
  private rt: WebGLRenderTarget;
  private march: ShaderMaterial;
  private comp: ShaderMaterial;
  private marchScene = new Scene();
  private compScene = new Scene();
  private ortho = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private frameNo = 0;
  private wind = 0.15;
  private layers: CloudLayer[] = [];
  private shared: Record<string, { value: unknown }>;
  private size = new Vector2();
  private camRot = new Matrix3();
  private prevClear = new Color();
  /** 雲を 計算する ピクセルの数の 上限（重くなりすぎないように） */
  private readonly budget: number;

  constructor(lowDetail: boolean) {
    this.budget = lowDetail ? 110_000 : 250_000;
    this.rt = new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter });
    const arr = (v: number) => new Array<number>(MAX_LAYERS).fill(v);
    const varr = () => Array.from({ length: MAX_LAYERS }, () => new Vector3());
    this.shared = {
      uProjScale: { value: new Vector2(1, 1) },
      uCamRot: { value: null },
      uUp: { value: new Vector3(0, 1, 0) },
      uH0: { value: 0 },
      uRho: { value: 1000 },
      uNear: { value: 0.003 },
      uFloor: { value: -1e6 },
      uCount: { value: 0 },
      uBot: { value: arr(0) },
      uTop: { value: arr(1) },
      uMaxDist: { value: arr(100) },
    };
    this.march = new ShaderMaterial({
      uniforms: {
        ...this.shared,
        uNoise: { value: null },
        uCamPos: { value: new Vector3() },
        uOffset: { value: new Vector2() },
        uCov: { value: arr(0.5) },
        uExt: { value: arr(1) },
        uTile: { value: arr(30) },
        uFlat: { value: arr(0) },
        uColTop: { value: varr() },
        uColBot: { value: varr() },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSunCol: { value: new Vector3(1, 1, 1) },
        uAmbTop: { value: new Vector3() },
        uAmbBot: { value: new Vector3() },
        uFogCol: { value: new Vector3() },
        uFogDen: { value: 0 },
        uFlashPos: { value: new Vector3() },
        uFlash: { value: 0 },
        uFlashR: { value: 10 },
        uFade: { value: 1 },
        uSharp: { value: 7 },
        uFrame: { value: 0 },
        uSteps: { value: lowDetail ? 22 : 32 },
        uLightSteps: { value: lowDetail ? 3 : 4 },
      },
      vertexShader: VERT,
      fragmentShader: MARCH_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.comp = new ShaderMaterial({
      uniforms: {
        ...this.shared,
        uTex: { value: this.rt.texture },
        uTexel: { value: new Vector2() },
        uCamFwd: { value: new Vector3() },
        uLogFC: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: COMP_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    const tri = fullscreenTriangle();
    const m1 = new Mesh(tri, this.march);
    m1.frustumCulled = false;
    this.marchScene.add(m1);
    const m2 = new Mesh(tri, this.comp);
    m2.frustumCulled = false;
    this.compScene.add(m2);
  }

  /** この星の雲の層を セットする。立体で かく層が ないときは false */
  setDive(def: DiveDef): boolean {
    this.layers = def.datum === 'star' || def.smallBody ? [] : def.clouds.filter(isVolumetric).slice(0, MAX_LAYERS);
    const n = this.layers.length;
    this.shared.uCount.value = n;
    if (!n) return false;
    this.march.uniforms.uNoise.value = cloudNoise();
    const u = this.march.uniforms;
    const bot = this.shared.uBot.value as number[];
    const top = this.shared.uTop.value as number[];
    const maxD = this.shared.uMaxDist.value as number[];
    this.layers.forEach((L, i) => {
      const thick = L.top - L.bottom;
      bot[i] = L.bottom;
      top[i] = L.top;
      maxD[i] = Math.min(900, Math.max(160, thick * 32));
      // うすい層ほど きりのように こく、雲の量で すきまを きめる
      (u.uCov.value as number[])[i] = Math.min(0.85, 0.2 + 0.4 * L.amount);
      // すじ雲（量が すくない層）は うすく すける
      (u.uExt.value as number[])[i] = (90 / thick) * Math.min(1.4, 0.5 + 0.6 * L.amount) * (L.amount < 0.5 ? L.amount * 1.5 : 1);
      (u.uTile.value as number[])[i] = Math.min(160, Math.max(4, thick * 6));
      // 雲が すくない層（すじ雲）は ひらたく
      (u.uFlat.value as number[])[i] = L.amount < 0.5 ? 1 : 0.25;
      const ct = new Color(L.color);
      const cb = new Color(L.shade).lerp(ct, 0.25);
      (u.uColTop.value as Vector3[])[i].set(ct.r, ct.g, ct.b);
      (u.uColBot.value as Vector3[])[i].set(cb.r, cb.g, cb.b);
    });
    this.shared.uFloor.value = def.datum === 'ground' ? 0 : -1e6;
    this.shared.uRho.value = def.radiusKm;
    this.wind = def.id === 'saturn' ? 0.5 : def.id === 'neptune' ? 0.4 : def.id === 'jupiter' ? 0.15 : 0.03;
    return true;
  }

  /** この高さで 立体の雲を かく必要が あるか */
  activeAt(alt: number): number {
    if (!this.layers.length) return 0;
    const top = Math.max(...this.layers.map((l) => l.top));
    const thick = Math.max(...this.layers.map((l) => l.top - l.bottom));
    const reach = Math.max(60, thick * 10);
    return 1 - smooth(top + reach * 0.4, top + reach, alt);
  }

  render(r: WebGLRenderer, f: CloudFrame): void {
    if (!this.layers.length || f.fade <= 0.001) return;
    const cam = f.camera;
    const bw = r.getDrawingBufferSize(this.size);
    const scale = Math.min(0.5, Math.sqrt(this.budget / Math.max(1, bw.x * bw.y)));
    const w = Math.max(2, Math.round(bw.x * scale));
    const h = Math.max(2, Math.round(bw.y * scale));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);

    // カメラの位置：星の中心から 見た 上の向きと 高さ（倍精度で 計算）
    const R = this.shared.uRho.value as number;
    const cx = cam.position.x + f.px;
    const cy = cam.position.y + f.camAlt + R;
    const cz = cam.position.z + f.pz;
    const rho = Math.sqrt(cx * cx + cy * cy + cz * cz);
    (this.shared.uUp.value as Vector3).set(cx / rho, cy / rho, cz / rho);
    this.shared.uH0.value = rho - R;
    this.shared.uRho.value = R;
    this.shared.uNear.value = f.near;
    const pe = cam.projectionMatrix.elements;
    (this.shared.uProjScale.value as Vector2).set(1 / pe[0], 1 / pe[5]);
    this.shared.uCamRot.value = this.camRot.setFromMatrix4(cam.matrixWorld);

    const u = this.march.uniforms;
    (u.uCamPos.value as Vector3).set(cam.position.x + f.px, cam.position.y, cam.position.z + f.pz);
    (u.uOffset.value as Vector2).set(f.time * this.wind, f.time * this.wind * 0.12);
    (u.uSunDir.value as Vector3).copy(f.sunDir);
    (u.uSunCol.value as Vector3).set(f.sunCol.r, f.sunCol.g, f.sunCol.b);
    (u.uAmbTop.value as Vector3).set(f.ambTop.r, f.ambTop.g, f.ambTop.b);
    (u.uAmbBot.value as Vector3).set(f.ambBot.r, f.ambBot.g, f.ambBot.b);
    (u.uFogCol.value as Vector3).set(f.fogCol.r, f.fogCol.g, f.fogCol.b);
    u.uFogDen.value = f.fogDen;
    (u.uFlashPos.value as Vector3).set(f.flashPos.x + f.px, f.flashPos.y, f.flashPos.z + f.pz);
    u.uFlash.value = f.flash;
    u.uFade.value = f.fade;
    u.uFrame.value = this.frameNo++ % 64;

    const c = this.comp.uniforms;
    (c.uTexel.value as Vector2).set(1 / w, 1 / h);
    (c.uCamFwd.value as Vector3).set(0, 0, -1).transformDirection(cam.matrixWorld);
    c.uLogFC.value = 2.0 / (Math.log(cam.far + 1.0) / Math.LN2);

    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear;
    const prevClear = r.getClearColor(this.prevClear);
    const prevAlpha = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(this.marchScene, this.ortho);
    r.setRenderTarget(prevTarget);
    r.setClearColor(prevClear, prevAlpha);
    r.autoClear = false;
    r.render(this.compScene, this.ortho as Camera);
    r.autoClear = prevAuto;
  }

  dispose(): void {
    this.rt.dispose();
    this.march.dispose();
    this.comp.dispose();
  }
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
