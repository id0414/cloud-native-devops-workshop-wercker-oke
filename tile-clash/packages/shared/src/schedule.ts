import { Rng } from './rng';
import { DEFAULT_CONFIG, type PlayerColor, type SurvivalConfig } from './config';

/** 한 단계 동안의 안전판 배치 */
export interface SafePhase {
  index: number;
  start: number;
  end: number;
  /** 색 → 칸 인덱스(row * size + col) 목록 */
  tiles: Partial<Record<PlayerColor, number[]>>;
}

/** 회전 라인의 구간. 구간 안에서 각속도는 일정하다 */
export interface BeamSegment {
  start: number;
  end: number;
  /** 각속도(rad/s). 양수 = 시계 방향(화면 기준) */
  omega: number;
  /** 0 = 라인 없음, 1 = 직선 하나, 2 = 십자 */
  beams: number;
  /** 구간 시작 시각의 각도 */
  angle0: number;
}

export interface Schedule {
  seed: string;
  size: number;
  colors: PlayerColor[];
  phases: SafePhase[];
  beam: BeamSegment[];
  /** 생성된 마지막 시각. 이 뒤로는 마지막 단계 규칙이 반복된다고 가정하지 않고 넉넉히 만든다 */
  horizon: number;
}

/** 중앙 기둥이 차지하는 칸(안전판 후보에서 제외) */
export function centerCells(size: number): number[] {
  const h = size / 2;
  return [(h - 1) * size + (h - 1), (h - 1) * size + h, h * size + (h - 1), h * size + h];
}

/**
 * 시드 → 판 진행표(안전판 위치 변화 + 회전 라인 속도/방향). 순수 함수.
 * 멀티 대전에서도 서버는 시드만 배포하면 모든 플레이어가 같은 판을 본다.
 */
export function generateSchedule(
  seed: string,
  colors: readonly PlayerColor[],
  config: SurvivalConfig = DEFAULT_CONFIG,
  horizon = 600,
): Schedule {
  const rng = new Rng(seed);
  const n = config.size;
  const blocked = new Set(centerCells(n));
  const candidates: number[] = [];
  for (let c = 0; c < n * n; c++) if (!blocked.has(c)) candidates.push(c);

  const phases: SafePhase[] = [];
  const beam: BeamSegment[] = [];
  let t = 0;
  let angle = rng.next() * Math.PI * 2;
  let dir = rng.chance(0.5) ? 1 : -1;
  const prev: Partial<Record<PlayerColor, number[]>> = {};

  // 처음 graceTime 동안은 라인 없음
  beam.push({ start: 0, end: config.graceTime, omega: 0, beams: 0, angle0: angle });

  for (let i = 0; t < horizon; i++) {
    const dur = config.phaseDurations[Math.min(i, config.phaseDurations.length - 1)];
    const count = config.safeCounts[Math.min(i, config.safeCounts.length - 1)];
    const start = t;
    const end = t + dur;

    // 안전판: 색끼리 겹치지 않고, 직전 단계와 같은 칸은 피한다(반드시 움직이게)
    const used = new Set<number>();
    const tiles: Partial<Record<PlayerColor, number[]>> = {};
    for (const color of colors) {
      const before = new Set(prev[color] ?? []);
      const pool = candidates.filter((c) => !used.has(c) && !before.has(c));
      const picked: number[] = [];
      for (let k = 0; k < count && pool.length > 0; k++) {
        const idx = Math.floor(rng.next() * pool.length);
        const cell = pool.splice(idx, 1)[0];
        picked.push(cell);
        used.add(cell);
      }
      tiles[color] = picked;
      prev[color] = picked;
    }
    phases.push({ index: i, start, end, tiles });

    // 회전 라인: 단계마다 빨라지고, 일정 단계부터 방향 전환/십자
    if (i >= config.reverseFromPhase && rng.chance(config.reverseChance)) dir = -dir;
    const speed = Math.min(config.omegaBase + config.omegaStep * i, config.omegaMax);
    const segStart = Math.max(start, config.graceTime);
    if (end > segStart) {
      const last = beam[beam.length - 1];
      angle = last.angle0 + last.omega * (segStart - last.start);
      beam.push({
        start: segStart,
        end,
        omega: dir * speed,
        beams: i >= config.doubleBeamFromPhase ? 2 : 1,
        angle0: angle,
      });
    }
    t = end;
  }

  return { seed, size: n, colors: [...colors], phases, beam, horizon: t };
}

function segmentAt(s: Schedule, t: number): BeamSegment {
  // 구간 수가 적어서 선형 탐색으로 충분
  for (let i = s.beam.length - 1; i >= 0; i--) if (s.beam[i].start <= t) return s.beam[i];
  return s.beam[0];
}

export function beamAt(s: Schedule, t: number): { angle: number; beams: number; omega: number } {
  const seg = segmentAt(s, t);
  return { angle: seg.angle0 + seg.omega * (t - seg.start), beams: seg.beams, omega: seg.omega };
}

/** t 이후 처음 시작하는 구간 (방향 전환 예고용) */
export function nextBeamSegment(s: Schedule, t: number): BeamSegment | null {
  for (const seg of s.beam) if (seg.start > t) return seg;
  return null;
}

export function phaseAt(s: Schedule, t: number): SafePhase {
  for (const p of s.phases) if (t < p.end) return p;
  return s.phases[s.phases.length - 1];
}

export function nextPhase(s: Schedule, t: number): SafePhase | null {
  const cur = phaseAt(s, t);
  return s.phases[cur.index + 1] ?? null;
}
