/**
 * 클라이언트 ↔ 서버(Colyseus) 메시지 초안. 2단계에서 서버 구현과 함께 확정한다.
 *
 * 원칙
 * - 판 자체는 보내지 않는다: 서버는 seed 만 배포하고 각자 generateBoard(seed) 로 만든다.
 * - 게임 중 클라이언트 → 서버는 탭 입력만. 점수는 서버가 GameSession 으로 재계산해 확정한다.
 * - 돈/포인트 베팅·정산 관련 필드는 절대 추가하지 않는다 (사행성 정책).
 */
import type { TapInput } from './session';

export const PROTOCOL_VERSION = 1;

export type RoomMode = 'random' | 'friend';

export interface MatchSettings {
  mode: RoomMode;
  minPlayers: number;
  maxPlayers: number;
  /** 랜덤 매칭에서 이 시간 안에 인원이 안 차면 봇 투입 */
  botFillAfterMs: number;
}

export const DEFAULT_MATCH_SETTINGS: Record<RoomMode, MatchSettings> = {
  random: { mode: 'random', minPlayers: 2, maxPlayers: 2, botFillAfterMs: 12000 },
  friend: { mode: 'friend', minPlayers: 2, maxPlayers: 4, botFillAfterMs: 0 },
};

/** 서버 → 클라: 게임 시작 */
export interface StartMessage {
  seed: string;
  configVersion: number;
  /** 서버 시각 기준 t=0 (카운트다운 끝) */
  startAt: number;
}

/** 클라 → 서버: 탭 (배치 전송 가능) */
export interface TapMessage {
  taps: TapInput[];
}

/** 서버 → 클라: 실시간 점수판 */
export interface ScoreboardEntry {
  playerId: string;
  nickname: string;
  isBot: boolean;
  score: number;
  combo: number;
}

/** 정해진 리액션만 허용 (자유 채팅 없음) */
export const REACTIONS = ['👍', '😮', '😂', '🔥', 'GG'] as const;
export type Reaction = (typeof REACTIONS)[number];
