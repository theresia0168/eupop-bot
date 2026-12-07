/* 배포판: 이벤트 카드 진열·고르기 기능 없음 — 이벤트 단계는 실물 진열을 보고 직접 답한다 */
["event.roll", "event.e1", "event.e2", "event.e3", "event.oppRev", "event.ownRev", "event.warOpp", "event.pickOpp", "event.pickOwn", "event.bpDelta", "event.coinA", "event.coinB", "event.coinC", "event.isOpp", "event.resA", "event.resB", "event.side", "event.evMil", "unpicked.q", "round.a0", "human.eBots"].forEach(k => { delete BJ[k]; delete STEP_APPLY[k]; });
delete STEP_APPLY["round.deck"];
BJ["round.adv"] = () => ({ why: "이벤트 덱에 카드가 남았는지 실물 덱을 보고 고르세요. 덱이 바닥났으면 시대가 끝납니다." });
