/** キーボード・マウス・タッチ入力をまとめる */
export interface InputHandlers {
  onKey: (code: string, ev: KeyboardEvent) => void;
  onDrag: (dx: number, dy: number) => void;
  onZoom: (factor: number) => void;
  onUserActivity: () => void;
}

export class Input {
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  /** タッチ用の前進・後退ボタン */
  touchForward = 0;

  constructor(
    surface: HTMLElement,
    private handlers: InputHandlers,
  ) {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', () => this.keys.clear());
    surface.addEventListener('pointerdown', this.pointerdown);
    window.addEventListener('pointermove', this.pointermove);
    window.addEventListener('pointerup', this.pointerup);
    window.addEventListener('pointercancel', this.pointerup);
    surface.addEventListener('wheel', this.wheel, { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  private isTyping(ev: Event): boolean {
    const t = ev.target as HTMLElement | null;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  private keydown = (ev: KeyboardEvent) => {
    if (this.isTyping(ev) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) ev.preventDefault();
    if (!ev.repeat) this.handlers.onKey(ev.code, ev);
    this.keys.add(ev.code);
  };

  private keyup = (ev: KeyboardEvent) => {
    this.keys.delete(ev.code);
  };

  private pointerdown = (ev: PointerEvent) => {
    this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.pointers.size === 2) this.pinchDist = this.currentPinch();
    this.handlers.onUserActivity();
  };

  private pointermove = (ev: PointerEvent) => {
    const p = this.pointers.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x;
    const dy = ev.clientY - p.y;
    p.x = ev.clientX;
    p.y = ev.clientY;
    if (this.pointers.size === 1) {
      this.handlers.onDrag(dx, dy);
    } else if (this.pointers.size === 2) {
      const d = this.currentPinch();
      if (this.pinchDist > 0 && d > 0) this.handlers.onZoom(this.pinchDist / d);
      this.pinchDist = d;
    }
  };

  private pointerup = (ev: PointerEvent) => {
    this.pointers.delete(ev.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
  };

  private currentPinch(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private wheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const delta = ev.deltaMode === 1 ? ev.deltaY * 30 : ev.deltaY;
    this.handlers.onZoom(Math.exp(Math.max(-200, Math.min(200, delta)) * 0.0015));
    this.handlers.onUserActivity();
  };
}
