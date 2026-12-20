import { ENEMIES } from '../data/enemies';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/world';
import { PHASE3_HULL } from '../sim/boss';
import { comboMultiplier } from '../sim/scoring';
import { plain, ruby } from './ruby';

const $ = (id: string) => document.getElementById(id)!;

const BOSS_HINT: Record<number, string> = {
  1: '{青|あお}く{光|ひか}る シールド{発生装置|はっせいそうち}を こわせ！',
  2: 'シールドが きえた！ {船体|せんたい}と {砲台|ほうだい}を こうげき！',
  3: '{動力炉|どうりょくろ}が でた！ {赤|あか}く{光|ひか}る ところを ねらえ！',
};

/** DOM の HUD（スコア・ゲージ・武器・ボスのゲージ・メッセージ） */
export class Hud {
  private msgTimer = 0;
  private subTimer = 0;
  private lastCombo = 0;
  private lastScore = -1;
  private shownScore = 0;
  private hintTimer = 10;
  private els = {
    score: $('hud-score'),
    combo: $('hud-combo'),
    wave: $('hud-wave'),
    boss: $('hud-boss'),
    bossName: $('boss-name'),
    bossFill: $('boss-fill'),
    bossHint: $('boss-hint'),
    shield: $('g-shield'),
    hull: $('g-hull'),
    boost: $('g-boost'),
    hullGauge: $('g-hull').closest('.gauge')!,
    boostGauge: $('g-boost').closest('.gauge')!,
    wp: $('w-primary'),
    wpState: $('w-primary-state'),
    ws: $('w-secondary'),
    wsState: $('w-secondary-state'),
    msg: $('hud-message'),
    sub: $('hud-sub'),
    hint: $('controls-hint'),
  };

  private unsub: (() => void) | null = null;

