import { getBody } from '../data/bodies';
import type { TextureFactory } from '../scene/textures';
import { nameHtml, ruby } from '../ui/ruby';
import { experienceFor, type ExploreMode, type Visit } from './content';
import { Cutaway } from './cutaway';
import { PLACES } from './creatures';
import { Lab } from './lab';
import { BlackHoleScene } from '../exo/blackholeScene';
import type { BlackHoleId } from '../exo/blackhole';
import { DiveScene } from './dive';
import { DIVES, type DiveId } from './dives';
import { createPainter, type VisitPainter } from './painter';

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
}

export interface ExploreButton {
  mode: ExploreMode;
  icon: string;
  label: string;
}

/** その天体でできる体験の一覧 */
export function exploreButtons(id: string): ExploreButton[] {
  const ex = experienceFor(id) ?? {};
  const out: ExploreButton[] = [];
  if (ex.visit) out.push({ mode: 'visit', icon: '🧑‍🚀', label: ['sun', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(ex.visit.scene) ? 'とびこんでみる' : 'おりてみる' });
  if (ex.rings) out.push({ mode: 'rings', icon: '💍', label: '{環|わ}に はいる' });
  if (ex.inside) out.push({ mode: 'inside', icon: '🔍', label: 'なかを のぞく' });
  if (PLACES[id]) out.push({ mode: 'life', icon: '🐾', label: 'いきものが いたら？' });
  return out;
}

/**
 * 「おりてみる」「環に はいる」「なかを のぞく」の全画面ビュー。
 */
export class Explorer {
  private root = $('explore');
  private canvas2d = $('ex-canvas') as HTMLCanvasElement;
  private canvas3d = $('ex-canvas3d') as HTMLCanvasElement;
  private ctx = this.canvas2d.getContext('2d')!;
  private cutaway: Cutaway;
  private lab: Lab;
  private blackHole: BlackHoleScene;
  private dive: DiveScene;
  private canvasDive = $('ex-dive') as HTMLCanvasElement;
  private painter: VisitPainter | null = null;
  private visit: Visit | null = null;
  private bodyId = '';
  private mode: ExploreMode = 'visit';
  private step = 0;
  private stage = 0;
  private running = false;
  private t0 = 0;
  private last = 0;
  onClose: (() => void) | null = null;

  constructor(textures: TextureFactory) {
    this.cutaway = new Cutaway(this.canvas3d, textures);
    this.lab = new Lab($('lab-canvas') as HTMLCanvasElement);
    this.blackHole = new BlackHoleScene($('bh-canvas') as HTMLCanvasElement);
    this.blackHole.onExit = () => this.close();
    this.dive = new DiveScene(this.canvasDive, textures);
    this.dive.host = {
      onInside: () => this.open(this.bodyId, 'inside'),
      onExit: () => this.close(),
    };
    $('ex-back').addEventListener('click', () => this.close());
    $('ex-prev').addEventListener('click', () => this.go(this.step - 1));
    $('ex-next').addEventListener('click', () => {
      if (this.visit && this.step >= this.visit.steps.length - 1) this.close();
      else this.go(this.step + 1);
    });
    this.canvas2d.addEventListener('click', () => {
      if (this.visit && this.step < this.visit.steps.length - 1) this.go(this.step + 1);
    });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape') this.close();
      else if (this.root.dataset.view === 'dive' || this.root.dataset.view === 'blackhole') return;
      else if (e.code === 'ArrowRight' || e.code === 'Space') this.go(this.step + 1);
      else if (e.code === 'ArrowLeft') this.go(this.step - 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(bodyId: string, mode: ExploreMode): void {
    const ex = experienceFor(bodyId) ?? {};
    if (!exploreButtons(bodyId).some((b) => b.mode === mode)) return;
    this.bodyId = bodyId;
    this.mode = mode;
    const body = getBody(bodyId);
    this.root.hidden = false;
    this.root.dataset.mode = mode;
    this.renderTabs();
    this.dive.stop();
    this.lab.stop();
    this.hideBlackHole();
    this.canvasDive.hidden = true;
    $('dive-hud').hidden = true;
    $('lab-canvas').hidden = true;
    $('lab-ui').hidden = true;
    this.root.dataset.view = mode === 'inside' ? 'inside' : 'visit';

    if (mode === 'life') {
      // もしも いきものが いたら？
      this.root.dataset.view = 'life';
      this.visit = null;
      this.painter = null;
      this.stopLoop();
      this.cutaway.stop();
      this.canvas2d.hidden = true;
      this.canvas3d.hidden = true;
      $('lab-canvas').hidden = false;
      $('lab-ui').hidden = false;
      this.lab.open(bodyId);
      return;
    }

    if (mode === 'inside' && ex.inside) {
      this.visit = null;
      this.painter = null;
      this.canvas2d.hidden = true;
      this.canvas3d.hidden = false;
      $('ex-title').innerHTML = `${nameHtml(body.name, body.reading)}の なかは どうなっている？`;
      $('ex-facts').replaceChildren();
      $('ex-step-title').innerHTML = ruby('{断面|だんめん}を {見|み}てみよう');
      $('ex-step-text').innerHTML = ruby(ex.inside.caption + '（ドラッグで まわせるよ）');
      $('ex-nav').hidden = true;
      const legend = $('ex-legend');
      legend.replaceChildren();
      for (const layer of ex.inside.layers) {
        const li = document.createElement('li');
        li.innerHTML = `<span class="sw" style="background:${layer.color}"></span><b>${ruby(layer.name)}</b><span>${ruby(layer.note)}</span>`;
        legend.appendChild(li);
      }
      legend.hidden = false;
      this.cutaway.show(body, ex.inside);
      this.cutaway.start();
      this.stopLoop();
      return;
    }

    const visit = mode === 'rings' ? ex.rings : ex.visit;
    if (!visit) return;
    this.cutaway.stop();
    $('ex-title').innerHTML = ruby(visit.title);

    if (visit.dive && visit.scene in DIVES) {
      // 3D の降下体験
      this.root.dataset.view = 'dive';
      this.visit = null;
      this.painter = null;
      this.stopLoop();
      this.canvas2d.hidden = true;
      this.canvas3d.hidden = true;
      this.canvasDive.hidden = false;
      $('dive-hud').hidden = false;
      this.dive.start(DIVES[visit.scene as DiveId], !!ex.inside);
      return;
    }

    this.visit = visit;
    this.painter = createPainter();
    this.canvas3d.hidden = true;
    this.canvas2d.hidden = false;
    $('ex-legend').hidden = true;
    $('ex-nav').hidden = false;
    const facts = $('ex-facts');
    facts.replaceChildren();
    for (const [icon, label, value] of visit.facts) {
      const d = document.createElement('div');
      d.className = 'fact';
      d.innerHTML = `<span class="ic">${icon}</span><span class="fl">${ruby(label)}</span><b>${ruby(value)}</b>`;
      facts.appendChild(d);
    }
    this.step = 0;
    this.stage = 0;
    this.showStep();
    this.startLoop();
  }

  private hideBlackHole(): void {
    this.blackHole.stop();
    $('bh-canvas').hidden = true;
    $('bh-hud').hidden = true;
  }

  /** 太陽系の そと：ブラックホールに おちたら？（クリックの中で呼ぶ） */
  openBlackHole(id: BlackHoleId = 'sgra'): void {
    this.dive.stop();
    this.lab.stop();
    this.cutaway.stop();
    this.stopLoop();
    this.visit = null;
    this.painter = null;
    this.root.hidden = false;
    this.root.dataset.mode = 'blackhole';
    this.root.dataset.view = 'blackhole';
    $('ex-tabs').replaceChildren();
    for (const id2 of ['ex-canvas', 'ex-canvas3d', 'ex-dive', 'lab-canvas', 'lab-ui', 'dive-hud']) $(id2).hidden = true;
    $('bh-canvas').hidden = false;
    $('bh-hud').hidden = false;
    $('ex-back').innerHTML = ruby('← {太陽系|たいようけい}へ もどる');
    this.blackHole.start(id);
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.stopLoop();
    this.cutaway.stop();
    this.dive.stop();
    this.lab.stop();
    this.hideBlackHole();
    $('ex-back').innerHTML = '← うちゅうへ もどる';
    this.onClose?.();
  }

  private renderTabs(): void {
    const tabs = $('ex-tabs');
    tabs.replaceChildren();
    for (const b of exploreButtons(this.bodyId)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ex-tab' + (b.mode === this.mode ? ' on' : '');
      btn.innerHTML = `${b.icon} ${ruby(b.label)}`;
      btn.addEventListener('click', () => this.open(this.bodyId, b.mode));
      tabs.appendChild(btn);
    }
  }

  private go(step: number): void {
    if (!this.visit) return;
    this.step = Math.max(0, Math.min(this.visit.steps.length - 1, step));
    this.showStep();
  }

  private showStep(): void {
    const v = this.visit!;
    const st = v.steps[this.step];
    $('ex-step-title').innerHTML = ruby(st.title);
    $('ex-step-text').innerHTML = ruby(st.text);
    const dots = $('ex-dots');
    dots.replaceChildren();
    v.steps.forEach((_, i) => {
      const d = document.createElement('span');
      d.className = 'dot' + (i === this.step ? ' on' : '');
      dots.appendChild(d);
    });
    ($('ex-prev') as HTMLButtonElement).disabled = this.step === 0;
    $('ex-next').innerHTML = this.step >= v.steps.length - 1 ? ruby('うちゅうへ {戻|もど}る') : 'つぎへ ▶';
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.t0 = performance.now();
    this.last = this.t0;
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.stage += (this.step - this.stage) * (1 - Math.exp(-dt * 1.8));
      if (Math.abs(this.step - this.stage) < 0.001) this.stage = this.step;
      this.paint((now - this.t0) / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    this.running = false;
  }

  private paint(t: number): void {
    if (!this.painter) return;
    const c = this.canvas2d;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.floor(w * pr) || c.height !== Math.floor(h * pr)) {
      c.width = Math.floor(w * pr);
      c.height = Math.floor(h * pr);
    }
    this.ctx.setTransform(pr, 0, 0, pr, 0, 0);
    this.painter.draw(this.ctx, w, h, t, this.stage);
  }
}
