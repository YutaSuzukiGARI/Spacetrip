import type { Paint } from './types';

export interface PaintPreset {
  name: string;
  paint: Paint;
}

export const PAINT_PRESETS: readonly PaintPreset[] = [
  { name: 'ホワイトナイト', paint: { body: '#e8edf5', accent: '#1e9bff', glow: '#38e8ff' } },
  { name: 'ゴールドランス', paint: { body: '#2a2c33', accent: '#ffb21e', glow: '#ffd84a' } },
  { name: 'クリムゾン', paint: { body: '#1a1a1f', accent: '#ff2a4a', glow: '#ff4ad8' } },
  { name: 'エメラルド', paint: { body: '#d9dfe6', accent: '#19c46b', glow: '#5cff8a' } },
  { name: 'サンセット', paint: { body: '#6d737c', accent: '#ff6a1e', glow: '#ff9a3c' } },
  { name: 'ロイヤル', paint: { body: '#1d2244', accent: '#a46bff', glow: '#c08bff' } },
  { name: 'スノーフォックス', paint: { body: '#f4f4f4', accent: '#ff8a1e', glow: '#ffffff' } },
  { name: 'ミッドナイト', paint: { body: '#0e1117', accent: '#16e0c0', glow: '#38ffd8' } },
];

/** 自由に選べる色 */
export const BODY_COLORS = ['#f4f4f4', '#e8edf5', '#d9dfe6', '#a6adb8', '#6d737c', '#2a2c33', '#1a1a1f', '#1d2244', '#2b3a2a', '#5a2a1e'];
export const ACCENT_COLORS = ['#1e9bff', '#16e0c0', '#19c46b', '#ffd21e', '#ffb21e', '#ff6a1e', '#ff2a4a', '#ff3fa4', '#a46bff', '#ffffff'];
export const GLOW_COLORS = ['#38e8ff', '#38ffd8', '#5cff8a', '#ffd84a', '#ff9a3c', '#ff4a4a', '#ff4ad8', '#c08bff', '#ffffff'];
