import type { TileColor } from '@tile-clash/shared';

/**
 * 색 + 모양을 함께 쓴다 (색약 사용자도 구분 가능하도록).
 * 모든 그래픽은 코드로 그린다 → 이미지 에셋 0개, 로딩 최소화.
 */
export interface TileStyle {
  fill: string;
  glow: string;
  label: string;
  shape: 'circle' | 'triangle' | 'square' | 'diamond' | 'cross';
}

export const TILE_STYLES: Record<TileColor, TileStyle> = {
  blue: { fill: '#3d8bff', glow: 'rgba(61,139,255,0.55)', label: '파랑', shape: 'circle' },
  green: { fill: '#22c97a', glow: 'rgba(34,201,122,0.55)', label: '초록', shape: 'triangle' },
  yellow: { fill: '#ffc93c', glow: 'rgba(255,201,60,0.55)', label: '노랑', shape: 'square' },
  purple: { fill: '#a967ff', glow: 'rgba(169,103,255,0.55)', label: '보라', shape: 'diamond' },
  red: { fill: '#ff3b4f', glow: 'rgba(255,59,79,0.6)', label: '빨강', shape: 'cross' },
};

export const CELL_BG = '#1d2140';
export const CELL_BG_EDGE = '#252a52';

/** (cx, cy) 중심, 반지름 r 크기의 모양을 현재 fillStyle/strokeStyle 로 그린다 */
export function drawShape(ctx: CanvasRenderingContext2D, shape: TileStyle['shape'], cx: number, cy: number, r: number): void {
  ctx.beginPath();
  switch (shape) {
    case 'circle':
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'triangle':
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.95, cy + r * 0.75);
      ctx.lineTo(cx - r * 0.95, cy + r * 0.75);
      ctx.closePath();
      ctx.fill();
      break;
    case 'square':
      ctx.rect(cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
      ctx.fill();
      break;
    case 'diamond':
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case 'cross': {
      const w = r * 0.38;
      ctx.lineCap = 'round';
      ctx.lineWidth = w;
      ctx.moveTo(cx - r * 0.75, cy - r * 0.75);
      ctx.lineTo(cx + r * 0.75, cy + r * 0.75);
      ctx.moveTo(cx + r * 0.75, cy - r * 0.75);
      ctx.lineTo(cx - r * 0.75, cy + r * 0.75);
      ctx.stroke();
      break;
    }
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** HUD 등 DOM 에 넣을 작은 색 아이콘 */
export function makeSwatch(color: TileColor, size = 26): HTMLCanvasElement {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const st = TILE_STYLES[color];
  ctx.fillStyle = st.fill;
  roundRect(ctx, 0, 0, size, size, size * 0.26);
  ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  drawShape(ctx, st.shape, size / 2, size / 2, size * 0.28);
  return c;
}
