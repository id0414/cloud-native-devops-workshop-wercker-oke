import { describe, expect, it } from 'vitest';
import {
  BOT_SKILLS,
  BotBrain,
  DEFAULT_CONFIG,
  PLAYER_COLORS,
  Rng,
  World,
  beamAt,
  centerCells,
  generateSchedule,
  hashSeed,
  type PlayerInput,
  type PlayerSpec,
} from '../src/index';

const COLORS = [...PLAYER_COLORS];

describe('Rng', () => {
  it('같은 시드는 같은 수열', () => {
    const a = new Rng('hello');
    const b = new Rng('hello');
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it('해시 값이 고정 (바뀌면 기존 시드의 판이 전부 바뀜)', () => {
    expect(hashSeed('ABC123')).toMatchSnapshot();
  });
});

describe('generateSchedule', () => {
  it('같은 시드 → 같은 진행표, 다른 시드 → 다른 진행표', () => {
    expect(generateSchedule('s1', COLORS)).toEqual(generateSchedule('s1', COLORS));
    expect(generateSchedule('s1', COLORS).phases[0]).not.toEqual(generateSchedule('s2', COLORS).phases[0]);
  });

  it('진행표 지문이 고정', () => {
    const s = generateSchedule('ABC123', COLORS);
    expect({ phase0: s.phases[0], phase5: s.phases[5], beam: s.beam.slice(0, 4) }).toMatchSnapshot();
  });

  it.each(['a', 'b', 'TILE', '한글시드'])('규칙을 지킨다 (seed=%s)', (seed) => {
    const s = generateSchedule(seed, COLORS);
    const blocked = new Set(centerCells(DEFAULT_CONFIG.size));
    s.phases.forEach((p, i) => {
      const expected = DEFAULT_CONFIG.safeCounts[Math.min(i, DEFAULT_CONFIG.safeCounts.length - 1)];
      const all: number[] = [];
      for (const color of COLORS) {
        const tiles = p.tiles[color]!;
        expect(tiles.length).toBe(expected); // 시간이 갈수록 줄어서 결국 1개
        for (const cell of tiles) expect(blocked.has(cell)).toBe(false); // 기둥 칸 제외
        if (i > 0) for (const cell of tiles) expect(s.phases[i - 1].tiles[color]).not.toContain(cell); // 반드시 이동
        all.push(...tiles);
      }
      expect(new Set(all).size).toBe(all.length); // 색끼리 겹치지 않음
    });
    // 회전 각도는 구간 경계에서 끊기지 않는다
    for (let i = 1; i < s.beam.length; i++) {
      const prev = s.beam[i - 1];
      const end = prev.angle0 + prev.omega * (s.beam[i].start - prev.start);
      expect(s.beam[i].angle0).toBeCloseTo(end, 9);
    }
    expect(beamAt(s, 1).beams).toBe(0); // 처음엔 라인 없음
  });
});

function specs(): PlayerSpec[] {
  return COLORS.map((color, i) => ({ id: `p${i}`, color, isBot: true, name: `P${i}` }));
}

function runBots(seed: string, maxT = 400) {
  const world = new World(seed, specs());
  const brains = world.players.map((p, i) => ({ id: p.id, brain: new BotBrain(p.id, seed, BOT_SKILLS[i % BOT_SKILLS.length]) }));
  const order: string[] = [];
  while (!world.over && world.t < maxT) {
    const inputs = new Map<string, PlayerInput>();
    for (const b of brains) inputs.set(b.id, b.brain.decide(world));
    world.step(inputs);
    for (const e of world.drainEvents()) if (e.type === 'eliminated') order.push(e.id);
  }
  return { world, order };
}

describe('World', () => {
  it('캐릭터는 서로 겹치지 않고, 기둥 안이나 바닥 밖에 있지 않다', () => {
    const world = new World('overlap', specs());
    const c = world.config;
    for (let i = 0; i < 400; i++) {
      // 모두 기둥 쪽으로 돌진
      const inputs = new Map<string, PlayerInput>();
      for (const p of world.players) inputs.set(p.id, { mx: c.size / 2 - p.x, mz: c.size / 2 - p.z, jump: false });
      world.step(inputs);
      const alive = world.players.filter((p) => p.alive);
      for (let a = 0; a < alive.length; a++) {
        const p = alive[a];
        expect(Math.hypot(p.x - c.size / 2, p.z - c.size / 2)).toBeGreaterThan(c.pillarRadius + c.radius - 1e-6);
        expect(p.x).toBeGreaterThanOrEqual(c.radius - 1e-9);
        expect(p.x).toBeLessThanOrEqual(c.size - c.radius + 1e-9);
        for (let b = a + 1; b < alive.length; b++) {
          const q = alive[b];
          expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(c.radius * 2 - 0.02);
        }
      }
    }
  });

  it('안전판 밖에서 가만히 있으면 라인에 맞아 결국 탈락', () => {
    const world = new World('idle', specs());
    while (!world.over && world.t < 120) world.step(new Map());
    expect(world.over).toBe(true);
    expect(world.aliveCount).toBeLessThanOrEqual(1);
  });

  it('계속 점프하면 라인을 피한다 (가만히 있는 사람보다 덜 맞음)', () => {
    const world = new World('jump', specs().slice(0, 2));
    const [jumper, idle] = world.players;
    for (let i = 0; i < 60 * 40 && !world.over; i++) world.step(new Map([[jumper.id, { mx: 0, mz: 0, jump: true }]]));
    expect(jumper.dodges).toBeGreaterThan(0);
    expect(jumper.hits).toBeLessThan(idle.hits);
  });

  it('봇 4명 대전은 적당한 시간 안에 끝나고, 같은 시드면 같은 결과', () => {
    const a = runBots('bot-match');
    const b = runBots('bot-match');
    expect(a.world.over).toBe(true);
    expect(a.world.t).toBeGreaterThan(20);
    expect(a.world.t).toBeLessThan(300);
    expect(a.order).toEqual(b.order);
    expect(a.world.t).toBe(b.world.t);
  });

  it('봇 대전 길이 분포 (밸런스 확인용)', () => {
    const lens = ['a', 'b', 'c', 'd', 'e', 'f'].map((s) => Math.round(runBots(s).world.t));
    // 최소한 몇 단계는 버티고, 영원히 끝나지 않는 판은 없어야 한다
    for (const l of lens) {
      expect(l).toBeGreaterThan(15);
      expect(l).toBeLessThan(400);
    }
  });
});
