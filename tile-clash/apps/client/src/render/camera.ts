/**
 * "정면 약간 위" 원근 카메라. 바닥 좌표(x, z, 높이) → 화면 좌표.
 * z = 0 이 먼 쪽(화면 위), z = n 이 가까운 쪽(화면 아래).
 */
export interface Projected {
  x: number;
  y: number;
  /** 이 깊이에서 바닥 1칸 폭이 화면에서 몇 px 인가 */
  s: number;
}

export class Camera {
  private scale = 1;
  private ox = 0;
  private oy = 0;

  constructor(
    readonly n: number,
    /** 카메라와 바닥 앞쪽 끝의 거리 — 작을수록 원근이 강함 */
    private readonly camD = 14,
    /** 카메라 높이 — 클수록 위에서 내려다봄 */
    private readonly camH = 19.5,
  ) {}

  private raw(x: number, z: number): [number, number, number] {
    const d = this.n - z + this.camD;
    return [(x - this.n / 2) / d, this.camH / d, 1 / d];
  }

  /** 바닥(+맨 뒤 캐릭터 머리 여백)이 주어진 영역에 꽉 차도록 맞춘다 */
  fit(left: number, top: number, width: number, height: number, headroom = 1.9): void {
    const [, farY, farS] = this.raw(0, 0);
    const [nearL, nearY] = this.raw(0, this.n);
    const bw = -nearL * 2;
    const bh = nearY - farY + headroom * farS;
    this.scale = Math.min((width * 0.94) / bw, height / bh);
    this.ox = left + width / 2;
    this.oy = top + (height - bh * this.scale) / 2 + headroom * farS * this.scale - farY * this.scale;
  }

  project(x: number, z: number, lift = 0): Projected {
    const [rx, ry, rs] = this.raw(x, z);
    const s = rs * this.scale;
    return { x: this.ox + rx * this.scale, y: this.oy + ry * this.scale - lift * s, s };
  }
}
