/**
 * 降下体験の効果音（Web Audio で合成。音声ファイルは使わない）。
 * - 風の音：速さや乱気流で大きく・高くなる
 * - ゴーという低い音：大気圏突入や深い所の圧力
 * - かみなり：光ってから少しおくれて鳴る
 */
export class DiveAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private sources: AudioBufferSourceNode[] = [];
  muted = false;

  /** ユーザー操作（クリック）の中で呼ぶ */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // 2 秒分のノイズを使い回す（ピンクノイズ寄りにして耳に痛くない音に）
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    this.noise = buf;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windFilter.connect(this.windGain).connect(this.master);
    this.loop(this.windFilter);

    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 110;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    low.connect(this.rumbleGain).connect(this.master);
    this.loop(low);
  }

  private loop(dest: AudioNode): void {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.connect(dest);
    src.start();
    this.sources.push(src);
  }

  /**
   * @param wind 風の強さ 0–1
   * @param pitch 風の音の高さ 0–1
   * @param rumble 低い音 0–1
   */
  update(wind: number, pitch: number, rumble: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter || !this.rumbleGain) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.05 + wind * 0.6, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(220 + pitch * 1800, t, 0.3);
    this.rumbleGain.gain.setTargetAtTime(rumble * 1.4, t, 0.3);
  }

  /** かみなり（delay 秒後に鳴る） */
  thunder(delay: number, strength: number): void {
    if (!this.ctx || !this.noise || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 2.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1.6 * strength, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 3.2);
  }

  /** つばさの はばたき（バサッ） */
  flap(): void {
    if (!this.ctx || !this.noise || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(380, t);
    f.frequency.exponentialRampToValueAtTime(160, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1.1, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.4);
  }

  /** 着地のドスン */
  thud(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.7);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  stop(): void {
    if (!this.ctx) return;
    void this.ctx.suspend();
  }
}
