/** 1 シーン単位 = 1 km */
export const AU_KM = 149_597_870.7;
export const LIGHT_SPEED_KMS = 299_792.458;
export const LIGHT_YEAR_KM = 9_460_730_472_580.8;
export const SECONDS_PER_DAY = 86_400;

function trimNumber(value: number, digits: number): string {
  return value.toLocaleString('ja-JP', {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

/** 距離を読みやすい日本語表記にする（km / 万km / 億km / AU / 光年）。 */
export function formatDistance(km: number): string {
  const d = Math.abs(km);
  if (!Number.isFinite(d)) return '—';
  if (d < 1) return `${trimNumber(d * 1000, 0)} m`;
  if (d < 10_000) return `${trimNumber(d, 0)} km`;
  if (d < 100_000_000) return `${trimNumber(d / 10_000, d < 100_000 ? 1 : 0)} 万km`;
  if (d < 0.5 * LIGHT_YEAR_KM) {
    const au = d / AU_KM;
    return `${trimNumber(au, au < 10 ? 2 : 1)} AU`;
  }
  return `${trimNumber(d / LIGHT_YEAR_KM, 2)} 光年`;
}

/** km/s を「万」「億」つきで表示する */
function formatKms(v: number): string {
  if (v < 1) return `${trimNumber(v * 1000, 0)} m/s`;
  if (v < 100_000) return `${trimNumber(v, v < 10 ? 1 : 0)} km/s`;
  if (v < 100_000_000) return `${trimNumber(v / 10_000, 0)} 万km/s`;
  return `${trimNumber(v / 100_000_000, v < 1e9 ? 2 : 1)} 億km/s`;
}

/**
 * 速度の表示。光速を超えたら「光速 ×N」を大きく見せる。
 */
export function formatSpeed(kms: number): { main: string; sub: string } {
  const v = Math.abs(kms);
  const c = v / LIGHT_SPEED_KMS;
  if (c >= 1) return { main: `光速 ×${trimNumber(c, c < 10 ? 1 : 0)}`, sub: formatKms(v) };
  const main = formatKms(v);
  if (c >= 0.001) return { main, sub: `光速の ${trimNumber(c * 100, 1)} %` };
  return { main, sub: `時速 ${trimNumber(v * 3600, 0)} km` };
}

/** 秒数を「3分12秒」のような表記にする。 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  const s = Math.max(0, seconds);
  if (s < 1) return `${trimNumber(s, s < 0.1 ? 3 : 2)} 秒`;
  if (s < 60) return `${trimNumber(s, s < 10 ? 1 : 0)} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${Math.floor(s % 60)} 秒`;
  if (s < SECONDS_PER_DAY) return `${Math.floor(s / 3600)} 時間 ${Math.floor((s % 3600) / 60)} 分`;
  const days = s / SECONDS_PER_DAY;
  if (days < 365.25) return `${trimNumber(days, 1)} 日`;
  return `${trimNumber(days / 365.25, 1)} 年`;
}

/** 光がその距離を進むのにかかる時間。 */
export function lightTravelTime(km: number): string {
  return formatDuration(Math.abs(km) / LIGHT_SPEED_KMS);
}
