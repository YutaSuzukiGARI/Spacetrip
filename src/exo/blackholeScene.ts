/**
 * ブラックホールへの落下（三人称）。
 *
 * 背景とガスの円盤は、画面の 1 ピクセルごとに光の通り道を
 * シュワルツシルト時空の式で逆向きにたどって描く（重力レンズ）。
 *   d²x/dλ² = −(3/2) h² x / r⁵   （rs = 1、h = |x × v|）
 * これで光が曲がる・光子球・円盤が上下に見える などが自然に再現される。
 * 落ちていく人は光速に近い速さで動いているので、光行差（前の景色がちぢんで見える）も入れる。
 * 宇宙飛行士は手前に普通の 3D モデルとして重ねる。
 */
import {
  DirectionalLight,
  HemisphereLight,
  Matrix3,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { Astronaut } from '../explore/astronaut';
import { DiveAudio } from '../explore/diveAudio';
import { autoCollapse, toggleOnTap } from '../ui/collapse';
import { ruby } from '../ui/ruby';
import {
  BLACK_HOLES,
  bhStateAt,
  clockRate,
  fallSpeed,
  schwarzschildKm,
  tidalG,
  timeToCenter,
  type BlackHoleDef,
  type BlackHoleId,
  type BHState,
} from './blackhole';

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
}

function fmt(n: number, d = 0): string {
  return n.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: 0 });
}

function setHtml(el: HTMLElement, html: string): void {
  if (el.dataset.h !== html) {
    el.innerHTML = html;
    el.dataset.h = html;
  }
}

