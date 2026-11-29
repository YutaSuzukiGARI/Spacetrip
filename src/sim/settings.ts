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
  [1, 'ほんとうの はやさ'],
  [60, '1びょうで 1ぷん'],
  [600, '1びょうで 10ぷん'],
  [3_600, '1びょうで 1じかん'],
  [86_400, '1びょうで 1にち'],
  [604_800, '1びょうで 1しゅうかん'],
  [2_592_000, '1びょうで 1かげつ'],
  [31_557_600, '1びょうで 1ねん'],
];
