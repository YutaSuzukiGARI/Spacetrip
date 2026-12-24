/**
 * 降下体験で 足の下に見える 星の表面（宇宙から 雲・地面に ちかづくまで）。
 *
 * NASA の地図だけだと、星が画面いっぱいになったとき ぼやけてしまうので、
 * - ガスの星：地図の色を うずのように ながして、こまかい 雲の もようを たす
 * - 岩の星：こまかい でこぼこ（光と かげ）を たす
 * - 地球：海に 太陽が うつる
 * こまかい もようは、画面の 1 ピクセルより 小さくなると 消す（ちらつかない）。
 */
import { Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Texture } from 'three';

export interface PlanetLook {
  /** 0：ガス・雲の星（うずを ながす）、1：岩の星（でこぼこ） */
  kind: 0 | 1;
  /** 地図を ながす 強さ */
  warp: number;
  /** こまかい もようの こさ */
  detail: number;
  /** でこぼこの 強さ */
  bump: number;
  /** 昼と夜の さかいめの やわらかさ（空気が こいほど やわらかい） */
  wrap: number;
  /** ふちが 暗くなる（ガスの星） */
  limb: number;
  /** ふちの もやの色と こさ */
  haze: string;
  hazeStrength: number;
}

const GAS = { kind: 0, bump: 0, wrap: 0.12, limb: 0.55 } as const;
const ROCK = { kind: 1, warp: 0, wrap: 0, limb: 0 } as const;

export const PLANET_LOOKS: Readonly<Record<string, PlanetLook>> = {
  jupiter: { ...GAS, warp: 0.7, detail: 0.14, haze: '#d8c8b0', hazeStrength: 0.35 },
  saturn: { ...GAS, warp: 0.35, detail: 0.07, haze: '#e8dcc0', hazeStrength: 0.4 },
  uranus: { ...GAS, warp: 0.12, detail: 0.035, haze: '#c8f0f4', hazeStrength: 0.55 },
  neptune: { ...GAS, warp: 0.35, detail: 0.07, haze: '#8fb4ff', hazeStrength: 0.5 },
  venus: { ...GAS, warp: 0.45, detail: 0.06, wrap: 0.2, limb: 0.35, haze: '#fff0c8', hazeStrength: 0.45 },
  titan: { ...GAS, warp: 0.08, detail: 0.02, wrap: 0.3, limb: 0.2, haze: '#e8a050', hazeStrength: 0.7 },
  earth: { ...ROCK, detail: 0.05, bump: 0.6, wrap: 0.06, haze: '#7fb0ff', hazeStrength: 0.45 },
  mars: { ...ROCK, detail: 0.12, bump: 1.2, wrap: 0.03, haze: '#e0a080', hazeStrength: 0.18 },
  moon: { ...ROCK, detail: 0.14, bump: 1.5, haze: '#000000', hazeStrength: 0 },
  mercury: { ...ROCK, detail: 0.14, bump: 1.5, haze: '#000000', hazeStrength: 0 },
  pluto: { ...ROCK, detail: 0.1, bump: 1.0, wrap: 0.02, haze: '#9ec4ff', hazeStrength: 0.3 },
};

const NOISE = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float a = mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x);
    float b = mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x);
    float c = mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x);
    float d = mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x);
    return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
  }
  const mat3 ROT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  // 画面の 1 ピクセルより こまかい だんは 消す（fw = 1 ピクセルあたりの 角度）
  float fbmAA(vec3 p, float freq, int oct, float fw) {
    float a = 0.5;
    float s = 0.0;
    float n = 0.0;
    vec3 q = p * freq;
    for (int i = 0; i < 6; i++) {
      if (i >= oct) break;
      float k = 1.0 - smoothstep(0.2, 0.55, fw * freq);
      s += a * k * (vnoise(q) - 0.5);
      n += a;
      q = ROT3 * q * 2.03;
      freq *= 2.03;
      a *= 0.5;
    }
    return s / n;
  }
