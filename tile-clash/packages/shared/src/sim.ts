import { DEFAULT_CONFIG, type PlayerColor, type SurvivalConfig } from './config';
import { beamAt, generateSchedule, nextBeamSegment, nextPhase, phaseAt, type Schedule } from './schedule';

export interface PlayerInput {
  /** 이동 방향 (-1~1). mz < 0 = 화면 위쪽(먼 쪽) */
  mx: number;
  mz: number;
  /** 이번 스텝에 점프 버튼을 눌렀는가 */
  jump: boolean;
}

export const NO_INPUT: PlayerInput = { mx: 0, mz: 0, jump: false };

export interface PlayerSpec {
  id: string;
  color: PlayerColor;
  isBot: boolean;
  name: string;
}

export interface PlayerState extends PlayerSpec {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** 현재 높이(점프 중) */
  h: number;
  /** 점프 진행 시간. 0 이면 땅 */
  airT: number;
  jumpBufferUntil: number;
  lives: number;
  invulnerableUntil: number;
  alive: boolean;
  eliminatedAt: number | null;
  /** 지금 내 색 안전판 위인가 */
  safe: boolean;
  /** 통계 */
  jumps: number;
  dodges: number;
  hits: number;
  lastDodgeAt: number;
}

export type SimEvent =
  | { type: 'jump'; id: string }
  | { type: 'land'; id: string }
  | { type: 'hit'; id: string; livesLeft: number }
  | { type: 'dodge'; id: string }
  | { type: 'eliminated'; id: string; rank: number }
  | { type: 'phase'; index: number; safeCount: number }
  | { type: 'reverse' }
  | { type: 'doubleBeam' }
  | { type: 'beamStart' }
  | { type: 'gameOver'; winnerId: string | null };

/**
 * 서바이벌 시뮬레이션. 고정 스텝으로만 진행하며 렌더링과 분리되어 있다.
 * 같은 시드 + 같은 입력이면 같은 결과(같은 JS 엔진 기준).
 * 멀티에서는 서버가 이 World 를 돌리는 권위 시뮬레이션이 된다.
 */
export class World {
  readonly config: SurvivalConfig;
  readonly schedule: Schedule;
  readonly players: PlayerState[];
  t = 0;
  over = false;
  private events: SimEvent[] = [];
  private phaseIndex = -1;
  private beamSegIndex = 0;

  constructor(seed: string, specs: PlayerSpec[], config: SurvivalConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.schedule = generateSchedule(seed, specs.map((s) => s.color), config);
    const n = config.size;
    // 시작 위치: 네 모서리 근처 (사람이 앞쪽 왼편)
    const starts = [
      [1.5, n - 1.5],
      [n - 1.5, 1.5],
      [1.5, 1.5],
      [n - 1.5, n - 1.5],
    ];
    this.players = specs.map((s, i) => ({
      ...s,
      x: starts[i % 4][0],
      z: starts[i % 4][1],
      vx: 0,
      vz: 0,
      h: 0,
      airT: 0,
      jumpBufferUntil: -1,
      lives: config.lives,
      invulnerableUntil: 0,
      alive: true,
      eliminatedAt: null,
      safe: false,
      jumps: 0,
      dodges: 0,
      hits: 0,
      lastDodgeAt: -10,
    }));
  }

  get aliveCount(): number {
    return this.players.reduce((n, p) => (p.alive ? n + 1 : n), 0);
  }

