/**
 * 「もしも いきものが いたら？」ラボの画面（Canvas 2D）。
 * 宇宙服なしで その星に おくと、からだに何が起きるかを順番に見せる。
 * 子ども向けなので、血やけがは描かず、ふくらむ・こおる・かわく・こげる などの変化で表す。
 * 長い時間の変化も見られるよう、時間はだんだん早送りになる。
 */
import { getBody } from '../data/bodies';
import { nameHtml, ruby } from '../ui/ruby';
import { ANIMALS, PLACES, simulate, type AnimalId, type Effect, type LifeResult, type Place } from './creatures';

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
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

/** シミュレーションの時間の進み方（はじめはゆっくり、あとから早送り） */
function simSpeed(t: number): number {
  return t < 15 ? 2.2 : t < 40 ? 6 : 16;
}

interface Look {
  hot: number;
  cold: number;
  swell: number;
  squish: number;
  heavy: number;
  floaty: number;
  sleep: number;
  gasp: number;
  tun: number;
  blown: number;
  sunburn: number;
  happy: number;
  frozen: number;
  smell: number;
  iced: number;
  dry: number;
  burn: number;
}

const ZERO: Look = { hot: 0, cold: 0, swell: 0, squish: 0, heavy: 0, floaty: 0, sleep: 0, gasp: 0, tun: 0, blown: 0, sunburn: 0, happy: 0, frozen: 0, smell: 0, iced: 0, dry: 0, burn: 0 };

