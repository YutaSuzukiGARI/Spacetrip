import { BODIES, GRAND_TOUR, getBody, type BodyDef } from '../data/bodies';
import { exploreButtons } from '../explore/explorer';
import type { ExploreMode } from '../explore/content';
import { nearestBody } from '../sim/frames';
import { formatDistance, formatDuration, formatSpeed, lightTravelTime } from '../sim/units';
import type { App } from '../app';
import { SPEED_LEVELS, TIME_SCALES } from '../sim/settings';
import { nameHtml, ruby } from './ruby';

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
}

/** 内容が変わったときだけ innerHTML を書き換える（10 Hz 更新のため） */
function setHtml(el: HTMLElement, html: string): void {
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
}

function bodyName(b: BodyDef): string {
  return nameHtml(b.name, b.reading);
}

const MODE_LABEL: Record<string, string> = {
  orbit: '{見学中|けんがくちゅう}',
  free: 'じぶんで そうじゅう',
  warp: 'ワープ{中|ちゅう}！',
};

/** 画面上の計器類 */
export class Hud {
  private speedMain = $('speed-main');
  private speedSub = $('speed-sub');
  private frameName = $('frame-name');
  private nearest = $('nearest');
  private sunDist = $('sun-dist');
  private lightTime = $('light-time');
  private date = $('sim-date');
  private timeScale = $('time-scale');
  private modeLabel = $('mode-label');
  private modeBtn = $('mode-btn') as HTMLButtonElement;
  private throttle = $('throttle') as HTMLInputElement;
  private throttleLabel = $('throttle-label');
  private throttleBox = $('throttle-box');
  private banner = $('warp-banner');
  private info = $('info-card');
  private infoLive = $('info-live');
  private destItems = new Map<string, HTMLElement>();
  private loading = $('loading');
  private toastEl = $('toast');
  private toastTimer = 0;
  private infoBody: BodyDef | null = null;
  /** 小さい画面ではワープ中は情報カードを出さず、到着後に表示する */
  private pendingInfo: BodyDef | null = null;
  private narrow = window.matchMedia('(max-width: 640px)');
  onExplore: ((id: string, mode: ExploreMode) => void) | null = null;
  onBlackHole: (() => void) | null = null;

  constructor(private app: App) {
    this.buildDestinations();
    this.bindControls();
    this.refreshToggles();
  }

