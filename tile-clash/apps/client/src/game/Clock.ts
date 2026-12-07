/** 일시정지 가능한 게임 시계. 멀티 모드에서는 서버 시작 시각 기준 시계로 교체한다(일시정지 없음). */
export interface GameClock {
  now(): number;
}

export class LocalClock implements GameClock {
  private origin: number;
  private pausedAt: number | null = null;

  /** @param initialMs 시작 시각. 음수면 그만큼 뒤에 0 이 된다 (카운트다운) */
  constructor(initialMs = 0) {
    this.origin = performance.now() - initialMs;
  }

  now(): number {
    return (this.pausedAt ?? performance.now()) - this.origin;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  pause(): void {
    if (this.pausedAt === null) this.pausedAt = performance.now();
  }

  resume(): void {
    if (this.pausedAt !== null) {
      this.origin += performance.now() - this.pausedAt;
      this.pausedAt = null;
    }
  }
}
