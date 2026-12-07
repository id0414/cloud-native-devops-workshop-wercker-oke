/**
 * 효과음 — 전부 WebAudio 로 합성(오리지널, 음원 파일 0개).
 * 앱 전환/전화 수신(visibilitychange) 시 suspend, 복귀 시 resume.
 * (앱인토스 오디오 포커스 이벤트는 platform 어댑터에서 pause()/resume() 을 호출해 연결)
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private _muted: boolean;
  private focusLost = false;

  constructor(muted = false) {
    this._muted = muted;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
      else this.resume();
    });
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(v: boolean) {
    this._muted = v;
    if (this.master) this.master.gain.value = v ? 0 : 0.5;
  }

  /** 사용자 제스처(버튼 탭) 안에서 호출해야 iOS 에서 소리가 난다 */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this._muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.focusLost) void this.ctx.resume();
  }

  pause(): void {
    this.focusLost = true;
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    this.focusLost = false;
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void {
    if (!this.ctx || !this.master || this._muted || this.focusLost) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** 콤보가 오를수록 음이 올라가는 펜타토닉 */
  hit(combo: number): void {
    const scale = [0, 2, 4, 7, 9];
    const step = Math.min(combo - 1, 14);
    const semis = scale[step % 5] + 12 * Math.floor(step / 5);
    const f = 523.25 * Math.pow(2, semis / 12);
    this.tone(f, 0.12, 'triangle', 0.5);
    this.tone(f * 2, 0.06, 'sine', 0.15);
  }

  decoy(): void {
    this.tone(220, 0.14, 'square', 0.18, 0, 160);
  }

  forbidden(): void {
    this.tone(180, 0.28, 'sawtooth', 0.28, 0, 70);
    this.tone(120, 0.28, 'square', 0.12, 0.02, 60);
  }

  miss(): void {
    this.tone(330, 0.05, 'sine', 0.08);
  }

  count(final = false): void {
    this.tone(final ? 880 : 440, final ? 0.3 : 0.12, 'sine', 0.4);
  }

  levelUp(): void {
    [0, 4, 7, 12].forEach((s, i) => this.tone(392 * Math.pow(2, s / 12), 0.12, 'triangle', 0.35, i * 0.06));
  }

  end(): void {
    [0, 7, 12, 16].forEach((s, i) => this.tone(261.63 * Math.pow(2, s / 12), 0.5, 'triangle', 0.3, i * 0.09));
  }
}
