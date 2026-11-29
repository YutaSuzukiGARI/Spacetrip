import { describe, expect, it } from 'vitest';
import { AU_KM, LIGHT_SPEED_KMS, formatDistance, formatDuration, formatSpeed, lightTravelTime } from '../src/sim/units';

describe('formatDistance', () => {
  it('単位を切り替える', () => {
    expect(formatDistance(500)).toBe('500 km');
    expect(formatDistance(384_400)).toBe('38 万km');
    expect(formatDistance(AU_KM)).toBe('1.5 億km');
    expect(formatDistance(30.07 * AU_KM)).toBe('45 億km');
  });
});

describe('formatSpeed', () => {
  it('光速の倍数を表示する', () => {
    expect(formatSpeed(LIGHT_SPEED_KMS * 1000).main).toBe('ひかりの 1,000ばい');
    expect(formatSpeed(LIGHT_SPEED_KMS * 1000).sub).toBe('3 億km/s');
    expect(formatSpeed(LIGHT_SPEED_KMS * 2.5).main).toBe('ひかりの 2.5ばい');
    expect(formatSpeed(LIGHT_SPEED_KMS * 2.5).sub).toBe('75 万km/s');
    expect(formatSpeed(10).main).toBe('10 km/s');
    expect(formatSpeed(LIGHT_SPEED_KMS * 0.5).sub).toBe('ひかりの 50%の はやさ');
  });
});

describe('durations', () => {
  it('太陽の光が地球に届くまで約 8 分 19 秒', () => {
    expect(lightTravelTime(AU_KM)).toBe('8 分 19 秒');
  });
  it('長い時間', () => {
    expect(formatDuration(3 * 3600 + 120)).toBe('3 時間 2 分');
    expect(formatDuration(86_400 * 3)).toBe('3 日');
  });
});
