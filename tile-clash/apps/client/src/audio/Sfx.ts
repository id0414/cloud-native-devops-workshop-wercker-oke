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

  jump(): void {
    this.tone(330, 0.14, 'triangle', 0.3, 0, 620);
  }

  dodge(): void {
    this.tone(1046, 0.08, 'sine', 0.18);
    this.tone(1568, 0.1, 'sine', 0.12, 0.05);
  }

  hit(): void {
    this.tone(180, 0.3, 'sawtooth', 0.3, 0, 70);
    this.tone(120, 0.3, 'square', 0.14, 0.02, 60);
  }

  eliminated(isMe: boolean): void {
    if (isMe) [0, -3, -7, -12].forEach((s, i) => this.tone(392 * Math.pow(2, s / 12), 0.22, 'triangle', 0.3, i * 0.12));
    else this.tone(260, 0.25, 'triangle', 0.18, 0, 130);
  }

  warn(): void {
    this.tone(880, 0.09, 'square', 0.12);
    this.tone(880, 0.09, 'square', 0.12, 0.16);
  }

  alarm(): void {
    for (let i = 0; i < 3; i++) this.tone(660, 0.12, 'sawtooth', 0.15, i * 0.18, 440);
  }

  reverse(): void {
    this.tone(500, 0.25, 'triangle', 0.22, 0, 250);
    this.tone(250, 0.25, 'triangle', 0.18, 0.12, 500);
  }

  count(final = false): void {
    this.tone(final ? 880 : 440, final ? 0.3 : 0.12, 'sine', 0.4);
  }

  win(): void {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(392 * Math.pow(2, s / 12), 0.25, 'triangle', 0.3, i * 0.1));
  }
}
