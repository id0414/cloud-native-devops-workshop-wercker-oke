import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  GameSession,
  Rng,
  generateBoard,
  hashSeed,
  replay,
  type Board,
  type TapInput,
} from '../src/index';

describe('Rng', () => {
  it('같은 시드는 같은 수열', () => {
    const a = new Rng('hello');
    const b = new Rng('hello');
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it('해시 값이 고정되어 있다 (엔진/버전이 바뀌어도 동일해야 함)', () => {
    // 이 값이 바뀌면 기존 시드의 판이 전부 바뀐다 → 의도한 변경일 때만 갱신할 것
    expect(hashSeed('ABC123')).toMatchSnapshot();
    const r = new Rng('ABC123');
    expect([r.next(), r.next(), r.next()]).toMatchSnapshot();
  });
});

describe('generateBoard', () => {
  it('같은 시드 → 완전히 같은 판', () => {
    expect(generateBoard('seed-1')).toEqual(generateBoard('seed-1'));
  });

  it('다른 시드 → 다른 판', () => {
    expect(generateBoard('seed-1').events).not.toEqual(generateBoard('seed-2').events);
  });

  it('판 지문이 고정되어 있다', () => {
    const b = generateBoard('ABC123');
    expect({ phases: b.phases, count: b.events.length, first: b.events.slice(0, 5) }).toMatchSnapshot();
  });

  it.each(['a', 'b', 'c', 'TILE', 'ZZZZZZ', '한글시드'])('규칙을 지킨다 (seed=%s)', (seed) => {
    const b = generateBoard(seed);
    const cfg = DEFAULT_CONFIG;
    expect(b.events.length).toBeGreaterThan(50);

    for (const e of b.events) {
      expect(e.cell).toBeGreaterThanOrEqual(0);
      expect(e.cell).toBeLessThan(cfg.cols * cfg.rows);
      expect(e.end - e.start).toBeGreaterThanOrEqual(cfg.minLifeMs);
      const phase = b.phases[e.level - 1];
      // 레벨 경계를 넘지 않는다
      expect(e.start).toBeGreaterThanOrEqual(phase.start);
      expect(e.end).toBeLessThanOrEqual(phase.end);
      // 색과 종류가 일치
      if (e.kind === 'target') expect(e.color).toBe(phase.target);
      if (e.kind === 'decoy') expect(e.color).not.toBe(phase.target);
      if (e.kind === 'forbidden') expect(e.color).toBe('red');
    }

    // 같은 칸은 (판정 여유 포함) 겹치지 않는다
    const byCell = new Map<number, number>();
    for (const e of b.events) {
      const prevEnd = byCell.get(e.cell);
      if (prevEnd !== undefined) expect(e.start).toBeGreaterThanOrEqual(prevEnd + cfg.cellCooldownMs);
      byCell.set(e.cell, e.end);
    }

    // 동시 활성 수 제한
    for (const e of b.events) {
      const spec = cfg.levels[e.level - 1];
      const active = b.events.filter((o) => o.start <= e.start && e.start < o.end).length;
      expect(active).toBeLessThanOrEqual(spec.maxActive);
    }

    // 연속 레벨 목표색은 다르다
    for (let i = 1; i < b.phases.length; i++) expect(b.phases[i].target).not.toBe(b.phases[i - 1].target);
  });
});

/** 모든 목표 타일을 켜지자마자 누르는 완벽한 플레이 */
function perfectTaps(board: Board): TapInput[] {
  return board.events.filter((e) => e.kind === 'target').map((e) => ({ t: e.start + 10, cell: e.cell }));
}

describe('GameSession / replay', () => {
  const board = generateBoard('replay-test');

  it('완벽한 플레이: 미스 0, 콤보 = 목표 수', () => {
    const r = replay(board, perfectTaps(board));
    expect(r.misses).toBe(0);
    expect(r.hits).toBe(r.targetsTotal);
    expect(r.maxCombo).toBe(r.targetsTotal);
    expect(r.accuracy).toBe(1);
  });

  it('아무것도 안 누르면 0점, 전부 미스', () => {
    const r = replay(board, []);
    expect(r.score).toBe(0);
    expect(r.misses).toBe(r.targetsTotal);
  });

  it('입력 순서가 섞여도 같은 결과 (서버 재생)', () => {
    const taps = perfectTaps(board);
    const shuffled = [...taps].reverse();
    expect(replay(board, shuffled)).toEqual(replay(board, taps));
  });

  it('실시간 진행(프레임 단위 advance)과 replay 결과가 같다', () => {
    const taps = perfectTaps(board).filter((_, i) => i % 3 !== 0);
    const live = new GameSession(board);
    let ti = 0;
    for (let t = 0; t <= board.durationMs + DEFAULT_CONFIG.graceMs; t += 16) {
      while (ti < taps.length && taps[ti].t <= t) live.tap(taps[ti++]);
      live.advance(t);
    }
    live.advance(board.durationMs + DEFAULT_CONFIG.graceMs);
    expect(live.summary()).toEqual(replay(board, taps));
  });

  it('금지 타일은 감점하고 콤보를 끊는다, 같은 타일은 한 번만 판정', () => {
    const s = new GameSession(board);
    const target = board.events.find((e) => e.kind === 'target')!;
    const forbidden = board.events.find((e) => e.kind === 'forbidden' && e.start > target.end)!;
    const hit = s.tap({ t: target.start + 1, cell: target.cell });
    expect(hit.type).toBe('hit');
    const scoreAfterHit = s.state.score;
    const bad = s.tap({ t: forbidden.start + 1, cell: forbidden.cell });
    expect(bad.type).toBe('forbidden');
    expect(s.state.combo).toBe(0);
    expect(s.state.score).toBe(Math.max(0, scoreAfterHit - DEFAULT_CONFIG.scoring.forbiddenPenalty));
    expect(s.tap({ t: forbidden.start + 2, cell: forbidden.cell }).type).toBe('empty');
  });

  it('grace 시간 안의 탭은 인정, 밖은 무효', () => {
    const target = board.events.find((e) => e.kind === 'target')!;
    const g = DEFAULT_CONFIG.graceMs;
    expect(new GameSession(board).tap({ t: target.end + g - 1, cell: target.cell }).type).toBe('hit');
    expect(new GameSession(board).tap({ t: target.end + g, cell: target.cell }).type).toBe('empty');
  });

  it('점수는 음수가 되지 않는다', () => {
    const forb = board.events.filter((e) => e.kind !== 'target').map((e) => ({ t: e.start + 1, cell: e.cell }));
    expect(replay(board, forb).score).toBe(0);
  });
});
