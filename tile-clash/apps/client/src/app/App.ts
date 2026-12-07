import { generateBoard, randomSeedString, type ColorId } from '@tile-clash/shared';
import { Sfx } from '../audio/Sfx';
import { GameController, type GameResult, type HudState } from '../game/GameController';
import { TILE_STYLES, makeSwatch } from '../render/palette';
import type { Platform } from '../platform';
import { storage } from '../util/storage';
import { normalizeSeed, seedFromUrl, seedUrl, writeSeedToUrl } from '../util/url';
import { h } from './dom';

const GAME_NAME = '타일 클래시';

/**
 * 화면 전환: title → game → result.
 * (2~3단계에서 matching(상대 찾는 중…), room(친구 대기방) 화면이 추가될 자리)
 */
export class App {
  private readonly root: HTMLElement;
  private readonly sfx: Sfx;
  private controller: GameController | null = null;
  private seed = '';

  constructor(root: HTMLElement, private readonly platform: Platform) {
    this.root = root;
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
    const best = storage.getNumber('best');
    const input = h('input', {
      type: 'text',
      placeholder: '시드 (비우면 랜덤)',
      maxLength: 24,
      autocomplete: 'off',
      autocapitalize: 'characters',
      spellcheck: false,
      value: prefillSeed,
    }) as HTMLInputElement;

    const start = () => {
      this.sfx.unlock();
      const seed = normalizeSeed(input.value) || randomSeedString();
      this.startGame(seed);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && start());

    const dots = (['blue', 'green', 'yellow', 'purple'] as ColorId[])
      .map((c) => `<span class="dot" style="background:${TILE_STYLES[c].fill}"></span>`)
      .join('');

    this.root.append(
      h('div', { className: 'screen' }, [
        this.muteButton(),
        h('div', { className: 'menu' }, [
          h('div', { className: 'logo', innerHTML: `${dots}<br>${GAME_NAME}` }),
          h('div', { className: 'subtitle', textContent: '지정된 색만 빠르게! 빨간 타일은 피해요' }),
          h('div', {
            className: 'rules',
            innerHTML:
              '• 화면 위에 표시된 <b>목표 색</b> 타일을 탭하면 점수<br>' +
              '• <b style="color:#ff3b4f">빨간 ✕</b> 타일은 큰 감점, 다른 색은 작은 감점<br>' +
              '• 연속으로 맞히면 콤보 보너스, 빨리 누르면 추가 점수<br>' +
              '• 레벨마다 목표 색이 바뀌고 점점 빨라져요 (45초)',
          }),
          h('div', { className: 'field' }, [input]),
          h('button', { className: 'primary', textContent: '혼자 연습하기', onclick: start }),
          h('div', { className: 'row' }, [
            h('button', { textContent: '랜덤 매칭', disabled: true, title: '2단계에서 추가' }),
            h('button', { textContent: '친구 초대', disabled: true, title: '3단계에서 추가' }),
          ]),
          h('div', { className: 'best', textContent: best > 0 ? `최고 점수 ${best.toLocaleString()}` : '대전 모드는 곧 열려요' }),
        ]),
      ]),
    );
  }

