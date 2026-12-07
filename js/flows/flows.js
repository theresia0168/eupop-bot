/* ==========================================================================
   봇 플로우차트 — 히트 게임즈 「1인&봇 게임 규칙」 v1.0 7–16쪽
   각 차트는 노드 그래프입니다. 노드 종류:
     q     예/아니오 질문 (auto 함수가 true/false를 돌려주면 상태판 기준으로 자동 응답)
     do    지시 확인
     dice  주사위 굴림 분기
     num   숫자 입력
     pick  하나 고르기 (대상 선택 등)
     bots  여러 봇 고르기
     draw  봇 카드 뽑기
     action 카드 행동 실행(기본 차례 구조 전용)
     jump  다른 차트로 이동(그 차트의 결과가 곧 이 차트의 결과)
     call  다른 차트를 처리한 뒤 next로 돌아옴
     callEach 고른 봇마다 같은 차트를 차례로 처리
     end   차트 종료 (done=행동 효과 적용, none=적용 안 됨, restart=기본 차례 구조 재시작, win/lose=전투 결과)
   fx 함수는 변경 장부에 올릴 항목 배열을 돌려줍니다. 장부는 차례가 끝날 때 한꺼번에 적용됩니다.
   ========================================================================== */
const CHARTS = {};
function chart(id, title, page, entry, nodes) { CHARTS[id] = { id, title, page, entry, nodes }; }
const Q = (text, yes, no, o = {}) => ({ t: "q", text, yes, no, ...o });
const DO = (text, next, o = {}) => ({ t: "do", text, next, ...o });
const DICE = (text, branches, o = {}) => ({ t: "dice", text, branches, ...o });
const NUM = (text, next, o = {}) => ({ t: "num", text, next, ...o });
const PICK = (text, options, next, o = {}) => ({ t: "pick", text, options, next, ...o });
const BOTS = (text, next, o = {}) => ({ t: "bots", text, next, ...o });
const JUMP = (chartId, o = {}) => ({ t: "jump", chart: chartId, ...o });
const CALL = (chartId, next, o = {}) => ({ t: "call", chart: chartId, next, ...o });
const SRC = (src, node) => ({ ...node, src });
const EACH = (chartId, list, next, o = {}) => ({ t: "callEach", chart: chartId, list, next, ...o });
const END = (r, o = {}) => ({ t: "end", r, ...o });
/* 대상 지정 차트 자동 굴림 노드 (app_target.js) — 결과는 store 플래그에 저장, special: 습격·이단 숙청, none: 유효한 대상 없음 */
const TARGET = (kind, next, o = {}) => { const n = { t: "target", kind, next, ...o }; n.text = x => tgtPromptText(n, x); return n; };

const fx = {
  spend: (v, who) => ({ k: "bp", op: "spend", v, who }),
  gain: (v, who) => ({ k: "bp", op: "gain", v, who }),
  lose: (v, who) => ({ k: "bp", op: "lose", v, who }),
  add: (k, v, who) => ({ k, op: "add", v, who }),
  set: (k, v, who) => ({ k, op: "set", v, who }),
  game: (k, v) => ({ k, op: "set", v, game: true }),
  /* 교황청 추기경 트랙 (v76, app_curia.js): op = add | rm | death | rome | set */
  cu: (op, v) => ({ k: "curia", op, v, game: true }),
  flag: (k, v) => ({ flag: k, v }),
  /* 위신: 플레이어 국가 키("bot:France", "human:0")마다 g.pres 에 기록 */
  pres: (id, v) => ({ k: "pres", op: "add", v: [id, v], game: true })
};

/* 전투 첫 승리: 활성 봇이 자기 차례의 첫 전투에서 이기면 봇 파워 1 (1인&봇 규칙서 5쪽) */
/* 전투 첫 승리 질문: 봇 차례(활성 플레이어)일 때만 묻고, 이번 차례에 앱에서 이미 이긴 전투가 있으면 자동으로 '아니오' */
const FIRST_WIN = (next) => Q(x => `이번이 ${x.botName(x.turnBot)} 차례의 첫 전투 승리인가?`, next, next, {
  skip: x => !x.isTurnBot, skipTo: next,
  auto: x => !!x.f.wonBattle ? false : true,
  yesFx: x => [fx.gain(1, x.turnBot), fx.flag("wonBattle", true)],
  noFx: () => [fx.flag("wonBattle", true)],
  hint: x => x.f.wonBattle
    ? "앱 기록상 이번 차례에 이미 이긴 전투가 있어 봇 파워를 받지 않습니다."
    : "봇이 활성 플레이어일 때 자기 차례의 첫 전투에서 이기면 봇 파워 1을 얻습니다(1인&봇 규칙서 5쪽). 앱에서 처리한 승리는 아직 없습니다. 이번 차례에 앱 밖에서 먼저 이긴 전투가 있었다면 아니오를 고르세요."
});
const isOpponentBot = (x) => x.f.target && x.f.target.type === "bot";
const targetBotList = (x) => isOpponentBot(x) ? [x.f.target.nation] : [];

/* 공통 대상 선택지 */
/* 전쟁 관계 (플레이어 국가끼리): g.wars = [["bot:France", "human:0"], ...] */
const botId = n => "bot:" + n;
const optRole = o => !o ? null : o.type === "bot" ? botId(o.nation) : o.type === "human" ? o.v : null;
const warKey = (a, b) => [a, b].sort().join("|");
const hasWar = (g, a, b) => !!a && !!b && (g.wars || []).some(w => warKey(w[0], w[1]) === warKey(a, b));
const warsOf = (g, id) => !id ? [] : (g.wars || []).filter(w => w[0] === id || w[1] === id).map(w => w[0] === id ? w[1] : w[0]);
const roleName = (x, id) => !id ? "?" : id === "npr" ? "비플레이어 국가" : id.startsWith("bot:") ? x.botName(id.slice(4)) : id.startsWith("human:") ? (x.humans[+id.slice(6)] || "인간 플레이어") : id;
fx.war = (a, b) => ({ k: "war", op: "add", v: [a, b], game: true });
fx.humanPass = (i, v) => ({ k: "humanPass", op: "set", v: [i, v], game: true });
fx.warEnd = (a, b) => ({ k: "war", op: "end", v: [a, b], game: true });
const warStart = (x, a, b) => (a && b && a !== "npr" && b !== "npr" && a !== b && !hasWar(x.g, a, b)) ? [fx.war(a, b)] : [];
const warEnd = (x, a, b) => (a && b && hasWar(x.g, a, b)) ? [fx.warEnd(a, b)] : [];
/* 휴전 (규칙서 30쪽 10.4, 9쪽 3페이즈 A): 평화 처리(3페이즈 D)에서 놓고, 3페이즈 A단계에 모두 제거. at = 놓은 라운드(표시용) */
const roundIdx = g => (g.age || 1) * 10 + (g.round || 1);
const hasTruce = (g, a, b) => !!a && !!b && (g.truces || []).some(t => warKey(t.v[0], t.v[1]) === warKey(a, b));
const trucesOf = (g, id) => !id ? [] : (g.truces || []).filter(t => t.v[0] === id || t.v[1] === id).map(t => t.v[0] === id ? t.v[1] : t.v[0]);
fx.truce = (a, b, at) => ({ k: "truce", op: "add", v: [a, b], at, game: true });
fx.truceEnd = (a, b) => ({ k: "truce", op: "end", v: [a, b], game: true });
const truceStart = (x, a, b) => (a && b && a !== "npr" && b !== "npr" && a !== b && !hasTruce(x.g, a, b)) ? [fx.truce(a, b, roundIdx(x.g))] : [];
function opponentOptions(x, extra = [], o2 = {}) {
  const me = x.actor ? botId(x.actor) : x.humanId;
  const dead = !o2.peace && !!(x.p && x.p.enemyEmpty);
  const tag = o => {
    if (me && hasWar(x.g, me, optRole(o))) { if (dead) o.sub = `${o.sub} · 전쟁 중(적 지방 없음)`; else { o.war = true; o.sub = `${o.sub} · 전쟁 중`; } }
    if (me && hasTruce(x.g, me, optRole(o))) { o.truce = true; o.sub = `${o.sub} · 휴전 중`; }
    return o;
  };
  const opts = [];
  x.humans.forEach((h, i) => opts.push(tag({ v: "human:" + i, type: "human", label: h, sub: "인간 플레이어" })));
  x.bots.filter(b => b.nation !== x.actor).forEach(b => opts.push(tag({ v: "bot:" + b.nation, type: "bot", nation: b.nation, label: x.botName(b.nation), sub: "봇" })));
  return opts.concat(extra);
}
const NPR_OPT = { v: "npr", type: "npr", label: "비플레이어 국가(NPR)" };
/* 플로우차트 주석: 최대 군대 허용량(8쪽 주석 2, 10쪽 주석 5), 전력(10쪽 주석 2) */
const MAC_HINT = x => "최대 군대 허용량에 따라 전투에 쓸 수 있는 유닛 수를 맞춥니다(1인&봇 규칙서 5쪽): 수도와 봇 도시로 끊김 없이 지상 연결된 지역은 무제한, 아니면 그 지역 군사 허용량 + 3(지상 연결이 끊긴 곳을 해상 수송로가 이어 주면 최소 9). 넘는 유닛은 눕혀 전투에 참여하지 않고, 허용량이 늘면 다시 세웁니다." + hreMacNote(x);
const STRENGTH_HINT = "전력: NPR은 규칙서 36쪽, 플레이어 국가는 배치한 유닛 수 + 가용 인력.";
const DEF_PLACE_HINT = x => "방어 행동에서는 필요하면 봇 군대를 자신의 국가 영토 안으로 순간 이동시킬 수 있습니다(1인&봇 규칙서 5쪽). " + MAC_HINT(x);

/* ---------------------------------------------------------------- 기본 차례 구조 (7쪽) */
/* v69: 보드 상태가 있으면 공성 가능·지도의 군대를 보드로 판단한다(‘공성 가능’ 표시는 전투로 군대가 전멸해도 남아 있을 수 있음).
   보드로 확실히 판단하지 못하면(대상 NPR을 모름 등) 묻는다. 보드 상태가 없으면 봇 상태의 표시를 쓴다. */
