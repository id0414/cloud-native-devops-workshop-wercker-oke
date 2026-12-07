import type { Board, TileEvent } from './board';
import { DEFAULT_CONFIG, type GameConfig } from './config';

/** 플레이어 입력 한 건. 네트워크로 보낼 최소 단위이기도 하다. */
export interface TapInput {
  /** 게임 시작 기준 ms */
  t: number;
  cell: number;
}

export type TapOutcome =
  | { type: 'hit'; event: TileEvent; points: number; combo: number; quick: boolean }
  | { type: 'decoy'; event: TileEvent; points: number }
  | { type: 'forbidden'; event: TileEvent; points: number }
  | { type: 'empty' };

export interface ScoreState {
  score: number;
  combo: number;
  maxCombo: number;
  hits: number;
  /** 놓친 목표 타일 수 */
  misses: number;
  decoyTaps: number;
  forbiddenTaps: number;
}

export interface GameSummary extends ScoreState {
  seed: string;
  configVersion: number;
  targetsTotal: number;
  /** 0~1 : 맞춘 목표 / 전체 목표 */
  accuracy: number;
}

/**
 * 판정기. 판(Board)과 시간순 입력만으로 점수가 결정되는 순수 상태 머신.
 * 클라이언트는 실시간으로 돌리고, 서버는 받은 탭 로그를 replay() 해서 점수를 확정한다.
 *
 * 규칙: 입력은 반드시 t 오름차순으로 넣는다. tap() 전에 내부적으로 advance(t) 를 호출한다.
 */
export class GameSession {
  readonly board: Board;
  private readonly config: GameConfig;
  private readonly active = new Map<number, TileEvent>(); // cell → event
  private nextSpawn = 0;
  private now = 0;
  readonly state: ScoreState = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    misses: 0,
    decoyTaps: 0,
    forbiddenTaps: 0,
  };

  constructor(board: Board, config: GameConfig = DEFAULT_CONFIG) {
    if (board.configVersion !== config.version) {
      throw new Error(`config version mismatch: board=${board.configVersion} config=${config.version}`);
    }
    this.board = board;
    this.config = config;
  }

  get time(): number {
    return this.now;
  }

  get finished(): boolean {
    return this.now >= this.board.durationMs + this.config.graceMs;
  }

  /**
   * 시간을 t 까지 진행: 새 타일을 켜고, 수명이 끝난 타일을 끈다.
   * @returns 이번에 놓친 목표 타일들 (콤보가 끊긴다)
   */
  advance(t: number): TileEvent[] {
    if (t < this.now) t = this.now; // 시간 역행 방지
    this.now = t;
    const missed: TileEvent[] = [];
    const grace = this.config.graceMs;

    for (const [cell, e] of this.active) {
      if (e.end + grace <= t) {
        this.active.delete(cell);
        if (e.kind === 'target') {
          missed.push(e);
          this.state.misses++;
          this.state.combo = 0;
        }
      }
    }

    const events = this.board.events;
    while (this.nextSpawn < events.length && events[this.nextSpawn].start <= t) {
      const e = events[this.nextSpawn++];
      if (e.end + grace > t) {
        this.active.set(e.cell, e);
      } else if (e.kind === 'target') {
        // 한 프레임이 아주 길었던 경우: 켜졌다가 이미 꺼진 타일
        missed.push(e);
        this.state.misses++;
        this.state.combo = 0;
      }
    }
    return missed;
  }

  tap(input: TapInput): TapOutcome {
    this.advance(input.t);
    const e = this.active.get(input.cell);
    if (!e) return { type: 'empty' };

    this.active.delete(input.cell); // 한 번 누른 타일은 소멸 (중복 득점/감점 방지)
    const s = this.config.scoring;
    const st = this.state;

    if (e.kind === 'target') {
      st.combo++;
      st.hits++;
      if (st.combo > st.maxCombo) st.maxCombo = st.combo;
      const elapsed = this.now - e.start;
      const quick = elapsed * 100 < (e.end - e.start) * Math.round(s.quickWindow * 100);
      const points =
        s.hitBase + s.hitPerLevel * (e.level - 1) + Math.min(st.combo - 1, s.comboBonusCap) + (quick ? s.quickBonus : 0);
      st.score += points;
      return { type: 'hit', event: e, points, combo: st.combo, quick };
    }

    st.combo = 0;
    if (e.kind === 'decoy') {
      st.decoyTaps++;
      const points = -Math.min(s.decoyPenalty, st.score);
      st.score += points;
      return { type: 'decoy', event: e, points };
    }
    st.forbiddenTaps++;
    const points = -Math.min(s.forbiddenPenalty, st.score);
    st.score += points;
    return { type: 'forbidden', event: e, points };
  }

  /** 렌더링용: 현재 켜져 있는 타일 */
  activeTiles(): IterableIterator<TileEvent> {
    return this.active.values();
  }

  summary(): GameSummary {
    const targetsTotal = this.board.events.reduce((n, e) => (e.kind === 'target' ? n + 1 : n), 0);
    return {
      ...this.state,
      seed: this.board.seed,
      configVersion: this.board.configVersion,
      targetsTotal,
      accuracy: targetsTotal === 0 ? 0 : this.state.hits / targetsTotal,
    };
  }
}

/**
 * 탭 로그 재생 → 최종 결과. 서버 권위 판정에 사용.
 * 입력 순서가 섞여 와도 시간순으로 정렬(같은 시각은 원래 순서 유지)해서 처리한다.
 */
export function replay(board: Board, taps: readonly TapInput[], config: GameConfig = DEFAULT_CONFIG): GameSummary {
  const session = new GameSession(board, config);
  const ordered = taps
    .map((tap, i) => ({ tap, i }))
    .sort((a, b) => a.tap.t - b.tap.t || a.i - b.i)
    .map((x) => x.tap);
  for (const tap of ordered) {
    if (tap.t < 0 || tap.t > board.durationMs + config.graceMs) continue;
    if (tap.cell < 0 || tap.cell >= board.cols * board.rows) continue;
    session.tap(tap);
  }
  session.advance(board.durationMs + config.graceMs);
  return session.summary();
}