  // ---------------- 게임 ----------------
  private startGame(seed: string): void {
    this.clear();
    this.seed = seed;
    writeSeedToUrl(seed);
    const board = generateBoard(seed);

    const score = h('div', { className: 'score', textContent: '0' });
    const combo = h('div', { className: 'combo' });
    const time = h('div', { className: 'time' });
    const level = h('div', { className: 'level' });
    const swatch = h('div', { className: 'target-swatch' });
    const targetLabel = h('span');
    const timeFill = h('div');
    const stage = h('div', { className: 'stage' });
    const overlay = h('div', { className: 'overlay' });
    stage.append(overlay);

    this.root.append(
      h('div', { className: 'screen' }, [
        h('div', { className: 'hud' }, [
          h('div', {}, [score, combo]),
          h('div', { className: 'right' }, [time, level]),
        ]),
        h('div', { className: 'target-bar' }, [swatch, targetLabel]),
        h('div', { className: 'time-bar' }, [timeFill]),
        stage,
      ]),
    );

    // 바뀐 값만 DOM 에 반영
    let last = { score: -1, combo: -1, sec: -1, level: -1, target: '' as string, prog: -1 };
    const onHud = (s: HudState) => {
      if (s.score !== last.score) score.textContent = s.score.toLocaleString();
      if (s.combo !== last.combo) combo.textContent = s.combo >= 2 ? `${s.combo} 콤보` : '';
      const sec = Math.ceil(s.timeLeftMs / 1000);
      if (sec !== last.sec) {
        time.textContent = `${sec}`;
        time.style.color = sec <= 5 ? '#ff6b7a' : '';
      }
      if (s.phase.level !== last.level) level.textContent = `LEVEL ${s.phase.level}`;
      if (s.phase.target !== last.target) {
        swatch.replaceChildren(makeSwatch(s.phase.target));
        targetLabel.textContent = `${TILE_STYLES[s.phase.target].label}만 탭!`;
        targetLabel.style.color = TILE_STYLES[s.phase.target].fill;
      }
      const prog = Math.round(s.progress * 500);
      if (prog !== last.prog) timeFill.style.transform = `scaleX(${1 - s.progress})`;
      last = { score: s.score, combo: s.combo, sec, level: s.phase.level, target: s.phase.target, prog };
    };

    this.controller = new GameController(
      board,
      { stage, overlay, onHud, onEnd: (r) => this.showResult(r) },
      this.sfx,
      this.platform,
    );
    this.controller.start();
  }

  // ---------------- 결과 ----------------
  private showResult({ summary }: GameResult): void {
    this.clear();
    const prevBest = storage.getNumber('best');
    const isBest = summary.score > prevBest;
    if (isBest) storage.set('best', String(summary.score));

    const shareMsg = h('div', { className: 'best' });
    const share = async () => {
      const r = await this.platform.share({
        title: GAME_NAME,
        text: `${GAME_NAME}에서 ${summary.score.toLocaleString()}점! 같은 판(시드 ${this.seed})으로 도전해 봐`,
        url: seedUrl(this.seed),
      });
      shareMsg.textContent = r === 'copied' ? '링크를 복사했어요' : r === 'failed' ? '공유하지 못했어요' : '';
    };

    const stat = (v: string, k: string) => h('div', { className: 'stat' }, [h('div', { className: 'v', textContent: v }), h('div', { className: 'k', textContent: k })]);

    this.root.append(
      h('div', { className: 'screen' }, [
        h('div', { className: 'menu' }, [
          h('div', { className: 'result-rank', textContent: '이번 판 점수' }),
          h('div', { className: 'result-score', textContent: summary.score.toLocaleString() }),
          h('div', { className: 'result-new', textContent: isBest ? 'NEW BEST!' : prevBest ? `최고 ${prevBest.toLocaleString()}` : '' }),
          h('div', { className: 'stats' }, [
            stat(`${summary.hits}/${summary.targetsTotal}`, '적중'),
            stat(`${summary.maxCombo}`, '최대 콤보'),
            stat(`${Math.round(summary.accuracy * 100)}%`, '정확도'),
            stat(`${summary.misses}`, '놓침'),
            stat(`${summary.decoyTaps}`, '다른 색'),
            stat(`${summary.forbiddenTaps}`, '빨강'),
          ]),
          h('div', { className: 'seed-line', innerHTML: `시드 <code>${this.seed}</code> · 같은 시드 = 같은 판` }),
          h('button', {
            className: 'primary',
            textContent: '같은 판 다시',
            onclick: () => {
              this.sfx.unlock();
              this.startGame(this.seed);
            },
          }),
          h('div', { className: 'row' }, [
            h('button', {
              textContent: '새 판',
              onclick: () => {
                this.sfx.unlock();
                this.startGame(randomSeedString());
              },
            }),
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