  attach(world: World, touch: boolean): void {
    this.unsub?.();
    this.unsub = world.events.onAny((e) => this.onEvent(e, world));
    this.lastScore = -1;
    this.shownScore = 0;
    this.lastCombo = 0;

    this.hintTimer = 12;
    this.els.boss.hidden = true;
    this.els.wave.textContent = '';
    this.els.wp.innerHTML = ruby(world.weapons.primary.name);
    this.els.ws.innerHTML = ruby(world.weapons.secondary.name);
    this.els.hint.style.opacity = '1';
    this.els.hint.innerHTML = touch
      ? 'ひだりの {指|ゆび}で そうじゅう ・ みぎの ボタンで こうげき'.replace(/\{([^|]+)\|([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>')
      : controlsHint(world.weapons.primary.kind);
    this.message('', '');
    this.sub('', false, 0);
  }

  detach(): void {
    this.unsub?.();
    this.unsub = null;
  }

  message(text: string, cls: '' | 'warning' | 'clear', time = 2.2): void {
    const m = this.els.msg;
    m.className = 'message';
    if (!text) return;
    m.innerHTML = ruby(text);
    void m.offsetWidth;
    m.className = `message show ${cls}`;
    this.msgTimer = time;
  }

  sub(text: string, alert: boolean, time = 2.5): void {
    const s = this.els.sub;
    if (!text) {
      s.className = 'sub-message';
      return;
    }
    s.innerHTML = ruby(text);
    s.className = `sub-message show${alert ? ' alert' : ''}`;
    this.subTimer = time;
  }

  private onEvent(e: GameEvent, world: World): void {
    switch (e.type) {
      case 'wave':
        this.message(e.label, '', 2.4);
        this.sub(e.message, false, 3);
        this.els.wave.textContent = e.label;
        break;
      case 'bossWarning':
        this.message('WARNING', 'warning', 4);
        this.sub('{巨大|きょだい}な{敵|てき}が ワープしてくる！', true, 4);
        break;
      case 'bossPhase':

        if (e.phase === 2) {
          this.message('SHIELD DOWN!', 'clear', 2.2);
          this.sub(BOSS_HINT[2], false, 3.5);
        } else if (e.phase === 3) {
          this.message('CORE EXPOSED!', 'warning', 2.4);
          this.sub(BOSS_HINT[3], true, 3.5);
        }
        break;
      case 'bossCannonCharge':
        this.sub('{主砲|しゅほう} チャージ！ {赤|あか}い{線|せん}から {横|よこ}へ にげろ！', true, 3);
        break;
      case 'shieldBlocked':
        if (world.boss?.phase === 1) this.sub('シールドで ふせがれた！ {青|あお}い{装置|そうち}を ねらえ', true, 2.2);
        break;
      case 'overheat':
        this.sub('オーバーヒート！ すこし まって', true, 1.4);
        break;
      case 'outOfBounds':
        if (e.active) this.sub('{戦域|せんいき}の そとに でそう！ もどるよ', true, 2.5);
        break;
      case 'missionComplete':
        this.message('MISSION COMPLETE', 'clear', 4);
        break;
      case 'missionFailed':
        this.message('MISSION FAILED', 'warning', 4);
        break;
      case 'playerDown':
        this.sub('やられた…！', true, 3);
        break;
      case 'kill':
        if (e.size === 'L') this.message('げきは！', 'clear', 1.6);
        if (e.size === 'BOSS') this.message('ボス げきは！！', 'clear', 4);
        break;
      case 'subsystemDestroyed':
        if (e.subType === 'generator') this.sub('シールド{発生装置|はっせいそうち}を はかい！', false, 2);
        if (e.subType === 'cannon') this.sub('{主砲|しゅほう}を はかい！ もう ビームは こない！', false, 2.5);
        break;
      case 'pickup':
        this.sub('しゅうり かんりょう！', false, 1.4);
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
      c.textContent = sc.combo >= 2 ? `${sc.combo} COMBO  ×${comboMultiplier(sc.combo).toFixed(1)}` : '';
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
    this.updateBoss(world);

    this.msgTimer -= dt;
    if (this.msgTimer <= 0 && this.els.msg.classList.contains('show')) this.els.msg.classList.remove('show');
    this.subTimer -= dt;
    if (this.subTimer <= 0 && this.els.sub.classList.contains('show')) this.els.sub.classList.remove('show');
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
        html = `${hot ? 'OVERHEAT' : 'READY'}<span class="meter${hot || w.heat > 0.75 ? ' hot' : ''}"><i style="width:${w.heat * 100}%"></i></span>`;
        break;
      }
      case 'beam': {
        const r = w.chargeRatio;
        const min = w.primary.minCharge / w.primary.fullCharge;
        const label = w.beam ? 'FIRE!!' : w.cooldown > 0 ? 'COOLING' : r >= 1 ? 'FULL CHARGE!' : r >= min ? 'はなして うて！' : w.charging ? 'CHARGE…' : 'おして ためる';
        html = `${label}<span class="meter${r >= 1 ? ' full' : ''}"><i style="width:${r * 100}%"></i></span>`;
        break;
      }
      case 'missile': {
        const locks = w.locks.length;
        html = `<span class="pips">${'◆'.repeat(locks)}${'◇'.repeat(Math.max(0, Math.min(w.primary.maxLocks, w.ammo) - locks))}</span> ${w.ammo}`;
        break;
      }
      case 'scatter':
        html = w.cooldown > 0 ? '…' : 'READY';
        break;
    }
    if (this.els.wpState.innerHTML !== html) this.els.wpState.innerHTML = html;
    const sec = `<span class="pips">${'●'.repeat(w.secCharges)}${'○'.repeat(w.secondary.charges - w.secCharges)}</span><span class="meter"><i style="width:${w.secRechargeRatio * 100}%"></i></span>`;
    if (this.els.wsState.innerHTML !== sec) this.els.wsState.innerHTML = sec;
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
      this.els.wave.textContent = '';
    }
    const s = boss.ship;
    this.els.bossFill.style.width = `${(s.hull / s.hullMax) * 100}%`;
    this.els.bossFill.classList.toggle('shielded', s.shieldBlocks);
    const gens = s.subsystems.filter((x) => x.def.type === 'generator' && !x.destroyed).length;
    let hint = plain(BOSS_HINT[boss.phase] ?? '');
    if (boss.phase === 1) hint = `シールド はっせいそうち のこり ${gens}`;
    else if (boss.phase === 2) hint = `${Math.round(((s.hull / s.hullMax - PHASE3_HULL) / (1 - PHASE3_HULL)) * 100)}% で どうりょくろ が でる`;
    else if (boss.phase === 3) hint = 'どうりょくろ を ねらえ！';
    if (this.els.bossHint.textContent !== hint) this.els.bossHint.textContent = hint;
  }
}

function controlsHint(kind: string): string {
  const fire =
    kind === 'beam'
      ? '<kbd>クリック</kbd>を おして ためて はなす'
      : kind === 'missile'
        ? '<kbd>クリック</kbd>おしたまま ロック → はなす'
        : '<kbd>クリック</kbd> うつ';
  return `マウスで そうじゅう ・ ${fire} ・ <kbd>右クリック</kbd> とくしゅ ・ <kbd>W</kbd>/<kbd>Space</kbd> ブースト ・ <kbd>A</kbd><kbd>A</kbd>/<kbd>D</kbd><kbd>D</kbd> かいひ ・ <kbd>Esc</kbd> ポーズ`;
}
