import { ENEMIES } from '../data/enemies';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/world';
import { PHASE3_HULL } from '../sim/boss';
import { comboMultiplier } from '../sim/scoring';
import { ruby } from './ruby';

const $ = (id: string) => document.getElementById(id)!;

/**
 * DOM の HUD（スコア・ゲージ・武器・ボスのゲージ）。
 * 方針：字幕で説明しない。状況は画面のふちの光・音・3D 演出（view.ts）で伝え、
 * HUD は数字とアイコンだけを小さく出す。
 */
export class Hud {
  private lastCombo = 0;
  private lastScore = -1;
  private shownScore = 0;
  private hintTimer = 0;
  private hazardTimer = 0;
  private bossKey = '';
  private els = {
    root: $('hud'),
    score: $('hud-score'),
    combo: $('hud-combo'),
    wave: $('hud-wave'),
    boss: $('hud-boss'),
    bossName: $('boss-name'),
    bossFill: $('boss-fill'),
    bossPips: $('boss-pips'),
    bossMark: document.querySelector<HTMLElement>('#hud-boss .boss-mark')!,
    shield: $('g-shield'),
    hull: $('g-hull'),
    boost: $('g-boost'),
    hullGauge: $('g-hull').closest('.gauge')!,
    boostGauge: $('g-boost').closest('.gauge')!,
    wp: $('w-primary'),
    wpState: $('w-primary-state'),
    ws: $('w-secondary'),
    wsState: $('w-secondary-state'),
    fireRing: $('t-fire-ring'),
    fireSub: $('t-fire-sub'),
    specialRing: $('t-special-ring'),
    specialSub: $('t-special-sub'),
    hint: $('controls-hint'),
  };

  private unsub: (() => void) | null = null;

  private touch = false;
  private ringCache = new Map<HTMLElement, string>();

  attach(world: World, touch: boolean): void {
    this.touch = touch;
    this.unsub?.();
    this.unsub = world.events.onAny((e) => this.onEvent(e));
    this.lastScore = -1;
    this.shownScore = 0;
    this.lastCombo = 0;
    this.bossKey = '';
    this.hazardTimer = 0;
    this.els.root.classList.remove('alarm', 'core');
    this.els.boss.hidden = true;
    this.els.wave.textContent = '';
    this.els.wp.innerHTML = ruby(world.weapons.primary.name);
    this.els.ws.innerHTML = ruby(world.weapons.secondary.name);
    // 操作のヒントはパソコンだけ、小さく数秒。スマホはスティックの動きで見せる
    this.hintTimer = touch ? 0 : 8;
    this.els.hint.innerHTML = touch ? '' : controlsHint(world.weapons.primary.kind);
    this.els.hint.style.opacity = touch ? '0' : '';
  }

  detach(): void {
    this.unsub?.();
    this.unsub = null;
    this.els.root.classList.remove('alarm', 'core');
  }

