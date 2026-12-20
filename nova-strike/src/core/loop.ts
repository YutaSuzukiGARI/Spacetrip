/**
 * 固定タイムステップのループ。sim は常に STEP 秒ずつ進み、描画は前回と今回の状態を alpha で補間する。
 * timeScale を下げるとヒットストップやスローモーションになる（実時間は進む）。
 */
export const STEP = 1 / 60;
const MAX_STEPS_PER_FRAME = 8;

export class FixedLoop {
  private acc = 0;
  timeScale = 1;
  /** ヒットストップの残り（実時間・秒）と、そのあいだの時間倍率 */
  private stopTime = 0;
  private stopScale = 1;
  /** 直前の advance で使った時間倍率（描画の演出をスローに合わせるため） */
  lastScale = 1;

  /** 実時間 dt を受け取り、進めるべきステップ数を返す。alpha は補間係数 */
  advance(dtReal: number): { steps: number; alpha: number } {
    const dt = Math.min(dtReal, 0.1);
    let scale = this.timeScale;
    if (this.stopTime > 0) {
      this.stopTime -= dt;
      scale *= this.stopScale;
    }
    this.lastScale = scale;
    this.acc += dt * scale;
    let steps = Math.floor(this.acc / STEP);
    if (steps > MAX_STEPS_PER_FRAME) {
      steps = MAX_STEPS_PER_FRAME;
      this.acc = 0;
    } else {
      this.acc -= steps * STEP;
    }
    return { steps, alpha: this.acc / STEP };
  }

  /** 実時間 duration 秒のあいだ、時間を scale 倍にする（強いほうを優先） */
  hitStop(duration: number, scale: number): void {
    if (this.stopTime > 0 && scale > this.stopScale && this.stopTime > duration * 0.5) return;
    this.stopTime = Math.max(this.stopTime, duration);
    this.stopScale = scale;
  }

  reset(): void {
    this.acc = 0;
    this.stopTime = 0;
    this.timeScale = 1;
    this.lastScale = 1;
  }
}
