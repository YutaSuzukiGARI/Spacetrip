/**
 * 「おりてみる」の景色を Canvas 2D で描く。
 * stage は 0, 1, 2… のステップ番号を目標に、なめらかに変化する実数。
 */
import type { SceneKind } from './content';

type RGB = [number, number, number];

function hexRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  const k = Math.min(1, Math.max(0, t));
  return `rgb(${Math.round(x[0] + (y[0] - x[0]) * k)},${Math.round(x[1] + (y[1] - x[1]) * k)},${Math.round(x[2] + (y[2] - x[2]) * k)})`;
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

function sm(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** ステップ n のあたりだけ 1 になる重み */
function around(s: number, n: number, width = 0.6): number {
  return 1 - sm(0, width, Math.abs(s - n));
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** なめらかな 1 次元ノイズ（-1〜1）。山の稜線などに使う */
function wave(x: number, seed: number, octaves = 4): number {
  let v = 0;
  let amp = 1;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * Math.sin(x * f * 6.1 + seed * 13.7 + i * 1.3) * Math.cos(x * f * 2.3 + seed * 3.1 + i);
    norm += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return v / norm;
}

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
}

function makeStars(n: number, seed: number): Star[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), r: 0.4 + r() * 1.3, a: 0.3 + r() * 0.7 }));
}

