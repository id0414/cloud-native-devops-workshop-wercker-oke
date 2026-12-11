/**
 * 서바이벌 모드 밸런스 설정. 튜닝은 이 파일에서만 한다.
 * 좌표계: 바닥 한 칸 = 1. x 는 왼→오(0~N), z 는 뒤(먼 쪽, 0) → 앞(가까운 쪽, N), 높이 h 는 위로.
 */

/** 플레이어 색. 빨강은 위험(회전 라인) 전용이라 쓰지 않는다. */
export const PLAYER_COLORS = ['blue', 'green', 'yellow', 'purple'] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export interface SurvivalConfig {
  /** 바닥 한 변 칸 수 (정사각형이어야 회전 라인이 고르게 돈다) */
  size: number;
  /** 시뮬레이션 고정 스텝(초) */
  dt: number;

  // --- 캐릭터 ---
  radius: number;
  speed: number; // 칸/초
  accel: number; // 클수록 즉각 반응
  jumpDuration: number; // 초
  jumpHeight: number; // 칸
  /** 이 높이 이상 떠 있으면 라인을 피한 것으로 본다 */
  dodgeHeight: number;
  /** 착지 직전 이 시간 안에 누른 점프는 착지하자마자 실행 */
  jumpBuffer: number;
  lives: number;
  /** 피격 후 무적 시간(초) */
  invulnerable: number;

  // --- 중앙 기둥 & 회전 라인 ---
  pillarRadius: number;
  /** 라인 두께(칸) */
  beamWidth: number;
  /** 처음 이 시간 동안은 라인이 없다 */
  graceTime: number;

  // --- 안전판(내 색 판) ---
  /** 단계별 길이(초). 마지막 값이 계속 반복 */
  phaseDurations: number[];
  /** 단계별 색당 안전판 개수. 마지막 값(1)이 계속 반복 */
  safeCounts: number[];
  /** 안전판이 옮겨가기 전 새 위치를 미리 보여주는 시간(초) */
  preview: number;

  // --- 회전 속도 ---
  /** 단계 i 의 회전 속도(rad/s) = min(base + step*i, max) */
  omegaBase: number;
  omegaStep: number;
  omegaMax: number;
  /** 이 단계부터 방향 전환이 생긴다 */
  reverseFromPhase: number;
  reverseChance: number;
  /** 방향 전환 예고 시간(초) */
  reverseWarn: number;
  /** 이 단계부터 라인이 2개(십자) */
  doubleBeamFromPhase: number;
}

export const DEFAULT_CONFIG: SurvivalConfig = {
  size: 8,
  dt: 1 / 60,

  radius: 0.3,
  speed: 3.1,
  accel: 16,
  jumpDuration: 0.6,
  jumpHeight: 0.9,
  dodgeHeight: 0.28,
  jumpBuffer: 0.12,
  lives: 3,
  invulnerable: 1.3,

  pillarRadius: 0.55,
  beamWidth: 0.36,
  graceTime: 3,

  phaseDurations: [9, 8, 8, 7, 7, 6, 6, 5.5],
  safeCounts: [4, 3, 3, 2, 2, 1],
  preview: 2,

  omegaBase: 0.75,
  omegaStep: 0.12,
  omegaMax: 2.2,
  reverseFromPhase: 2,
  reverseChance: 0.5,
  reverseWarn: 1.2,
  doubleBeamFromPhase: 6,
};
