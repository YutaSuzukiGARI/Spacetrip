import { describe, expect, it } from 'vitest';
import { BODIES } from '../src/data/bodies';
import { existsSync } from 'node:fs';
import { TEXTURE_KEYS, generateTexture } from '../src/scene/textureRecipes';
import { NASA_TEXTURES } from '../src/scene/textures';

describe('procedural textures', () => {
  it('すべての天体のテクスチャに、NASA の画像かレシピがある', () => {
    for (const b of BODIES) {
      for (const key of [b.texture, b.cloudTexture, b.roughnessTexture, b.rings?.texture, b.bumpTexture]) {
        if (key) expect(NASA_TEXTURES.has(key) || TEXTURE_KEYS.includes(key)).toBe(true);
      }
    }
  });

  it('NASA の画像ファイルがそろっている', () => {
    for (const key of NASA_TEXTURES) expect(existsSync(`public/textures/${key}.jpg`), key).toBe(true);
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
