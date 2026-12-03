/**
 * 「太陽に とびこむ」ための見た目。
 * - 表面：つぶつぶの「粒状斑」（1 こ 約 1,000 km）と黒点、ふちほど暗い「周辺減光」をシェーダーで描く
 * - コロナ：太陽のまわりの うすく光るガス（すじ状の「ストリーマー」）
 * - プロミネンス：表面から立ちのぼる ほのおの アーチ
 * 位置はすべて太陽の中心を原点とした km（+Y が宇宙飛行士の真下からの向き、+Z が前）。
 */
import {
  AdditiveBlending,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  SRGBColorSpace,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector3,
  Vector4,
  type Texture,
} from 'three';
import { fbm } from '../scene/noise';

/** 方向（真下からの角度 θ、前からの方位 φ [deg]）を単位ベクトルに */
function dirOf(thetaDeg: number, phiDeg: number): Vector3 {
  const t = (thetaDeg * Math.PI) / 180;
  const p = (phiDeg * Math.PI) / 180;
  return new Vector3(Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p));
}

/** 黒点 [θ, φ, 暗い所の半径 km] */
const SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [0.58, -9, 3_000],
  [0.75, 4, 1_600],
  [12, 25, 5_500],
  [25, -10, 9_000],
];

export function sunSurfaceMaterial(R: number, lowDetail: boolean): ShaderMaterial {
  const spots = SPOTS.map(([t, p, r]) => {
    const d = dirOf(t, p);
    return new Vector4(d.x, d.y, d.z, r / R);
  });
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: null as Texture | null },
      uHasMap: { value: 0 },
      uSpots: { value: spots },
      uGranScale: { value: R / 1_100 },
    },
    defines: { GRAN_FAR: lowDetail ? '250000.0' : '420000.0' },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vDir = normalize(mat3(modelMatrix) * position);
        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime, uHasMap, uGranScale;
      uniform sampler2D uMap;
      uniform vec4 uSpots[${SPOTS.length}];
      varying vec3 vDir;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;

      vec3 hash33(vec3 p3) {
        p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yxz + 33.33);
        return fract((p3.xxy + p3.yxx) * p3.zyx);
      }
      // セル（つぶ）までの近い順の距離 F1, F2。つぶの中心はゆっくり動く（ぐつぐつ）
      vec2 cells(vec3 p, float speed) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int x = -1; x <= 1; x++)
        for (int y = -1; y <= 1; y++)
        for (int z = -1; z <= 1; z++) {
          vec3 g = vec3(float(x), float(y), float(z));
          vec3 o = hash33(i + g);
          o = 0.5 + 0.42 * sin(uTime * speed + 6.2831 * o);
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
        }
        return sqrt(vec2(d1, d2));
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 dir = normalize(vDir);
        float dist = length(vViewPos);
        float b = 1.0;
        if (uHasMap > 0.5) {
          vec3 t = texture2D(uMap, vUv).rgb;
          b *= 0.82 + 0.3 * dot(t, vec3(0.3, 0.5, 0.2));
        }
        // 粒状斑（近くで見たときだけ。遠くでは細かすぎてちらつくので消す）
        float lod = 1.0 - smoothstep(GRAN_FAR * 0.4, GRAN_FAR, dist);
        if (lod > 0.0) {
          vec2 c = cells(dir * uGranScale, 0.35);
          float lane = smoothstep(0.02, 0.32, c.y - c.x);
          float g = mix(0.5, 1.06, lane) * (1.04 - 0.22 * c.x);
          b *= mix(1.0, g, lod);
        }
        // すぐ近くでは、つぶの中の こまかい もようも
        if (dist < 30000.0) {
          vec2 f = cells(dir * uGranScale * 4.0 + 3.0, 0.9);
          b *= mix(1.0, 0.86 + 0.18 * smoothstep(0.0, 0.3, f.y - f.x), 1.0 - smoothstep(12000.0, 30000.0, dist));
        }
        // 超粒状斑（もっと大きな もよう）
        vec2 s = cells(dir * uGranScale * 0.04 + 11.0, 0.05);
        b *= 0.93 + 0.09 * smoothstep(0.0, 0.4, s.y - s.x);

        // 黒点：まん中の くろい「暗部」と、すじの ある「半暗部」
        float spot = 0.0;
        float pen = 0.0;
        for (int i = 0; i < ${SPOTS.length}; i++) {
          vec4 sp = uSpots[i];
          vec3 dv = dir - sp.xyz;
          float d = length(dv) / sp.w;
          float ang = atan(dot(dv, normalize(cross(sp.xyz, vec3(0.0, 0.0, 1.0)))), dot(dv, vec3(0.0, 0.0, 1.0)));
          float fil = 0.82 + 0.18 * sin(ang * 46.0 + d * 3.0);
          spot = max(spot, 1.0 - smoothstep(0.75, 1.05, d));
          pen = max(pen, (1.0 - smoothstep(1.7, 2.5, d)) * fil);
        }
        b *= mix(1.0, 0.68, pen);
        b *= mix(1.0, 0.22, spot);

        // つぶの まん中は 白っぽい黄色、すきまは オレンジ
        vec3 hot = vec3(1.0, 0.72, 0.3);
        vec3 lanes = vec3(0.75, 0.28, 0.05);
        vec3 col = mix(lanes, hot, clamp(b * 1.2 - 0.3, 0.0, 1.0)) * (0.6 + 0.6 * b);
        // ふちほど暗く赤い（周辺減光）
        float mu = clamp(dot(normalize(vNormalView), normalize(-vViewPos)), 0.0, 1.0);
        float ld = 1.0 - 0.6 * (1.0 - mu) - 0.15 * (1.0 - mu) * (1.0 - mu);
        col *= mix(vec3(1.0, 0.55, 0.3), vec3(1.0), pow(mu, 0.5)) * ld * 1.7;
        col = mix(col, vec3(0.35, 0.08, 0.02), spot * 0.5);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** コロナ（太陽の半径の 3 倍まで）。スプライトの半分の幅 = 3R */
