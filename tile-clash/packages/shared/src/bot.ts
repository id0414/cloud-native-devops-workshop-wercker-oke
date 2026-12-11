import { Rng } from './rng';
import type { PlayerInput, PlayerState, World } from './sim';

export interface BotSkill {
  /** 라인이 오기 몇 초 전에 점프를 시작하는가 */
  reaction: number;
  /** 라인 한 번 지나갈 때 점프를 못 하는 확률 */
  mistake: number;
  /** 최고 속도 대비 이동 속도 */
  pace: number;
  /** 안전판 예고가 뜨면 미리 출발할 확률 */
  anticipation: number;
}

export const BOT_SKILLS: BotSkill[] = [
  { reaction: 0.14, mistake: 0.05, pace: 0.95, anticipation: 0.8 },
  { reaction: 0.18, mistake: 0.09, pace: 0.88, anticipation: 0.5 },
  { reaction: 0.22, mistake: 0.13, pace: 0.82, anticipation: 0.3 },
];

/**
 * "연습 상대" 봇. World 를 읽고 사람과 같은 입력(PlayerInput)만 만든다.
 * 난수는 자체 시드 RNG → 같은 시드면 같은 행동.
 */
export class BotBrain {
  private readonly rng: Rng;
  private readonly skill: BotSkill;
  private readonly id: string;
  private goEarly = false;
  private lastPhase = -1;
  private decidedPassAt = -10;
  private willMiss = false;
  private wobble = 0;

  constructor(id: string, seed: string, skill: BotSkill) {
    this.id = id;
    this.skill = skill;
    this.rng = new Rng(`${seed}#bot#${id}`);
  }

  decide(world: World): PlayerInput {
    const me = world.player(this.id);
    if (!me || !me.alive) return { mx: 0, mz: 0, jump: false };
    const c = world.config;

    // 1) 목표 안전판 선택
    const upcoming = world.upcomingSafeTiles(me.color);
    const curIndex = world.schedule.phases.findIndex((p) => world.t < p.end);
    if (curIndex !== this.lastPhase) {
      this.lastPhase = curIndex;
      this.goEarly = this.rng.chance(this.skill.anticipation);
      this.wobble = (this.rng.next() - 0.5) * 0.3;
    }
    const tiles = upcoming && this.goEarly ? upcoming : world.safeTiles(me.color);
    const target = this.nearestTile(world, me, tiles);

    let mx = 0;
    let mz = 0;
    if (target) {
      let dx = target.x - me.x;
      let dz = target.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        dx /= d;
        dz /= d;
        // 기둥 돌아가기
        const cx = c.size / 2 - me.x;
        const cz = c.size / 2 - me.z;
        const along = cx * dx + cz * dz;
        const perp = Math.abs(cx * dz - cz * dx);
        if (along > 0 && along < d && perp < c.pillarRadius + c.radius + 0.25) {
          // 기둥을 왼쪽/오른쪽 중 가까운 쪽으로 비켜 간다 (진행 방향의 수직 벡터를 더함)
          const side = cx * dz - cz * dx > 0 ? 1 : -1;
          const px = -dz * side;
          const pz = dx * side;
          dx += px * 1.2;
          dz += pz * 1.2;
        }
        // 다른 캐릭터 피하기(가벼운 반발력)
        for (const o of world.players) {
          if (o === me || !o.alive) continue;
          const ox = me.x - o.x;
          const oz = me.z - o.z;
          const od = Math.hypot(ox, oz);
          if (od < 1.0 && od > 1e-6) {
            dx += (ox / od) * (1.0 - od) * 0.8;
            dz += (oz / od) * (1.0 - od) * 0.8;
          }
        }
        const len = Math.hypot(dx, dz) || 1;
        const slow = d < 0.5 ? Math.max(0.35, d / 0.5) : 1;
        mx = (dx / len) * this.skill.pace * slow + this.wobble * 0.2;
        mz = (dz / len) * this.skill.pace * slow;
      }
    }

    // 2) 점프: 곧 라인이 지나가는데 안전판 밖이면
    let jump = false;
    const beam = world.beam();
    const onSafe = world.isOnSafeTile(me);
    if (beam.beams > 0 && me.airT === 0 && !onSafe && world.t >= me.invulnerableUntil - 0.05) {
      const lead = this.skill.reaction;
      const comingAt = this.timeUntilBeam(world, me, lead + 0.05);
      if (comingAt !== null && comingAt <= lead) {
        if (world.t - this.decidedPassAt > 0.5) {
          this.decidedPassAt = world.t;
          this.willMiss = this.rng.chance(this.skill.mistake);
        }
        jump = !this.willMiss;
      }
    }
    return { mx, mz, jump };
  }

  private nearestTile(world: World, me: PlayerState, tiles: number[]): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    const n = world.config.size;
    for (const cell of tiles) {
      const x = (cell % n) + 0.5;
      const z = Math.floor(cell / n) + 0.5;
      const d = Math.hypot(x - me.x, z - me.z);
      if (d < bestD) {
        bestD = d;
        best = { x, z };
      }
    }
    return best;
  }

  /** 지금 위치에 라인이 닿기까지 남은 시간 (horizon 안에 없으면 null) */
  private timeUntilBeam(world: World, me: PlayerState, horizon: number): number | null {
    const b = world.beam();
    for (let k = 0; k <= horizon; k += 0.02) {
      if (world.beamTouches(me.x, me.z, b.angle + b.omega * k, b.beams)) return k;
    }
    return null;
  }
}