const byBoard = (chartId, nodeId, fb) => x => {
  if (typeof bHasData === "function" && bHasData() && typeof boardJudge === "function") { const j = boardJudge(chartId, nodeId, x); return j && typeof j.v === "boolean" ? j.v : undefined; }
  return fb(x);
};
chart("turn", "기본 차례 구조", 7, "q1", {
  /* 마지막 차례(규칙서 8쪽 행동 페이즈 종료 조건): 자유 행동 1번 → 이벤트를 안 했다면 이벤트 차례 1번 */
  q1: Q("남은 봇 파워가 0이거나, 이 라운드에 더 이상 차례를 진행할 수 없는가?", "evq", "atk", {
    auto: x => {
      if (x.p.bpLeft <= 0) return true;
      if (!x.g.lastTurn) return false;
      const s = finalStatus(x.g, botId(x.actor));
      return s === "event" ? true : s === "free" ? false : undefined;
    },
    hint: x => !x.g.lastTurn ? "" : finalStatus(x.g, botId(x.actor)) === "event"
      ? "마지막 차례: 행동 차례를 이미 썼고 이벤트를 아직 하지 않았으므로, 이번에는 이벤트 행동만 합니다(규칙서 8쪽 행동 페이즈 종료 조건)."
      : "마지막 차례: 패스 보상이 모두 나갔으므로 이번이 이 봇의 마지막 행동입니다. 이 차례 뒤에도 이벤트를 하지 않았다면 이벤트 차례가 1번 더 남습니다(규칙서 8쪽)."
  }),
  evq: Q("{봇}이 이번 라운드에 이벤트를 선택했는가?", "pass", "toEvent", { auto: x => x.p.pickedEvent }),
  pass: DO(x => `{봇}이 패스한다. ${x.passOrder === 1 ? "첫 번째로 패스하므로 봇 파워 2를 얻는다." : x.passOrder === 2 ? "두 번째로 패스하므로 봇 파워 1을 얻는다." : `${x.passOrder}번째 패스라 봇 파워를 얻지 않는다.`}`, "fin", {
    fx: x => [fx.set("passedRound", true), ...(x.passOrder === 1 ? [fx.gain(2)] : x.passOrder === 2 ? [fx.gain(1)] : [])]
  }),
  toEvent: JUMP("event"),
  atk: Q("{봇}이 적이나 반군의 공격을 받고 있는가?", "toDefend", "sieq", {
    auto: byBoard("turn", "atk", x => x.p.enemyInside || x.p.occupied),
    hint: "적 유닛이나 반군이 봇의 지방이 있는 지역에 있거나, 적이나 반군이 봇의 지방을 점령했다면 공격받는 상태입니다. 보드 상태가 있으면 보드로, 없으면 상태판의 '침입당함', '점령당함'을 따릅니다."
  }),
  toDefend: DO("방어 행동으로 이동하며 봇 파워 1을 지불한다.", "defend", { fx: () => [fx.spend(1)] }),
  defend: JUMP("defend"),
  sieq: Q("군대가 지도에 있고, 현재 위치한 지역에서 공성할 수 있는가?", "toSiege", "colq", { auto: byBoard("turn", "sieq", x => x.p.canSiege) }),
  toSiege: JUMP("siege"),
  colq: Q("가용 봇 파워가 3 이상이며 개척자가 1 이상인가?", "toCol", "spq", { auto: x => x.p.bpLeft >= 3 && x.p.colonists >= 1 }),
  toCol: DO("식민화 행동으로 이동하며 봇 파워 2를 지불한다.", "col", { fx: () => [fx.spend(2)] }),
  col: JUMP("colonize"),
  spq: Q("사용한 봇 파워가 남은 봇 파워보다 많은가?", "w4q", "cardq", { auto: x => x.p.bpSpent > x.p.bpLeft }),
  w4q: Q("전쟁 중이며, 남은 봇 파워가 4 이상인가?", "cardq", "evq", { auto: x => x.war && x.p.bpLeft >= 4, warCheck: true }),
  cardq: Q("봇 덱에 카드가 남아 있는가?", "draw", "nocard", { auto: x => x.deckCount > 0 }),
  nocard: DO("봇 카드가 없다. 봇 파워 1을 지불하고 위신 1을 얻는다.", "fin", { fx: () => [fx.spend(1)] }),
  draw: { t: "draw", next: "warq" },
  warq: Q("전쟁 중이며, 카드에 전쟁 행동이 있는가?", "aWar", "aFirst", { auto: x => !!(x.war && x.card && x.card.war), warCheck: true }),
  aWar: { t: "action", which: "war", done: "fin", none: "aFirst" },
  aFirst: { t: "action", which: "first", done: "fin", none: "aSecond" },
  aSecond: { t: "action", which: "second", done: "fin", none: "prest" },
  prest: DO(x => scNoPrestige(x.g, x.actor)
    ? `카드의 어떤 행동도 효과가 없었다. 카드의 봇 파워(${x.card ? x.card.paid : 0})만 지불하고 차례를 마친다. 이 시나리오에서는 위신을 얻지 않는다.`
    : `카드의 어떤 행동도 효과가 없었다. 뽑은 봇 카드에 사용한 봇 파워(${x.card ? x.card.paid : 0})만큼 위신을 얻는다.`, "fin", {
    hint: x => scIs(x.g, "S3-02") ? "시나리오 S3-02 ‘다중 우선순위’ (시나리오 3 책자 4쪽)." : scNoPrestige(x.g, x.actor) ? "시나리오 S3-03: 봇의 위신은 추적하지 않습니다 (시나리오 3 책자 6쪽)." : ""
  }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 방어 행동 (8쪽) */
chart("defend", "방어 행동", 8, "inv", {
  inv: Q("침략군이 있는 지역이 있는가?", "s2", "sieHere", {
    auto: byBoard("defend", "inv", x => x.p.enemyInside ? undefined : false),
    hint: "침략군은 봇의 지방이 있는 지역에 있는 적대 유닛입니다."
  }),
  s2: Q("남은 봇 파워가 2 이상이며, 지방을 공성할 수 있는 지역에 군대가 있는가?", "s2d", "x2", { auto: byBoard("defend", "s2", x => x.p.bpLeft >= 2 && x.p.canSiege) }),
  s2d: DICE("주사위를 굴린다.", [{ when: [1, 2, 3, 4], label: "1–4", next: "toSiege" }, { when: [5, 6], label: "5–6", next: "x2" }]),
  toSiege: DO("공성 행동으로 이동하며 봇 파워 1을 얻는다.", "siege", { fx: () => [fx.gain(1)] }),
  siege: JUMP("siege"),
  x2: Q("군대 규모가 어느 한 침략군 규모의 두 배 이상인가?", "onMap", "rec"),
  rec: Q("남은 봇 파워가 2 이상이며 남은 인력이 있는가?", "recDo", "x1", { auto: x => x.p.bpLeft >= 2 && x.p.availableManpower ? undefined : false }),
  recDo: DO("봇 파워 2를 지불해 유닛 {징병}개를 징병한다.", "recMp", { fx: () => [fx.spend(2)] }),
  recMp: Q("징병한 뒤에도 {봇}에게 인력이 남아 있는가?", "x2", "x2", { yesFx: () => [fx.set("availableManpower", true)], noFx: () => [fx.set("availableManpower", false)] }),
  x1: Q("군대 규모가 어느 한 침략군 규모 이상인가?", "onMap", "sieHere"),
  onMap: Q("지도에 군대가 있는가?", "mac", "noBattleArea", { auto: byBoard("defend", "onMap", x => x.p.canSiege ? true : undefined) }),
  mac: Q("침략군이 있는 지역 중, 봇의 최대 군대 허용량이 침략군 규모 이상인 지역이 있는가?", "placeBig", "ship", { hint: MAC_HINT }),
  placeBig: DO("침략군 규모가 가장 큰 지역에 군대를 놓는다. 최대 군대 허용량을 확인한다. (상대 플레이어 적군이 있는 지역 우선)", "lb1", { hint: DEF_PLACE_HINT }),
  lb1: CALL("land", "fin"),
  ship: Q("침략군이 있는 지역에 함선을 놓으면 최대 군대 허용량이 충분히 늘어나는가?", "shipDice", "occ"),
  shipDice: DICE("주사위를 굴린다.", [{ when: [1, 2, 3, 4], label: "1–4", next: "occ" }, { when: [5, 6], label: "5–6", next: "shipDo" }]),
  shipDo: DO("함선을 놓아 유효한 지역까지 해상 수송로를 건설한다. (상대 플레이어 적군이 있는 지역 우선)", "nb"),
  nb: Q("해상 전투가 발생하는가?", "nb1", "fin"),
  nb1: CALL("navalBattle", "fin"),
  noBattleArea: Q("봇의 지방이 있는 지역 중, 군대가 전투를 일으키지 않을 지역이 있는가?", "placeSafe", "placeSmall"),
  sieHere: Q("군대가 배치된 지역에 공성할 수 있는 지방이 있는가?", "toSiege", "grow", { auto: byBoard("defend", "sieHere", x => x.p.canSiege) }),
  grow: DO("군대가 3유닛 미만이면 군대를 3유닛으로 늘린다.", "occ"),
  occ: Q("봇의 지방이 점령당했지만 침략군은 없는 지역이 있는가?", "placeSafe", "occDice", { auto: byBoard("defend", "occ", x => x.p.occupied ? undefined : false) }),
  placeSafe: DO("그러한 지역 중 적대 유닛이 없는 지역에 군대를 놓는다. 최대 군대 허용량을 확인한다. (적이나 반군에게 점령된 자신의 지방이 있는 지역 중 조세 가치가 가장 높은 지역 우선, 그다음은 자신의 수도 지역)", "safeSiege", { hint: DEF_PLACE_HINT }),
  safeSiege: Q("군대가 놓인 지역에서 공성할 수 있는가?", "fin", "fin", { yesFx: () => [fx.set("canSiege", true)], noFx: () => [fx.set("canSiege", false)] }),
  occDice: DICE("주사위를 굴린다.", [{ when: [1, 2], label: "1–2", next: "placeSmall" }, { when: [3, 4], label: "3–4", next: "toSpy" }, { when: [5, 6], label: "5–6", next: "bp2" }]),
  placeSmall: DO("침략군 규모가 가장 작은 지역에 군대를 놓는다. 최대 군대 허용량을 확인한다. (상대 플레이어 적군 우선)", "lb2", { hint: DEF_PLACE_HINT }),
  lb2: CALL("land", "fin"),
  toSpy: JUMP("spy"),
  bp2: Q("가용 봇 파워가 2 이상인가?", "enemyArea", "toSpy", { auto: x => x.p.bpLeft >= 2 }),
  enemyArea: Q("적 지방이 있는 지역 중, 봇 국가와 지상으로 인접했거나 해상 수송로로 연결되었으며 군대가 전투를 일으키지 않을 지역이 있는가?", "placeEnemy", "toSpy"),
  placeEnemy: DO("그러한 지역 중 조세 가치가 가장 높은 적 지방이 있는 지역에 군대를 놓는다. 최대 군대 허용량을 확인한다.", "fin", { fx: () => [fx.set("canSiege", true)], hint: DEF_PLACE_HINT }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 공성 행동 (8쪽) */
chart("siege", "공성 행동", 8, "tax", {
  tax: NUM("군대가 있는 지역에서 공성할 수 있는 조세 가치 3 이하의 적대 지방들의 조세 가치 합계는?", "doSiege", {
    min: 0, max: 30, def: x => { const d = typeof siegeDef === "function" ? siegeDef(x) : null; return d != null ? d : 1; }, store: "siegeTax",
    hint: "적에게 점령된 자신의 핵심 지방 우선, 그다음은 상대 플레이어의 지방·종속국, 그다음은 NPR. 섬 지방은 인접 해상 구역에 봇 함선이 있어야 공성할 수 있습니다(봇이 적법하게 소유한 지방은 예외)."
  }),
  doSiege: DO(x => {
    const per = x.p.milIdeas >= 3 ? 2 : 1;
    const t = x.f.siegeTax || 0;
    const cap = Math.min(t, Math.min(3, x.p.bpLeft) * per);
    const pay = Math.ceil(cap / per);
    return `공성한다(봇은 공성력을 무시). 조세 가치 ${cap}만큼 공성하고, 봇 파워를 ${pay} 지불한다.${per === 2 ? " 군사 발상이 3개 이상이라 봇 파워 1당 조세 가치 2를 공성한다(최대 6)." : ""}`;
  }, "occStill", {
    fx: x => {
      const per = x.p.milIdeas >= 3 ? 2 : 1;
      const t = x.f.siegeTax || 0;
      const cap = Math.min(t, Math.min(3, x.p.bpLeft) * per);
      const pay = Math.ceil(cap / per);
      return [fx.spend(pay), fx.set("canSiege", t > cap)];
    },
    hint: "남은 봇 파워가 1인데 공성할 소규모 지방이 없다면 대신 대규모 지방을 공성합니다. 자세한 절차는 규칙서 28쪽 '공성&점령' 4–7단계."
  }),
  occStill: Q("{봇}의 지방이 아직 점령당한 상태인가?", "empty", "empty", {
    auto: byBoard("siege", "occStill", x => x.p.occupied ? undefined : false),
    yesFx: () => [fx.set("occupied", true)], noFx: () => [fx.set("occupied", false)]
  }),
  empty: Q("이 공성으로 {봇}과 전쟁 중인 모든 적에게 남은 지방이 없어졌는가?", "emptyYes", "warq", {
    skip: x => !x.p.atWar || x.p.enemyEmpty,
    hint: "적의 지방이 전부 점령되는 등 남은 지방이 없으면, 봇 선택에서는 그 전쟁을 전쟁 중이 아닌 것으로 봅니다(1인&봇 규칙서 3쪽). 평화 처리 때는 여전히 전쟁 중입니다."
  }),
  emptyYes: DO("{봇}에게 ‘적 지방 없음’을 표시한다. 이제 봇 선택에서는 평화 상태로 본다.", "warq", { fx: () => [fx.set("enemyEmpty", true)] }),
  warq: Q("전쟁 중이거나, 이 지역의 봇 지방에 소요나 반군 도시가 있는가?", "fin", "remove", {
    auto: x => x.war ? true : undefined, warCheck: true,
    hint: "적에게 남은 지방이 하나라도 있어야 전쟁 중으로 봅니다."
  }),
  remove: DO("지도에서 군대를 제거한다.", "fin", { fx: () => [fx.set("canSiege", false)] }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 식민화 행동 (9쪽) */
chart("colonize", "식민화 행동", 9, "c1", {
  c1: Q("개척자가 2 이상이며, 봇의 지방이나 함선을 통해 끊기지 않고 수도에 연결된 식민지 영유권이 있는가?", "c3", "toExplore", {
    auto: x => (x.p.colonists < 2 || x.p.colonialClaims < 1) ? false : undefined
  }),
  c3: Q("개척자가 3 이상인가?", "rm3", "rmAll", { auto: x => x.p.colonists >= 3 }),
  rm3: DO("개척자 관리처에서 봇의 개척자 3개를 제거하고 봇 파워 1을 얻는다.", "place", { fx: () => [fx.add("colonists", -3), fx.gain(1)] }),
  rmAll: DO("개척자 관리처에서 봇의 개척자를 모두 제거한다.", "place", { fx: x => [fx.add("colonists", -x.p.colonists)] }),
  place: DO("식민지 영유권 하나를 소규모 지방으로 교체한다. (봇 지방에 인접한 곳 우선, 그다음은 항구)", "fin", { fx: () => [fx.add("colonialClaims", -1)] }),
  toExplore: JUMP("explore"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 이벤트 행동 (9쪽) */
const EVENT_RULES = "일반 이벤트 규칙(1인&봇 규칙서 9쪽): 대상은 3쪽 선택 과정으로 고르고, 활성 플레이어가 아니라면 A)를, 하위 선택지는 모두 첫 번째를 고릅니다. 군주력 획득·손실은 봇 파워 획득·손실로, 두카트는 10마다 봇 파워 1(올림, 최대 3)로 바꿉니다. 안정도 획득은 단계마다 소요 1 제거(소요가 없으면 단계마다 봇 파워 2), 안정도 손실은 단계마다 소요 1 획득. 비플레이어 국가를 골라야 하는 획득 효과는 기본 조세 수입이 가장 높은 곳, 손실 효과는 가장 낮은 곳을 고릅니다. 종속국 획득은 대신 지방(도시)을 얻습니다. ‘전쟁을 선포할 수 있음’은 평화 상태이고 가용 봇 파워가 사용 봇 파워보다 많을 때만 선택합니다. ‘활성화’는 군사 행동, ‘전쟁 선포 행동’은 군사 행동의 전쟁 선포 단계로 곧바로 진행합니다. 징병 행동은 봇 파워 1로 모든 인력 징병, 무역 행동은 봇 파워 2 획득, 유닛 소진은 군대에서 유닛을 잃습니다. ‘X를 지불해 Y’는 비용을 낼 수 있으면 실행하고, 새 국교를 받아들이면 수도 지역과 봇의 지역 1곳을 같은 종교로 개종합니다. 적용할 수 없는 효과는 무시하며, 적용할 효과가 하나도 없다면 봇 파워 1을 얻고 부가 효과를 처리합니다.";
const SIDE_RULES = "부가 효과(1인&봇 규칙서 9쪽): 소모전·소요/반란·권력 투쟁 활성화·종속국의 불충은 평소대로 처리합니다. 인물 수명은 평소대로 처리하되 봇에게는 영향이 없습니다. 해적은 자동 처리 규칙을 씁니다. 해상 실종은 봇에게 영향이 없고 인간 플레이어에게는 자동 처리 규칙을 씁니다. 추기경 사망은 자동 처리 규칙을 쓰되 봇의 추기경은 무시합니다. 원주민 봉기에서 봇은 소요와 개척자 손실을 모두 무시하고, 인간 플레이어는 평소대로 적용합니다. 역동적 NPR 확장은 자동 처리 규칙을 쓰되 처리하는 봇이 지방을 가진 지역은 무시합니다. 종교 발상 확산·혁명 확산은 자동 처리 규칙을 쓰되 (1) 자신의 국교를 먼저 확산시키고 (2) 처리하는 봇에게 종교 저항이 생기지 않는 쪽, (3) 종교 저항을 없앨 수 있는 쪽을 우선합니다.";
/* 미선택 이벤트 (규칙서 8쪽, 40쪽 16.4): 마지막 플레이어가 이벤트 행동을 한 직후 곧바로 처리 */
chart("unpicked", "미선택 이벤트", 9, "q", {
  q: Q("모든 플레이어가 이벤트를 진행했다. 진열 공간에 남은 미선택 이벤트 카드 하단의 기호를 자동 처리 규칙대로 지금 처리한다. 그 기호가 봇에게 영향을 주었는가?", "bots", "fin", {
    hint: x => "미선택 카드의 이벤트 문구는 발동하지 않고, 하단 기호만 마지막 플레이어가 이벤트 행동을 한 직후 자동 처리 규칙(규칙서 40–41쪽)으로 처리합니다. 카드에 역사적 통치자가 있다면 관련 국가의 인간 플레이어는 행정력 2를 내고 그 통치자를 임명할 수 있습니다(봇에게는 통치자가 없음). " + SIDE_RULES + scSideNote(x)
  }),
  bots: BOTS("미선택 이벤트 기호의 영향을 받은 봇을 고른다.", "each", { store: "evBots", allowNone: true }),
  each: EACH("humEffect", x => x.f.evBots || [], "fin"),
  fin: END("done")
});
chart("event", "이벤트 행동", 9, "done", {
  done: Q("{봇}이 이미 이벤트 행동을 수행했는가?", "restart", "roll", { auto: x => x.p.pickedEvent }),
  restart: DO("이벤트 봇 카드를 버리고 기본 차례 구조를 처음부터 다시 시작한다.", "rs"),
  rs: END("restart"),
  roll: DICE("주사위를 굴려 이벤트를 고른다.", [
    { when: [1], label: "1", next: "e1" }, { when: [2], label: "2", next: "e2" }, { when: [3], label: "3", next: "e3" },
    { when: [4], label: "4", next: "oppRev" }, { when: [5, 6], label: "5–6", next: "ownRev" }
  ]),
  e1: DO("공개된 이벤트 중 가장 왼쪽 이벤트를 선택한다.", "coinA", { fx: () => [fx.set("pickedEvent", true)] }),
  e2: DO("공개된 이벤트 중 왼쪽에서 두 번째 이벤트를 선택한다.", "coinA", { fx: () => [fx.set("pickedEvent", true)] }),
  e3: DO("공개된 이벤트 중 가장 오른쪽 이벤트를 선택한다.", "coinA", { fx: () => [fx.set("pickedEvent", true)] }),
  coinA: Q("선택한 이벤트에 두카트가 놓여 있는가?", "isOpp", "isOpp", { yesFx: () => [fx.gain(1)], hint: "놓여 있다면 봇 파워 1을 얻습니다." }),
  isOpp: Q("이 이벤트가 상대 플레이어의 국가 전용 이벤트인가?", "resB", "resA", {
    hint: x => scIs(x.g, "S3-03") && x.actor === "Poland" ? "시나리오 S3-03 폴란드 세임: 세임 통제자가 A와 B 중 어느 쪽을 발동할지 정합니다. 정해진 쪽으로 답하세요." : ""
  }),
  oppRev: Q("상대 플레이어의 국가 전용 이벤트가 공개됐는가?", "pickOpp", "ownRev"),
  ownRev: Q("{봇}의 국가 전용 이벤트가 공개됐는가?", "pickOwn", "warOpp"),
  warOpp: Q("국가 전용 이벤트가 공개된 상대 플레이어와 전쟁 중인가?", "pickOpp", "e1", {
    hint: x => { const w = warsOf(x.g, botId(x.actor)); return w.length ? `기록된 전쟁 상대: ${w.map(id => roleName(x, id)).join(", ")}` : "기록된 전쟁 상대가 없습니다."; }
  }),
  pickOpp: DO("그러한 상대 플레이어의 이벤트를 선택한다.", "coinB", { fx: () => [fx.set("pickedEvent", true)], oppRoll: "tie" }),
  coinB: Q("선택한 이벤트에 두카트가 놓여 있는가?", "resB", "resB", { yesFx: () => [fx.gain(1)], hint: "놓여 있다면 봇 파워 1을 얻습니다." }),
  pickOwn: DO("{봇} 자신의 이벤트를 선택한다.", "coinC", { fx: () => [fx.set("pickedEvent", true)] }),
  coinC: Q("선택한 이벤트에 두카트가 놓여 있는가?", "resA", "resA", { yesFx: () => [fx.gain(1)], hint: "놓여 있다면 봇 파워 1을 얻습니다." }),
  resA: DO("이벤트의 A)를 처리한다.", "bpDelta", { hint: x => EVENT_RULES + scEventNote(x), ledgerHint: true }),
  resB: DO("이벤트의 B)를 처리한다.", "bpDelta", { hint: x => EVENT_RULES + scEventNote(x), ledgerHint: true }),
  bpDelta: NUM("이 이벤트로 {봇}이 얻거나 잃은 봇 파워는? (지불한 것은 빼고, 잃었다면 음수)", "bpSpent", {
    min: -20, max: 20, def: 0, fx: (x, n) => n > 0 ? [fx.gain(n)] : n < 0 ? [fx.lose(-n)] : [],
    hint: "다른 봇의 봇 파워나 상태가 바뀌었다면 아래 변경 장부의 '조정 추가'로 기록하세요. 차례가 끝날 때 함께 적용됩니다."
  }),
  bpSpent: NUM("이 이벤트를 처리하며 {봇}이 지불한 봇 파워는?", "evMil", { min: 0, max: 20, def: 0, fx: (x, n) => n > 0 ? [fx.spend(n)] : [] }),
  evMil: PICK("이 이벤트 효과로 {봇}이 군사 행동을 하는가?", x => [
    { v: "none", label: "아니오", next: "side" },
    { v: "dow", label: "전쟁 선포", sub: x.war || x.p.bpLeft <= x.p.bpSpent ? "‘전쟁 선포 행동’만 해당: 지금은 ‘전쟁을 선포할 수 있음’ 조건(평화 상태, 가용 봇 파워 > 사용 봇 파워)을 채우지 못함" : "‘전쟁 선포 행동’ 또는 ‘전쟁을 선포할 수 있음’ → 군사 행동의 전쟁 선포 단계로", next: "evTgt" },
    { v: "act", label: "활성화", sub: "군사 행동을 처음부터 수행", next: "evAct" }
  ], "side", {
    store: "evMil", hint: "1인&봇 규칙서 9쪽: ‘전쟁을 선포할 수 있음’은 평화 상태이고 가용 봇 파워가 사용 봇 파워보다 많을 때만 선택합니다. ‘활성화’는 군사 행동, ‘전쟁 선포 행동’은 군사 행동의 전쟁 선포 단계로 곧바로 진행합니다."
  }),
  evTgt: PICK("이벤트에 따라 전쟁을 선포할 대상은?", x => opponentOptions(x, [NPR_OPT]), "evDow", { store: "target", hint: "이벤트에 대상이 정해져 있으면 그 국가를, 아니면 3쪽 선택 과정으로 고릅니다." }),
  evDow: CALL("military", "side", { entry: "dow" }),
  evAct: CALL("military", "side"),
  side: DO("이벤트의 부가 효과를 처리한다.", "dev", { hint: x => SIDE_RULES + scSideNote(x) }),
  dev: Q("가용 봇 파워가 10 이상이고 대규모 지방이 8개 미만인가?", "devDo", "fin", { auto: x => x.p.bpLeft >= 10 ? undefined : false }),
  devDo: DO("봇 파워 2를 지불해 소규모 지방 하나를 대규모로 개발한다. (핵심 지방 우선, 그다음은 소요가 없는 곳)", "fin", { fx: () => [fx.spend(2)] }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 군사 행동 (10쪽) */
/* NPR 동맹 지원군 요청: 동맹마다 영향력 per개 제거(왕실 결혼한 동맹은 1 덜), 봇 파워 2 획득.
   봇 황제가 제국 영향력으로 낸 몫(imp)은 봇 큐브가 아니므로 영향력 수치에서 빼지 않는다 */
const allyCallFx = (n, m, per, imp) => {
  const rm = Math.max(0, n * per - Math.min(m, n) - (imp || 0));
  return [...(rm ? [fx.add("influence", -rm)] : []), ...(n ? [fx.gain(2 * n)] : [])];
};
const allyCallHint = (n, per) => `동맹 ${n}개: 왕실 결혼이 없으면 영향력 ${n * per}개를 제거하고 봇 파워 ${2 * n}을 얻습니다.`;
/* 대상 지정 차트에서 유효한 대상이 없을 때: 보통은 이 행동이 효과 없음, 시나리오 S3-02는 곧바로 차례 종료(위신 없음) */
const NO_TARGET = {
  noTgt: DO("시나리오 S3-02: 대상 지정 차트 끝까지 유효한 대상이 없다. 카드의 봇 파워만 지불하고 차례를 마친다(위신 없음).", "noTgtEnd", {
    skip: x => !scNoTargetEndsTurn(x.g), skipTo: "noTgtNone", hint: "시나리오 3 책자 4쪽 ‘유효하지 않은 봇 목표’."
  }),
  noTgtEnd: END("done"),
  noTgtNone: END("none")
};
chart("military", "군사 행동", 10, "war", {
  war: Q("{봇}이 전쟁 중인가?", "strongest", "claimQ", { auto: x => x.war, warCheck: true }),
  strongest: PICK("가장 높은 전력의 적 국가를 선택한다. (상대 플레이어 우선)", x => opponentOptions(x, [NPR_OPT]), "grow", {
    store: "target", oppRoll: "tie", hint: "전력: NPR은 규칙서 36쪽, 플레이어 국가는 배치한 유닛 수 + 가용 인력."
  }),
  grow: DO("군대가 3유닛 미만이라면 군대 규모를 3까지 키운다.", "x2"),
  claimQ: Q("{봇}에게 비식민지 영유권이 있는가?", "claimDice", "bgQ"),
  claimDice: DICE("주사위를 굴린다.", [{ when: [1, 2, 3, 4, 5, 6], label: "결과 확인", next: "claimMatch" }]),
  claimMatch: Q(x => `굴림 결과(${x.f.lastDie || "?"})가 비식민지 영유권의 숫자와 일치하는가?`, "claimRealm", "bgQ"),
  claimRealm: PICK("이 영유권이 유효한 국가를 대상으로 선택한다. (상대 플레이어 우선, 그다음은 전력이 가장 높은 NPR)", x => opponentOptions(x, [NPR_OPT]), "valid", { store: "target", oppRoll: "tie" }),
  bgQ: Q("봇에게 인접했으며 전장 토큰이 있는 지역이 있는가?", "bgPlace", "dsQ", {
    hint: x => scBaltic(x.g) ? "시나리오 S3-06 발트해 집중: 스카게라크·발트해·보트니아만 해상 구역에 접한 항구가 하나 이상 있는 모든 지역을 전장 토큰이 있는 것처럼 봅니다 (시나리오 3 책자 12쪽)." : ""
  }),
  bgPlace: DO("그 지역에 영유권을 놓는다.", "cmRealm"),
  dsQ: Q("봇에게 인접한 지역에 계승 분쟁 면인 {봇}의 왕실 결혼이 있는가?", "cmRealm", "chart"),
  cmRealm: PICK("이 영유권·왕실 결혼이 유효한 국가를 대상으로 선택한다. (상대 플레이어 우선)", x => opponentOptions(x, [NPR_OPT]), "valid", { store: "target", oppRoll: "tie" }),
  chart: TARGET("mil", "nprClaim", { store: "target", special: "spec", none: "noTgt" }),
  ...NO_TARGET,
  nprClaim: DO(x => `대상 비플레이어 국가에 곧바로 영유권을 놓는다. ${x.f.target && TGT.L[x.f.target.src] && "ro".includes(TGT.L[x.f.target.src][0]) ? `‘${x.f.target.srcKo}’ 결과이므로 그 지역(지방이 있는 지역)에 놓는다.` : "그 국가의 수도에 놓는다."}`, "vacQ", {
    skip: x => !(x.f.target && x.f.target.fromChart && x.f.target.type === "npr")
  }),
  spec: DO(x => x.f.target && x.f.target.spec === "raid"
    ? `습격: 일반적인 군사 행동 대신, 무역소 ${x.f.target.node}에서 {봇}의 상인을 제외한 모든 상인을 소진시킨다. 영향을 받은 각 플레이어 국가는 그 무역소에 인접한 지방이나 종속국 하나에 소요를 얻고, {봇}은 위신 2를 얻는다.`
    : "이단 숙청: 일반적인 군사 행동 대신, {봇}은 +1 인력 토큰을 얻는다. 봇 국가에 인접한 지역 중 봇 국교와 종교가 다른 곳이 있다면 그 지역에 영유권 1개를 얻고, 없다면 소규모 지방 하나를 대규모로 개발한다.", "fin"),
  vacQ: Q("대상이 빈 영토인가?", "vacant", "isOpp", { auto: x => x.f.target && x.f.target.type === "vacant" }),
  vacant: DO("빈 영토에 식민지 영유권을 놓고 차례를 마친다.", "fin", { fx: () => [fx.add("colonialClaims", 1)] }),
  isOpp: Q("대상이 상대 플레이어인가?", "cbQ", "valid", { auto: x => x.f.target ? (x.f.target.type === "human" || x.f.target.type === "bot") : undefined }),
  cbQ: Q("대상에 대한 전쟁 명분이 있는가?", "valid", "crusadeQ"),
  valid: Q("대상이 유효하며, 대상 지역이 NPR이라면 그 지역에 봇의 영향력이 4 미만인가?", "strong", "chart", {
    hint: "유효성은 규칙서 22쪽 전쟁 선포 제약을 참고합니다. 타국의 종속국이면 그 종주국이 대상입니다(1인&봇 규칙서 6쪽, 규칙서 33쪽 11.4). 대상 지정 차트에서 유효로 답한 대상이면 자동으로 '예'입니다.",
    auto: x => x.f.target && x.f.target.fromChart ? true : undefined
  }),
  strong: Q("대상의 전력이 봇 전력의 두 배 이상인가?", "chart", "dow", {
    hint: x => "전력: NPR은 규칙서 36쪽, 플레이어 국가는 배치한 유닛 수 + 가용 인력." + (!x.g.inactiveHRE && x.g.emperor === "NPR" ? " 대상이 신성 로마 제국 소속 NPR이고 황제가 비플레이어 국가라면, 공격받는 HRE 지역의 방어 유닛은 방어측 NPR들의 군사 허용량 + 3 × 제국 권위 − 2 × (이번 차례 전에 비HRE 유닛이 있던 HRE 지역 수)입니다(규칙서 45쪽 18.8)." : "")
  }),
  dow: DO(x => `대상에 전쟁을 선포한다.${x.p.availableManpower ? " 봇 파워 1을 지불해 유닛 {징병}개를 징병한다." : " 남은 인력이 없어 징병하지 않는다."}`, "dowMp", {
    fx: x => [...(optRole(x.f.target) ? [] : [fx.set("nprWar", true)]), ...(x.p.enemyEmpty ? [fx.set("enemyEmpty", false)] : []), ...(x.p.availableManpower ? [fx.spend(1)] : []), fx.flag("attacker", botId(x.actor)), ...warStart(x, botId(x.actor), optRole(x.f.target))],
    dowStyle: true
  }),
  dowMp: Q("징병한 뒤에도 {봇}에게 인력이 남아 있는가?", "allyQ", "allyQ", {
    auto: x => x.p.availableManpower ? undefined : false,
    yesFx: () => [fx.set("availableManpower", true)], noFx: () => [fx.set("availableManpower", false)]
  }),
  allyQ: Q("봇에게 대상과 인접하고, 영향력이 2 이상인 NPR 동맹이 있는가?", "allyN", "cta"),
  allyN: NUM("그러한 동맹은 몇인가?", "allyRm", {
    min: 1, max: 6, def: x => typeof allyDefault === "function" ? allyDefault(x, "atk") : 1, store: "allyN",
    hint: "동맹마다 그 NPR 지역에서 영향력 2를 제거하고, 봇 파워 2를 얻고, 동맹 토큰을 활성 동맹 면으로 뒤집습니다."
  }),
  allyRm: NUM(x => `그 동맹 ${x.f.allyN || 0}개 중 {봇}과 왕실 결혼 상태인 동맹은 몇인가?`, "cta", {
    min: 0, max: x => x.f.allyN || 0, def: x => typeof allyDefault === "function" ? allyDefault(x, "atk", "allyN") : 0, fx: (x, m) => allyCallFx(x.f.allyN || 0, m, 2, typeof ctaImpUsed === "function" ? ctaImpUsed(x, "atk") : 0),
    hint: x => allyCallHint(x.f.allyN || 0, 2) + " 지역에 왕실 결혼이 있으면 영향력을 1 덜 제거합니다(1인&봇 규칙서 11쪽 주석 3, 규칙서 32쪽)."
  }),
  cta: DO("대상은 방어 지원군 요청을 보낼 수 있다. (NPR은 매번 보낸다)", "tgtBot"),
  tgtBot: Q(x => `대상(${x.f.target ? x.f.target.label : "?"})이 봇인가?`, "tgtDow", "joinQ", { auto: x => isOpponentBot(x) }),
  tgtDow: EACH("dowd", targetBotList, "joinQ"),
  joinQ: Q("대상의 방어 지원군 요청을 받아 이 전쟁에 참전한 다른 봇이 있는가?", "joinPick", "hre", { hint: "봇은 이미 상대 플레이어와 전쟁 중이 아니라면 모든 방어 지원군 요청을 수락합니다. 신성 로마 제국 방어로 나서는 봇 황제는 여기서 고르지 말고 다음 단계에서 처리합니다. 이미 전쟁 중이라 거부한 봇은 그 NPR과의 동맹 토큰을 제거하고 휴전 토큰을 놓습니다(전쟁 중이므로 위신·영향력 불이익은 없음, 규칙서 32쪽)." }),
  joinPick: BOTS("참전한 봇을 모두 고른다.", "joinRun", { store: "joiners", filter: (x, b) => b.nation !== x.actor && !(x.f.target && x.f.target.nation === b.nation) }),
  joinRun: EACH("dowj", x => x.f.joiners || [], "hre"),
  hre: CALL("hreDef", "rmInf", { skip: x => !!x.g.inactiveHRE }),
  rmInf: NUM(x => `대상의 모든 지역에서 {봇}의 영향력을 제거한다.${x.isBot(x.g.emperor) && x.g.emperor === x.actor && !x.g.inactiveHRE ? " (황제이므로 제국 영향력도 제거한다)" : ""} 제거한 영향력(제국 영향력 제외)은 몇 개인가?`, "navQ", { min: 0, max: 30, def: x => { const d = typeof rmInfDef === "function" && bHasData() ? rmInfDef(x) : null; return d != null ? d : 0; }, fx: (x, n) => n ? [fx.add("influence", -n)] : [], hint: "전쟁 선포 5단계(규칙서 16쪽): 대상 국가 지역의 봇 영향력 큐브를 모두 제거합니다. 왕실 결혼 토큰은 영향력 하나로 치지만 제거할 수 없으므로 그대로 둡니다(규칙서 32쪽). 봇이 황제라면 대상 국가 지역의 제국 영향력도 모두 제거합니다(규칙서 43쪽: 제국 영향력은 일반 영향력과 똑같이 씀). 제국 영향력은 봇 큐브가 아니므로 이 숫자에 넣지 않고, 5페이즈 B단계에 제국 권위만큼 다시 놓습니다." }),
  navQ: Q("전쟁 선포로 해상 전투가 일어나는가?", "nav", "landQ", { hint: "전투가 여럿이면 가나다순으로 처리합니다." }),
  nav: CALL("navalBattle", "landQ"),
  landQ: Q("전쟁 선포로 지상 전투가 일어나는가?", "land", "x2"),
  land: CALL("land", "fin"),
  x2: Q("군대 규모가 대상 전력의 두 배 이상인가?", "onMap", "rec4", { hint: STRENGTH_HINT }),
  rec4: Q("남은 봇 파워가 4 이상이며 남은 인력이 있는가?", "recDo", "onMap", { auto: x => x.p.bpLeft >= 4 && x.p.availableManpower }),
  recDo: DO("봇 파워 2를 지불해 유닛 {징병}개를 징병한다.", "recMp", { fx: () => [fx.spend(2)] }),
  recMp: Q("징병한 뒤에도 {봇}에게 인력이 남아 있는가?", "x2", "x2", { yesFx: () => [fx.set("availableManpower", true)], noFx: () => [fx.set("availableManpower", false)] }),
  onMap: Q("지도에 군대가 있는가?", "macChk", "placeNear"),
  macChk: DO("최대 군대 허용량을 확인한다.", "sieHere", { hint: MAC_HINT }),
  sieHere: Q("현재 지역을 공성할 수 있는가?", "refund", "near", { yesFx: () => [fx.set("canSiege", true)] }),
  refund: DO(x => `공성 행동으로 이동한다. 뽑은 봇 카드에 사용한 봇 파워 − 1(=${Math.max(0, (x.card ? x.card.paid : 1) - 1)})을 돌려받는다.`, "siege", { fx: x => { const n = Math.max(0, (x.card ? x.card.paid : 1) - 1); return n ? [fx.gain(n)] : []; } }),
  siege: JUMP("siege"),
  placeNear: DO("적과 가장 가까운 자신의 지역에 군대를 놓는다. 최대 군대 허용량을 확인한다. (적이 있는 지역 우선, 그다음은 전력이 가장 높은 적에 가장 가까운 지역)", "bQ1", { hint: x => STRENGTH_HINT + " " + MAC_HINT(x) }),
  bQ1: Q("전투가 일어나는가?", "land2", "near"),
  land2: CALL("land", "fin"),
  near: Q("적대 유닛이나 적대 지역이 1–2칸 떨어져 있는가? (해상 수송로 포함)", "move", "shipQ", { hint: "해상 수송로로 건널 때도 최대 군대 허용량에 따라 쓸 수 있는 유닛 수를 맞춥니다. 봇의 해상 수송로는 한 번에 9유닛까지 건너고, 넘는 유닛은 다음 최대 군대 허용량 확인까지 눕힙니다(1인&봇 규칙서 5쪽)." }),
  move: DO("군대를 범위 안의 적 지역까지 옮긴다. (자신의 군대 이하 규모의 적군 중 가장 큰 적군이 있는 지역 우선, 그다음은 자신의 영유권이 있는 지역)", "bQ2", {
    hint: "봇 군대 이동(1인&봇 규칙서 5쪽): 2칸까지, 적대 지역에 들어서면 멈춥니다(중립 지역은 멈추지 않음). 중립 지역에 들어갈 때마다 그 지역의 봇 영향력 1을 제거하고(있다면, 봇 카드 ‘세부 상태’에서 조정), 봇의 영유권이 있는 중립 지역에는 들어가지 않습니다. 산악 경계 제한은 받지 않고, 해상 수송로는 한 번에 9유닛까지 건너며 넘는 유닛은 다음 최대 군대 허용량 확인까지 눕힙니다."
  }),
  bQ2: Q("전투가 일어나는가?", "land3", "fin", { noFx: () => [fx.set("canSiege", true)] }),
  land3: CALL("land", "fin"),
  shipQ: Q("보조할 함선을 놓을 수 있으며, 이번 차례에 아직 함선을 놓지 않았는가?", "shipDo", "retreat", { auto: x => x.f.placedShip ? false : undefined }),
  shipDo: DO("함선을 놓아 해상 수송로를 연장한다.", "bQ3", { fx: () => [fx.flag("placedShip", true)] }),
  bQ3: Q("해상 전투가 일어나는가?", "nav2", "near"),
  nav2: CALL("navalBattle", "near"),
  retreat: DO("적에게서 가장 가까운 비적대 지역으로 군대를 4칸까지 옮긴다.", "fin"),
  crusadeQ: Q("{봇}이 교황 통제자이며, 십자군을 선포할 수 있고, 대상이 이슬람인가?", "crusade", "claim", { auto: x => x.g.papalController === x.actor ? undefined : false }),
  crusade: DO("대상의 지역에 십자군 토큰과 영유권을 놓는다. 위신 1을 얻는다. 유닛 2를 징병한다.", "fin"),
  claim: DO("대상에 영유권을 놓는다. (인접한 곳 우선, 그다음은 수도)", "fin"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 봇에게 전쟁 선포 (4쪽) — 대상이 된 봇 */
chart("dowd", "봇에게 전쟁 선포", 4, "atk", {
  atk: PICK("{봇}에게 전쟁을 선포한 공격측은 누구인가?", x => opponentOptions(x, [NPR_OPT]), "warRec", {
    skip: x => !!x.f.attacker, fx: (x, o) => [fx.flag("attacker", optRole(o) || "npr")]
  }),
  warRec: { t: "rec", text: x => `전쟁 관계를 기록한다: {봇} ↔ ${roleName(x, x.f.attacker)}`, fx: x => warStart(x, botId(x.actor), x.f.attacker), next: "ally" },
  ally: Q("{봇}에게 공격측과 인접하고 방어 지원군 요청을 보낼 수 있는 유효 동맹이 있는가?", "allyN", "emp", {
    hint: "봇은 공격 지원군 요청은 모두 거부하고, 공격측과 인접한 모든 유효 동맹에게 방어 지원군 요청을 보냅니다. 봇은 동맹 유닛을 쓰지 않습니다.",
    yesFx: x => [fx.flag("ctaDone_" + x.actor, true)], noFx: x => [fx.flag("ctaDone_" + x.actor, true)]
  }),
  allyN: NUM("방어 지원군 요청을 보낸 동맹은 몇인가?", "allyRm", {
    min: 1, max: 6, def: x => typeof allyDefault === "function" ? allyDefault(x, "def") : 1, store: "dAllyN",
    hint: "동맹마다 그 동맹 국가에서 영향력 1을 버리고 봇 파워 2를 얻은 뒤, 동맹 토큰을 활성 동맹 면으로 뒤집습니다."
  }),
  allyRm: NUM(x => `그 동맹 ${x.f.dAllyN || 0}개 중 {봇}과 왕실 결혼 상태인 동맹은 몇인가?`, "emp", {
    min: 0, max: x => x.f.dAllyN || 0, def: x => typeof allyDefault === "function" ? allyDefault(x, "def", "dAllyN") : 0, fx: (x, m) => allyCallFx(x.f.dAllyN || 0, m, 1, typeof ctaImpUsed === "function" ? ctaImpUsed(x, "def") : 0),
    hint: x => allyCallHint(x.f.dAllyN || 0, 1) + " 지역에 왕실 결혼이 있으면 영향력을 1 덜 버립니다(규칙서 32쪽)."
  }),
  emp: Q("{봇}은 황제다. 신성 로마 제국 외부 국가가 공격해 와서 HRE 방어를 활성화하는가?", "empDo", "gain", {
    auto: x => x.g.emperor !== x.actor || x.g.inactiveHRE || x.g.IA < 1 ? false : undefined,
    hint: "봇 황제는 가능하다면 HRE 방어를 활성화합니다(1인&봇 규칙서 4쪽). 황제의 수도가 HRE 안에 있고, 공격측이 HRE 외부 국가이며, 제국 권위가 1 이상이어야 합니다(규칙서 44쪽 18.4). HRE 소속국이 공격해 왔다면 아니오입니다."
  }),
  empDo: DO(x => `신성 로마 제국 방어를 활성화한다. 제국 권위(${x.g.IA})만큼 봇 파워를 얻는다. HRE 방어 중 최대 군대 허용량을 확인할 때는 모든 HRE 지역을 수도와 지상으로 연결된 것으로 본다.`, "gain", { fx: x => [fx.gain(x.g.IA), fx.flag("hreOn", true), fx.flag("empDone", true)] }),
  gain: JUMP("dowj")
});
/* ‘기타 상황 → 전쟁 선포를 받았다’: 봇에게 전쟁 선포 처리 뒤 신성 로마 제국 방어까지 */
chart("botDow", "봇에게 전쟁 선포", 4, "run", {
  run: CALL("dowd", "hre"),
  hre: CALL("hreDef", "fin", { skip: x => !!x.g.inactiveHRE }),
  fin: END("done")
});
chart("dowj", "전쟁 참전 — 봇 파워 획득과 징병", 4, "enemyQ", {
  enemyQ: PICK("{봇}은 누구를 상대로 참전했는가?", x => opponentOptions(x, [NPR_OPT]), "warRec", {
    skip: x => !!x.f.attacker, fx: (x, o) => [fx.flag("attacker", optRole(o) || "npr")]
  }),
  warRec: { t: "rec", text: x => `전쟁 관계를 기록한다: {봇} ↔ ${roleName(x, x.f.attacker)}`, fx: x => warStart(x, botId(x.actor), x.f.attacker), next: "jAlly" },
  /* 참전한 봇의 방어 지원군 요청 (규칙서 32쪽 '지원군 요청 수락하기' 2단계, 1인&봇 규칙서 4쪽) — 공격받은 봇은 앞 단계에서 이미 처리 */
  jAlly: Q("{봇}에게 공격측과 인접하고 방어 지원군 요청을 보낼 수 있는 유효 동맹이 있는가?", "jAllyN", "g1", {
    skip: x => !!x.f["ctaDone_" + x.actor] || !!x.f["noS4_" + x.actor], skipTo: "g1",
    yesFx: x => [fx.flag("ctaDone_" + x.actor, true)], noFx: x => [fx.flag("ctaDone_" + x.actor, true)],
    hint: "NPR의 방어 지원군 요청(HRE 방어로 NPR 영방국을 지키는 경우 포함)을 수락해 참전한 봇은 다른 NPR 동맹에게 방어 지원군 요청을 보냅니다. 유효 동맹: 평화 상태이며 공격측과 인접한 NPR 동맹. 플레이어 국가 동맹에게는 보내지 않고, 플레이어 국가의 지원군 요청으로 참전했다면 보내지 않습니다(아니오)."
  }),
  jAllyN: NUM("방어 지원군 요청을 보낸 동맹은 몇인가?", "jAllyRm", {
    min: 1, max: 6, def: x => typeof allyDefault === "function" ? allyDefault(x, "def") : 1, store: "jAllyN",
    hint: "동맹마다 그 동맹 국가에서 영향력 1을 버리고 봇 파워 2를 얻은 뒤, 동맹 토큰을 활성 동맹 면으로 뒤집습니다."
  }),
  jAllyRm: NUM(x => `그 동맹 ${x.f.jAllyN || 0}개 중 {봇}과 왕실 결혼 상태인 동맹은 몇인가?`, "g1", {
    min: 0, max: x => x.f.jAllyN || 0, def: x => typeof allyDefault === "function" ? allyDefault(x, "def", "jAllyN") : 0, fx: (x, m) => allyCallFx(x.f.jAllyN || 0, m, 1, typeof ctaImpUsed === "function" ? ctaImpUsed(x, "def") : 0),
    hint: x => allyCallHint(x.f.jAllyN || 0, 1) + " 지역에 왕실 결혼이 있으면 영향력을 1 덜 버립니다(규칙서 32쪽)."
  }),
  g1: DO("{봇}은 봇 파워 1을 얻는다.", "g2", { fx: () => [fx.gain(1)], skip: x => !!x.f["noS4_" + x.actor], skipTo: "war" }),
  g2: DO(x => {
    const need = Math.max(0, x.d.warMin - x.p.bpLeft);
    return need ? `가용 봇 파워가 최저치 ${x.d.warMin}에 못 미치므로 봇 파워를 ${need} 더 얻는다.` : `가용 봇 파워(${x.p.bpLeft})가 최저치 ${x.d.warMin} 이상이다.`;
  }, "mp", { fx: x => { const need = Math.max(0, x.d.warMin - x.p.bpLeft); return need ? [fx.gain(need)] : []; } }),
  mp: Q("{봇}에게 가용 인력이 남아 있는가?", "rec", "war", { auto: x => x.p.availableManpower ? true : undefined }),
  rec: DO("즉시 봇 파워 1을 지불해 유닛 {징병}개를 징병한다. 군대가 지도에 있다면 최대 군대 허용량을 확인한다.", "mp2", { fx: () => [fx.spend(1)] }),
  mp2: Q("징병한 뒤에도 {봇}에게 인력이 남아 있는가?", "war", "war", { yesFx: () => [fx.set("availableManpower", true)], noFx: () => [fx.set("availableManpower", false)] }),
  war: DO("{봇}은 전쟁 상태가 된다.", "fin", { fx: x => [...(x.f.attacker && x.f.attacker !== "npr" ? [] : [fx.set("nprWar", true)]), ...(x.p.enemyEmpty ? [fx.set("enemyEmpty", false)] : [])] }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 외교 행동 (11쪽) */
const ALLIANCE_HINT = "동맹 조건: 봇이 평화 상태이며 동맹 수가 3 미만, 대상이 평화 상태이며 아직 봇의 동맹이 아님, 대상에게 동맹이 있다면 대상 지역에 그 동맹이 가진 영향력이 봇보다 적어야 합니다.";
const INF_EXTRA = "봇이 외교 발상을 연구했고 공급처에 큐브가 남아 있다면 영향력을 더 놓습니다(외교 발상 1–2개: +1, 3개 이상: +2). 봇은 같은 지역에 영향력을 2개까지만 놓는 규칙을 무시합니다.";
const infBonus = x => x.p.diploIdeas >= 3 ? 2 : x.p.diploIdeas >= 1 ? 1 : 0;
const marriageHint = x => x.p.religion === "Revolutionary" ? "혁명 국교인 봇은 왕실 결혼을 맺지 않습니다." : `대상이 ${(x.p.religion === "Muslim" || x.p.religion === "Shia") ? "이슬람" : "기독교"} 국가이고 아직 {봇}과 왕실 결혼 상태가 아니어야 합니다.`;
chart("diplomacy", "외교 행동", 11, "am", {
  am: Q("봇과 인접한 NPR과 동맹이면서 왕실 결혼 상태인가?", "higher", "allied", { hint: "외교 행동에서 먼 대륙 NPR은 모두 무시합니다." }),
  higher: Q("그러한 NPR보다 기본 조세 수입이 높은가? (그중 하나라도)", "annexQ", "allied"),
  allied: Q("봇과 인접한 NPR과 동맹인가?", "double", "inf2"),
  double: Q("그러한 NPR 기본 조세의 두 배를 보유했는가? (그중 하나라도)", "annexQ", "rmCan"),
  rmCan: Q("그러한 NPR과 왕실 결혼을 맺을 수 있는가? (그중 하나라도)", "rmPick", "inf2", { auto: x => x.p.religion === "Revolutionary" ? false : undefined, hint: marriageHint }),
  rmPick: DO("그러한 NPR 중 기본 조세 수입이 가장 높은 NPR을 대상으로 선택한다.", "rmDice"),
  rmDice: DICE("주사위를 굴린다.", [{ when: [1, 2], label: "1–2", next: "add2free" }, { when: [3, 4, 5, 6], label: "3–6", next: "marry" }]),
  marry: DO("대상의 수도에 왕실 결혼 토큰을 놓는다.", "fin"),
  inf2: Q("봇과 인접한 NPR에 영향력이 2 이상 있으며, 그 NPR과 동맹이 아닌가?", "pickInf", "lowAlly"),
  pickInf: DO("그러한 NPR 중 기본 조세 수입이 가장 높은 NPR을 대상으로 선택한다. (봇과 결혼 상태인 NPR 우선)", "allyCan1"),
  allyCan1: Q("동맹을 맺을 수 있는가?", "ally", "space", { auto: x => x.war ? false : undefined, hint: ALLIANCE_HINT, warCheck: true }),
  ally: Q("대상의 수도 지역에 영향력 1개를 놓을 공간이 있는가?", "allyInf", "allyOnly", { hint: "한 지역에는 영향력이 5개까지 있을 수 있습니다." }),
  allyInf: DO("대상의 수도에 동맹 토큰과 영향력 1을 놓는다.", "fin", { fx: () => [fx.add("influence", 1)] }),
  allyOnly: DO("대상의 수도에 동맹 토큰을 놓는다.", "fin"),
  lowAlly: Q("영향력 2 미만으로 동맹인 NPR이 있는가?", "pickLow", "chart"),
  pickLow: DO("그러한 NPR 중 기본 조세 수입이 가장 높은 NPR을 대상으로 선택한다. (봇에게 인접한 곳 우선)", "space"),
  chart: TARGET("dip", "allyAlready", { store: "dtarget", none: "noTgt" }),
  ...NO_TARGET,
  allyAlready: Q("대상 NPR이 이미 {봇}의 동맹인가?", "rmCan2", "space"),
  annexQ: Q("그러한 NPR의 지역에 그 NPR의 현재 기본 조세 수입 + 상대 플레이어 영향력 이상의 영향력을 보유했는가? (그중 하나라도)", "annex", "pickTax", { hint: "교황령과 제국 영향력은 무시합니다. 앞 질문들은 한 NPR로 좁히지 않고, 조건을 통과한 NPR들을 계속 들고 와 거릅니다(합병 단계의 ‘지상으로 인접한 NPR 우선’이 그 뜻)." }),
  annex: DO("그 NPR이 소유한 모든 지방을 합병한다. 대상의 현재 기본 조세 수입 + 상대 플레이어 영향력만큼의 봇 영향력을 대상 국가에서 제거한다. 위신 3을 얻는다. (지상으로 인접한 NPR 우선, 그다음은 기본 조세가 가장 높은 곳)", "annexN", {
    hint: "대상 국가에 왕실 결혼이 있다면 영향력을 1 적게 제거합니다. 대상의 종속국은 독립 NPR로 분리됩니다."
  }),
  annexN: NUM("제거한 봇 영향력은 몇 개인가?", "core", { min: 0, max: 30, def: x => (x.f && x.f.annexNeed) || 0, fx: (x, n) => n ? [fx.add("influence", -n)] : [] }),
  core: Q("새로운 지역의 모든 지방을 소유했으며, 핵심 토큰이 2개 미만인가?", "coreDo", "fin", { auto: x => x.p.bpLeft < 1 ? false : undefined }),
  coreDo: DO("봇 파워 1을 지불해 그 지역에 핵심 토큰을 하나 놓는다. (그 지역의 다른 봇 영유권은 모두 제거)", "fin", { fx: () => [fx.spend(1)] }),
  pickTax: DO("그러한 NPR 중 기본 조세 수입이 가장 높은 NPR을 대상으로 선택한다. (봇에게 인접한 곳 우선)", "space"),
  space: Q("대상 지역에 영향력을 놓을 빈 공간이 있는가?", "addInf", "covert"),
  addInf: NUM(x => `대상 지역에 영향력 ${2 + infBonus(x)}개를 놓는다. 실제로 놓은 영향력은 몇 개인가?`, "allyCan2", {
    min: 0, max: 6, def: x => { const d = typeof infDef === "function" ? infDef(x, "tgt") : null; return d != null ? d : 2 + infBonus(x); }, fx: (x, n) => n ? [fx.add("influence", n)] : [],
    hint: "대상의 수도를 우선합니다. " + INF_EXTRA
  }),
  allyCan2: Q("동맹을 맺을 수 있는가?", "ally", "rmCan2", { auto: x => x.war ? false : undefined, hint: ALLIANCE_HINT, warCheck: true }),
  rmCan2: Q("대상과 왕실 결혼을 맺을 수 있는가?", "rmDice", "add2free", { auto: x => x.p.religion === "Revolutionary" ? false : undefined, hint: marriageHint }),
  covert: DO("첩보 행동: 대상 지역에 있는 상대 플레이어의 영향력 2개를 봇 영향력 2개로 교체한다. (대상의 수도 우선)", "fin", {
    fx: () => [fx.add("influence", 2)], hint: "첩보 행동이므로 인간 플레이어는 방첩 행동 카드로 무효화할 수 있습니다(그러면 장부에서 영향력 항목을 지우세요)."
  }),
  add2free: NUM("이번 차례에 영향력이 놓이지 않은 지역에 영향력 2개를 놓는다. 실제로 놓은 영향력은 몇 개인가?", "peace6", {
    min: 0, max: 2, def: x => { const d = typeof infDef === "function" ? infDef(x, "free") : null; return d != null ? d : 2; }, fx: (x, n) => n ? [fx.add("influence", n)] : [], hint: "대상의 지역 우선, 그다음은 봇에게 인접한 지역."
  }),
  peace6: Q("평화 상태이며 남은 봇 파워가 6 이상인가?", "chart2", "fin", { auto: x => !x.war && x.p.bpLeft >= 6, warCheck: true }),
  chart2: TARGET("dip", "space2", { store: "dtarget2", none: "fin", note: "이번 차례에 이미 지정된 대상이라면 무효로 답한다. (차트에서 고른 대상은 자동으로 건너뛴다)" }),
  space2: Q("대상 지역에 빈 공간이 있는가?", "less", "chart2"),
  less: Q("대상의 기본 조세 수입보다 적은 영향력을 보유하고 있는가?", "pay2", "chart2"),
  pay2: NUM(x => `봇 파워 2를 지불해 대상 국가의 지역에 영향력 ${2 + infBonus(x)}개를 놓는다. 실제로 놓은 영향력은 몇 개인가?`, "fin", {
    min: 0, max: 6, def: x => { const d = typeof infDef === "function" ? infDef(x, "tgt") : null; return d != null ? d : 2 + infBonus(x); }, fx: (x, n) => [fx.spend(2), ...(n ? [fx.add("influence", n)] : [])], hint: INF_EXTRA
  }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 해상 행동 (12쪽) */
chart("naval", "해상 행동", 12, "hostile", {
  hostile: Q("봇의 항구나 함선에 인접한 적대적 해상 구역이 있는가?", "battleShip", "port", {
    auto: x => x.war ? undefined : false, warCheck: true,
    hint: x => x.p.QFTNW ? "" : "{봇}에게 신대륙 탐험이 없으므로 먼 대륙 해상 구역은 무시합니다."
  }),
  battleShip: DO("그러한 해상 구역에 함선을 놓는다. (봇의 항구에 인접한 곳 우선, 그다음은 가나다순)", "nb", { fx: () => [fx.flag("placedShip", true)] }),
  nb: CALL("navalBattle", "fin"),
  port: Q("봇의 항구에 인접했으며, 봇의 함선이 없는 해상 구역이 있는가?", "place", "five"),
  five: Q("중앙 지도에 함선이 5척 이상 있는가?", "pirate", "free"),
  free: Q("중앙 지도의 해상 구역 중, 봇 함선이 없고 봇 함선에 인접한 구역이 있는가?", "place", "trade"),
  place: DO("그러한 해상 구역에 함선을 놓는다. (무역소에 가장 많이 인접한 곳 우선, 그다음은 가나다순)", "pirate", { fx: () => [fx.flag("placedShip", true)] }),
  pirate: Q("해적에 인접한 봇 함선이 있는가?", "rmPirate", "trade"),
  rmPirate: DO("그러한 무역소에서 해적을 제거한다. (자신의 상인이 있는 무역소 우선, 그다음은 상인이 가장 적은 곳)", "fin"),
  trade: DO("무역 카드를 뽑는다. 이 카드의 무역소에서 거래할 요건을 갖춘 봇은 거래 가능한 무역소 중 가장 위쪽 무역소에서 거래한다(내륙 무역소라면 봇에게 인접한 지방이 있어야 함). 먼 대륙 무역소는 봇 파워 3, 그 밖에는 봇 파워 2를 얻고, 그 무역소의 해적 수만큼 줄어든다.", "tradeBots", {
    hint: "인간 플레이어는 거래 요건을 갖춘 무역소에 상인이 있다면 무역 수입을 거둘 수 있고, 그렇게 거래한 플레이어 1명당 이 행동을 처리하는 봇은 위신 2를 얻습니다(임무 없이 플레이 중이면 위신 없음)."
  }),
  tradeBots: { t: "botNums", text: "이 무역 카드로 각 봇이 얻은 봇 파워를 입력한다.", next: "humTr", choices: [0, 1, 2, 3], def: x => typeof tradeBotDefaults === "function" ? tradeBotDefaults(x) : null, fx: (x, map) => Object.entries(map).filter(([, v]) => v > 0).map(([n, v]) => fx.gain(v, n)) },
  humTr: NUM("이 무역 카드에서 무역 수입을 거둔 인간 플레이어는 몇 명인가? (1명마다 {봇} 위신 2)", "merch", {
    min: 0, max: x => x.g.humanPlayersNum || 0, def: x => typeof humTradeDef === "function" ? humTradeDef(x) : 0,
    skip: x => !(x.g.humanPlayersNum > 0), skipTo: "merch",
    fx: (x, n) => n > 0 && !scNoPrestige(x.g, x.actor) ? [fx.pres(botId(x.actor), 2 * n)] : [],
    hint: "인간 플레이어는 이 카드에서 거래 요건(수도와 연결)을 갖춘 무역소에 상인이 있다면 무역 수입을 거둘 수 있고, 그렇게 거래한 1명마다 이 행동을 처리하는 봇이 위신 2를 얻습니다. 인간 플레이어들이 임무 없이 플레이 중이면 봇은 위신을 얻지 않으니 0으로 두세요(1인&봇 규칙서 12쪽 주석 3)."
  }),
  merch: DO("봇 파워를 얻은 봇들의 상인을 카드의 유효한 무역소 중 맨 위로 옮긴다.", "placed"),
  placed: Q("{봇}이 이번 차례에 함선을 놓았는가?", "fin", "exp", { auto: x => x.f.placedShip ? true : undefined }),
  exp: Q("탐험 가능한 해상 구역 안이나 그 인접 구역에 함선이 있고, 식민지 영유권이 3 미만인가?", "toExplore", "fin", { auto: x => x.p.colonialClaims >= 3 ? false : undefined }),
  toExplore: JUMP("explore"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 교황청 행동 (12쪽) */
chart("papal", "교황청 행동", 12, "cath", {
  cath: Q("{봇}의 국교가 가톨릭인가?", "unc", "second", {
    auto: x => (x.g.inactivePapalCuria || !(x.p.religion === "Catholic" || x.p.religion === "Counter-reformed")) ? false : true,
    hint: "반종교개혁도 가톨릭 계열로 봅니다. 교황청을 쓰지 않는 시나리오라면 아니오입니다."
  }),
  unc: Q("{봇}이 단독 교황 통제자인가?", "age12", "exPossible", {
    auto: x => curiaOn(x.g) ? (scPapalAsSole(x.g) ? cuCtrl(x.g) === botId(x.actor) : cuSole(x.g) === botId(x.actor)) : x.g.papalController === x.actor ? (scPapalAsSole(x.g) ? true : undefined) : false,
    hint: x => curiaOn(x.g) ? `교황청 추기경 트랙: ${cuSeqText(x.g)}. 추기경 2개 이상으로 동률 없이 가장 많으면 단독 교황 통제자입니다.` : scPapalAsSole(x.g) ? "시나리오 S2-06: 이 질문을 ‘교황 통제자인가?’로 봅니다 (시나리오 2 책자 13쪽)." : "다른 상대보다 추기경이 많고 2명 이상이어야 단독 교황 통제자입니다."
  }),
  age12: Q("제1시대나 제2시대인가?", "muslim", "second", { auto: x => x.g.age <= 2 }),
  muslim: Q("이슬람 국가가 소유한 지방이 2곳 이상인 지역에 인접했으며, 활성화된 파문이나 십자군이 없는가?", "crusade", "cathOpp"),
  crusade: DO("그러한 지역에 십자군 토큰과 영유권을 놓는다. 위신 1을 얻는다. 가능하다면 유닛 2를 징병한다. (봇의 지방이 있는 지역 우선)", "crusTarget"),
  crusTarget: PICK("군사 행동으로 이동한다: 유효한 십자군 대상을 고르고 곧바로 전쟁 선포 단계로 넘어간다.", x => opponentOptions(x, [NPR_OPT]), "toDow", { store: "target", hint: "십자군 대상은 이슬람 국가여야 합니다." }),
  toDow: JUMP("military", { entry: "dow" }),
  cathOpp: Q("가톨릭 상대 플레이어가 있으며, 활성화된 파문이나 십자군이 없는가?", "excom", "second"),
  exPossible: Q("제1·2시대의 교황 통제자이며, 파문으로 상대 플레이어의 추기경을 제거할 수 있는가?", "excom", "cardinal", {
    auto: x => (x.g.papalController === x.actor && x.g.age <= 2) ? (curiaOn(x.g) && !cuOppCards(x.g, botId(x.actor)).length ? false : undefined) : false,
    hint: x => `교황청에 상대의 추기경이 있고, 지도에 활성화된 파문이나 십자군 토큰이 없어야 합니다.${curiaOn(x.g) ? ` 교황청 추기경 트랙: 파문으로 제거할 수 있는 상대 추기경 — ${cuOppCards(x.g, botId(x.actor)).map(id => cuName(x.g, id)).join(", ") || "없음"}(로마 추기경은 파문으로 잃지 않음).` : ""}`
  }),
  excom: PICK("상대 플레이어를 파문한다. 누구를 파문하는가?", x => opponentOptions(x), "excomDo", {
    store: "excom", oppRoll: "any", hint: "가톨릭 상대 플레이어 중에서 고릅니다."
  }),
  excomDo: DO(x => `${x.f.excom ? x.f.excom.label : "상대"}의 수도에 파문 토큰을 놓는다. 그 상대는 위신 1과 추기경 1을 잃고 가톨릭 지역에서 영향력 4개를 버려야 한다.`, "fin", {
    fx: x => x.f.excom && x.f.excom.type === "bot" ? [fx.add("cardinals", -1, x.f.excom.nation), fx.add("influence", -4, x.f.excom.nation)] : x.f.excom && x.f.excom.type === "human" && curiaOn(x.g) ? [fx.cu("rm", [x.f.excom.v])] : []
  }),
  cardinal: PICK("교황청 1번 공간에 {봇}의 추기경을 놓는다. 밀려나서 추기경을 잃은 쪽은 누구인가?", x => [{ v: "none", type: "none", label: "없음 또는 인간 플레이어" }, ...x.bots.filter(b => b.nation !== x.actor && b.cardinals > 0).map(b => ({ v: "bot:" + b.nation, type: "bot", nation: b.nation, label: x.botName(b.nation) }))], "newPc", {
    store: "bumped", fx: (x, o) => [fx.add("cardinals", 1), ...(o.type === "bot" ? [fx.add("cardinals", -1, o.nation)] : [])],
    skip: x => curiaOn(x.g), skipTo: "cardT"
  }),
  /* v76: 교황청 추기경 트랙을 추적하면 밀려나는 추기경은 트랙이 정한다 */
  cardT: DO(x => `교황청 1번 공간에 {봇}의 추기경을 놓는다. ${cuAddPreview(x.g, botId(x.actor))}`, "newPc", {
    fx: x => [fx.flag("pcBefore", x.g.papalController), fx.add("cardinals", 1)]
  }),
  newPc: Q("이제 {봇}이 교황 통제자인가?", "pcYes", "fin", {
    auto: x => curiaOn(x.g) ? (x.g.papalController === x.actor && x.f.pcBefore !== x.actor) : x.g.papalController === x.actor ? false : undefined,
    yesFx: x => [fx.game("papalController", x.actor)], hint: x => curiaOn(x.g) ? `교황청 추기경 트랙: ${cuSeqText(x.g)}. 추기경이 가장 많은 플레이어(동률이면 가장 왼쪽)가 교황 통제자입니다.` : "추기경이 가장 많은 플레이어가 교황 통제자입니다."
  }),
  pcYes: DO("{봇}이 새 교황 통제자가 된다. 자신의 국가에 파문 토큰이 있다면 제거한다.", "fin"),
  second: END("none"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 탐험 행동 (13쪽) */
chart("explore", "탐험 행동", 13, "c3", {
  c3: Q("식민지 영유권이 3 이상인가?", "conn", "adjProv", { auto: x => x.p.colonialClaims >= 3 }),
  adjProv: Q("'1'이 적힌 빈 영토 중 봇의 지방에 인접한 곳이 있는가?", "die", "qftnw", { hint: "이미 봇의 영유권이 있는 영토는 무시합니다." }),
  qftnw: Q("'신대륙 탐험' 발상을 보유했는가?", "adjShip", "colEv", { auto: x => x.p.QFTNW }),
  adjShip: Q("'1'이 적힌 빈 영토 중 봇의 함선에 인접한 곳이 있는가?", "die", "canShip", { hint: "이미 봇의 영유권이 있는 영토는 무시합니다." }),
  canShip: Q("탐험할 수 있는 해상 구역에 함선을 놓을 수 있는가?", "shipEx", "closer3"),
  shipEx: DO("그러한 해상 구역에 함선을 놓는다. (가능하다면 새로운 먼 대륙 무역소에 인접한 곳 우선)", "nbq1", { fx: () => [fx.flag("placedShip", true)] }),
  nbq1: Q("해상 전투가 일어나는가?", "nb1", "die", { auto: x => x.war ? undefined : false, warCheck: true }),
  nb1: CALL("navalBattle", "fin"),
  colEv: Q("{봇}이 카스티야(크리스토퍼 콜럼버스) 또는 포르투갈(카자 다 인디아)이고, 아직 이벤트를 선택하지 않았으며, 해당 이벤트가 진열 공간에 공개돼 있는가?", "evPick", "research", {
    auto: x => (["Castile", "Portugal"].includes(x.actorNation) && !x.p.pickedEvent) ? undefined : false
  }),
  evPick: DO("그 이벤트를 선택하고 A 선택지를 고른다. 이 행동의 비용으로 '신대륙 탐험' 연구 비용을 낸 것으로 본다.", "evCoin", {
    fx: () => [fx.set("pickedEvent", true), fx.set("QFTNW", true), fx.add("diploIdeas", 1)]
  }),
  evCoin: Q("그 이벤트에 두카트가 놓여 있는가?", "fin", "fin", { yesFx: () => [fx.gain(1)] }),
  research: DO("비용 없이 '신대륙 탐험' 발상을 연구한다. (평소대로 위신을 얻고 봇의 발상 트랙을 갱신한다)", "fin", {
    fx: () => [fx.set("QFTNW", true), fx.add("diploIdeas", 1)]
  }),
  die: DICE("탐험 주사위를 굴린다.", [
    { when: ["1"], label: "1", next: "match" }, { when: ["2"], label: "2", next: "match" },
    { when: ["2☠", "3☠"], label: "해골", next: "bp2" }
  ], { faces: ["1", "1", "1", "2", "2☠", "3☠"] }),
  bp2: Q("남은 봇 파워가 2 이상인가?", "pay1", "rmShip", { auto: x => x.p.bpLeft >= 2 }),
  pay1: DO("봇 파워 1을 지불한다.", "match", { fx: () => [fx.spend(1)] }),
  rmShip: DO("먼 대륙에 봇 함선이 있다면 1척을 제거한다. (먼 대륙 해상 구역 이름의 가나다순)", "fin"),
  match: Q(x => `굴림 결과(${x.f.lastDie || "?"})와 일치하고 조건을 갖춘 영토가 있는가?`, "claimT", "distant", { hint: "영토는 봇의 지방이나 함선에 인접해야 하고 굴림 결과의 숫자와 일치해야 합니다." }),
  claimT: DO("조건을 갖춘 영토에 식민지 영유권을 놓는다. 위신 2를 얻는다.", "firstClaim", { fx: () => [fx.add("colonialClaims", 1)] }),
  distant: Q("발견할 조건을 갖춘 먼 대륙 지방이 있는가?", "claimD", "closer3", { hint: "먼 대륙은 봇의 도시나 함선에 인접해야 합니다(13쪽 주석 3)." }),
  claimD: DO("그러한 먼 대륙 지방에 영유권을 놓는다. (봇에게 지상으로 인접한 곳 우선, 그다음은 기본 조세 수입이 가장 높은 먼 대륙 국가)", "firstClaim"),
  firstClaim: DO("먼 대륙에 놓는 첫 영유권이라면, 치워 둔 무역 카드 중 그 먼 대륙 번호와 일치하는 카드를 모두 무역 덱에 섞어 넣는다.", "fin"),
  closer3: Q("함선을 1척 놓으면 탐험 가능한 새 해상 구역에서 3칸 안에 들어가는가?", "shipNear", "conn"),
  shipNear: DO("해당하는 해상 구역에 함선을 놓는다. (최단 거리 우선)", "nbq2", { fx: () => [fx.flag("placedShip", true)] }),
  nbq2: Q("해상 전투가 일어나는가?", "nb2", "fin", { auto: x => x.war ? undefined : false, warCheck: true }),
  nb2: CALL("navalBattle", "fin"),
  conn: Q("식민지 영유권과 수도 지역이 봇의 지방이나 함선이 놓인 지역으로 끊김 없이 연결되는가?", "col2", "closerConn", { auto: x => x.p.colonialClaims < 1 ? false : undefined }),
  col2: Q("개척자가 2 이상인가?", "toCol", "gainCol", { auto: x => x.p.colonists >= 2 }),
  toCol: JUMP("colonize"),
  gainCol: DO("봇 파워 1과 개척자 1을 얻는다.", "fin", { fx: () => [fx.gain(1), fx.add("colonists", 1)] }),
  closerConn: Q("함선을 1척 놓으면 끊김 없는 연결에 가까워지는가?", "shipNear", "discard", { auto: x => x.p.colonialClaims < 1 ? false : undefined }),
  discard: DO(x => `위신 ${2 + x.p.colonists}(2 + 개척자 수)를 얻는다. 봇의 개척자와 식민지 영유권을 모두 버린다.`, "fin", {
    fx: x => [fx.add("colonists", -x.p.colonists), fx.add("colonialClaims", -x.p.colonialClaims)]
  }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 스파이 행동 (13쪽) */
chart("spy", "스파이 행동", 13, "warOpp", {
  warOpp: Q("{봇}이 상대 플레이어와 전쟁 중인가?", "pickWar", "warNpr", { auto: x => !x.war ? false : (warsOf(x.g, botId(x.actor)).length ? true : undefined), warCheck: true }),
  pickWar: PICK("전쟁 중인 상대를 대상으로 선택한다.", x => { const all = opponentOptions(x); const w = all.filter(o => o.war); return w.length ? w : all; }, "u3", { store: "spyTarget", oppRoll: "war" }),
  u3: Q("대상 상대 플레이어에게 소요가 모두 3 이상 있는가?", "rebel", "add2"),
  rebel: DO(x => `첩보 행동: ${x.f.spyTarget ? x.f.spyTarget.label : "대상"}이(가) 반군 주사위를 굴려야 한다.`, "rebelBp"),
  rebelBp: Q(x => `${x.f.spyTarget ? x.f.spyTarget.label : "대상 봇"}의 굴림에 봇 파워 손실 결과가 하나라도 나왔는가?`, "fin", "fin", {
    skip: x => !(x.f.spyTarget && x.f.spyTarget.type === "bot"),
    yesFx: x => [fx.lose(1, x.f.spyTarget.nation)],
    hint: "주사위를 몇 개 굴리든 한 번의 굴림에서 봇이 잃는 봇 파워는 최대 1입니다."
  }),
  warNpr: Q("{봇}이 NPR과 전쟁 중인가?", "toMil", "pickAny", { auto: x => x.war ? undefined : false, warCheck: true }),
  toMil: JUMP("military"),
  pickAny: PICK("상대를 대상으로 선택한다.", x => opponentOptions(x), "add2", { store: "spyTarget", oppRoll: "plain" }),
  add2: DO(x => `첩보 행동: ${x.f.spyTarget ? x.f.spyTarget.label : "대상"}의 지방에 소요 2를 더한다. (대규모 지방 우선, 그다음은 가나다순)`, "fin", { hint: "첩보 행동이므로 인간 플레이어는 방첩 행동 카드로 무효화할 수 있습니다." }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 소요 행동 (14쪽) */
const SUPPRESS_RULE = "소요 진압(규칙서 17쪽): 자신의 도시·종속국의 소요만 진압합니다. 적 유닛이나 반군이 있는 지역의 지방, 플레이어가 점령한 지방, 적이 점령한 지방은 진압할 수 없습니다. 점령한 지방은 소유한 지방이 아니므로(규칙서 4쪽) 봇 소요 행동에서도 뺍니다.";
chart("unrest", "소요 행동", 14, "has", {
  has: Q("{봇}이 소요가 있는 지방을 소유했는가?", "rm", "core", { hint: SUPPRESS_RULE }),
  rm: DO("봇이 소유한 지방 2곳에서 소요를 제거한다. (수도 우선, 그다음은 대규모 지방)", "fin", { hint: SUPPRESS_RULE }),
  core: Q("핵심 토큰이 2개 미만이며, 핵심 토큰을 놓을 수 있는가?", "place", "higher", { hint: "핵심 토큰을 놓으려면 그 지역의 지방을 모두 소유하고, 그중 하나 이상이 아직 핵심 지방이 아니어야 합니다." }),
  place: DO("조건을 갖춘 지역 중 조세 가치 합계가 가장 높은 지역에 핵심 토큰을 놓는다. (그 지역의 다른 봇 영유권은 모두 제거)", "fin"),
  higher: Q("조건을 갖춘 지역 중, 핵심 토큰이 있는 다른 모든 지역보다 조세 가치가 높은 지역의 지방을 모두 소유하고 있는가?", "move", "second"),
  move: DO("조세 가치 합계가 가장 낮은 지역에서 핵심 토큰을 제거하고, 조건을 갖춘 지역 중 조세 가치 합계가 가장 높은 지역에 놓는다. (그 지역의 다른 봇 영유권은 모두 제거)", "fin"),
  second: END("none"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 개종 행동 (14쪽) */
chart("convert", "개종 행동", 14, "dis", {
  dis: Q("종교 저항이 있는 지역이 있는가?", "flip", "second"),
  flip: Q("가톨릭이면서 모든 지역이 개신교인가, 또는 그 반대인가?", "change", "own"),
  change: PICK("국교를 다수 종교로 바꾼다. 봇 파워 1을 얻는다. (위신 3과 왕실 결혼 1을 잃고, 영향력 5개를 옮기고, 소요를 더하고 반군 주사위를 굴린다)", x => ["Catholic", "Counter-reformed", "Protestant", "Orthodox", "Muslim", "Shia", "Revolutionary"].filter(r => r !== x.p.religion).map(r => ({ v: r, type: "religion", label: x.relName(r) })), "fin", {
    store: "newRel", fx: (x, o) => [fx.set("religion", o.v), fx.gain(1)], hint: "규칙서 13쪽 국교 변경 절차와 같습니다."
  }),
  own: Q("저항이 있는 지역의 모든 지방이 봇 소유이거나, 국교가 같은 국가 소유인가?", "conv", "second"),
  conv: DO("그 지역을 국교로 개종한다. 위신 2를 얻는다. (조세 가치가 가장 높은 자신의 지방이 있는 지역 우선)", "fin"),
  second: END("none"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 초점 행동 (14쪽) */
const FOCUS_KO = { Economics: "경제", Expansion: "확장", Politics: "정치", Warfare: "전쟁" };
chart("focus", "초점 행동", 14, "has", {
  has: Q("초점 공간에 이미 큐브가 있는가?", "moveSame", "moveNew", { auto: x => (x.p.focus && x.p.focus !== "none" && x.p.focusCubes > 0) }),
  moveSame: DO(x => `${scFocusFree(x.g, x.actor) ? "공급처의 봇 파워 큐브 1개를" : "사용한 봇 파워 큐브를"} ${FOCUS_KO[x.p.focus] || ""} 초점 공간에 놓는다.`, "full", {
    fx: x => [...(scFocusFree(x.g, x.actor) ? [] : [fx.add("bpSpent", -1)]), fx.add("focusCubes", 1)], hint: x => scFocusHint(x)
  }),
  moveNew: DO(x => `${scFocusFree(x.g, x.actor) ? "공급처의 봇 파워 큐브 1개를" : "사용한 봇 파워 큐브를"} 카드에 적힌 ${FOCUS_KO[x.focusType] || ""} 초점 공간에 놓는다.`, "aside", {
    fx: x => [...(scFocusFree(x.g, x.actor) ? [] : [fx.add("bpSpent", -1)]), fx.set("focus", x.focusType), fx.set("focusCubes", 1)], hint: x => scFocusHint(x)
  }),
  full: Q(x => `이제 이 초점 공간에 큐브가 ${x.d.focus}개 있는가?`, "milestone", "aside", { auto: x => x.p.focusCubes >= x.d.focus, hint: "필요한 큐브 수는 난이도에 따라 다릅니다(쉬움 3, 그 밖 2)." }),
  milestone: Q(x => `${FOCUS_KO[x.p.focus] || ""} 초점과 일치하는 목표가 지금 공개돼 있는가?`, "achieve", "p3"),
  achieve: DO("초점과 일치하는 목표를 달성한다. 봇 파워 2를 얻고 평소처럼 위신을 얻는다.", "clear", { fx: () => [fx.gain(2)] }),
  p3: DO("위신 3을 얻는다.", "clear"),
  clear: DO("그 초점 공간의 큐브를 모두 버린다.", "aside", { fx: () => [fx.set("focus", "none"), fx.set("focusCubes", 0)] }),
  aside: DO("이 봇 카드를 현재 시대가 끝날 때까지 치워 둔다.", "fin"),
  fin: END("done")
});

/* ---------------------------------------------------------------- 발상 행동 (14쪽) */
const IDEA_BY_FOCUS = { Expansion: "admin", Politics: "diplo", Warfare: "mil" };
const IDEA_KO = { admin: "행정", diplo: "외교", mil: "군사" };
chart("idea", "발상 행동", 14, "fq", {
  fq: Q(x => `경제 외의 초점 공간에 큐브가 있는가?${x.p.focus && x.p.focus !== "none" ? ` (지금: ${FOCUS_KO[x.p.focus]})` : ""}`, "useFocus", "roll", {
    auto: x => !!(x.p.focus && x.p.focus !== "none" && x.p.focus !== "Economics" && x.p.focusCubes > 0)
  }),
  useFocus: { t: "setIdea", from: "focus", next: "avail" },
  roll: DICE("주사위를 굴려 발상 유형을 정한다.", [
    { when: [1, 2], label: "1–2 행정", next: "tAdmin" }, { when: [3, 4], label: "3–4 외교", next: "tDiplo" }, { when: [5, 6], label: "5–6 군사", next: "tMil" }
  ]),
  tAdmin: { t: "setIdea", type: "admin", next: "avail" },
  tDiplo: { t: "setIdea", type: "diplo", next: "avail" },
  tMil: { t: "setIdea", type: "mil", next: "avail" },
  avail: Q(x => `연구할 수 있는 ${IDEA_KO[x.f.ideaType] || ""} 발상이 진열돼 있는가?`, "research", "allDone", { hint: "봇이 이미 연구한 발상만 연구할 수 없습니다." }),
  allDone: Q("진열된 발상을 {봇}이 이미 모두 연구했는가?", "none", "roll", { hint: "보조 단계: 모두 연구했다면 이 행동은 효과가 없습니다. 아니라면 유형을 다시 굴립니다." }),
  none: END("none"),
  research: DO(x => `${IDEA_KO[x.f.ideaType] || ""} 발상 하나를 연구한다. 봇 매트 발상 트랙의 해당 칸에 표시 마커를 놓고 평소처럼 위신을 얻는다. (연구하지 않은 발상 우선, 그다음은 무작위)`, "qq", {
    fx: x => [fx.add(x.f.ideaType + "Ideas", 1)]
  }),
  qq: Q("방금 연구한 발상이 '신대륙 탐험'인가?", "q1", "fin", { auto: x => (x.f.ideaType !== "diplo" || x.p.QFTNW) ? false : undefined }),
  q1: DO("{봇}은 이제 신대륙 탐험을 보유한다.", "fin", { fx: () => [fx.set("QFTNW", true)] }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 지상 전투 (16쪽) */
chart("land", "봇 지상 전투 처리", 16, "pr", {
  pr: Q("적 중에 플레이어 국가가 있는가?", "atk", "npr"),
  atk: Q("{봇}이 공격측인가?", "multi", "general"),
  multi: Q("여러 플레이어 국가를 상대하는가?", "primary", "home"),
  primary: DO("주요 방어국을 정한다. (1인&봇 규칙서 5쪽: 봇끼리라면 가장 큰 군대를 가진 봇, 인간 플레이어가 있으면 인간 플레이어)", "home"),
  home: Q("(주요) 방어국 영토에서 전투가 벌어지는가?", "general", "milIdea"),
  general: DO("인간 플레이어는 장군을 임명할 수 있다.", "milIdea"),
  milIdea: DO("군사 발상을 처리한다. (예: '귀족 기사단')", "round"),
  round: DO(x => `인간 플레이어는 전투 행동을 할 수 있다. 전투 주사위를 굴린다: 인간 플레이어는 평소대로, {봇}은 보병 주사위 ${x.p.milIdeas > 0 ? 6 : 5}개(군사 발상 ${x.p.milIdeas > 0 ? "1개 이상" : "없음"}). 사상자는 평소대로 처리한다(규칙서 27쪽). 인간 플레이어의 장군은 봇이 굴린 ‘보병 두 개’ 아이콘 2개마다 병약 토큰 1개를 받는다.`, "anyBot", {
    hint: "봇의 유닛은 모두 보병으로 봅니다. 봇은 군사 카드나 장군을 쓰지 않고 퇴각하지 않습니다. ‘보병 두 개’ 아이콘은 보병 아이콘에 실선 보병이 붙은 면입니다(규칙서 27쪽)."
  }),
  anyBot: Q("봇 쪽에 남은 유닛이 있는가?", "both", "humanWin"),
  both: Q("양쪽 모두 남은 유닛이 있는가?", "round", "win"),
  humanWin: DO("인간 플레이어는 활성 플레이어라면, 이번이 차례의 첫 승리일 때 군사력 1을 받는다. 패배한 군대를 지도에서 제거한다.", "lose"),
  npr: DO(x => `전투 주사위를 굴린다: 적대 유닛 수만큼 보병 주사위를 굴린다. 나온 보병 아이콘(한 개짜리·‘보병 두 개’ 모두) 하나마다 {봇}의 유닛 1개가 사상한다.`, "left"),
  left: Q("{봇}에게 남은 유닛이 있는가?", "nprWin", "nprLose"),
  nprWin: DO("반군과 NPR 유닛을 모두 제거한다.", "win"),
  nprLose: DO("NPR 유닛을 모두 제거한다. 반군은 봇 군대 원래 유닛 수의 절반만큼 제거한다. 봇 군대를 지도에서 제거한다.", "lose"),
  win: DO("{봇}이 승리했다. 패배한 군대를 지도에서 제거한다.", "first", { fx: () => [fx.set("availableManpower", true)] }),
  first: FIRST_WIN("assault"),
  assault: Q("이 지역에 적 비플레이어 국가의 지방이 있는가?", "assaultDo", "after", {
    skip: x => !scSiegeAssault(x.g, x.actor), hint: "시나리오 S4-08 봇 공성 강습 (운명을 거슬러 시나리오 4 책자 18쪽)."
  }),
  assaultDo: DO("봇 공성 강습: 봇 파워 1을 지불하고 그 지역의 모든 적 비플레이어 국가 지방을 즉시 공성한다.", "after", { fx: () => [fx.spend(1)] }),
  after: Q("{봇}의 군대가 현재 지역에서 공성할 수 있는가?", "inv", "inv", { yesFx: () => [fx.set("canSiege", true)], noFx: () => [fx.set("canSiege", false)] }),
  inv: Q("{봇} 자신의 지역에 아직 침략군이 있는가?", "w", "w", {
    auto: byBoard("land", "inv", x => x.p.enemyInside ? undefined : false),
    yesFx: () => [fx.set("enemyInside", true)], noFx: () => [fx.set("enemyInside", false)]
  }),
  w: END("win"),
  lose: DO("{봇}의 패배다.", "l", { fx: () => [fx.set("canSiege", false), fx.set("availableManpower", true)] }),
  l: END("lose")
});

/* ---------------------------------------------------------------- 해상 전투 (16쪽) */
chart("navalBattle", "봇 해상 전투 처리", 16, "pr", {
  pr: Q("적 중에 플레이어 국가가 있는가?", "atk", "npr"),
  atk: Q("{봇}이 공격측인가?", "multi", "admiral"),
  multi: Q("여러 플레이어 국가를 상대하는가?", "primary", "cards"),
  primary: DO("주요 방어국을 정한다. (1인&봇 규칙서 5쪽) 주요 방어국에게 아군 NPR 함선 3척이 더 있는 것으로 봅니다.", "cards"),
  admiral: DO("인간 플레이어는 제독을 임명할 수 있다.", "cards"),
  cards: DO(x => `인간 플레이어는 적용할 수 있는 전투 행동을 할 수 있다. 전투 주사위를 굴린다: 인간 플레이어는 굴리지 않고, {봇}은 포병 주사위 ${x.p.diploIdeas > 0 ? 2 : 1}개(외교 발상 ${x.p.diploIdeas > 0 ? "1개 이상" : "없음"})에 인접한 봇 함선 1척마다 1개를 더 굴린다. 인간 플레이어가 제독이 있거나 전투 행동을 했다면 1개를 덜 굴린다. 전투 해상 구역에 면한 봇 항구 2개마다 확정 명중 1을 더한다.`, "hits", {
    hint: "봇은 굴린 대포마다 명중 1. 봇이 소유한 인접 항구 2개마다, 그리고 봇의 아군으로 참전한 NPR 함선 2척마다 대포 결과 1개가 나온 것으로 봅니다(주사위를 더 굴리는 것이 아니라 확정 명중)."
  }),
  hits: Q("상대도 봇인가? (봇 대 봇)", "bvb", "human"),
  bvb: DO("두 봇이 전투 주사위를 굴린다. 명중 = 굴린 대포 결과 수 + 확정 명중(면한 봇 항구 2개마다 1).", "bvbWin"),
  /* 1인&봇 규칙서 5·16쪽: 명중이 적게 나온 봇의 함선을 제거하고, 동률이면 다시 굴린다 */
  bvbWin: PICK("명중을 비교한다. 명중이 적게 나온 봇의 함선을 제거하고, 동률이면 다시 굴린다.", () => [
    { label: "{봇}의 명중이 더 많다", sub: "상대 봇의 함선을 제거한다 — {봇} 승리", next: "win" },
    { label: "상대 봇의 명중이 더 많다", sub: "{봇}의 함선을 제거한다 — {봇} 패배", next: "lose" },
    { label: "동률", sub: "두 봇이 전투 주사위를 다시 굴린다", next: "bvbRe" }
  ], "win"),
  bvbRe: DO("동률이므로 두 봇이 전투 주사위를 다시 굴린다(1인&봇 규칙서 5쪽). 주사위 수와 확정 명중은 그대로다.", "bvbWin"),
  human: DO("인간 플레이어는 사상자를 처리한다. 제독은 봇이 굴린 ‘보병 두 개’ 아이콘 2개마다 병약 토큰 1개를 받는다. (명중은 함선 유형마다 번갈아 배정)", "hShips"),
  hShips: Q("인간 플레이어에게 함선이 남아 있는가?", "hWin", "win"),
  hWin: DO("인간 플레이어는 활성 플레이어라면, 이번이 차례의 첫 승리일 때 군사력 1을 받는다. 전투 행동을 했거나 제독이 있다면 소형선 1척을 나포한다. 봇 함선을 제거한다.", "lose"),
  npr: DO("전투 주사위를 굴린다: 적대 함선 수만큼 포병 주사위를 굴린다.", "nprRes"),
  nprRes: Q("대포 결과가 인접한 봇 항구 수 + 2 이상인가?", "nprLose", "win"),
  nprLose: DO("봇 함선을 제거한다.", "lose"),
  win: DO("{봇}이 승리했다.", "first"),
  first: FIRST_WIN("w"),
  w: END("win"),
  lose: END("lose")
});

/* ---------------------------------------------------------------- 봇 평화 처리 (15쪽) */
chart("peace", "봇 평화 처리", 15, "scNote", {
  scNote: SRC("시나리오 2 책자 9쪽", DO("시나리오 S2-04 2라운드: 어느 한쪽이 완전한 승리를 거두지 않는 한 봇은 평화 조약을 제시하지도 수락하지도 않는다. 완전한 승리가 아니라면 평화를 제안·집행하지 않는 쪽으로 답한다.", "enemy", {
    skip: x => !scNoPeaceRound(x.g), hint: "시나리오 2 책자 9쪽."
  })),
  enemy: PICK(x => `${PEACE_STAGE_KO[x.f.peaceStage] ? `[${PEACE_STAGE_KO[x.f.peaceStage]}] ` : ""}{봇}이 처리할 전쟁의 적은 누구인가?`, x => opponentOptions(x, [NPR_OPT], { peace: true }), "auto", { store: "enemy", hint: "평화 처리에서는 적에게 남은 지방이 없어도 전쟁 중으로 봅니다(1인&봇 규칙서 3쪽)." }),
  auto: Q("자동 무조건 평화인가?", "endWar", "autoNo", {
    auto: x => x.f.peaceStage === "total" || x.f.peaceStage === "rest" ? false : undefined,
    hint: "양측 누구도 적의 지방(적의 종속국·활성 동맹 포함)을 점령하지 않았다면 자동 무조건 평화입니다. 평화 처리 1단계에서 모두 끝냅니다(규칙서 29쪽)."
  }),
  autoNo: DO("이 전쟁은 자동 무조건 평화가 아니다. 2단계(완전한 승리) 또는 3단계(미종식 전쟁)에서 처리한다.", "more", {
    skip: x => x.f.peaceStage !== "auto", skipTo: "total"
  }),
  endWar: DO("전쟁을 끝낸다. 플레이어 국가(봇 포함)는 각각 위신 1을 잃는다.", "truce"),
  total: Q("NPR 적을 상대로 완전한 승리를 거뒀는가?", "annex", "tGate", { auto: x => x.f.enemy && x.f.enemy.type !== "npr" ? false : undefined, hint: "봇이 NPR의 수도와, 전쟁 전 NPR 전력의 절반 이상 조세 가치를 지닌 지방들을 점령해야 합니다." }),
  /* 2단계(완전한 승리)에서는 완전한 승리를 거둔 전쟁만 처리하고 나머지는 3단계로 미룬다 */
  tGate: DO("완전한 승리가 아니므로 이 전쟁은 3단계(미종식 전쟁)에서 처리한다.", "more", {
    skip: x => !(x.f.peaceStage === "total" && (!x.f.enemy || x.f.enemy.type === "npr")), skipTo: "tPR"
  }),
  tPR: Q("{봇}이 이 적을 상대로 완전한 승리를 거뒀는가?", "human", "tGate2", {
    skip: x => x.f.peaceStage !== "total", skipTo: "human",
    hint: "적 하나가 명목상 소유한 모든 지방을 점령했고, 그 적에게 남은 지상 유닛이 없어야 합니다(규칙서 29쪽). 적의 활성 동맹은 따로 봅니다."
  }),
  tGate2: DO("완전한 승리가 아니므로 이 전쟁은 3단계(미종식 전쟁)에서 처리한다.", "more"),
  annex: DO("적이나 봇이 지배하는, 적이 명목상 소유한 모든 지방을 합병한다(지방 토큰을 놓는다). 점령당하지 않은 종속국은 NPR로 분리된다. 합병한 지방의 조세 가치만큼 위신을 얻는다. (합병된 지방의 다른 토큰은 모두 제거)", "truce"),
  human: Q("인간 플레이어와 전쟁 중인가?", "surr", "bot", { auto: x => x.f.enemy ? x.f.enemy.type === "human" : undefined }),
  surr: Q("적 플레이어 국가가 항복하는가?", "surrDo", "army2"),
  surrDo: DO("모든 지방을 적법한 소유국에 반환한다. 봇은 위신 2를 얻고, 적은 위신 2를 잃는다. 추가로 봇은 적에게 반환한 조세 가치 1마다 위신 2를 얻고, 적은 같은 양을 잃는다(최대 12).", "truce"),
  army2: Q("군대의 전력이 적 플레이어 국가가 배치한 지상 유닛의 두 배 이상인가?", "small", "occLow", { hint: "봇의 지방이 없는 먼 대륙에 있는 유닛은 세지 않습니다." }),
  small: Q("적 플레이어 국가의 현재 조세 수입이 8 미만이며, 그 국가에게 점령당한 봇의 지방이 없는가?", "ret5", "occHigh"),
  ret5: DO("조세 가치 최대 5인 지방들(수도 포함)을 적에게 반환한다. 반환한 조세 가치 1당 위신 2를 얻는다.", "truce"),
  bot: Q("또 다른 봇과 전쟁 중인가?", "botArmy", "npr", { auto: x => x.f.enemy ? x.f.enemy.type === "bot" : undefined }),
  botArmy: Q("군대의 전력이 적 봇의 군대보다 우월한가?", "occHigh", "occLow"),
  npr: Q("NPR과 전쟁 중인가?", "rebels", "done", { auto: x => x.f.enemy ? x.f.enemy.type === "npr" : undefined }),
  rebels: Q("군대의 전력이 봇 지역 안의 반군보다 우월한가?", "occHigh", "unrest2"),
  occHigh: Q("봇이 점령한, 적이 명목상 소유한 지방들의 조세 가치가 적이 점령한 자신의 지방 조세 가치보다 높은가?", "capital", "unrest2"),
  unrest2: Q("영유권이 없는 지역에 소요가 2 이상인가?", "white", "noPeace"),
  noPeace: DO("봇은 평화를 제안하거나 집행하지 않는다.", "more"),
  white: DO("봇이 무조건 평화를 제안한다.", "whiteOk"),
  whiteOk: Q("적이 무조건 평화를 받아들였는가?", "returnAll", "notResolved", { hint: "NPR은 항상 받아들입니다. 적 봇은 평화를 집행할 수 없고 자신의 영유권이 없는 지역에 소요가 2 이상이면 받아들입니다." }),
  returnAll: DO("모든 지방을 적법한 소유국에 반환한다.", "endWar"),
  occLow: Q("봇이 점령한, 적이 명목상 소유한 지방들의 조세 가치가 적이 점령한 자신의 지방 조세 가치보다 높은가?", "keepOffer", "white"),
  keepOffer: DO("봇이 '현재 보드 상태 유지' 조약을 조건으로 평화를 제안한다.", "keepOk"),
  keepOk: Q("적이 평화 조건을 받아들였는가?", "capital", "notResolved", { hint: "적 봇은 양쪽 봇 군대 규모가 같고 양쪽이 점령한 지방의 조세 가치가 같을 때만 받아들입니다." }),
  notResolved: DO("평화가 처리되지 않는다.", "more"),
  capital: Q("적의 수도가 누군가에게 점령당했는가?", "capWho", "occBot"),
  capWho: PICK("수도를 반환한다. 어느 쪽인가?", x => [
    { v: "botReturns", label: "{봇}이 적의 수도를 돌려준다", sub: "봇은 위신 2와 봇 파워 4" },
    { v: "enemyReturns", label: "적이 {봇}의 수도를 돌려준다", sub: "{봇}은 봇 파워 2를 잃는다" },
    { v: "both", label: "서로 수도를 돌려준다" }
  ], "occBot", {
    store: "capital",
    fx: (x, o) => {
      const out = [];
      const enemyBot = x.f.enemy && x.f.enemy.type === "bot" ? x.f.enemy.nation : null;
      if (o.v === "botReturns" || o.v === "both") { out.push(fx.gain(4), fx.pres(botId(x.actor), 2)); if (enemyBot) out.push(fx.lose(2, enemyBot)); }
      if (o.v === "enemyReturns" || o.v === "both") { out.push(fx.lose(2)); if (enemyBot) out.push(fx.gain(4, enemyBot), fx.pres(botId(enemyBot), 2)); }
      return out;
    },
    hint: "수도를 돌려주는 봇은 위신 2와 봇 파워 4를 얻고, 돌려받는 봇은 봇 파워 2를 잃습니다. 인간 플레이어는 평소처럼 두카트 10을 내거나 받습니다. 수도의 소유국이 NPR이면 보상은 공급처에서 받습니다. 패자에게 요구할 수 있는 두카트는 지방 반환 뒤 패전국 전체 조세 수입의 2배까지입니다(규칙서 29쪽)."
  }),
  occBot: Q("적이 점령한 {봇}의 지방이 있는가?", "swap", "keep", { auto: byBoard("peace", "occBot", x => x.p.occupied ? undefined : false) }),
  swap: DO("가능하다면 봇이 점령한 적 지방·종속국과 적이 점령한 봇 지방을 총 조세 가치를 맞춰 서로 바꾼다.", "keep"),
  keep: DO("전쟁을 끝내고 현재 보드 상태를 유지한다. 유지한 적 핵심 지방의 조세 가치만큼 위신을 얻는다.", "truce", { fx: x => typeof keepCapFx === "function" && typeof bHasData === "function" && bHasData() ? keepCapFx(x) : [] }),
  truce: DO("아직 적이 남아 있다면 전쟁 토큰을 휴전 면으로 뒤집는다. 양쪽 플레이어 국가는 지방을 잃은 곳에 영유권을 놓을 수 있다. (봇은 최대 1개)", "claims", {
    fx: x => x.f.enemy ? [...warEnd(x, botId(x.actor), optRole(x.f.enemy)), ...truceStart(x, botId(x.actor), optRole(x.f.enemy))] : []
  }),
  claims: DO("이제 봇이 모든 지방을 소유한 지역에서 봇의 영유권을 제거한다. 제거한 영유권마다 그 지역에서 소요 2를 제거하고 위신 2를 얻는다. 가능하고 핵심 토큰이 2개 미만이라면, 봇 파워 1을 지불해 그곳에 핵심 토큰을 놓는다.", "coreN", { hint: "핵심 토큰이 놓이는 지역의 다른 봇 영유권은 모두 제거합니다." }),
  coreN: NUM("핵심 토큰을 놓느라 지불한 봇 파워는?", "more", { min: 0, max: 2, def: x => (x.f && x.f.corePlaced) || 0, fx: (x, n) => n ? [fx.spend(n)] : [] }),
  more: Q(x => `${PEACE_STAGE_KO[x.f.peaceStage] ? `이 단계(${PEACE_STAGE_KO[x.f.peaceStage]})` : "이 평화 처리 단계"}에서 {봇}이 처리할 전쟁이 남아 있는가?`, "enemy", "atPeace"),
  atPeace: Q("{봇}은 이제 평화 상태인가?", "peaceYes", "done", {
    auto: x => warsOf(x.g, botId(x.actor)).length || (typeof botNprWarsLeft === "function" && botNprWarsLeft(x)) ? false : (x.p && x.p.nprWar && !(typeof bHasData === "function" && bHasData()) ? undefined : true),
    yesFx: () => [fx.set("nprWar", false), fx.set("canSiege", false), fx.set("enemyEmpty", false)],
    hint: "적에게 남은 지방이 하나라도 있으면 아직 전쟁 중입니다."
  }),
  peaceYes: DO("지도에서 {봇}의 군대를 제거한다. 단, 군대가 있는 지역의 봇 지방에 소요나 반군 도시가 있다면 그대로 둔다.", "done"),
  done: END("done")
});

/* ---------------------------------------------------------------- 신성 로마 제국 방어 (1인&봇 규칙서 4·6쪽, 규칙서 43–45쪽 18.1·18.4·18.5·18.8)
   전쟁 선포(봇의 군사 행동, 인간 플레이어의 전쟁 선포 기록) 뒤에 부릅니다. x.f.attacker = 공격측 역할 */
const hreEmpId = x => x.isBot(x.g.emperor) ? botId(x.g.emperor) : null;
const hreJoined = x => (x.f.joiners || []).concat(x.f.joinBots || []).includes(x.g.emperor);
const hreMacNote = x => !x.g.inactiveHRE && x.g.emperor === x.actor && (x.f.hreOn || x.f.empDone) ? " HRE 방어 중인 황제이므로 모든 HRE 지역을 수도와 지상으로 연결된 것으로 봅니다(1인&봇 규칙서 6쪽)." : "";
chart("hreDef", "신성 로마 제국 방어", 6, "atk", {
  atk: PICK("전쟁을 선포한 공격측은 누구인가?", x => opponentOptions(x, [NPR_OPT]), "kind", {
    skip: x => !!x.f.attacker, skipTo: "kind", fx: (x, o) => [fx.flag("attacker", optRole(o) || "npr")],
    hint: "비플레이어 국가(이벤트 포함)가 공격했다면 비플레이어 국가를 고릅니다."
  }),
  kind: PICK("이 전쟁 선포는 신성 로마 제국과 어떤 관계인가?", x => [
    { v: "ext", label: "HRE 외부 국가가 제국 영방국을 공격", sub: "황제가 아닌 HRE 소속국(NPR·플레이어 국가)이 공격받음", next: "inHum" },
    { v: "self", label: "HRE 외부 국가가 황제를 공격", sub: "황제의 수도가 HRE 안에 있을 때", next: "inHum" },
    { v: "inner", label: "HRE 소속국이 전쟁 명분 없이 다른 소속국을 공격", sub: "황제가 아닌 소속국끼리", next: "inHum" },
    { v: "empNoCb", label: "황제가 전쟁 명분 없이 제국 영방국을 공격", sub: "제국 권위 1 감소, HRE 지역에서 영향력 3 제거", next: "empNoCb" },
    { v: "none", label: "해당 없음", sub: "신성 로마 제국과 관계없는 전쟁, 또는 전쟁 명분이 있는 소속국끼리의 전쟁", next: "fin" }
  ], "fin", { store: "hreKind", hint: x => `지금 황제: ${x.g.emperor === "NPR" ? "비플레이어 국가" : x.g.emperor === "Human" ? "인간 플레이어" : x.botName(x.g.emperor)} · 제국 권위 ${x.g.IA}. HRE 소속국은 점선 HRE 경계 안에 수도가 있는 국가(비HRE 토큰 제외)이고, 황제가 아닌 소속국이 제국 영방국입니다(규칙서 44쪽).` }),
  /* 소속국끼리의 전쟁: 인간 황제는 전쟁 명분만 놓고, NPR 황제는 대응하지 않는다. 봇 황제는 방어한다(1인&봇 규칙서 6쪽). */
  inHum: DO("황제(인간 플레이어)는 공격측의 수도에 전쟁 명분 토큰을 놓는다(규칙서 44쪽 18.5). HRE 방어는 활성화되지 않는다.", "fin", {
    skip: x => !(x.f.hreKind && x.f.hreKind.v === "inner" && x.g.emperor === "Human"), skipTo: "inNpr"
  }),
  inNpr: DO("황제가 비플레이어 국가라서 소속국끼리의 전쟁에 대응하지 않는다.", "fin", {
    skip: x => !(x.f.hreKind && x.f.hreKind.v === "inner" && !x.isBot(x.g.emperor)), skipTo: "ia"
  }),
  ia: Q("제국 권위가 1 이상인가?", "npr", "noIA", { auto: x => x.g.IA >= 1, hint: "제국 권위가 1 이상이어야 HRE 방어 능력을 쓸 수 있습니다(규칙서 43쪽 18.1)." }),
  noIA: DO("제국 권위가 0이라 HRE 방어를 활성화할 수 없다.", "fin"),
  npr: DO("황제가 비플레이어 국가다. HRE 방어(지원군 요청)는 없고, 공격받는 HRE 지역의 방어 유닛은 방어측 NPR들의 군사 허용량 + 3 × 제국 권위 − 2 × (이번 차례 전에 비HRE 유닛이 있던 HRE 지역 수)이다(규칙서 45쪽 18.8). 봇 소속국은 봇 파워를 잃지 않는다.", "fin", {
    skip: x => x.g.emperor !== "NPR", skipTo: "hum"
  }),
  hum: Q(x => x.f.hreKind && x.f.hreKind.v === "self" ? "황제(인간 플레이어)가 HRE 방어를 활성화했는가?" : "황제(인간 플레이어)가 영방국의 방어 지원군 요청을 수락해 HRE 방어를 활성화했는가?", "members", "refuse", {
    skip: x => x.g.emperor !== "Human", skipTo: "bot",
    hint: "제국 영방국이 HRE 외부 국가에게 공격받으면 인간 황제는 자동으로 방어 지원군 요청을 받습니다(그 영방국과 전쟁 중이면 제외). 거부하면 일반적인 거부 효과 대신 즉시 제국 권위 1을 잃습니다(규칙서 44쪽)."
  }),
  refuse: DO(x => x.f.hreKind && x.f.hreKind.v === "ext" ? "황제가 지원군 요청을 거부했다. 제국 권위가 1 감소한다." : "HRE 방어를 활성화하지 않았다.", "fin", {
    fx: x => x.f.hreKind && x.f.hreKind.v === "ext" ? [fx.game("IA", Math.max(0, x.g.IA - 1))] : []
  }),
  /* 봇 황제 */
  bot: DO(x => `황제인 ${x.botName(x.g.emperor)}은 이 공격에 HRE 방어를 이미 활성화했다(봇 파워 ${x.g.IA}).`, "members", {
    skip: x => !(x.f.empDone || (x.f.hreKind && x.f.hreKind.v === "self" && (x.f.dowBots || []).includes(x.g.emperor))), skipTo: "botSelf"
  }),
  botSelf: DO(x => `황제인 ${x.botName(x.g.emperor)}이 공격받았으므로 HRE 방어를 활성화한다. 제국 권위(${x.g.IA})만큼 봇 파워를 얻는다.`, "members", {
    skip: x => !(x.f.hreKind && x.f.hreKind.v === "self"), skipTo: "botQ",
    fx: x => [fx.gain(x.g.IA, x.g.emperor), fx.flag("hreOn", true)],
    hint: "공격받은 봇 황제의 지원군 요청과 봇 파워 획득·징병은 ‘봇에게 전쟁 선포’ 단계에서 처리합니다."
  }),
  botQ: Q(x => hreJoined(x) ? `황제인 ${x.botName(x.g.emperor)}은 이미 이 전쟁에 참전했다. 이 참전이 HRE 방어인가?` : `황제인 ${x.botName(x.g.emperor)}이 공격받는 국가를 방어하러 나서는가?`, "botDef", "botNo", {
    auto: x => {
      const id = hreEmpId(x);
      if (!id || x.f.attacker === id) return false;
      if (hreJoined(x)) return undefined;
      if (warsOf(x.g, id).length) return false;
      const eb = x.bots.find(b => b.nation === x.g.emperor);
      if (!(eb && eb.nprWar)) return true;
      /* v82: NPR 전쟁 기록으로 공격받는 국가와 전쟁 중인지 판정 */
      if (typeof bHasData === "function" && bHasData()) { const T = typeof flowEnemyRealm === "function" ? flowEnemyRealm(x) : ""; if (T) return !nprWarOn(T, natRealm(x.g.emperor)); }
      return undefined;
    },
    hint: x => {
      const id = hreEmpId(x); const w = id ? warsOf(x.g, id) : [];
      return `봇 황제는 공격받는 국가를 항상 방어합니다. 단, 이미 어떤 상대 플레이어(인간·봇)와 전쟁 중이거나 공격받는 국가와 전쟁 중이면 나서지 않습니다(1인&봇 규칙서 6쪽). 기록된 전쟁 상대: ${w.length ? w.map(r => roleName(x, r)).join(", ") : "없음"}${x.bots.find(b => b.nation === x.g.emperor && b.nprWar) ? " · 비플레이어 국가와 전쟁 중(공격받는 국가와의 전쟁인지 확인)" : ""}.`;
    }
  }),
  botNo: DO("봇 황제가 방어에 나서지 않으므로 HRE 방어는 활성화되지 않는다.", "fin"),
  botDef: DO(x => `${x.botName(x.g.emperor)}이 지원군 요청을 수락해 HRE 방어를 활성화한다. 제국 권위(${x.g.IA})만큼 봇 파워를 얻는다. HRE 방어 중 최대 군대 허용량을 확인할 때는 모든 HRE 지역을 수도와 지상으로 연결된 것으로 본다. 봇 황제는 제국 인력을 쓰지 않는다.`, "botMem", {
    fx: x => [fx.gain(x.g.IA, x.g.emperor), fx.flag("empBot", x.g.emperor), fx.flag("hreOn", true)]
  }),
  /* 전쟁 선포 4단계의 봇 파워 획득·징병은 공격받은 봇과 NPR의 지원군 요청을 수락한 봇만 (1인&봇 규칙서 4쪽, 규칙서 16쪽 4단계) */
  botMem: Q("공격받은 제국 영방국은 비플레이어 국가(NPR)인가?", "botJoin", "botPr", {
    skip: x => hreJoined(x), skipTo: "members",
    auto: x => x.f.target && x.f.target.type ? x.f.target.type === "npr" : undefined,
    hint: "NPR 영방국의 지원군 요청을 수락했다면 황제는 전쟁 선포 4단계(봇 파워 1, 최저 봇 파워, 즉시 징병)를 처리하고 다른 NPR 동맹에게 방어 지원군 요청을 보냅니다. 플레이어 국가(인간·봇) 영방국을 지키러 나섰다면 그 단계는 적용하지 않습니다."
  }),
  botPr: DO("플레이어 국가 영방국의 지원군 요청을 수락한 참전이므로 전쟁 선포 4단계(봇 파워 1, 최저 봇 파워, 즉시 징병)와 NPR 동맹 지원군 요청은 하지 않는다. 전쟁 관계만 기록한다.", "botJoin", {
    fx: x => [fx.flag("noS4_" + x.g.emperor, true)]
  }),
  botJoin: CALL("dowj", "members", { actorFlag: "empBot", skip: x => hreJoined(x) }),
  members: BOTS("HRE 방어가 활성화됐다. 봇 파워 1을 잃는 HRE 소속 봇을 고른다. (황제가 아니며 이미 전쟁 중이 아닌 봇)", "fin", {
    store: "hreBots", allowNone: true,
    filter: (x, b) => b.nation !== x.g.emperor && !b.atWar,
    preselect: x => typeof hreMember === "function" && typeof bHasData === "function" && bHasData() ? x.bots.filter(b => b.nation !== x.g.emperor && !b.atWar && hreMember(natRealm(b.nation))).map(b => b.nation) : false,
    fx: (x, list) => list.map(n => fx.lose(1, n)),
    hint: "이번 전쟁 선포로 전쟁에 들어간 봇(공격측, 공격받은 봇, 참전한 봇)은 이미 전쟁 중이므로 목록에서 빠집니다(1인&봇 규칙서 6쪽). 인간 플레이어인 제국 영방국은 각자 인력 2 소진(최대 전체 인력의 절반), 두카트 6 잃기(최대 조세 수입의 절반), 위신 1 잃기, 공격측 수도에 전쟁 명분 놓기 중 하나를 합니다(규칙서 44쪽)."
  }),
  empNoCb: DO(x => `황제가 전쟁 명분 없이 제국 영방국에 전쟁을 선포했다. 제국 권위 1을 잃고 HRE 지역에서 영향력 3을 제거한다(규칙서 44쪽 18.5).${x.isBot(x.g.emperor) ? " 봇 황제는 제국 영향력부터 버리고(조세 가치가 낮은 지역부터), 안정도 불이익은 받지 않는다." : " 통상적인 전쟁 명분 부재 불이익도 받는다."}`, "fin", {
    fx: x => [...(x.g.IA > 0 ? [fx.game("IA", x.g.IA - 1)] : []), ...(x.isBot(x.g.emperor) ? (n => n ? [fx.add("influence", -n, x.g.emperor)] : [])(typeof empNoCbInf === "function" ? empNoCbInf() : 3) : [])]
  }),
  fin: END("done")
});

/* ---------------------------------------------------------------- 라운드 종료 (1인&봇 규칙서 1–4쪽, 규칙서 45쪽) */
/* 평화 처리 단계 (규칙서 29쪽 10.1): 후보는 선 플레이어부터 시계 방향, 단계마다 한 번씩 */
const PEACE_STAGE_KO = { auto: "자동 무조건 평화", total: "완전한 승리", rest: "미종식 전쟁" };
const PEACE_NEXT = { auto: ["d1Bot", "d1Hum", "d2"], total: ["d2Bot", "d2Hum", "d3"], rest: ["d3Bot", "d3Hum", "d4"] };
function peaceOrderText(x) {
  return rotatedOrder(x.g).map((r, i) => `${roleName(x, r)}${i === 0 ? "(선)" : ""}`).join(" → ");
}
function peaceCandidates(x, stage) {
  const done = x.f["pd_" + stage] || [];
  const [bNext, hNext, after] = PEACE_NEXT[stage];
  const out = [];
  rotatedOrder(x.g).forEach(id => {
    if (done.includes(id)) return;
    const w = warsOf(x.g, id);
    if (id.startsWith("bot:")) {
      const b = x.bots.find(bb => botId(bb.nation) === id);
      if (!b || !b.atWar) return;
      const foes = [...w.map(r => roleName(x, r)), ...(b.nprWar && !w.includes("npr") ? ["비플레이어 국가"] : [])];
      out.push({ v: id, type: "bot", nation: b.nation, label: x.botName(b.nation), sub: `전쟁: ${foes.join(", ") || "상대 미기록"} · 봇 평화 처리 차트`, next: bNext });
    } else {
      const foes = w.filter(r => r.startsWith("bot:"));
      if (!foes.length) return;
      out.push({ v: id, type: "human", idx: +id.slice(6), label: roleName(x, id), sub: `전쟁: ${foes.map(r => roleName(x, r)).join(", ")} · 봇과의 평화 결과 기록`, next: hNext });
    }
  });
  if (out.length) out[0].sub = `다음 차례 · ${out[0].sub}`;
  /* 보드 상태가 있으면 이 단계에 해당하는 전쟁 수를 붙이고, 처음 해당하는 플레이어에 판단 결과 표시 */
  if (typeof stageWarsOf === "function" && typeof bHasData === "function" && bHasData()) {
    let marked = false;
    out.forEach(o => { const n = stageWarsOf(x.g, o.v, stage).length; o.sub += ` · 보드 상태: 이 단계 전쟁 ${n}건`; if (n && !marked) { o.sub += " · 보드 상태 판단 결과"; marked = true; } });
  }
  out.push({ v: "done", label: out.length ? `${PEACE_STAGE_KO[stage]} 단계 끝` : `${PEACE_STAGE_KO[stage]} 단계에서 처리할 전쟁 없음`, sub: done.length ? `처리함: ${done.map(r => roleName(x, r)).join(", ")}` : "", next: after });
  return out;
}
function peacePickFx(x, o, stage) {
  if (o.v === "done") return [];
  const base = [fx.flag("pd_" + stage, [...(x.f["pd_" + stage] || []), o.v]), fx.flag("peaceStage", stage)];
  return o.type === "bot" ? [...base, fx.flag("peaceBot", o.nation), fx.flag("humanIdx", null), fx.flag("who", null)]
    : [...base, fx.flag("humanIdx", o.idx), fx.flag("who", o.label.replace(/ \(인간\)$/, ""))];
}
/* 5페이즈 B6 (규칙서 10쪽): 이번 라운드에 처음 패스한 플레이어가 선 플레이어. 그가 이번 라운드의 선 플레이어라면 두 번째로 패스한 플레이어 */
function nextStartOf(g) {
  const pl = g.passLog || [];
  return pl[0] && pl[0] !== g.startPlayer ? pl[0] : (pl[1] || pl[0] || g.startPlayer);
}
function startPlayerText(x) {
  const pl = x.g.passLog || [], cur = x.g.startPlayer, nx = nextStartOf(x.g);
  const nm = id => id ? roleName(x, id) : "?";
  if (!pl.length) return `선 플레이어 토큰: 패스 기록이 없어 이번 라운드 선 플레이어(${nm(cur)})가 그대로 유지된다. 실제와 다르면 게임 화면의 ‘선 플레이어’에서 고치세요.`;
  return `선 플레이어 토큰: 이번 라운드 선 플레이어 ${nm(cur)} · 처음 패스 ${nm(pl[0])}${pl[1] ? ` · 두 번째 패스 ${nm(pl[1])}` : ""}. ${pl[0] === cur ? `처음 패스한 ${nm(pl[0])}이 이번 라운드 선 플레이어라 두 번째로 패스한 플레이어에게 넘어간다` : `처음 패스한 플레이어에게 넘어간다`} → 다음 라운드 선 플레이어 ${nm(nx)}.`;
}
const iaRollResult = (die, ia) => die === 1 ? ia - 1 : die === 6 ? ia + 1 : (die <= ia - 2 ? ia - 1 : die >= ia + 2 ? ia + 1 : ia);
/* ---------------------------------------------------------------- 황제 선출 (규칙서 45쪽 18.9 · 시나리오 3 책자 선택 규칙 19)
   인간 황제: 통치자가 바뀌거나 버려졌고 제국 권위 +4 이하일 때 기본 규칙. 표는 보드 상태로 자동 계산, 동률은 현 황제(인간)가 정함.
   NPR·봇 황제: 기본 규칙으로는 선출 없음(규칙서 45쪽, 1인&봇 규칙서 6쪽). 선택 규칙 19를 쓰면 조건에 따라 열리고, 표를 가진 PR이 후보를 골라 투표.
   봇의 투표: 피선출 자격이 있으면 자기 자신, 없으면 직접 고름. */
const r19On = g => !!g && !g.inactiveHRE && g.emperor !== "Human" && (g.opt19 != null ? !!g.opt19 : !!(g.kr && g.kr.scenario === "S4-05"));
const HRE_REL_KO = { Catholic: "가톨릭", Protestant: "개신교", none: "공인 종교 없음" };
function electOpts(x) {
  const T = typeof electTally === "function" ? electTally(x) : null;
  const prs = typeof gamePRs === "function" ? gamePRs(x.g) : [];
  const el = R => T ? T.elig(R) : true, mark = v => T && T.res === v ? " · 보드 상태 판단 결과" : "", r19 = x.g.emperor !== "Human";
  return [...prs.filter(o => el(o.realm)).map(o => ({ v: o.key, label: `${o.label} 황제 선출`, sub: `${T ? `${T.votes[o.realm] || 0}표` : ""}${mark(o.key)}` })),
    ...(r19 ? [{ v: "tie", label: "현 황제 유지 — 최다 득표 동률", sub: `선택 규칙 19: 동점이면 현재 황제가 유지${mark("tie")}` }] : []),
    { v: "none", label: "현 황제 유지 — 피선출 자격 있는 PR 없음", sub: `제국 권위 −2${mark("none")}` }];
}
function electFx(x, o) {
  const IA = x.g.IA || 0;
  if (o.v === "none") return [fx.game("IA", Math.max(0, IA - 2))];
  if (o.v === "tie") return [];
  const bot = o.v.startsWith("bot:") ? o.v.slice(4) : null, R = typeof keyRealm === "function" ? keyRealm(o.v) : "";
  return [fx.game("emperor", bot || "Human"), ...(bot ? [] : [fx.game("empRealm", R)]), ...(IA < 3 ? [fx.game("IA", IA + 1)] : [])];
}
chart("elect", "황제 선출", 45, "hum", {
  hum: SRC("규칙서 45쪽 18.9", Q(x => `황제(인간 플레이어)의 통치자가 바뀌었거나 버려졌고, 제국 권위(지금 ${x.g.IA})가 +4 이하인가?`, "rel", "noOpen", {
    skip: x => x.g.emperor !== "Human", skipTo: "opt", auto: x => x.g.IA > 4 ? false : undefined,
    hint: "기본 황제 선출(상급 규칙)은 황제의 현 통치자가 교체되거나 버려졌을 때 제국 권위가 +4 이하이면 진행합니다."
  })),
  opt: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("황제가 NPR이나 봇이다. 선택 규칙 19(상급 황제 선출)를 쓰는가?", "optOn", "noOpt", {
    auto: x => r19On(x.g) ? true : undefined,
    hint: "기본 규칙으로는 NPR 황제(규칙서 45쪽)와 봇 황제(1인&봇 규칙서 6쪽)에게 황제 선출이 열리지 않습니다. 선택 규칙 19를 쓰면 이번 게임 내내 쓰는 것으로 기록합니다(S4-05는 시나리오 규칙)."
  })),
  optOn: DO("이번 게임은 선택 규칙 19(상급 황제 선출)를 쓴다.", "trig", { skip: x => r19On(x.g), skipTo: "trig", fx: () => [fx.game("opt19", true)] }),
  noOpt: DO("NPR·봇 황제에게는 황제 선출이 열리지 않는다.", "fin"),
  trig: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19의 발동 조건 중 하나가 해당하는가? (제국 권위가 1 또는 0으로 떨어짐 · 3페이즈 A단계에 다른 국가가 황제의 수도를 지배 · 3페이즈 D단계가 끝날 때 원래 선제후 지역 어디에도 NPR 수도가 없음)", "rel", "noOpen", {
    hint: "라운드 종료 절차에서는 앱이 이 조건들을 해당 단계에서 묻습니다."
  })),
  noOpen: DO("황제 선출이 열리지 않는다.", "fin"),
  rel: SRC("규칙서 45쪽 18.7·18.9", PICK("HRE의 공인 종교는? (피선출 자격: 공인 종교가 있으면 그 종교를 따라야 함)", () => [
    { v: "Catholic", label: "가톨릭", sub: "게임 시작 때의 공인 종교" }, { v: "Protestant", label: "개신교" }, { v: "none", label: "공인 종교 없음", sub: "선제후 지역의 종교가 통일되지 않음 — 누구나 자격" }
  ], "result", {
    store: "hreRel", skip: x => (x.g.age || 1) < 3, skipTo: "result",
    fx: (x, o) => o.v !== (x.g.hreRel || "Catholic") ? [fx.game("hreRel", o.v)] : [],
    hint: "HRE 공인 종교는 제3시대부터 라운드 끝마다 선제후 지역의 종교로 바뀔 수 있습니다(규칙서 45쪽 18.7). HRE 소속국이 아니거나 공위 상태인 PR도 자격이 있습니다."
  })),
  result: SRC("규칙서 45쪽 18.9 · 선택 규칙 19", PICK(x => x.g.emperor === "Human"
    ? "선제후 지역의 표를 세어 차기 황제를 정한다. 지역마다: PR의 수도가 있으면 그 PR(자격 없으면 투표 포기) → NPR 지방 없이 모든 종속국이 한 PR 것이면 그 PR → 영향력(제국 영향력 포함)이 가장 많은 PR. 지역 내 동률과 전체 동률은 현 황제가 정한다."
    : "선제후 지역의 투표권을 가린 뒤 투표한다. 투표권: PR의 수도가 있으면 그 PR → NPR 수도가 없고 종속국을 가진 PR이 하나뿐이면 그 PR → 영향력(제국 영향력 포함)이 가장 많은 PR(동률이면 투표권 없음). 투표권을 가진 PR은 자격 있는 후보에게 투표하고, 동점이면 현재 황제가 유지한다.",
    x => electOpts(x), "after", {
      store: "elected", fx: (x, o) => electFx(x, o),
      hint: "피선출 자격을 갖춘 PR이 하나도 없으면 현 황제가 유지하고 제국 권위가 2 내려갑니다. 새 황제가 선출된 직후 제국 권위가 +3보다 낮으면 1 오릅니다."
    })),
  after: SRC("규칙서 45쪽 18.9 · 선택 규칙 19", DO(x => `선출 뒤 처리: 물러나는 황제가 HRE 방어 중이었고 새 PR이 황제가 되었다면 HRE 방어 표시를 치우고 제국 인력 관리처를 비운다. 새 황제는 NPR HRE 소속국과 전쟁 중인 비HRE 국가 하나를 골라 전쟁 명분을 놓을 수 있다.${x.g.emperor !== "Human" ? " 선택 규칙 19: 선제후 지역이 5개 이하이면 새 황제는 비선제후 HRE 지역에 선제후 지역 토큰을 놓을 수 있고, 3개 이하이면 가능하면 반드시 놓는다(앱은 선제후 지역 토큰을 기록하지 않음)." : ""} 보드의 제국 영향력은 그대로 두며 새 황제의 영향력으로 센다. 5페이즈 B단계에 새 황제가 제국 권위만큼 다시 놓는다(봇 황제면 앱이 계산).`, "fin", {
    skip: x => !x.f.elected || x.f.elected.v === "tie" || x.f.elected.v === "none", skipTo: "fin"
  })),
  fin: END("done")
});

chart("round", "라운드 종료 절차", "2–3", "a0", {
  /* 2페이즈 마무리: 미선택 이벤트 (규칙서 8쪽, 40쪽) */
  /* 미선택 이벤트는 마지막 이벤트 직후 따로 처리한다. 그 단계를 건너뛰었을 때만 여기서 묻는다. */
  a0: SRC("규칙서 8·40쪽 · 1인&봇 규칙서 9쪽", Q("미선택 이벤트를 아직 처리하지 않았다. 진열 공간에 남은 미선택 이벤트 카드 하단의 기호를 처리했고, 그 기호가 봇에게 영향을 주었는가?", "a0Bots", "a", {
    skip: x => !!x.g.unpickedDone, skipTo: "a",
    hint: "원래는 마지막 플레이어가 이벤트 행동을 한 직후 처리합니다(규칙서 8·40쪽). 이벤트 문구는 무시하고 하단 기호만 처리하며, 봇이 받는 효과는 일반 이벤트 규칙과 부가 효과 규칙으로 바꿉니다(1인&봇 규칙서 9쪽). 이미 앱에 기록했다면 아니오."
  })),
  a0Bots: SRC("1인&봇 규칙서 9쪽", BOTS("미선택 이벤트 기호의 영향을 받은 봇을 고른다.", "a0Each", { store: "evBots", allowNone: true })),
  a0Each: EACH("humEffect", x => x.f.evBots || [], "a"),
  a: DO(x => {
    const old = x.g.truces || [];
    return `3페이즈 평화&반군을 시작한다. A. 전쟁 명분과 휴전 제거: 지도 보드의 휴전과 전쟁 명분 토큰을 모두 제거한다. 봇은 전쟁 명분 토큰을 갖지 않는다.${old.length ? ` 기록된 휴전 ${old.map(t => `${roleName(x, t.v[0])} ↔ ${roleName(x, t.v[1])}`).join(", ")}을(를) 지운다.` : ""}`;
  }, "s106", { fx: x => (x.g.truces || []).map(t => fx.truceEnd(t.v[0], t.v[1])) }),
  s106: SRC("시나리오 1 책자 17쪽 S1-06", Q("S1-06 황제 등극: ›브란덴부르크가 1) NPR 지방이 남아 있는 선제후 지역에서 모든 봇의 영향력을 합친 것보다 많은 영향력을 가졌고 2) 빈을 점령했다. 브란덴부르크가 지금 황제 자리에 오르는가?", "s106Do", "r19a", {
    skip: x => !(x.g.kr && x.g.kr.scenario === "S1-06") || x.g.inactiveHRE || x.g.emperor === "Human", skipTo: "r19a",
    hint: "3페이즈 시작 시점에 조건을 만족하면 플레이어가 원할 때 즉시 황제가 됩니다(시나리오 1 책자 17쪽). 조건이 안 되면 아니오."
  })),
  s106Do: DO("›브란덴부르크가 즉시 황제가 된다. 이제부터 인간 황제이므로 황제 선출은 기본 규칙(규칙서 45쪽 18.9)을 따른다.", "r19a", { fx: x => [fx.game("emperor", "Human"), fx.game("empRealm", typeof keyRealm === "function" ? keyRealm("human:0") : "Brandenburg")] }),
  r19a: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19: 3페이즈 A단계 — 다른 국가가 황제의 수도를 지배하고 있는가?", "r19aGo", "b", { skip: x => !r19On(x.g), skipTo: "b" })),
  r19aGo: CALL("elect", "b", { entry: "rel" }),
  b: { t: "botFlags", text: "B. NPR 침공: 봇은 한 번에 하나의 NPR 침공만 받는다. 가장 많은 NPR 유닛으로 침공하는 NPR을 고르고(동률은 가나다순), 봇의 군대를 그 지역에 놓고 전투를 처리한다. 처리한 뒤 각 봇의 상태를 맞춘다.", flags: ["enemyInside", "occupied", "canSiege"], next: "c" },
  c: { t: "botFlags", text: "C. 반군 공성 또는 이동: 평소대로 처리한다. 반군에게 지방을 점령당한 봇을 표시한다.", flags: ["occupied"], next: "d" },
  d: SRC("규칙서 29쪽 · 평화 처리 흐름도", DO(x => `D. 평화 처리(규칙서 29쪽 10.1, 평화 처리 흐름도): 진행 중인 모든 전쟁을 1) 자동 무조건 평화 → 2) 완전한 승리 → 3) 미종식 전쟁 순서로 처리한다. 2·3단계는 선 플레이어부터 시계 방향으로, 한 플레이어가 그 단계의 전쟁을 모두 처리한 뒤 다음 플레이어로 넘어간다. 처리 순서: ${peaceOrderText(x)}.`, "d1", {
    hint: "봇은 봇 평화 처리 차트(1인&봇 규칙서 15쪽)로, 인간 플레이어는 봇과의 평화 결과를 기록합니다. 인간 플레이어끼리의 전쟁은 앱이 다루지 않습니다."
  })),
  d1: SRC("규칙서 29쪽 · 평화 처리 흐름도", PICK("1단계 자동 무조건 평화: 양측 누구도 적의 지방(적의 종속국·활성 동맹 포함)을 점령하지 않은 전쟁을 모두 무조건 평화로 끝낸다. 그런 전쟁이 있는 플레이어를 고른다.", x => peaceCandidates(x, "auto"), "d2", {
    store: "peacePick", fx: (x, o) => peacePickFx(x, o, "auto"),
    hint: "끝낸 전쟁마다 관련된 플레이어 국가는 각각 위신 1을 잃고 휴전 토큰을 놓습니다."
  })),
  d1Bot: CALL("peace", "d1", { actorFlag: "peaceBot" }),
  d1Hum: CALL("human", "d1", { entry: "qBot" }),
  d2: SRC("규칙서 29쪽 · 평화 처리 흐름도", PICK("2단계 완전한 승리: 선 플레이어부터 시계 방향으로, 다른 국가에 완전한 승리를 거둔 플레이어가 그 전쟁을 처리한다. 처리할 플레이어를 고른다.", x => peaceCandidates(x, "total"), "d3", {
    store: "peacePick", fx: (x, o) => peacePickFx(x, o, "total"),
    hint: "완전한 승리: 적 하나가 명목상 소유한 모든 지방을 점령했고 그 적에게 지상 유닛이 없음(NPR이 상대라면 수도와 전쟁 전 전력 절반 이상의 조세 가치를 점령). 봇을 고르면 완전한 승리를 거둔 전쟁만 처리하고 나머지는 3단계로 미룹니다."
  })),
  d2Bot: CALL("peace", "d2", { actorFlag: "peaceBot" }),
  d2Hum: CALL("human", "d2", { entry: "qBot" }),
  d3: SRC("규칙서 29쪽 · 평화 처리 흐름도", PICK("3단계 미종식 전쟁: 선 플레이어부터 시계 방향으로, 아직 처리하지 않은 전쟁에 참여한 첫 플레이어가 자신의 전쟁을 원하는 순서대로 모두 처리(또는 처리하지 않기로)한 뒤 다음 플레이어로 넘어간다.", x => peaceCandidates(x, "rest"), "d4", {
    store: "peacePick", fx: (x, o) => peacePickFx(x, o, "rest"),
    hint: "평화 처리 흐름도 주석 3: 전쟁을 끝내고 싶지 않다고 답한 플레이어는 이 라운드에 다시 처리할 수 없습니다."
  })),
  d3Bot: CALL("peace", "d3", { actorFlag: "peaceBot" }),
  d3Hum: CALL("human", "d3", { entry: "qBot" }),
  d4: SRC("규칙서 9쪽", DO("4단계 전쟁의 여파: 이제 평화 상태인 플레이어 국가는 중립 지역의 지상 유닛을 가장 가까운 우호 지역으로 옮기고(비용 없음), 활성 동맹을 모두 동맹 면으로 뒤집고, 동맹 유닛을 공용 공급처로 반환한다.", "dIA")),
  dIA: SRC("규칙서 43–45쪽", NUM("평화 처리 뒤 제국 권위는 얼마인가?", "r19d", {
    min: 0, max: 6, def: x => x.g.IA, skip: x => x.g.inactiveHRE,
    fx: (x, n) => n !== x.g.IA ? [fx.game("IA", n)] : [],
    hint: "신성 로마 제국 지역의 이탈·재가입, 선제후 지역 수 감소, 황제의 외부 전쟁 승패 등으로 바뀌었을 수 있습니다."
  })),
  r19d: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19: 3페이즈 D단계가 끝났다 — 원래 선제후 지역 어디에도 NPR 수도가 남아 있지 않은가?", "r19dGo", "r19dE", { skip: x => !r19On(x.g), skipTo: "e" })),
  r19dGo: CALL("elect", "e", { entry: "rel" }),
  r19dE: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19: 제국 권위가 1 또는 0으로 떨어졌는가?", "r19dEGo", "e", { skip: x => !r19On(x.g), skipTo: "e", auto: x => typeof iaDropped === "function" ? iaDropped(x) : undefined, yesFx: () => [fx.flag("iaElect", true)] })),
  r19dEGo: CALL("elect", "e", { entry: "rel" }),
  e: SRC("1인&봇 규칙서 3쪽", DO(x => {
    const occ = x.bots.filter(b => b.occupied).map(b => x.botName(b.nation));
    return `E. 위신 차감 — 계승 분쟁: 아직 계승 분쟁 면인 왕실 결혼 토큰을 모두 뒤집고, 뒤집은 토큰마다 그 국가(봇 포함)는 위신 3을 잃는다. 점령된 도시: ${occ.length ? occ.join(", ") + "은(는)" : "점령당한 봇이 없다. 점령당한 봇은"} 적이나 반군에게 점령당한 자신의 도시 조세 가치만큼 위신을 잃는다(최대 5). F. 공위: 봇은 영향받지 않는다.`;
  }, "g", { hint: "계승 분쟁 위신을 피하려면 그 국가 수도에 동맹이나 종속국을 가진 유일한 플레이어 국가여야 하고, 그 국가가 NPR이면 영향력도 가장 많아야 합니다(최소 2, 규칙서 9쪽)." })),
  g: SRC("1인&봇 규칙서 3쪽", DO(x => {
    const war = x.bots.filter(b => b.atWar).map(b => x.botName(b.nation));
    const a12 = x.bots.filter(b => b.adminIdeas >= 1 && b.adminIdeas <= 2).map(b => x.botName(b.nation));
    const a3 = x.bots.filter(b => b.adminIdeas >= 3).map(b => x.botName(b.nation));
    return `G. 종교 저항: 종교 저항이 있는 봇은 소요를 최대 1만 얻는다(소규모 지방 우선). H. 소요: ${war.length ? war.join(", ") + "은(는) 아직 전쟁 중이라 지방 2곳에 소요를 더한다(소규모 지방 우선). " : ""}${a12.length ? a12.join(", ") + "은(는) 행정 발상으로 소요 1을 제거한다. " : ""}${a3.length ? a3.join(", ") + "은(는) 행정 발상 3개 이상으로 소요 2를 제거한다. " : ""}${!war.length && !a12.length && !a3.length ? "해당하는 봇이 없다." : ""}`;
  }, "i")),
  i: SRC("1인&봇 규칙서 3–4쪽", BOTS("I. 반군 주사위: 봇은 모든 소요에 대해 한꺼번에(최대 5개) 굴리고, 한 번 굴림에서 봇 파워를 최대 1만 잃는다. 반란은 가능하면 봇 군대가 있는 지역에 적용하고, 반군이 해방한 지방이 있는 지역에는 봇이 영유권을 놓는다. 봇 파워 1을 잃은 봇을 모두 고른다.", "i2", {
    store: "rebLost", fx: (x, list) => list.map(n => fx.lose(1, n)), allowNone: true
  })),
  i2: { src: "1인&봇 규칙서 3–4쪽", t: "botFlags", text: "반군 주사위 뒤 반군에게 핵심 지방을 점령당한 봇을 표시한다.", flags: ["occupied"], next: "emp" },
  emp: SRC("1인&봇 규칙서 3쪽 · 규칙서 45쪽", DICE(x => `4페이즈 수입&유지 — 봇 황제(${x.g.emperor ? x.botName(x.g.emperor) : ""})의 제국 권위 주사위를 굴린다. (1: 1 감소, 6: 1 증가, 2–5: 현재 제국 권위 ${x.g.IA}보다 2 이상 낮으면 1 감소, 2 이상 높으면 1 증가)`, [
    { when: [1, 2, 3, 4, 5, 6], label: "결과 적용", next: "empApply" }
  ], { skip: x => x.g.inactiveHRE || !x.isBot(x.g.emperor), skipTo: "scTax" })),
  empApply: SRC("1인&봇 규칙서 3쪽 · 규칙서 45쪽", DO(x => {
    const n = Math.max(0, Math.min(6, iaRollResult(+x.f.lastDie, x.g.IA)));
    return `${n === x.g.IA ? `제국 권위는 ${n} 그대로다.` : `제국 권위가 ${x.g.IA}에서 ${n}(으)로 ${n > x.g.IA ? "오른다" : "내려간다"}.`} 봇 황제는 새 제국 권위가 주는 추가 외교력·군사력만큼 봇 파워를 더 받는다(수입에 포함됨).${n >= 6 ? " 제국 권위가 6이므로 위신 1을 얻는다." : ""}`;
  }, "r19e1", { fx: x => { const n = Math.max(0, Math.min(6, iaRollResult(+x.f.lastDie, x.g.IA))); return n !== x.g.IA ? [fx.game("IA", n)] : []; } })),
  r19e1: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19: 제국 권위가 1 또는 0으로 떨어졌는가?", "r19e1Go", "scTax", { skip: x => !r19On(x.g), skipTo: "scTax", auto: x => typeof iaDropped === "function" ? iaDropped(x) : undefined, yesFx: () => [fx.flag("iaElect", true)] })),
  r19e1Go: CALL("elect", "scTax", { entry: "rel" }),
  scTax: SRC("시나리오 2 책자 13쪽", NUM(x => `시나리오 S2-06 봇 파워 증가: ${x.humans[0] ? x.humans[0].replace(/ \(인간\)$/, "") : "비잔티움"}이 이번 4페이즈에 거둔 조세 수입(두카트)은?`, "income", {
    min: 0, max: 99, def: 0, skip: x => !scTaxBonus(x.g), store: "byzTax",
    hint: "10두카트마다(내림) 모든 봇의 이번 봇 파워 수입에 1을 더합니다 (시나리오 2 책자 13쪽)."
  })),
  income: { src: "1인&봇 규칙서 2–3쪽", t: "income", next: "bonus" },
  bonus: { src: "1인&봇 규칙서 3쪽", t: "botNums", text: "보너스 봇 파워: 소규모 지방 20개가 모두 지도에 있어 수입 +20 타일을 가졌으면 1, 대규모 지방이 8개 이상이면 1, 둘 다라면 2를 더 얻는다.", choices: [0, 1, 2], next: "papal", fx: (x, map) => Object.entries(map).filter(([, v]) => v > 0).map(([n, v]) => fx.gain(v, n)) },
  papal: SRC("1인&봇 규칙서 3쪽", DO(x => curiaOn(x.g) ? cuRoundText(x) : `${x.isBot(x.g.papalController)
    ? `${x.botName(x.g.papalController)}은 교황 통제자로서 봇 파워 1을 얻는다(수입에 포함됨). ${scNoSolePapalPrestige(x.g) ? "이 시나리오에서는 단독 교황 통제자에게 주어지는 위신이 없다." : "단독 교황 통제자라면 가톨릭 플레이어 국가 수 − 1만큼 위신을 더 얻는다(최대 3)."}`
    : "교황 통제자인 봇이 없다."} 활성 권력 투쟁과 십자군의 위신은 봇도 평소처럼 계산한다.`, "scRep", { fx: x => curiaOn(x.g) && cuSole(x.g) && !scNoSolePapalPrestige(x.g) && cuSolePres(x.g) ? [fx.pres(cuSole(x.g), cuSolePres(x.g))] : [] })),
  scRep: SRC("시나리오 책자", DO(x => `시나리오 규칙 확인 — ${scCheckText(x.g, "round")} 해당한다면 라운드 종료를 적용한 뒤 봇 카드 ‘세부 상태’의 ‘봇 교체’로 바꾸세요.`, "opt8q", {
    skip: x => !scCheckText(x.g, "round") || (opt8On(x.g) && opt8Scen(x.g)), skipTo: "opt8q", hint: x => scCheckHint(x.g)
  })),
  /* (v83) 선택 규칙 8 새 봇 활성화 — 라운드 종료 때 추월된 봇 확인 (시나리오 3 책자 1쪽) */
  opt8q: SRC("시나리오 3 책자 1쪽 · 선택 규칙 8", Q(x => `선택 규칙 8 — 내 기본 조세 수입이 활성 봇 중 하나의 기본 조세 수입보다 높고(그 봇이 추월됨), 추월된 봇보다 기본 조세 수입이 높은 교체 후보 국가가 있는가?`, "opt8who", "p5", {
    skip: x => !opt8On(x.g), skipTo: "p5",
    hint: x => { const emp = !x.g.inactiveHRE && x.isBot(x.g.emperor) ? ` 황제인 ${x.botName(x.g.emperor)}은 기본 조세 수입에 제국 권위 × 2(= ${2 * (x.g.IA || 0)})를 더해 비교합니다.` : "";
      const sc = opt8Scen(x.g) && scCheckText(x.g, "round") ? ` 시나리오 지시: ${scCheckText(x.g, "round")}` : "";
      return `후보는 시나리오에 정해져 있거나 플레이어가 고릅니다.${emp}${sc}`; }
  })),
  opt8who: SRC("시나리오 3 책자 1쪽 · 선택 규칙 8", { t: "pickBot", text: "추월되어 새 봇으로 교체할 봇을 고른다. 라운드 종료를 적용하면 그 봇의 교체 창이 선택 규칙 8 설정으로 열린다(추월된 봇이 더 있으면 봇 카드 ‘세부 상태’의 ‘봇 교체’에서 같은 방식으로 바꾼다).", next: "p5", store: "opt8Bot", none: "p5", noneLabel: "교체하지 않음" }),
  /* 5페이즈 순서: 규칙서 10쪽 4.5, 1인&봇 규칙서 3쪽 */
  p5: SRC("1인&봇 규칙서 3쪽", DO(x => `5페이즈 정리 — 인력 관리처 갱신: 봇의 인력을 도시 트랙에 맞게 갱신한다(최소 3, 줄어들면 인력 관리처의 유닛부터 공급처로).${!x.g.inactiveHRE && x.isBot(x.g.emperor) ? ` 봇 황제(${x.botName(x.g.emperor)})는 인력에 제국 권위(${x.g.IA})를 더한다.` : ""}`, "colon", {
    fx: x => x.bots.filter(b => !b.availableManpower).map(b => fx.set("availableManpower", true, b.nation))
  })),
  colon: { src: "1인&봇 규칙서 3쪽", t: "colonists", next: "colDrop" },
  colDrop: SRC("1인&봇 규칙서 3쪽", BOTS("식민지 영유권이 없고 비어 있는 영토도 없는 봇은 개척자 하나를 버린다. 해당하는 봇을 고른다.", "ally", {
    store: "colDrop", allowNone: true,
    filter: (x, b) => !b.colonialClaims && b.colonists > 0,
    skip: x => !x.bots.some(b => !b.colonialClaims && b.colonists > 0),
    fx: (x, list) => list.map(n => fx.add("colonists", -1, n))
  })),
  ally: SRC("1인&봇 규칙서 3쪽 · 규칙서 10쪽", DO("봇과 플레이어 국가 사이의 동맹은 모두 끝난다. 동맹 토큰을 모두 제거한다(양쪽 모두 불이익 없음). 기본 조세 수입이 10 이상인 역동적 NPR과의 동맹 토큰도 제거한다(규칙서 10쪽 5페이즈 B1).", "empInf")),
  empInf: SRC("1인&봇 규칙서 3쪽", DO(x => `봇 황제 — 제국 영향력: ${x.botName(x.g.emperor)}은 제국 영향력을 제국 권위(${x.g.IA})에 맞추고, 더 놓을 곳이 없거나 제국 영향력이 떨어질 때까지 다음 순서로 다시 배치한다. 1) 다른 플레이어 국가보다 가장 적은 영향력으로 가장 많은 영향력을 갖게 되는 선제후 지역, 2) 공간이 있는 선제후 지역, 3) 공간이 있는 신성 로마 제국 지역. 동률이면 봇의 동맹이 있는 지역, 그다음은 가나다순.`, "nprEmp", {
    skip: x => x.g.inactiveHRE || !x.isBot(x.g.emperor), skipTo: "nprEmp"
  })),
  nprEmp: SRC("규칙서 45쪽", DICE(x => `NPR 황제의 제국 권위 주사위를 굴린다(규칙서 45쪽, 5페이즈 B3). 현재 제국 권위 ${x.g.IA}.`, [
    { when: [1, 2, 3, 4, 5, 6], label: "결과 적용", next: "nprApply" }
  ], { skip: x => x.g.inactiveHRE || x.g.emperor !== "NPR", skipTo: "deck" })),
  nprApply: SRC("규칙서 45쪽", DO(x => {
    const n = Math.max(0, Math.min(6, iaRollResult(+x.f.lastDie, x.g.IA)));
    return n === x.g.IA ? `제국 권위는 ${n} 그대로다.` : `제국 권위가 ${x.g.IA}에서 ${n}(으)로 ${n > x.g.IA ? "오른다" : "내려간다"}.`;
  }, "r19e2", { fx: x => { const n = Math.max(0, Math.min(6, iaRollResult(+x.f.lastDie, x.g.IA))); return n !== x.g.IA ? [fx.game("IA", n)] : []; } })),
  r19e2: SRC("시나리오 3 책자 19쪽 선택 규칙 19", Q("선택 규칙 19: 제국 권위가 1 또는 0으로 떨어졌는가?", "r19e2Go", "deck", { skip: x => !r19On(x.g), skipTo: "deck", auto: x => typeof iaDropped === "function" ? iaDropped(x) : undefined, yesFx: () => [fx.flag("iaElect", true)] })),
  r19e2Go: CALL("elect", "deck", { entry: "rel" }),
  deck: SRC("1인&봇 규칙서 3쪽 · 규칙서 10쪽", DO(x => `${x.g.inactiveHRE ? "" : "황제가 모든 외부 공격측과 평화 상태라면 HRE 방어 표시를 치운다. "}봇 덱 섞기는 적용할 때 자동으로 한다: 이벤트·발상 카드는 다시 넣고, 초점 행동에 쓴 카드는 치워 두고, 나머지 사용 카드의 절반(올림)만 다시 넣는다. ${startPlayerText(x)}`, "adv")),
  adv: SRC("규칙서 11쪽", PICK("다음은 어떻게 진행하는가?", x => [
    { v: "round", label: `${x.g.age}시대 ${x.g.round + 1}라운드로`, sub: x.g.round >= 4 ? "보통 한 시대는 4라운드를 넘지 않습니다" : "같은 시대 다음 라운드" },
    ...(x.g.age < 4 ? [{ v: "age", label: `제${x.g.age + 1}시대 1라운드로`, sub: "이벤트 덱이 바닥났다: 시대 종료 절차, 봇 덱을 새 시대 기준으로 다시 구성" }] : [])
  ], "ageEnd", {
    store: "advance",
    hint: "최종 위신 계산(규칙서 11쪽 4.7): 라운드가 끝났을 때 시나리오 이벤트 덱이 비었거나, 누군가 위신 100 이상이면서 다른 모두보다 20 이상 앞섰거나, 5페이즈가 끝났을 때 누군가의 도시와 종속국이 모두 보드에 놓였다면 게임이 끝납니다. 봇도 인간 플레이어와 같은 방식으로 최종 위신을 얻습니다(1인&봇 규칙서 3쪽)."
  })),
  ageEnd: SRC("1인&봇 규칙서 3쪽 · 규칙서 11쪽", DO("시대 종료 절차: 왕실 결혼 토큰이 하나라도 보드에 있는 플레이어 국가는 위신 1을 얻는다. 인간 플레이어는 자신의 왕실 결혼 하나를 제거하거나(가능하면 NPR에서) 외교 2를 내지만, 봇은 자신의 왕실 결혼을 제거하지 않는다(1인&봇 규칙서 3쪽). 봇 덱은 각 봇 국가의 새 시대 준비대로 다시 만든다.", "scAge", {
    skip: x => !(x.f.advance && x.f.advance.v === "age"), skipTo: "scAge"
  })),
  scAge: SRC("시나리오 책자", DO(x => `시나리오 규칙 확인 — ${scCheckText(x.g, "age")} 해당하는 봇이 있다면 라운드 종료를 적용한 뒤(새 시대 덱이 만들어진 다음) 봇 카드 ‘세부 상태’의 ‘봇 교체’로 바꾸세요.`, "fin", {
    skip: x => !(x.f.advance && x.f.advance.v === "age" && scCheckText(x.g, "age")), hint: x => scCheckHint(x.g)
  })),
  fin: END("done")
});

/* ---------------------------------------------------------------- 인간 플레이어 행동이 봇에게 미치는 영향 (1인&봇 규칙서 2–6·9쪽) */
const PB = (text, next, o = {}) => ({ t: "pickBot", text, next, ...o });
const plusMinus = n => (n > 0 ? "+" : "") + n;
chart("human", "플레이어 행동", 4, "act", {
  act: SRC("1인&봇 규칙서 2–4·9쪽", PICK("{플레이어}가 어떤 행동을 했는가?", () => [
    { v: "trade", label: "무역 행동", sub: "봇의 부가 무역 수입", next: "tKind" },
    { v: "dow", label: "전쟁 선포", sub: "봇·봇의 동맹 공격, 신성 로마 제국 방어", next: "dTgt" },
    { v: "event", label: "이벤트", sub: "이 플레이어의 이벤트 행동 · 봇에게 영향이 없어도 이것을 고름", next: "eBots" },
    { v: "papal", label: "교황청·추기경", sub: "추기경 밀어내기, 파문, 교황청 통제자 변경", next: "pPush" },
    { v: "spy", label: "첩보·외교 행동", sub: "봇의 반군 주사위, 봇 영향력 제거", next: "sRebel" },
    { v: "peace", label: "봇과 평화", sub: "전쟁 종료와 봇 군대 제거", next: "qBot" },
    { v: "other", label: "그 밖의 효과", sub: "봇 파워·추기경·영향력을 직접 조정", next: "oBots" },
    { v: "pass", label: "패스", sub: "이 플레이어를 패스로 표시", next: "pass" },
    { v: "none", label: "봇에게 영향 없는 행동", sub: "이벤트가 아닌 행동 · 기록만 남김", next: "fin" }
  ], "fin", {
    store: "hact",
    hint: x => {
      const id = x.humanId;
      const s = id && x.g.lastTurn ? finalStatus(x.g, id) : null;
      return s === "free" ? "마지막 차례: 무역·전쟁 선포·이벤트·교황청·첩보·‘봇에게 영향 없는 행동’·패스를 기록하면 이 플레이어의 마지막 행동으로 셉니다(‘봇과 평화’, ‘그 밖의 효과’는 세지 않음). 그 뒤에도 이벤트를 하지 않았다면 이벤트 차례가 1번 더 남습니다."
        : s === "event" ? "마지막 차례: 이 플레이어는 이벤트 차례만 남았습니다. 이벤트 행동을 기록하세요(봇에게 영향이 없어도 ‘이벤트’를 고르고 봇 선택은 비워 둡니다)." : "";
    }
  })),

  /* 무역 — 4쪽 '인간 플레이어 거래' */
  tKind: PICK("{플레이어}가 거래한 무역소는?", () => [
    { v: "sea", label: "중앙 지도의 해상 무역소", sub: "조건에 맞는 봇마다 봇 파워 2" },
    { v: "far", label: "먼 대륙의 해상 무역소", sub: "조건에 맞는 봇마다 봇 파워 3" },
    { v: "inland", label: "내륙 무역소", sub: "그 무역소에 인접한 도시가 있는 봇마다 봇 파워 2" }
  ], "tBots", { store: "tradeKind" }),
  tBots: BOTS(x => x.f.tradeKind && x.f.tradeKind.v === "inland"
    ? "그 무역소에 인접한 도시가 하나 이상 있는 봇을 고른다."
    : "부가 무역 수입을 받을 수 있는 봇을 고른다. (규칙서 34쪽 조건에 맞는 봇 모두)", "tMerc", {
    store: "tradeBots", allowNone: true,
    hint: "조건에 맞는 봇만 직접 고르세요(처음에는 아무 봇도 선택되어 있지 않습니다). 봇은 그 무역소에 상인이 없어도 부가 무역 수입을 받을 수 있습니다(1인&봇 규칙서 4쪽).",
    rule: { title: "규칙서 34쪽 — 무역 수입을 받을 수 있는 조건", items: [
      "무역소 적격성: 플레이어의 수도와 그 무역소 사이의 지역과 해상 구역이 도시, 종속국, 영향력, 소형선 등으로 연결되어 있어야 합니다. 내륙 무역소가 위치한 그 지역 자체는 이 조건에서 제외되며, 점령된 지방의 도시와 종속국도 연결에 포함됩니다.",
      "추가 조건: 일부 무역 카드에는 그 무역소에서 수입을 얻기 위한 추가 조건이 적혀 있습니다. 주요 지방에 도시나 종속국, 역동적 NPR 토큰이 있어야 하거나, 주요 지방 1곳을 소유해야 하는 식입니다.",
      "수입 인원: 한 번의 무역 행동으로 한 무역소에서 수입을 얻을 수 있는 플레이어는 3명까지입니다(수입 행 하나에 1명)."
    ] }
  }),
  tMerc: Q("{플레이어}가 ‘중상주의’ 발상을 보유했고, 주요 지방에서 무역력 3 이상을 확보했는가?", "tPay", "tPay", {
    skip: x => !(x.f.tradeBots && x.f.tradeBots.length),
    yesFx: () => [fx.flag("merc", true)], noFx: () => [fx.flag("merc", false)],
    hint: "그렇다면 봇이 이 거래로 받는 봇 파워가 1 줄어듭니다."
  }),
  tPay: DO(x => {
    const base = x.f.tradeKind && x.f.tradeKind.v === "far" ? 3 : 2;
    const v = Math.max(0, base - (x.f.merc ? 1 : 0));
    const list = x.f.tradeBots || [];
    return list.length
      ? `${list.map(x.botName).join(", ")}: 각각 봇 파워를 ${v} 얻고, 봇 상인을 이 무역소로 옮긴다.`
      : "부가 무역 수입을 받는 봇이 없다.";
  }, "fin", {
    fx: x => {
      const v = Math.max(0, (x.f.tradeKind && x.f.tradeKind.v === "far" ? 3 : 2) - (x.f.merc ? 1 : 0));
      return v ? (x.f.tradeBots || []).map(n => fx.gain(v, n)) : [];
    }
  }),

  /* 전쟁 선포 — 4쪽 '봇에게 전쟁 선포', 6쪽 '봇 황제'·'봇 HRE 소속국' */
  dTgt: BOTS("전쟁 선포를 받은 봇을 고른다. 동맹이 공격받은 봇도 포함한다.", "dRun", {
    store: "dowBots", allowNone: true, fx: x => [fx.flag("attacker", x.humanId)],
    hint: "봇이나 봇의 동맹에게 전쟁이 선포되면 그 봇은 전쟁 선포 3·4단계(지원군 요청, 봇 파워 획득과 징병)를 처리합니다. 종속국에는 전쟁을 선포할 수 없고 그 종주국에 선포합니다(규칙서 33쪽 11.4) — 종주국이 봇의 동맹이면 그 봇도 고르세요."
  }),
  dRun: EACH("dowd", x => x.f.dowBots || [], "dJoin"),
  dJoin: BOTS("대상의 방어 지원군 요청을 수락해 참전한 다른 봇을 고른다.", "dJoinRun", {
    store: "joinBots", allowNone: true,
    filter: (x, b) => !(x.f.dowBots || []).includes(b.nation),
    hint: "봇은 이미 상대 플레이어와 전쟁 중이 아니라면 모든 방어 지원군 요청을 수락합니다. 공격 지원군 요청은 모두 거부합니다. 신성 로마 제국 방어로 나서는 봇 황제는 여기서 고르지 말고 다음 단계에서 처리합니다. 이미 전쟁 중이라 거부한 봇은 그 NPR과의 동맹 토큰을 제거하고 휴전 토큰을 놓습니다(전쟁 중이므로 위신·영향력 불이익은 없음, 규칙서 32쪽)."
  }),
  dJoinRun: EACH("dowj", x => x.f.joinBots || [], "dHre"),
  dHre: CALL("hreDef", "fin", { skip: x => !!x.g.inactiveHRE }),

  /* 이벤트 — 1쪽 '이벤트 처리', 9쪽 '일반 이벤트 규칙' */
  eBots: SRC("1인&봇 규칙서 2·9쪽", BOTS("이 이벤트의 영향을 받은 봇을 고른다.", "eEach", {
    store: "evBots", allowNone: true,
    hint: "다른 플레이어 국가의 이벤트에 봇이 영향받을 때도 봇 이벤트 행동의 일반 이벤트 규칙과 부가 효과 규칙을 적용합니다. 봇이 선택지를 골라야 하면 A)를, 하위 선택지는 첫 번째를 고릅니다."
  })),
  eEach: EACH("humEffect", x => x.f.evBots || [], "eWar"),
  eWar: SRC("1인&봇 규칙서 2·9쪽", Q("이 이벤트로 봇에게 전쟁이 선포됐는가?", "dTgt", "fin", { hint: "그렇다면 전쟁 선포 처리로 이어집니다." })),
  oBots: SRC("1인&봇 규칙서 2·9쪽", BOTS("효과를 받은 봇을 고른다.", "oEach", { store: "evBots", allowNone: true })),
  oEach: EACH("humEffect", x => x.f.evBots || [], "fin"),

  /* 교황청 — 규칙서 45쪽 추기경 */
  pPush: SRC("규칙서 45쪽", Q("{플레이어}가 추기경을 얻으면서 봇의 추기경이 교황청 트랙 밖으로 밀려났는가?", "pPushBot", "pEx", {
    auto: x => x.g.inactivePapalCuria ? false : undefined,
    skip: x => curiaOn(x.g), skipTo: "pGain",
    hint: "새 추기경은 1번 칸에 놓고 나머지를 오른쪽으로 한 칸씩 옮깁니다. 맨 오른쪽 칸에 있던 추기경은 소유자에게 돌아갑니다(로마 칸 제외)."
  })),
  pPushBot: SRC("규칙서 45쪽", PB("추기경이 밀려난 봇을 고른다.", "pEx", { fx: (x, n) => [fx.add("cardinals", -1, n)], none: "pEx", noneLabel: "해당 봇 없음" })),
  /* v76: 교황청 추기경 트랙을 추적하면 얻은 추기경을 1번 칸에 놓고, 밀려나는 추기경은 트랙이 정한다 */
  pGain: SRC("규칙서 45쪽", Q("{플레이어}가 추기경을 얻었는가?", "pEx", "pEx", {
    auto: x => x.humanId && !cuCath(x.g, x.humanId) ? false : undefined,
    yesFx: x => x.humanId ? [fx.cu("add", x.humanId)] : [],
    hint: x => x.humanId ? `얻었다면 1번 칸에 놓습니다. ${cuAddPreview(x.g, x.humanId)}` : "얻었다면 1번 칸에 놓습니다."
  })),
  pEx: SRC("규칙서 46쪽", Q("{플레이어}가 봇을 파문했는가?", "pExBot", "pCtrl", { auto: x => x.g.inactivePapalCuria ? false : undefined })),
  pExBot: SRC("규칙서 46쪽", PB("파문당한 봇을 고른다.", "pCtrl", {
    filter: (x, b) => b.religion === "Catholic" || b.religion === "Counter-reformed",
    fx: (x, n) => [fx.add("cardinals", -1, n), fx.add("influence", -4, n)], none: "pCtrl", noneLabel: "해당 봇 없음",
    hint: "파문당한 국가는 위신 1과 추기경 1을 잃고, 가톨릭 지역에서 영향력 4개를 버립니다."
  })),
  pCtrl: SRC("규칙서 45쪽", Q("교황청 통제자가 바뀌었는가?", "pCtrlPick", "fin", { auto: x => x.g.inactivePapalCuria ? false : undefined, skip: x => curiaOn(x.g), skipTo: "fin" })),
  pCtrlPick: SRC("규칙서 45쪽 · 1인&봇 규칙서 3쪽", PICK("새 교황청 통제자는?", x => [
    ...x.humans.map(h => ({ v: "Human", label: h, sub: "인간 플레이어" })),
    ...x.bots.map(b => ({ v: b.nation, label: x.botName(b.nation), sub: "봇" })),
    { v: "NPR", label: "없음(비플레이어 국가)", sub: "" }
  ], "fin", {
    fx: (x, o) => o.v !== x.g.papalController ? [fx.game("papalController", o.v)] : [],
    hint: "교황청 통제자인 봇은 라운드 수입에 봇 파워 1을 더 받습니다. 바뀌면 그 보너스도 따라 옮겨집니다."
  })),

  /* 첩보·외교 — 4쪽 '반군 주사위 굴리기'·'첩보 행동' */
  sRebel: Q("{플레이어}의 행동으로 봇이 반군 주사위를 굴렸는가?", "sRebelBot", "sInf", {
    hint: "봇은 자신을 대상으로 하는 첩보 행동을 방어하지 않습니다."
  }),
  sRebelBot: PB("반군 주사위를 굴린 봇을 고른다.", "sRebelRes", { store: "rebBot", none: "sInf", noneLabel: "해당 봇 없음" }),
  sRebelRes: Q(x => `${x.botName(x.f.rebBot)}의 굴림에 봇 파워 손실 결과가 하나라도 나왔는가?`, "sInf", "sInf", {
    yesFx: x => [fx.lose(1, x.f.rebBot)],
    hint: "주사위를 몇 개 굴리든 한 번의 굴림에서 봇이 잃는 봇 파워는 최대 1입니다. 반란은 가능하면 봇 군대가 있는 지역에 적용하고, 반군이 해방한 지방이 있는 지역에는 봇이 영유권을 놓습니다."
  }),
  sInf: Q("봇의 영향력이 제거되거나 교체됐는가?", "sInfN", "fin"),
  sInfN: { t: "botNums", text: "봇마다 잃은 영향력 수를 고른다.", next: "fin", choices: [0, 1, 2, 3, 4, 5, 6], fx: (x, map) => Object.entries(map).filter(([, v]) => v > 0).map(([n, v]) => fx.add("influence", -v, n)) },

  /* 평화 — 2쪽 'D. 평화 처리' */
  qBot: SRC("1인&봇 규칙서 2쪽 · 규칙서 30쪽", PB("{플레이어}와 평화를 맺은 봇을 고른다.", "qCap", {
    store: "peaceBot", filter: (x, b) => b.atWar, none: "fin", noneLabel: "전쟁 중인 봇이 없음",
    fx: (x, n) => [...warEnd(x, x.humanId, botId(n)), ...truceStart(x, x.humanId, botId(n))]
  })),
  qCap: SRC("평화 처리 흐름도", Q(x => `이 평화 조약으로 ${x.botName(x.f.peaceBot)}이 점령당했던 수도를 돌려받았는가?`, "qAll", "qAll", {
    yesFx: x => [fx.lose(2, x.f.peaceBot)],
    hint: "점령된 수도는 적법한 소유국에 반환하고, 돌려받는 쪽이 점령국에 두카트 10을 냅니다(소유국이 NPR이면 공급처에서). 패자에게 요구할 수 있는 두카트는 지방 반환 뒤 패전국 전체 조세 수입의 2배까지입니다(규칙서 29쪽). 봇은 두카트 대신 봇 파워 2를 잃습니다(평화 처리 흐름도)."
  })),
  qAll: SRC("1인&봇 규칙서 2쪽", Q(x => `이 평화로 ${x.botName(x.f.peaceBot)}의 전쟁이 모두 끝났는가?`, "qOff", "qPart", {
    auto: x => warsOf(x.g, botId(x.f.peaceBot)).length || (typeof botNprWarsLeft === "function" && botNprWarsLeft(x, x.f.peaceBot)) ? false : undefined,
    hint: x => { const w = warsOf(x.g, botId(x.f.peaceBot)); return w.length ? `아직 기록된 전쟁 상대: ${w.map(id => roleName(x, id)).join(", ")}` : "기록된 플레이어 국가 전쟁 상대는 더 없습니다. 비플레이어 국가와의 전쟁이 남았는지 확인하세요."; }
  })),
  qOff: SRC("1인&봇 규칙서 2쪽", DO(x => `${x.botName(x.f.peaceBot)}은 평화 상태가 된다. 지도에서 봇의 군대를 제거한다. (군대가 있는 지역의 봇 지방에 소요나 반군이 있다면 그대로 둔다)`, "fin", {
    fx: x => [fx.set("nprWar", false, x.f.peaceBot), fx.set("enemyEmpty", false, x.f.peaceBot), fx.set("enemyInside", false, x.f.peaceBot), fx.set("occupied", false, x.f.peaceBot)],
    hint: "봇이 완전 합병됐다면 1인&봇 규칙서 6쪽 '봇 국가 교체하기'를 따릅니다. 침입·점령 표시도 함께 끕니다. 다른 적이 남아 있다면 상태판에서 다시 켜세요."
  })),
  qPart: SRC("1인&봇 규칙서 2쪽", DO(x => `${x.botName(x.f.peaceBot)}은 아직 다른 전쟁 중이다. 평화 조건에 따라 지방·위신 변화만 보드에 적용한다.`, "fin")),

  pass: SRC("1인&봇 규칙서 2쪽", DO(x => `{플레이어}가 패스한다. (${x.passOrder}번째 패스)`, "fin", {
    fx: x => x.humanId ? [fx.humanPass(+x.humanId.slice(6), true)] : [fx.game("passedHumansNum", Math.min(x.g.humanPlayersNum, x.g.passedHumansNum + 1))],
    hint: "패스 순서는 봇이 패스할 때 받는 봇 파워(첫 번째 2, 두 번째 1)에 영향을 줍니다."
  })),
  fin: END("done")
});
/* 봇 한 명이 받은 효과를 봇 기준으로 환산 (9쪽 일반 이벤트 규칙) */
const EFFECT_ROWS = [
  { k: "mp", label: "군주력", sub: "얻거나 잃은 군주력 → 같은 수의 봇 파워", min: -9, max: 9, step: 1, conv: n => n ? [n > 0 ? fx.gain(n) : fx.lose(-n)] : [], show: n => `봇 파워 ${plusMinus(n)}` },
  { k: "duc", label: "두카트", sub: "10두카트마다 봇 파워 1 (올림, 최대 3)", min: -60, max: 60, step: 5, conv: n => { const b = Math.min(3, Math.ceil(Math.abs(n) / 10)); return n ? [n > 0 ? fx.gain(b) : fx.lose(b)] : []; }, show: n => `봇 파워 ${n > 0 ? "+" : "−"}${Math.min(3, Math.ceil(Math.abs(n) / 10))}` },
  { k: "stab", label: "안정도 상승 중 소요가 없던 단계", sub: "단계마다 소요 1을 제거하고, 제거할 소요가 없으면 봇 파워 2", min: 0, max: 3, step: 1, conv: n => n ? [fx.gain(2 * n)] : [], show: n => `봇 파워 +${2 * n}` },
  { k: "bp", label: "봇 파워", sub: "효과가 봇 파워를 직접 바꿀 때", min: -9, max: 9, step: 1, conv: n => n ? [n > 0 ? fx.gain(n) : fx.lose(-n)] : [], show: n => `봇 파워 ${plusMinus(n)}` },
  { k: "card", label: "추기경", sub: "‘추기경 사망’ 부가 효과에서는 봇의 추기경을 무시", min: -3, max: 3, step: 1, conv: n => n ? [fx.add("cardinals", n)] : [], show: n => `추기경 ${plusMinus(n)}` },
  { k: "inf", label: "영향력", sub: "지도에 놓거나 버린 봇 영향력", min: -9, max: 9, step: 1, conv: n => n ? [fx.add("influence", n)] : [], show: n => `영향력 ${plusMinus(n)}` }
];
chart("humEffect", "봇이 받은 효과", 9, "eff", {
  eff: { t: "effects", text: "{봇}이 받은 효과를 입력한다. 봇 기준으로 환산해 장부에 올린다.", next: "fin", rows: EFFECT_ROWS,
    hint: "보드에서만 처리할 것: 안정도 하락은 단계마다 소요 1, 동맹·왕실 결혼을 얻거나 잃으면 기본 조세 수입이 가장 높은(얻음)·낮은(잃음) NPR을 고름, 종속국을 얻으면 대신 도시를 얻음, ‘해상 실종’은 봇에게 영향 없음, ‘원주민 봉기’에서 봇은 소요를 무시합니다." },
  fin: END("done")
});
