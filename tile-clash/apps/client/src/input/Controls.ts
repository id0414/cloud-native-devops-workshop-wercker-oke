import type { PlayerInput } from '@tile-clash/shared';

/**
 * 모바일 조작: 화면 왼쪽 아무 곳이나 누르면 그 자리에 조이스틱이 생기고(플로팅),
 * 오른쪽을 누르면 점프. 데스크톱 테스트용으로 방향키/WASD + 스페이스도 지원.
 */
export class Controls {
  readonly el: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly jumpBtn: HTMLElement;
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };
  private vec = { x: 0, y: 0 };
  private jumpQueued = false;
  private keys = new Set<string>();
  private readonly radius = 56;
  onJump: () => void = () => {};

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'controls';
    this.el.innerHTML =
      '<div class="stick-zone"><div class="stick-hint">여기를 눌러 이동</div></div>' +
      '<div class="jump-zone"><div class="jump-btn">점프</div></div>' +
      '<div class="stick-base hidden"><div class="stick-knob"></div></div>';
    container.append(this.el);
    this.base = this.el.querySelector('.stick-base') as HTMLElement;
    this.knob = this.el.querySelector('.stick-knob') as HTMLElement;
    this.jumpBtn = this.el.querySelector('.jump-btn') as HTMLElement;
    const stickZone = this.el.querySelector('.stick-zone') as HTMLElement;
    const jumpZone = this.el.querySelector('.jump-zone') as HTMLElement;

    stickZone.addEventListener('pointerdown', this.onStickDown);
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    jumpZone.addEventListener('pointerdown', this.onJumpDown);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  destroy(): void {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.el.remove();
  }

  /** 시뮬레이션 한 스텝 분량의 입력. 점프는 한 번만 소비된다 */
  read(): PlayerInput {
    let mx = this.vec.x;
    let mz = this.vec.y;
    if (this.keys.size) {
      const k = this.keys;
      const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
      const kz = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
      if (kx || kz) {
        mx = kx;
        mz = kz;
      }
    }
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return { mx, mz, jump };
  }

  /** 디버그/E2E 용 */
  setVector(x: number, y: number): void {
    this.vec = { x, y };
  }

  pressJump(): void {
    this.jumpQueued = true;
    this.onJump();
    this.jumpBtn.classList.remove('pressed');
    void this.jumpBtn.offsetWidth;
    this.jumpBtn.classList.add('pressed');
  }

  private onStickDown = (e: PointerEvent): void => {
    e.preventDefault();
    if (this.stickId !== null) return;
    this.stickId = e.pointerId;
    const rect = this.el.getBoundingClientRect();
    this.origin = { x: e.clientX, y: e.clientY };
    this.base.style.left = `${e.clientX - rect.left}px`;
    this.base.style.top = `${e.clientY - rect.top}px`;
    this.base.classList.remove('hidden');
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.el.classList.add('touched');
  };

  private onMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.stickId) return;
    e.preventDefault();
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      dx = (dx / d) * this.radius;
      dy = (dy / d) * this.radius;
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const dead = 8;
    const m = Math.hypot(dx, dy);
    if (m < dead) this.vec = { x: 0, y: 0 };
    else {
      const k = Math.min(1, (m - dead) / (this.radius - dead)) / m;
      this.vec = { x: dx * k, y: dy * k };
    }
  };

  private onUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.stickId) return;
    this.stickId = null;
    this.vec = { x: 0, y: 0 };
    this.base.classList.add('hidden');
  };

  private onJumpDown = (e: PointerEvent): void => {
    e.preventDefault();
    this.pressJump();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.pressJump();
      return;
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };
}
