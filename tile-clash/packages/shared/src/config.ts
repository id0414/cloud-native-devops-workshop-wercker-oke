/**
 * 게임 밸런스 설정. 서버·클라이언트가 같은 값을 써야 같은 판이 나온다.
 * (멀티플레이 시 서버가 시드와 함께 configVersion 을 내려줄 예정)
 */

/** 목표/방해 색. 빨강은 '금지' 전용이라 여기 넣지 않는다. */
export const COLOR_IDS = ['blue', 'green', 'yellow', 'purple'] as const;
export type ColorId = (typeof COLOR_IDS)[number];

export interface LevelSpec {
  /** 이 레벨이 지속되는 시간(ms) */
  durationMs: number;
  /** 스폰 간격 평균(ms) — 작을수록 빠름 */
  spawnIntervalMs: number;
  /** 타일이 켜져 있는 시간 평균(ms) — 작을수록 어려움 */
  lifeMs: number;
  /** 동시에 켜질 수 있는 최대 타일 수 */
  maxActive: number;
  /** 한 번에 2개가 동시에 켜질 확률 */
  burstChance: number;
  /** 스폰 중 방해색(목표가 아닌 색) 비율 */
  decoyRatio: number;
  /** 스폰 중 빨간 금지 타일 비율 */
  forbiddenRatio: number;
}

export interface ScoringSpec {
  /** 목표 타일 기본 점수 */
  hitBase: number;
  /** 레벨당 기본 점수 가산 */
  hitPerLevel: number;
  /** 콤보 보너스 상한 (콤보 수만큼 가산, 최대 이 값) */
  comboBonusCap: number;
  /** 켜진 직후 빠르게 누르면 주는 보너스 */
  quickBonus: number;
  /** 수명 중 이 비율(0~1) 이전에 누르면 quick 판정 */
  quickWindow: number;
  /** 방해색 탭 감점 */
  decoyPenalty: number;
  /** 빨간 금지 타일 탭 감점 */
  forbiddenPenalty: number;
}

export interface GameConfig {
  /** 설정 버전 — 밸런스가 바뀌면 올린다 (리플레이/서버 검증 호환성 확인용) */
  version: number;
  cols: number;
  rows: number;
  levels: LevelSpec[];
  /** 레벨 시작 직후 안내(목표색 표시)를 위한 공백 시간(ms) */
  levelIntroMs: number;
  /** 타일 꺼진 뒤에도 탭을 인정하는 여유 시간(ms) — 네트워크/터치 지연 흡수 */
  graceMs: number;
  /** 한 칸이 꺼진 뒤 다시 켜지기까지 최소 쿨다운(ms). graceMs 보다 커야 한다 */
  cellCooldownMs: number;
  /** 너무 짧게 남는 타일은 만들지 않는다 */
  minLifeMs: number;
  scoring: ScoringSpec;
}

export const DEFAULT_CONFIG: GameConfig = {
  version: 1,
  cols: 6,
  rows: 8,
  levelIntroMs: 900,
  graceMs: 80,
  cellCooldownMs: 200,
  minLifeMs: 450,
  levels: [
    { durationMs: 9000, spawnIntervalMs: 650, lifeMs: 1700, maxActive: 3, burstChance: 0.0, decoyRatio: 0.0, forbiddenRatio: 0.2 },
    { durationMs: 9000, spawnIntervalMs: 520, lifeMs: 1450, maxActive: 4, burstChance: 0.1, decoyRatio: 0.15, forbiddenRatio: 0.2 },
    { durationMs: 9000, spawnIntervalMs: 420, lifeMs: 1250, maxActive: 5, burstChance: 0.2, decoyRatio: 0.25, forbiddenRatio: 0.22 },
    { durationMs: 9000, spawnIntervalMs: 350, lifeMs: 1100, maxActive: 6, burstChance: 0.3, decoyRatio: 0.3, forbiddenRatio: 0.25 },
    { durationMs: 9000, spawnIntervalMs: 300, lifeMs: 950, maxActive: 7, burstChance: 0.4, decoyRatio: 0.32, forbiddenRatio: 0.28 },
  ],
  scoring: {
    hitBase: 10,
    hitPerLevel: 2,
    comboBonusCap: 20,
    quickBonus: 3,
    quickWindow: 0.4,
    decoyPenalty: 5,
    forbiddenPenalty: 15,
  },
};

export function totalDurationMs(config: GameConfig): number {
  return config.levels.reduce((sum, l) => sum + l.durationMs, 0);
}

export function validateConfig(config: GameConfig): void {
  if (config.cols < 2 || config.rows < 2) throw new Error('grid too small');
  if (config.levels.length === 0) throw new Error('no levels');
  if (config.cellCooldownMs <= config.graceMs) {
    throw new Error('cellCooldownMs must be greater than graceMs (한 칸에 판정 구간이 겹치면 안 됨)');
  }
  for (const l of config.levels) {
    if (l.decoyRatio + l.forbiddenRatio >= 1) throw new Error('decoyRatio + forbiddenRatio must be < 1');
    if (l.maxActive > config.cols * config.rows) throw new Error('maxActive exceeds cell count');
  }
}
