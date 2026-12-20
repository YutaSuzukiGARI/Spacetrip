/**
 * 効果音と BGM を Web Audio で合成する（音声ファイルなし）。
 * 最初のクリック・タップ（ユーザー操作）で unlock() を呼ぶまで鳴らない（ブラウザの決まり）。
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private noise: AudioBuffer | null = null;
  private beamNodes: { stop: () => void } | null = null;
  private chargeNodes: { stop: () => void; osc: OscillatorNode } | null = null;
  private lastPlay = new Map<string, number>();
  private music: Music | null = null;
  soundOn = true;
  musicOn = true;
  volume = 0.8;

  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 6;
      this.master = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus.connect(this.comp);
      this.musicBus.connect(this.comp);
      this.comp.connect(this.master);
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.music = new Music(this.ctx, this.musicBus);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  applyVolumes(): void {
    if (!this.master || !this.sfxBus || !this.musicBus) return;
    this.master.gain.value = this.volume;
    this.sfxBus.gain.value = this.soundOn ? 0.9 : 0;
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
  }

  /** BGM の盛り上がり：0 = メニュー、1 = 戦闘、2 = ボス、-1 = 止める */
  setMusic(level: number): void {
    this.music?.setLevel(level);
  }

  private ok(key: string, minGap: number): boolean {
    if (!this.ctx || !this.soundOn) return false;
    const t = this.ctx.currentTime;
    if (t - (this.lastPlay.get(key) ?? -1) < minGap) return false;
    this.lastPlay.set(key, t);
    return true;
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, pan = 0): void {
    const c = this.ctx!;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, gain, 0.004, dur);
    let node: AudioNode = g;
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      node = p;
    }
    o.connect(g);
    node.connect(this.sfxBus!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, gain: number, f0: number, f1: number, q = 0.8, type: BiquadFilterType = 'lowpass', delay = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    this.env(g, t, gain, 0.005, dur);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.1);
  }

  // ───────────── 効果音 ─────────────

  repeater(): void {
    if (!this.ok('rep', 0.05)) return;
    this.tone('square', 1500 + Math.random() * 200, 260, 0.09, 0.07);
    this.tone('sawtooth', 900, 120, 0.07, 0.04);
  }
  scatter(): void {
    if (!this.ok('sca', 0.08)) return;
    this.noiseBurst(0.18, 0.35, 5000, 400, 0.7);
    this.tone('sawtooth', 420, 60, 0.16, 0.12);
  }
  tap(): void {
    if (!this.ok('tap', 0.08)) return;
    this.tone('sawtooth', 1800, 200, 0.18, 0.12);
  }
  enemyShot(dist: number): void {
    if (dist > 1600 || !this.ok('en', 0.06)) return;
    const k = Math.max(0.1, 1 - dist / 1600);
    this.tone('square', 900, 180, 0.12, 0.035 * k);
  }
  missile(): void {
    if (!this.ok('mis', 0.05)) return;
    this.noiseBurst(0.5, 0.3, 2500, 300, 1.2, 'bandpass');
    this.tone('sawtooth', 200, 600, 0.35, 0.05);
  }
  lock(count: number): void {
    if (!this.ok('lock', 0.03)) return;
    this.tone('sine', 1000 + count * 140, 1000 + count * 140, 0.07, 0.12);
  }
  hit(shield: boolean): void {
    if (!this.ok('hit', 0.045)) return;
    if (shield) this.tone('sine', 2200, 1400, 0.06, 0.05);
    else this.noiseBurst(0.05, 0.12, 6000, 2000, 1, 'highpass');
  }
  blocked(): void {
    if (!this.ok('blk', 0.12)) return;
    this.tone('triangle', 520, 480, 0.15, 0.1);
  }
  explosion(size: 'S' | 'M' | 'L' | 'BOSS', dist = 0): void {
    if (!this.ok(`ex${size}`, size === 'S' ? 0.04 : 0.08)) return;
    const k = Math.max(0.25, 1 - dist / 3000);
    const dur = size === 'S' ? 0.5 : size === 'M' ? 0.9 : size === 'L' ? 1.8 : 3.5;
    const g = (size === 'S' ? 0.45 : size === 'M' ? 0.6 : 0.8) * k;
    this.noiseBurst(dur, g, size === 'S' ? 3000 : 1800, 80, 0.7);
    this.tone('sine', size === 'BOSS' ? 70 : 110, 28, dur * 0.9, g * 0.9);
    if (size === 'L' || size === 'BOSS') {
      this.noiseBurst(dur * 0.6, g * 0.5, 600, 60, 1, 'lowpass', 0.12);
      this.tone('sawtooth', 60, 25, dur, g * 0.3);
    }
  }
  playerHit(shield: boolean): void {
    if (!this.ok('ph', 0.08)) return;
    if (shield) {
      this.tone('sine', 700, 300, 0.18, 0.14);
      this.noiseBurst(0.12, 0.1, 4000, 1500, 2, 'bandpass');
    } else {
      this.noiseBurst(0.25, 0.4, 1200, 100, 0.8);
      this.tone('square', 160, 50, 0.25, 0.12);
    }
  }
  overheat(): void {
    if (!this.ok('oh', 0.5)) return;
    this.noiseBurst(0.6, 0.25, 8000, 1500, 1, 'highpass');
    this.tone('square', 300, 150, 0.4, 0.06);
  }
  dodge(): void {
    if (!this.ok('dg', 0.2)) return;
    this.noiseBurst(0.35, 0.22, 600, 3500, 1.5, 'bandpass');
  }
  boostStart(): void {
    if (!this.ok('bst', 0.3)) return;
    this.noiseBurst(0.6, 0.25, 300, 2400, 1.2, 'bandpass');
    this.tone('sawtooth', 80, 220, 0.5, 0.08);
  }
  pickup(): void {
    if (!this.ok('pk', 0.1)) return;
    [660, 880, 1320].forEach((f, i) => setTimeout(() => this.ctx && this.tone('sine', f, f, 0.12, 0.12), i * 60));
  }
  emp(): void {
    if (!this.ok('emp', 0.3)) return;
    this.tone('sawtooth', 1800, 40, 0.9, 0.2);
    this.noiseBurst(0.8, 0.3, 9000, 200, 1, 'bandpass');
  }
  torpedo(): void {
    if (!this.ok('tor', 0.2)) return;
    this.tone('sine', 140, 60, 0.6, 0.3);
    this.noiseBurst(0.6, 0.25, 900, 200, 1);
  }
  /** 敵のワープアウト：シュワッと上がる音 */
  warp(big: boolean, dist = 0): void {
    if (!this.ok('warp', 0.12)) return;
    const v = Math.max(0.15, 1 - dist / 3500);
    this.noiseBurst(big ? 0.9 : 0.45, (big ? 0.28 : 0.14) * v, 300, big ? 2400 : 5000, 1.2, 'bandpass');
    this.tone('sine', big ? 900 : 1600, big ? 120 : 300, big ? 0.8 : 0.35, (big ? 0.12 : 0.06) * v);
  }
  /** 修理：きらきら上がる音（pickup と同じ） */
  alarm(): void {
    if (!this.ctx || !this.soundOn) return;
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        if (!this.ctx) return;
        this.tone('square', 880, 880, 0.22, 0.08);
        setTimeout(() => this.ctx && this.tone('square', 660, 660, 0.22, 0.08), 260);
      }, i * 560);
    }
  }
  cannonCharge(): void {
    if (!this.ctx || !this.soundOn) return;
    this.tone('sawtooth', 60, 600, 3.0, 0.12);
    this.tone('sine', 120, 1200, 3.0, 0.1);
  }
  bigBeam(): void {
    if (!this.ok('bb', 0.5)) return;
    this.noiseBurst(2.2, 0.5, 400, 100, 0.7);
    this.tone('sawtooth', 55, 40, 2.2, 0.25);
  }
  ui(kind: 'move' | 'select' | 'start' | 'back'): void {
    if (!this.ok(`ui${kind}`, 0.04)) return;
    if (kind === 'move') this.tone('sine', 1200, 1200, 0.04, 0.06);
    else if (kind === 'select') this.tone('triangle', 880, 1320, 0.1, 0.1);
    else if (kind === 'back') this.tone('triangle', 660, 440, 0.1, 0.08);
    else {
      this.tone('sawtooth', 220, 880, 0.5, 0.12);
      this.noiseBurst(0.6, 0.2, 400, 4000, 1.4, 'bandpass');
    }
  }
  fanfare(win: boolean): void {
    if (!this.ctx || !this.soundOn) return;
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((f, i) => setTimeout(() => this.ctx && (this.tone('triangle', f, f, 0.35, 0.15), this.tone('sawtooth', f / 2, f / 2, 0.35, 0.05)), i * (win ? 140 : 260)));
  }

  /** ビームキャノンのチャージ音（押している間だけ上がっていく） */
  chargeStart(): void {
    if (!this.ctx || !this.soundOn) return;
    this.chargeStop();
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.2);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    o.connect(f).connect(g).connect(this.sfxBus!);
    o.start(t);
    this.chargeNodes = {
      osc: o,
      stop: () => {
        const tt = c.currentTime;
        g.gain.cancelScheduledValues(tt);
        g.gain.setTargetAtTime(0.0001, tt, 0.03);
        o.stop(tt + 0.2);
      },
    };
  }
  chargeStop(): void {
    this.chargeNodes?.stop();
    this.chargeNodes = null;
  }

  beamStart(charge: number): void {
    this.chargeStop();
    if (!this.ctx || !this.soundOn) return;
    this.beamStop();
    const c = this.ctx;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900 + charge * 600;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.05);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 70;
    const og = c.createGain();
    og.gain.value = 0.25;
    src.connect(f).connect(g).connect(this.sfxBus!);
    o.connect(og).connect(g);
    src.start(t);
    o.start(t);
    this.tone('sine', 300, 40, 0.5, 0.4);
    this.beamNodes = {
      stop: () => {
        const tt = c.currentTime;
        g.gain.cancelScheduledValues(tt);
        g.gain.setTargetAtTime(0.0001, tt, 0.08);
        src.stop(tt + 0.5);
        o.stop(tt + 0.5);
      },
    };
  }
  beamStop(): void {
    this.beamNodes?.stop();
    this.beamNodes = null;
  }

  stopAll(): void {
    this.chargeStop();
    this.beamStop();
  }
}

