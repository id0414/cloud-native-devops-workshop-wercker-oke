import {
  BOT_SKILLS,
  BotBrain,
  PLAYER_COLORS,
  World,
  type PlayerInput,
  type PlayerSpec,
  type PlayerState,
  type SimEvent,
} from '@tile-clash/shared';
import type { Sfx } from '../audio/Sfx';
import { Controls } from '../input/Controls';
import type { Platform } from '../platform';
import { PLAYER_STYLES } from '../render/colors';
import { SceneRenderer } from '../render/SceneRenderer';

export const MY_ID = 'me';
const COUNTDOWN_MS = 3000;
const CONTROLS_HEIGHT = 190;

export interface HudState {
  lives: number;
  maxLives: number;
  time: number;
  alive: number;
  total: number;
  safe: boolean;
}

export interface GameResult {
  seed: string;
  rank: number;
  total: number;
  won: boolean;
  survived: number;
  dodges: number;
  hits: number;
  jumps: number;
}

export interface GameView {
  stage: HTMLElement;
  overlay: HTMLElement;
  banner: (text: string, tone?: 'info' | 'warn' | 'danger') => void;
  onHud(state: HudState): void;
  onEnd(result: GameResult): void;
}

/**
 * 혼자 하기: 나 + 봇 3명. 시뮬레이션은 고정 스텝(1/60초), 렌더링은 화면 주사율대로.
 * 멀티에서는 봇 자리에 원격 플레이어 입력이 들어오고, 서버가 같은 World 를 돌린다.
 */
export class GameController {
  private readonly world: World;
  private readonly bots: { id: string; brain: BotBrain }[];
  private readonly renderer: SceneRenderer;
  private readonly controls: Controls;
  private readonly unsubscribeFocus: () => void;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private startAt: number;
  private paused = false;
  private destroyed = false;
  private ending = false;
  private lastCount = 4;
  private previewShown = -1;
  private lastHud = '';