  private buildDestinations(): void {
    const list = $('dest-list');
    for (const body of BODIES) {
      const li = document.createElement('li');
      li.className = `dest kind-${body.kind}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.setProperty('--c', body.color);
      const badge = exploreButtons(body.id).length ? '<span class="badge" title="たいけん できる">🧑‍🚀</span>' : '';
      btn.innerHTML = `<span class="key">${body.key ?? ''}</span><span class="dot"></span><span class="dname">${bodyName(body)}${badge}</span><span class="ddist"></span>`;
      btn.title = `${body.name}へ ワープ`;
      btn.addEventListener('click', () => {
        this.app.warpTo(body.id);
        document.body.classList.remove('dest-open');
      });
      li.appendChild(btn);
      list.appendChild(li);
      this.destItems.set(body.id, btn);
    }
  }

  private bindControls(): void {
    const app = this.app;
    this.throttle.max = String(SPEED_LEVELS.length - 1);
    this.throttle.addEventListener('input', () => {
      app.setSpeedLevel(Number(this.throttle.value));
    });
    this.throttle.addEventListener('change', () => this.throttle.blur());

    document.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.time;
        if (a === 'slower') app.changeTimeScale(-1);
        else if (a === 'faster') app.changeTimeScale(1);
        else if (a === 'pause') app.paused = !app.paused;
        else if (a === 'now') app.resetTime();
        this.update();
      }),
    );

    this.modeBtn.addEventListener('click', () => app.toggleMode());
    $('orbits-btn').addEventListener('click', () => {
      app.setOrbitsVisible(!app.orbitsVisible);
      this.refreshToggles();
    });
    $('labels-btn').addEventListener('click', () => {
      app.setLabelsVisible(!app.labelsVisible);
      this.refreshToggles();
    });
    $('help-btn').addEventListener('click', () => this.toggleHelp());
    $('help-close').addEventListener('click', () => this.toggleHelp(false));
    $('tour-btn').addEventListener('click', () => {
      if (app.tour) app.stopTour();
      else app.startTour();
      document.body.classList.remove('dest-open');
    });
    $('dest-toggle').addEventListener('click', () => document.body.classList.toggle('dest-open'));
    $('exo-bh').addEventListener('click', () => {
      app.stopTour();
      document.body.classList.remove('dest-open');
      this.onBlackHole?.();
    });
    $('info-close').addEventListener('click', () => this.hideInfo());
    $('info-more').addEventListener('click', () => {
      const open = this.info.classList.toggle('expanded');
      $('info-more').setAttribute('aria-expanded', String(open));
      $('info-more').innerHTML = open ? ruby('{閉|と}じる ▴') : ruby('もっと {知|し}りたい ▾');
    });
    $('info-warp').addEventListener('click', () => {
      if (this.infoBody) app.warpTo(this.infoBody.id);
    });
    this.banner.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (t?.dataset.action === 'cancel') {
        app.stopTour();
        app.cancelWarp();
      }
    });

    const hold = (el: HTMLElement, v: number) => {
      const on = (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        el.classList.add('on');
        app.setTouchForward(v);
      };
      const off = () => {
        el.classList.remove('on');
        app.setTouchForward(0);
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    hold($('touch-fwd'), 1);
    hold($('touch-back'), -1);
    $('touch-stop').addEventListener('click', () => app.stopShip());

    $('intro-tour').addEventListener('click', () => {
      this.closeIntro();
      app.startTour();
    });
    $('intro-free').addEventListener('click', () => this.closeIntro());
  }

  private closeIntro(): void {
    $('intro').hidden = true;
    document.body.classList.add('started');
  }

  /** 開いているオーバーレイを閉じたら true */
  closeOverlays(): boolean {
    if (!$('intro').hidden) {
      this.closeIntro();
      return true;
    }
    if (!$('help').hidden) {
      this.toggleHelp(false);
      return true;
    }
    return false;
  }

  toggleHelp(force?: boolean): void {
    const help = $('help');
    help.hidden = force === undefined ? !help.hidden : !force;
  }

  refreshToggles(): void {
    $('orbits-btn').classList.toggle('on', this.app.orbitsVisible);
    $('labels-btn').classList.toggle('on', this.app.labelsVisible);
  }

  setLoading(done: number, total: number): void {
    const ratio = total ? done / total : 1;
    this.loading.style.setProperty('--p', String(ratio));
    $('loading-text').textContent = `星の もようを かいているよ… ${done}/${total}`;
    this.loading.classList.toggle('done', done >= total);
  }

  /** ふりがな記法も使える通知 */
  toast(msg: string): void {
    this.toastEl.innerHTML = ruby(msg);
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 4500);
  }

  /** 到着したときのお知らせ */
  arrived(body: BodyDef): void {
    const ex = exploreButtons(body.id);
    if (ex.length) {
      this.toast(`🧑‍🚀 {${body.name}|${body.reading ?? body.name}}に ついたよ！ カードの ボタンで たいけん してみよう`);
      this.info.classList.add('pulse');
      window.setTimeout(() => this.info.classList.remove('pulse'), 2600);
    }
  }

  showInfo(body: BodyDef, duringWarp = false): void {
    if (duringWarp && this.narrow.matches) {
      this.pendingInfo = body;
      this.hideInfo();
      return;
    }
    this.pendingInfo = null;
    this.infoBody = body;
    $('info-name').innerHTML = bodyName(body);
    $('info-en').textContent = body.nameEn;
    $('info-desc').innerHTML = ruby(body.description);
    const facts = $('info-facts');
    facts.replaceChildren();
    for (const [k, v] of body.facts) {
      const dt = document.createElement('dt');
      dt.innerHTML = ruby(k);
      const dd = document.createElement('dd');
      dd.innerHTML = ruby(v);
      facts.append(dt, dd);
    }
    const exBox = $('info-explore');
    exBox.replaceChildren();
    for (const b of exploreButtons(body.id)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'explore-btn';
      btn.innerHTML = `<span class="ic">${b.icon}</span>${ruby(b.label)}`;
      btn.addEventListener('click', () => this.onExplore?.(body.id, b.mode));
      exBox.appendChild(btn);
    }
    exBox.hidden = exBox.childElementCount === 0;
    this.info.style.setProperty('--c', body.color);
    this.info.hidden = false;
  }

  hideInfo(): void {
    this.info.hidden = true;
    this.infoBody = null;
  }

  /** 約 10 Hz で呼ばれる */
  update(): void {
    const app = this.app;
    const sp = formatSpeed(app.measuredSpeed);
    this.speedMain.textContent = sp.main;
    this.speedSub.textContent = sp.sub;

    setHtml(this.frameName, bodyName(app.frameBody));
    const near = nearestBody(app.ship, app.positions);
    setHtml(this.nearest, `${bodyName(near.body)}まで ${formatDistance(Math.max(0, near.altitude))}`);
    const sunD = app.ship.length();
    this.sunDist.textContent = formatDistance(sunD);
    this.lightTime.textContent = lightTravelTime(sunD);

    const d = new Date(app.simTimeMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.date.textContent = Number.isFinite(d.getTime())
      ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
      : '—';
    this.timeScale.textContent = app.paused ? 'ストップ' : TIME_SCALES[app.timeScaleIndex][1];
    document.querySelector('[data-time="pause"]')?.classList.toggle('on', app.paused);

    let mode = ruby(MODE_LABEL[app.mode]);
    if (app.mode === 'orbit') mode += `：${bodyName(app.orbitTarget)}`;
    if (app.mode === 'free' && app.braking) mode += ruby('（{近|ちか}いので ゆっくり）');
    setHtml(this.modeLabel, mode);
    setHtml(
      this.modeBtn,
      app.mode === 'orbit' ? '🕹️ じぶんで そうじゅう' : app.mode === 'free' ? ruby('🔄 {星|ほし}を {見学|けんがく}') : ruby('✋ ワープを やめる'),
    );
    this.throttle.value = String(app.speedLevel);
    this.throttleLabel.textContent = formatSpeed(SPEED_LEVELS[app.speedLevel]).main;
    this.throttleBox.classList.toggle('dim', app.mode !== 'free');
    document.body.dataset.mode = app.mode;

    // 行き先リストの距離
    for (const [id, el] of this.destItems) {
      const p = app.positions.get(id)!;
      const dist = Math.max(0, app.ship.distanceTo(p) - getBody(id).radiusKm);
      const span = el.querySelector('.ddist')!;
      span.textContent = formatDistance(dist);
      el.classList.toggle('current', app.selectedId === id);
    }

    // ワープ・ツアーの案内
    const w = app.warpInfo;
    let html = '';
    if (w) {
      html = `<span class="b-title">🚀 <b style="color:${w.target.color}">${bodyName(w.target)}</b>へ ワープ{中|ちゅう}！</span>
        <span>あと ${formatDuration(w.remaining)}</span><span>のこり ${formatDistance(w.distance)}</span>`;
    }
    if (app.tour) {
      const body = getBody(GRAND_TOUR[app.tour.index]);
      const step = `${app.tour.index + 1}/${GRAND_TOUR.length}`;
      if (!w) {
        html = `<span class="b-title">ツアー ${step}：<b>${bodyName(body)}</b></span>
          <span>つぎの {星|ほし}まで ${Math.ceil(Math.max(0, app.tour.waitLeft))} {秒|びょう}</span>`;
      } else {
        html = html.replace('🚀', `🚀 ツアー ${step}`);
      }
    }
    html = html.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
    if (html) html += `<button type="button" data-action="cancel">やめる</button>`;
    setHtml(this.banner, html);
    this.banner.hidden = !html;

    setHtml($('tour-btn'), app.tour ? ruby('■ ツアーを やめる') : ruby('🚀 {太陽系|たいようけい} ツアー'));

    if (this.pendingInfo && app.mode !== 'warp') this.showInfo(this.pendingInfo);

    if (this.infoBody) {
      const p = app.positions.get(this.infoBody.id)!;
      const dist = Math.max(0, app.ship.distanceTo(p) - this.infoBody.radiusKm);
      setHtml(
        this.infoLive,
        `<div><span>${ruby('いまの きょり')}</span><b>${formatDistance(dist)}</b></div>
        <div><span>${ruby('{光|ひかり}だと')}</span><b>${lightTravelTime(dist)}</b></div>
        <div><span>${ruby('ワープだと')}</span><b>${formatDuration(app.estimateWarp(this.infoBody.id))}</b></div>`,
      );
    }
  }
}
