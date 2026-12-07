# apps/server — Colyseus 서버 (2단계에서 구현)

예정 구성
- `src/rooms/MatchRoom.ts` — 랜덤 매칭(1:1, 12초 후 봇 대체) / 친구 방(2~4명, 방 코드, 방장 시작)을 설정값으로 공용 처리
- `src/bot.ts` — 같은 판을 보고 반응 지연·실수율로 탭을 만들어 내는 "연습 상대" 봇
- 판정: `@tile-clash/shared` 의 `GameSession` 으로 받은 탭을 시간순 재생 → 서버 기준 점수 확정
