import type { PlayerState, World } from '@tile-clash/shared';
import { Camera, type Projected } from './camera';
import { drawCharacter } from './character';
import { BEAM, FLOOR, PLAYER_STYLES } from './colors';

type Effect =
  | { kind: 'text'; x: number; z: number; text: string; color: string; t0: number }
  | { kind: 'ring'; x: number; z: number; color: string; t0: number };

const EFFECT_MS = 700;
/** LED 바닥의 세부 픽셀 수(칸당). 회전 라인은 이 픽셀 단위로 켜진다 */
const SUB = 4;

/**
 * 서바이벌 화면 렌더러 (Canvas 2D, 이미지 에셋 없음). 규칙은 모르고 World 를 읽어 그리기만 한다.
 */
export class SceneRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cam: Camera;
  private readonly ro: ResizeObserver;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private effects: Effect[] = [];
  private shakeT0 = -Infinity;
  private runPhase = new Map<string, number>();

  constructor(
    container: HTMLElement,
    private readonly world: World,
    private readonly myId: string,
    /** 화면 아래 조작 영역 높이(px) — 바닥은 그 위에 배치 */
    private readonly bottomReserve: () => number,
  ) {
    this.cam = new Camera(world.config.size);
    this.canvas = document.createElement('canvas');
    container.prepend(this.canvas);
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
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
    const reserve = this.bottomReserve();
    this.cam.fit(0, 8, rect.width, Math.max(100, rect.height - reserve - 8));
  }

  floatText(x: number, z: number, text: string, color: string, now: number): void {
    this.effects.push({ kind: 'text', x, z, text, color, t0: now });
  }

  ring(x: number, z: number, color: string, now: number): void {
    this.effects.push({ kind: 'ring', x, z, color, t0: now });
  }

  shake(now: number): void {
    this.shakeT0 = now;
  }

  /** @param now 화면 시간(ms, 연출용) */
  draw(now: number): void {
    const ctx = this.ctx;
    const world = this.world;
    const n = world.config.size;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 배경 (단순한 실내 벽 + 네온 라인 한 줄)
    const g = ctx.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, '#13153a');
    g.addColorStop(0.5, '#0c0e24');
    g.addColorStop(1, '#07081a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
    const back = this.cam.project(0, 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(91,140,255,0.35)';
    ctx.shadowColor = '#5b8cff';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, back.y - 10);
    ctx.lineTo(this.w, back.y - 10);
    ctx.stroke();
    ctx.restore();

    const sk = now - this.shakeT0;
    if (sk < 260) {
      const a = (1 - sk / 260) * 7;
      ctx.translate(Math.sin(sk * 0.11) * a, Math.cos(sk * 0.13) * a * 0.6);
    }

    // 바닥 테두리
    this.quad(-0.2, -0.2, n + 0.2, n + 0.2);
    ctx.fillStyle = FLOOR.rim;
    ctx.fill();

    // 타일 + 안전판
    const me = world.player(this.myId);
    const blink = Math.floor(now / 160) % 2 === 0;
    const owner = new Map<number, { color: PlayerState['color']; state: 'now' | 'leaving' | 'coming' }>();
    for (const p of world.players) {
      const cur = world.safeTiles(p.color);
      const up = world.upcomingSafeTiles(p.color);
      for (const c of cur) owner.set(c, { color: p.color, state: up ? 'leaving' : 'now' });
      if (up) for (const c of up) if (!owner.has(c)) owner.set(c, { color: p.color, state: 'coming' });
    }
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const cell = row * n + col;
        const o = owner.get(cell);
        this.quad(col + 0.05, row + 0.05, col + 0.95, row + 0.95);
        if (!o) {
          ctx.fillStyle = FLOOR.tile;
          ctx.fill();
          ctx.strokeStyle = FLOOR.edge;
          ctx.lineWidth = 1;
          ctx.stroke();
          continue;
        }
        const st = PLAYER_STYLES[o.color];
        const mine = me?.color === o.color;
        if (o.state === 'coming') {
          // 곧 생길 안전판: 깜빡이는 테두리
          ctx.fillStyle = FLOOR.tile;
          ctx.fill();
          if (blink) {
            ctx.strokeStyle = st.fill;
            ctx.lineWidth = mine ? 3 : 1.5;
            ctx.stroke();
          }
          continue;
        }
        ctx.save();
        const fade = o.state === 'leaving' && !blink ? 0.35 : 1;
        ctx.globalAlpha = (mine ? 1 : 0.6) * fade;
        ctx.shadowColor = st.glow;
        ctx.shadowBlur = mine ? 20 : 8;
        ctx.fillStyle = st.fill;
        ctx.fill();
        ctx.restore();
        if (mine) {
          this.quad(col + 0.27, row + 0.27, col + 0.73, row + 0.73);
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.fill();
        }
      }
    }

    // 회전 라인 (LED 세부 픽셀)
    this.drawBeam(now);

    // 그림자
    for (const p of world.players) {
      if (!p.alive && !this.fading(p)) continue;
      const f = this.cam.project(p.x, p.z);
      const k = 1 - Math.min(0.5, p.h * 0.45);
      ctx.fillStyle = `rgba(0,0,0,${0.45 * k * this.alphaOf(p)})`;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, f.s * 0.3 * k, f.s * 0.13 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      if (p.alive && p.safe) {
        ctx.strokeStyle = PLAYER_STYLES[p.color].fill;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.s * 0.42, f.s * 0.18, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 기둥과 캐릭터를 깊이 순으로
    type Item = { z: number; draw: () => void };
    const items: Item[] = [{ z: n / 2, draw: () => this.drawPillar(now) }];
    for (const p of world.players) {
      if (!p.alive && !this.fading(p)) continue;
      items.push({ z: p.z, draw: () => this.drawPlayer(p, now) });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw();

    // 이펙트
    this.effects = this.effects.filter((e) => now - e.t0 < EFFECT_MS);
    for (const e of this.effects) {
      const q = (now - e.t0) / EFFECT_MS;
      const f = this.cam.project(e.x, e.z);
      if (e.kind === 'text') {
        ctx.save();
        ctx.globalAlpha = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
        ctx.fillStyle = e.color;
        ctx.font = `900 ${Math.round(f.s * 0.42)}px -apple-system, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        const y = f.y - f.s * (2.7 + q * 0.6);
        ctx.strokeText(e.text, f.x, y);
        ctx.fillText(e.text, f.x, y);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = 1 - q;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.s * (0.3 + q * 0.5), f.s * (0.13 + q * 0.22), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private fading(p: PlayerState): boolean {
    return p.eliminatedAt !== null && this.world.t - p.eliminatedAt < 1.2;
  }

  private alphaOf(p: PlayerState): number {
    if (p.alive) return 1;
    return Math.max(0, 1 - (this.world.t - (p.eliminatedAt ?? 0)) / 1.2);
  }

  private drawPlayer(p: PlayerState, now: number): void {
    const f = this.cam.project(p.x, p.z, p.h * 1.4);
    const speed = Math.hypot(p.vx, p.vz);
    let ph = this.runPhase.get(p.id) ?? 0;
    if (speed > 0.4 && p.h === 0) ph += speed * 0.28;
    this.runPhase.set(p.id, ph);
    const invul = p.alive && this.world.t < p.invulnerableUntil;
    const blinkOff = invul && Math.floor(now / 90) % 2 === 0;
    drawCharacter(this.ctx, {
      x: f.x,
      y: f.y,
      sc: f.s * 0.95,
      airborne: p.h > 0.04,
      run: speed > 0.4 && p.h === 0 ? ph : 0,
      alpha: this.alphaOf(p) * (blinkOff ? 0.35 : 1),
      style: PLAYER_STYLES[p.color],
      tag: p.id === this.myId ? '나' : undefined,
      hurt: invul && this.world.t - (p.invulnerableUntil - this.world.config.invulnerable) < 0.35,
    });
  }

  private drawPillar(now: number): void {
    const ctx = this.ctx;
    const c = this.world.config;
    const n = c.size;
    const r = c.pillarRadius;
    const base = this.cam.project(n / 2, n / 2);
    const front = this.cam.project(n / 2, n / 2 + r);
    const backP = this.cam.project(n / 2, n / 2 - r);
    const rx = r * base.s;
    const ry = (front.y - backP.y) / 2;
    const height = base.s * 0.75;
    const topY = base.y - height;
    const b = this.world.beam();
    const warn = this.world.reverseWarning() !== null;

    ctx.save();
    // 몸통
    const g = ctx.createLinearGradient(base.x - rx, 0, base.x + rx, 0);
    g.addColorStop(0, '#2b2f5c');
    g.addColorStop(0.5, '#4a5090');
    g.addColorStop(1, '#22264d');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(base.x - rx, topY);
    ctx.ellipse(base.x, topY, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    // 빛 띠
    const ringColor = warn && Math.floor(now / 120) % 2 === 0 ? BEAM.warn : BEAM.fill;
    ctx.strokeStyle = ringColor;
    ctx.shadowColor = ringColor;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - height * 0.45, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
    // 윗면 + 회전 표시
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#5a61a8';
    ctx.beginPath();
    ctx.ellipse(base.x, topY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    if (b.beams > 0) {
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let k = 0; k < b.beams; k++) {
        const a = b.angle + (k * Math.PI) / b.beams;
        ctx.beginPath();
        ctx.moveTo(base.x - Math.cos(a) * rx * 0.8, topY - Math.sin(a) * ry * 0.8);
        ctx.lineTo(base.x + Math.cos(a) * rx * 0.8, topY + Math.sin(a) * ry * 0.8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawBeam(now: number): void {
    const world = this.world;
    const c = world.config;
    const b = world.beam();
    if (b.beams <= 0) return;
    const n = c.size;
    const half = c.beamWidth / 2;
    const center = n / 2;
    const warn = world.reverseWarning() !== null && Math.floor(now / 120) % 2 === 0;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    const step = 1 / SUB;
    for (let i = 0; i < n * SUB; i++) {
      for (let j = 0; j < n * SUB; j++) {
        const x = (i + 0.5) * step;
        const z = (j + 0.5) * step;
        const dx = x - center;
        const dz = z - center;
        if (dx * dx + dz * dz < c.pillarRadius * c.pillarRadius) continue;
        let on = false;
        for (let k = 0; k < b.beams && !on; k++) {
          const a = b.angle + (k * Math.PI) / b.beams;
          on = Math.abs(-Math.sin(a) * dx + Math.cos(a) * dz) < half;
        }
        if (on) this.quadPath(i * step + 0.02, j * step + 0.02, (i + 1) * step - 0.02, (j + 1) * step - 0.02);
      }
    }
    ctx.fillStyle = warn ? BEAM.warn : BEAM.fill;
    ctx.shadowColor = warn ? BEAM.warn : BEAM.glow;
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.restore();
  }

  /** 바닥 위 사각형(x0,z0)-(x1,z1) 경로를 새로 만든다 */
  private quad(x0: number, z0: number, x1: number, z1: number): void {
    this.ctx.beginPath();
    this.quadPath(x0, z0, x1, z1);
  }

  private quadPath(x0: number, z0: number, x1: number, z1: number): void {
    const a: Projected = this.cam.project(x0, z0);
    const b = this.cam.project(x1, z0);
    const cc = this.cam.project(x1, z1);
    const d = this.cam.project(x0, z1);
    const ctx = this.ctx;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(cc.x, cc.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
  }
}
