# net/ — 멀티플레이 연동 자리 (2~3단계)

- `MatchClient` (Colyseus 클라이언트 래퍼): 랜덤 매칭 큐 입장/취소, 방 코드로 입장, 방장 시작
- 서버가 `{ seed, configVersion, startAt }` 을 내려주면 클라이언트는 `generateBoard(seed)` 로 판을 직접 만든다.
- 게임 중에는 `TapInput { t, cell }` 만 전송 → 서버가 `@tile-clash/shared` 의 `GameSession` / `replay()` 로 점수 확정.
- 메시지 타입은 `packages/shared/src/protocol.ts` 에 정의 (클라·서버 공용).
