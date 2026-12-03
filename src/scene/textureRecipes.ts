/**
 * 天体テクスチャの手続き生成。外部画像を一切使わず、ノイズ関数から描く。
 * 出力は RGBA の正距円筒図法。行 0 が南極側（three.js の DataTexture に合わせて flipY なし）。
 * この関数群は純粋関数で、Web Worker と Node（テスト）の両方で動く。
 */
import { clamp01, fbm, mix, mulberry32, noise3, ridged, smooth, type RGB } from './noise';
import { ryuguAlbedo } from './ryuguShape';

export interface TextureData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type Pixel = (x: number, y: number, z: number, lat: number, lon: number) => [number, number, number, number];
type Recipe = { width: number; height: number; build: () => Pixel; ring?: false } | RingRecipe;
type RingRecipe = { width: number; height: number; ring: true; build: () => (u: number) => [number, number, number, number] };

const DEG = Math.PI / 180;

interface Crater {
  x: number;
  y: number;
  z: number;
  lat: number;
  r: number;
  cosOuter: number;
  depth: number;
}

/** クレーターの集合。同じ緯度の行では候補を使い回して高速化する */
class CraterSet {
  private lastY = Number.NaN;
  private active: Crater[] = [];
  constructor(readonly all: Crater[]) {}

  candidates(y: number): Crater[] {
    if (y !== this.lastY) {
      this.lastY = y;
      const lat = Math.asin(Math.max(-1, Math.min(1, y)));
      this.active = this.all.filter((c) => Math.abs(c.lat - lat) <= c.r * 1.4 + 1e-3);
    }
    return this.active;
  }
}

function makeCraters(seed: number, count: number, rMin: number, rMax: number, depth = 1): CraterSet {
  const rnd = mulberry32(seed);
  const out: Crater[] = [];
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1;
    const t = rnd() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const r = rMin * Math.pow(rMax / rMin, Math.pow(rnd(), 2.6));
    out.push({
      x: s * Math.cos(t),
      y: u,
      z: s * Math.sin(t),
      lat: Math.asin(u),
      r,
      cosOuter: Math.cos(r * 1.35),
      depth: depth * (0.6 + rnd() * 0.6),
    });
  }
  return new CraterSet(out);
}

/** クレーターによる明るさの変化（負: 窪み, 正: 縁） */
function craterShade(set: CraterSet, x: number, y: number, z: number): number {
  const craters = set.candidates(y);
  let shade = 0;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const d = c.x * x + c.y * y + c.z * z;
    if (d < c.cosOuter) continue;
    const dist = Math.sqrt(Math.max(0, 2 - 2 * d));
    const q = dist / c.r;
    if (q < 0.85) shade -= (1 - (q / 0.85) ** 2) * 0.55 * c.depth;
    else if (q < 1.35) shade += Math.sin(((q - 0.85) / 0.5) * Math.PI) * 0.35 * c.depth;
  }
  return shade;
}

function rgba(c: RGB, a = 255): [number, number, number, number] {
  return [c[0], c[1], c[2], a];
}

function scale(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}

function wrapPi(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}

/** 楕円形の渦（大赤斑など）。0–1 の強さを返す */
function spot(lat: number, lon: number, lat0: number, lon0: number, rLon: number, rLat: number): number {
  const dx = (wrapPi(lon - lon0) * Math.cos(lat)) / rLon;
  const dy = (lat - lat0) / rLat;
  return Math.sqrt(dx * dx + dy * dy);
}

function gasBands(
  lat: number,
  x: number,
  y: number,
  z: number,
  seed: number,
  turbulence: number,
  freq: number,
): { band: number; streak: number } {
  const warp = (fbm(x * 3, y * 3, z * 3, 4, seed) - 0.5) * turbulence;
  const b = lat / DEG + warp * 40;
  const band = 0.5 + 0.5 * Math.cos(b * freq + 1.7 * Math.sin(b * freq * 0.37));
  const streak = fbm(x * 2.2, lat * 28, z * 2.2, 4, seed + 7);
  return { band, streak };
}

