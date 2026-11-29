import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';
import { mulberry32 } from './noise';

const DEG = Math.PI / 180;
const STAR_DISTANCE_KM = 1e12;

/** 黄道座標（経度・緯度, deg）→ シーン方向 */
function eclipticDir(lonDeg: number, latDeg: number): Vector3 {
  const l = lonDeg * DEG;
  const b = latDeg * DEG;
  const x = Math.cos(b) * Math.cos(l);
  const y = Math.cos(b) * Math.sin(l);
  const z = Math.sin(b);
  return new Vector3(x, z, -y);
}

function dotTexture(): CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(c);
}

const STAR_COLORS: Array<[number, number, number]> = [
  [0.72, 0.82, 1.0],
  [0.85, 0.9, 1.0],
  [1.0, 1.0, 1.0],
  [1.0, 0.95, 0.82],
  [1.0, 0.84, 0.64],
  [1.0, 0.72, 0.55],
];

/**
 * 背景の星と天の川。カメラと一緒に動く（無限遠扱い）。
 */
export function createStarfield(): Group {
  const group = new Group();
  const rnd = mulberry32(20261129);
  const tex = dotTexture();

  // 銀河の北極と銀河中心（黄道座標）
  const pole = eclipticDir(180.02, 29.81);
  const center = eclipticDir(266.84, -5.54);
  const third = new Vector3().crossVectors(pole, center).normalize();

  const gaussian = () => {
    const u = Math.max(1e-9, rnd());
    const v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  const randomUniform = (out: Vector3) => {
    const u = rnd() * 2 - 1;
    const t = rnd() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    return out.set(s * Math.cos(t), u, s * Math.sin(t));
  };

  const randomBand = (out: Vector3, sigmaDeg: number) => {
    // 銀河中心方向ほど密になる
    let l = (rnd() * 2 - 1) * Math.PI;
    if (rnd() < 0.45) l = gaussian() * 0.6;
    const b = gaussian() * sigmaDeg * DEG * (1 + 0.8 * Math.cos(l) ** 2);
    const cb = Math.cos(b);
    return out
      .copy(center)
      .multiplyScalar(cb * Math.cos(l))
      .addScaledVector(third, cb * Math.sin(l))
      .addScaledVector(pole, Math.sin(b))
      .normalize();
  };

  const layer = (count: number, size: number, bandFraction: number, sigma: number, brightness: () => number, opacity: number) => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      if (rnd() < bandFraction) randomBand(v, sigma);
      else randomUniform(v);
      v.multiplyScalar(STAR_DISTANCE_KM);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)];
      const k = brightness();
      col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const mat = new PointsMaterial({
      size,
      sizeAttenuation: false,
      vertexColors: true,
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -10;
    group.add(pts);
  };

  layer(40_000, 1.6, 1, 7, () => 0.25 + rnd() * 0.35, 0.55); // 天の川のもや
  layer(9_000, 2.0, 0.35, 12, () => 0.35 + rnd() * 0.45, 0.9);
  layer(2_200, 3.0, 0.25, 15, () => 0.6 + rnd() ** 3 * 0.8, 1);
  layer(160, 4.6, 0.2, 15, () => 0.9 + rnd() * 0.4, 1);

  return group;
}
