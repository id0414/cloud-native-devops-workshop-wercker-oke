import type { Board, TileEvent } from '@tile-clash/shared';
import { CELL_BG, CELL_BG_EDGE, TILE_STYLES, drawShape, roundRect } from './palette';

type Effect =
  | { kind: 'ring'; cell: number; color: string; t0: number }
  | { kind: 'text'; cell: number; text: string; color: string; t0: number }
  | { kind: 'shake'; cell: number; t0: number }
  | { kind: 'miss'; cell: number; t0: number };

const SPAWN_MS = 110;
const EFFECT_MS = 520;

/** 격자 + 타일 + 이펙트를 Canvas 에 그린다. 게임 규칙은 모른다(표시 전용). */
export class BoardRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly board: Board;
  private effects: Effect[] = [];
  private flashT0 = -Infinity;
  private shakeT0 = -Infinity;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private cell = 0;
  private gap = 0;
  private ox = 0;
  private oy = 0;
  private readonly ro: ResizeObserver;

  constructor(container: HTMLElement, board: Board) {
    this.board = board;
    this.canvas = document.createElement('canvas');
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
  }

  destroy(): void {
    this.ro.disconnect();
    this.canvas.remove();
  }

  private resize(): void {
    const rect = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
    const { cols, rows } = this.board;
    // 정사각 칸으로 최대한 크게
    const unit = Math.min(rect.width / (cols + (cols - 1) * 0.1), rect.height / (rows + (rows - 1) * 0.1));
    this.cell = unit;
    this.gap = unit * 0.1;
    const gridW = cols * unit + (cols - 1) * this.gap;
    const gridH = rows * unit + (rows - 1) * this.gap;
    this.ox = (rect.width - gridW) / 2;
    this.oy = (rect.height - gridH) / 2;
  }

  /** 화면 좌표(clientX/Y) → 칸 인덱스. 칸 사이 틈은 가까운 칸으로 흡수. 밖이면 -1 */
  cellAt(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left - this.ox;
    const y = clientY - rect.top - this.oy;
    const step = this.cell + this.gap;
    const col = Math.floor((x + this.gap / 2) / step);
    const row = Math.floor((y + this.gap / 2) / step);
    if (col < 0 || row < 0 || col >= this.board.cols || row >= this.board.rows) return -1;
    return row * this.board.cols + col;
  }

  /** 칸 중심의 화면 좌표 (테스트/튜토리얼용) */
  cellCenter(cell: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const [x, y] = this.cellXY(cell);
    return { x: rect.left + x + this.cell / 2, y: rect.top + y + this.cell / 2 };
  }

  private cellXY(cell: number): [number, number] {
    const col = cell % this.board.cols;
    const row = Math.floor(cell / this.board.cols);
    const step = this.cell + this.gap;
    return [this.ox + col * step, this.oy + row * step];
  }

  hit(cell: number, color: string, text: string, now: number): void {
    this.effects.push({ kind: 'ring', cell, color, t0: now }, { kind: 'text', cell, text, color: '#ffffff', t0: now });
  }

  bad(cell: number, text: string, forbidden: boolean, now: number): void {
    this.effects.push({ kind: 'shake', cell, t0: now }, { kind: 'text', cell, text, color: '#ff6b7a', t0: now });
    if (forbidden) {
      this.flashT0 = now;
      this.shakeT0 = now;
    }
  }

  miss(cell: number, now: number): void {
    this.effects.push({ kind: 'miss', cell, t0: now });
  }

  /** @param t 게임 시간(ms), tiles 현재 켜진 타일 */
  draw(t: number, tiles: Iterable<TileEvent>): void {
    const ctx = this.ctx;
    const { cell: size } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#0e1020';
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    // 금지 탭 시 화면 흔들림
    const sk = t - this.shakeT0;
    if (sk < 250) {
      const a = (1 - sk / 250) * size * 0.08;
      ctx.translate(Math.sin(sk * 0.12) * a, Math.cos(sk * 0.15) * a * 0.5);
    }

    const r = size * 0.18;
    const shakeOffsets = new Map<number, number>();
    for (const e of this.effects) {
      if (e.kind === 'shake' && t - e.t0 < 220) shakeOffsets.set(e.cell, Math.sin((t - e.t0) * 0.09) * size * 0.06 * (1 - (t - e.t0) / 220));
    }

    // 빈 칸
    const total = this.board.cols * this.board.rows;
    for (let c = 0; c < total; c++) {
      const [x, y] = this.cellXY(c);
      ctx.fillStyle = CELL_BG;
      roundRect(ctx, x, y, size, size, r);
      ctx.fill();
      ctx.strokeStyle = CELL_BG_EDGE;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 켜진 타일
    for (const e of tiles) {
      if (t < e.start) continue;
      const st = TILE_STYLES[e.color];
      const [x0, y0] = this.cellXY(e.cell);
      const x = x0 + (shakeOffsets.get(e.cell) ?? 0);
      const age = t - e.start;
      const scale = age < SPAWN_MS ? 0.6 + 0.4 * easeOutBack(age / SPAWN_MS) : 1;
      const life = Math.min(1, Math.max(0, (t - e.start) / (e.end - e.start)));
      const s = size * scale;
      const px = x + (size - s) / 2;
      const py = y0 + (size - s) / 2;

      ctx.save();
      ctx.shadowColor = st.glow;
      ctx.shadowBlur = size * 0.35;
      ctx.fillStyle = st.fill;
      roundRect(ctx, px, py, s, s, r * scale);
      ctx.fill();
      ctx.restore();

      // 남은 시간: 위에서부터 어두워짐
      if (life > 0) {
        ctx.save();
        roundRect(ctx, px, py, s, s, r * scale);
        ctx.clip();
        ctx.fillStyle = 'rgba(8,10,24,0.45)';
        ctx.fillRect(px, py, s, s * life);
        ctx.restore();
      }

      ctx.fillStyle = ctx.strokeStyle = 'rgba(255,255,255,0.93)';
      drawShape(ctx, st.shape, px + s / 2, py + s / 2, s * 0.24);
    }

    // 이펙트
    this.effects = this.effects.filter((e) => t - e.t0 < EFFECT_MS);
    for (const e of this.effects) {
      const p = (t - e.t0) / EFFECT_MS;
      const [x, y] = this.cellXY(e.cell);
      const cx = x + size / 2;
      const cy = y + size / 2;
      if (e.kind === 'ring') {
        ctx.strokeStyle = e.color;
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = size * 0.08 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(cx, cy, size * (0.35 + p * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === 'text') {
        ctx.globalAlpha = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
        ctx.fillStyle = e.color;
        ctx.font = `800 ${Math.round(size * 0.32)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.text, cx, cy - size * 0.2 - p * size * 0.5);
        ctx.globalAlpha = 1;
      } else if (e.kind === 'miss') {
        ctx.strokeStyle = 'rgba(138,144,184,0.8)';
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = 2;
        roundRect(ctx, x + 2, y + 2, size - 4, size - 4, r);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 금지 탭 시 붉은 플래시
    const fl = t - this.flashT0;
    if (fl < 200) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = `rgba(255,59,79,${0.28 * (1 - fl / 200)})`;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }
  }
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
