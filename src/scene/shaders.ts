import { AdditiveBlending, Color, DoubleSide, ShaderMaterial, Vector3, type Texture } from 'three';

/**
 * 対数深度バッファ（logarithmicDepthBuffer）を使うため、
 * 自作シェーダには three.js の logdepthbuf チャンクを必ず含める。
 */

/** 大気のリムグロー（昼側ほど明るい） */
export function createAtmosphereMaterial(color: string, strength: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color(color) },
      uStrength: { value: strength },
      uSunDirView: { value: new Vector3(1, 0, 0) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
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
      uniform vec3 uColor;
      uniform float uStrength;
      uniform vec3 uSunDirView;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(-vViewPos);
        float rim = 1.0 - clamp(dot(n, v), 0.0, 1.0);
        float glow = pow(rim, 2.6);
        float day = clamp(dot(n, uSunDirView) * 0.9 + 0.35, 0.0, 1.0);
        float a = glow * day * uStrength;
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

/** 太陽表面（周辺減光つき・ライティングなし） */
export function createSunMaterial(map: Texture | null): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uHasMap: { value: map ? 1 : 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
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
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        #include <logdepthbuf_fragment>
        vec3 base = vec3(1.0, 0.78, 0.4);
        if (uHasMap > 0.5) base = texture2D(uMap, vUv).rgb;
        float mu = clamp(dot(normalize(vNormalView), normalize(-vViewPos)), 0.0, 1.0);
        float limb = 0.55 + 0.45 * pow(mu, 0.6);
        vec3 col = base * limb * 1.15 + vec3(0.12, 0.05, 0.0) * (1.0 - mu);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 惑星の環：太陽光の当たり方をやわらかくし、本体の影を落とす。
 * 位置はすべてビュー空間（カメラ原点）で計算する。
 */
export function createRingMaterial(opacity: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: null as Texture | null },
      uOpacity: { value: 0 },
      uTargetOpacity: { value: opacity },
      uSunView: { value: new Vector3() },
      uPlanetView: { value: new Vector3() },
      uPlanetRadius: { value: 1 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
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
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform vec3 uSunView;
      uniform vec3 uPlanetView;
      uniform float uPlanetRadius;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        #include <logdepthbuf_fragment>
        vec4 tex = texture2D(uMap, vUv);
        vec3 L = normalize(uSunView - vViewPos);
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(-vViewPos);
        float nl = dot(N, L);
        float lit = 0.22 + 0.78 * pow(abs(nl), 0.35);
        // 太陽と反対側から見ると、粒子を透過した光だけが見える
        if (nl * dot(N, V) < 0.0) lit *= 0.5;
        // 惑星本体の影
        vec3 oc = vViewPos - uPlanetView;
        float b = dot(oc, L);
        float c = dot(oc, oc) - uPlanetRadius * uPlanetRadius;
        if (b < 0.0 && b * b - c > 0.0) lit *= 0.06;
        gl_FragColor = vec4(tex.rgb * lit, tex.a * uOpacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}
