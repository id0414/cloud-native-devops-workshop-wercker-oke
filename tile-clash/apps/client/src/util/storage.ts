const PREFIX = 'tile-clash:';

/** localStorage 래퍼 (사파리 프라이빗 모드 등에서 실패해도 게임은 계속) */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(PREFIX + key, value);
    } catch {
      /* ignore */
    }
  },
  getNumber(key: string, fallback = 0): number {
    const v = Number(this.get(key));
    return Number.isFinite(v) && this.get(key) !== null ? v : fallback;
  },
};