  constructor(
    private readonly seed: string,
    private readonly view: GameView,
    private readonly sfx: Sfx,
    private readonly platform: Platform,
  ) {
    const botNames = ['봇 민트', '봇 레몬', '봇 포도'];
    const specs: PlayerSpec[] = PLAYER_COLORS.map((color, i) => ({
      id: i === 0 ? MY_ID : `bot${i}`,
      color,
      isBot: i !== 0,
      name: i === 0 ? '나' : botNames[i - 1],
    }));
    this.world = new World(seed, specs);
    this.bots = specs
      .filter((s) => s.isBot)
      .map((s, i) => ({ id: s.id, brain: new BotBrain(s.id, seed, BOT_SKILLS[i % BOT_SKILLS.length]) }));

    this.controls = new Controls(view.stage);
    this.controls.onJump = () => this.sfx.unlock();
    this.renderer = new SceneRenderer(view.stage, this.world, MY_ID, () => CONTROLS_HEIGHT);
    this.startAt = performance.now() + COUNTDOWN_MS;
    this.unsubscribeFocus = platform.onFocusChange(this.onFocus);

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__survival = { world: this.world, controls: this.controls };
    }
  }

  start(): void {
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.unsubscribeFocus();
    this.controls.destroy();
    this.renderer.destroy();
    this.view.overlay.innerHTML = '';
  }

  private onFocus = (focused: boolean): void => {
    if (this.destroyed || this.ending || focused || this.paused) return;
    this.paused = true;
    this.view.overlay.innerHTML =
      '<div class="announce">일시정지<small style="margin-top:8px">화면을 탭하면 계속해요</small></div>';
    this.view.overlay.style.pointerEvents = 'auto';
    const resume = () => {
      this.view.overlay.removeEventListener('pointerdown', resume);
      this.view.overlay.style.pointerEvents = '';
      this.view.overlay.innerHTML = '';
      this.sfx.unlock();
      this.paused = false;
      this.last = performance.now();
    };
    this.view.overlay.addEventListener('pointerdown', resume);
  };

  private frame = (now: number): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = Math.min(100, now - this.last);
    this.last = now;

    if (now < this.startAt) {
      const n = Math.ceil((this.startAt - now) / 1000);
      if (n !== this.lastCount) {
        this.lastCount = n;
        this.view.overlay.innerHTML =
          `<div class="countdown pop">${n}</div>` +
          (n === 3 ? '<div class="hint">왼쪽 아래를 눌러 이동 · 오른쪽 버튼으로 점프</div>' : '');
        this.sfx.count();
      }
      this.renderer.draw(now);
      this.emitHud();
      return;
    }
    if (this.lastCount > 0) {
      this.lastCount = 0;
      this.view.overlay.innerHTML = '';
      this.sfx.count(true);
      const me = this.world.player(MY_ID)!;
      this.view.banner(`${PLAYER_STYLES[me.color].label} 판 위는 안전해요!`, 'info');
    }

    if (!this.paused) {
      const dt = this.world.config.dt;
      this.acc += elapsed / 1000;
      let steps = 0;
      while (this.acc >= dt && steps < 8 && !this.world.over) {
        this.acc -= dt;
        steps++;
        this.step(now);
      }
    }
    this.renderer.draw(now);
    this.emitHud();
  }

  private step(now: number): void {
    const inputs = new Map<string, PlayerInput>();
    const meState = this.world.player(MY_ID)!;
    const mine = this.controls.read();
    if (meState.alive) inputs.set(MY_ID, mine);
    for (const b of this.bots) inputs.set(b.id, b.brain.decide(this.world));
    this.world.step(inputs);

    // 안전판 이동 예고
    const up = this.world.upcomingSafeTiles(meState.color);
    const phaseIdx = this.world.schedule.phases.findIndex((p) => this.world.t < p.end);
    if (up && this.previewShown !== phaseIdx) {
      this.previewShown = phaseIdx;
      this.view.banner(up.length === 1 ? '안전판이 1개로 줄어요! 깜빡이는 칸으로!' : '안전판이 곧 옮겨가요!', 'warn');
      this.sfx.warn();
    }

    for (const e of this.world.drainEvents()) this.handle(e, now);
  }

  private handle(e: SimEvent, now: number): void {
    const p = 'id' in e ? this.world.player(e.id) : undefined;
    const isMe = p?.id === MY_ID;
    switch (e.type) {
      case 'jump':
        if (isMe) this.sfx.jump();
        break;
      case 'land':
        if (isMe && p) this.renderer.ring(p.x, p.z, 'rgba(255,255,255,0.5)', now);
        break;
      case 'dodge':
        if (isMe && p) {
          this.renderer.floatText(p.x, p.z, '회피!', '#9ff0ff', now);
          this.sfx.dodge();
        }
        break;
      case 'hit':
        if (!p) break;
        this.renderer.floatText(p.x, p.z, '-1', '#ff6b7a', now);
        if (isMe) {
          this.renderer.shake(now);
          this.sfx.hit();
          this.platform.haptic('error');
        }
        break;
      case 'eliminated':
        if (!p) break;
        this.sfx.eliminated(isMe);
        this.view.banner(isMe ? '탈락!' : `${p.name} 탈락!`, isMe ? 'danger' : 'info');
        if (isMe) this.finish(e.rank, now, 1800);
        break;
      case 'beamStart':
        this.view.banner('빨간 라인이 돌기 시작해요! 점프로 피하기', 'danger');
        this.sfx.alarm();
        break;
      case 'reverse':
        this.view.banner('방향 전환!', 'warn');
        this.sfx.reverse();
        break;
      case 'doubleBeam':
        this.view.banner('라인이 2개로!', 'danger');
        this.sfx.alarm();
        break;
      case 'phase':
        break;
      case 'gameOver':
        if (e.winnerId === MY_ID) {
          this.view.banner('우승! 끝까지 살아남았어요', 'info');
          this.sfx.win();
          this.finish(1, now, 1600);
        }
        break;
    }
  }

  private finish(rank: number, _now: number, delay: number): void {
    if (this.ending) return;
    this.ending = true;
    const me = this.world.player(MY_ID)!;
    const result: GameResult = {
      seed: this.seed,
      rank,
      total: this.world.players.length,
      won: rank === 1,
      survived: me.eliminatedAt ?? this.world.t,
      dodges: me.dodges,
      hits: me.hits,
      jumps: me.jumps,
    };
    setTimeout(() => {
      if (!this.destroyed) this.view.onEnd(result);
    }, delay);
  }

  private emitHud(): void {
    const me: PlayerState = this.world.player(MY_ID)!;
    const s: HudState = {
      lives: me.lives,
      maxLives: this.world.config.lives,
      time: me.alive ? this.world.t : (me.eliminatedAt ?? this.world.t),
      alive: this.world.aliveCount,
      total: this.world.players.length,
      safe: me.alive && me.safe,
    };
    const key = `${s.lives}|${Math.floor(s.time)}|${s.alive}|${s.safe}`;
    if (key === this.lastHud) return;
    this.lastHud = key;
    this.view.onHud(s);
  }
}