function coronaTexture(): CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const rr = Math.hypot(u, v) * 6; // 太陽の半径 = 1
      const a = Math.atan2(v, u);
      // すじ（ストリーマー）は赤道の方向に長くのびる
      const streak = 0.55 + 0.45 * fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 2, 0.5, 4, 77);
      const eq = 0.6 + 0.4 * Math.pow(Math.abs(Math.cos(a)), 2);
      let I = rr < 1 ? 1 : Math.pow(1 / rr, 3.2) * streak * eq + Math.pow(1 / rr, 9) * 0.6;
      I *= 1 - Math.min(1, Math.max(0, (rr - 2.4) / 0.6));
      const k = (y * size + x) * 4;
      img.data[k] = 255;
      img.data[k + 1] = 236 - 30 * Math.min(1, (rr - 1) * 0.5);
      img.data[k + 2] = 200 - 60 * Math.min(1, (rr - 1) * 0.5);
      img.data[k + 3] = Math.round(Math.min(1, I) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** プロミネンスの ガス：ふちほど うすく、すじが ゆらめく */
function prominenceMaterial(color: string, strength: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uStrength: { value: strength }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      varying float vU;
      void main() {
        vU = uv.x;
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uColor;
      uniform float uStrength, uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying float vU;
      void main() {
        #include <logdepthbuf_fragment>
        float rim = abs(dot(normalize(vN), normalize(vV)));
        float fil = 0.55 + 0.45 * sin(vU * 140.0 + uTime * 0.8) * sin(vU * 57.0 - uTime * 0.5);
        float a = pow(rim, 2.2) * uStrength * fil;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

/** プロミネンス [θ, φ, 足の間の半分 km, 高さ km, 太さ km, かたむき rad] */
const ARCS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [38, -12, 60_000, 110_000, 7_000, 0.3],
  [44, 20, 90_000, 160_000, 9_000, -0.4],
  [33, 35, 40_000, 70_000, 5_000, 1.1],
  [41, -38, 50_000, 90_000, 6_000, 0.8],
  [20, 5, 30_000, 50_000, 3_500, 0.5],
  [3.2, 8, 14_000, 26_000, 1_800, 0.2],
  [2.4, -20, 9_000, 15_000, 1_200, 1.0],
  [4.5, 30, 20_000, 34_000, 2_400, -0.6],
];

export class SunExtras {
  readonly group = new Group();
  private corona: Sprite;
  private glowMat = prominenceMaterial('#ff3010', 1.3);
  private coreMat = prominenceMaterial('#ff9a5a', 0.8);
  private arcs = new Group();

  constructor(R: number) {
    this.corona = new Sprite(
      new SpriteMaterial({ map: coronaTexture(), blending: AdditiveBlending, depthWrite: false, fog: false, transparent: true }),
    );
    this.corona.scale.setScalar(R * 6);
    this.corona.frustumCulled = false;
    this.group.add(this.corona);

    for (const [th, ph, half, H, thick, tilt] of ARCS) {
      const b = dirOf(th, ph);
      const ea = new Vector3().crossVectors(b, new Vector3(0, 1, 0)).normalize();
      const eb = new Vector3().crossVectors(b, ea).normalize();
      const t = ea.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(eb, Math.sin(tilt));
      const side = new Vector3().crossVectors(b, t).normalize();
      const s = half / R;
      const d1 = b.clone().addScaledVector(t, s).normalize();
      const d2 = b.clone().addScaledVector(t, -s).normalize();
      const pts: Vector3[] = [];
      const N = 24;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const dir = d1.clone().lerp(d2, u).normalize();
        const h = H * Math.sin(Math.PI * u) * (1 + 0.12 * Math.sin(5 * u + tilt)) - thick * 0.6;
        pts.push(dir.multiplyScalar(R + h).addScaledVector(side, H * 0.14 * Math.sin(2 * Math.PI * u)));
      }
      const curve = new CatmullRomCurve3(pts);
      const glow = new Mesh(new TubeGeometry(curve, 96, thick, 10, false), this.glowMat);
      const core = new Mesh(new TubeGeometry(curve, 96, thick * 0.4, 8, false), this.coreMat);
      for (const m of [glow, core]) {
        m.frustumCulled = false;
        this.arcs.add(m);
      }
    }
    this.group.add(this.arcs);
  }

  /** @param alt 表面からの高さ [km] */
  update(time: number, alt: number): void {
    this.corona.visible = alt > 0;
    // 中にもぐったら見えない。遠すぎても小さすぎるので消す
    this.arcs.visible = alt > -500 && alt < 3e6;
    this.glowMat.uniforms.uTime.value = time;
    this.coreMat.uniforms.uTime.value = time;
    // コロナの中に入ったら、まわりが まぶしすぎないように
    const k = Math.min(1, Math.max(0, (alt - 5e5) / 2.5e6));
    (this.corona.material as SpriteMaterial).opacity = 0.35 + 0.55 * k * k * (3 - 2 * k);
  }
}
