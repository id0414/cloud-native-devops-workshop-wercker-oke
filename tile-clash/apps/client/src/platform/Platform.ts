/**
 * 플랫폼 어댑터 인터페이스.
 * 지금은 일반 모바일 브라우저(web.ts)만 구현. 4단계에서 앱인토스 SDK 구현(toss.ts)을 추가하고
 * platform/index.ts 에서 환경에 따라 골라 쓴다. 게임 코드는 이 인터페이스에만 의존한다.
 */
export interface SharePayload {
  title: string;
  text: string;
  url?: string;
}

export type HapticKind = 'light' | 'error';

export interface Platform {
  readonly name: 'web' | 'toss';
  /** 플레이어 식별자 (앱인토스: 게임 로그인 유저 hash 로 교체 예정) */
  getPlayerId(): Promise<string>;
  /** 공유 (앱인토스: share SDK) — 성공/복사 여부를 사용자에게 알릴 문구 반환 */
  share(payload: SharePayload): Promise<'shared' | 'copied' | 'failed'>;
  haptic(kind: HapticKind): void;
  /** 포커스 상실/복귀 콜백 등록 (전화, 앱 전환). 해제 함수를 반환 */
  onFocusChange(cb: (focused: boolean) => void): () => void;
  /** 서버 시간 (일일 보상 등). 지금은 로컬 시간 */
  now(): Promise<number>;
}