`;

export function planetMaterial(id: string, baseColor: string, radiusKm: number): ShaderMaterial {
  const look = PLANET_LOOKS[id] ?? PLANET_LOOKS.moon;
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uRough: { value: null },
        uHasRough: { value: 0 },
        uBase: { value: new Color(baseColor) },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSun: { value: new Color(1, 1, 1) },
        uAmb: { value: new Color(0.02, 0.02, 0.02) },
        uKind: { value: look.kind },
        uWarp: { value: look.warp },
        uDetail: { value: look.detail },
        uBump: { value: look.bump },
        uWrap: { value: look.wrap },
        uLimb: { value: look.limb },
        uHaze: { value: new Color(look.haze) },
        uHazeK: { value: look.hazeStrength },
        uTime: { value: 0 },
        uR: { value: radiusKm },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vObj;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vObj = normalize(position);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform sampler2D uRough;
      uniform float uHasRough;
      uniform vec3 uBase, uSunDir, uSun, uAmb, uHaze;
      uniform float uKind, uWarp, uDetail, uBump, uWrap, uLimb, uHazeK, uTime, uR;
      varying vec2 vUv;
      varying vec3 vObj;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      ${NOISE}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 P = vObj;
        float fw = max(length(fwidth(vObj)), 1e-7);
        vec2 uv = vUv;
        float shade = 0.0;
        float h = 0.0;
        if (uKind < 0.5) {
          // ガスの星：地図の色を 大小の うずで ながす
          float t = uTime * 0.004;
          vec2 w1 = vec2(fbmAA(P + vec3(t, 0.0, 0.0), 6.0, 3, fw), fbmAA(P + vec3(3.1, 7.7, 1.3), 6.0, 3, fw));
          vec2 w2 = vec2(fbmAA(P + vec3(w1.xyx) * 0.08, 30.0, 3, fw), fbmAA(P + vec3(9.2, 2.3, 5.1) + vec3(w1.yxy) * 0.08, 30.0, 3, fw));
          vec2 w3 = vec2(fbmAA(P + vec3(w2.xyx) * 0.02, 140.0, 3, fw), fbmAA(P + vec3(4.4, 8.1, 0.7) + vec3(w2.yxy) * 0.02, 140.0, 3, fw));
          uv += uWarp * (w1 * vec2(0.05, 0.016) + w2 * vec2(0.016, 0.008) + w3 * vec2(0.004, 0.0025));
          shade = fbmAA(P + vec3(w3.xyx) * 0.004, 600.0, 4, fw);
        } else {
          // 岩の星：こまかい でこぼこ
          h = fbmAA(P, 90.0, 6, fw);
          float r = 0.5 - abs(fbmAA(P + vec3(2.7), 400.0, 4, fw));
          h += 0.35 * r;
          shade = h;
        }
        vec3 col = uHasMap > 0.5 ? texture2D(uMap, uv).rgb : uBase;
        col *= max(0.0, 1.0 + uDetail * 2.4 * shade);

        vec3 N = normalize(vNormalW);
        if (uBump > 0.0) {
          // 高さの かたむきから、ななめの光の かげを つくる
          vec3 dpx = dFdx(vWorld);
          vec3 dpy = dFdy(vWorld);
          // 高さ [km]：もようの はばの 15% くらい
          float hs = h * uBump * uR * 0.0016;
          float dhx = dFdx(hs);
          float dhy = dFdy(hs);
          vec3 r1 = cross(dpy, N);
          vec3 r2 = cross(N, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          vec3 nb = abs(det) * N - grad;
          if (dot(nb, nb) > 1e-20) N = normalize(nb);
        }
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorld);
        float ndl = dot(N, L);
        float ndlG = dot(normalize(vNormalW), L);
        float diff = clamp((ndl + uWrap) / (1.0 + uWrap), 0.0, 1.0);
        // でこぼこの かげは、夜の がわでは 出さない
        diff *= smoothstep(-0.02 - uWrap, 0.04, ndlG);
        float ndv = clamp(dot(normalize(vNormalW), V), 0.0, 1.0);
        float limb = mix(1.0, pow(max(ndv, 0.001), 0.35), uLimb);
        vec3 lit = col * (uSun * diff * limb + uAmb);
        // ふちの もや（昼の がわ）
        float hz = pow(1.0 - ndv, 3.0) * uHazeK * clamp(ndlG * 0.8 + 0.35, 0.0, 1.0);
        lit = mix(lit, uHaze * (uSun * 0.5 + uAmb), clamp(hz, 0.0, 1.0));
        if (uHasRough > 0.5) {
          // 海に うつる 太陽
          vec3 H = normalize(L + V);
          float rough = texture2D(uRough, vUv).r;
          float sp = pow(max(dot(normalize(vNormalW), H), 0.0), 120.0) * (1.0 - rough) * step(0.0, ndlG);
          lit += uSun * sp * 0.9;
        }
        gl_FragColor = vec4(lit, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
}

/** 光の向き・強さを 毎フレーム そろえる */
export function updatePlanetMaterial(mat: ShaderMaterial, sunDir: Vector3, sun: Color, ambient: Color, time: number): void {
  const u = mat.uniforms;
  u.uSunDir.value.copy(sunDir);
  u.uSun.value.copy(sun);
  u.uAmb.value.copy(ambient);
  u.uTime.value = time;
}

export function setPlanetMap(mat: ShaderMaterial, map: Texture): void {
  mat.uniforms.uMap.value = map;
  mat.uniforms.uHasMap.value = 1;
}

export function setPlanetRoughness(mat: ShaderMaterial, rough: Texture): void {
  mat.uniforms.uRough.value = rough;
  mat.uniforms.uHasRough.value = 1;
}
