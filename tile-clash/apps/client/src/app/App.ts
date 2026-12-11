import { randomSeedString } from '@tile-clash/shared';
import { Sfx } from '../audio/Sfx';
import { GameController, type GameResult, type HudState } from '../game/GameController';
import { drawCharacter } from '../render/character';
import { PLAYER_STYLES } from '../render/colors';
import type { Platform } from '../platform';
import { storage } from '../util/storage';
import { normalizeSeed, seedFromUrl, seedUrl, writeSeedToUrl } from '../util/url';
import { h } from './dom';

const GAME_NAME = '타일 클래시';

/** 화면 전환: title → game → result (멀티 단계에서 매칭/대기방 화면이 추가될 자리) */
export class App {
  private readonly sfx: Sfx;
  private controller: GameController | null = null;
  private seed = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly platform: Platform,
  ) {
    this.sfx = new Sfx(storage.get('muted') === '1');
    this.showTitle(seedFromUrl());
  }

  private clear(): void {
    this.controller?.destroy();
    this.controller = null;
    this.root.innerHTML = '';
  }

  // ---------------- 타이틀 ----------------
  private showTitle(prefillSeed = ''): void {
    this.clear();
    const best = storage.getNumber('bestTime');
    const wins = storage.getNumber('wins');
    const input = h('input', {
      type: 'text',
      placeholder: '연습 시드 (비우면 랜덤)',
      maxLength: 24,
      autocomplete: 'off',
      spellcheck: false,
      value: prefillSeed,
    }) as HTMLInputElement;

    const start = () => {
      this.sfx.unlock();
      this.startGame(normalizeSeed(input.value) || randomSeedString());
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && start());

    this.root.append(
      h('div', { className: 'screen' }, [
        this.muteButton(),
        h('div', { className: 'menu' }, [
          this.logoArt(),
          h('div', { className: 'logo', textContent: GAME_NAME }),
          h('div', { className: 'subtitle', textContent: '빨간 라인을 점프로 피해 끝까지 살아남기!' }),
          h('div', {
            className: 'rules',
            innerHTML:
              '• <b style="color:#3d8bff">내 색(파랑)</b> 판 위에 있으면 안전<br>' +
              '• <b style="color:#ff2d4b">빨간 라인</b>은 <b>점프</b>로 피하기 · 목숨 3개<br>' +
              '• 안전판은 계속 옮겨 다니고 점점 줄어서 마지막엔 1개<br>' +
              '• 다른 캐릭터와는 부딪혀요 · 마지막까지 남으면 우승',
          }),
          h('button', { className: 'primary', textContent: '혼자 하기 (봇 3명)', onclick: start }),
          h('div', { className: 'field' }, [input]),
          h('div', {
            className: 'best',
            textContent: best > 0 ? `최장 생존 ${best.toFixed(1)}초 · 우승 ${wins}회` : '조작: 왼쪽 아래 이동 · 오른쪽 점프',
          }),
        ]),
      ]),
    );
  }

  private logoArt(): HTMLCanvasElement {
    const w = 220;
    const hgt = 130;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const c = document.createElement('canvas');
    c.width = w * dpr;
    c.height = hgt * dpr;
    c.style.width = `${w}px`;
    c.style.height = `${hgt}px`;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    // 바닥 픽셀 라인
    ctx.save();
    ctx.fillStyle = '#ff2d4b';
    ctx.shadowColor = 'rgba(255,45,75,0.9)';
    ctx.shadowBlur = 10;
    for (let i = 0; i < 11; i++) ctx.fillRect(10 + i * 19, 116 - i * 2.2, 14, 6);
    ctx.restore();
    drawCharacter(ctx, { x: 70, y: 108, sc: 52, airborne: false, run: 0.8, alpha: 1, style: PLAYER_STYLES.green, hurt: false });
    drawCharacter(ctx, { x: 150, y: 86, sc: 56, airborne: true, run: 0, alpha: 1, style: PLAYER_STYLES.blue, hurt: false });
    return c;
  }

  // ---------------- 게임 ----------------
  private startGame(seed: string): void {
    this.clear();
    this.seed = seed;
    writeSeedToUrl(seed);

    const lives = h('div', { className: 'lives' });
    const time = h('div', { className: 'time' });
    const alive = h('div', { className: 'alive' });
    const safe = h('div', { className: 'safe-chip' });
    const stage = h('div', { className: 'stage' });
    const overlay = h('div', { className: 'overlay' });
    const bannerEl = h('div', { className: 'banner hidden' });
    stage.append(overlay, bannerEl);

    this.root.append(
      h('div', { className: 'screen' }, [
        h('div', { className: 'hud' }, [h('div', {}, [lives, safe]), h('div', { className: 'right' }, [time, alive])]),
        stage,
      ]),
    );

    let bannerTimer = 0;
    const banner = (text: string, tone: 'info' | 'warn' | 'danger' = 'info') => {
      bannerEl.textContent = text;
      bannerEl.className = `banner ${tone} pop`;
      clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => bannerEl.classList.add('hidden'), 1800);
    };

    const onHud = (s: HudState) => {
      lives.innerHTML = Array.from({ length: s.maxLives }, (_, i) => `<span class="heart ${i < s.lives ? '' : 'off'}">♥</span>`).join('');
      time.textContent = `${s.time.toFixed(0)}초`;
      alive.textContent = `생존 ${s.alive}/${s.total}`;
      safe.textContent = s.safe ? '안전판 위 · 안전' : '';
    };

    this.controller = new GameController(seed, { stage, overlay, banner, onHud, onEnd: (r) => this.showResult(r) }, this.sfx, this.platform);
    this.controller.start();
  }

  // ---------------- 결과 ----------------
  private showResult(r: GameResult): void {
    this.clear();
    const prevBest = storage.getNumber('bestTime');
    const isBest = r.survived > prevBest;
    if (isBest) storage.set('bestTime', r.survived.toFixed(2));
    if (r.won) storage.set('wins', String(storage.getNumber('wins') + 1));

    const shareMsg = h('div', { className: 'best' });
    const share = async () => {
      const res = await this.platform.share({
        title: GAME_NAME,
        text: `${GAME_NAME}에서 ${r.survived.toFixed(1)}초 버티고 ${r.rank}등! 같은 판으로 도전해 봐`,
        url: seedUrl(this.seed),
      });
      shareMsg.textContent = res === 'copied' ? '링크를 복사했어요' : res === 'failed' ? '공유하지 못했어요' : '';
    };
    const stat = (v: string, k: string) =>
      h('div', { className: 'stat' }, [h('div', { className: 'v', textContent: v }), h('div', { className: 'k', textContent: k })]);
    const again = (seed: string) => () => {
      this.sfx.unlock();
      this.startGame(seed);
    };

    this.root.append(
      h('div', { className: 'screen' }, [
        h('div', { className: 'menu' }, [
          h('div', { className: 'result-rank', textContent: r.won ? '우승!' : `${r.total}명 중` }),
          h('div', { className: 'result-score', textContent: r.won ? '1등' : `${r.rank}등` }),
          h('div', { className: 'result-new', textContent: isBest ? '최장 생존 기록!' : prevBest ? `최장 ${prevBest.toFixed(1)}초` : '' }),
          h('div', { className: 'stats' }, [stat(`${r.survived.toFixed(1)}초`, '생존 시간'), stat(`${r.dodges}`, '점프 회피'), stat(`${r.hits}`, '맞은 횟수')]),
          h('div', { className: 'seed-line', innerHTML: `시드 <code>${this.seed}</code> · 같은 시드 = 같은 판` }),
          h('button', { className: 'primary', textContent: '같은 판 다시', onclick: again(this.seed) }),
          h('div', { className: 'row' }, [
            h('button', { textContent: '새 판', onclick: () => again(randomSeedString())() }),
            h('button', { textContent: '공유', onclick: share }),
          ]),
          h('button', { className: 'ghost', textContent: '처음으로', onclick: () => this.showTitle(this.seed) }),
          shareMsg,
        ]),
      ]),
    );
  }

  private muteButton(): HTMLElement {
    const btn = h('button', { className: 'icon-btn' }) as HTMLButtonElement;
    const render = () => (btn.textContent = this.sfx.muted ? '🔇 소리 꺼짐' : '🔊 소리 켜짐');
    btn.onclick = () => {
      this.sfx.unlock();
      this.sfx.muted = !this.sfx.muted;
      storage.set('muted', this.sfx.muted ? '1' : '0');
      render();
    };
    render();
    return btn;
  }
}
