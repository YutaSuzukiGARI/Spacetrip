/**
 * 「おりてみる」の景色を Canvas 2D で描く。
 * stage は 0, 1, 2… のステップ番号を目標に、なめらかに変化する実数。
 */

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

// ───────────────────────── 各シーン ─────────────────────────

export abstract class VisitPainter {
  protected stars = makeStars(220, 3);
  abstract draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: number): void;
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

export function createPainter(): VisitPainter {
  return new RingsPainter();
}
