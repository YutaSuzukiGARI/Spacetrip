import { Color, Vector2, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** 仕上げ：色収差（ブースト・被弾）、ビネット、被弾の赤いふち、ボス撃破の白い閃光 */
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0 },
    uDamage: { value: 0 },
    uWhite: { value: 0 },
    uVignette: { value: 0.35 },
    uEdgeColor: { value: new Color(1, 0.1, 0.05) },
    uEdge: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration;
    uniform float uDamage;
    uniform float uWhite;
    uniform float uVignette;
    uniform vec3 uEdgeColor;
    uniform float uEdge;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * uAberration * r2 * 0.06;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      float vig = 1.0 - uVignette * smoothstep(0.1, 0.55, r2);
      col *= vig;
      // 被弾：画面のふちが赤く
      col = mix(col, vec3(1.6, 0.05, 0.05), uDamage * smoothstep(0.08, 0.5, r2) * 0.85);
      // 状況の合図（字幕のかわり）：警報は赤、場外は琥珀、修理は緑に、画面のふちが光る
      vec2 ec = abs(c) * 2.0;
      float edge = smoothstep(0.55, 1.0, max(ec.x, ec.y));
      col += uEdgeColor * uEdge * edge * edge;
      col += vec3(uWhite);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class PostFx {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly final: ShaderPass;
  private bgPass: RenderPass;
  private mainPass: RenderPass;

  constructor(renderer: WebGLRenderer, bgScene: Scene, bgCam: PerspectiveCamera, scene: Scene, cam: PerspectiveCamera, bloomScale: number) {
    this.composer = new EffectComposer(renderer);
    this.bgPass = new RenderPass(bgScene, bgCam);
    this.mainPass = new RenderPass(scene, cam);
    this.mainPass.clear = false;
    this.mainPass.clearDepth = true;
    const size = renderer.getSize(new Vector2());
    this.bloom = new UnrealBloomPass(new Vector2(size.x * bloomScale, size.y * bloomScale), 0.85, 0.55, 0.85);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.bgPass);
    this.composer.addPass(this.mainPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.final);
    this.composer.addPass(new OutputPass());
  }

  setScenes(bgScene: Scene, bgCam: PerspectiveCamera, scene: Scene, cam: PerspectiveCamera): void {
    this.bgPass.scene = bgScene;
    this.bgPass.camera = bgCam;
    this.mainPass.scene = scene;
    this.mainPass.camera = cam;
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
