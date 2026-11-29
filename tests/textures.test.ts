import { describe, expect, it } from 'vitest';
import { BODIES } from '../src/data/bodies';
import { TEXTURE_KEYS, generateTexture } from '../src/scene/textureRecipes';

describe('procedural textures', () => {
  it('すべての天体のテクスチャにレシピがある', () => {
    for (const b of BODIES) {
      for (const key of [b.texture, b.cloudTexture, b.roughnessTexture, b.rings?.texture]) {
        if (key) expect(TEXTURE_KEYS).toContain(key);
      }
    }
  });

  for (const key of TEXTURE_KEYS) {
    it(`${key} を生成できる`, () => {
      const t = generateTexture(key, 0.125);
      expect(t.data.length).toBe(t.width * t.height * 4);
      let sum = 0;
      for (let i = 0; i < t.data.length; i++) sum += t.data[i];
      expect(sum).toBeGreaterThan(0);
    });
  }
});