const RECIPES: Record<string, Recipe> = {
  sun: {
    width: 512,
    height: 256,
    build: () => (x, y, z, lat) => {
      const gran = fbm(x * 38, y * 38, z * 38, 3, 11);
      const mottle = fbm(x * 4, y * 4, z * 4, 4, 12);
      const spots = fbm(x * 7 + 3, y * 7, z * 7, 3, 13);
      const spotMask = smooth(0.74, 0.8, spots) * (1 - smooth(25, 38, Math.abs(lat / DEG)));
      let c = mix([255, 170, 60], [255, 236, 170], clamp01(gran * 0.9 + mottle * 0.4 - 0.15));
      c = mix(c, [110, 50, 15], spotMask * 0.85);
      return rgba(c);
    },
  },
  mercury: {
    width: 512,
    height: 256,
    build: () => {
      const craters = makeCraters(101, 420, 0.012, 0.28, 1);
      return (x, y, z) => {
        const n = fbm(x * 3, y * 3, z * 3, 6, 21);
        const shade = craterShade(craters, x, y, z);
        const base = mix([105, 98, 92], [178, 168, 156], n);
        return rgba(scale(base, 1 + shade * 0.5));
      };
    },
  },
  venus: {
    width: 512,
    height: 256,
    build: () => (x, y, z, lat) => {
      const w = fbm(x * 2, y * 2, z * 2, 4, 31);
      const n = fbm(x * 1.5 + w * 1.5, lat * 6, z * 1.5 + w, 5, 32);
      // 目で見た金星は、ほとんど模様のない淡いクリーム色の雲
      const c = mix([214, 192, 148], [246, 234, 206], smooth(0.25, 0.8, n));
      return rgba(c);
    },
  },
  earth: {
    width: 1024,
    height: 512,
    build: () => (x, y, z, lat) => {
      const land = earthLand(x, y, z);
      const latDeg = Math.abs(lat / DEG);
      const iceLine = 70 + (fbm(x * 5, y * 5, z * 5, 3, 48) - 0.5) * 14;
      if (land.n < 0.53) {
        const ocean = mix([8, 28, 74], [28, 92, 148], smooth(0.36, 0.53, land.n));
        if (latDeg > iceLine + 6) return rgba(mix(ocean, [225, 235, 245], 0.85));
        return rgba(ocean);
      }
      const e = (land.n - 0.53) / 0.47;
      const moist = fbm(x * 3 + 10, y * 3, z * 3, 4, 44);
      const desertBelt = 1 - Math.abs((latDeg - 24) / 16);
      const dry = clamp01(desertBelt * 1.4 + (0.5 - moist) * 2.2);
      let c = mix([42, 98, 44], [86, 118, 56], smooth(0.3, 0.7, moist));
      if (latDeg > 50) c = mix(c, [92, 104, 70], smooth(50, 64, latDeg));
      c = mix(c, [196, 168, 116], smooth(0.45, 0.8, dry));
      c = mix(c, [118, 98, 76], smooth(0.32, 0.55, e));
      c = mix(c, [236, 238, 240], smooth(0.62, 0.8, e));
      if (latDeg > iceLine || lat / DEG < -66) c = mix(c, [238, 242, 248], 0.92);
      return rgba(c);
    },
  },
  'earth-clouds': {
    width: 1024,
    height: 512,
    build: () => (x, y, z, lat) => {
      const w = fbm(x * 3.5, y * 3.5, z * 3.5, 3, 51);
      const n = fbm(x * 2.2 + w * 1.3, y * 2.2 + w * 0.6, z * 2.2, 6, 52);
      const latDeg = lat / DEG;
      const belts = 0.08 * Math.exp(-(latDeg * latDeg) / 40) + 0.06 * Math.exp(-((Math.abs(latDeg) - 55) ** 2) / 120);
      const a = smooth(0.52, 0.76, n + belts) * 0.92;
      return [255, 255, 255, Math.round(a * 255)];
    },
  },
  'earth-rough': {
    width: 512,
    height: 256,
    build: () => (x, y, z) => {
      const land = earthLand(x, y, z);
      const r = land.n < 0.53 ? 150 : 240;
      return [r, r, r, 255];
    },
  },
  moon: {
    width: 1024,
    height: 512,
    build: () => {
      const craters = makeCraters(202, 520, 0.01, 0.3, 1);
      return (x, y, z) => {
        const maria = smooth(0.52, 0.6, fbm(x * 1.4 + 2, y * 1.4, z * 1.4, 5, 61) + Math.max(0, -x) * 0.12);
        const n = fbm(x * 6, y * 6, z * 6, 5, 62);
        const shade = craterShade(craters, x, y, z);
        let c = mix([150, 148, 142], [196, 194, 188], n);
        c = mix(c, [86, 86, 88], maria * 0.85);
        return rgba(scale(c, 1 + shade * 0.45));
      };
    },
  },
  mars: {
    width: 1024,
    height: 512,
    build: () => {
      const craters = makeCraters(303, 160, 0.01, 0.12, 0.6);
      return (x, y, z, lat) => {
        const n = fbm(x * 2.5, y * 2.5, z * 2.5, 6, 71);
        const dark = smooth(0.5, 0.64, fbm(x * 1.3 + 5, y * 1.3, z * 1.3, 5, 72));
        let c = mix([168, 78, 42], [214, 128, 78], n);
        c = mix(c, [102, 54, 36], dark * 0.75);
        c = scale(c, 1 + craterShade(craters, x, y, z) * 0.35);
        const capEdge = 77 + (fbm(x * 6, y * 6, z * 6, 3, 73) - 0.5) * 10;
        c = mix(c, [242, 236, 228], smooth(capEdge, capEdge + 3, Math.abs(lat / DEG)));
        return rgba(c);
      };
    },
  },
  jupiter: {
    width: 1024,
    height: 512,
    build: () => (x, y, z, lat, lon) => {
      const { band, streak } = gasBands(lat, x, y, z, 81, 0.09, 0.33);
      let c = mix([168, 112, 76], [238, 224, 198], band);
      c = mix(c, scale(c, 0.82), smooth(0.45, 0.7, streak) * 0.6);
      c = mix(c, [150, 138, 126], smooth(48, 75, Math.abs(lat / DEG)) * 0.7);
      const grs = spot(lat, lon, -22 * DEG, 0.8, 0.2, 0.085);
      if (grs < 1.6) {
        const swirl = fbm(x * 12, y * 12, z * 12, 3, 82);
        c = mix(c, [244, 232, 210], smooth(1.6, 1.15, grs) * 0.6 * (1 - smooth(1.1, 0.9, grs)));
        c = mix(c, mix([200, 96, 62], [222, 138, 96], swirl), smooth(1.05, 0.7, grs));
      }
      return rgba(c);
    },
  },
  io: {
    width: 512,
    height: 256,
    build: () => {
      const volcanoes = makeCraters(404, 70, 0.015, 0.07, 1);
      return (x, y, z) => {
        const n = fbm(x * 3, y * 3, z * 3, 5, 91);
        const m = fbm(x * 6 + 4, y * 6, z * 6, 4, 92);
        let c = mix([226, 202, 92], [244, 236, 186], smooth(0.4, 0.7, n));
        c = mix(c, [206, 128, 54], smooth(0.55, 0.7, m) * 0.8);
        for (const v of volcanoes.candidates(y)) {
          const d = v.x * x + v.y * y + v.z * z;
          if (d < v.cosOuter) continue;
          const q = Math.sqrt(Math.max(0, 2 - 2 * d)) / v.r;
          if (q < 0.45) c = mix(c, [40, 28, 20], 0.9);
          else if (q < 1.3) c = mix(c, [176, 64, 34], (1 - (q - 0.45) / 0.85) * 0.75);
        }
        return rgba(c);
      };
    },
  },
  europa: {
    width: 512,
    height: 256,
    build: () => (x, y, z) => {
      const n = fbm(x * 4, y * 4, z * 4, 5, 101);
      const lines = ridged(x * 2.5, y * 2.5, z * 2.5, 5, 102);
      let c = mix([196, 182, 160], [236, 230, 218], n);
      c = mix(c, [150, 98, 66], smooth(0.62, 0.8, lines) * 0.8);
      c = mix(c, [176, 130, 96], smooth(0.62, 0.75, fbm(x * 1.5 + 9, y * 1.5, z * 1.5, 4, 103)) * 0.4);
      return rgba(c);
    },
  },
  ganymede: {
    width: 512,
    height: 256,
    build: () => {
      const craters = makeCraters(505, 220, 0.012, 0.12, 0.8);
      return (x, y, z) => {
        const region = smooth(0.46, 0.56, fbm(x * 1.6, y * 1.6, z * 1.6, 5, 111));
        const groove = 0.5 + 0.5 * Math.sin(noise3(x * 6, y * 6, z * 6, 112) * 40);
        let c = mix([104, 94, 84], mix([176, 166, 150], [200, 192, 178], groove), region);
        c = scale(c, 1 + craterShade(craters, x, y, z) * 0.6);
        return rgba(c);
      };
    },
  },
  callisto: {
    width: 512,
    height: 256,
    build: () => {
      const craters = makeCraters(606, 700, 0.006, 0.1, 1.2);
      return (x, y, z) => {
        const n = fbm(x * 4, y * 4, z * 4, 5, 121);
        const c = mix([66, 58, 50], [112, 100, 86], n);
        return rgba(scale(c, 1 + craterShade(craters, x, y, z) * 1.1));
      };
    },
  },
  saturn: {
    width: 1024,
    height: 512,
    build: () => (x, y, z, lat) => {
      const { band, streak } = gasBands(lat, x, y, z, 131, 0.05, 0.42);
      let c = mix([196, 164, 112], [232, 214, 168], band);
      c = mix(c, scale(c, 0.9), smooth(0.45, 0.7, streak) * 0.5);
      c = mix(c, [168, 170, 150], smooth(55, 80, Math.abs(lat / DEG)) * 0.6);
      return rgba(c);
    },
  },
  titan: {
    width: 512,
    height: 256,
    build: () => (x, y, z, lat) => {
      const n = fbm(x * 2, y * 2, z * 2, 4, 141);
      let c = mix([196, 132, 58], [228, 170, 92], n);
      c = mix(c, [170, 120, 70], smooth(50, 80, Math.abs(lat / DEG)) * 0.4);
      return rgba(c);
    },
  },
  uranus: {
    width: 512,
    height: 256,
    build: () => (x, y, z, lat) => {
      const { band } = gasBands(lat, x, y, z, 151, 0.02, 0.25);
      let c = mix([158, 208, 218], [184, 228, 234], band * 0.6 + 0.2);
      c = mix(c, [205, 238, 242], smooth(40, 85, Math.abs(lat / DEG)) * 0.5);
      return rgba(c);
    },
  },
  neptune: {
    width: 512,
    height: 256,
    build: () => (x, y, z, lat, lon) => {
      const { band, streak } = gasBands(lat, x, y, z, 161, 0.06, 0.3);
      let c = mix([44, 74, 178], [86, 128, 226], band);
      const gds = spot(lat, lon, -20 * DEG, 2.2, 0.16, 0.07);
      c = mix(c, [24, 38, 110], smooth(1, 0.6, gds));
      c = mix(c, [235, 240, 255], smooth(0.7, 0.8, streak) * 0.7);
      c = mix(c, [235, 240, 255], smooth(1.35, 1.1, gds) * smooth(0.9, 1.1, gds) * 0.5);
      return rgba(c);
    },
  },
  pluto: {
    width: 512,
    height: 256,
    build: () => {
      const craters = makeCraters(707, 120, 0.01, 0.08, 0.6);
      return (x, y, z, lat, lon) => {
        const n = fbm(x * 3, y * 3, z * 3, 5, 171);
        let c = mix([170, 140, 112], [218, 196, 170], n);
        const dark = smooth(0.48, 0.6, fbm(x * 2 + 3, y * 2, z * 2, 4, 172)) * (1 - smooth(10, 35, Math.abs(lat / DEG + 8)));
        c = mix(c, [102, 58, 42], dark * 0.85);
        const heart = Math.min(spot(lat, lon, 25 * DEG, 0.35, 0.33, 0.33), spot(lat, lon, 12 * DEG, 0.75, 0.3, 0.3));
        c = mix(c, [246, 238, 228], smooth(1, 0.8, heart));
        return rgba(scale(c, 1 + craterShade(craters, x, y, z) * 0.3));
      };
    },
  },
  // 小惑星リュウグウ：炭より黒い岩だらけの表面（でこぼこは形のほうで表す）
  ryugu: {
    width: 1024,
    height: 512,
    build: () => (x, y, z) => rgba(ryuguAlbedo(x, y, z)),
  },
  'saturn-rings': {
    width: 1024,
    height: 4,
    ring: true,
    build: () => (u) => {
      const inner = 74_658;
      const outer = 136_775;
      const r = inner + u * (outer - inner);
      const fine = noise3(r / 180, 0.5, 0.5, 181) * 0.6 + noise3(r / 45, 0.5, 0.5, 182) * 0.4;
      let a: number;
      let c: RGB;
      if (r < 92_000) {
        a = 0.12 + 0.12 * smooth(74_658, 92_000, r) + fine * 0.1;
        c = [150, 134, 114];
      } else if (r < 117_580) {
        a = 0.72 + fine * 0.25;
        c = mix([214, 194, 158], [232, 214, 180], fine);
      } else if (r < 122_170) {
        a = 0.06 + fine * 0.05;
        c = [120, 110, 100];
      } else {
        a = 0.55 + fine * 0.25;
        c = [204, 188, 160];
        if (r > 133_400 && r < 133_750) a = 0.04;
        if (r > 136_200) a *= smooth(136_775, 136_200, r);
      }
      return rgba(c, Math.round(clamp01(a) * 255));
    },
  },
  'uranus-rings': {
    width: 1024,
    height: 4,
    ring: true,
    build: () => (u) => {
      const inner = 41_800;
      const outer = 51_200;
      const r = inner + u * (outer - inner);
      const rings: Array<[number, number, number]> = [
        [41_837, 18, 0.45],
        [42_234, 18, 0.45],
        [42_571, 18, 0.45],
        [44_718, 25, 0.5],
        [45_661, 25, 0.5],
        [47_176, 18, 0.4],
        [47_627, 18, 0.4],
        [48_300, 25, 0.55],
        [51_149, 60, 0.85],
      ];
      let a = 0;
      for (const [rr, w, op] of rings) a = Math.max(a, op * smooth(w, 0, Math.abs(r - rr)));
      return [176, 180, 190, Math.round(a * 255)];
    },
  },
};