  private onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'wave': {
        // 小さなウェーブ番号を一瞬だけ光らせる
        const w = this.els.wave;
        w.textContent = e.label;
        w.classList.remove('flash');
        void w.offsetWidth;
        w.classList.add('flash');
        break;
      }
      case 'bossWarning':
        // 文字の「WARNING」ではなく、画面の上下に危険の帯
        this.hazardTimer = 4.2;
        this.els.root.classList.add('alarm');
        break;
      default:
        break;
    }
  }

  update(world: World, dt: number): void {
    const p = world.player;
    const sc = world.scoring;
    // スコアはカウントアップ表示
    this.shownScore += (sc.score - this.shownScore) * Math.min(1, dt * 10);
    if (Math.abs(sc.score - this.shownScore) < 1) this.shownScore = sc.score;
    const s = Math.round(this.shownScore);
    if (s !== this.lastScore) {
      this.els.score.textContent = s.toLocaleString();
      this.lastScore = s;
    }
    if (sc.combo !== this.lastCombo) {
      const c = this.els.combo;
      const mul = comboMultiplier(sc.combo);
      c.textContent = sc.combo >= 2 ? (mul > 1 ? `${sc.combo} COMBO ×${mul.toFixed(1)}` : `${sc.combo} COMBO`) : '';
      c.classList.remove('pop');
      void c.offsetWidth;
      if (sc.combo > this.lastCombo) c.classList.add('pop');
      this.lastCombo = sc.combo;
    }
    this.els.combo.style.opacity = sc.combo >= 2 ? String(0.4 + 0.6 * Math.min(1, sc.comboTimer / 1.5)) : '0';

    // ゲージ
    const hullR = p.hull / p.hullMax;
    this.els.shield.style.width = `${(p.shieldMax > 0 ? p.shield / p.shieldMax : 0) * 100}%`;
    this.els.hull.style.width = `${hullR * 100}%`;
    this.els.hullGauge.classList.toggle('warn', hullR < 0.5 && hullR >= 0.25);
    this.els.hullGauge.classList.toggle('danger', hullR < 0.25);
    this.els.boost.style.width = `${world.flight.boostRatio * 100}%`;
    this.els.boostGauge.classList.toggle('locked', world.flight.boostLock);

    this.updateWeapons(world);
    if (this.touch) this.updateTouchButtons(world);
    this.updateBoss(world);

    if (this.hazardTimer > 0) {
      this.hazardTimer -= dt;
      if (this.hazardTimer <= 0) this.els.root.classList.remove('alarm');
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.els.hint.style.opacity = '0';
    }
  }

  private updateWeapons(world: World): void {
    const w = world.weapons;
    let html = '';
    switch (w.primary.kind) {
      case 'repeater': {
        const hot = w.overheated > 0;
        html = `<span class="meter${hot ? ' over' : w.heat > 0.75 ? ' hot' : ''}"><i style="width:${(hot ? 1 : w.heat) * 100}%"></i></span>`;
        break;
      }
      case 'beam': {
        const r = w.chargeRatio;
        const min = w.primary.minCharge / w.primary.fullCharge;
        const cls = w.beam || r >= 1 ? ' full' : r >= min ? ' ready' : '';
        html = `<span class="meter${cls}"><i style="width:${(w.beam ? 1 : r) * 100}%"></i><b style="left:${min * 100}%"></b></span>`;
        break;
      }
      case 'missile': {
        const locks = w.locks.length;
        html = `<span class="pips">${'◆'.repeat(locks)}${'◇'.repeat(Math.max(0, Math.min(w.primary.maxLocks, w.ammo) - locks))}</span> ${w.ammo}`;
        break;
      }
      case 'scatter':
        html = `<span class="meter${w.cooldown > 0 ? '' : ' full'}"><i style="width:${w.cooldown > 0 ? 0 : 100}%"></i></span>`;
        break;
    }
    if (this.els.wpState.innerHTML !== html) this.els.wpState.innerHTML = html;
    const sec = `<span class="pips">${'●'.repeat(w.secCharges)}${'○'.repeat(w.secondary.charges - w.secCharges)}</span><span class="meter"><i style="width:${w.secRechargeRatio * 100}%"></i></span>`;
    if (this.els.wsState.innerHTML !== sec) this.els.wsState.innerHTML = sec;
  }

  private setRing(el: HTMLElement, p: number, color: string): void {
    const key = `${p.toFixed(3)}|${color}`;
    if (this.ringCache.get(el) === key) return;
    this.ringCache.set(el, key);
    el.style.setProperty('--p', p.toFixed(3));
    el.style.setProperty('--ring', color);
  }

  private setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  /** スマホ：武器の状態はボタンのリング（色と量）で見せる。文字は数だけ */
  private updateTouchButtons(world: World): void {
    const w = world.weapons;
    switch (w.primary.kind) {
      case 'repeater': {
        const hot = w.overheated > 0;
        this.setRing(this.els.fireRing, hot ? 1 : w.heat, hot ? '#ff3a2a' : w.heat > 0.75 ? '#ffa23a' : '#38e8ff');
        this.setText(this.els.fireSub, '');
        break;
      }
      case 'beam': {
        const r = w.chargeRatio;
        const min = w.primary.minCharge / w.primary.fullCharge;
        this.setRing(this.els.fireRing, w.beam ? 1 : r, w.beam || r >= 1 ? '#ffffff' : r >= min ? '#ffd84a' : '#38e8ff');
        this.setText(this.els.fireSub, '');
        break;
      }
      case 'missile': {
        const max = Math.max(1, Math.min(w.primary.maxLocks, w.ammo));
        this.setRing(this.els.fireRing, w.locks.length / max, '#ff4a4a');
        this.setText(this.els.fireSub, w.locks.length ? `◆${w.locks.length}` : String(w.ammo));
        break;
      }
      case 'scatter':
        this.setRing(this.els.fireRing, w.cooldown > 0 ? 0 : 1, '#ff5ad8');
        this.setText(this.els.fireSub, '');
        break;
    }
    const full = w.secCharges >= w.secondary.charges;
    this.setRing(this.els.specialRing, full ? 1 : w.secRechargeRatio, full ? '#5cff8a' : '#38e8ff');
    this.setText(this.els.specialSub, `${'●'.repeat(w.secCharges)}${'○'.repeat(Math.max(0, w.secondary.charges - w.secCharges))}`);
  }

  private updateBoss(world: World): void {
    const boss = world.boss;
    if (!boss || !boss.ship.alive) {
      if (!this.els.boss.hidden && (!boss || !boss.ship.alive)) this.els.boss.hidden = true;
      return;
    }
    if (this.els.boss.hidden) {
      this.els.boss.hidden = false;
      this.els.bossName.innerHTML = ruby(ENEMIES.dreadnought.name);
      // ここまで減らすと動力炉が出る、という目盛り
      this.els.bossMark.style.left = `${PHASE3_HULL * 100}%`;
      this.els.wave.textContent = '';
    }
    const s = boss.ship;
    this.els.bossFill.style.width = `${(s.hull / s.hullMax) * 100}%`;
    this.els.bossFill.classList.toggle('shielded', s.shieldBlocks);
    this.els.root.classList.toggle('core', boss.phase === 3);
    // 説明文のかわりにアイコン：のこりのシールド発生装置（青）、主砲（赤）
    let gens = 0;
    let gensMax = 0;
    let cannon = false;
    for (const x of s.subsystems) {
      if (x.def.type === 'generator') {
        gensMax++;
        if (!x.destroyed) gens++;
      }
      if (x.def.type === 'cannon' && !x.destroyed) cannon = true;
    }
    const key = `${boss.phase}|${gens}|${cannon}`;
    if (key !== this.bossKey) {
      this.bossKey = key;
      let html = '';
      if (boss.phase === 1) for (let i = 0; i < gensMax; i++) html += `<i class="gen${i < gens ? '' : ' off'}"></i>`;
      if (cannon) html += '<i class="can"></i>';
      if (boss.phase === 3) html += '<i class="core"></i>';
      this.els.bossPips.innerHTML = html;
    }
  }
}

function controlsHint(kind: string): string {
  const fire =
    kind === 'beam'
      ? '<kbd>クリック</kbd> ためて はなす'
      : kind === 'missile'
        ? '<kbd>クリック</kbd> おしたまま ロック'
        : '<kbd>クリック</kbd> うつ';
  return `<kbd>マウス</kbd> そうじゅう ・ ${fire} ・ <kbd>右クリック</kbd> とくしゅ ・ <kbd>W</kbd> ブースト ・ <kbd>A</kbd><kbd>A</kbd>/<kbd>D</kbd><kbd>D</kbd> かいひ`;
}
