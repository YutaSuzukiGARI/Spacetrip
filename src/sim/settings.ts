import { LIGHT_SPEED_KMS } from './units';

/** 自由飛行の巡航速度レベル [km/s] */
export const SPEED_LEVELS: readonly number[] = [
  1,
  10,
  100,
  1_000,
  10_000,
  100_000,
  LIGHT_SPEED_KMS,
  LIGHT_SPEED_KMS * 10,
  LIGHT_SPEED_KMS * 100,
  LIGHT_SPEED_KMS * 1_000,
  LIGHT_SPEED_KMS * 10_000,
];

/** 時間の進み方 [倍率, 表示名] */
export const TIME_SCALES: ReadonlyArray<readonly [number, string]> = [
  [1, '実時間'],
  [60, '1 分/秒'],
  [600, '10 分/秒'],
  [3_600, '1 時間/秒'],
  [86_400, '1 日/秒'],
  [604_800, '1 週間/秒'],
  [2_592_000, '30 日/秒'],
  [31_557_600, '1 年/秒'],
];