/**
 * かんたんな BGM（スペースオペラ風の短調の進行：i – VI – III – VII）。
 * level 0：パッドとベース、1：ドラムが入る、2：ボス（アルペジオと速いハイハット）
 */
class Music {
  private level = -1;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private readonly bpm = 132;
  // D 短調：Dm – B♭ – F – C
  private readonly chords = [
    [50, 53, 57],
    [46, 50, 53],
    [53, 57, 60],
    [48, 52, 55],
  ];

  constructor(
    private ctx: AudioContext,
    private out: GainNode,
  ) {}

  setLevel(level: number): void {
    if (level === this.level) return;
    this.level = level;
    if (level < 0) {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    if (this.timer === null) {
      this.nextTime = this.ctx.currentTime + 0.1;
      this.step = 0;
      this.timer = window.setInterval(() => this.schedule(), 25);
    }
  }

  private freq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  private schedule(): void {
    const spb = 60 / this.bpm / 4; // 16 分音符
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step = (this.step + 1) % 64;
    }
  }

  private voice(type: OscillatorType, f: number, t: number, dur: number, gain: number, cutoff: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    const fl = c.createBiquadFilter();
    o.type = type;
    o.frequency.value = f;
    fl.type = 'lowpass';
    fl.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private drum(kind: 'kick' | 'snare' | 'hat', t: number): void {
    const c = this.ctx;
    if (kind === 'kick') {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + 0.3);
    } else {
      const len = kind === 'snare' ? 0.18 : 0.04;
      const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const s = c.createBufferSource();
      s.buffer = b;
      const f = c.createBiquadFilter();
      f.type = kind === 'snare' ? 'bandpass' : 'highpass';
      f.frequency.value = kind === 'snare' ? 1800 : 7000;
      const g = c.createGain();
      g.gain.value = kind === 'snare' ? 0.5 : 0.18;
      s.connect(f).connect(g).connect(this.out);
      s.start(t);
    }
  }

