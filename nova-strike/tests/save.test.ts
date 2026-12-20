import { describe, expect, it } from 'vitest';
import { defaultSave, sanitizeSave } from '../src/save';

describe('セーブデータ', () => {
  it('壊れたデータでも遊べる形に直す', () => {
    const d = sanitizeSave({ slots: [{ frame: 'nope', primary: 'x', paint: { body: 'red' } }, null], slot: 99, settings: { volume: 'loud' } });
    const def = defaultSave();
    expect(d.slots.length).toBe(3);
    expect(d.slots[0].frame).toBe(def.slots[0].frame);
    expect(d.slots[0].paint.body).toMatch(/^#[0-9a-f]{6}$/i);
    expect(d.slot).toBe(0);
    expect(d.settings.volume).toBeGreaterThanOrEqual(0);
    expect(d.settings.volume).toBeLessThanOrEqual(1);
  });

  it('正しいデータはそのまま残る', () => {
    const src = defaultSave();
    src.slots[1] = { ...src.slots[1], primary: 'missile', paint: { body: '#123456', accent: '#abcdef', glow: '#ff00ff' } };
    src.slot = 2;
    src.settings.difficulty = 'ace';
    src.best['m1:ace'] = { score: 1234, rank: 'A' };
    const d = sanitizeSave(JSON.parse(JSON.stringify(src)));
    expect(d.slots[1].primary).toBe('missile');
    expect(d.slots[1].paint.glow).toBe('#ff00ff');
    expect(d.slot).toBe(2);
    expect(d.settings.difficulty).toBe('ace');
    expect(d.best['m1:ace'].score).toBe(1234);
  });

  it('null や文字列でも初期データになる', () => {
    expect(sanitizeSave(null).slots.length).toBe(3);
    expect(sanitizeSave('garbage').settings.difficulty).toBe('normal');
  });
});
