import { emptyInput, type PlayerInput } from '../sim/flight';

export type Device = 'mouse' | 'keyboard' | 'touch' | 'gamepad';

const DOUBLE_TAP = 0.28;
const MOUSE_DEADZONE = 0.05;

/**
 * キーボード・マウス・タッチ・ゲームパッドを、ゲームの操作（PlayerInput）へまとめる。
 * 押した瞬間だけの操作（回避・目標切替・ポーズ）は、次の sim ステップで 1 回だけ使われるようにためておく。
 */
export class InputManager {
  private keys = new Set<string>();
  private lastTap = new Map<string, number>();
  /** マウスの位置（画面中央が 0、短い辺の 0.35 倍で ±1） */
  private mouse = { x: 0, y: 0, inside: false, active: false, left: false, right: false, middle: false };
  private touchStick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private touchButtons = { fire: false, special: false, boost: false };
  private edgeDodge = 0;
  private edgeCycle = false;
  private padPrev: boolean[] = [];
  lastDevice: Device = 'mouse';
  invertY = false;
  enabled = false;
  /** 画面上のマウス位置（HUD の操縦カーソル用、ピクセル） */
  readonly cursor = { x: 0, y: 0, visible: false };
  onPause: () => void = () => {};

  constructor(private surface: HTMLElement) {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.left = this.mouse.right = false;
      this.touchButtons.fire = this.touchButtons.boost = this.touchButtons.special = false;
    });
    surface.addEventListener('pointermove', this.pointermove);
    surface.addEventListener('pointerdown', this.pointerdown);
    window.addEventListener('pointerup', this.pointerup);
    window.addEventListener('pointercancel', this.pointerup);
    surface.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        this.mouse.inside = false;
        this.cursor.visible = false;
      }
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** タッチ用のボタン（押している間 true） */
  bindTouchButton(el: HTMLElement, key: 'fire' | 'special' | 'boost' | 'dodge'): void {
    const down = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.lastDevice = 'touch';
      if (key === 'dodge') {
        // スティックを左にたおしていれば左へ、それ以外は右へ回避
        const st = this.touchStick;
        this.edgeDodge = st.id >= 0 && (st.x - st.ox) / this.stickRadius < -0.2 ? -1 : 1;
      }
      else this.touchButtons[key] = true;
      el.classList.add('down');
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      if (key !== 'dodge') this.touchButtons[key] = false;
      el.classList.remove('down');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get touchStickState() {
    return this.touchStick;
  }

  private isTyping(e: Event): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  }

  private keydown = (e: KeyboardEvent) => {
    if (this.isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!this.enabled) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    this.lastDevice = 'keyboard';
    if (!e.repeat) {
      const now = performance.now() / 1000;
      if (e.code === 'KeyA' || e.code === 'KeyD') {
        const prev = this.lastTap.get(e.code) ?? -1;
        if (now - prev < DOUBLE_TAP) {
          this.edgeDodge = e.code === 'KeyA' ? -1 : 1;
          this.lastTap.delete(e.code);
        } else {
          this.lastTap.set(e.code, now);
        }
      }
      if (e.code === 'KeyF') this.edgeDodge = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? -1 : 1;
      if (e.code === 'Tab' || e.code === 'KeyR') this.edgeCycle = true;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.onPause();
      }
      if (e.code.startsWith('Arrow')) this.mouse.active = false;
    }
    this.keys.add(e.code);
  };

  private updateMouse(e: PointerEvent): void {
    const r = this.surface.getBoundingClientRect();
    const s = Math.min(r.width, r.height) * 0.35;
    this.mouse.x = (e.clientX - r.left - r.width / 2) / s;
    this.mouse.y = -(e.clientY - r.top - r.height / 2) / s;
    this.cursor.x = e.clientX - r.left;
    this.cursor.y = e.clientY - r.top;
  }

  private pointermove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.updateMouse(e);
      this.mouse.inside = true;
      this.mouse.active = true;
      this.cursor.visible = true;
      this.lastDevice = 'mouse';
    } else if (e.pointerId === this.touchStick.id) {
      const st = this.touchStick;
      st.x = e.clientX;
      st.y = e.clientY;
      // 指が円の外まで行ったら、スティックの中心もついてくる（戻したときにすぐ反応する）
      const r = this.stickRadius;
      const dx = st.x - st.ox;
      const dy = st.y - st.oy;
      const d = Math.hypot(dx, dy);
      if (d > r) {
        st.ox = st.x - (dx / d) * r;
        st.oy = st.y - (dy / d) * r;
      }
    }
  };

  /** 仮想スティックの半径（ピクセル）。スマホの短い辺の 16% */
  get stickRadius(): number {
    return Math.max(44, Math.min(window.innerWidth, window.innerHeight) * 0.16);
  }

  private pointerdown = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      this.updateMouse(e);
      this.mouse.inside = true;
      this.mouse.active = true;
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) this.mouse.right = true;
      if (e.button === 1) {
        this.mouse.middle = true;
        this.edgeCycle = true;
        e.preventDefault();
      }
      this.lastDevice = 'mouse';
    } else {
      // タッチ：画面の左側でつかんだら仮想スティック
      const r = this.surface.getBoundingClientRect();
      if (e.clientX - r.left < r.width * 0.55 && this.touchStick.id < 0) {
        this.touchStick.id = e.pointerId;
        this.touchStick.ox = this.touchStick.x = e.clientX;
        this.touchStick.oy = this.touchStick.y = e.clientY;
        this.lastDevice = 'touch';
      }
    }
  };

  private pointerup = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
      if (e.button === 1) this.mouse.middle = false;
    } else if (e.pointerId === this.touchStick.id) {
      this.touchStick.id = -1;
    }
  };

  /** 今の操作を読む（ゲームパッドもここで読む） */
  sample(): PlayerInput {
    const k = this.keys;
    const inp = emptyInput();
    if (!this.enabled) return inp;
    // 旋回
    let sx = 0;
    let sy = 0;
    if (k.has('ArrowLeft')) sx -= 1;
    if (k.has('ArrowRight')) sx += 1;
    if (k.has('ArrowUp')) sy += 1;
    if (k.has('ArrowDown')) sy -= 1;
    if (sx === 0 && sy === 0 && this.mouse.inside && this.mouse.active) {
      let mx = this.mouse.x;
      let my = this.mouse.y;
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
      const l2 = Math.min(1, len);
      const k2 = l2 < MOUSE_DEADZONE ? 0 : (l2 - MOUSE_DEADZONE) / (1 - MOUSE_DEADZONE) / Math.max(l2, 1e-6);
      sx = mx * k2;
      sy = my * k2;
    }
    if (this.touchStick.id >= 0) {
      const r = this.stickRadius;
      const x = (this.touchStick.x - this.touchStick.ox) / r;
      const y = -(this.touchStick.y - this.touchStick.oy) / r;
      // 小さな遊び＋ゆるいカーブ（少しだけ倒すと細かくねらえる）
      const len = Math.min(1, Math.hypot(x, y));
      const k = len < 0.1 ? 0 : Math.pow((len - 0.1) / 0.9, 1.35) / Math.max(len, 1e-6);
      sx = Math.max(-1, Math.min(1, x * k));
      sy = Math.max(-1, Math.min(1, y * k));
    }
    inp.steerX = sx;
    inp.steerY = this.invertY ? -sy : sy;
    inp.roll = (k.has('KeyD') || k.has('KeyE') ? 1 : 0) - (k.has('KeyA') || k.has('KeyQ') ? 1 : 0);
    inp.boost = k.has('KeyW') || k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight') || this.touchButtons.boost;
    inp.brake = k.has('KeyS') || k.has('KeyX');
    inp.firePrimary = this.mouse.left || k.has('KeyJ') || k.has('KeyZ') || this.touchButtons.fire;
    inp.fireSecondary = this.mouse.right || k.has('KeyK') || k.has('KeyC') || this.touchButtons.special;
    inp.dodge = this.edgeDodge;
    inp.cycleTarget = this.edgeCycle;
    this.readGamepad(inp);
    return inp;
  }

  /** 押した瞬間の操作を使い終わった */
  consumeEdges(): void {
    this.edgeDodge = 0;
    this.edgeCycle = false;
  }

  private readGamepad(inp: PlayerInput): void {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const edge = (i: number) => b(i) && !this.padPrev[i];
      const used = Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15 || pad.buttons.some((x) => x.pressed);
      if (used) this.lastDevice = 'gamepad';
      if (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15) {
        inp.steerX = dead(ax);
        inp.steerY = (this.invertY ? 1 : -1) * dead(ay);
      }
      if (b(0)) inp.boost = true;
      if (b(1)) inp.brake = true;
      if (b(7) || (pad.buttons[7]?.value ?? 0) > 0.3) inp.firePrimary = true;
      if (b(6) || (pad.buttons[6]?.value ?? 0) > 0.3) inp.fireSecondary = true;
      if (b(4)) inp.roll = -1;
      if (b(5)) inp.roll = 1;
      if (edge(2)) inp.dodge = ax < -0.2 ? -1 : 1;
      if (edge(3)) inp.cycleTarget = true;
      if (edge(9)) this.onPause();
      this.padPrev = pad.buttons.map((x) => x.pressed);
      break;
    }
  }

  /** 今の操作方法（HUD の説明の切り替え用） */
  get isTouch(): boolean {
    return this.lastDevice === 'touch';
  }
}