function earthLand(x: number, y: number, z: number): { n: number } {
  const w = fbm(x * 2.5 + 7, y * 2.5, z * 2.5, 3, 41) - 0.5;
  const n = fbm(x * 1.6 + w * 0.9, y * 1.6 + w * 0.5, z * 1.6 - w * 0.7, 7, 42);
  return { n };
}

export const TEXTURE_KEYS = Object.keys(RECIPES);

export function textureSize(key: string): { width: number; height: number } {
  const r = RECIPES[key];
  if (!r) throw new Error(`Unknown texture: ${key}`);
  return { width: r.width, height: r.height };
}

/** テクスチャを生成する。sizeScale でテスト用に縮小できる */
export function generateTexture(key: string, sizeScale = 1): TextureData {
  const recipe = RECIPES[key];
  if (!recipe) throw new Error(`Unknown texture: ${key}`);
  const width = Math.max(4, Math.round(recipe.width * sizeScale));
  const height = recipe.ring ? recipe.height : Math.max(2, Math.round(recipe.height * sizeScale));
  const data = new Uint8ClampedArray(width * height * 4);

  if (recipe.ring) {
    const f = recipe.build();
    for (let i = 0; i < width; i++) {
      const px = f((i + 0.5) / width);
      for (let j = 0; j < height; j++) data.set(px, (j * width + i) * 4);
    }
    return { width, height, data };
  }

  const f = recipe.build();
  const cosLon = new Float64Array(width);
  const sinLon = new Float64Array(width);
  const lons = new Float64Array(width);
  for (let i = 0; i < width; i++) {
    const phi = ((i + 0.5) / width) * Math.PI * 2;
    cosLon[i] = Math.cos(phi);
    sinLon[i] = Math.sin(phi);
    lons[i] = phi - Math.PI;
  }
  for (let j = 0; j < height; j++) {
    const lat = -Math.PI / 2 + ((j + 0.5) / height) * Math.PI;
    const cl = Math.cos(lat);
    const y = Math.sin(lat);
    for (let i = 0; i < width; i++) {
      // three.js の SphereGeometry と同じ向き: x = -cos φ, z = sin φ
      const x = -cosLon[i] * cl;
      const z = sinLon[i] * cl;
      const px = f(x, y, z, lat, lons[i]);
      const o = (j * width + i) * 4;
      data[o] = px[0];
      data[o + 1] = px[1];
      data[o + 2] = px[2];
      data[o + 3] = px[3];
    }
  }
  return { width, height, data };
}