  player(id: string): PlayerState | undefined {
    return this.players.find((p) => p.id === id);
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** 현재 단계의 내 색 안전판 */
  safeTiles(color: PlayerColor): number[] {
    return phaseAt(this.schedule, this.t).tiles[color] ?? [];
  }

  /** 곧 옮겨갈 안전판 (예고 시간 안일 때만) */
  upcomingSafeTiles(color: PlayerColor): number[] | null {
    const next = nextPhase(this.schedule, this.t);
    if (!next || next.start - this.t > this.config.preview) return null;
    return next.tiles[color] ?? [];
  }

  beam(): { angle: number; beams: number; omega: number } {
    return beamAt(this.schedule, this.t);
  }

  /** 방향 전환 예고: 곧 회전 방향이 바뀌면 남은 시간(초), 아니면 null */
  reverseWarning(): number | null {
    const cur = beamAt(this.schedule, this.t);
    const next = nextBeamSegment(this.schedule, this.t);
    if (!next || cur.beams === 0) return null;
    const left = next.start - this.t;
    if (left > this.config.reverseWarn) return null;
    return Math.sign(next.omega) !== Math.sign(cur.omega) ? left : null;
  }

  cellAt(x: number, z: number): number {
    const n = this.config.size;
    const col = Math.min(n - 1, Math.max(0, Math.floor(x)));
    const row = Math.min(n - 1, Math.max(0, Math.floor(z)));
    return row * n + col;
  }

  isOnSafeTile(p: PlayerState): boolean {
    return this.safeTiles(p.color).includes(this.cellAt(p.x, p.z));
  }

  /** (x, z) 지점이 각도 angle 의 라인에 닿는가 (점프 여부와 무관한 기하 판정) */
  beamTouches(x: number, z: number, angle: number, beams: number): boolean {
    if (beams <= 0) return false;
    const c = this.config;
    const dx = x - c.size / 2;
    const dz = z - c.size / 2;
    const reach = c.beamWidth / 2 + c.radius * 0.5;
    for (let k = 0; k < beams; k++) {
      const a = angle + (k * Math.PI) / beams;
      const dist = Math.abs(-Math.sin(a) * dx + Math.cos(a) * dz);
      if (dist < reach) return true;
    }
    return false;
  }

  step(inputs: ReadonlyMap<string, PlayerInput>): void {
    if (this.over) return;
    const c = this.config;
    const dt = c.dt;
    this.t += dt;
    const t = this.t;

    this.emitScheduleEvents();
    const beam = beamAt(this.schedule, t);

    // 1) 이동 + 점프
    for (const p of this.players) {
      if (!p.alive) continue;
      const inp = inputs.get(p.id) ?? NO_INPUT;
      let mx = inp.mx;
      let mz = inp.mz;
      const len = Math.hypot(mx, mz);
      if (len > 1) {
        mx /= len;
        mz /= len;
      }
      const k = Math.min(1, c.accel * dt);
      p.vx += (mx * c.speed - p.vx) * k;
      p.vz += (mz * c.speed - p.vz) * k;
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      if (inp.jump) p.jumpBufferUntil = t + c.jumpBuffer;
      if (p.airT > 0) {
        p.airT += dt;
        if (p.airT >= c.jumpDuration) {
          p.airT = 0;
          p.h = 0;
          this.events.push({ type: 'land', id: p.id });
        } else {
          const q = p.airT / c.jumpDuration;
          p.h = 4 * c.jumpHeight * q * (1 - q);
        }
      }
      if (p.airT === 0 && p.jumpBufferUntil >= t) {
        p.airT = dt;
        p.jumpBufferUntil = -1;
        p.jumps++;
        this.events.push({ type: 'jump', id: p.id });
      }
    }

    // 2) 충돌: 캐릭터끼리 겹치지 않음, 기둥·바닥 경계
    this.resolveCollisions();

    // 3) 안전판 & 라인 피격
    for (const p of this.players) {
      if (!p.alive) continue;
      p.safe = this.isOnSafeTile(p);
      if (!this.beamTouches(p.x, p.z, beam.angle, beam.beams)) continue;
      if (p.h >= c.dodgeHeight) {
        if (t - p.lastDodgeAt > 0.4) {
          p.dodges++;
          this.events.push({ type: 'dodge', id: p.id });
        }
        p.lastDodgeAt = t;
        continue;
      }
      if (p.safe || t < p.invulnerableUntil) continue;
      p.lives--;
      p.hits++;
      p.invulnerableUntil = t + c.invulnerable;
      this.events.push({ type: 'hit', id: p.id, livesLeft: p.lives });
      if (p.lives <= 0) {
        const rank = this.aliveCount; // 탈락 직전 생존자 수 = 내 순위
        p.alive = false;
        p.eliminatedAt = t;
        p.vx = p.vz = 0;
        this.events.push({ type: 'eliminated', id: p.id, rank });
      }
    }

    // 4) 종료: 한 명 이하 남으면 끝
    const alive = this.players.filter((p) => p.alive);
    if (alive.length <= 1) {
      this.over = true;
      this.events.push({ type: 'gameOver', winnerId: alive[0]?.id ?? null });
    }
  }

  private emitScheduleEvents(): void {
    const ph = phaseAt(this.schedule, this.t);
    if (ph.index !== this.phaseIndex) {
      this.phaseIndex = ph.index;
      const first = Object.values(ph.tiles)[0];
      this.events.push({ type: 'phase', index: ph.index, safeCount: first?.length ?? 0 });
    }
    const segs = this.schedule.beam;
    while (this.beamSegIndex + 1 < segs.length && segs[this.beamSegIndex + 1].start <= this.t) {
      const prev = segs[this.beamSegIndex];
      const next = segs[++this.beamSegIndex];
      if (prev.beams === 0 && next.beams > 0) this.events.push({ type: 'beamStart' });
      else if (prev.beams > 0 && Math.sign(prev.omega) !== Math.sign(next.omega)) this.events.push({ type: 'reverse' });
      if (prev.beams === 1 && next.beams === 2) this.events.push({ type: 'doubleBeam' });
    }
  }

  private resolveCollisions(): void {
    const c = this.config;
    const n = c.size;
    const r = c.radius;
    const center = n / 2;
    const alive = this.players.filter((p) => p.alive);
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = alive[i];
          const b = alive[j];
          let dx = b.x - a.x;
          let dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          const min = r * 2;
          if (d >= min) continue;
          if (d < 1e-6) {
            // 완전히 겹치면 id 순서로 결정적인 방향으로 민다
            dx = a.id < b.id ? 1 : -1;
            dz = 0;
            d = 1;
          }
          const push = (min - d) / 2;
          const ux = dx / d;
          const uz = dz / d;
          a.x -= ux * push;
          a.z -= uz * push;
          b.x += ux * push;
          b.z += uz * push;
        }
      }
      for (const p of alive) {
        // 기둥
        const dx = p.x - center;
        const dz = p.z - center;
        const d = Math.hypot(dx, dz);
        const min = c.pillarRadius + r;
        if (d < min) {
          const ux = d < 1e-6 ? 1 : dx / d;
          const uz = d < 1e-6 ? 0 : dz / d;
          p.x = center + ux * min;
          p.z = center + uz * min;
        }
        // 바닥 경계
        p.x = Math.min(n - r, Math.max(r, p.x));
        p.z = Math.min(n - r, Math.max(r, p.z));
      }
    }
  }
}
