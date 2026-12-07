import {
  DEFAULT_CONFIG,
  GameSession,
  phaseAt,
  replay,
  type Board,
  type GameSummary,
  type LevelPhase,
  type TapInput,
} from '@tile-clash/shared';
import { BoardRenderer } from '../render/BoardRenderer';
import { TILE_STYLES } from '../render/palette';
import type { Sfx } from '../audio/Sfx';
import type { Platform } from '../platform';
import { LocalClock } from './Clock';

export interface HudState {
  score: number;
  combo: number;
  timeLeftMs: number;
  progress: number; // 0~1 경과
  phase: LevelPhase;
}

export interface GameResult {
  summary: GameSummary;
  /** 탭 로그 — 멀티에서는 서버로 보내 replay 로 점수 확정 */
  taps: TapInput[];
}

export interface GameView {
  stage: HTMLElement;
  overlay: HTMLElement;
  onHud(state: HudState): void;
  onEnd(result: GameResult): void;
}

const COUNTDOWN_MS = 3000;

/**
 * 싱글 플레이 컨트롤러: 시계 → 판정(GameSession) → 렌더/사운드.
 * 멀티 모드에서도 같은 구조를 쓰고, 시계(서버 시작 시각)와 탭 전송만 추가한다.
 */
export class GameController {
  private readonly session: GameSession;
  private readonly renderer: BoardRenderer;
  private readonly clock = new LocalClock(-COUNTDOWN_MS);
  private readonly taps: TapInput[] = [];
  private raf = 0;
  private lastLevel = 0;
  private lastCount = 4;
  private ended = false;
  private destroyed = false;
  private lastTapT = -Infinity;
  private readonly unsubscribeFocus: () => void;

  constructor(
    private readonly board: Board,
    private readonly view: GameView,
    private readonly sfx: Sfx,
    private readonly platform: Platform,
  ) {
    this.session = new GameSession(board, DEFAULT_CONFIG);
    this.renderer = new BoardRenderer(view.stage, board);
    this.renderer.canvas.addEventListener('pointerdown', this.onPointer, { passive: false });
    this.view.overlay.addEventListener('pointerdown', this.onOverlayTap);
    this.unsubscribeFocus = platform.onFocusChange(this.onFocus);
    if (import.meta.env.DEV) {
      // E2E/디버그용 (프로덕션 빌드에서는 제거됨)
      (window as unknown as Record<string, unknown>).__tileClash = {
        session: this.session,
        now: () => this.clock.now(),
        cellCenter: (cell: number) => this.renderer.cellCenter(cell),
      };
    }
  }

  start(): void {
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.unsubscribeFocus();
    this.renderer.canvas.removeEventListener('pointerdown', this.onPointer);
    this.view.overlay.removeEventListener('pointerdown', this.onOverlayTap);
    this.renderer.destroy();
    this.view.overlay.innerHTML = '';
  }

  private onFocus = (focused: boolean): void => {
    if (this.destroyed || this.ended) return;
    if (!focused && !this.clock.paused) {
      this.clock.pause();
      this.view.overlay.style.pointerEvents = 'auto';
      this.showOverlay('<div class="announce">일시정지<small style="margin-top:8px">화면을 탭하면 계속해요</small></div>');
    }
  };

  private onOverlayTap = (e: PointerEvent): void => {
    if (!this.clock.paused) return;
    e.preventDefault();
    this.sfx.unlock();
    this.view.overlay.style.pointerEvents = '';
    this.view.overlay.innerHTML = '';
    this.clock.resume();
  };

  private onPointer = (e: PointerEvent): void => {
    e.preventDefault();
    if (this.ended || this.clock.paused) return;
    const t = this.clock.now();
    if (t < 0) return;
    const cell = this.renderer.cellAt(e.clientX, e.clientY);
    if (cell < 0) return;

    const tap: TapInput = { t: Math.max(Math.round(t), this.lastTapT), cell };
    this.lastTapT = tap.t;
    this.taps.push(tap);
    const out = this.session.tap(tap);
    switch (out.type) {
      case 'hit':
        this.renderer.hit(cell, TILE_STYLES[out.event.color].fill, `+${out.points}`, t);
        this.sfx.hit(out.combo);
        this.platform.haptic('light');
        break;
      case 'decoy':
        this.renderer.bad(cell, out.points ? `${out.points}` : '✕', false, t);
        this.sfx.decoy();
        break;
      case 'forbidden':
        this.renderer.bad(cell, out.points ? `${out.points}` : '✕', true, t);
        this.sfx.forbidden();
        this.platform.haptic('error');
        break;
      case 'empty':
        break;
    }
  };

  private frame = (): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const t = this.clock.now();

    if (t < 0) {
      this.countdown(t);
      this.renderer.draw(0, []);
      this.emitHud(0);
      return;
    }
    if (this.lastCount > 0) {
      this.lastCount = 0;
      this.view.overlay.innerHTML = '';
    }

    if (!this.clock.paused) {
      for (const e of this.session.advance(t)) {
        this.renderer.miss(e.cell, t);
        this.sfx.miss();
      }
    }

    const phase = phaseAt(this.board, Math.min(t, this.board.durationMs - 1));
    if (phase.level !== this.lastLevel) {
      this.lastLevel = phase.level;
      this.announceLevel(phase);
    }

    this.renderer.draw(t, this.session.activeTiles());
    this.emitHud(t);

    if (this.session.finished && !this.ended) this.finish();
  };

  private countdown(t: number): void {
    const n = Math.ceil(-t / 1000);
    if (n !== this.lastCount) {
      this.lastCount = n;
      this.showOverlay(`<div class="countdown pop">${n}</div>`);
      this.sfx.count();
    }
  }

  private announceLevel(phase: LevelPhase): void {
    const st = TILE_STYLES[phase.target];
    const title = phase.level === 1 ? '시작!' : `LEVEL ${phase.level}`;
    if (phase.level === 1) this.sfx.count(true);
    else this.sfx.levelUp();
    this.showOverlay(
      `<div class="announce pop"><small>${title}</small><span style="color:${st.fill}">${st.label}</span>만 눌러요!</div>`,
    );
    const level = phase.level;
    setTimeout(() => {
      if (this.lastLevel === level && !this.clock.paused) this.view.overlay.innerHTML = '';
    }, DEFAULT_CONFIG.levelIntroMs + 200);
  }

  private showOverlay(html: string): void {
    this.view.overlay.innerHTML = html;
  }

  private emitHud(t: number): void {
    const dur = this.board.durationMs;
    const clamped = Math.min(Math.max(t, 0), dur);
    this.view.onHud({
      score: this.session.state.score,
      combo: this.session.state.combo,
      timeLeftMs: dur - clamped,
      progress: clamped / dur,
      phase: phaseAt(this.board, Math.min(clamped, dur - 1)),
    });
  }

  private finish(): void {
    this.ended = true;
    this.sfx.end();
    const summary = this.session.summary();
    // 개발 중 검증: 실시간 판정과 서버식 재생(replay) 결과가 같아야 한다
    if (import.meta.env.DEV) {
      const re = replay(this.board, this.taps);
      if (re.score !== summary.score || re.hits !== summary.hits) {
        console.warn('[tile-clash] live/replay mismatch', summary, re);
      }
    }
    this.view.overlay.innerHTML = '<div class="announce pop">끝!</div>';
    setTimeout(() => {
      if (!this.destroyed) this.view.onEnd({ summary, taps: [...this.taps] });
    }, 900);
  }
}
