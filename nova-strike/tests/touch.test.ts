import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 画面のない環境で、タッチの処理だけを確かめるための最小のにせ DOM */
class FakeElement {
  classList = { add() {}, remove() {} };
  constructor(private cls = '') {}
  addEventListener() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 360 };
  }
  closest(sel: string) {
    return this.cls && (sel === '.t-btn' || sel === 'button') ? this : null;
  }
}
const canvas = new FakeElement();
const fireBtn = new FakeElement('t-btn');
type T = { identifier: number; clientX: number; clientY: number; target: FakeElement };

async function setup() {
  const { InputManager } = await import('../src/ui/input');
  const input = new InputManager(canvas as unknown as HTMLElement);
  input.bindTouchButton(fireBtn as unknown as HTMLElement, 'fire');
  input.enabled = true;
  const down: T[] = [];
  const send = (type: string, t: T) => {
    const i = down.findIndex((x) => x.identifier === t.identifier);
    if (i >= 0) down.splice(i, 1);
    if (type === 'touchstart' || type === 'touchmove') down.push(t);
    document.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { changedTouches: [t], touches: [...down] }));
  };
  return { input, send, home: input.stickHome(), r: input.stickRadius };
}

beforeEach(() => {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { ontouchstart: null, innerWidth: 800, innerHeight: 360 }));
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('Element', FakeElement);
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

describe('タッチのスティック', () => {
  // iOS は大きな数やマイナスの番号を使う
  for (const id of [0, 1, 1845270001, -1, -1845270001]) {
    it(`指の番号が ${id} でも、押す・動かす・はなすが効く`, async () => {
      const { input, send, home, r } = await setup();
      const at = (dx: number, dy: number): T => ({ identifier: id, clientX: home.x + dx * r, clientY: home.y + dy * r, target: canvas });
      send('touchstart', at(0.9, 0));
      expect(input.sample().steerX).toBeGreaterThan(0.7);
      send('touchmove', at(-0.9, 0));
      expect(input.sample().steerX).toBeLessThan(-0.7);
      send('touchmove', at(0, -0.9));
      expect(input.sample().steerY).toBeGreaterThan(0.7);
      const fire: T = { identifier: id + 1, clientX: 750, clientY: 300, target: fireBtn };
      send('touchstart', fire);
      expect(input.sample().firePrimary).toBe(true);
      expect(input.sample().steerY).toBeGreaterThan(0.7);
      send('touchend', at(0, -0.9));
      expect(input.sample().steerY).toBeCloseTo(0);
      expect(input.sample().firePrimary).toBe(true);
      send('touchend', fire);
      expect(input.sample().firePrimary).toBe(false);
    });
  }
});
