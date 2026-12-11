# apps/server — Colyseus 서버 (멀티 단계에서 구현, 지금은 비어 있음)

예정
- 방(랜덤 매칭 / 친구 방)에서 `@tile-clash/shared` 의 `World` 를 서버 권위로 실행
- 클라이언트는 `PlayerInput { mx, mz, jump }` 만 전송, 서버는 위치 스냅샷을 브로드캐스트
- 인원이 모자라면 `BotBrain` 봇으로 채움
