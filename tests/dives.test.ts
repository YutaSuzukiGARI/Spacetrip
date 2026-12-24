import { describe, expect, it } from 'vitest';
import { getBody } from '../src/data/bodies';
import { altitudeText, countText, elapsedText, jpNum, kmhText, pressureText, speedText, temperatureText } from '../src/explore/dive';
import { DIVES, atmosphereAt, diveStateAt, envAt, plasmaAt, povLook } from '../src/explore/dives';
import { isVolumetric } from '../src/explore/cloudVolume';
import { plutoCellEdge } from '../src/explore/terrain';
import { TEXTURE_KEYS } from '../src/scene/textureRecipes';
import { NASA_TEXTURES } from '../src/scene/textures';

describe('降下体験のデータ', () => {
  for (const def of Object.values(DIVES)) {
    describe(def.id, () => {
      it('キーは時間順で、高さは下がっていくだけ', () => {
        for (let i = 1; i < def.keys.length; i++) {
          expect(def.keys[i].t).toBeGreaterThan(def.keys[i - 1].t);
          expect(def.keys[i].alt).toBeLessThanOrEqual(def.keys[i - 1].alt);
          expect(def.keys[i].real).toBeGreaterThanOrEqual(def.keys[i - 1].real);
        }
      });

      it('補間しても高さが戻ったり、行きすぎたりしない', () => {
        const end = def.keys[def.keys.length - 1].t;
        let prev = Infinity;
        for (let t = 0; t <= end; t += 0.05) {
          const s = diveStateAt(def, t);
          expect(s.alt).toBeLessThanOrEqual(prev + 1e-9);
          expect(s.alt).toBeGreaterThanOrEqual(def.keys[def.keys.length - 1].alt - 1e-6);
          prev = s.alt;
        }
        expect(diveStateAt(def, end + 1).done).toBe(true);
      });

      it('下へ行くほど気圧が高くなる', () => {
        let prev = 0;
        const top = def.profile[0][0];
        const bottom = def.profile[def.profile.length - 1][0];
        const step = Math.max(1, (top - bottom) / 50_000);
        for (let alt = top; alt >= bottom; alt -= step) {
          const { bar } = atmosphereAt(def, alt);
          expect(bar).toBeGreaterThanOrEqual(prev);
          prev = bar;
        }
      });

      it('字幕のあるキーには本文がある', () => {
        for (const k of def.keys) if (k.title) expect(k.text?.length ?? 0).toBeGreaterThan(10);
      });

      it('使うテクスチャがある', () => {
        const keys = [def.texture, def.rings?.texture].filter(Boolean) as string[];
        for (const k of keys) expect(NASA_TEXTURES.has(k) || TEXTURE_KEYS.includes(k)).toBe(true);
        expect(getBody(def.id).radiusKm).toBeGreaterThan(0);
      });

      it('空の状態がとれる', () => {
        const e = envAt(def, 0);
        expect(e.skyTop).toMatch(/^#[0-9a-f]{6}$/);
        if (def.entry) {
          expect(plasmaAt(def, def.entry[0] + 1)).toBe(0);
          expect(plasmaAt(def, (def.entry[0] + def.entry[1]) / 2)).toBeGreaterThan(0.5);
        } else {
          expect(plasmaAt(def, 10)).toBe(0);
        }
      });
    });
  }
});

describe('観測にもとづく値', () => {
  it('木星：ガリレオ探査機の最後（約 22 気圧・150℃）', () => {
    const a = atmosphereAt(DIVES.jupiter, -150);
    expect(a.bar).toBeCloseTo(22, 0);
    expect(a.celsius).toBeCloseTo(152, 0);
  });

  it('金星の地面：92 気圧・465℃', () => {
    const a = atmosphereAt(DIVES.venus, 0);
    expect(a.bar).toBeCloseTo(92, 6);
    expect(a.celsius).toBeCloseTo(465, 6);
  });

  it('金星の高さ 50 km は地球とほぼ同じ気圧', () => {
    expect(atmosphereAt(DIVES.venus, 50).bar).toBeCloseTo(1.07, 2);
  });

  it('火星の地面：0.006 気圧', () => {
    expect(atmosphereAt(DIVES.mars, 0).bar).toBeCloseTo(0.0061, 4);
  });

  it('火星の着陸は突入から約 7 分', () => {
    const keys = DIVES.mars.keys;
    const entry = keys.find((k) => k.alt === 125)!;
    const land = keys.find((k) => k.land)!;
    expect((land.real - entry.real) / 60).toBeCloseTo(6.8, 0);
  });
});

describe('表示の文字', () => {
  it('気圧を地球とくらべる', () => {
    expect(pressureText(92).sub).toBe('{地球|ちきゅう}の 92{倍|ばい}');
    expect(pressureText(1).sub).toBe('{地球|ちきゅう}と おなじくらい');
    expect(pressureText(0.0061).sub).toBe('{地球|ちきゅう}の 164ぶんの1');
    expect(pressureText(1e-9).main).toBe('ほぼ 0');
  });

  it('太陽：大きな数は 万・億 で', () => {
    expect(jpNum(6_100_000)).toBe('610{万|まん}');
    expect(jpNum(2.5e11)).toBe('2500{億|おく}');
    expect(jpNum(3_000)).toBe('3,000');
    expect(altitudeText(DIVES.sun, 6_100_000, false)).toBe('{表面|ひょうめん}まで 610{万|まん} km');
    expect(altitudeText(DIVES.sun, -680_000, false)).toBe('{中心|ちゅうしん}まで 1.6{万|まん} km');
    expect(temperatureText(15_000_000)).toBe('1500{万|まん}℃');
    expect(temperatureText(-179)).toBe('-179℃');
    expect(pressureText(2.5e11).sub).toBe('{地球|ちきゅう}の 2500{億|おく}{倍|ばい}');
  });

  it('高さ・速さ・時間', () => {
    expect(altitudeText(DIVES.jupiter, -150, false)).toBe('{雲|くも}の {下|した} 150 km');
    expect(altitudeText(DIVES.venus, 0.5, false)).toBe('{地面|じめん}まで 500 m');
    expect(altitudeText(DIVES.venus, 0.00095, true)).toBe('{着陸|ちゃくりく}！');
    expect(speedText(47)).toBe('{秒速|びょうそく} 47 km');
    expect(speedText(0.1)).toBe('{時速|じそく} 360 km');
    expect(elapsedText(3456)).toBe('57{分|ふん}36{秒|びょう}');
  });
});

describe('地表の重力', () => {
  // 同じ力（初速 3.13 m/s）でジャンプしたときの高さ h = v² / 2g
  const jump = (g: number) => (3.13 * 3.13) / (2 * g);

  it('地球では約 50 cm、月では約 6 倍', () => {
    expect(jump(DIVES.earth.gravity)).toBeCloseTo(0.5, 1);
    expect(jump(DIVES.moon.gravity) / jump(DIVES.earth.gravity)).toBeCloseTo(6.06, 1);
  });

  it('火星と水星は地球の約 2.6 倍、金星は地球とほぼ同じ', () => {
    expect(jump(DIVES.mars.gravity) / jump(DIVES.earth.gravity)).toBeCloseTo(2.64, 1);
    expect(jump(DIVES.mercury.gravity) / jump(DIVES.earth.gravity)).toBeCloseTo(2.65, 1);
    expect(DIVES.venus.gravity / DIVES.earth.gravity).toBeCloseTo(0.9, 1);
  });

  it('タイタン：同じ力のジャンプで地球の約 7 倍、空気は地球の約 1.5 倍の気圧', () => {
    expect(jump(DIVES.titan.gravity) / jump(DIVES.earth.gravity)).toBeCloseTo(7.26, 1);
    expect(atmosphereAt(DIVES.titan, 0).bar).toBeCloseTo(1.47, 2);
    expect(atmosphereAt(DIVES.titan, 0).celsius).toBeCloseTo(-179, 0);
    expect(DIVES.titan.canFly).toBe(true);
  });

  it('太陽：中心は 1500 万℃', () => {
    const end = DIVES.sun.keys[DIVES.sun.keys.length - 1];
    expect(atmosphereAt(DIVES.sun, -695_000).celsius).toBe(15_000_000);
    expect(end.alt).toBeGreaterThan(-DIVES.sun.radiusKm);
    expect(atmosphereAt(DIVES.sun, 0).celsius).toBeCloseTo(5500, -2);
  });

  it('地面のある星はすべて歩ける', () => {
    for (const id of ['earth', 'moon', 'mercury', 'venus', 'mars', 'titan'] as const) {
      expect(DIVES[id].terrain).toBeTruthy();
      expect(DIVES[id].keys.some((k) => k.land)).toBe(true);
    }
  });
});

describe('動画のような 大きな数字', () => {
  it('雲まで・雲の下・地面まで', () => {
    expect(countText(DIVES.jupiter, 6000)).toBe('{雲|くも}まで 6,000 km');
    expect(countText(DIVES.jupiter, 0.225)).toBe('{雲|くも}まで 225 m');
    expect(countText(DIVES.jupiter, -39)).toBe('{雲|くも}の {下|した} 39 km');
    expect(countText(DIVES.venus, 62.5)).toBe('{地面|じめん}まで 62 km');
    expect(countText(DIVES.jupiter, 120_000)).toContain('万');
  });
  it('時速（km/h）', () => {
    expect(kmhText(47)).toBe('{時速|じそく} 17{万|まん} km');
    expect(kmhText(0.75)).toBe('{時速|じそく} 2,700 km');
  });
  it('ひとこと（line）は 短く、ふりがなの 書きかたが 正しい', () => {
    for (const def of Object.values(DIVES)) {
      for (const k of def.keys) {
        if (!k.line) continue;
        const plain = k.line.replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
        expect(plain.length).toBeLessThanOrEqual(26);
        expect(k.line).not.toMatch(/\{[^|}]*\}/);
      }
    }
  });
});

