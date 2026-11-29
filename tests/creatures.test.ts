import { describe, expect, it } from 'vitest';
import { ANIMALS, ARMSTRONG_BAR, PLACES, simulate, type AnimalId } from '../src/explore/creatures';
import { BODY_BY_ID } from '../src/data/bodies';

const animals = Object.keys(ANIMALS) as AnimalId[];

describe('もしも いきものが いたら？', () => {
  it('どの場所も、ある天体を指している', () => {
    for (const p of Object.values(PLACES)) expect(BODY_BY_ID.has(p.bodyId)).toBe(true);
  });

  for (const placeId of Object.keys(PLACES)) {
    for (const a of animals) {
      it(`${a} @ ${placeId}：時間順で、あぶなければ その時間がある`, () => {
        const r = simulate(a, placeId);
        expect(r.events.length).toBeGreaterThan(0);
        for (let i = 1; i < r.events.length; i++) expect(r.events[i].t).toBeGreaterThanOrEqual(r.events[i - 1].t);
        if (r.criticalAt !== null) {
          expect(r.survives).toBe(false);
          const first = r.events.find((e) => e.danger >= 1);
          expect(first?.t).toBe(r.criticalAt);
        }
        expect(r.summary.length).toBeGreaterThan(10);
      });
    }
  }

  it('地球では みんな くらせる', () => {
    for (const a of animals) expect(simulate(a, 'earth').survives).toBe(true);
  });

  it('ネコとペンギンは、地球のほかでは くらせない', () => {
    for (const placeId of Object.keys(PLACES)) {
      if (placeId === 'earth') continue;
      expect(simulate('cat', placeId).survives).toBe(false);
      expect(simulate('penguin', placeId).survives).toBe(false);
    }
  });

  it('クマムシは真空・寒さにたえるが、金星と昼の水星の熱にはたえられない', () => {
    for (const id of ['moon', 'mars', 'pluto', 'neptune', 'titan']) expect(simulate('tardigrade', id).survives).toBe(true);
    expect(simulate('tardigrade', 'venus').survives).toBe(false);
    expect(simulate('tardigrade', 'mercury').survives).toBe(false);
  });

  it('火星の気圧は、体温で水が沸騰するアームストロング限界より低い', () => {
    expect(PLACES.mars.bar).toBeLessThan(ARMSTRONG_BAR);
    expect(simulate('cat', 'mars').events.some((e) => e.effect === 'swell')).toBe(true);
  });

  it('金星はすぐに熱であぶない。こげる・こおる などの変化も見られる', () => {
    expect(simulate('cat', 'venus').criticalAt).toBeLessThan(1);
    expect(simulate('cat', 'venus').events.some((e) => e.effect === 'burn')).toBe(true);
    expect(simulate('cat', 'neptune').events.some((e) => e.effect === 'iced')).toBe(true);
  });
});