function lensMaterial(steps: number): ShaderMaterial {
  return new ShaderMaterial({
    defines: { STEPS: steps },
    uniforms: {
      uCam: { value: new Vector3(0, 0, 30) },
      uRot: { value: new Matrix3() },
      uTan: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      uWarp: { value: 0 },
      uDisk: { value: new Vector2(3, 14) },
      uExposure: { value: 1.2 },
      uBeta: { value: 0 },
      uDark: { value: 0 },
      uSuck: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vNdc;
      void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uCam;
      uniform mat3 uRot;
      uniform vec2 uTan;
      uniform float uTime;
      uniform float uWarp;
      uniform vec2 uDisk;
      uniform float uExposure;
      uniform float uBeta;
      uniform float uDark;
      uniform float uSuck;
      varying vec2 vNdc;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
        return s;
      }

      // 銀河の中心の空：たくさんの星と、ちりの雲
      vec3 stars(vec3 d, float scale, float density) {
        vec3 p = d * scale;
        vec3 c = floor(p);
        vec3 f = fract(p) - 0.5;
        float h = hash(c);
        if (h < 1.0 - density) return vec3(0.0);
        vec3 o = vec3(hash(c + 1.3), hash(c + 2.7), hash(c + 4.1)) - 0.5;
        float dist = length(f - o * 0.6);
        float b = exp(-dist * dist * 900.0) * (0.5 + 2.0 * hash(c + 7.7));
        vec3 tint = mix(vec3(1.0, 0.75, 0.55), vec3(0.7, 0.85, 1.0), hash(c + 9.1));
        return tint * b;
      }
      vec3 background(vec3 d) {
        // 天の川の帯（銀河の円盤）は、ブラックホールの円盤から少しかたむける
        vec3 n = normalize(vec3(0.25, 1.0, 0.35));
        float band = exp(-pow(dot(d, n) * 3.2, 2.0));
        float dust = fbm(d * 3.0 + 2.0);
        vec3 neb = mix(vec3(0.10, 0.05, 0.16), vec3(0.45, 0.22, 0.12), smoothstep(0.35, 0.75, dust));
        neb *= band * (0.35 + 0.65 * smoothstep(0.3, 0.8, fbm(d * 7.0))) ;
        neb -= band * 0.25 * smoothstep(0.55, 0.75, fbm(d * 5.0 + 9.0)); // 暗いちり
        vec3 col = max(neb, 0.0) * 0.8;
        col += stars(d, 70.0, 0.06 + 0.12 * band);
        col += stars(d, 160.0, 0.05 + 0.15 * band) * 0.7;
        col += stars(d, 320.0, 0.04 + 0.2 * band) * 0.5;
        return col;
      }

      vec4 diskColor(vec3 hit, vec3 vel) {
        float r = length(hit.xz);
        float rin = uDisk.x, rout = uDisk.y;
        float edge = smoothstep(rin, rin * 1.15, r) * (1.0 - smoothstep(rout * 0.7, rout, r));
        // 内側ほど速く回るので、模様を回転させる
        float omega = 0.9 / pow(r, 1.5);
        float a = -uTime * omega;
        vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * hit.xz;
        float n = fbm(vec3(q * 1.3, r * 0.6));
        float streak = fbm(vec3(q * 3.5, r * 4.0));
        float temp = pow(rin / r, 0.8);
        vec3 base = mix(vec3(1.0, 0.32, 0.06), vec3(1.0, 0.92, 0.72), clamp(temp * 1.1, 0.0, 1.0));
        // ドップラー効果：こちらへ向かってくる側が明るく青っぽく
        vec3 v = normalize(vec3(-hit.z, 0.0, hit.x)) * sqrt(0.5 / r);
        float doppler = 1.0 / (1.0 - dot(v, -normalize(vel)));
        float beam = pow(doppler, 3.0);
        // 重力で光が弱まる（赤方偏移）
        float grav = sqrt(max(0.0, 1.0 - 1.0 / r));
        vec3 col = base * (0.6 + 0.9 * n + 0.6 * streak) * temp * 2.6 * beam * grav;
        col = mix(col, col * vec3(0.8, 0.9, 1.3), clamp(doppler - 1.0, 0.0, 0.6));
        float alpha = edge * clamp(0.55 + 0.6 * n, 0.0, 1.0);
        return vec4(col, alpha);
      }

      void main() {
        // さいごに すいこまれる：まわりの景色が うずを まいて まんなかへ すいよせられる
        vec2 ndc = vNdc;
        float aspect = uTan.x / uTan.y;
        if (uSuck > 0.0) {
          vec2 q = ndc * vec2(aspect, 1.0);
          float rq = length(q);
          float ang = uSuck * 6.0 * exp(-rq * 1.3);
          float c = cos(ang);
          float s = sin(ang);
          q = mat2(c, -s, s, c) * q;
          q *= 1.0 + uSuck * 3.0 * (1.0 - exp(-rq * 1.5));
          ndc = q / vec2(aspect, 1.0);
        }
        vec3 dir = normalize(uRot * vec3(ndc.x * uTan.x, ndc.y * uTan.y, -1.0));
        vec3 fwd = normalize(uRot * vec3(0.0, 0.0, -1.0));
        // 光行差：ブラックホールへ向かって速く動いていると、まわりの景色が前へ集まって見える
        vec3 u = -normalize(uCam);
        float cp = dot(dir, u);
        vec3 perp = dir - cp * u;
        float pl = length(perp);
        if (pl > 1e-5 && uBeta > 0.0) {
          float c2 = (cp - uBeta) / (1.0 - uBeta * cp);
          float s2 = sqrt(max(0.0, 1.0 - c2 * c2));
          dir = normalize(c2 * u + s2 * perp / pl);
        }
        vec3 pos = uCam;
        vec3 vel = dir;
        vec3 hv = cross(pos, vel);
        float h2 = dot(hv, hv);
        float camR = length(uCam);
        vec3 acc = vec3(0.0);
        float alpha = 0.0;
        bool captured = false;
        bool escaped = false;
        for (int i = 0; i < STEPS; i++) {
          float r = length(pos);
          float dt = clamp(0.07 * r, 0.004, 2.0);
          vec3 prev = pos;
          vec3 a = -1.5 * h2 * pos / pow(dot(pos, pos), 2.5);
          vel += a * dt;
          pos += vel * dt;
          if (prev.y * pos.y < 0.0) {
            float f = prev.y / (prev.y - pos.y);
            vec3 hit = mix(prev, pos, f);
            float rh = length(hit.xz);
            if (rh > uDisk.x && rh < uDisk.y) {
              vec4 c = diskColor(hit, vel);
              acc += (1.0 - alpha) * c.rgb * c.a;
              alpha += (1.0 - alpha) * c.a;
            }
          }
          float rn = length(pos);
          if ((camR > 1.0 && rn < 1.0) || rn < 0.02) { captured = true; break; }
          if (rn > 140.0) { escaped = true; break; }
          if (alpha > 0.98) break;
        }
        vec3 bg = vec3(0.0);
        if (escaped) {
          vec3 d = normalize(vel);
          bg = background(d);
          // ワープ中は、星が中心に向かって流れる すじになる
          if (uWarp > 0.01) {
            vec3 s = vec3(0.0);
            for (int k = 1; k <= 8; k++) {
              vec3 dk = normalize(mix(d, fwd, float(k) * 0.035 * uWarp));
              s += background(dk);
            }
            bg = mix(bg, s * 0.35 + vec3(0.05, 0.08, 0.2) * uWarp, uWarp);
          }
        }
        vec3 col = acc + (1.0 - alpha) * bg;
        // 地平面が ちかづくと、まえの くらやみが ひろがる
        float rr = length(vNdc * vec2(uTan.x / uTan.y, 1.0));
        col *= 1.0 - uDark * smoothstep(1.1 - uDark * 0.6, 0.0, rr);
        // まわりから くらやみが せまってきて、さいごは まっくらに
        if (uSuck > 0.0) {
          // まんなかへ ながれこむ 光の うず（イメージ）
          vec2 v = vNdc * vec2(aspect, 1.0);
          float rv = length(v);
          float th = atan(v.y, v.x);
          float spin = uTime * (2.0 + uSuck * 10.0);
          float arms = 0.5 + 0.5 * sin(th * 3.0 + log(rv + 0.015) * 7.0 + spin);
          arms = pow(arms, 3.0) * (0.6 + 0.4 * fbm(vec3(th * 2.0, log(rv + 0.02) * 3.0 - spin * 0.3, 1.0)));
          vec3 swirl = mix(vec3(0.55, 0.25, 1.0), vec3(1.0, 0.7, 0.35), smoothstep(0.6, 0.05, rv));
          col += swirl * arms * smoothstep(1.4, 0.0, rv) * (0.5 + 2.5 * uSuck) * smoothstep(0.0, 0.25, uSuck);
          col += vec3(1.0, 0.9, 0.8) * exp(-rv * rv * 600.0) * uSuck * 3.0;
          float edge = (1.0 - uSuck) * 1.3;
          col *= 1.0 - smoothstep(edge * 0.35, edge + 0.05, rr) * min(1.0, uSuck * 2.5);
          col *= 1.0 - smoothstep(0.8, 1.0, uSuck);
        }
        col = vec3(1.0) - exp(-col * uExposure);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}

/** 大きな数を 万・億・兆 で（例：3.2{兆|ちょう}） */
export function bigNum(n: number): string {
  const g = (v: number) => v.toLocaleString('ja-JP', { maximumFractionDigits: v < 10 ? 1 : 0, useGrouping: false });
  if (n >= 1e16) return `${g(n / 1e16)}{京|けい}`;
  if (n >= 1e12) return `${g(n / 1e12)}{兆|ちょう}`;
  if (n >= 1e8) return `${g(n / 1e8)}{億|おく}`;
  if (n >= 1e4) return `${g(n / 1e4)}{万|まん}`;
  return fmt(n, n < 10 ? 1 : 0);
}

/** 中心までの時間（とても短いときも わかるように） */
export function timeText(sec: number): string {
  if (sec >= 3600) return `${fmt(sec / 3600, 1)}{時間|じかん}`;
  if (sec >= 60) return `${fmt(sec / 60, 1)}{分|ふん}`;
  if (sec >= 1) return `${fmt(sec)}{秒|びょう}`;
  if (sec >= 0.01) return `${fmt(sec, 2)}{秒|びょう}`;
  if (sec > 0.0001) return '100ぶんの1{秒|びょう}より みじかい';
  return sec > 0 ? '1{万|まん}ぶんの1{秒|びょう}より みじかい' : '—';
}

export class BlackHoleScene {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new PerspectiveCamera(65, 1, 1e-5, 10);
  private lens: ShaderMaterial;
  private astronaut = new Astronaut();
  private diskLight = new DirectionalLight(0xffb070, 1.6);
  private hemi = new HemisphereLight(0x8090c0, 0x201008, 0.5);
  private audio = new DiveAudio();
  private def: BlackHoleDef = BLACK_HOLES.sgra;
  private running = false;
  private playing = true;
  private t = 0;
  private time = 0;
  private last = 0;
  private yaw = 0;
  private pitchOffset = 0;
  private dragging = false;
  private lx = 0;
  private ly = 0;
  private stretch = 0;
  private lastCaption = -2;
  private lastKey = -1;
  private hudTimer = 0;
  private lowDetail: boolean;
  /** 落ちていく方向（ブラックホールから見た宇宙飛行士の向き） */
  private radial = new Vector3(0, Math.sin(0.11), Math.cos(0.11)).normalize();
  onExit: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.lowDetail = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
    this.lens = lensMaterial(this.lowDetail ? 170 : 260);
    const quad = new Mesh(new PlaneGeometry(2, 2), this.lens);
    quad.frustumCulled = false;
    quad.renderOrder = -10;
    this.scene.add(quad);
    this.scene.add(this.astronaut.root, this.diskLight, this.diskLight.target, this.hemi);

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lx = e.clientX;
      this.ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw -= (e.clientX - this.lx) * 0.006;
      this.pitchOffset = Math.max(-70, Math.min(70, this.pitchOffset + (e.clientY - this.ly) * 0.25));
      this.lx = e.clientX;
      this.ly = e.clientY;
    });
    const end = () => (this.dragging = false);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    autoCollapse($('bh-caption'));
    toggleOnTap($('bh-gauges'));
    $('bh-play').addEventListener('click', () => this.setPlaying(!this.playing));
    $('bh-skip').addEventListener('click', () => this.skip());
    $('bh-replay').addEventListener('click', () => this.restart());
    $('bh-again').addEventListener('click', () => this.restart());
    $('bh-exit').addEventListener('click', () => this.onExit?.());
    $('bh-sound').addEventListener('click', () => {
      this.audio.setMuted(!this.audio.muted);
      $('bh-sound').textContent = this.audio.muted ? '🔇' : '🔊';
    });
    document.querySelectorAll<HTMLButtonElement>('[data-bh]').forEach((b) =>
      b.addEventListener('click', () => this.start(b.dataset.bh as BlackHoleId)),
    );
    $('bh-other').addEventListener('click', () => this.start(this.def.id === 'sgra' ? 'stellar' : 'sgra'));
  }

  /** クリックの中で呼ぶ（音を出すため） */
  start(id: BlackHoleId): void {
    this.def = BLACK_HOLES[id];
    if (!this.renderer) {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * (this.lowDetail ? 0.5 : 0.75));
    }
    this.lens.uniforms.uDisk.value.set(this.def.disk[0], this.def.disk[1]);
    document.querySelectorAll<HTMLButtonElement>('[data-bh]').forEach((b) => b.classList.toggle('on', b.dataset.bh === id));
    $('ex-title').innerHTML = ruby(`${this.def.name}に おちたら？`);
    $('bh-other').innerHTML = ruby(id === 'sgra' ? '⚫ {小|ちい}さい ブラックホールでは？' : '🌑 {大|おお}きい いて{座|ざ}A*では？');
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
    this.t = 0;
    this.yaw = 0;
    this.pitchOffset = 0;
    this.stretch = 0;
    this.lastCaption = -2;
    this.lastKey = -1;
    $('bh-end').hidden = true;
    $('bh-marks').dataset.def = '';
    this.setPlaying(true);
  }

  private setPlaying(p: boolean): void {
    this.playing = p;
    $('bh-play').textContent = p ? '⏸' : '▶';
  }

  private skip(): void {
    const next = this.def.keys.find((k) => k.title && k.t > this.t + 0.05);
    this.t = next ? next.t : this.def.keys[this.def.keys.length - 1].t;
  }

  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.frame(dt);
    requestAnimationFrame(this.loop);
  };

  private frame(dt: number): void {
    const r = this.renderer;
    if (!r) return;
    const def = this.def;
    const end = def.keys[def.keys.length - 1].t;
    if (this.playing) this.t = Math.min(end, this.t + dt);
    const st = bhStateAt(def, this.t);

    // 宇宙飛行士：あしを ブラックホールに むけて おちていく
    const tidal = tidalG(def.solarMasses, st.r);
    // ひっぱる力の ちがいが 地球の重力の 8 倍をこえると のびはじめる（大きなブラックホールでも まんなかの近くでは のびる）
    const target = Math.min(1, Math.max(0, Math.log10(Math.max(tidal, 1e-9) / 8) / 2));
    this.stretch += (target - this.stretch) * (1 - Math.exp(-dt * 2));
    const a = this.astronaut;
    a.update(dt, this.time, 'air', false, false, 0.15 + this.stretch * 0.5, 0);
    a.root.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), this.radial);
    // すいこまれるときは うずに あわせて くるくる まわる
    if (st.suck > 0) a.root.rotateOnWorldAxis(this.radial, st.suck * st.suck * this.time * 6);
    // スパゲッティ化：たてに のびて、ほそくなる。あたまの位置は そのままで、あしが ブラックホールの方へ のびる
    const suck = st.suck;
    const sy = 1 + this.stretch * 4 + suck * suck * 26;
    const sx = (1 / Math.sqrt(sy)) * (1 - suck * 0.7);
    a.root.scale.set(sx, sy, sx);
    // さいごは まんなかへ すいこまれて、とおくへ小さく きえていく
    a.root.position.copy(this.radial).multiplyScalar(-((sy - 1) * 0.0007 * Math.min(1, this.stretch + suck) + suck * suck * suck * 0.06));
    a.root.visible = suck < 0.97;

    // カメラ：宇宙飛行士のうしろ（ブラックホールと反対側）から
    const dist = st.camDist * 0.001 * (1 + this.stretch * 0.8);
    const el = ((st.pitch + this.pitchOffset) * Math.PI) / 180;
    const side = new Vector3().crossVectors(this.radial, new Vector3(0, 1, 0)).normalize();
    const upv = new Vector3().crossVectors(side, this.radial).normalize();
    const back = this.radial.clone();
    const dir = back
      .multiplyScalar(Math.cos(el) * Math.cos(this.yaw + (st.yaw * Math.PI) / 180))
      .addScaledVector(side, Math.cos(el) * Math.sin(this.yaw + (st.yaw * Math.PI) / 180))
      .addScaledVector(upv, Math.sin(el));
    this.camera.position.copy(dir.multiplyScalar(dist));
    this.camera.up.copy(upv);
    this.camera.lookAt(this.radial.clone().multiplyScalar(-dist * 0.6));
    this.camera.updateMatrixWorld();

    // 円盤の光で宇宙飛行士を照らす（ブラックホールの方向から）
    this.diskLight.position.copy(this.radial).multiplyScalar(-1).add(new Vector3(0, 0.3, 0));
    this.diskLight.intensity = 0.6 + 1.6 * Math.min(1, 6 / st.r) * (st.r < 1 ? 0.4 : 1);

    // 画面サイズ
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const pr = r.getPixelRatio();
    if (w && h && (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(h * pr))) {
      r.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.fov = w / h < 1 ? 85 : 65;
      this.camera.updateProjectionMatrix();
    }

    // 光線を追う カメラ（ブラックホールの単位 rs）
    const u = this.lens.uniforms;
    // 光線をたどる位置：地平面のすぐ外は計算が破綻するので 1.6 rs で止め、
    // 地平面を こえたら内側から たどる
    const rTrace = st.r >= 1 ? Math.max(st.r, 1.6) : st.r;
    u.uCam.value.copy(this.radial).multiplyScalar(rTrace);
    u.uBeta.value = st.r >= 1 ? Math.min(0.8, Math.sqrt(1 / st.r)) : 0.7;
    u.uDark.value = st.r >= 1 ? Math.min(0.85, Math.max(0, (1.6 - st.r) / 0.6) * 0.85) : 0;
    u.uRot.value.setFromMatrix4(this.camera.matrixWorld);
    const ty = Math.tan((this.camera.fov * Math.PI) / 360);
    u.uTan.value.set(ty * this.camera.aspect, ty);
    u.uTime.value = this.time;
    u.uWarp.value = st.warp;
    u.uExposure.value = st.r < 1 ? 1.4 : 1.15;
    u.uSuck.value = st.suck;
    r.render(this.scene, this.camera);

    // 音：近づくほど低い うなりが大きく
    const near = Math.min(1, 3 / st.r);
    this.audio.update(0.08 + st.warp * 0.5 + this.stretch * 0.4, 0.2 + st.warp * 0.6, Math.min(1, near * 0.8 + this.stretch * 0.6));

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.updateHud(st, tidal);
    }
  }

  private updateHud(st: BHState, tidal: number): void {
    const def = this.def;
    const rsKm = schwarzschildKm(def.solarMasses);
    const rows: Array<[string, string, string?]> = [];
    if (st.r > 1) {
      const km = (st.r - 1) * rsKm;
      const dist = km >= 1e8 ? `${fmt(km / 1e8, 1)}{億|おく}km` : km >= 1e4 ? `${fmt(km / 1e4)}{万|まん}km` : `${fmt(km)}km`;
      rows.push(['{地平面|ちへいめん}まで', dist]);
    } else {
      rows.push(['{地平面|ちへいめん}まで', st.suck > 0.3 ? '{特異点|とくいてん}へ すいこまれた' : '{内側|うちがわ}に はいった！']);
    }
    rows.push(['おちる はやさ', st.r > 1 ? `{光|ひかり}の ${fmt(fallSpeed(st.r) * 100)}%` : '—', st.r <= 1 ? 'ここでは ふつうの はやさの きまりが つかえない' : undefined]);
    const rate = clockRate(st.r);
    rows.push([
      'とおくから {見|み}た {時計|とけい}',
      rate <= 0 ? 'とまって {見|み}える' : rate > 0.995 ? 'ほぼ ふつう' : `${fmt(rate * 100)}%の はやさ`,
      rate > 0 && rate < 0.5 ? 'とおくの 1{日|にち}が、きみには みじかく なる' : undefined,
    ]);
    rows.push([
      'あたまと あしの {力|ちから}の ちがい',
      tidal < 0.01 ? 'ほとんど ない' : `{地球|ちきゅう}の {重力|じゅうりょく}の ${bigNum(tidal)}{倍|ばい}`,
      tidal > 50 ? 'からだが のびる！' : undefined,
    ]);
    const tc = timeToCenter(def.solarMasses, st.r);
    rows.push(['まんなかまで（じぶんの {時計|とけい}）', timeText(tc)]);
    setHtml(
      $('bh-gauges'),
      rows.map(([l, v, s]) => `<div><dt>${ruby(l)}</dt><dd>${ruby(v)}${s ? `<small>${ruby(s)}</small>` : ''}</dd></div>`).join(''),
    );

    // 左のめもり
    const marks = $('bh-marks');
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
    $('bh-marker').style.top = `${(st.gaugePos / (def.keys.length - 1)) * 100}%`;
    marks.querySelectorAll<HTMLElement>('.dv-mark').forEach((m) => m.classList.toggle('past', Number(m.dataset.i) <= st.keyIndex));

    if (st.captionIndex !== this.lastCaption) {
      this.lastCaption = st.captionIndex;
      const cap = $('bh-caption');
      const k = st.captionIndex >= 0 ? def.keys[st.captionIndex] : null;
      cap.classList.remove('show');
      if (k?.title) {
        void cap.offsetWidth;
        $('bh-cap-title').innerHTML = ruby(k.title);
        $('bh-cap-text').innerHTML = ruby(k.text ?? '');
        cap.classList.add('show');
      }
    }
    if (st.keyIndex !== this.lastKey) {
      const prev = this.lastKey;
      this.lastKey = st.keyIndex;
      const k = def.keys[st.keyIndex];
      if (k.big && prev !== -1) {
        const big = $('bh-big');
        big.classList.remove('show');
        void big.offsetWidth;
        big.innerHTML = ruby(k.big);
        big.classList.add('show');
      }
    }
    $('bh-end').hidden = !st.done;
  }
}

