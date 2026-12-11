import type { PlayerColor } from '@tile-clash/shared';

export interface ColorStyle {
  fill: string;
  glow: string;
  dark: string;
  label: string;
}

export const PLAYER_STYLES: Record<PlayerColor, ColorStyle> = {
  blue: { fill: '#3d8bff', glow: 'rgba(61,139,255,0.7)', dark: '#1f3f80', label: '파랑' },
  green: { fill: '#22c97a', glow: 'rgba(34,201,122,0.7)', dark: '#11623c', label: '초록' },
  yellow: { fill: '#ffc93c', glow: 'rgba(255,201,60,0.7)', dark: '#7a5c12', label: '노랑' },
  purple: { fill: '#a967ff', glow: 'rgba(169,103,255,0.7)', dark: '#4e2d80', label: '보라' },
};

export const BEAM = { fill: '#ff2d4b', glow: 'rgba(255,45,75,0.9)', warn: '#fff1a8' };
export const FLOOR = { tile: '#20244a', edge: 'rgba(130,140,220,0.16)', rim: '#15172f' };
