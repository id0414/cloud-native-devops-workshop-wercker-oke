/**
 * 결정적(deterministic) 난수 생성기.
 *
 * 같은 시드 → 같은 수열을 보장해야 클라이언트·서버·상대 플레이어가 같은 판을 받는다.
 * - Math.random 금지
 * - 정수 연산(Math.imul, 비트 연산)과 사칙연산만 사용 → JS 엔진(iOS JSC / Android V8 / Node) 간 결과 동일
 */

/** 문자열 시드를 32비트 부호 없는 정수로 해시 (xmur3/murmur 계열 믹싱) */
export function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32 기반 PRNG */
export class Rng {
  private state: number;

  constructor(seed: number | string) {
    this.state = (typeof seed === 'string' ? hashSeed(seed) : seed) >>> 0;
  }

  /** [0, 1) 실수 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max] 정수 (양끝 포함) */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 확률 p로 true */
  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: empty array');
    return items[Math.floor(this.next() * items.length)];
  }

  /** base × [1-spread, 1+spread] 를 정수로 */
  jitter(base: number, spread: number): number {
    return Math.round(base * (1 - spread + this.next() * 2 * spread));
  }
}

/** 공유하기 쉬운 짧은 랜덤 시드 문자열 (헷갈리는 0/O, 1/I/L 제외). 시드 "생성"에만 쓰고 판 생성에는 쓰지 않는다. */
export function randomSeedString(length = 6, random: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[Math.floor(random() * alphabet.length)];
  return out;
}