describe('じぶんの目で 見る角度', () => {
  it('宇宙では 足もとを 見下ろし、雲の すぐ上では 地平線の ほうを 見る', () => {
    expect(povLook(DIVES.jupiter, 100_000)).toBeGreaterThan(70);
    expect(povLook(DIVES.jupiter, 100)).toBeCloseTo(64, 0);
    expect(povLook(DIVES.jupiter, 2)).toBeLessThan(45);
    for (const def of Object.values(DIVES)) {
      for (const alt of [100_000, 500, 20, 1, 0.001]) {
        const l = povLook(def, alt);
        expect(l).toBeGreaterThanOrEqual(30);
        expect(l).toBeLessThanOrEqual(90);
      }
    }
  });
});

describe('立体の雲', () => {
  it('熱で光るガスと ぶあつい もやは 立体の雲に しない', () => {
    expect(isVolumetric(DIVES.jupiter.clouds[0])).toBe(true);
    expect(DIVES.jupiter.clouds.filter((c) => c.hot).every((c) => !isVolumetric(c))).toBe(true);
    expect(isVolumetric(DIVES.titan.clouds[0])).toBe(false);
  });
  it('雲の星（cloud）の いちばん上の 雲は、星の表面（高さ 0）より 上から はじまる', () => {
    for (const def of Object.values(DIVES)) {
      if (def.datum !== 'cloud') continue;
      const top = Math.max(...def.clouds.filter(isVolumetric).map((c) => c.top));
      expect(top).toBeGreaterThan(0);
    }
  });
});

describe('冥王星', () => {
  it('パラシュートを つかわず、ロケットで おりる', () => {
    const def = DIVES.pluto;
    expect(def.keys.some((k) => k.chute)).toBe(false);
    expect(def.keys.some((k) => k.jet)).toBe(true);
    expect(def.gravity).toBeCloseTo(0.62, 2);
    expect(atmosphereAt(def, 0).celsius).toBe(-230);
  });
  it('着陸地点は セルの まんなか（みぞの 上では ない）', () => {
    expect(plutoCellEdge(0, 0)).toBeGreaterThan(3);
  });
});