function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], w: number, h: number, maxY: number, alpha: number, t: number): void {
  if (alpha <= 0.01) return;
  ctx.fillStyle = '#fff';
  for (const s of stars) {
    if (s.y > maxY) continue;
    ctx.globalAlpha = alpha * s.a * (0.8 + 0.2 * Math.sin(t * 2 + s.x * 50));
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function vGradient(ctx: CanvasRenderingContext2D, y0: number, y1: number, stops: Array<[number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function sun(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, core: string, glow: string, glowSize: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * glowSize);
  g.addColorStop(0, core);
  g.addColorStop(1 / glowSize, core);
  g.addColorStop(Math.min(1, 2.2 / glowSize), glow);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * glowSize, 0, Math.PI * 2);
  ctx.fill();
}

/** 稜線シルエット */
function ridge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseY: number,
  amp: number,
  seed: number,
  fill: string | CanvasGradient,
  scale = 1,
): void {
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) ctx.lineTo(x, baseY - amp * (0.5 + 0.5 * wave((x / w) * scale, seed)));
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

interface Rock {
  x: number;
  d: number;
  r: number;
  sx: number;
  pts: number[];
}

function makeRocks(n: number, seed: number): Rock[] {
  const r = rng(seed);
  const rocks = Array.from({ length: n }, () => {
    const pts: number[] = [];
    for (let i = 0; i < 9; i++) pts.push(0.7 + r() * 0.5);
    return { x: r(), d: Math.pow(r(), 1.6), r: 0.4 + r() * 0.9, sx: 0.8 + r() * 0.8, pts };
  });
  return rocks.sort((a, b) => a.d - b.d);
}

/** 地面の岩（d: 0=地平線, 1=手前） */
function drawRocks(ctx: CanvasRenderingContext2D, rocks: Rock[], w: number, h: number, horizon: number, dark: string, light: string, lightDir: number): void {
  for (const k of rocks) {
    const y = horizon + (h - horizon) * (0.04 + k.d * 0.96);
    const size = (4 + k.d * k.d * 70) * k.r * (Math.min(w, h) / 700);
    const x = k.x * w;
    ctx.beginPath();
    k.pts.forEach((p, i) => {
      const a = Math.PI + (i / (k.pts.length - 1)) * Math.PI;
      const px = x + Math.cos(a) * size * k.sx * p;
      const py = y + Math.sin(a) * size * 0.75 * p;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    const g = ctx.createLinearGradient(x - size * lightDir, y - size, x + size * lightDir, y);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.fill();
    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x - lightDir * size * 0.6, y + 1, size * k.sx * 0.9, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function lightning(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, seed: number, alpha: number): void {
  const r = rng(seed);
  ctx.strokeStyle = `rgba(255,255,240,${alpha})`;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = 'rgba(200,220,255,0.9)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  let cx = x;
  ctx.moveTo(cx, y0);
  const steps = 9;
  for (let i = 1; i <= steps; i++) {
    cx += (r() - 0.5) * 40;
    ctx.lineTo(cx, y0 + ((y1 - y0) * i) / steps);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
}

interface Puff {
  x: number;
  y: number;
  r: number;
  speed: number;
  shade: number;
}

function makePuffs(n: number, seed: number): Puff[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), r: 0.05 + r() * 0.16, speed: 0.4 + r() * 1.2, shade: r() }));
}

/** ふんわりした雲。小さな丸を重ねて、ふちを透明にぼかす */
function drawPuffs(
  ctx: CanvasRenderingContext2D,
  puffs: Puff[],
  w: number,
  h: number,
  t: number,
  wind: number,
  light: string,
  dark: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const m = Math.min(w, h);
  const offs: Array<[number, number, number]> = [
    [0, 0, 1],
    [-0.55, 0.15, 0.7],
    [0.55, 0.12, 0.75],
    [-0.25, -0.3, 0.6],
    [0.3, -0.25, 0.65],
  ];
  for (const p of puffs) {
    const x = ((((p.x + t * wind * p.speed * 0.02) % 1.3) + 1.3) % 1.3) * w - 0.15 * w;
    const y = p.y * h;
    const R = p.r * m * 1.1;
    // 下側の影
    const sg = ctx.createRadialGradient(x, y + R * 0.35, 0, x, y + R * 0.35, R * 1.2);
    sg.addColorStop(0, rgba(dark, alpha * 0.35));
    sg.addColorStop(1, rgba(dark, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, y + R * 0.35, R * 1.2, 0, Math.PI * 2);
    ctx.fill();
    for (const [ox, oy, k] of offs) {
      const cx = x + ox * R;
      const cy = y + oy * R;
      const r = R * k * (0.85 + 0.15 * p.shade);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(light, alpha * 0.5));
      g.addColorStop(0.55, rgba(light, alpha * 0.28));
      g.addColorStop(1, rgba(light, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function mixToHex(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

// ───────────────────────── 各シーン ─────────────────────────

export abstract class VisitPainter {
  protected stars = makeStars(220, 3);
  abstract draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void;
}

class MarsPainter extends VisitPainter {
  private rocks = makeRocks(46, 11);
  private dust = makeStars(140, 12);

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void {
    const sunset = sm(1.3, 2.1, s) * (1 - sm(2.5, 3, s));
    const storm = sm(2.4, 3, s);
    const horizon = h * 0.47;
    const m = Math.min(w, h);

    // 空
    ctx.fillStyle = vGradient(ctx, 0, horizon, [
      [0, mixHex('#b4835c', '#1c1c2a', sunset)],
      [1, mixHex('#e8c49a', '#5e5550', sunset)],
    ]);
    ctx.fillRect(0, 0, w, horizon + 2);
    drawStars(ctx, this.stars, w, h, 0.5, sunset * 0.6, t);

    // 太陽（夕方は青い光に包まれる）
    const sx = w * (0.74 - 0.1 * sunset);
    const sy = h * 0.16 + (horizon - h * 0.07 - h * 0.16) * sunset;
    if (sunset > 0.05) sun(ctx, sx, sy, m * 0.016, '#f4f8ff', 'rgba(110,160,230,0.55)', 9 * sunset + 1);
    sun(ctx, sx, sy, m * 0.016, '#fffbea', `rgba(255,240,210,${0.35 * (1 - sunset)})`, 5);

    // フォボス
    const phobos = around(s, 1, 0.9);
    if (phobos > 0.02) {
      const px = (((t * 0.045) % 1.4) - 0.2) * w;
      ctx.globalAlpha = phobos;
      ctx.fillStyle = '#8a7d70';
      ctx.beginPath();
      ctx.ellipse(px, h * 0.27, m * 0.012, m * 0.008, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 遠くの山・砂丘・地面
    ridge(ctx, w, h, horizon - h * 0.02, h * 0.12, 1, mixHex('#c79a78', '#3c3232', sunset), 1.4);
    ridge(ctx, w, h, horizon + h * 0.02, h * 0.06, 2, mixHex('#b06a44', '#2e221f', sunset), 2.2);
    ctx.fillStyle = vGradient(ctx, horizon, h, [
      [0, mixHex('#a65a34', '#2a1d19', sunset)],
      [1, mixHex('#7a3a20', '#1a110e', sunset)],
    ]);
    ctx.fillRect(0, horizon + h * 0.02, w, h);
    drawRocks(ctx, this.rocks, w, h, horizon + h * 0.02, mixHex('#5a2a18', '#120a08', sunset), mixHex('#b8704a', '#3a2a26', sunset), 1);

    this.rover(ctx, w * 0.24, horizon + h * 0.11, m * 0.1, sunset, t);

    // 砂あらし
    if (storm > 0.01) {
      ctx.fillStyle = `rgba(196,120,70,${0.6 * storm})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = `rgba(230,170,120,${0.25 + 0.5 * storm})`;
    for (const d of this.dust) {
      const x = ((d.x + t * (0.02 + storm * 0.25) * d.a) % 1) * w;
      const y = horizon + (d.y - 0.3) * h * 0.7;
      ctx.fillRect(x, y, 1 + storm * 6, 1);
    }
  }

  private rover(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, dark: number, t: number): void {
    const body = mixHex('#d8d4cc', '#4a4644', dark);
    const shade = mixHex('#8a8680', '#262422', dark);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.42, size * 0.75, size * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    // 車輪
    ctx.fillStyle = '#2a2624';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(x + i * size * 0.42, y + size * 0.3, size * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = shade;
    ctx.fillRect(x - size * 0.5, y + size * 0.08, size, size * 0.12);
    ctx.fillStyle = body;
    ctx.fillRect(x - size * 0.45, y - size * 0.12, size * 0.9, size * 0.22);
    // マストとカメラ（首をふる）
    ctx.fillRect(x + size * 0.25, y - size * 0.55, size * 0.05, size * 0.45);
    const look = Math.sin(t * 0.7) * size * 0.04;
    ctx.fillRect(x + size * 0.17 + look, y - size * 0.66, size * 0.22, size * 0.12);
    ctx.fillStyle = '#3a8fd0';
    ctx.fillRect(x + size * 0.2 + look, y - size * 0.63, size * 0.05, size * 0.05);
    // パネル
    ctx.fillStyle = shade;
    ctx.fillRect(x - size * 0.55, y - size * 0.2, size * 0.5, size * 0.07);
  }
}

class VenusPainter extends VisitPainter {
  private puffs = makePuffs(26, 21);
  private rocks = makeRocks(30, 22);

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void {
    const above = 1 - sm(0.3, 1, s);
    const inCloud = around(s, 1, 0.8);
    const ground = sm(1.3, 2, s);
    const m = Math.min(w, h);
    const horizon = h * 0.45;

    // 雲の上
    if (above > 0.01) {
      ctx.globalAlpha = above;
      ctx.fillStyle = vGradient(ctx, 0, horizon, [
        [0, '#0e1530'],
        [1, '#c9cfe0'],
      ]);
      ctx.fillRect(0, 0, w, horizon);
      drawStars(ctx, this.stars, w, h, 0.35, 0.6, t);
      sun(ctx, w * 0.24, h * 0.18, m * 0.04, '#ffffff', 'rgba(255,250,220,0.5)', 6);
      ctx.fillStyle = vGradient(ctx, horizon, h, [
        [0, '#f4e7bd'],
        [1, '#d8b46a'],
      ]);
      ctx.fillRect(0, horizon, w, h - horizon);
      ctx.save();
      ctx.translate(0, horizon);
      drawPuffs(ctx, this.puffs, w, h - horizon, t, 0.8, '#fff3cc', '#c8a050', 1);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 雲の中
    if (inCloud > 0.01) {
      ctx.globalAlpha = inCloud;
      ctx.fillStyle = '#c9a050';
      ctx.fillRect(0, 0, w, h);
      drawPuffs(ctx, this.puffs, w, h, t, 1.4, '#f0d890', '#9a7030', 1);
      const flash = Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 3.1) - 0.6) * 2.5;
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,250,220,${flash * 0.5})`;
        ctx.fillRect(0, 0, w, h);
        lightning(ctx, w * (0.3 + 0.4 * ((Math.floor(t / 2) * 0.37) % 1)), h * 0.05, h * 0.6, Math.floor(t * 2), flash);
      }
      ctx.globalAlpha = 1;
    }

    // 地面
    if (ground > 0.01) {
      ctx.globalAlpha = ground;
      ctx.fillStyle = vGradient(ctx, 0, horizon, [
        [0, '#8a4a1c'],
        [1, '#e09a48'],
      ]);
      ctx.fillRect(0, 0, w, horizon + 2);
      // 低い雲の底
      drawPuffs(ctx, this.puffs, w, h * 0.25, t, 0.2, '#c07a36', '#7a4018', 0.6);
      // 遠くの火山
      ctx.fillStyle = '#9a5a2c';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, horizon);
      ctx.lineTo(w * 0.66, horizon - h * 0.1);
      ctx.lineTo(w * 0.7, horizon - h * 0.1);
      ctx.lineTo(w * 0.9, horizon);
      ctx.fill();
      ridge(ctx, w, h, horizon + h * 0.01, h * 0.03, 5, '#7a4422', 1.5);
      ctx.fillStyle = vGradient(ctx, horizon, h, [
        [0, '#6a3a1e'],
        [1, '#2e170c'],
      ]);
      ctx.fillRect(0, horizon + h * 0.01, w, h);
      // 平たい岩のひび
      ctx.strokeStyle = 'rgba(20,8,2,0.55)';
      ctx.lineWidth = 1.5;
      const r = rng(9);
      for (let i = 0; i < 26; i++) {
        const y0 = horizon + (h - horizon) * Math.pow(r(), 0.8);
        const len = (y0 - horizon) * (0.6 + r());
        const x0 = r() * w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + len * (r() - 0.5) * 2, y0 + (r() - 0.3) * (y0 - horizon) * 0.2);
        ctx.stroke();
      }
      drawRocks(ctx, this.rocks, w, h, horizon + h * 0.01, '#2a1408', '#a0602e', -0.4);
      // 熱でゆらぐ空気
      ctx.strokeStyle = 'rgba(255,190,120,0.12)';
      for (let i = 0; i < 6; i++) {
        const y = horizon - h * 0.02 + i * 6;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 10) ctx.lineTo(x, y + Math.sin(x * 0.03 + t * 3 + i) * 2);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(240,120,40,0.15)`;
      ctx.fillRect(0, 0, w, h);
      const lander = sm(2.3, 3, s);
      if (lander > 0.01) {
        ctx.globalAlpha = ground * lander;
        this.lander(ctx, w * 0.72, horizon + (h - horizon) * 0.22, m * 0.1, sm(2.8, 3, s));
      }
      ctx.globalAlpha = 1;
    }
  }

  /** 着陸機（ベネラ風） */
  private lander(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, crushed: number): void {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.35, size * 0.9, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c8b090';
    ctx.lineWidth = size * 0.08;
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.25, size * 0.75, size * 0.15, 0, 0, Math.PI * 2);
    ctx.stroke();
    const squash = 1 - crushed * 0.25;
    ctx.fillStyle = '#b09878';
    ctx.beginPath();
    ctx.ellipse(x, y - size * 0.15 * squash, size * 0.45, size * 0.42 * squash, crushed * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0c8a0';
    ctx.beginPath();
    ctx.ellipse(x - size * 0.12, y - size * 0.28 * squash, size * 0.14, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a5a48';
    ctx.fillRect(x - size * 0.06, y - size * 0.75 * squash, size * 0.12, size * 0.25);
  }
}

interface GasConfig {
  bands: string[];
  sky: [string, string];
  cloudLight: string;
  cloudDark: string;
  deep: [string, string];
  wind: number;
  storm: boolean;
  rings: boolean;
  steps: number;
}

class GasPainter extends VisitPainter {
  private puffs = makePuffs(34, 31);
  private sparks = makeStars(90, 33);

  constructor(private cfg: GasConfig) {
    super();
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void {
    const c = this.cfg;
    const top = 1 - sm(0.3, 1, s);
    const inCloud = around(s, 1, 0.8);
    const deep = sm(1.3, 2, s);
    const deeper = c.steps > 3 ? sm(2.3, 3, s) : 0;
    const m = Math.min(w, h);
    const horizon = h * 0.42;

    if (top > 0.01) {
      ctx.globalAlpha = top;
      ctx.fillStyle = vGradient(ctx, 0, horizon, [
        [0, c.sky[0]],
        [1, c.sky[1]],
      ]);
      ctx.fillRect(0, 0, w, horizon);
      drawStars(ctx, this.stars, w, h, 0.45, 0.8, t);
      sun(ctx, w * 0.85, h * 0.12, m * 0.006, '#ffffff', 'rgba(255,250,230,0.4)', 6);
      if (c.rings) this.ringArc(ctx, w, h, horizon);
      if (c.storm) {
        // 木星の空に浮かぶ衛星
        this.moon(ctx, w * 0.18, h * 0.16, m * 0.018, '#e8d36a');
        this.moon(ctx, w * 0.32, h * 0.1, m * 0.012, '#d8cbb0');
      }
      this.cloudDeck(ctx, w, h, horizon, t);
      ctx.globalAlpha = 1;
    }

    if (inCloud > 0.01) {
      ctx.globalAlpha = inCloud;
      ctx.fillStyle = vGradient(ctx, 0, h, [
        [0, c.cloudLight],
        [1, c.cloudDark],
      ]);
      ctx.fillRect(0, 0, w, h);
      drawPuffs(ctx, this.puffs, w, h, t, c.wind * 2, '#ffffff', c.cloudDark, 0.9);
      // 風の筋
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      for (const sp of this.sparks) {
        const x = ((sp.x + t * c.wind * 0.3 * sp.a) % 1) * w;
        const y = sp.y * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 30 - c.wind * 40 * sp.a, y);
        ctx.stroke();
      }
      const flash = Math.max(0, Math.sin(t * 1.3) * Math.sin(t * 2.9) - 0.55) * 2.2;
      if (flash > 0) {
        ctx.fillStyle = `rgba(230,240,255,${flash * 0.45})`;
        ctx.fillRect(0, 0, w, h);
        lightning(ctx, w * (0.2 + 0.6 * ((Math.floor(t / 2) * 0.61) % 1)), h * 0.2, h * 0.85, Math.floor(t * 3), flash);
      }
      ctx.globalAlpha = 1;
    }

    if (deep > 0.01) {
      ctx.globalAlpha = deep;
      ctx.fillStyle = vGradient(ctx, 0, h, [
        [0, mixHex(c.deep[0], '#2a0804', deeper)],
        [1, mixHex(c.deep[1], '#d04010', deeper)],
      ]);
      ctx.fillRect(0, 0, w, h);
      drawPuffs(ctx, this.puffs, w, h, t, c.wind * 0.6, mixToHex(c.deep[1], '#ff9050', deeper), c.deep[0], 0.35 + deeper * 0.3);
      // 下から上へ流れる粒（ダイヤモンドの雨は上から下へ光る）
      for (const sp of this.sparks) {
        const fall = c.rings ? 1 : -1;
        const y = ((((sp.y + fall * t * 0.08 * sp.a) % 1) + 1) % 1) * h;
        const x = sp.x * w;
        if (c.rings) {
          ctx.fillStyle = `rgba(220,240,255,${0.5 + 0.5 * Math.sin(t * 6 + sp.x * 40)})`;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-2, -2, 4, 4);
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(255,170,110,${0.3 * sp.a})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  private moon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, '#2a2620');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 空にかかる土星の環 */
  private ringArc(ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number): void {
    const cx = w * 0.5;
    const cy = horizon + h * 0.12;
    const rx = w * 0.78;
    const ry = h * 0.5;
    const bands: Array<[number, string, number]> = [
      [0.0, '#9a8a74', 0.35],
      [0.06, '#e8d8b8', 0.9],
      [0.16, '#1a1a22', 0.2],
      [0.19, '#d8c8a8', 0.75],
      [0.25, '#00000000', 0],
    ];
    for (let i = 0; i < bands.length - 1; i++) {
      const [o0, col, a] = bands[i];
      const o1 = bands[i + 1][0];
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (1 - o0 * 0.4), ry * (1 - o0), -0.08, Math.PI, Math.PI * 2);
      ctx.ellipse(cx, cy, rx * (1 - o1 * 0.4), ry * (1 - o1), -0.08, Math.PI * 2, Math.PI, true);
      ctx.closePath();
      ctx.fillStyle = rgba(col.slice(0, 7), a);
      ctx.fill();
    }
  }

  /** 遠近感のある、しま模様の雲の海 */
  private cloudDeck(ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number, t: number): void {
    const c = this.cfg;
    const rows = 22;
    // 遠い（地平線に近い）帯から順に描き、手前の帯で上書きする
    for (let i = 0; i < rows; i++) {
      const f0 = i / rows;
      const y = horizon + (h - horizon) * Math.pow(f0, 1.6);
      const color = c.bands[i % c.bands.length];
      const speed = (i % 2 === 0 ? 1 : -0.6) * c.wind * (0.3 + f0 * 2);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const wob = wave(x / w + t * speed * 0.02 + i * 0.37, i) * (2 + f0 * 14);
        ctx.lineTo(x, y + wob);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    // 地平線のもや
    ctx.fillStyle = vGradient(ctx, horizon - h * 0.03, horizon + h * 0.08, [
      [0, rgba(c.sky[1], 0)],
      [0.5, rgba(c.sky[1], 0.6)],
      [1, rgba(c.sky[1], 0)],
    ]);
    ctx.fillRect(0, horizon - h * 0.03, w, h * 0.11);

    if (c.storm) {
      // 大赤斑（遠くなのでつぶれた楕円）
      const x = w * 0.62;
      const y = horizon + h * 0.035;
      for (let k = 6; k >= 1; k--) {
        ctx.fillStyle = k % 2 ? '#c4613e' : '#e08a5a';
        ctx.beginPath();
        ctx.ellipse(x, y, w * 0.022 * k, h * 0.0045 * k, Math.sin(t * 0.2 + k) * 0.02, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

interface Chunk {
  x: number;
  y: number;
  z: number;
  r: number;
  pts: number[];
  spin: number;
  tone: number;
}

class RingsPainter extends VisitPainter {
  private chunks: Chunk[];

  constructor() {
    super();
    const r = rng(41);
    this.chunks = Array.from({ length: 420 }, () => {
      const pts: number[] = [];
      for (let i = 0; i < 8; i++) pts.push(0.65 + r() * 0.5);
      return {
        x: (r() - 0.5) * 30,
        y: (r() - 0.5) * 0.5,
        z: 0.5 + r() * 30,
        r: 0.02 + Math.pow(r(), 4) * 0.5,
        pts,
        spin: (r() - 0.5) * 0.6,
        tone: r(),
      };
    });
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void {
    const m = Math.min(w, h);
    ctx.fillStyle = '#020308';
    ctx.fillRect(0, 0, w, h);
    drawStars(ctx, this.stars, w, h, 1, 0.9, t);

    const far = 1 - sm(0.2, 1, s);
    const near = sm(0.4, 1, s);

    if (far > 0.01) {
      // 遠くから：環に囲まれた土星（環は 1 枚の円盤のよう）
      ctx.globalAlpha = far;
      const cx = w * 0.5;
      const cy = h * 0.32;
      const pr = m * 0.17;
      const ringRx = pr * 2.27;
      const ringRy = pr * 0.6;
      const drawRings = () => {
        // 実際の半径の比：A環 2.27 / カッシーニの間隙 2.03 / B環 1.95〜1.53 / C環 1.53〜1.24（赤道半径 = 1）
        const bands: Array<[number, string, number]> = [
          [1.0, '#d8c8a8', 0.85],
          [0.895, '#14141c', 0.75],
          [0.86, '#ecdcbc', 0.95],
          [0.675, '#9a8a74', 0.5],
          [0.546, '#020308', 1],
        ];
        for (const [k, col, a] of bands) {
          ctx.fillStyle = rgba(col, a);
          ctx.beginPath();
          ctx.ellipse(cx, cy, ringRx * k, ringRy * k, -0.12, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      drawRings();
      this.planet(ctx, cx, cy, pr);
      // 手前側の環を土星の上に重ねる
      ctx.save();
      // 環の長軸より手前側（傾きに合わせて回した半分）だけを上書きする
      ctx.translate(cx, cy);
      ctx.rotate(-0.12);
      ctx.beginPath();
      ctx.rect(-w * 2, 0, w * 4, h * 2);
      ctx.rotate(0.12);
      ctx.translate(-cx, -cy);
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(cx, cy, ringRx, ringRy, -0.12, 0, Math.PI * 2);
      ctx.ellipse(cx, cy, ringRx * 0.546, ringRy * 0.546, -0.12, 0, Math.PI * 2);
      ctx.clip('evenodd');
      drawRings();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    if (near < 0.01) return;

    // 環の中：こおりのつぶに囲まれる。最後は真横から見て薄さを見せる
    ctx.globalAlpha = near;
    const side = sm(2.3, 3, s);
    const horizon = h * 0.4;
    // 環の中にいるときは、環の面（地平線）がちょうど土星の赤道を通る
    this.planet(ctx, w * 0.78, horizon, m * 0.16);
    this.edgeOnRing(ctx, w, horizon, w * 0.78, m * 0.16);
    const f = m * 0.9;
    const flatten = 1 - side * 0.97;
    const zoomBig = around(s, 2, 0.7);
    const sorted = [...this.chunks].sort((a, b) => b.z - a.z);
    for (const c of sorted) {
      const z = ((((c.z - t * 0.8) % 30) + 30) % 30) + 0.5;
      const x = c.x * 0.5 + Math.sin(t * 0.05 + c.z) * 0.2;
      const px = w / 2 + (x / z) * f;
      const py = horizon + ((0.12 - c.y * 3 * flatten) / z) * f;
      const pr = ((c.r * 0.7) / z) * f;
      if (px < -pr || px > w + pr || py < -pr || py > h + pr || pr < 0.3) continue;
      this.chunk(ctx, px, py, pr, c, t);
    }
    if (zoomBig > 0.01) {
      // すぐそばの大きなこおりのかたまり
      ctx.globalAlpha = zoomBig;
      this.chunk(ctx, w * 0.26, h * 0.3, m * 0.17, this.chunks[7], t, true);
    }
    ctx.globalAlpha = 1;
    if (side > 0.05) {
      // 薄さのものさし
      ctx.globalAlpha = side;
      ctx.strokeStyle = '#7fd4ff';
      ctx.lineWidth = 2;
      const x = w * 0.1;
      const y = horizon + (0.12 / 15) * f;
      ctx.beginPath();
      ctx.moveTo(x, y - 12);
      ctx.lineTo(x, y + 12);
      ctx.moveTo(x - 8, y - 12);
      ctx.lineTo(x + 8, y - 12);
      ctx.moveTo(x - 8, y + 12);
      ctx.lineTo(x + 8, y + 12);
      ctx.stroke();
      ctx.fillStyle = '#7fd4ff';
      ctx.font = `bold ${Math.round(m * 0.032)}px sans-serif`;
      ctx.fillText('こんなに うすい！', x - 8, y - 22);
      ctx.globalAlpha = 1;
    }
  }

  /** 真横から見た環：土星の赤道から左右にのびる細い光の帯 */
  private edgeOnRing(ctx: CanvasRenderingContext2D, w: number, y: number, cx: number, r: number): void {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(230,215,185,0.0)');
    g.addColorStop(0.35, 'rgba(230,215,185,0.55)');
    g.addColorStop(1, 'rgba(230,215,185,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 1.2, w, 2.4);
    // 土星本体の手前を横切る環の影
    ctx.fillStyle = 'rgba(20,16,10,0.55)';
    ctx.fillRect(cx - r, y - r * 0.05, r * 2, r * 0.035);
  }

  private planet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, '#f6e8bc');
    g.addColorStop(0.7, '#cfae6c');
    g.addColorStop(1, '#3a2e1c');
    ctx.save();
    ctx.beginPath();
    // 土星は自転で平たい（極半径は赤道半径の 0.9 倍）
    ctx.ellipse(x, y, r, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    for (let i = -7; i < 7; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(150,110,60,0.2)' : 'rgba(255,240,200,0.14)';
      ctx.fillRect(x - r, y + i * r * 0.13, r * 2, r * 0.07);
    }
    ctx.restore();
  }

  private chunk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: Chunk, t: number, detail = false): void {
    const rot = c.spin * t;
    ctx.beginPath();
    c.pts.forEach((p, i) => {
      const a = rot + (i / c.pts.length) * Math.PI * 2;
      const px = x + Math.cos(a) * r * p;
      const py = y + Math.sin(a) * r * p * 0.85;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    const g = ctx.createRadialGradient(x - r * 0.5, y - r * 0.5, r * 0.05, x, y, r * 1.1);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, mixHex('#d8e4f0', '#e8dcc8', c.tone));
    g.addColorStop(1, '#5a6478');
    ctx.fillStyle = g;
    ctx.fill();
    if (detail) {
      const r2 = rng(5);
      for (let i = 0; i < 40; i++) {
        const a = r2() * Math.PI * 2;
        const d = Math.sqrt(r2()) * r * 0.8;
        const tw = 0.5 + 0.5 * Math.sin(t * 4 + i);
        ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * tw})`;
        ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.85, 2.5, 2.5);
      }
    }
  }
}

interface Crater {
  x: number;
  d: number;
  r: number;
}

class MoonPainter extends VisitPainter {
  private rocks = makeRocks(40, 51);
  private craters: Crater[];

  constructor() {
    super();
    const r = rng(52);
    this.craters = Array.from({ length: 14 }, () => ({ x: r(), d: r(), r: 0.5 + r() })).sort((a, b) => a.d - b.d);
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void {
    const m = Math.min(w, h);
    const horizon = h * 0.48;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    drawStars(ctx, this.stars, w, h, 0.6, 0.55, t);

    // 地球
    const eg = around(s, 2, 0.8);
    const ex = w * 0.74;
    const ey = h * 0.2;
    const er = m * (0.055 + 0.015 * eg);
    if (eg > 0.01) {
      const halo = ctx.createRadialGradient(ex, ey, er, ex, ey, er * 1.8);
      halo.addColorStop(0, `rgba(120,170,255,${0.35 * eg})`);
      halo.addColorStop(1, 'rgba(120,170,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ex, ey, er * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    const g = ctx.createRadialGradient(ex - er * 0.4, ey - er * 0.3, er * 0.1, ex, ey, er);
    g.addColorStop(0, '#9fd0ff');
    g.addColorStop(0.6, '#2a6ac0');
    g.addColorStop(1, '#0a2050');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(80,150,70,0.8)';
    ctx.beginPath();
    ctx.ellipse(ex - er * 0.2 + Math.sin(t * 0.1) * er * 0.1, ey + er * 0.1, er * 0.3, er * 0.45, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(ex + (i - 2) * er * 0.35, ey + Math.sin(i * 2) * er * 0.5, er * 0.3, er * 0.07, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 夜の側
    ctx.fillStyle = 'rgba(0,0,10,0.75)';
    ctx.beginPath();
    ctx.arc(ex + er * 0.9, ey, er * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 地面
    ridge(ctx, w, h, horizon, h * 0.05, 7, '#6a6a68', 1.6);
    ctx.fillStyle = vGradient(ctx, horizon, h, [
      [0, '#8c8c88'],
      [1, '#5c5c5a'],
    ]);
    ctx.fillRect(0, horizon, w, h);
    for (const c of this.craters) {
      const y = horizon + (h - horizon) * (0.08 + c.d * 0.85);
      const rx = (10 + c.d * c.d * 160) * c.r * (m / 700);
      const ry = rx * (0.12 + c.d * 0.2);
      const x = c.x * w;
      ctx.fillStyle = '#4c4c4a';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#b0b0aa';
      ctx.lineWidth = 1 + c.d * 2;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, Math.PI * 0.05, Math.PI * 0.95);
      ctx.stroke();
    }
    drawRocks(ctx, this.rocks, w, h, horizon, '#3a3a38', '#c8c8c0', -1);

    this.lander(ctx, w * 0.82, horizon + (h - horizon) * 0.12, m * 0.08);

    // あしあと
    const steps = around(s, 3, 0.8);
    const ax = w * 0.42;
    const groundY = horizon + (h - horizon) * 0.3;
    ctx.fillStyle = `rgba(40,40,40,${0.4 + 0.5 * steps})`;
    for (let i = 0; i < 9; i++) {
      const fx = ax - (i + 1) * m * 0.045;
      const fy = groundY + m * 0.01 + (i % 2) * m * 0.016 + i * m * 0.004;
      ctx.beginPath();
      ctx.ellipse(fx, fy, m * 0.012, m * 0.006, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 宇宙飛行士（ステップ1でふわっと高くジャンプ）
    const jumpH = (0.03 + 0.25 * around(s, 1, 0.8)) * h;
    const phase = (t * 0.55) % 1;
    const hop = Math.sin(phase * Math.PI) * jumpH;
    this.astronaut(ctx, ax, groundY - hop, m * 0.13);
  }

  private astronaut(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.02, size * 0.3, size * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e8e4';
    // 足
    ctx.fillRect(x - size * 0.17, y - size * 0.35, size * 0.14, size * 0.35);
    ctx.fillRect(x + size * 0.03, y - size * 0.35, size * 0.14, size * 0.35);
    // 体とバックパック
    ctx.fillStyle = '#cfcfca';
    ctx.fillRect(x - size * 0.3, y - size * 0.8, size * 0.16, size * 0.38);
    ctx.fillStyle = '#f2f2ee';
    ctx.beginPath();
    ctx.roundRect(x - size * 0.2, y - size * 0.85, size * 0.4, size * 0.52, size * 0.08);
    ctx.fill();
    // 腕
    ctx.fillRect(x + size * 0.17, y - size * 0.8, size * 0.1, size * 0.32);
    ctx.fillRect(x - size * 0.27, y - size * 0.78, size * 0.1, size * 0.3);
    // ヘルメット
    ctx.beginPath();
    ctx.arc(x, y - size * 0.98, size * 0.17, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(x - size * 0.12, y - size * 1.05, x + size * 0.12, y - size * 0.9);
    g.addColorStop(0, '#ffe08a');
    g.addColorStop(1, '#b07a20');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x + size * 0.03, y - size * 0.98, size * 0.12, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d03030';
    ctx.fillRect(x - size * 0.1, y - size * 0.72, size * 0.08, size * 0.05);
  }

  private lander(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.strokeStyle = '#a8a8a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.5, y);
    ctx.lineTo(x - size * 0.3, y - size * 0.35);
    ctx.moveTo(x + size * 0.5, y);
    ctx.lineTo(x + size * 0.3, y - size * 0.35);
    ctx.stroke();
    ctx.fillStyle = '#d8a830';
    ctx.fillRect(x - size * 0.35, y - size * 0.5, size * 0.7, size * 0.25);
    ctx.fillStyle = '#c0c0b8';
    ctx.beginPath();
    ctx.moveTo(x - size * 0.3, y - size * 0.5);
    ctx.lineTo(x - size * 0.2, y - size * 0.85);
    ctx.lineTo(x + size * 0.25, y - size * 0.85);
    ctx.lineTo(x + size * 0.32, y - size * 0.5);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.fillRect(x - size * 0.08, y - size * 0.75, size * 0.12, size * 0.1);
  }
}

export function createPainter(kind: SceneKind): VisitPainter {
  switch (kind) {
    case 'mars':
      return new MarsPainter();
    case 'venus':
      return new VenusPainter();
    case 'jupiter':
      return new GasPainter({
        bands: ['#e8dcc4', '#c89a6a', '#f0e6d0', '#b07a52', '#e0c8a0', '#9a6a48'],
        sky: ['#03050c', '#5a6a8a'],
        cloudLight: '#f4ecdc',
        cloudDark: '#a88a68',
        deep: ['#1a0e08', '#6a3418'],
        wind: 1,
        storm: true,
        rings: false,
        steps: 4,
      });
    case 'saturn':
      return new GasPainter({
        bands: ['#f0e2b8', '#d8bc84', '#f6ead0', '#c8a868', '#e8d6a8'],
        sky: ['#040610', '#6a7088'],
        cloudLight: '#f8f0d8',
        cloudDark: '#c0a070',
        deep: ['#20180c', '#6a5428'],
        wind: 3,
        storm: false,
        rings: true,
        steps: 3,
      });
    case 'rings':
      return new RingsPainter();
    case 'moon':
      return new MoonPainter();
  }
}