  private playStep(step: number, t: number, spb: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = this.chords[bar];
    const lvl = this.level;
    // パッド（小節の頭）
    if (s === 0) for (const n of chord) this.voice('sawtooth', this.freq(n + 12), t, spb * 16, 0.035, 1400);
    // ベース（8 分で刻む）
    if (s % 2 === 0) this.voice('sawtooth', this.freq(chord[0] - 12), t, spb * 1.8, lvl >= 1 ? 0.16 : 0.09, lvl >= 1 ? 900 : 500);
    if (lvl >= 1) {
      if (s % 4 === 0) this.drum('kick', t);
      if (s === 4 || s === 12) this.drum('snare', t);
      if (s % 2 === 1 || (lvl >= 2 && s % 2 === 0)) this.drum('hat', t);
    }
    if (lvl >= 2) {
      // ボス：アルペジオ
      const n = chord[s % 3] + 24 + (s % 6 === 5 ? 12 : 0);
      this.voice('square', this.freq(n), t, spb * 0.9, 0.04, 3000);
    } else if (lvl === 1 && (s === 0 || s === 6 || s === 10)) {
      // 戦闘：英雄っぽい合いの手
      this.voice('triangle', this.freq(chord[2] + 12), t, spb * 3, 0.05, 2500);
    }
  }
}
