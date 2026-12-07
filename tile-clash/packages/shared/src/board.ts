import { Rng } from './rng';
import { COLOR_IDS, DEFAULT_CONFIG, totalDurationMs, validateConfig, type ColorId, type GameConfig } from './config';

export type TileKind = 'target' | 'decoy' | 'forbidden';
export type TileColor = ColorId | 'red';

/** 판 위에 한 번 켜졌다 꺼지는 타일 하나 */
export interface TileEvent {
  /** 판 안에서 고유한 순번 (start 오름차순) */
  id: number;
  /** 칸 인덱스 = row * cols + col */
  cell: number;
  kind: TileKind;
  color: TileColor;
  /** 게임 시작 기준 ms */
  start: number;
  end: number;
  /** 1부터 시작 */
  level: number;
}

export interface LevelPhase {
  level: number;
  start: number;
  end: number;
  /** 이 레벨에서 눌러야 할 색 */
  target: ColorId;
}

export interface Board {
  seed: string;
  configVersion: number;
  cols: number;
  rows: number;
  durationMs: number;
  phases: LevelPhase[];
  /** start 오름차순 */
  events: TileEvent[];
}

/**
 * 시드 → 판(타임라인) 생성. 순수 함수.
 *
 * 판은 플레이어 실력과 무관하게 '시간'으로만 진행된다(레벨도 시간 기준).
 * 그래서 대전 시 모든 플레이어가 완전히 같은 타일을 같은 타이밍에 보게 되고,
 * 네트워크로는 시드 + 시작 시각 + 탭 이벤트만 주고받으면 된다.
 */
export function generateBoard(seed: string, config: GameConfig = DEFAULT_CONFIG): Board {
  validateConfig(config);
  const rng = new Rng(seed);
  const cellCount = config.cols * config.rows;
  const cellFreeAt = new Array<number>(cellCount).fill(0);
  const phases: LevelPhase[] = [];
  const events: TileEvent[] = [];

  let phaseStart = 0;
  let prevTarget: ColorId | null = null;

  config.levels.forEach((spec, idx) => {
    const level = idx + 1;
    const phaseEnd = phaseStart + spec.durationMs;
    // 레벨마다 목표색을 바꾼다(직전 레벨과 다른 색) → 레벨업 = 규칙 전환
    const candidates = COLOR_IDS.filter((c) => c !== prevTarget);
    const target = rng.pick(candidates);
    prevTarget = target;
    phases.push({ level, start: phaseStart, end: phaseEnd, target });

    const decoyColors = COLOR_IDS.filter((c) => c !== target);
    let t = phaseStart + config.levelIntroMs;

    while (t < phaseEnd - config.minLifeMs) {
      const spawnCount = rng.chance(spec.burstChance) ? 2 : 1;
      for (let n = 0; n < spawnCount; n++) {
        const active = events.reduce((cnt, e) => (e.start <= t && t < e.end ? cnt + 1 : cnt), 0);
        if (active >= spec.maxActive) break;

        const free: number[] = [];
        for (let c = 0; c < cellCount; c++) if (cellFreeAt[c] <= t) free.push(c);
        if (free.length === 0) break;

        const cell = rng.pick(free);
        const roll = rng.next();
        let kind: TileKind;
        let color: TileColor;
        if (roll < spec.forbiddenRatio) {
          kind = 'forbidden';
          color = 'red';
        } else if (roll < spec.forbiddenRatio + spec.decoyRatio) {
          kind = 'decoy';
          color = rng.pick(decoyColors);
        } else {
          kind = 'target';
          color = target;
        }

        // 타일이 레벨 경계를 넘지 않게 자른다 (목표색이 바뀌는 순간 헷갈리지 않도록)
        const life = rng.jitter(spec.lifeMs, 0.15);
        const end = Math.min(t + life, phaseEnd);
        if (end - t < config.minLifeMs) continue;

        events.push({ id: events.length, cell, kind, color, start: t, end, level });
        cellFreeAt[cell] = end + config.cellCooldownMs;
      }
      t += rng.jitter(spec.spawnIntervalMs, 0.2);
    }

    phaseStart = phaseEnd;
  });

  return {
    seed,
    configVersion: config.version,
    cols: config.cols,
    rows: config.rows,
    durationMs: totalDurationMs(config),
    phases,
    events,
  };
}

export function phaseAt(board: Board, t: number): LevelPhase {
  for (const p of board.phases) if (t < p.end) return p;
  return board.phases[board.phases.length - 1];
}