export class Lab {
  private ctx: CanvasRenderingContext2D;
  private place: Place | null = null;
  private animal: AnimalId = 'cat';
  private result: LifeResult | null = null;
  /** 'ready' | 'running' | 'done' */
  private phase: 'ready' | 'running' | 'done' = 'ready';
  private simT = 0;
  private shown = 0;
  private look: Look = { ...ZERO };
  private running = false;
  private last = 0;
  private time = 0;
  private stars = (() => {
    const r = rng(9);
    return Array.from({ length: 160 }, () => ({ x: r(), y: r() * 0.6, s: 0.5 + r() * 1.3, a: 0.3 + r() * 0.7 }));
  })();
  private flakes = (() => {
    const r = rng(11);
    return Array.from({ length: 70 }, () => ({ x: r(), y: r(), s: 0.6 + r() }));
  })();

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    $('lab-go').addEventListener('click', () => this.go());
    $('lab-again').addEventListener('click', () => this.reset());
    document.querySelectorAll<HTMLButtonElement>('[data-animal]').forEach((b) =>
      b.addEventListener('click', () => {
        this.animal = b.dataset.animal as AnimalId;
        this.reset();
      }),
    );
  }

  open(bodyId: string): void {
    this.place = PLACES[bodyId] ?? null;
    if (!this.place) return;
    this.reset();
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.loop);
    }
  }

  stop(): void {
    this.running = false;
  }

  private reset(): void {
    const p = this.place;
    if (!p) return;
    this.phase = 'ready';
    this.simT = 0;
    this.shown = 0;
    this.result = simulate(this.animal, p.bodyId);
    const a = ANIMALS[this.animal];
    const body = getBody(p.bodyId);
    $('ex-title').innerHTML = `${nameHtml(body.name, body.reading)}に ${a.name}が いたら？`;
    document.querySelectorAll<HTMLButtonElement>('[data-animal]').forEach((b) => b.classList.toggle('on', b.dataset.animal === this.animal));
    $('lab-intro').innerHTML = ruby(`${a.intro} {宇宙服|うちゅうふく}なしで おいたら、からだに なにが おきるか かんさつ しよう。`);
    const g = (label: string, value: string) => `<div><span>${ruby(label)}</span><b>${ruby(value)}</b></div>`;
    $('lab-env').innerHTML =
      g('ばしょ', p.where) +
      g('おんど', `${p.tempC}℃`) +
      g('{気圧|きあつ}', p.bar === 0 ? '0（{真空|しんくう}）' : p.bar < 0.01 ? `${p.bar}` : `${p.bar}`) +
      g('{空気|くうき}', p.gas) +
      g('{体重|たいじゅう}', this.animal === 'tardigrade' ? 'とても かるい' : `${(a.weightKg * p.gravity).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}kg（{地球|ちきゅう}では ${a.weightKg}kg）`);
    $('lab-feed').replaceChildren();
    $('lab-result').hidden = true;
    $('lab-go').hidden = false;
    $('lab-timer').textContent = '';
    $('lab-ui').scrollTop = 0;
  }

  private go(): void {
    if (this.phase !== 'ready') return;
    this.phase = 'running';
    $('lab-go').hidden = true;
  }

  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.update(dt);
    this.draw();
    requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    const r = this.result;
    if (!r) return;
    if (this.phase === 'running') {
      this.simT += dt * simSpeed(this.simT);
      // 起きたことを順番に表示
      while (this.shown < r.events.length && r.events[this.shown].t <= this.simT) {
        this.addFeed(r.events[this.shown]);
        this.shown++;
      }
      const end = Math.max(6, (r.events[r.events.length - 1]?.t ?? 0) + 4);
      const sp = simSpeed(this.simT);
      $('lab-timer').innerHTML = ruby(`おいてから ${Math.floor(this.simT)}{秒|びょう}${sp > 3 ? `（${Math.round(sp / 2.2)}{倍|ばい}で はやおくり）` : ''}`);
      if (this.simT >= end) {
        this.phase = 'done';
        this.showResult(r);
      }
    }

    // 見た目の状態（なめらかに変化）
    const target: Look = { ...ZERO };
    const active = this.phase === 'ready' ? [] : (r.events.slice(0, this.shown) as { effect: Effect; danger: number }[]);
    for (const e of active) {
      const k = e.effect as keyof Look;
      if (k in target) target[k] = 1;
    }
    const f = 1 - Math.exp(-dt * 3);
    for (const k of Object.keys(this.look) as Array<keyof Look>) this.look[k] += (target[k] - this.look[k]) * f;
  }

  private addFeed(e: { icon: string; title: string; text: string; danger: number }): void {
    const li = document.createElement('li');
    li.className = e.danger >= 1 ? 'danger' : e.danger >= 0.5 ? 'warn' : '';
    li.innerHTML = `<span class="ic">${e.icon}</span><div><b>${ruby(e.title)}</b><p>${ruby(e.text)}</p></div>`;
    $('lab-feed').appendChild(li);
    this.scrollPanel();
  }

  private showResult(r: LifeResult): void {
    const box = $('lab-result');
    const title = r.survives ? (this.animal === 'tardigrade' && this.place?.bodyId !== 'earth' ? '🛡️ たえられた！' : '😊 くらせる！') : '🔬 かんさつ けっか';
    box.innerHTML = `<div class="lab-res-title">${ruby(title)}</div><div class="lab-res-time">${ruby(r.timeText)}</div><p>${ruby(r.summary)}</p>`;
    box.classList.toggle('ok', r.survives);
    box.hidden = false;
    this.scrollPanel();
  }

  /** 新しく出た説明が見えるように、パネルを下までスクロール */
  private scrollPanel(): void {
    const ui = $('lab-ui');
    requestAnimationFrame(() => ui.scrollTo({ top: ui.scrollHeight, behavior: 'smooth' }));
  }

  // ───────────────────────── 描画 ─────────────────────────

  private draw(): void {
    const c = this.canvas;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.floor(w * pr) || c.height !== Math.floor(h * pr)) {
      c.width = Math.floor(w * pr);
      c.height = Math.floor(h * pr);
    }
    const ctx = this.ctx;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    const p = this.place;
    if (!p) return;
    const t = this.time;
    const L = this.look;
    // 生き物は画面の左寄り（右に説明パネルがあるため）。スマホ（たて）は上寄り
    // スマホを よこにしたときも、パネルは右（style.css と同じ条件）
    const wide = w > 900 || (h <= 500 && w > h * 1.3);
    const panelW = w > 900 ? 420 : Math.round(w * 0.46) + 16;
    const cx = wide ? (w - panelW) / 2 : w / 2;
    const horizon = wide ? h * 0.62 : h * 0.3;
    const m = Math.min(wide ? w - panelW : w, h);

    // 空
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, p.sky[0]);
    sky.addColorStop(1, p.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon + 2);
    const dark = p.sky[0] === '#000000';
    if (dark) {
      ctx.fillStyle = '#fff';
      for (const s of this.stars) {
        ctx.globalAlpha = s.a;
        ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }
    // 太陽
    if (p.sun > 0) {
      const r = Math.max(3, m * 0.025 * p.sun);
      const sx = cx + m * 0.55;
      const sy = horizon * 0.25;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 5);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.2, 'rgba(255,250,230,0.9)');
      g.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // 月からは地球が見える
    if (p.bodyId === 'moon') {
      const ex = cx - m * 0.5;
      const ey = horizon * 0.3;
      const er = m * 0.05;
      const g = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.3, er * 0.1, ex, ey, er);
      g.addColorStop(0, '#9fd0ff');
      g.addColorStop(0.7, '#2a6ac0');
      g.addColorStop(1, '#0a2050');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }

    // 地面（ガスの星は雲の海）
    if (p.noGround) {
      const rows = 14;
      for (let i = 0; i < rows; i++) {
        const f = i / rows;
        const y = horizon + (h - horizon) * Math.pow(f, 1.6);
        ctx.fillStyle = i % 2 ? p.ground[0] : p.ground[1];
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 10) ctx.lineTo(x, y + Math.sin(x * 0.01 + i * 1.7 + t * (0.3 + f) * (p.windKmh ? 1 : 0.2)) * (3 + f * 12));
        ctx.lineTo(w, h);
        ctx.fill();
      }
    } else {
      const g = ctx.createLinearGradient(0, horizon, 0, h);
      g.addColorStop(0, p.ground[0]);
      g.addColorStop(1, p.ground[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, horizon, w, h - horizon);
      // 地平線の起伏
      ctx.fillStyle = p.ground[0];
      ctx.beginPath();
      ctx.moveTo(0, horizon + 2);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, horizon - 6 - 10 * (0.5 + 0.5 * Math.sin(x * 0.007 + 1.3) * Math.cos(x * 0.013)));
      ctx.lineTo(w, horizon + 2);
      ctx.fill();
      if (p.bodyId === 'earth') {
        // 草
        ctx.strokeStyle = 'rgba(40,90,30,0.6)';
        const r = rng(3);
        for (let i = 0; i < 160; i++) {
          const x = r() * w;
          const y = horizon + 8 + Math.pow(r(), 1.5) * (h - horizon);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.sin(t + i) * 2, y - 6 - r() * 6);
          ctx.stroke();
        }
      }
    }

    // 「もしもの ゆか」
    const footY = wide ? horizon + (h - horizon) * 0.35 : h * 0.41;
    if (p.noGround) {
      ctx.fillStyle = 'rgba(200,240,255,0.25)';
      ctx.strokeStyle = 'rgba(200,240,255,0.7)';
      ctx.beginPath();
      ctx.ellipse(cx, footY + 4, m * 0.16, m * 0.03, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(cx, footY + 4, m * 0.1 * (1 - L.floaty * 0.4), m * 0.02, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 風のすじ
    if (L.blown > 0.02) {
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * L.blown})`;
      ctx.lineWidth = 2;
      const r = rng(5);
      for (let i = 0; i < 40; i++) {
        const y = r() * h * 0.8;
        const x = ((r() * w + t * 900) % (w + 200)) - 100;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 80, y);
        ctx.stroke();
      }
    }

    // 生き物
    const size = m * (this.animal === 'tardigrade' ? 0.22 : 0.2);
    const bob = L.floaty * (Math.sin(t * 1.5) * 0.5 + 0.5) * m * 0.12;
    const shake = (L.cold * 0.6 + L.gasp * 0.3) * Math.sin(t * 40) * 2 + L.blown * Math.sin(t * 9) * 8;
    ctx.save();
    ctx.translate(cx + shake + L.blown * m * 0.03, footY - bob);
    ctx.rotate(L.blown * 0.25 * Math.sin(t * 3));
    const shrink = 1 - L.dry * 0.12;
    const sx = (1 + L.swell * 0.28 + L.squish * 0.18 + L.heavy * 0.1) * shrink;
    const sy = (1 + L.swell * 0.24 - L.squish * 0.25 - L.heavy * 0.12) * shrink;
    ctx.scale(sx, sy);
    if (this.animal === 'cat') this.drawCat(ctx, size, L, t);
    else if (this.animal === 'penguin') this.drawPenguin(ctx, size, L, t);
    else this.drawTardigrade(ctx, size, L, t);
    ctx.restore();

    // 状態のしるし
    const ax = cx + size * 0.9;
    const ay = footY - size * 1.6 - bob;
    ctx.font = `${Math.round(size * 0.28)}px sans-serif`;
    ctx.textAlign = 'center';
    if (L.sleep > 0.3 || L.tun > 0.3) {
      ctx.fillStyle = `rgba(255,255,255,${Math.max(L.sleep, L.tun)})`;
      ctx.fillText('z z z', ax + Math.sin(t * 2) * 4, ay - ((t * 20) % 20));
    }
    if (L.gasp > 0.3) {
      ctx.globalAlpha = L.gasp;
      ctx.fillText('💨', ax, ay + size * 0.4);
      ctx.globalAlpha = 1;
    }
    if (L.smell > 0.3) {
      ctx.globalAlpha = L.smell * 0.8;
      ctx.fillStyle = '#c8e070';
      for (let i = 0; i < 3; i++) ctx.fillText('〰', cx - size * 0.9 + i * 14, footY - size * (1.2 + 0.1 * Math.sin(t * 3 + i)));
      ctx.globalAlpha = 1;
    }
    if (L.heavy > 0.3) {
      ctx.globalAlpha = L.heavy;
      ctx.fillStyle = '#ffd060';
      ctx.fillText('⬇', cx - size * 1.1, footY - size * 0.9);
      ctx.globalAlpha = 1;
    }

    // あつさ・さむさの もや
    if (L.hot > 0.02) {
      const g = ctx.createRadialGradient(cx, footY - size * 0.5, size * 0.3, cx, footY - size * 0.5, size * 2.2);
      g.addColorStop(0, `rgba(255,120,40,${0.45 * L.hot})`);
      g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = `rgba(255,200,150,${0.4 * L.hot})`;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        for (let y = 0; y < size * 1.5; y += 6) ctx.lineTo(cx - size + i * size * 0.4 + Math.sin(y * 0.1 + t * 6 + i) * 4, footY - size - y);
        ctx.stroke();
      }
    }
    if (L.cold > 0.02 || L.frozen > 0.02) {
      ctx.fillStyle = `rgba(220,240,255,${0.8 * Math.max(L.cold, L.frozen)})`;
      for (const f of this.flakes) {
        const fx = (f.x * w + Math.sin(t + f.y * 10) * 20) % w;
        const fy = (f.y * h + t * 40 * f.s) % h;
        ctx.beginPath();
        ctx.arc(fx, fy, 2 * f.s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // カチカチに こおった：こおりの かたまりで つつむ
    if (L.iced > 0.02) this.drawIce(ctx, cx, footY - bob, size, L.iced, t);
    // こげる・かわく：けむり や ゆげ
    if (L.burn > 0.02 || L.dry > 0.3) {
      const k = Math.max(L.burn, L.dry * 0.5);
      for (let i = 0; i < 6; i++) {
        const ph = (t * 0.4 + i / 6) % 1;
        const x = cx + Math.sin(i * 2.1 + t) * size * 0.4;
        const y = footY - size * 0.8 - ph * size * 1.8;
        ctx.fillStyle = L.burn > 0.3 ? `rgba(60,50,45,${0.35 * k * (1 - ph)})` : `rgba(255,255,255,${0.3 * k * (1 - ph)})`;
        ctx.beginPath();
        ctx.arc(x, y, size * (0.12 + ph * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawIce(ctx: CanvasRenderingContext2D, x: number, foot: number, s: number, a: number, t: number): void {
    const w = s * 1.25;
    const hgt = s * 1.6;
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x - w, foot - hgt, x + w, foot);
    g.addColorStop(0, 'rgba(230,248,255,0.55)');
    g.addColorStop(0.5, 'rgba(170,220,255,0.35)');
    g.addColorStop(1, 'rgba(210,240,255,0.6)');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(240,252,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - w, foot);
    ctx.lineTo(x - w * 1.05, foot - hgt * 0.7);
    ctx.lineTo(x - w * 0.7, foot - hgt);
    ctx.lineTo(x + w * 0.8, foot - hgt * 0.96);
    ctx.lineTo(x + w * 1.05, foot - hgt * 0.6);
    ctx.lineTo(x + w, foot);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.6, foot - hgt * 0.85);
    ctx.lineTo(x - w * 0.3, foot - hgt * 0.4);
    ctx.stroke();
    const sp = (t * 0.5) % 1;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x + w * (0.6 - sp), foot - hgt * (0.3 + sp * 0.5), 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 体の色：あつい→赤、さむい→青、ひやけ→ピンク */
  private tint(base: string, L: Look): string {
    const c = parseInt(base.slice(1), 16);
    let r = (c >> 16) & 255;
    let g = (c >> 8) & 255;
    let b = c & 255;
    const mix = (tr: number, tg: number, tb: number, k: number) => {
      r += (tr - r) * k;
      g += (tg - g) * k;
      b += (tb - b) * k;
    };
    mix(255, 120, 90, L.hot * 0.5);
    mix(255, 150, 160, L.sunburn * 0.25);
    mix(170, 210, 255, Math.max(L.cold * 0.45, L.frozen * 0.7));
    // かわく → 色がうすく、こげる → 黒っぽく
    mix(200, 190, 175, L.dry * 0.35);
    mix(50, 40, 35, L.burn * 0.8);
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }

  private eyes(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, r: number, L: Look): void {
    const closed = Math.max(L.sleep, L.tun);
    ctx.fillStyle = '#1a1a1a';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = r * 0.5;
    for (const s of [-1, 1]) {
      if (closed > 0.5) {
        ctx.beginPath();
        ctx.arc(x + s * gap, y, r, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      } else if (L.happy > 0.5) {
        ctx.beginPath();
        ctx.arc(x + s * gap, y + r * 0.4, r, 1.1 * Math.PI, 1.9 * Math.PI);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x + s * gap, y, r * (1 + L.gasp * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x + s * gap + r * 0.3, y - r * 0.3, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1a1a';
      }
    }
  }

  private drawCat(ctx: CanvasRenderingContext2D, s: number, L: Look, t: number): void {
    const fur = this.tint('#f2a85a', L);
    const dark = this.tint('#c87a34', L);
    // しっぽ
    ctx.strokeStyle = fur;
    ctx.lineWidth = s * 0.12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.4, -s * 0.25);
    ctx.quadraticCurveTo(s * 0.9, -s * 0.4 + Math.sin(t * 2) * s * 0.1, s * 0.75, -s * 0.95);
    ctx.stroke();
    // からだ
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.35, s * 0.52, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // 足
    ctx.fillStyle = dark;
    for (const x of [-0.3, -0.1, 0.12, 0.32]) {
      ctx.beginPath();
      ctx.ellipse(x * s, -s * 0.02, s * 0.09, s * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 頭と耳
    ctx.fillStyle = fur;
    const hy = -s * 0.95;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * s * 0.36, hy - s * 0.1);
      ctx.lineTo(d * s * 0.3, hy - s * 0.48);
      ctx.lineTo(d * s * 0.06, hy - s * 0.26);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, hy, s * 0.4, s * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    // しま
    ctx.strokeStyle = dark;
    ctx.lineWidth = s * 0.04;
    for (const x of [-0.12, 0, 0.12]) {
      ctx.beginPath();
      ctx.moveTo(x * s, hy - s * 0.32);
      ctx.lineTo(x * s, hy - s * 0.18);
      ctx.stroke();
    }
    this.eyes(ctx, 0, hy - s * 0.02, s * 0.15, s * 0.055, L);
    // 口・ひげ
    ctx.strokeStyle = '#5a3a20';
    ctx.lineWidth = s * 0.015;
    ctx.beginPath();
    if (L.gasp > 0.5) ctx.arc(0, hy + s * 0.13, s * 0.04, 0, Math.PI * 2);
    else {
      ctx.moveTo(-s * 0.05, hy + s * 0.12);
      ctx.quadraticCurveTo(0, hy + s * 0.17, s * 0.05, hy + s * 0.12);
    }
    ctx.stroke();
    for (const d of [-1, 1]) {
      for (const k of [-0.03, 0.03]) {
        ctx.beginPath();
        ctx.moveTo(d * s * 0.14, hy + s * (0.08 + k));
        ctx.lineTo(d * s * 0.42, hy + s * (0.05 + k * 2));
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ff8aa0';
    ctx.beginPath();
    ctx.ellipse(0, hy + s * 0.07, s * 0.035, s * 0.025, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPenguin(ctx: CanvasRenderingContext2D, s: number, L: Look, t: number): void {
    const back = this.tint('#26304a', L);
    const belly = this.tint('#f6f4ee', L);
    // 足
    ctx.fillStyle = '#f0a030';
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(d * s * 0.15, -s * 0.02, s * 0.12, s * 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // からだ
    ctx.fillStyle = back;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.6, s * 0.42, s * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    // つばさ
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.translate(d * s * 0.38, -s * 0.72);
      ctx.rotate(d * (0.25 + Math.sin(t * (L.cold > 0.3 ? 20 : 3)) * 0.12 + L.floaty * 0.6));
      ctx.beginPath();
      ctx.ellipse(0, s * 0.22, s * 0.1, s * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.52, s * 0.3, s * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    // 顔
    const hy = -s * 1.0;
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0, hy + s * 0.02, s * 0.24, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    this.eyes(ctx, 0, hy, s * 0.11, s * 0.045, L);
    ctx.fillStyle = '#f0a030';
    ctx.beginPath();
    ctx.moveTo(-s * 0.06, hy + s * 0.07);
    ctx.lineTo(s * 0.06, hy + s * 0.07);
    ctx.lineTo(0, hy + s * (L.gasp > 0.5 ? 0.22 : 0.16));
    ctx.fill();
  }

  private drawTardigrade(ctx: CanvasRenderingContext2D, s: number, L: Look, t: number): void {
    const skin = this.tint('#e8c8a0', L);
    const shade = this.tint('#c09a74', L);
    const tun = L.tun;
    // 乾眠：たるのように まるまる
    const len = s * (0.75 - 0.3 * tun);
    const hgt = s * (0.32 + 0.08 * tun);
    // 足（8本、乾眠でひっこむ）
    ctx.fillStyle = shade;
    for (let i = 0; i < 4; i++) {
      const x = -len * 0.6 + (i / 3) * len * 1.2;
      const legH = s * 0.14 * (1 - tun);
      const wig = Math.sin(t * 4 + i) * s * 0.02 * (1 - tun) * L.happy;
      ctx.beginPath();
      ctx.ellipse(x + wig, -legH * 0.4, s * 0.06, legH * 0.6 + 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // からだ（しわのある たる）
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(0, -hgt - s * 0.08 * (1 - tun), len, hgt, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = shade;
    ctx.lineWidth = s * 0.02;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(i * len * 0.3, -hgt - s * 0.08 * (1 - tun), len * 0.08, hgt * 0.92, 0, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    }
    // 顔
    const fx = -len * 0.82;
    const fy = -hgt - s * 0.1 * (1 - tun);
    this.eyes(ctx, fx + s * 0.07, fy - s * 0.05, s * 0.0, s * 0.03, L);
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(fx - s * 0.04, fy + s * 0.04, s * 0.03, 0, Math.PI * 2);
    ctx.fill();
    // 大きさのめやす
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `${Math.round(s * 0.12)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('じっさいは 0.5mm（けんびきょうで みた すがた）', 0, s * 0.25);
  }
}
