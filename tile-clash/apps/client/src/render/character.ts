import type { ColorStyle } from './colors';

export interface CharacterPose {
  x: number;
  /** 발 위치(화면 y) */
  y: number;
  /** 크기 단위(px) — 키 ≈ 1.4 * sc */
  sc: number;
  airborne: boolean;
  /** 달리기 애니메이션 위상 (0이면 서 있음) */
  run: number;
  alpha: number;
  style: ColorStyle;
  tag?: string;
  /** 피격 직후 붉게 */
  hurt: boolean;
}

/** 사람 모양 캐릭터 (코드로 그림, 오리지널 디자인) */
export function drawCharacter(ctx: CanvasRenderingContext2D, p: CharacterPose): void {
  const { x, y, sc, airborne, style } = p;
  const skin = '#ffd9b8';
  const pants = '#262a52';
  ctx.save();
  ctx.globalAlpha = p.alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const swing = p.run ? Math.sin(p.run) : 0;

  // 다리
  ctx.strokeStyle = pants;
  ctx.lineWidth = sc * 0.13;
  ctx.beginPath();
  if (airborne) {
    ctx.moveTo(x - sc * 0.07, y - sc * 0.62);
    ctx.lineTo(x - sc * 0.2, y - sc * 0.4);
    ctx.lineTo(x - sc * 0.1, y - sc * 0.18);
    ctx.moveTo(x + sc * 0.07, y - sc * 0.62);
    ctx.lineTo(x + sc * 0.22, y - sc * 0.44);
    ctx.lineTo(x + sc * 0.14, y - sc * 0.22);
  } else {
    ctx.moveTo(x - sc * 0.07, y - sc * 0.62);
    ctx.lineTo(x - sc * 0.09 + swing * sc * 0.1, y - sc * 0.05);
    ctx.moveTo(x + sc * 0.07, y - sc * 0.62);
    ctx.lineTo(x + sc * 0.09 - swing * sc * 0.1, y - sc * 0.05);
  }
  ctx.stroke();

  // 신발
  ctx.fillStyle = '#f2f4ff';
  const shoes: [number, number][] = airborne
    ? [
        [x - sc * 0.1, y - sc * 0.16],
        [x + sc * 0.14, y - sc * 0.2],
      ]
    : [
        [x - sc * 0.09 + swing * sc * 0.1, y - sc * 0.03],
        [x + sc * 0.09 - swing * sc * 0.1, y - sc * 0.03],
      ];
  for (const [sx, sy] of shoes) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, sc * 0.08, sc * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 몸통
  const shirt = p.hurt ? '#ff5a6e' : style.fill;
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.roundRect(x - sc * 0.17, y - sc * 1.02, sc * 0.34, sc * 0.45, [sc * 0.12, sc * 0.12, sc * 0.06, sc * 0.06]);
  ctx.fill();

  // 팔
  ctx.strokeStyle = shirt;
  ctx.lineWidth = sc * 0.1;
  ctx.beginPath();
  let hands: [number, number][];
  if (airborne) {
    ctx.moveTo(x - sc * 0.15, y - sc * 0.95);
    ctx.lineTo(x - sc * 0.32, y - sc * 1.2);
    ctx.lineTo(x - sc * 0.3, y - sc * 1.38);
    ctx.moveTo(x + sc * 0.15, y - sc * 0.95);
    ctx.lineTo(x + sc * 0.32, y - sc * 1.2);
    ctx.lineTo(x + sc * 0.3, y - sc * 1.38);
    hands = [
      [x - sc * 0.3, y - sc * 1.4],
      [x + sc * 0.3, y - sc * 1.4],
    ];
  } else {
    const a = swing * sc * 0.08;
    ctx.moveTo(x - sc * 0.16, y - sc * 0.95);
    ctx.lineTo(x - sc * 0.25 - a, y - sc * 0.7);
    ctx.moveTo(x + sc * 0.16, y - sc * 0.95);
    ctx.lineTo(x + sc * 0.25 + a, y - sc * 0.7);
    hands = [
      [x - sc * 0.25 - a, y - sc * 0.66],
      [x + sc * 0.25 + a, y - sc * 0.66],
    ];
  }
  ctx.stroke();
  ctx.fillStyle = skin;
  for (const [hx, hy] of hands) {
    ctx.beginPath();
    ctx.arc(hx, hy, sc * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // 머리
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(x, y - sc * 1.2, sc * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = style.dark;
  ctx.beginPath();
  ctx.arc(x, y - sc * 1.24, sc * 0.175, Math.PI * 1.05, Math.PI * 1.95);
  ctx.lineTo(x + sc * 0.17, y - sc * 1.2);
  ctx.quadraticCurveTo(x, y - sc * 1.32, x - sc * 0.17, y - sc * 1.2);
  ctx.fill();

  // 얼굴
  ctx.fillStyle = '#2a2440';
  ctx.beginPath();
  ctx.arc(x - sc * 0.06, y - sc * 1.18, sc * 0.022, 0, Math.PI * 2);
  ctx.arc(x + sc * 0.06, y - sc * 1.18, sc * 0.022, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2a2440';
  ctx.lineWidth = Math.max(1, sc * 0.018);
  ctx.beginPath();
  if (p.hurt) ctx.arc(x, y - sc * 1.08, sc * 0.04, 1.15 * Math.PI, 1.85 * Math.PI);
  else ctx.arc(x, y - sc * 1.12, sc * 0.05, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // 이름표
  if (p.tag) {
    const fs = Math.round(Math.max(11, sc * 0.2));
    ctx.font = `800 ${fs}px -apple-system, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(p.tag).width + 12;
    const ty = y - sc * 1.62;
    ctx.fillStyle = style.fill;
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, ty - fs * 0.75, tw, fs * 1.5, fs * 0.75);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(p.tag, x, ty);
  }
  ctx.restore();
}
