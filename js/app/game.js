/* ==========================================================================
   게임 화면 · 플로우차트 실행기 · 변경 장부
   ========================================================================== */
const HIST_KEY = "eupop-kr.gameHistory";
const ACTIONS = {
  "event": { ko: "이벤트", chart: "event" },
  "military": { ko: "군사", chart: "military" },
  "diplomacy": { ko: "외교", chart: "diplomacy" },
  "naval": { ko: "해상", chart: "naval" },
  "explore": { ko: "탐험", chart: "explore" },
  "colonize": { ko: "식민화", chart: "colonize" },
  "unrest": { ko: "소요", chart: "unrest" },
  "papal curia": { ko: "교황청", chart: "papal" },
  "convert": { ko: "개종", chart: "convert" },
  "idea": { ko: "발상", chart: "idea" },
  "spy": { ko: "스파이", chart: "spy" },
  "focus (eco.)": { ko: "초점(경제)", chart: "focus", focus: "Economics" },
  "focus (exp.)": { ko: "초점(확장)", chart: "focus", focus: "Expansion" },
  "focus (pol.)": { ko: "초점(정치)", chart: "focus", focus: "Politics" },
  "focus (war.)": { ko: "초점(전쟁)", chart: "focus", focus: "Warfare" }
};
const FOCUS_ACTIONS = ["focus (eco.)", "focus (exp.)", "focus (pol.)", "focus (war.)"];
const FIELD_KO = {
  bpLeft: "가용 봇 파워", bpSpent: "사용 봇 파워", influence: "영향력", cardinals: "추기경", colonists: "개척자",
  colonialClaims: "식민지 영유권", adminIdeas: "행정 발상", diploIdeas: "외교 발상", milIdeas: "군사 발상",
  QFTNW: "신대륙 탐험", atWar: "전쟁 중", enemyInside: "침입당함", occupied: "점령당함", canSiege: "공성 가능",
  availableManpower: "인력 남음", pickedEvent: "이벤트 선택함", passedRound: "패스함", religion: "국교",
  focus: "초점", focusCubes: "초점 큐브", extraBpIncome: "추가 수입", enemyEmpty: "적 지방 없음", nprWar: "NPR과 전쟁 중"
};
const FLAG_KEYS = ["atWar", "nprWar", "enemyEmpty", "enemyInside", "occupied", "canSiege", "availableManpower", "pickedEvent", "passedRound"];
const COUNT_KEYS = ["influence", "cardinals", "colonists", "colonialClaims", "adminIdeas", "diploIdeas", "milIdeas"];
const NODE_KIND = { q: "질문", do: "지시", dice: "주사위", num: "입력", pick: "선택", bots: "선택", botNums: "입력", botFlags: "상태 확인", pickBot: "선택", draw: "봇 카드", income: "수입", colonists: "개척자", target: "대상 지정 차트", effects: "효과 환산" };

function cardInfo(id) {
  const first = id === 1 ? "event" : [2, 3, 4].includes(id) ? "military" : [5, 6, 7, 8].includes(id) ? "diplomacy" : [9, 10].includes(id) ? "naval" : id === 11 ? "explore" : id === 12 ? "colonize" : [13, 20, 21, 22, 23].includes(id) ? "unrest" : id === 14 ? "papal curia" : [15, 16, 17, 18, 19].includes(id) ? "convert" : "idea";
  const second = [13, 14].includes(id) ? "spy" : id === 15 ? "papal curia" : [16, 20].includes(id) ? "focus (eco.)" : [17, 21].includes(id) ? "focus (exp.)" : [18, 22].includes(id) ? "focus (pol.)" : [19, 23].includes(id) ? "focus (war.)" : null;
  const war = [5, 6, 12, 15].includes(id) ? "military" : id === 11 ? "naval" : [13, 14].includes(id) ? "spy" : null;
  const cost = id === 1 ? 0 : [2, 3, 9, 16, 17, 18, 19, 20, 21, 22, 23].includes(id) ? 1 : [4, 7, 8, 10, 11, 13, 14, 15].includes(id) ? 2 : 3;
  const discard = [14, 15, 21].includes(id) ? "행정" : [7, 8, 22].includes(id) ? "외교" : [2, 3, 9, 23].includes(id) ? "군사" : null;
  return { id, first, second, war, cost, discard };
}
const clone = (o) => o == null ? o : JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = (n) => String(n).padStart(2, "0");
const unitsFor = (diff) => ({ Easy: 7, Normal: 9, Hard: 9, "Very Hard": 11 }[diff] || 9);

/* ---------- 상태 적용 ---------- */
function applyBotEntry(b, e) {
  if (!b) return;
  if (e.k === "bp") {
    if (e.op === "spend") { const n = Math.min(e.v, b.bpLeft); b.bpLeft -= n; b.bpSpent += n; }
    else if (e.op === "gain") b.bpLeft += e.v;
    else if (e.op === "lose") b.bpLeft = Math.max(0, b.bpLeft - e.v);
    else if (e.op === "income") { b.bpSpent = 0; b.bpLeft += e.v; }
    return;
  }
  if (e.op === "add") b[e.k] = Math.max(0, (b[e.k] || 0) + e.v);
  else b[e.k] = e.v;
}
/* 토큰 제한 (1인&봇 규칙서 4쪽): 봇 큐브는 30개. 모자라면 사용 봇 파워 → 영향력 → 가용 봇 파워 순으로 회수 */
const CUBE_LIMIT = 30;
const cubeCount = b => (b.bpLeft || 0) + (b.bpSpent || 0) + (b.influence || 0) + (b.cardinals || 0) + (b.colonists || 0) + (b.focusCubes || 0);
function trimCubes(b) {
  let over = cubeCount(b) - CUBE_LIMIT;
  if (!b || over <= 0) return null;
  const t = { spent: 0, inf: 0, left: 0 };
  const take = (k, key) => { const n = Math.min(over, b[k] || 0); if (n > 0) { b[k] -= n; t[key] += n; over -= n; } };
  take("bpSpent", "spent"); take("influence", "inf"); take("bpLeft", "left");
  return t;
}
function trimText(t) {
  return [t.spent ? `사용 봇 파워 ${t.spent}` : "", t.inf ? `영향력 ${t.inf}(봇의 동맹·왕실 결혼이 없는 지역 중 수도에서 먼 곳부터, 그다음은 기본 조세가 가장 낮은 동맹 지역)` : "", t.left ? `가용 봇 파워 ${t.left}` : ""].filter(Boolean).join(", ");
}
function trimAll(g) {
  return g.botPlayers.map(b => { const t = trimCubes(b); return t ? `${natName(b)}봇 ${trimText(t)}` : ""; }).filter(Boolean);
}
function applyGameEntry(g, e) {
  const bot = (n) => g.botPlayers.find(b => b.nation === n);
  if (e.k === "papalController") {
    if (g.papalController === e.v) return;
    const o = bot(g.papalController); if (o) o.extraBpIncome = Math.max(0, o.extraBpIncome - 1);
    g.papalController = e.v;
    const nb = bot(e.v); if (nb) nb.extraBpIncome += 1;
  } else if (e.k === "emperor") {
    if (g.emperor === e.v) return;
    const bon = emperorBonus(g.IA);
    const o = bot(g.emperor); if (o) o.extraBpIncome = Math.max(0, o.extraBpIncome - bon);
    g.emperor = e.v;
    const nb = bot(e.v); if (nb) nb.extraBpIncome += bon;
  } else if (e.k === "IA") {
    const v = clamp(e.v, 0, 6);
    const em = bot(g.emperor); if (em) em.extraBpIncome = Math.max(0, em.extraBpIncome + emperorBonus(v) - emperorBonus(g.IA));
    g.IA = v;
  } else if (e.k === "humanPass") {
    const n = g.humanPlayersNum || 0;
    if (!Array.isArray(g.humanPassed) || g.humanPassed.length !== n) g.humanPassed = Array(n).fill(false);
    g.humanPassed[e.v[0]] = !!e.v[1];
    logPass(g, "human:" + e.v[0], !!e.v[1]);
    g.passedHumansNum = g.humanPassed.filter(Boolean).length;
  } else if (e.k === "humanEvent") {
    setHumanEvent(g, e.v[0], e.v[1]);
  } else if (e.k === "war") {
    g.wars = (g.wars || []).filter(w => warKey(w[0], w[1]) !== warKey(e.v[0], e.v[1]));
    if (e.op === "add") { g.wars.push(e.v.slice()); g.truces = (g.truces || []).filter(t => warKey(t.v[0], t.v[1]) !== warKey(e.v[0], e.v[1])); }
  } else if (e.k === "pres") {
    g.pres = g.pres || {};
    const id = e.v[0], v = +e.v[1] || 0;
    g.pres[id] = e.op === "set" ? v : (g.pres[id] || 0) + v;
  } else if (e.k === "truce") {
    g.truces = (g.truces || []).filter(t => warKey(t.v[0], t.v[1]) !== warKey(e.v[0], e.v[1]));
    if (e.op === "add") g.truces.push({ v: e.v.slice(), at: e.at != null ? e.at : roundIdx(g) });
  } else if (e.k === "curia") {
    curiaApply(g, e);
  } else { g[e.k] = e.v; if (e.k === "startPlayer") g.turnPtr = e.v; }
}
function applyEntry(g, e) {
  /* v76: 교황청 추기경 트랙을 추적하면 봇 추기경 수의 증감은 트랙에서 처리 (얻으면 1번 칸, 잃으면 가장 오른쪽) */
  if (!e.game && e.k === "cardinals" && typeof curiaOn === "function" && curiaOn(g)) { curiaBotDelta(g, e); return; }
  if (e.game) applyGameEntry(g, e); else applyBotEntry(g.botPlayers.find(b => b.nation === e.who), e);
  if (!e.game && e.k === "passedRound") logPass(g, botId(e.who), !!e.v);
}
/* 패스 순서 기록: 다음 라운드 선 플레이어를 정할 때 씀 (규칙서 10쪽 5페이즈 B6) */
function logPass(g, id, on) {
  g.passLog = (g.passLog || []).filter(r => r !== id);
  if (on) g.passLog.push(id);
}
/* 선 플레이어부터 시계 방향 차례 순서 */
function rotatedOrder(g) {
  const ord = (g.kr && Array.isArray(g.kr.order)) ? g.kr.order : null;
  if (!ord) return [...Array.from({ length: g.humanPlayersNum || 0 }, (_, i) => "human:" + i), ...g.botPlayers.map(b => botId(b.nation))];
  const i = Math.max(0, ord.indexOf(g.startPlayer));
  return ord.slice(i).concat(ord.slice(0, i));
}
function projectGame() {
  const g = state.game;
  const p = {};
  ["name", "age", "round", "papalController", "emperor", "IA", "lastTurn", "actionPhaseEnd", "passedHumansNum", "humanPlayersNum", "inactiveHRE", "inactivePapalCuria", "inactiveMilestones", "empRealm", "hreRel", "opt19", "empNpr", "opt8"].forEach(k => { p[k] = g[k]; });
  if (g.kr) p.kr = g.kr;
  p.wars = (g.wars || []).map(w => w.slice());
  p.truces = (g.truces || []).map(t => ({ v: t.v.slice(), at: t.at }));
  p.pres = { ...(g.pres || {}) };
  p.botPlayers = g.botPlayers.map(b => { const c = { ...b }; delete c.deck; return c; });
  p.humanPassed = (g.humanPassed || []).slice();
  p.humanEvent = (g.humanEvent || []).slice();
  p.finalTurns = g.finalTurns ? { ...g.finalTurns } : null;
  p.lastTurnFrom = g.lastTurnFrom || null;
  p.unpickedDone = !!g.unpickedDone;
  p.turnPtr = g.turnPtr || null;
  p.passLog = (g.passLog || []).slice();
  p.startPlayer = g.startPlayer;
  if (g.curia) p.curia = cuNorm(g.curia);
  if (g.flow) {
    g.flow.ledger.forEach(e => applyEntry(p, e));
    p.cubeTrim = {};
    p.botPlayers.forEach(b => { const t = trimCubes(b); if (t) p.cubeTrim[b.nation] = t; });
  }
  return syncWarFlags(p);
}
/* 전쟁 중 = 기록된 플레이어 국가 전쟁 상대가 있거나 'NPR과 전쟁 중' (1인&봇 규칙서 3·4쪽) */
function syncWarFlags(g) {
  if (!g || !g.botPlayers) return g;
  g.botPlayers.forEach(b => {
    b.atWar = warsOf(g, botId(b.nation)).length > 0 || !!b.nprWar;
    if (!b.atWar) b.enemyEmpty = false;
  });
  return g;
}
function syncHumanPass(g) {
  const n = g.humanPlayersNum || 0;
  if (!Array.isArray(g.humanPassed) || g.humanPassed.length !== n) g.humanPassed = Array.from({ length: n }, (_, i) => i < (g.passedHumansNum || 0));
  g.passedHumansNum = g.humanPassed.filter(Boolean).length;
  if (!Array.isArray(g.humanEvent) || g.humanEvent.length !== n) g.humanEvent = g.humanPassed.slice();
}
function ensureGameFields(g) {
  if (!g) return;
  if (!Array.isArray(g.wars)) g.wars = [];
  if (!Array.isArray(g.truces)) g.truces = [];
  if (!g.pres || typeof g.pres !== "object") g.pres = {};
  g.botPlayers.forEach(b => {
    ensureBotFields(b);
    if (b.nprWar === undefined) b.nprWar = !!b.atWar && warsOf(g, botId(b.nation)).length === 0;
  });
  syncHumanPass(g);
  syncWarFlags(g);
  ensureTurnOrder(g);
  /* 옛 저장 게임: 마지막 차례 중인데 상태가 없으면 아직 패스하지 않은 플레이어에게 행동 1번씩 */
  if (g.lastTurn && !g.finalTurns) { g.finalTurns = {}; rotatedOrder(g).forEach(id => { if (!rolePassed(g, id)) g.finalTurns[id] = "free"; }); }
}
/* 차례 순서(시계 방향): 시나리오 변형의 국가 순서. 옛 저장 게임은 현재 시나리오 데이터에서 다시 만들고, 봇 목록도 이 순서로 맞춥니다. */
function ensureTurnOrder(g) {
  const kr = g.kr;
  if (!kr || !kr.scenario) return;
  if (!Array.isArray(kr.order)) {
    const sc = SCENARIOS.find(s => s.code === kr.scenario);
    const vk = scVariant(g);
    const v = sc && sc.variants.find(vv => vv.key === vk);
    if (!v || (kr.replaced && kr.replaced.length)) return;
    let h = 0;
    const order = v.setup.players.map(p => p.nation && g.botPlayers.some(b => b.nation === p.nation) ? "bot:" + p.nation : "human:" + (h++));
    if (h !== g.humanPlayersNum || order.filter(r => r.startsWith("bot:")).length !== g.botPlayers.length) return;
    kr.order = order;
  }
  if (!g.startPlayer || !kr.order.includes(g.startPlayer)) g.startPlayer = kr.order[0];
  if (!Array.isArray(g.passLog)) g.passLog = [];
  const pos = id => kr.order.indexOf(id);
  if (g.botPlayers.every(b => pos(botId(b.nation)) >= 0)) g.botPlayers.sort((a, b) => pos(botId(a.nation)) - pos(botId(b.nation)));
}
/* 이번 라운드 차례 위치: 선 플레이어부터 시계 방향 (1 = 선 플레이어) */
const turnPos = (g, id) => (g.kr && Array.isArray(g.kr.order)) ? rotatedOrder(g).indexOf(id) + 1 : 0;
const byTurn = (g, ids) => ids.slice().sort((a, b) => turnPos(g, a) - turnPos(g, b));
function ensureBotFields(b) {
  if (b.focusCubes === undefined) b.focusCubes = b.focus && b.focus !== "none" ? 1 : 0;
  if (!b.deck) b.deck = { deck: [], discardedCards: [] };
  if (!b.deck.discardedCards) b.deck.discardedCards = [];
}
function prepareNewDeck(b, age) {
  const excluded = NATIONS[b.nation].deck[age - 1];
  const ids = [];
  for (let i = 1; i <= 24; i++) if (!excluded.includes(i)) ids.push(i);
  b.deck = { deck: shuffle(ids), discardedCards: [] };
  b.excludedCards = excluded.slice();
}
function prepareForNextRound(b) {
  const d = b.deck;
  const keep = d.discardedCards.filter(c => [1, 24].includes(c.id));
  let rest = d.discardedCards.filter(c => ![1, 24].includes(c.id) && !FOCUS_ACTIONS.includes(c.usedAction));
  rest = shuffle(rest).slice(0, Math.ceil(rest.length / 2));
  d.deck = shuffle(d.deck.concat(keep.map(c => c.id), rest.map(c => c.id)));
  d.discardedCards = [];
}
function setAsideCount(b) {
  const inPlay = new Set([...(b.deck.deck || []), ...(b.deck.discardedCards || []).map(c => c.id)]);
  return 24 - (b.excludedCards ? b.excludedCards.length : 4) - inPlay.size;
}

/* ---------- 기록(되돌리기) ---------- */
let gameHistory = store.get(HIST_KEY) || [];
function pushHistory(label) {
  const g = clone(state.game); delete g.flow;
  gameHistory.push({ label, at: Date.now(), game: g });
  if (gameHistory.length > 12) gameHistory = gameHistory.slice(-12);
  store.set(HIST_KEY, gameHistory);
}
function cleanGame(g) { const c = clone(g); delete c.flow; return c; }
function persist() { if (state.game) syncWarFlags(state.game); store.set(GAME_KEY, state.game); }

/* ---------- 플로우 실행기 ---------- */
const F = () => state.game && state.game.flow;
const topFrame = () => F().frames[F().frames.length - 1];
const curChart = () => CHARTS[topFrame().chart];
const curNode = () => curChart().nodes[F().node];

function humanNames(g) {
  if (g.kr && Array.isArray(g.kr.humans) && g.kr.humans.length === g.humanPlayersNum) return g.kr.humans.map(h => `${h} (인간)`);
  return Array.from({ length: g.humanPlayersNum }, (_, i) => g.humanPlayersNum > 1 ? `인간 플레이어 ${i + 1}` : "인간 플레이어");
}
function ctx() {
  const f = F();
  const pg = projectGame();
  if (typeof boardOccFlags === "function") boardOccFlags(pg);
  const pb = {};
  pg.botPlayers.forEach(b => { pb[b.nation] = b; });
  const actor = f ? topFrame().actor : null;
  const p = actor ? pb[actor] : null;
  const botName = (n) => pb[n] ? natName(pb[n]) + "봇" : (NAME_KO[n] || n);
  return {
    actor, actorNation: actor, p, g: pg,
    d: DIFF_BY[p ? p.difficulty : "Normal"] || DIFF_BY.Normal,
    f: f ? f.flags : {}, card: f ? f.card : null,
    deckCount: f && f.deck ? f.deck.deck.length : (actor && state.game.botPlayers.find(b => b.nation === actor) ? state.game.botPlayers.find(b => b.nation === actor).deck.deck.length : 0),
    bots: pg.botPlayers, humans: humanNames(pg),
    botName, relName: (r) => RELIGION_KO[r], isBot: (n) => !!pb[n],
    isTurnBot: !!(f && f.kind === "turn" && actor === f.turnBot), turnBot: f ? f.turnBot : null,
    war: !!(p && p.atWar && !p.enemyEmpty),
    passOrder: pg.passedHumansNum + pg.botPlayers.filter(b => b.passedRound).length + 1,
    humanId: f && f.humanIdx != null ? "human:" + f.humanIdx : (f && f.flags.humanIdx != null ? "human:" + f.flags.humanIdx : null),
    focusType: f ? f.focusType : null
  };
}
function fmt(t, x) {
  let s = typeof t === "function" ? t(x) : (t || "");
  return s.replace(/\{플레이어\}/g, (F() && (F().flags.who || F().who)) || "플레이어").replace(/\{봇\}/g, x.actor ? x.botName(x.actor) : "봇").replace(/\{징병\}/g, String(typeof recruitN === "function" ? recruitN(x) : unitsFor(x.p ? x.p.difficulty : "Normal")));
}
function startFlow(kind, actor, chartId, title, opts = {}) {
  const g = state.game;
  if (g.flow) { toast("진행 중인 행동을 먼저 마치거나 취소하세요."); return; }
  const f = {
    kind, title, turnBot: kind === "turn" ? actor : null,
    frames: [{ chart: chartId, actor, ret: { kind: "root" } }],
    node: opts.entry || CHARTS[chartId].entry,
    trail: [], ledger: [], flags: {}, card: null, deck: null, discards: [],
    seq: 0, eid: 0, manual: false, result: null, collapsed: false, focusType: null
  };
  if (opts.who) f.who = opts.who;
  if (opts.humanIdx != null) f.humanIdx = opts.humanIdx;
  if (kind === "turn") f.deck = clone(g.botPlayers.find(b => b.nation === actor).deck);
  g.flow = f;
  arrive();
  persist();
  renderGameView();
  renderFlow();
}
function snapshot() {
  const f = F();
  return clone({ frames: f.frames, node: f.node, flags: f.flags, card: f.card, deck: f.deck, discards: f.discards, focusType: f.focusType, result: f.result });
}
function restoreSnap(s) {
  const f = F();
  Object.assign(f, clone(s));
}
function pushEntries(effects, stepId, note) {
  const f = F();
  const actor = topFrame().actor;
  (effects || []).forEach(e => {
    if (!e) return;
    if (e.flag) { f.flags[e.flag] = e.v; return; }
    const entry = { id: ++f.eid, step: stepId, k: e.k, op: e.op, v: e.v, note };
    if (e.game) entry.game = true; else entry.who = e.who || actor;
    f.ledger.push(entry);
  });
}
function commitStep(label, effects, next, opts = {}) {
  const f = F();
  const x = ctx();
  const node = curNode();
  const snap = snapshot();
  const id = ++f.seq;
  const text = fmt(node.text || (node.t === "draw" ? "봇 카드를 뽑는다." : ""), x);
  if (opts.store !== undefined && node.store) f.flags[node.store] = opts.store;
  if (node.t === "num" && typeof opts.store === "number") x.__num = opts.store;
  /* 앱이 아는 봇 위신 변화 (app_cards.js PRES_AUTO) — 보드 상태 반영 전에 계산 (목표·발상의 몇 번째인지) */
  if (typeof presAuto === "function") effects = [...(effects || []), ...presAuto(topFrame().chart, f.node, x, opts)];
  const bsnap = typeof boardOnStep === "function" ? boardOnStep(topFrame().chart, f.node, x, next) : null;
  /* v65: 실제로 바뀐 영향력·토큰 (다음 단계 위쪽 ‘방금 보드에 반영함’과 지난 단계 목록에 표시) */
  const chg = bsnap && typeof chgFromSnap === "function" ? chgFromSnap(bsnap) : [];
  pushEntries(effects, id, text);
  f.trail.push({ id, chart: topFrame().chart, node: f.node, actor: topFrame().actor, text, label, auto: !!opts.auto, snap, ...(bsnap ? { bsnap } : {}), ...(chg.length ? { chg } : {}) });
  f.node = next;
  f.manual = false;
  arrive();
}
function endFrame(r) {
  const f = F();
  if (f.frames.length === 1) { f.result = r; return; }
  const fr = f.frames.pop();
  const ret = fr.ret;
  if (ret.kind === "action") {
    if (r === "done" || r === "win" || r === "lose") { if (f.card) f.card.used = ret.action; f.node = ret.done; }
    else if (r === "restart") {
      if (f.card) { f.discards.push({ id: f.card.id, usedAction: null }); f.card = null; }
      f.flags = {};
      f.node = "q1";
    } else f.node = ret.none;
  } else if (ret.kind === "call") {
    if (ret.rest && ret.rest.length) {
      const [nextActor, ...rest] = ret.rest;
      f.frames.push({ chart: ret.chartId, actor: nextActor, ret: { ...ret, rest } });
      f.node = ret.entry || CHARTS[ret.chartId].entry;
    } else f.node = ret.next;
  }
}
function arrive() {
  const f = F();
  for (let guard = 0; guard < 400; guard++) {
    if (f.result) return;
    const node = curNode();
    if (!node) { f.result = "done"; return; }
    const x = ctx();
    if (node.skip && node.skip(x)) { f.node = node.skipTo || node.next || node.no; continue; }
    if (node.oppRoll && f.flags[oppKey()] == null) f.flags[oppKey()] = 1 + Math.floor(Math.random() * 6);
    switch (node.t) {
      case "jump": {
        topFrame().chart = node.chart;
        f.node = node.entry || CHARTS[node.chart].entry;
        continue;
      }
      case "call": {
        const actor = node.actorFlag ? f.flags[node.actorFlag] : (node.actor || topFrame().actor);
        f.frames.push({ chart: node.chart, actor, ret: { kind: "call", next: node.next, chartId: node.chart } });
        f.node = node.entry || CHARTS[node.chart].entry;
        continue;
      }
      case "callEach": {
        const list = (node.list(x) || []).filter(n => x.isBot(n));
        if (!list.length) { f.node = node.next; continue; }
        const [first, ...rest] = list;
        f.frames.push({ chart: node.chart, actor: first, ret: { kind: "call", next: node.next, chartId: node.chart, rest } });
        f.node = CHARTS[node.chart].entry;
        continue;
      }
      case "action": {
        const card = f.card;
        const key = card ? (node.which === "war" ? card.war : node.which === "first" ? card.first : card.second) : null;
        if (!key) { f.node = node.none; continue; }
        const act = ACTIONS[key];
        f.focusType = act.focus || null;
        f.frames.push({ chart: act.chart, actor: topFrame().actor, ret: { kind: "action", done: node.done, none: node.none, action: key } });
        f.node = CHARTS[act.chart].entry;
        continue;
      }
      case "end": endFrame(node.r); continue;
      case "setIdea": {
        f.flags.ideaType = node.type || IDEA_BY_FOCUS[x.p.focus] || "admin";
        f.node = node.next;
        continue;
      }
      case "draw": {
        if (!f.card) {
          const id = f.deck.deck.pop();
          const info = cardInfo(id);
          f.card = { ...info, paid: scCardFree(x.g, x.actor) ? 0 : Math.min(info.cost, x.p.bpLeft), free: scCardFree(x.g, x.actor) };
        }
        return;
      }
      case "target": tgtArrive(node, x); return;
      case "rec": {
        const eff = node.fx ? node.fx(x) : [];
        if (!eff.length) { f.node = node.next; continue; }
        commitStep("자동 기록", eff, node.next, { auto: true });
        return;
      }
      case "dice": {
        if (!f.manual && diceMode === "auto") {
          const faces = node.faces || [1, 2, 3, 4, 5, 6];
          const face = faces[Math.floor(Math.random() * faces.length)];
          const br = node.branches.find(b => b.when.map(String).includes(String(face)));
          f.flags.lastDie = String(face);
          commitStep(`주사위 ${face} · 앱이 굴림${br && node.branches.length > 1 ? ` → ${br.label}` : ""}`, node.fx ? node.fx(x, face) : [], br.next, { auto: true });
          return;
        }
        return;
      }
      case "q": {
        if (!f.manual && node.auto) {
          const v = node.auto(x);
          if (v === true || v === false) {
            const why = node.warCheck && x.p && x.p.atWar && x.p.enemyEmpty ? " · 적 지방 없음이라 봇 선택에서는 평화" : "";
            commitStep((v ? "예" : "아니오") + why, v ? (node.yesFx ? node.yesFx(x) : []) : (node.noFx ? node.noFx(x) : []), v ? node.yes : node.no, { auto: true });
            return;
          }
        }
        return;
      }
      default: return;
    }
  }
}
/* 상대 플레이어 선택 (1인&봇 규칙서 3쪽): 전쟁 중인 상대 우선, 없거나 여럿이면 주사위 1–3 가장 높은 위신, 4–6 가장 높은 조세 수입 */
function oppKey() { return `opp_${topFrame().chart}_${F().node}_${topFrame().actor}`; }
function oppRollHTML(node, x) {
  const d = F().flags[oppKey()];
  if (!d) return "";
  const crit = d <= 3 ? "가장 높은 위신" : "가장 높은 조세 수입";
  const lead = {
    any: `${x.botName(x.actor)}과 전쟁 중인 상대가 있으면 그 상대를 고릅니다. 없거나 여럿이면`,
    war: "전쟁 중인 상대가 여럿이면",
    plain: "",
    tie: `조건에 맞는 상대 플레이어가 여럿이면 ${x.botName(x.actor)}과 전쟁 중인 상대를 우선하고, 그래도 여럿이면`
  }[node.oppRoll];
  const ws = x.actor ? warsOf(x.g, botId(x.actor)) : [];
  const dead = !!(x.p && x.p.enemyEmpty);
  const warLine = node.oppRoll === "plain" ? "" : `<p class="small muted">기록된 전쟁 상대: ${ws.length ? esc(ws.map(id => roleName(x, id)).join(", ")) : "없음"}${dead && ws.length ? " — 적에게 남은 지방이 없어 봇 선택에서는 전쟁 중이 아닌 것으로 봅니다" : ws.length === 1 && node.oppRoll === "any" ? " — 이 상대를 고릅니다" : ""}. 적 중 일부에게만 남은 지방이 없다면 그 적은 빼고 판단하세요.</p>`;
  return `${warLine}<div class="tg-cand"><span class="tg-die mono" aria-label="주사위 ${d}">${d}</span><div><b>${crit}의 상대</b><small>상대 플레이어 선택 주사위 · 1–3 위신, 4–6 조세 수입</small></div></div>
    <p class="nhint">${esc(lead ? lead + " " : "")}${crit}의 상대 플레이어를 고릅니다. 동률이면 봇보다 인간 플레이어를, 그다음은 무작위로 고릅니다. (1인&봇 규칙서 3쪽 상대 플레이어 선택)</p>${typeof oppValHTML === "function" ? oppValHTML(node, x, d) : ""}`;
}
/* 긴 안내문은 첫 문장만 보이고 나머지는 접어 둔다 */
function hintHTML(text) {
  if (text.length <= 80) return `<p class="nhint">${esc(text)}</p>`;
  const m = text.match(/^([\s\S]{12,110}?(?:니다\.|다\.|\.)\)?)\s+([\s\S]+)$/);
  if (!m) return `<details class="hint-d"><summary>규칙 안내</summary><p class="nhint">${esc(text)}</p></details>`;
  return `<div class="nhint">${esc(m[1])}<details class="hint-d"><summary>더 보기</summary><p>${esc(m[2])}</p></details></div>`;
}
function answerQ(yes) {
  const x = ctx(); const n = curNode();
  commitStep(yes ? "예" : "아니오", yes ? (n.yesFx ? n.yesFx(x) : []) : (n.noFx ? n.noFx(x) : []), yes ? n.yes : n.no);
  afterStep();
}
function answerDo() {
  const x = ctx(); const n = curNode();
  if (n.t === "draw") {
    const c = F().card;
    commitStep(`봇 카드 ${pad2(c.id)}`, c.paid ? [fx.spend(c.paid)] : [], n.next);
  } else if (n.t === "income") {
    const bonus = scTaxBonus(x.g) ? Math.floor((+F().flags.byzTax || 0) / 10) : 0;
    const eff = x.bots.map(b => ({ k: "bp", op: "income", v: scIncome(x.g, b, bonus), who: b.nation }));
    commitStep("확인", eff, n.next);
  } else if (n.t === "colonists") {
    const eff = x.bots.filter(b => b.colonialClaims > 0).map(b => fx.add("colonists", Math.min(4, b.colonialClaims), b.nation));
    commitStep("확인", eff, n.next);
  } else commitStep("확인", n.fx ? n.fx(x) : [], n.next);
  afterStep();
}
function answerDice(face) {
  const x = ctx(); const n = curNode();
  F().flags.lastDie = String(face);
  const br = n.branches.find(b => b.when.map(String).includes(String(face)));
  if (!br) return;
  commitStep(`주사위 ${face}`, n.fx ? n.fx(x, face) : [], br.next);
  afterStep();
}
/* 입력 노드의 최솟값·최댓값 (함수면 지금 상황으로 계산) */
function numBound(node, k, x, fallback) {
  const v = typeof node[k] === "function" ? node[k](x) : node[k];
  return Number.isFinite(v) ? v : fallback;
}
function answerNum(v) {
  const x = ctx(); const n = curNode();
  commitStep(String(v), n.fx ? n.fx(x, v) : [], n.next, { store: v });
  afterStep();
}
function answerPick(opt) {
  const x = ctx(); const n = curNode();
  commitStep(fmt(opt.label, x), n.fx ? n.fx(x, opt) : [], opt.next || n.next, { store: opt });
  afterStep();
}
function answerBots(list) {
  const x = ctx(); const n = curNode();
  commitStep(list.length ? list.map(x.botName).join(", ") : "없음", n.fx ? n.fx(x, list) : [], n.next, { store: list });
  afterStep();
}
function answerBotNums(map) {
  const x = ctx(); const n = curNode();
  const parts = Object.entries(map).filter(([, v]) => v).map(([k, v]) => `${x.botName(k)} ${v}`);
  commitStep(parts.length ? parts.join(", ") : "모두 0", n.fx ? n.fx(x, map) : [], n.next);
  afterStep();
}
function answerBotFlags(changes) {
  const n = curNode();
  const eff = changes.map(c => fx.set(c.k, c.v, c.who));
  commitStep(eff.length ? `${eff.length}건 변경` : "변경 없음", eff, n.next);
  afterStep();
}
function answerPickBot(nation) {
  const n = curNode();
  if (!nation) { commitStep(n.noneLabel || "없음", [], n.none); afterStep(); return; }
  const x = ctx();
  commitStep(x.botName(nation), n.fx ? n.fx(x, nation) : [], n.next, { store: nation });
  afterStep();
}
function afterStep() { persist(); renderGameView(); renderFlow(); }

function rewindTo(stepId, forceManual) {
  const f = F();
  while (f.trail.length) {
    const s = f.trail.pop();
    f.ledger = f.ledger.filter(e => e.step !== s.id);
    restoreSnap(s.snap);
    if (s.bsnap && typeof boardRestore === "function") boardRestore(s.bsnap);
    if (s.id === stepId) break;
  }
  f.manual = !!forceManual;
  persist(); renderGameView(); renderFlow();
}
function undoStep() {
  const f = F();
  if (!f.trail.length) return;
  for (let i = f.trail.length - 1; i >= 0; i--) if (!f.trail[i].auto) { rewindTo(f.trail[i].id, false); return; }
  rewindTo(f.trail[0].id, true);
}
function cancelFlow() {
  const f = F();
  if (!f) return;
  confirmSheet(`${f.title}을(를) 취소할까요?`, "<p>이번 행동에서 쌓인 변경 장부와 뽑은 봇 카드는 모두 되돌아갑니다.</p>", "취소하기", () => {
    const bs = f.trail.find(s => s.bsnap); if (bs && typeof boardRestore === "function") boardRestore(bs.bsnap);
    state.game.flow = null; persist(); renderGameView(); renderFlow(); toast("행동을 취소했습니다.");
  }, true);
}
/* ---------- 행동 페이즈 종료 (규칙서 8쪽 '패스하기'·'행동 페이즈 종료 조건') ----------
   패스로 두카트를 받을 자리(3인 2명, 4–5인 3명, 6인 이상 4명)가 모두 차면 남은 플레이어는 마지막 차례를 연 패스 다음 플레이어부터
   시계 방향으로 원하는 행동을 1번씩 하고(free), 그 뒤에도 이벤트를 하지 않은 플레이어는 이벤트 차례를 1번 더 한다(event).
   자신의 마지막 차례를 마친 플레이어는 패스한 것으로 본다(done). 모두 마치면 행동 페이즈가 끝난다. */
const passSlots = n => n <= 3 ? 2 : n <= 5 ? 3 : 4;
const FINAL_TURN_ACTS = ["trade", "dow", "event", "papal", "spy", "none", "pass"];
function rolePassed(g, id) {
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(x => botId(x.nation) === id); return !!(b && b.passedRound); }
  return !!(g.humanPassed || [])[+id.slice(6)];
}
function roleEvent(g, id) {
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(x => botId(x.nation) === id); return !!(b && b.pickedEvent); }
  return !!(g.humanEvent || [])[+id.slice(6)];
}
function finalStatus(g, id) {
  if (!g.lastTurn) return null;
  if (rolePassed(g, id)) return "done";
  return (g.finalTurns && g.finalTurns[id]) || "free";
}
function finalQueue(g) {
  const ord = rotatedOrder(g);
  const i = g.lastTurnFrom ? ord.indexOf(g.lastTurnFrom) : -1;
  const rot = i >= 0 ? ord.slice(i + 1).concat(ord.slice(0, i + 1)) : ord;
  return rot.filter(id => finalStatus(g, id) === "free").map(id => ({ id, kind: "free" }))
    .concat(rot.filter(id => finalStatus(g, id) === "event").map(id => ({ id, kind: "event" })));
}
/* 지금 차례: 선 플레이어부터 시계 방향, 패스한 플레이어는 건너뛴다. 마지막 차례 중에는 남은 차례 순서의 맨 앞.
   차례를 마칠 때(봇 차례 적용, 인간 행동 기록·‘차례 마침’) 다음 플레이어로 넘어간다. */
function nextActive(g, fromId) {
  const ord = rotatedOrder(g), n = ord.length, i = ord.indexOf(fromId);
  for (let k = 1; k <= n; k++) { const id = ord[((i < 0 ? -1 : i) + k) % n]; if (!rolePassed(g, id)) return id; }
  return null;
}
function curTurn(g) {
  if (g.lastTurn) { const q = finalQueue(g); return q.length ? q[0].id : null; }
  const ord = rotatedOrder(g);
  if (!ord.length) return null;
  const p = g.turnPtr && ord.includes(g.turnPtr) ? g.turnPtr : (ord.includes(g.startPlayer) ? g.startPlayer : ord[0]);
  return rolePassed(g, p) ? nextActive(g, p) : p;
}
const advanceTurn = (g, fromId) => { g.turnPtr = nextActive(g, fromId); };
function setRolePassed(g, id, on) {
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(x => botId(x.nation) === id); if (b) { b.passedRound = on; logPass(g, id, on); } }
  else applyGameEntry(g, { k: "humanPass", op: "set", v: [+id.slice(6), on] });
}
function setHumanEvent(g, i, on) {
  const n = g.humanPlayersNum || 0;
  if (!Array.isArray(g.humanEvent) || g.humanEvent.length !== n) g.humanEvent = Array(n).fill(false);
  g.humanEvent[i] = !!on;
}
/* 마지막 차례 하나를 마쳤다: 자유 행동 뒤에도 이벤트를 안 했으면 이벤트 차례가 남고, 아니면 패스한 것으로 본다 */
function finishFinalTurn(g, id) {
  const s = finalStatus(g, id);
  if (!s || s === "done") return null;
  g.finalTurns = g.finalTurns || {};
  if (s === "free" && !roleEvent(g, id)) { g.finalTurns[id] = "event"; return "event"; }
  g.finalTurns[id] = "done";
  setRolePassed(g, id, true);
  return "done";
}
function checkLastTurn(g) {
  const players = g.humanPlayersNum + g.botPlayers.length;
  const passed = g.passedHumansNum + g.botPlayers.filter(b => b.passedRound).length;
  if (g.lastTurn || !players || passed < Math.min(players, passSlots(players))) return false;
  g.lastTurn = true;
  g.lastTurnFrom = (g.passLog || [])[(g.passLog || []).length - 1] || null;
  g.finalTurns = {};
  rotatedOrder(g).forEach(id => { if (!rolePassed(g, id)) g.finalTurns[id] = "free"; });
  return true;
}
const actionPhaseOver = g => (g.humanPlayersNum + g.botPlayers.length) > 0 && rotatedOrder(g).every(id => rolePassed(g, id));
const LAST_TURN_TOAST = "패스 보상이 모두 나갔습니다 — 마지막 차례입니다. 남은 플레이어는 행동을 1번씩 하고, 그 뒤에도 이벤트를 안 했다면 이벤트 차례를 1번 더 합니다.";
/* 모두 마지막 차례를 마치면 라운드 종료 절차를 자동으로 시작한다 */
function maybeEndActionPhase(g) {
  if (g.flow || !actionPhaseOver(g)) return false;
  g.actionPhaseEnd = true;
  persist();
  startFlow("round", null, "round", `${AGE_KO[g.age - 1]} ${g.round}라운드 종료`);
  toast("모든 플레이어가 마지막 차례를 마쳐 행동 페이즈가 끝났습니다. 라운드 종료 절차를 시작합니다.", 6000);
  return true;
}
/* 미선택 이벤트 (규칙서 40쪽 16.4): 마지막 플레이어가 이벤트 행동을 한 직후 곧바로 처리 */
const allEventsDone = g => (g.humanPlayersNum + g.botPlayers.length) > 0 && rotatedOrder(g).every(id => roleEvent(g, id));
function maybeUnpicked(g, wasAll) {
  if (g.flow || g.unpickedDone || wasAll || !allEventsDone(g)) return false;
  startFlow("unpicked", null, "unpicked", "미선택 이벤트", { who: "미선택 이벤트" });
  toast("마지막 플레이어가 이벤트를 진행했습니다. 미선택 이벤트 카드 하단의 기호를 지금 처리합니다.", 6000);
  return true;
}
/* 인간 플레이어의 이벤트는 앱이 스스로 알 수 없다. 봇이 모두 이벤트를 마친 순간(또는 그 뒤 인간 행동을 기록할 때)
   아직 표시되지 않은 인간 플레이어가 이벤트를 했는지 물어, 마지막 이벤트 직후 미선택 이벤트가 열리게 한다. */
const allBotsEvent = g => g.botPlayers.length > 0 && g.botPlayers.every(b => b.pickedEvent);
const unmarkedHumans = g => Array.from({ length: g.humanPlayersNum || 0 }, (_, i) => i).filter(i => !(g.humanEvent || [])[i] && !(g.humanPassed || [])[i]);
function askHumanEvents(g, only) {
  if (g.flow || g.unpickedDone) return false;
  const hn = hnamesOf(g);
  const list = unmarkedHumans(g).filter(i => only == null || i === only);
  if (!list.length) return false;
  const sel = new Set(only != null ? list : []);
  const apply = () => {
    closeSheet();
    if (!sel.size) return;
    const wasAll = allEventsDone(g);
    pushHistory(`${[...sel].map(i => hn[i]).join(", ")} 이벤트 진행함`);
    sel.forEach(i => setHumanEvent(g, i, true));
    persist(); renderGameView();
    if (!maybeUnpicked(g, wasAll)) toast("이벤트 진행을 표시했습니다. 아직 이벤트를 하지 않은 플레이어가 있습니다.");
  };
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", only != null
      ? `<h2 id="sheetTitle">이번 행동이 이벤트였나요?</h2>
        <p class="small">봇은 모두 이번 라운드 이벤트를 진행했습니다. <b>${esc(hn[only])}</b>의 이번 행동이 이벤트 행동이었거나 이미 이벤트를 진행했다면 ‘예’를 누르세요. 모든 플레이어가 이벤트를 진행하면 미선택 이벤트 처리가 바로 시작됩니다(규칙서 40쪽 16.4).</p>`
      : `<h2 id="sheetTitle">인간 플레이어 이벤트 확인</h2>
        <p class="small">봇은 모두 이번 라운드 이벤트를 진행했습니다. 이미 이벤트를 진행한 인간 플레이어를 고르세요. 모든 플레이어가 이벤트를 진행했다면 미선택 이벤트 처리가 바로 시작됩니다(규칙서 40쪽 16.4).</p>
        <div class="opts" style="margin-top:12px">${list.map(i => `<button type="button" class="opt" aria-pressed="false" data-hi="${i}"><span>${esc(hn[i])}</span><small>이번 라운드 이벤트 진행함</small></button>`).join("")}</div>`);
    inner.querySelectorAll("[data-hi]").forEach(b => b.addEventListener("click", () => {
      const i = +b.dataset.hi; if (sel.has(i)) sel.delete(i); else sel.add(i);
      b.setAttribute("aria-pressed", String(sel.has(i)));
    }));
    sheetActions(inner, only != null
      ? [{ label: "아니오", onClick: closeSheet }, { label: "예, 이벤트 진행함", primary: true, onClick: apply }]
      : [{ label: "아직 안 함", onClick: closeSheet }, { label: "확인", primary: true, onClick: apply }]);
  });
  return true;
}
/* 이벤트 상태가 바뀐 뒤: 모두 끝났으면 미선택 이벤트, 봇만 끝났으면 인간 플레이어에게 확인 */
function afterEventChange(g, wasAll, wasAllBots, humanIdx) {
  if (maybeUnpicked(g, wasAll)) return true;
  if (g.flow || g.unpickedDone || allEventsDone(g) || !allBotsEvent(g)) return false;
  if (humanIdx != null && unmarkedHumans(g).includes(humanIdx)) return askHumanEvents(g, humanIdx);
  if (!wasAllBots) return askHumanEvents(g);
  return false;
}
/* 패스 표시를 직접 바꿨을 때: 패스하려면 이벤트를 해야 하므로 이벤트도 표시하고, 마지막 차례 상태를 맞춘다 */
function onPassEdited(g, id, on, wasAll, wasAllBots) {
  if (on && id.startsWith("human:")) setHumanEvent(g, +id.slice(6), true);
  if (on && id.startsWith("bot:")) { const b = g.botPlayers.find(x => botId(x.nation) === id); if (b) b.pickedEvent = true; }
  if (g.lastTurn && !on && g.finalTurns) g.finalTurns[id] = "free";
  const started = on && checkLastTurn(g);
  persist(); renderGameView();
  if (afterEventChange(g, wasAll, wasAllBots)) return;
  if (!maybeEndActionPhase(g) && started) toast(LAST_TURN_TOAST, 6000);
}
function commitFlow() {
  const g = state.game, f = g.flow;
  if (!f || !f.result) return;
  if (f.kind === "human" && f.flags.hact) f.title = `${f.who} — ${f.flags.hact.label}`;
  pushHistory(f.title);
  const wasLast = !!g.lastTurn, age0 = g.age;
  const wasAllEv = allEventsDone(g), wasAllBots = allBotsEvent(g);
  f.ledger.forEach(e => applyEntry(g, e));
  if (f.kind === "unpicked") g.unpickedDone = true;
  const trims = trimAll(g);
  let finalRes = null, finalWho = null, started = false;
  if (f.kind === "turn") {
    const b = g.botPlayers.find(x => x.nation === f.turnBot);
    if (f.deck) {
      b.deck.deck = f.deck.deck;
      b.deck.discardedCards = (f.deck.discardedCards || []).concat(f.discards || [], f.card ? [{ id: f.card.id, usedAction: f.card.used || null }] : []);
    }
    g.lastPlayedBotNation = f.turnBot;
    if (wasLast) { finalRes = finishFinalTurn(g, botId(f.turnBot)); finalWho = `${natName(b)}봇`; }
    else advanceTurn(g, botId(f.turnBot));
  }
  if (f.kind === "human") {
    const hi = f.humanIdx != null ? f.humanIdx : f.flags.humanIdx;
    const act = f.flags.hact && f.flags.hact.v;
    if (hi != null && (act === "event" || act === "pass")) setHumanEvent(g, hi, true);
    if (wasLast && hi != null && FINAL_TURN_ACTS.includes(act)) { finalRes = finishFinalTurn(g, "human:" + hi); finalWho = f.who || hnamesOf(g)[hi]; }
    else if (hi != null && FINAL_TURN_ACTS.includes(act)) advanceTurn(g, "human:" + hi);
  }
  if (f.kind === "round") {
    const adv = f.flags.advance && f.flags.advance.v ? f.flags.advance.v : "round";
    g.botPlayers.forEach(b => {
      ensureBotFields(b);
      b.passedRound = false; b.pickedEvent = false;
      if (adv === "age") prepareNewDeck(b, g.age + 1); else prepareForNextRound(b);
    });
    if (adv === "age") { g.age += 1; g.round = 1; } else g.round += 1;
    /* 5페이즈 B6: 첫 번째로 패스한 플레이어가 선 플레이어. 그가 이미 선 플레이어라면 두 번째로 패스한 플레이어 */
    g.startPlayer = nextStartOf(g);
    g.turnPtr = g.startPlayer;
    g.passLog = [];
    g.lastTurn = false; g.actionPhaseEnd = false; g.passedHumansNum = 0; g.humanPassed = Array(g.humanPlayersNum || 0).fill(false); g.lastPlayedBotNation = null;
    g.humanEvent = Array(g.humanPlayersNum || 0).fill(false); g.finalTurns = null; g.lastTurnFrom = null; g.unpickedDone = false;
  } else started = checkLastTurn(g);
  const title = f.title;
  g.flow = null;
  persist(); renderGameView(); renderFlow();
  if (f.kind !== "round" && f.kind !== "unpicked") {
    const hi = f.kind === "human" ? (f.humanIdx != null ? f.humanIdx : f.flags.humanIdx) : null;
    const act = f.flags.hact && f.flags.hact.v;
    if (afterEventChange(g, wasAllEv, wasAllBots, hi != null && !["event", "pass", "peace", "other"].includes(act) ? hi : null)) return;
  }
  if (f.kind !== "round" && maybeEndActionPhase(g)) return;
  if (f.kind === "round") {
    const sp = g.startPlayer || "";
    const spName = sp.startsWith("bot:") ? `${natName(g.botPlayers.find(b => botId(b.nation) === sp) || { nation: sp.slice(4) })}봇` : (hnamesOf(g)[+sp.slice(6)] || "");
    toast(`${title}: 적용했습니다. ${AGE_KO[g.age - 1]} ${g.round}라운드 선 플레이어: ${spName}`, 6000);
    if (f.flags.opt8Bot && g.botPlayers.some(b => b.nation === f.flags.opt8Bot)) replaceBotSheet(f.flags.opt8Bot, { rule8: true, age: age0 });
    return;
  }
  const finalText = finalRes === "event" ? ` ${finalWho}은(는) 아직 이벤트를 하지 않아 이벤트 차례가 1번 더 남았습니다.` : finalRes === "done" ? ` ${finalWho}의 마지막 차례가 끝났습니다(패스한 것으로 봄).` : "";
  if (started) toast(`${title}: 적용했습니다. ${LAST_TURN_TOAST}`, 7000);
  else if (trims.length) toast(`${title}: 적용했습니다. 큐브 30개 제한으로 회수 — ${trims.join(" / ")}${finalText}`, 7000);
  else toast(`${title}: 변경을 적용했습니다.${finalText}`, finalText ? 6000 : undefined);
}

/* ---------- 변경 장부 ---------- */
function describeEntry(e, x) {
  if (e.game) {
    if (e.k === "papalController") return `교황청 통제자 → ${roleFallbackKo(e.v, x)}`;
    if (e.k === "curia") { const g0 = state.game, nm = id => id ? cuName(g0, id) : "비어 있음";
      return e.op === "add" ? `교황청: ${nm(e.v)} 추기경 1번 칸에` : e.op === "rm" ? `교황청: ${nm(e.v[0])} 추기경 1개 잃음` : e.op === "death" ? `교황청: 추기경 사망(자동 처리${e.v ? ", 봇 추기경 무시" : ""})` : e.op === "rome" ? `교황청 로마 칸 → ${nm(e.v[0])}` : e.op === "n" ? `교황청 일반 칸 수 → ${e.v || "자동"}` : e.op === "off" ? "교황청 추기경 트랙 추적 끔" : "교황청 추기경 트랙 고침"; }
    if (e.k === "emperor") return `황제 → ${roleFallbackKo(e.v, x)}`;
    if (e.k === "startPlayer") return `선 플레이어 → ${roleName(x, e.v)}`;
    if (e.k === "turnPtr") return `지금 차례 → ${roleName(x, e.v)}`;
    if (e.k === "IA") return `제국 권위 → ${e.v}`;
    if (e.k === "passedHumansNum") return `패스한 인간 플레이어 → ${e.v}`;
    if (e.k === "war") return `${e.op === "add" ? "전쟁 시작" : "전쟁 종료"}: ${roleName(x, e.v[0])} ↔ ${roleName(x, e.v[1])}`;
    if (e.k === "truce") return `${e.op === "add" ? "휴전 시작" : "휴전 종료"}: ${roleName(x, e.v[0])} ↔ ${roleName(x, e.v[1])}`;
    if (e.k === "humanPass") return `${roleName(x, "human:" + e.v[0])} ${e.v[1] ? "패스" : "패스 취소"}`;
    if (e.k === "humanEvent") return `${roleName(x, "human:" + e.v[0])} 이벤트 ${e.v[1] ? "진행함" : "진행 취소"}`;
    if (e.k === "pres") return `위신 ${e.op === "set" ? "→ " + e.v[1] : (e.v[1] > 0 ? "+" : "") + e.v[1]}: ${roleName(x, e.v[0])}`;
    return `${e.k} → ${e.v}`;
  }
  if (e.k === "bp") return { spend: `봇 파워 ${e.v} 지불`, gain: `봇 파워 ${e.v} 획득`, lose: `봇 파워 ${e.v} 잃음`, income: `라운드 수입 ${e.v} (사용 봇 파워는 버림)` }[e.op];
  if (e.op === "add") return `${FIELD_KO[e.k] || e.k} ${e.v > 0 ? "+" : ""}${e.v}`;
  if (typeof e.v === "boolean") return `${FIELD_KO[e.k] || e.k}: ${e.v ? "예" : "아니오"}`;
  if (e.k === "religion") return `국교 → ${RELIGION_KO[e.v] || e.v}`;
  if (e.k === "focus") return `초점 → ${e.v === "none" ? "없음" : FOCUS_KO[e.v]}`;
  return `${FIELD_KO[e.k] || e.k} → ${e.v}`;
}
/* 게임 화면 카드: 위신(직접 고침 · 진행 중이면 장부로) + 보드 상태로 센 조세 수입 */
function presRowHTML(g, pg, id) {
  const v = (pg.pres || {})[id] || 0, v0 = (g.pres || {})[id] || 0, R = typeof keyRealm === "function" ? keyRealm(id) : "";
  const T = R && typeof prTaxInfo === "function" && typeof bHasData === "function" && bHasData() ? prTaxInfo(R) : null;
  return `<div class="pres-row"><span class="ctr-l">위신</span><span class="ctr-c"><button type="button" aria-label="위신 줄이기" data-pres="${esc(id)}" data-v="-1">−</button><input class="input sm pres-in mono" type="number" inputmode="numeric" data-presset="${esc(id)}" value="${v}" aria-label="위신"><button type="button" aria-label="위신 늘리기" data-pres="${esc(id)}" data-v="1">+</button></span>${v !== v0 ? `<small class="pend">${v0}→${v}</small>` : ""}${T ? `<span class="small muted pres-tax">조세 수입 ${fmtHalf(T.total)} <span class="nowrap">(기본 ${T.base}: 소 ${T.sm}·대 ${T.lg}${T.vas ? ` · 종속국 ${T.vas}개 ${fmtHalf(T.vas / 2)}` : ""}${T.emp ? ` · 황제 +${T.emp}` : ""}${T.occ ? ` · 점령당한 도시 ${T.occ} 제외` : ""})</span></span>` : ""}</div>`;
}
const fmtHalf = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
function roleFallbackKo(v, x) {
  if (v === "NPR") return "비플레이어 국가";
  if (v === "Human") return "인간 플레이어";
  return x.botName(v);
}
function addManualEntry(entry) {
  const f = F();
  const last = f.ledger[f.ledger.length - 1];
  /* 위신 ±: 같은 국가의 직접 조정이 이어지면 하나로 합친다 */
  if (entry.game && entry.k === "pres" && entry.op === "add") {
    if (last && last.step === null && last.game && last.k === "pres" && last.op === "add" && last.v[0] === entry.v[0]) { last.v = [last.v[0], last.v[1] + entry.v[1]]; if (!last.v[1]) f.ledger.pop(); }
    else f.ledger.push({ id: ++f.eid, step: null, note: "직접 조정", ...entry });
    persist(); renderGameView(); renderFlow(); return;
  }
  if (last && last.step === null && last.who === entry.who && last.k === entry.k && last.op === entry.op && !entry.game && (entry.op === "add" || entry.op === "gain" || entry.op === "lose" || entry.op === "spend")) {
    last.v += entry.v;
    if (last.v === 0) f.ledger.pop();
    else if (last.v < 0 && (last.op === "gain" || last.op === "lose")) { last.op = last.op === "gain" ? "lose" : "gain"; last.v = -last.v; }
  } else {
    if (entry.op === "gain" && entry.v < 0) { entry.op = "lose"; entry.v = -entry.v; }
    f.ledger.push({ id: ++f.eid, step: null, note: "직접 조정", ...entry });
  }
  persist(); renderGameView(); renderFlow();
}
function removeEntry(id) {
  const f = F();
  f.ledger = f.ledger.filter(e => e.id !== id);
  persist(); renderGameView(); renderFlow();
}

/* ---------- 게임 화면 ---------- */
function editBot(nation, entry) {
  // 진행 중인 행동이 있으면 장부로, 없으면 바로 적용
  if (F()) { addManualEntry({ ...entry, who: nation }); return; }
  const b = state.game.botPlayers.find(x => x.nation === nation);
  const wasAll = allEventsDone(state.game), wasAllBots = allBotsEvent(state.game);
  applyEntry(state.game, { ...entry, who: nation });
  /* 사용 봇 파워를 직접 고칠 때는 회수하지 않고 알리기만 한다 (사용 봇 파워부터 회수하므로 고친 값이 되돌아가기 때문) */
  if (entry.k === "bpSpent") { if (cubeCount(b) > CUBE_LIMIT) toast(`${natName(b)}봇 큐브가 ${cubeCount(b)}개로 30개를 넘었습니다. 다른 수치를 줄여 맞추세요.`, 5000); }
  else { const t = trimCubes(b); if (t) toast(`${natName(b)}봇: 큐브 30개 제한으로 ${trimText(t)}을(를) 회수했습니다.`, 6000); }
  if (entry.k === "passedRound") { onPassEdited(state.game, botId(nation), !!entry.v, wasAll, wasAllBots); return; }
  persist(); renderGameView();
  if (entry.k === "pickedEvent") afterEventChange(state.game, wasAll, wasAllBots);
}
function editGame(entry) {
  if (F()) { addManualEntry({ ...entry, game: true }); return; }
  const wasAll = allEventsDone(state.game), wasAllBots = allBotsEvent(state.game);
  applyGameEntry(state.game, entry);
  if (entry.k === "humanPass") { onPassEdited(state.game, "human:" + entry.v[0], !!entry.v[1], wasAll, wasAllBots); return; }
  persist(); renderGameView();
  if (entry.k === "humanEvent") maybeUnpicked(state.game, wasAll);
}
function hnamesOf(g) {
  return (g.kr && Array.isArray(g.kr.humans) && g.kr.humans.length === g.humanPlayersNum) ? g.kr.humans : Array.from({ length: g.humanPlayersNum }, (_, i) => g.humanPlayersNum > 1 ? `인간 플레이어 ${i + 1}` : "인간 플레이어");
}
function roleOptionsFor(g, selected) {
  const opts = [["NPR", "비플레이어 국가"], ["Human", "인간 플레이어"], ...g.botPlayers.map(b => [b.nation, `${natName(b)}봇`])];
  return opts.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(l)}</option>`).join("");
}
function renderGameView() {
  if (state.view !== "game") return;
  const g = state.game;
  if (!g) { show("home"); return; }
  ensureGameFields(g);
  $("gMap").hidden = !mapToolsOn;
  $("gTgt").hidden = !g.botPlayers.length;
  const pg = projectGame();
  if (typeof mpSyncFlags === "function") mpSyncFlags(pg);
  const f = g.flow;
  const passedBots = pg.botPlayers.filter(b => b.passedRound);
  const players = g.humanPlayersNum + g.botPlayers.length;
  const passed = pg.passedHumansNum + passedBots.length;
  const hn0 = hnamesOf(g);
  const roleLabel = id => id.startsWith("bot:") ? `${natName(g.botPlayers.find(b => botId(b.nation) === id) || { nation: id.slice(4) })}봇` : (hn0[+id.slice(6)] || "인간 플레이어");
  /* 마지막 차례: 남은 차례 순서와 다음 차례 (규칙서 8쪽 행동 페이즈 종료 조건) */
  const fq = pg.lastTurn ? finalQueue(pg) : [];
  const nextFinal = fq.length ? fq[0].id : null;
  const curId = curTurn(pg);
  const cardId = id => "pc-" + String(id).replace(/[^A-Za-z0-9]/g, "_");
  const lastBox = pg.lastTurn ? `<div class="lastturn" role="status">
      <div class="lt-h"><b>마지막 차례</b><span>패스 보상이 모두 나갔습니다</span></div>
      ${fq.length ? `<ol class="lt-q">${fq.map((q, k) => `<li class="${k === 0 ? "is-next" : ""}"><span>${esc(roleLabel(q.id))}</span><small>${q.kind === "free" ? "행동 1번" : "이벤트 차례"}${k === 0 ? " · 다음" : ""}</small></li>`).join("")}</ol>`
        : `<p class="small"><b>모든 플레이어가 마지막 차례를 마쳤습니다.</b> 라운드 종료 절차를 진행하세요.</p>`}
      <p class="small muted">남은 플레이어는 원하는 행동을 1번씩 하고, 그 뒤에도 이벤트를 하지 않은 플레이어는 이벤트 차례를 1번 더 합니다. 마지막 차례를 마친 플레이어는 패스한 것으로 봅니다. 모두 마치면 라운드 종료 절차가 자동으로 시작됩니다(규칙서 8쪽).${g.humanPlayersNum ? " 인간 플레이어의 차례는 ‘행동 기록’이나 ‘마지막 차례 마침’으로 표시하세요." : ""}</p>
    </div>` : "";

  $("gsHead").innerHTML = `
    <div class="gs-when"><span class="gs-age">${AGE_KO[pg.age - 1]}</span><span class="gs-round mono">${pg.round}라운드</span></div>
    <p class="gs-name">${esc(g.name)}</p>
    <div class="chips">
      <span class="pill">패스 ${passed}/${players}</span>
      ${(pg.passLog || []).length ? `<span class="pill" title="다음 라운드 선 플레이어는 처음 패스한 플레이어(그가 이번 라운드 선 플레이어라면 두 번째로 패스한 플레이어)">패스 순서 ${pg.passLog.slice(0, 3).map((r, k) => `${k + 1}.${esc(roleLabel(r))}`).join(" ")}${pg.passLog.length > 3 ? " …" : ""}</span>` : ""}
      ${f ? `<span class="pill brass">진행 중: ${esc(f.title)}</span>` : ""}
    </div>
    ${curId ? `<button type="button" class="turn-now${pg.lastTurn ? " last" : ""}" data-goto="${esc(curId)}"><span class="tn-l">지금 차례</span><b>${esc(roleLabel(curId))}</b><span class="tn-m">${turnPos(pg, curId) ? `${turnPos(pg, curId)}번째` : ""}${pg.lastTurn ? " · 마지막 차례" : ""} · 카드로 이동</span></button>` : (players && passed >= players ? `<p class="small muted">모든 플레이어가 패스했습니다.</p>` : "")}
    ${!f && allEventsDone(pg) && !pg.unpickedDone ? `<div class="unpicked-note"><p class="small"><b>미선택 이벤트를 아직 처리하지 않았습니다.</b> 모든 플레이어가 이벤트를 진행했으니 남은 카드 하단의 기호를 처리하세요.</p><button type="button" class="btn sm" id="gUnpicked">미선택 이벤트 처리</button></div>` : ""}
    ${lastBox}`;
  if ($("gUnpicked")) $("gUnpicked").onclick = () => startFlow("unpicked", null, "unpicked", "미선택 이벤트", { who: "미선택 이벤트" });
  $("gsHead").querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => { const el = document.getElementById(cardId(b.dataset.goto)); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }));

  const roles = $("gsRoles");
  roles.innerHTML = `
    <label class="field" for="gsPapal"><span class="label">교황청 통제자</span>
      <select class="input" id="gsPapal" ${pg.inactivePapalCuria || curiaOn(pg) ? "disabled" : ""} ${curiaOn(pg) ? `title="교황청 추기경 트랙에서 정합니다"` : ""}>${roleOptionsFor(pg, pg.papalController)}</select>${curiaOn(pg) && cuCtrl(pg) && cuCtrl(pg).startsWith("human:") ? `<span class="small muted">${esc(cuName(pg, cuCtrl(pg)))}</span>` : ""}</label>
    <label class="field" for="gsEmp"><span class="label">황제</span>
      <select class="input" id="gsEmp" ${pg.inactiveHRE ? "disabled" : ""}>${roleOptionsFor(pg, pg.emperor)}</select></label>
    <div class="field"><span class="label" id="gsIALbl">제국 권위</span><div class="stepper" id="gsIA" aria-labelledby="gsIALbl"></div></div>
    ${pg.inactiveHRE ? "" : `<div class="field"><span class="label">황제 선출</span><button type="button" class="btn" id="gsElect">황제 선출 진행</button><span class="small muted">${pg.emperor === "Human" ? "인간 황제: 기본 규칙(규칙서 45쪽)" : r19On(pg) ? "NPR·봇 황제: 선택 규칙 19 사용 중" : "NPR·봇 황제: 기본 규칙으로는 선출 없음"}</span></div>`}
    ${g.humanPlayersNum === 1 ? `<div class="field"><span class="label" id="gsOpt8Lbl">선택 규칙 8 새 봇 활성화</span>
      <div class="seg" role="radiogroup" aria-labelledby="gsOpt8Lbl" id="gsOpt8">${[[true, "사용"], [false, "사용 안 함"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${opt8On(pg) === v}" data-v="${v}">${l}</button>`).join("")}</div>
      <span class="small muted">1인 게임: 라운드 종료 때 내 기본 조세 수입이 앞선(추월한) 봇을 새 봇으로 바꿉니다(시나리오 3 책자 1쪽).${opt8Scen(pg) ? " 이 시나리오가 지시하는 규칙입니다." : ""}</span></div>` : ""}
    ${g.kr && Array.isArray(g.kr.order) ? `<label class="field" for="gsStart"><span class="label">선 플레이어</span>
      <select class="input" id="gsStart">${g.kr.order.map(r => `<option value="${esc(r)}" ${r === pg.startPlayer ? "selected" : ""}>${esc(r.startsWith("bot:") ? natName(g.botPlayers.find(b => botId(b.nation) === r) || { nation: r.slice(4) }) + "봇" : (hnamesOf(g)[+r.slice(6)] || "인간 플레이어"))}</option>`).join("")}</select></label>` : ""}
    ${!pg.lastTurn && curId ? `<label class="field" for="gsTurn"><span class="label">지금 차례 고치기</span>
      <select class="input" id="gsTurn">${rotatedOrder(pg).filter(r => !rolePassed(pg, r)).map(r => `<option value="${esc(r)}" ${r === curId ? "selected" : ""}>${esc(roleLabel(r))}</option>`).join("")}</select></label>` : ""}`;
  if ($("gsTurn")) $("gsTurn").onchange = (e) => { if (!F()) pushHistory(`지금 차례 → ${roleLabel(e.target.value)}`); editGame({ k: "turnPtr", op: "set", v: e.target.value }); };
  if ($("gsOpt8")) $("gsOpt8").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { const v = b.dataset.v === "true"; if (opt8On(g) === v) return; pushHistory(`선택 규칙 8 ${v ? "사용" : "사용 안 함"}`); g.opt8 = v; persist(); renderGameView(); renderFlow(); }));
  if ($("gsStart")) $("gsStart").onchange = (e) => editGame({ k: "startPlayer", op: "set", v: e.target.value });
  $("gsPapal").onchange = (e) => editGame({ k: "papalController", op: "set", v: e.target.value });
  $("gsEmp").onchange = (e) => editGame({ k: "emperor", op: "set", v: e.target.value });
  if ($("gsElect")) $("gsElect").onclick = () => startFlow("elect", null, "elect", "황제 선출", { who: "황제 선출" });
  renderStepper($("gsIA"), pg.IA, 0, 6, (v) => editGame({ k: "IA", op: "set", v }), !!pg.inactiveHRE);
  /* v76: 교황청 추기경 트랙 */
  if ($("gCuria")) { $("gCuria").innerHTML = curiaPanelHTML(g, pg); curiaWire($("gCuria"), g, pg); }

  const pmap = {}; pg.botPlayers.forEach(b => { pmap[b.nation] = b; });
  const hnames = (g.kr && Array.isArray(g.kr.humans) && g.kr.humans.length === g.humanPlayersNum)
    ? g.kr.humans : Array.from({ length: g.humanPlayersNum }, (_, i) => g.humanPlayersNum > 1 ? `인간 플레이어 ${i + 1}` : "인간 플레이어");
  const xg = { botName: n => { const bb = g.botPlayers.find(o => o.nation === n); return bb ? natName(bb) + "봇" : (NAME_KO[n] || n); }, humans: hnames.map(h => `${h} (인간)`) };
  const truceChips = (id) => trucesOf(pg, id).map(e => `<span class="wchip truce">휴전 ${esc(roleName(xg, e))}<button type="button" class="x" aria-label="${esc(roleName(xg, e))}과의 휴전 지우기" data-truceend="${esc(id)}" data-with="${esc(e)}">×</button></span>`).join("");
  const warChips = (id, removable) => {
    const en = warsOf(pg, id);
    return en.map(e => `<span class="wchip">${esc(roleName(xg, e))}${removable ? `<button type="button" class="x" aria-label="${esc(roleName(xg, e))}과의 전쟁 끝내기" data-warend="${esc(id)}" data-with="${esc(e)}">×</button>` : ""}</span>`).join("") + nprChips(id);
  };
  /* v75: 지도 도구 ‘NPR과의 전쟁’ 기록 (보드 상태를 쓸 때) */
  const nprWarList = id => { try { return typeof nprWarsOf === "function" && bHasData() ? nprWarsOf(keyRealm(id)) : []; } catch (e) { return []; } };
  const nprChips = id => { const R = keyRealm(id); return nprWarList(id).map(N => `<span class="wchip npr">${esc(realmKo(N))}<small> · NPR</small><button type="button" class="x" aria-label="${esc(realmKo(N))}과의 전쟁 기록 지우기" data-nwend="${esc(R)}" data-with="${esc(N)}">×</button></span>`).join(""); };
  $("gRules").innerHTML = scRulesHTML(g, false);
  $("gRules").hidden = !scRules(g).length;
  /* 인간 플레이어도 봇과 같은 목록에 차례 순서대로 놓는다 (선 플레이어부터 시계 방향) */
  const hum = $("gHumans");
  hum.hidden = true; hum.innerHTML = "";
  const hcol = i => { const kr = g.kr || {}; if ((kr.humanColors || [])[i]) return kr.humanColors[i]; const n = (kr.humanNations || [])[i]; return n && NATIONS[n] ? NATIONS[n].color : (HUMAN_ONLY_COLOR[hnames[i]] || "euwhite"); };
  const humCard = i => {
    const h = hnames[i], id = "human:" + i, st = finalStatus(pg, id), ps = !!pg.humanPassed[i], ev = !!(pg.humanEvent || [])[i];
    const pos = turnPos(pg, id);
    const passCtl = pg.lastTurn && st !== "done"
      ? `<button type="button" class="btn sm lt-btn" data-hfinal="${i}" ${f ? "disabled" : ""}>${st === "event" ? "이벤트 차례 마침" : "마지막 차례 마침"}</button>`
      : `<button type="button" class="flag sm-flag ${ps ? "on" : ""}" aria-pressed="${ps}" data-hpass="${i}">${ps ? (pg.lastTurn ? "마침" : "패스함") : "패스"}</button>`;
    const evCtl = `<button type="button" class="flag sm-flag ${ev ? "on" : ""}" aria-pressed="${ev}" data-hev="${i}">${ev ? "이벤트함" : "이벤트 전"}</button>`;
    const isNext = nextFinal === id, isCur = curId === id;
    return `<article class="gbot ghum-card ${ps ? "is-passed" : ""} ${isCur ? "is-current" : ""} ${isNext ? "is-next" : ""}" id="${cardId(id)}">
      <header class="bot-head">
        ${sealHTML(hcol(i), "lg")}
        <div><h3>${esc(h)}</h3><p class="bot-sub">${pos ? `${pos}번째 차례${pos === 1 ? "(선)" : ""} · ` : ""}인간 플레이어</p></div>
        <span class="bot-pills">${isCur ? '<span class="pill now">지금 차례</span>' : ""}${warsOf(pg, id).length || nprWarList(id).length ? '<span class="pill warn">전쟁 중</span>' : ""}</span>
      </header>
      ${pg.lastTurn && st !== "done" ? `<p class="lt-st">${st === "event" ? "마지막 차례: 이벤트 차례 남음" : "마지막 차례: 행동 1번 남음"}${isNext ? " · 다음 차례" : ""}</p>` : ""}
      <div class="ghum-ctl">${passCtl}${evCtl}</div>
      ${presRowHTML(g, pg, id)}
      ${warsOf(pg, id).length || trucesOf(pg, id).length || nprWarList(id).length ? `<div class="war-chips"><span class="ctr-l">전쟁 상대</span>${warChips(id, true)}${truceChips(id)}</div>` : ""}
      <div class="rep-row"><button type="button" class="btn sm" data-swap="${id}" ${f ? "disabled" : ""}>국가·색 바꾸기…</button></div>
      <div class="gb-actions ${isCur && !pg.lastTurn && !ps ? "" : "one"}"><button type="button" class="btn btn-primary" data-hum="${i}" ${f ? "disabled" : ""}>행동 기록</button>${isCur && !pg.lastTurn && !ps ? `<button type="button" class="btn" data-hend="${i}" ${f ? "disabled" : ""}>차례 마침</button>` : ""}</div>
    </article>`;
  };
  const wireWars = (root) => {
    root.querySelectorAll("[data-warend]").forEach(btn => btn.addEventListener("click", () => editGame({ k: "war", op: "end", v: [btn.dataset.warend, btn.dataset.with] })));
    root.querySelectorAll("[data-nwend]").forEach(btn => btn.addEventListener("click", () => { setNprWar(btn.dataset.with, btn.dataset.nwend, false); persist(); renderGameView(); }));
    root.querySelectorAll("[data-truceend]").forEach(btn => btn.addEventListener("click", () => editGame({ k: "truce", op: "end", v: [btn.dataset.truceend, btn.dataset.with] })));
    root.querySelectorAll("[data-waradd]").forEach(sel => sel.addEventListener("change", () => {
      if (!sel.value) return;
      const a = sel.dataset.waradd, bId = sel.value;
      editGame({ k: "war", op: "add", v: [a, bId] });
      [a, bId].filter(id => id.startsWith("bot:")).forEach(id => { const n = id.slice(4); const pb = projectGame().botPlayers.find(o => o.nation === n); if (pb && !pb.atWar) editBot(n, { k: "atWar", op: "set", v: true }); });
    }));
  };
  const botCard = b => {
    const p = pmap[b.nation];
    const d = DIFF_BY[p.difficulty] || DIFF_BY.Normal;
    const active = f && (f.turnBot === b.nation || f.frames.some(fr => fr.actor === b.nation));
    const delta = (k) => p[k] !== b[k] ? `<small class="pend">${b[k]}→${p[k]}</small>` : "";
    const chip = (k) => `<button type="button" class="flag ${p[k] ? "on" : ""} ${p[k] !== b[k] ? "changed" : ""}" aria-pressed="${!!p[k]}" data-n="${esc(b.nation)}" data-flag="${k}">${FIELD_KO[k]}</button>`;
    /* 공성 가능: 보드 상태가 있으면 보드로 (군대가 있는 지역에 공성할 적대 지방) — 확실하지 않으면 봇 상태 표시 */
    const sb = typeof siegeByBoard === "function" ? siegeByBoard(b.nation, pg) : undefined;
    const flagOn = k => k === "canSiege" && sb !== undefined ? sb : p[k];
    /* 침입당함·점령당함: 보드 상태가 있으면 보드로 (확실하지 않으면 봇 상태 표시를 누르는 칸 그대로) */
    const ab = typeof attackJ === "function" ? attackJ(b.nation, pg) : null;
    const boardFlag = k => !ab ? undefined : k === "enemyInside" ? ab.inside : k === "occupied" ? ab.occ : undefined;
    const fchip = k => { const v = boardFlag(k); return v === undefined ? chip(k) : `<span class="flag ${v ? "on" : ""} board" title="보드 상태로 판단">${FIELD_KO[k]}</span>`; };
    const counter = (k) => `<div class="ctr"><span class="ctr-l">${FIELD_KO[k]}</span><span class="ctr-c"><button type="button" aria-label="${FIELD_KO[k]} 줄이기" data-n="${esc(b.nation)}" data-add="${k}" data-v="-1">−</button><b class="mono">${p[k] || 0}</b><button type="button" aria-label="${FIELD_KO[k]} 늘리기" data-n="${esc(b.nation)}" data-add="${k}" data-v="1">+</button></span>${delta(k)}</div>`;
    const remaining = (f && f.turnBot === b.nation && f.deck) ? f.deck.deck.length : b.deck.deck.length;
    const st = finalStatus(pg, botId(b.nation));
    const isNext = nextFinal === botId(b.nation), isCur = curId === botId(b.nation);
    const turnLabel = p.passedRound ? (pg.lastTurn ? "마침" : "패스함") : st === "event" ? "이벤트 차례 시작" : st === "free" ? "마지막 차례 시작" : "차례 시작";
    return `<article class="gbot ${active ? "is-active" : ""} ${p.passedRound ? "is-passed" : ""} ${isCur && !active ? "is-current" : ""} ${isNext && !active ? "is-next" : ""}" id="${cardId(botId(b.nation))}">
      <header class="bot-head">
        ${sealHTML(p.color, "lg")}
        <div><h3>${esc(natName(b))}</h3><p class="bot-sub">${turnPos(pg, botId(b.nation)) ? `${turnPos(pg, botId(b.nation))}번째 차례${turnPos(pg, botId(b.nation)) === 1 ? "(선)" : ""} · ` : ""}${COLOR_KO[p.color]} · ${RELIGION_KO[p.religion]}${b.label ? ` · ${NAME_KO[b.nation]}봇 덱` : ""}</p></div>
        <span class="bot-pills">${isCur && !active ? '<span class="pill now">지금 차례</span>' : ""}${p.atWar ? '<span class="pill warn">전쟁 중</span>' : ""}<span class="pill">${d.ko}</span></span>
      </header>
      ${st && st !== "done" ? `<p class="lt-st">${st === "event" ? "마지막 차례: 이벤트 차례 남음" : "마지막 차례: 행동 1번 남음"}${isNext ? " · 다음 차례" : ""}</p>` : ""}
      <div class="bpgrid">
        <div class="bpbox"><span class="ctr-l">가용 봇 파워</span><span class="ctr-c big"><button type="button" aria-label="가용 봇 파워 줄이기" data-n="${esc(b.nation)}" data-bp="-1">−</button><b class="mono">${p.bpLeft}</b><button type="button" aria-label="가용 봇 파워 늘리기" data-n="${esc(b.nation)}" data-bp="1">+</button></span>${delta("bpLeft")}</div>
        <div class="bpbox"><span class="ctr-l">사용</span><span class="ctr-c big"><button type="button" aria-label="사용 봇 파워 줄이기" data-n="${esc(b.nation)}" data-add="bpSpent" data-v="-1">−</button><b class="mono">${p.bpSpent}</b><button type="button" aria-label="사용 봇 파워 늘리기" data-n="${esc(b.nation)}" data-add="bpSpent" data-v="1">+</button></span>${delta("bpSpent")}</div>
        <div class="bpbox"><span class="ctr-l">라운드 수입</span><b class="mono num">${scIncome(pg, p)}</b>${scIncomeNote(pg, p) !== d.ko ? `<small class="muted">${esc(scIncomeNote(pg, p).replace(d.ko + " ", ""))}</small>` : ""}</div>
        <div class="bpbox"><span class="ctr-l">봇 덱</span><b class="mono num">${remaining}</b><small class="muted">사용 ${b.deck.discardedCards.length}${setAsideCount(b) > 0 ? ` · 치움 ${setAsideCount(b)}` : ""}</small></div>
      </div>
      ${typeof botMpBarHTML === "function" ? botMpBarHTML(b.nation) : ""}
      ${presRowHTML(g, pg, botId(b.nation))}
      <div class="flags">${["nprWar", ...(p.atWar ? ["enemyEmpty"] : []), "enemyInside", "occupied"].map(fchip).join("")}${["availableManpower", "canSiege", "pickedEvent"].filter(k => flagOn(k) && !(k === "availableManpower" && typeof mpTracked === "function" && mpTracked(b.nation))).map(k => `<span class="pill"${k === "canSiege" && sb !== undefined ? ' title="보드 상태로 판단"' : ""}>${FIELD_KO[k]}</span>`).join("")}</div>
      ${(() => {
        const me = botId(b.nation);
        const en = warsOf(pg, me);
        const others = [...hnames.map((h, i) => ["human:" + i, h]), ...g.botPlayers.filter(o => o.nation !== b.nation).map(o => [botId(o.nation), natName(o) + "봇"])].filter(([id]) => !en.includes(id));
        return `<div class="war-chips"><span class="ctr-l">전쟁 상대</span>${en.length || nprWarList(me).length ? warChips(me, true) : '<span class="muted small">기록 없음</span>'}${truceChips(me)}${others.length ? `<select class="input sm war-add" data-waradd="${esc(me)}" aria-label="${esc(natName(b))}봇 전쟁 상대 추가"><option value="">+ 추가</option>${others.map(([id, l]) => `<option value="${esc(id)}">${esc(l)}</option>`).join("")}</select>` : ""}</div>`;
      })()}
      <details class="more">
        <summary>세부 상태 <span class="muted small">· 큐브 ${cubeCount(p)}/${CUBE_LIMIT}</span></summary>
        <div class="flags" style="margin-top:8px">${["availableManpower", "canSiege", "pickedEvent", "passedRound"].filter(k => !(k === "availableManpower" && typeof mpTracked === "function" && mpTracked(b.nation)) && !(k === "canSiege" && sb !== undefined)).map(chip).join("")}</div>
        ${sb !== undefined ? `<p class="small muted">공성 가능: 보드 상태로 판단 — ${sb ? "예" : "아니오"} (${esc(siegeWhy(b.nation, pg))})</p>` : ""}
        ${ab && (ab.inside !== undefined || ab.occ !== undefined) ? `<p class="small muted">침입당함·점령당함: 보드 상태로 판단 — 침입 ${ab.inside === undefined ? "모름(전쟁 중인 NPR을 모름)" : ab.inside ? `예 (${esc(ab.ivTxt)})` : "아니오"} · 점령 ${ab.occ ? `예 (${esc(ab.occTxt)})` : "아니오"}</p>` : ""}
        <div class="ctrs">${COUNT_KEYS.map(counter).join("")}</div>
        <div class="ctrs">
          <div class="ctr"><span class="ctr-l">신대륙 탐험</span><button type="button" class="flag ${p.QFTNW ? "on" : ""}" aria-pressed="${!!p.QFTNW}" data-n="${esc(b.nation)}" data-flag="QFTNW">${p.QFTNW ? "보유" : "없음"}</button></div>
          <label class="ctr" for="foc-${esc(b.nation)}"><span class="ctr-l">초점</span><select class="input sm" id="foc-${esc(b.nation)}" data-n="${esc(b.nation)}" data-sel="focus">${["none", "Economics", "Expansion", "Politics", "Warfare"].map(v => `<option value="${v}" ${p.focus === v ? "selected" : ""}>${v === "none" ? "없음" : FOCUS_KO[v]}</option>`).join("")}</select></label>
          ${counter("focusCubes")}
          <label class="ctr" for="rel-${esc(b.nation)}"><span class="ctr-l">국교</span><select class="input sm" id="rel-${esc(b.nation)}" data-n="${esc(b.nation)}" data-sel="religion">${Object.keys(RELIGION_KO).map(v => `<option value="${v}" ${p.religion === v ? "selected" : ""}>${RELIGION_KO[v]}</option>`).join("")}</select></label>
          <label class="ctr" for="dif-${esc(b.nation)}"><span class="ctr-l">난이도</span><select class="input sm" id="dif-${esc(b.nation)}" data-n="${esc(b.nation)}" data-sel="difficulty">${DIFFS.map(x => `<option value="${x.v}" ${p.difficulty === x.v ? "selected" : ""}>${x.ko}</option>`).join("")}</select></label>
          ${counter("extraBpIncome")}
        </div>
        <div class="rep-row"><button type="button" class="btn sm" data-swap="bot:${esc(b.nation)}" ${f ? "disabled" : ""}>국가·색 바꾸기…</button><button type="button" class="btn sm" data-replace="${esc(b.nation)}" ${f ? "disabled" : ""}>봇 교체(탈락)…</button><span class="small muted">국가·색 바꾸기: 이 자리의 국가만 바꾸고 상태는 이어받음 · 봇 교체: 완전 합병이나 시나리오·선택 규칙 8로 탈락한 봇을 새 봇으로</span></div>
      </details>
      <div class="gb-actions">
        <button type="button" class="btn btn-primary" data-turn="${esc(b.nation)}" ${f || p.passedRound ? "disabled" : ""}>${turnLabel}</button>
        <button type="button" class="btn" data-other="${esc(b.nation)}" ${f ? "disabled" : ""}>기타 상황</button>
      </div>
    </article>`;
  };
  const listHead = g.humanPlayersNum ? `<div class="sec-h"><h3>차례 순서</h3><span class="small muted">선 플레이어부터 · 인간 플레이어는 ‘행동 기록’으로 봇에게 준 영향을 남김</span></div>` : "";
  $("gBots").innerHTML = listHead + rotatedOrder(pg).map(id => {
    if (id.startsWith("human:")) return +id.slice(6) < g.humanPlayersNum ? humCard(+id.slice(6)) : "";
    const b = g.botPlayers.find(x => botId(x.nation) === id);
    return b ? botCard(b) : "";
  }).join("") + g.botPlayers.filter(b => !rotatedOrder(pg).includes(botId(b.nation))).map(botCard).join("");

  const root = $("gBots");
  wireWars(root);
  root.querySelectorAll("[data-pres]").forEach(btn => btn.addEventListener("click", () => editGame({ k: "pres", op: "add", v: [btn.dataset.pres, +btn.dataset.v] })));
  root.querySelectorAll("[data-presset]").forEach(inp => inp.addEventListener("change", () => { const v = Math.round(+inp.value); if (Number.isFinite(v)) editGame({ k: "pres", op: "set", v: [inp.dataset.presset, v] }); }));
  root.querySelectorAll("[data-hpass]").forEach(btn => btn.addEventListener("click", () => {
    const i = +btn.dataset.hpass;
    if (!F()) pushHistory(`${hnames[i]} ${pg.humanPassed[i] ? "패스 취소" : "패스"}`);
    editGame({ k: "humanPass", op: "set", v: [i, !pg.humanPassed[i]] });
  }));
  root.querySelectorAll("[data-hev]").forEach(btn => btn.addEventListener("click", () => {
    const i = +btn.dataset.hev, on = !(pg.humanEvent || [])[i];
    if (!F()) pushHistory(`${hnames[i]} 이벤트 ${on ? "진행함" : "진행 취소"}`);
    editGame({ k: "humanEvent", op: "set", v: [i, on] });
  }));
  root.querySelectorAll("[data-hend]").forEach(btn => btn.addEventListener("click", () => {
    if (F()) return;
    const i = +btn.dataset.hend;
    pushHistory(`${hnames[i]} 차례 마침`);
    advanceTurn(g, "human:" + i);
    persist(); renderGameView();
    const nx = curTurn(g);
    toast(`${hnames[i]}의 차례를 마쳤습니다.${nx ? ` 다음 차례: ${roleLabel(nx)}` : ""}`);
  }));
  root.querySelectorAll("[data-hfinal]").forEach(btn => btn.addEventListener("click", () => {
    if (F()) return;
    const i = +btn.dataset.hfinal;
    pushHistory(`${hnames[i]} 마지막 차례`);
    const r = finishFinalTurn(g, "human:" + i);
    persist(); renderGameView();
    if (maybeEndActionPhase(g)) return;
    toast(r === "event" ? `${hnames[i]}: 아직 이벤트를 하지 않아 이벤트 차례가 1번 더 남았습니다. 이미 했다면 ‘이벤트 전’을 눌러 ‘이벤트함’으로 바꾼 뒤 다시 마치세요.` : `${hnames[i]}: 마지막 차례를 마쳤습니다(패스한 것으로 봄).`, 6000);
  }));
  root.querySelectorAll("[data-hum]").forEach(btn => btn.addEventListener("click", () => {
    const name = hnames[+btn.dataset.hum];
    startFlow("human", null, "human", `${name} 행동`, { who: name, humanIdx: +btn.dataset.hum });
  }));

  root.querySelectorAll("[data-mpn]").forEach(btn => btn.addEventListener("click", () => {
    botMpClick(btn.dataset.mpn, btn.dataset.mpk, +btn.dataset.v); persist(); renderGameView(); if (F()) renderFlow();
  }));
  /* v77: 봇 군대 위치를 카드에서 바로 고침 */
  root.querySelectorAll("[data-rarmysel]").forEach(sel => sel.addEventListener("change", () => {
    setBotArmy(sel.dataset.rarmysel, { r: sel.value }); persist(); renderGameView(); if (F()) renderFlow();
  }));
  root.querySelectorAll("[data-bp]").forEach(btn => btn.addEventListener("click", () => {
    const v = +btn.dataset.bp;
    editBot(btn.dataset.n, { k: "bp", op: v > 0 ? "gain" : "lose", v: Math.abs(v) });
  }));
  root.querySelectorAll("[data-add]").forEach(btn => btn.addEventListener("click", () => editBot(btn.dataset.n, { k: btn.dataset.add, op: "add", v: +btn.dataset.v })));
  root.querySelectorAll("[data-flag]").forEach(btn => btn.addEventListener("click", () => {
    const p = pmap[btn.dataset.n];
    /* v75: ‘NPR과 전쟁 중’을 끄면 지도 도구의 NPR 전쟁 기록도 지운다 */
    if (btn.dataset.flag === "nprWar" && p.nprWar && typeof nprWarsOf === "function" && bHasData()) { const B = natRealm(btn.dataset.n); nprWarsOf(B).forEach(N => setNprWar(N, B, false, false)); }
    editBot(btn.dataset.n, { k: btn.dataset.flag, op: "set", v: !p[btn.dataset.flag] });
  }));
  root.querySelectorAll("[data-sel]").forEach(sel => sel.addEventListener("change", () => {
    const k = sel.dataset.sel;
    const out = { k, op: "set", v: sel.value };
    if (k === "focus") editBot(sel.dataset.n, out);
    else if (k === "religion") editBot(sel.dataset.n, out);
    else if (k === "difficulty") { if (F()) { toast("난이도는 행동을 마친 뒤 바꾸세요."); renderGameView(); return; } editBot(sel.dataset.n, out); }
  }));
  root.querySelectorAll("[data-replace]").forEach(btn => btn.addEventListener("click", () => replaceBotSheet(btn.dataset.replace)));
  root.querySelectorAll("[data-swap]").forEach(btn => btn.addEventListener("click", () => swapSeatSheet(btn.dataset.swap)));
  root.querySelectorAll("[data-turn]").forEach(btn => btn.addEventListener("click", () => {
    const n = btn.dataset.turn;
    startFlow("turn", n, "turn", `${natName(state.game.botPlayers.find(b => b.nation === n))}봇 차례`);
  }));
  root.querySelectorAll("[data-other]").forEach(btn => btn.addEventListener("click", () => {
    const n = btn.dataset.other;
    const nm = natName(state.game.botPlayers.find(b => b.nation === n)) + "봇";
    const items = [
      ["botDow", "전쟁 선포를 받았다", "비플레이어 국가나 앱 밖에서 시작된 선전포고. 신성 로마 제국 방어까지 처리 (인간 플레이어의 선전포고는 ‘행동 기록’으로)"],
      ["dowj", "지원군으로 참전했다", "다른 국가의 방어 지원군 요청을 수락"],
      ...(state.game.inactiveHRE ? [] : [["hreDef", "신성 로마 제국 방어", "비플레이어 국가·이벤트가 제국 영방국을 공격했을 때: 봇 황제 참전, 소속 봇 봇 파워 손실"]]),
      ["peace", "평화 처리", "봇 평화 처리 차트(15쪽)"]
    ];
    openSheet(inner => {
      inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${esc(nm)} — 기타 상황</h2><div class="opts" style="margin-top:12px">${items.map(([k, l, s]) => `<button type="button" class="opt" data-ch="${k}"><span>${esc(l)}</span><small>${esc(s)}</small></button>`).join("")}</div>`);
      inner.querySelectorAll("[data-ch]").forEach(b2 => b2.addEventListener("click", () => {
        closeSheet();
        const k = b2.dataset.ch;
        startFlow("event", n, k, `${nm} — ${items.find(i => i[0] === k)[1]}`);
      }));
      sheetActions(inner, [{ label: "닫기", onClick: closeSheet }]);
    });
  }));
  $("gRoundEnd").disabled = !!f;
  $("gUndo").disabled = !gameHistory.length || !!f;
}

/* ---------- 행동 시트 ---------- */
function ledgerSummary(x) {
  const g = state.game;
  const f = F();
  const byBot = {};
  f.ledger.forEach(e => { const k = e.game ? "__game" : e.who; (byBot[k] = byBot[k] || []).push(e); });
  const pmap = {}; x.bots.forEach(b => { pmap[b.nation] = b; });
  const rows = Object.keys(byBot).map(k => {
    const entries = byBot[k];
    if (k === "__game") {
      return `<div class="lrow"><div class="lrow-h"><span class="lname">게임 전체</span></div>
        <ul class="lentries">${entries.map(e => `<li><span>${esc(describeEntry(e, x))}</span><button type="button" class="x" aria-label="이 변경 지우기" data-rm="${e.id}">×</button></li>`).join("")}</ul></div>`;
    }
    const b = g.botPlayers.find(bb => bb.nation === k);
    const p = pmap[k];
    if (!b || !p) return "";
    const diffs = ["bpLeft", "bpSpent", "influence", "cardinals", "colonists", "colonialClaims", "adminIdeas", "diploIdeas", "milIdeas", "focusCubes"].filter(f2 => (b[f2] || 0) !== (p[f2] || 0))
      .map(f2 => `<span class="dchip ${f2 === "bpLeft" ? "bp" : ""}">${FIELD_KO[f2]} <b class="mono">${b[f2] || 0}→${p[f2] || 0}</b></span>`);
    FLAG_KEYS.concat(["QFTNW"]).filter(f2 => !!b[f2] !== !!p[f2]).forEach(f2 => diffs.push(`<span class="dchip">${FIELD_KO[f2]} <b>${p[f2] ? "예" : "아니오"}</b></span>`));
    if (b.religion !== p.religion) diffs.push(`<span class="dchip">국교 <b>${RELIGION_KO[p.religion]}</b></span>`);
    if (b.focus !== p.focus) diffs.push(`<span class="dchip">초점 <b>${p.focus === "none" ? "없음" : FOCUS_KO[p.focus]}</b></span>`);
    return `<div class="lrow">
      <div class="lrow-h">${sealHTML(p.color, "sm")}<span class="lname">${esc(natName(b))}봇</span></div>
      <div class="dchips">${diffs.join("") || '<span class="muted small">수치 변화 없음</span>'}</div>
      ${x.g.cubeTrim && x.g.cubeTrim[k] ? `<p class="warnline">큐브 30개 제한(1인&봇 규칙서 4쪽 토큰 제한): ${esc(trimText(x.g.cubeTrim[k]))}을(를) 회수해 위 수치에 반영했습니다.</p>` : ""}
      <ul class="lentries">${entries.map(e => `<li><span>${esc(describeEntry(e, x))}${e.step === null ? ' <em class="muted">직접</em>' : ""}</span><button type="button" class="x" aria-label="이 변경 지우기" data-rm="${e.id}">×</button></li>`).join("")}</ul>
    </div>`;
  });
  return rows.join("") || '<p class="muted small">아직 변경이 없습니다. 노드를 진행하거나 아래에서 직접 추가하면 여기에 모입니다.</p>';
}
function adjustFormHTML(x) {
  const bots = x.bots.map(b => `<option value="${esc(b.nation)}">${esc(x.botName(b.nation))}</option>`).join("");
  return `<div class="adj" id="adjForm">
    <div class="adj-row">
      <label class="field" for="adjWho"><span class="label">대상</span><select class="input" id="adjWho">${bots}<option value="__game">게임 전체</option></select></label>
      <label class="field" for="adjWhat"><span class="label">항목</span><select class="input" id="adjWhat"></select></label>
    </div>
    <div class="adj-row">
      <div class="field" id="adjValWrap"></div>
      <button type="button" class="btn btn-primary" id="adjAdd">장부에 추가</button>
    </div>
  </div>`;
}
const ADJ_BOT = [
  ["bp:gain", "봇 파워 얻기", "num"], ["bp:lose", "봇 파워 잃기(공급처로)", "num"], ["bp:spend", "봇 파워 지불(사용으로)", "num"], ["bpSpent", "사용 봇 파워", "delta"],
  ["influence", "영향력", "delta"], ["cardinals", "추기경", "delta"], ["colonists", "개척자", "delta"], ["colonialClaims", "식민지 영유권", "delta"],
  ["adminIdeas", "행정 발상", "delta"], ["diploIdeas", "외교 발상", "delta"], ["milIdeas", "군사 발상", "delta"],
  ["nprWar", "NPR과 전쟁 중", "bool"], ["enemyEmpty", "적 지방 없음", "bool"], ["enemyInside", "침입당함", "bool"], ["occupied", "점령당함", "bool"], ["canSiege", "공성 가능", "bool"], ["availableManpower", "인력 남음", "bool"]
];
const ADJ_GAME = [["papalController", "교황청 통제자", "role"], ["emperor", "황제", "role"], ["IA", "제국 권위", "ia"]];
function wireAdjust(x) {
  const who = $("adjWho"), what = $("adjWhat"), wrap = $("adjValWrap");
  let val = 1;
  const fill = () => {
    const list = who.value === "__game" ? ADJ_GAME : ADJ_BOT;
    what.innerHTML = list.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
    drawVal();
  };
  const drawVal = () => {
    const list = who.value === "__game" ? ADJ_GAME : ADJ_BOT;
    const kind = (list.find(i => i[0] === what.value) || [])[2];
    if (kind === "bool") { val = true; wrap.innerHTML = `<span class="label">값</span><div class="seg" role="radiogroup"><button type="button" role="radio" aria-checked="true" data-b="1">예</button><button type="button" role="radio" aria-checked="false" data-b="0">아니오</button></div>`; wrap.querySelectorAll("[data-b]").forEach(b => b.onclick = () => { val = b.dataset.b === "1"; wrap.querySelectorAll("[data-b]").forEach(o => o.setAttribute("aria-checked", String(o === b))); }); }
    else if (kind === "role") { val = "NPR"; wrap.innerHTML = `<label class="field" for="adjRole"><span class="label">값</span><select class="input" id="adjRole">${roleOptionsFor(x.g, x.g[what.value])}</select></label>`; val = $("adjRole").value; $("adjRole").onchange = (e) => { val = e.target.value; }; }
    else if (kind === "ia") { val = x.g.IA; wrap.innerHTML = `<span class="label">값</span><div class="stepper" id="adjStep"></div>`; const draw = () => renderStepper($("adjStep"), val, 0, 6, (v) => { val = v; draw(); }); draw(); }
    else { const min = kind === "delta" ? -10 : 1; val = 1; wrap.innerHTML = `<span class="label">${kind === "delta" ? "증감" : "수량"}</span><div class="stepper" id="adjStep"></div>`; const draw = () => renderStepper($("adjStep"), val, min, 15, (v) => { val = v === 0 ? (val > 0 ? -1 : 1) : v; draw(); }); draw(); }
  };
  who.onchange = fill; what.onchange = drawVal; fill();
  $("adjAdd").onclick = () => {
    if (who.value === "__game") { addManualEntry({ game: true, k: what.value, op: "set", v: what.value === "IA" ? val : val }); toast("장부에 추가했습니다."); return; }
    const w = what.value;
    if (w.startsWith("bp:")) addManualEntry({ who: who.value, k: "bp", op: w.slice(3), v: val });
    else if (typeof val === "boolean") addManualEntry({ who: who.value, k: w, op: "set", v: val });
    else addManualEntry({ who: who.value, k: w, op: "add", v: val });
    toast("장부에 추가했습니다.");
  };
}
/* ---------- 효과 환산 노드 (봇이 다른 플레이어 국가의 이벤트·행동에서 받은 효과) ---------- */
let effDraft = { key: "", vals: {} };
function effKey() { const f = F(); return `${f.seq}|${topFrame().actor}|${f.node}`; }
function effVals() { const k = effKey(); if (effDraft.key !== k) effDraft = { key: k, vals: {} }; return effDraft.vals; }
function effParts(node, vals) { return node.rows.filter(r => vals[r.k]).map(r => r.show(vals[r.k])); }
function renderStepStepper(container, value, min, max, step, onChange) {
  container.innerHTML = `<button type="button" aria-label="줄이기" ${value <= min ? "disabled" : ""}>−</button><output class="mono" aria-live="polite">${value > 0 ? "+" : ""}${value}</output><button type="button" aria-label="늘리기" ${value >= max ? "disabled" : ""}>+</button>`;
  const [dec, , inc] = container.children;
  dec.addEventListener("click", () => onChange(Math.max(min, value - step)));
  inc.addEventListener("click", () => onChange(Math.min(max, value + step)));
}
function effectsBodyHTML(node, x) {
  const vals = effVals();
  const parts = effParts(node, vals);
  return `<div class="ans"><div class="eff-rows">${node.rows.map(r => `<div class="eff-row"><div><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></div><div class="stepper" data-eff="${r.k}"></div>${vals[r.k] ? `<span class="eff-out">→ ${esc(r.show(vals[r.k]))}</span>` : ""}</div>`).join("")}</div>
    <button type="button" class="btn btn-primary btn-block" id="aEffOk">${parts.length ? `장부에 올리기 (${esc(parts.join(", "))})` : "효과 없음으로 넘어가기"}</button></div>`;
}
function effectsWire(node) {
  const vals = effVals();
  $("flowMain").querySelectorAll("[data-eff]").forEach(el => {
    const r = node.rows.find(rr => rr.k === el.dataset.eff);
    renderStepStepper(el, vals[r.k] || 0, r.min, r.max, r.step, v => { vals[r.k] = v; renderFlow(); });
  });
  const ok = $("aEffOk"); if (ok) ok.addEventListener("click", () => answerEffects(vals));
}
function answerEffects(vals) {
  const x = ctx(); const n = curNode();
  const parts = effParts(n, vals);
  const eff = n.rows.flatMap(r => vals[r.k] ? r.conv(vals[r.k], x) : []);
  effDraft = { key: "", vals: {} };
  commitStep(parts.length ? parts.join(", ") : "효과 없음", eff, n.next);
  afterStep();
}
function nodeBodyHTML(node, x) {
  const f = F();
  switch (node.t) {
    case "q": {
      const sug = (f.manual && node.auto) ? node.auto(x) : undefined;
      const bj = sug === undefined && typeof boardJudge === "function" ? boardJudge(topFrame().chart, f.node, x) : null, bv = bj ? bj.v : undefined;
      const hi = sug !== undefined ? sug : bv;
      return `<div class="ans two"><button type="button" class="btn ${hi === true ? "btn-primary" : ""}" id="aYes">예</button><button type="button" class="btn ${hi === false ? "btn-primary" : ""}" id="aNo">아니오</button></div>${sug !== undefined ? `<p class="small muted">상태판 기준 답: ${sug ? "예" : "아니오"}</p>` : ""}`;
    }
    case "do": case "income": case "colonists":
      return `<div class="ans"><button type="button" class="btn btn-primary btn-block" id="aOk">확인</button></div>`;
    case "draw":
      return `<div class="ans"><button type="button" class="btn btn-primary btn-block" id="aOk">확인하고 행동 결정</button></div>`;
    case "dice": {
      const faces = node.faces || [1, 2, 3, 4, 5, 6];
      const uniq = [...new Set(faces.map(String))];
      return `<div class="ans"><button type="button" class="btn btn-primary btn-block" id="aRoll">주사위 굴리기</button>
        <p class="small muted">실제 주사위를 굴렸다면 결과를 누르세요.</p>
        <div class="faces">${uniq.map(v => `<button type="button" class="face mono" data-face="${esc(v)}">${esc(v)}</button>`).join("")}</div>
        <p class="small muted">분기: ${node.branches.map(b => esc(b.label)).join(" · ")}</p></div>`;
    }
    case "num": {
      const def = typeof node.def === "function" ? node.def(x) : (node.def !== undefined ? node.def : 0);
      const lo = numBound(node, "min", x, 0), hi = numBound(node, "max", x, 20);
      return `<div class="ans"><div class="stepper" id="aNum" data-v="${def}"></div>${hi - lo > 12 ? `<label class="field" for="aNumIn"><span class="label">직접 입력</span><input class="input mono" id="aNumIn" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${def}"></label>` : ""}<button type="button" class="btn btn-primary btn-block" id="aNumOk">확인</button></div>`;
    }
    case "pick": {
      const opts = node.options(x);
      const sugI = (() => { try { const j = typeof boardJudge === "function" ? boardJudge(topFrame().chart, f.node, x) : null; return j && typeof j.opt === "number" ? j.opt : -1; } catch (e) { return -1; } })();
      return `<div class="ans">${node.dice ? `<div class="dice-help"><button type="button" class="btn" id="aD6">d6 굴리기</button><span class="mono" id="aD6r" aria-live="polite"></span></div>` : ""}
        <div class="opts">${opts.map((o, i) => `<button type="button" class="opt${o.war ? " war" : ""}${i === sugI ? " sug" : ""}" data-i="${i}"><span>${esc(fmt(o.label, x))}</span>${o.sub ? `<small>${esc(fmt(o.sub, x))}</small>` : ""}</button>`).join("")}</div></div>`;
    }
    case "bots": {
      const list = x.bots.filter(b => !node.filter || node.filter(x, b));
      const pre = node.preselect ? node.preselect(x) : false, preOf = b => Array.isArray(pre) ? pre.includes(b.nation) : !!pre;
      return `<div class="ans"><div class="opts multi">${list.map(b => `<button type="button" class="opt" aria-pressed="${preOf(b)}" data-n="${esc(b.nation)}">${sealHTML(b.color, "sm")}<span>${esc(x.botName(b.nation))}</span></button>`).join("") || '<p class="small muted">해당하는 봇이 없습니다.</p>'}</div>
        <button type="button" class="btn btn-primary btn-block" id="aBotsOk">확인</button></div>`;
    }
    case "pickBot": {
      const list = x.bots.filter(b => !node.filter || node.filter(x, b));
      return `<div class="ans"><div class="opts">${list.map(b => `<button type="button" class="opt" data-n="${esc(b.nation)}">${sealHTML(b.color, "sm")}<span>${esc(x.botName(b.nation))}</span></button>`).join("")}</div>
        <button type="button" class="btn btn-block" id="aNone">${esc(node.noneLabel || "없음")}</button></div>`;
    }
    case "botNums": {
      const dv = (typeof node.def === "function" ? node.def(x) : null) || {};
      return `<div class="ans"><div class="bnums">${x.bots.map(b => `<div class="bnum"><span>${sealHTML(b.color, "sm")} ${esc(x.botName(b.nation))}</span><div class="seg" role="radiogroup" data-n="${esc(b.nation)}" data-d="${dv[b.nation] || 0}">${node.choices.map(c => `<button type="button" role="radio" aria-checked="${c === (dv[b.nation] || 0)}" data-c="${c}">${c}</button>`).join("")}</div></div>`).join("")}</div>
        <button type="button" class="btn btn-primary btn-block" id="aBNOk">확인</button></div>`;
    }
    case "target": return tgtBodyHTML(node, x);
    case "effects": return effectsBodyHTML(node, x);
    case "botFlags": {
      return `<div class="ans"><div class="bnums">${x.bots.map(b => `<div class="bnum"><span>${sealHTML(b.color, "sm")} ${esc(x.botName(b.nation))}</span><div class="flags">${node.flags.map(k => `<button type="button" class="flag ${b[k] ? "on" : ""}" aria-pressed="${!!b[k]}" data-n="${esc(b.nation)}" data-k="${k}">${FIELD_KO[k]}</button>`).join("")}</div></div>`).join("")}</div>
        <button type="button" class="btn btn-primary btn-block" id="aBFOk">확인</button></div>`;
    }
    default: return "";
  }
}
function nodeExtraText(node, x) {
  if (node.t === "income") {
    const bonus = scTaxBonus(x.g) ? Math.floor((+F().flags.byzTax || 0) / 10) : 0;
    return `4페이즈 봇 파워 복구: 각 봇은 사용 봇 파워를 모두 버리고 난이도별 수입(+추가 수입)을 얻는다.<ul class="mini">${x.bots.map(b => `<li>${esc(x.botName(b.nation))}: 사용 ${b.bpSpent} 버림, +${scIncome(x.g, b, bonus)} (${esc(scIncomeNote(x.g, b))}${bonus ? ` + 비잔티움 조세 ${bonus}` : ""})</li>`).join("")}</ul>`;
  }
  if (node.t === "colonists") {
    const list = x.bots.filter(b => b.colonialClaims > 0);
    return `개척자: 봇은 보드에 있는 식민지 영유권 수만큼(최대 4) 개척자를 얻는다. 식민지 영유권이 없고 비어 있는 영토도 없는 봇은 개척자 하나를 버린다(다음 단계).${list.length ? `<ul class="mini">${list.map(b => `<li>${esc(x.botName(b.nation))}: 개척자 +${Math.min(4, b.colonialClaims)}</li>`).join("")}</ul>` : " 해당하는 봇이 없다."}`;
  }
  if (node.t === "draw") {
    const c = x.card;
    return `봇 카드를 뽑는다. ${c.free ? `시나리오 S3-03 극한 봇: 폴란드봇은 카드의 봇 파워(${c.cost})를 지불하지 않는다.` : `카드에 적힌 봇 파워를 지불한다.${c.paid < c.cost ? ` 가용 봇 파워가 카드 비용보다 적어 남은 봇 파워(${c.paid})를 모두 지불한다.` : ""}`}${c.discard ? ` 카드 버림 아이콘: ${c.discard} 행동 카드 덱 맨 위 카드 1장을 버린다.` : ""}`;
  }
  return fmt(node.text, x);
}
function cardHTML(c) {
  if (!c) return "";
  const a = (k) => k ? ACTIONS[k].ko : "–";
  return `<div class="bcard">
    <span class="bc-no mono">${pad2(c.id)}</span>
    <div class="bc-acts"><span class="bc-first">${a(c.first)}</span><span class="bc-second">${c.second ? a(c.second) : "두 번째 행동 없음"}${c.war ? ` · 전쟁: ${a(c.war)}` : ""}</span></div>
    <span class="bc-cost mono">${c.cost}<small>봇 파워</small></span>
    ${c.used ? `<span class="pill brass">${a(c.used)} 행동 적용</span>` : ""}
  </div>`;
}
function renderFlow() {
  const root = $("flow");
  const g = state.game;
  const f = g && g.flow;
  document.body.classList.toggle("has-flow", !!f && state.view === "game");
  if (!f || state.view !== "game") { root.hidden = true; return; }
  root.hidden = false;
  root.classList.toggle("collapsed", !!f.collapsed);
  const x = ctx();
  const chartT = curChart();
  const node = f.result ? null : curNode();
  const actorName = x.actor ? x.botName(x.actor) : (f.who || "라운드 종료");
  const qShort = f.result ? "끝났습니다 — 변경을 적용하세요" : (node ? nodeExtraText(node, x).replace(/<[^>]+>/g, " ") : "");
  $("flowBar").innerHTML = `
    <span class="fb-chev" aria-hidden="true">${f.collapsed ? "▲" : "▼"}</span>
    <span class="fb-text"><b>${esc(actorName)} · ${esc(f.result ? f.title : chartT.title)}</b><span>${esc(qShort)}</span></span>
    <span class="fb-badge mono" title="변경 장부">${f.ledger.length}</span>`;
  $("flowBar").setAttribute("aria-expanded", String(!f.collapsed));

  let main = "";
  if (typeof chgMapList !== "undefined") chgMapList = {};
  const chgDone = typeof chgDoneHTML === "function" ? chgDoneHTML() : "";
  if (f.result) {
    main = `<div class="node done-node">
      ${chgDone}
      <span class="nkind">끝</span>
      <p class="ntext">${esc(f.title)}이(가) 끝났습니다. 아래 변경 장부를 확인하고 적용하세요.${f.kind === "turn" && f.card ? ` 봇 카드 ${pad2(f.card.id)}은(는) 사용한 카드 더미로 갑니다.` : ""}</p>
      <button type="button" class="btn btn-primary btn-block" id="fApply">변경 적용하고 마치기</button>
    </div>`;
  } else {
    const hint = node.hint ? (typeof node.hint === "function" ? fmt(node.hint(x), x) : fmt(node.hint, x)) : "";
    const srcTxt = node.src ? (typeof node.src === "function" ? node.src(x) : node.src) : `1인&봇 규칙서 ${chartT.page}쪽`;
    main = `<div class="node">
      ${chgDone}
      <div class="nmeta"><span class="nkind">${NODE_KIND[node.t] || ""}</span><span class="muted small">${esc(chartT.title)} · ${esc(srcTxt)}</span></div>
      <p class="ntext">${node.t === "income" || node.t === "colonists" ? nodeExtraText(node, x) : esc(node.t === "target" ? tgtShortText(node, x) : nodeExtraText(node, x))}</p>
      ${hint ? hintHTML(hint) : ""}
      ${typeof chgPrevHTML === "function" ? chgPrevHTML(node, x) : ""}
      ${mapToolsOn ? boardJudgeHTML(topFrame().chart, F().node, x) : ""}
      ${mapNodeButtonsHTML(topFrame().chart, F().node, `${fmt(node.text, x)} ${hint}`)}
      ${node.ledgerHint ? '<p class="nhint">다른 봇이 봇 파워를 얻거나 잃었다면 아래 장부의 \'조정 추가\'로 기록하세요.</p>' : ""}
      ${typeof presNodeHTML === "function" ? presNodeHTML(topFrame().chart, F().node, node, x, hint) : ""}
      ${typeof autoNoteHTML === "function" ? autoNoteHTML(topFrame().chart, F().node, x) : ""}
      ${x.p && x.p.atWar && x.p.enemyEmpty && !["peace", "round"].includes(topFrame().chart) ? `<p class="nhint warnote">${esc(x.botName(x.actor))}은 전쟁 중이지만 적에게 남은 지방이 없어, 봇 선택에서는 평화 상태로 봅니다(1인&봇 규칙서 3쪽 '전쟁 여부'). 평화 처리 때는 이 규칙을 쓰지 않습니다.</p>` : ""}
      ${node.rule ? `<div class="rulebox"><b>${esc(node.rule.title)}</b><ul>${node.rule.items.map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
      ${node.oppRoll ? oppRollHTML(node, x) : ""}
      ${nodeBodyHTML(node, x)}
    </div>`;
  }
  const trail = f.trail.slice().reverse();
  $("flowMain").innerHTML = `
    ${cardHTML(f.card)}
    ${main}
    <section class="ledger" aria-labelledby="ledgerTitle">
      <div class="sec-h"><h3 id="ledgerTitle">변경 장부</h3><span class="small muted">행동이 끝나면 한꺼번에 적용</span></div>
      ${ledgerSummary(x)}
      <details class="adj-wrap" id="adjDetails"><summary>조정 추가</summary>${adjustFormHTML(x)}</details>
    </section>
    <details class="trail">
      <summary>지난 단계 ${f.trail.length}개</summary>
      <ol>${trail.map(s => `<li class="${s.auto ? "auto" : ""}"><div><span class="small muted">${esc(CHARTS[s.chart].title)}${s.actor && s.actor !== f.turnBot ? ` · ${esc(x.botName(s.actor))}` : ""}${s.auto ? " · 상태판 자동" : ""}</span><p>${esc(s.text)}</p><b>→ ${esc(s.label)}</b>${s.chg && s.chg.length && typeof chgShort === "function" ? `<small class="chg-tr">보드: ${esc(chgShort(s.chg))} — ${esc(chgWhere(s.chg).join(", "))}</small>` : ""}</div><button type="button" class="btn btn-quiet sm" data-rew="${s.id}">${s.auto ? "여기서 다시 답하기" : "여기로 돌아가기"}</button></li>`).join("")}</ol>
    </details>
    <div class="flow-foot">
      <button type="button" class="btn" id="fUndo" ${f.trail.length ? "" : "disabled"}>한 단계 되돌리기</button>
      <button type="button" class="btn btn-danger" id="fCancel">행동 취소</button>
    </div>`;
  wireFlow(node, x);
}
function wireFlow(node, x) {
  const f = F();
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  on("fApply", commitFlow);
  on("fUndo", undoStep);
  on("fCancel", cancelFlow);
  $("flowMain").querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => removeEntry(+b.dataset.rm)));
  $("flowMain").querySelectorAll("[data-rew]").forEach(b => b.addEventListener("click", () => {
    const s = f.trail.find(t => t.id === +b.dataset.rew);
    rewindTo(+b.dataset.rew, !!(s && s.auto));
  }));
  const adj = $("adjDetails");
  if (adj) { adj.open = !!state.adjOpen; adj.addEventListener("toggle", () => { state.adjOpen = adj.open; }); wireAdjust(x); }
  if (!node) return;
  on("aYes", () => answerQ(true));
  on("aNo", () => answerQ(false));
  on("aOk", answerDo);
  on("aRoll", () => { const faces = node.faces || [1, 2, 3, 4, 5, 6]; const v = faces[Math.floor(Math.random() * faces.length)]; toast(`주사위: ${v}`); answerDice(v); });
  $("flowMain").querySelectorAll("[data-face]").forEach(b => b.addEventListener("click", () => answerDice(node.faces ? b.dataset.face : +b.dataset.face)));
  const numEl = $("aNum");
  if (numEl) {
    let v = +numEl.dataset.v;
    const lo = numBound(node, "min", x, 0), hi = numBound(node, "max", x, 20);
    const inp = $("aNumIn");
    const v0 = v, prev = () => { if (typeof chgPrevNum === "function") chgPrevNum(v); };
    const draw = () => { renderStepper(numEl, v, lo, hi, (nv) => { v = nv; draw(); prev(); }); if (inp && +inp.value !== v) inp.value = v; };
    draw();
    if (inp) inp.addEventListener("input", () => { const t = Math.round(+inp.value); if (inp.value !== "" && Number.isFinite(t)) { v = Math.max(lo, Math.min(hi, t)); renderStepper(numEl, v, lo, hi, (nv) => { v = nv; draw(); prev(); }); prev(); } });
    if (v0 !== v) prev();
    on("aNumOk", () => answerNum(v));
  }
  on("aD6", () => { $("aD6r").textContent = `결과 ${1 + Math.floor(Math.random() * 6)}`; });
  if (node.t === "pick") {
    const opts = node.options(x);
    $("flowMain").querySelectorAll(".opts .opt[data-i]").forEach(b => b.addEventListener("click", () => answerPick(opts[+b.dataset.i])));
  }
  if (node.t === "bots") {
    $("flowMain").querySelectorAll(".opts.multi .opt").forEach(b => b.addEventListener("click", () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"))));
    on("aBotsOk", () => answerBots([...$("flowMain").querySelectorAll(".opts.multi .opt[aria-pressed='true']")].map(b => b.dataset.n)));
  }
  if (node.t === "pickBot") {
    $("flowMain").querySelectorAll(".opts .opt[data-n]").forEach(b => b.addEventListener("click", () => answerPickBot(b.dataset.n)));
    on("aNone", () => answerPickBot(null));
  }
  if (node.t === "botNums") {
    const map = {};
    $("flowMain").querySelectorAll(".bnums .seg").forEach(seg => {
      map[seg.dataset.n] = +(seg.dataset.d || 0);
      seg.querySelectorAll("button").forEach(btn => btn.addEventListener("click", () => {
        map[seg.dataset.n] = +btn.dataset.c;
        seg.querySelectorAll("button").forEach(o => o.setAttribute("aria-checked", String(o === btn)));
      }));
    });
    on("aBNOk", () => answerBotNums(map));
  }
  if (node.t === "target") tgtWire(node, x);
  if (node.t === "effects") effectsWire(node, x);
  if (node.t === "botFlags") {
    const pmap = {}; x.bots.forEach(b => { pmap[b.nation] = b; });
    $("flowMain").querySelectorAll(".bnums .flag").forEach(btn => btn.addEventListener("click", () => {
      const on2 = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(on2)); btn.classList.toggle("on", on2);
    }));
    on("aBFOk", () => {
      const changes = [];
      $("flowMain").querySelectorAll(".bnums .flag").forEach(btn => {
        const v = btn.getAttribute("aria-pressed") === "true";
        const b = pmap[btn.dataset.n];
        if (!!b[btn.dataset.k] !== v) changes.push({ who: btn.dataset.n, k: btn.dataset.k, v });
      });
      answerBotFlags(changes);
    });
  }
}
$("flowBar").addEventListener("click", () => {
  const f = F(); if (!f) return;
  f.collapsed = !f.collapsed; persist(); renderFlow();
});

/* ---------- 게임 메뉴 ---------- */
$("gRoundEnd").addEventListener("click", () => {
  const g = state.game;
  const players = g.humanPlayersNum + g.botPlayers.length;
  const passed = g.passedHumansNum + g.botPlayers.filter(b => b.passedRound).length;
  const go2 = () => startFlow("round", null, "round", `${AGE_KO[g.age - 1]} ${g.round}라운드 종료`);
  const hn = hnamesOf(g);
  const label = id => id.startsWith("bot:") ? `${natName(g.botPlayers.find(b => botId(b.nation) === id) || { nation: id.slice(4) })}봇` : hn[+id.slice(6)];
  const left = g.lastTurn ? finalQueue(g).map(q => `${label(q.id)}(${q.kind === "free" ? "행동 1번" : "이벤트 차례"})`) : [];
  if (passed < players) confirmSheet(g.lastTurn ? "마지막 차례가 남은 플레이어가 있습니다" : "아직 패스하지 않은 플레이어가 있습니다", `<p>패스 ${passed}/${players}.${left.length ? ` 남은 차례: ${esc(left.join(", "))}.` : ""} 그래도 라운드 종료 절차를 시작할까요?</p>`, "시작", go2);
  else go2();
});
$("gUndo").addEventListener("click", () => {
  if (!gameHistory.length) return;
  const h = gameHistory[gameHistory.length - 1];
  confirmSheet("마지막 적용을 되돌릴까요?", `<p>“${esc(h.label)}” 적용 이전 상태로 돌아갑니다.</p>`, "되돌리기", () => {
    gameHistory.pop(); store.set(HIST_KEY, gameHistory);
    state.game = h.game; persist(); renderGameView(); renderFlow(); toast("되돌렸습니다.");
  });
});
$("gSheet").addEventListener("click", () => go("ready"));
$("gTgt").addEventListener("click", () => openMapTools("tgt", { only: "tgt" }));
$("gExport").addEventListener("click", () => exportSheet());

/* ---------- Boot ---------- */
if (state.game) state.game.botPlayers.forEach(b => ensureBotFields(b));
$("rdPlay").addEventListener("click", () => go("game"));
show("home");

/* ---------- 시나리오 전용 봇 규칙 패널 ---------- */
function scRulesHTML(g, open) {
  const list = scRules(g);
  if (!list.length) return "";
  const autoN = list.filter(r => r.a).length;
  return `<details class="scr" ${open ? "open" : ""}>
    <summary><span class="scr-t">시나리오 전용 봇 규칙</span><span class="scr-m">${esc(scCode(g))} · ${list.length}개${autoN ? ` · 앱 반영 ${autoN}` : ""}</span></summary>
    <ul class="scr-list">${list.map(r => `<li><div class="scr-h"><span class="scr-w">${esc(r.w)}</span>${r.a ? `<span class="scr-a">앱: ${esc(r.a)}</span>` : ""}</div><p>${esc(r.t)}</p><small>${esc(r.p)}</small></li>`).join("")}</ul>
  </details>`;
}

/* ---------- 봇 교체 (시나리오 규칙 · 선택 규칙 8) ---------- */
function replaceBotSheet(nation, o = {}) {
  const g = state.game;
  if (F()) { toast("진행 중인 행동을 먼저 마치세요."); return; }
  const old = g.botPlayers.find(b => b.nation === nation);
  if (!old) return;
  /* 시나리오 지시가 없으면 1인&봇 규칙서 6쪽 '봇 국가 교체하기': 평소 준비(봇 파워 9), 군대에 유닛 3개 */
  const scCfg = SC_REPLACE[scCode(g)];
  const cfg = scCfg || { bp: "base", to: {} };
  const used = new Set([...g.botPlayers.map(b => b.nation), ...((g.kr && g.kr.humanNations) || []).filter(Boolean)]);
  const sugg = (cfg.to[nation] || cfg.to["*"] || []).filter(n => NATIONS[n] && !used.has(n));
  const rest = Object.keys(NATIONS).filter(n => !used.has(n) && !sugg.includes(n)).sort((a, b) => (NAME_KO[a] || a).localeCompare(NAME_KO[b] || b, "ko"));
  const d = DIFF_BY[old.difficulty] || DIFF_BY.Normal;
  /* (v83) 선택 규칙 8로 교체: 라운드 종료 흐름에서 열거나, 이 규칙을 쓰는 1인 게임에서 직접 열 때 */
  const r8Avail = !!o.rule8 || opt8On(g), rule8 = o.rule8 !== undefined ? !!o.rule8 : opt8On(g);
  const r8Age = o.age || g.age, r8Pres = opt8Pres(r8Age), oldPres = (g.pres || {})[botId(nation)] || 0;
  const presets = [["base", "기본 준비", 9], ["keep", "기존 유지", old.bpLeft], ["rule8", "선택 규칙 8", d.income + r8Age]];
  if (typeof cfg.bp === "number") presets.push(["fixed", "시나리오", cfg.bp]);
  let preset = rule8 ? "rule8" : typeof cfg.bp === "number" ? "fixed" : cfg.bp;
  let bp = presets.find(p => p[0] === preset)[2];
  let army = rule8 ? false : !!cfg.army;
  const oldName = natName(old) + "봇";
  const oldId = botId(nation);
  const xg = { botName: n => { const bb = g.botPlayers.find(o => o.nation === n); return bb ? natName(bb) + "봇" : (NAME_KO[n] || n); }, humans: humanNames(g) };
  const lost = [...warsOf(g, oldId).map(e => `전쟁 ${roleName(xg, e)}`), ...trucesOf(g, oldId).map(e => `휴전 ${roleName(xg, e)}`)];
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${esc(oldName)} 교체</h2>
      <p class="small muted">${scCfg && scCheckHint(g) ? `${esc(scCheckHint(g))}의 규칙` : "1인&봇 규칙서 6쪽 ‘봇 국가 교체하기’(완전 합병 등) 또는 선택 규칙 8(시나리오 3 책자 1쪽)"}에 따라 이 봇을 새 봇으로 바꿉니다. 차례 순서 자리는 그대로 이어받습니다. 새 봇은 이전 봇의 위신·발상·완료한 목표를 이어받습니다.</p>
      ${r8Avail ? `<div class="field"><span class="label" id="rpRuleLbl">교체 규칙</span><div class="seg" role="radiogroup" aria-labelledby="rpRuleLbl" id="rpRule">${[[true, "선택 규칙 8 (추월)"], [false, "일반 교체"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${rule8 === v}" data-v="${v}">${l}</button>`).join("")}</div></div>` : ""}
      <label class="field" for="rpNation"><span class="label">새 봇 국가</span>
        <select class="input" id="rpNation">${sugg.length ? `<optgroup label="시나리오 후보">${sugg.map(n => `<option value="${esc(n)}">${esc(NAME_KO[n] || n)}</option>`).join("")}</optgroup>` : ""}<optgroup label="${sugg.length ? "그 밖의 국가" : "국가"}">${rest.map(n => `<option value="${esc(n)}">${esc(NAME_KO[n] || n)}</option>`).join("")}</optgroup></select></label>
      <label class="field" for="rpColor"><span class="label">색(플레이어 토큰 세트)</span>
        <select class="input" id="rpColor">${Object.keys(COLOR_KO).map(c => `<option value="${c}">${COLOR_KO[c]}${seatColorUser(g, c, oldId) ? ` · ${esc(seatColorUser(g, c, oldId))} 사용 중` : ""}</option>`).join("")}</select></label>
      <div class="field"><span class="label" id="rpBpLbl">시작 가용 봇 파워</span>
        <div class="seg" role="radiogroup" aria-labelledby="rpBpLbl" id="rpPreset"></div>
        <div class="stepper" id="rpBp" aria-labelledby="rpBpLbl" style="margin-top:8px"></div>
        <p class="small muted" id="rpBpNote"></p></div>
      <div class="field"><span class="label" id="rpArmyLbl">인력 배치</span>
        <div class="seg" role="radiogroup" aria-labelledby="rpArmyLbl" id="rpArmy"></div>
        <p class="small muted" id="rpArmyNote"></p></div>
      <div class="rulebox"><b>앱이 바꾸는 것</b><ul>
        <li>국가·색·국교·봇 덱(${esc(AGE_KO[g.age - 1])} 기준)을 새 국가로 바꿉니다. 영향력은 새 국가 기본값, 추기경·개척자·식민지 영유권은 0으로 시작합니다.</li>
        <li>발상(행정 ${old.adminIdeas}·외교 ${old.diploIdeas}·군사 ${old.milIdeas}${old.QFTNW ? ", 신대륙 탐험" : ""})과 난이도는 이어받습니다.${rule8 ? "" : " 위신 기록은 새 봇으로 옮기지 않습니다."}</li>
        <li>${lost.length ? `${esc(oldName)}의 기록 ${esc(lost.join(", "))}을(를) 지웁니다.` : "지울 전쟁·휴전 기록이 없습니다."} 새 봇 국가가 이미 플레이어 국가와 전쟁 중이면 교체 뒤 상태판에서 다시 추가하세요.</li>
        ${g.emperor === nation || g.papalController === nation ? `<li>${esc(oldName)}이 맡던 ${[g.emperor === nation ? "황제" : "", g.papalController === nation ? "교황청 통제자" : ""].filter(Boolean).join("·")}는 비플레이어 국가로 바꿉니다. 실제 상황에 맞게 상태판에서 고치세요.</li>` : ""}
        <li>추가 봇 파워 수입은 0으로 시작합니다. 교황 통제자 보너스 등은 세부 상태에서 조정하세요.</li>
        ${rule8 ? `<li><b>선택 규칙 8 위신:</b> 인간 플레이어가 위신 ${r8Pres}(= (5 − ${r8Age}) × 2)을 얻고, 새 봇은 ${esc(oldName)}의 위신 ${oldPres}보다 10 많은 ${oldPres + 10}으로 시작합니다.</li>` : ""}
      </ul></div>
      ${rule8 ? `<div class="rulebox"><b>보드에서 직접 할 일 (선택 규칙 8)</b><ul>
        <li>${esc(oldName)}의 도시는 보드에 그대로 두고(합병된 것 제외), 이제부터 NPR 소유로 취급합니다.</li>
        <li>새 봇은 ${r8Age <= 2 ? "1444 준비 카드" : "시나리오가 1618 면을 쓰면 1618 준비 카드, 아니면 1444 준비 카드"}대로 놓습니다. 다른 플레이어 국가가 소유했거나 종속국인 지방에는 놓지 않고, 플레이어 국가가 점령한 지방에는 점령국 도시 아래에 놓습니다.</li>
        <li>새 봇 국가가 역동적 NPR이었다면 그 국가의 역동적 NPR 토큰을 모두 새 봇 도시로 바꿉니다(크기 맞춤).</li>
        <li>새 봇 국가와 플레이어 국가 사이의 동맹을 모두 없앱니다. 이미 전쟁 중이면 전쟁은 계속됩니다.</li>
        <li>봇 항구에 인접한 비적대 해상 구역마다 함선 1척을 놓습니다.</li>
        <li>앞으로의 이벤트 중 ${esc(oldName)} 관련 카드를 새 봇 카드로 바꿉니다(예: 오스트리아봇 → 모스크바봇이면 101-2 → 105-2, 201-1 → 205-1).</li>
      </ul></div>` : ""}`);
    if ($("rpRule")) $("rpRule").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { const v = b.dataset.v === "true"; if (v === rule8) return; closeSheet(); replaceBotSheet(nation, { ...o, rule8: v }); }));
    const paint = () => {
      const pr = $("rpPreset");
      pr.innerHTML = presets.map(([k, l, v]) => `<button type="button" role="radio" aria-checked="${preset === k}" data-k="${k}">${esc(l)} · ${v}</button>`).join("");
      pr.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { preset = b.dataset.k; bp = presets.find(p => p[0] === preset)[2]; paint(); }));
      renderStepper($("rpBp"), bp, 0, 30, v => { bp = v; preset = (presets.find(p => p[2] === v) || ["custom"])[0]; paint(); });
      $("rpBpNote").textContent = { base: "1인&봇 규칙서 6쪽: 그 밖의 사항은 평소대로 준비합니다(봇 파워 기본 9, 1쪽).", keep: `${oldName}의 가용 봇 파워를 그대로 씁니다.`, rule8: `선택 규칙 8: 난이도(${d.ko}) 수입 ${d.income} + 현재 시대 ${g.age}.`, fixed: "시나리오 책자에 적힌 값입니다.", custom: "직접 정한 값입니다." }[preset] || "";
      const ar = $("rpArmy");
      ar.innerHTML = [[false, "인력 관리처에 남김"], [true, "모두 군대에 배치"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${army === v}" data-v="${v}">${l}</button>`).join("");
      ar.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { army = b.dataset.v === "true"; paint(); }));
      $("rpArmyNote").textContent = army ? "인력을 모두 군대에 놓아 인력 관리처가 비었습니다(시나리오 지시)." : preset === "rule8" ? "선택 규칙 8: 새 봇 인력의 절반(올림)은 군대에, 나머지는 인력 관리처에 놓습니다." : "1인&봇 규칙서 6쪽: 봇 군대에 유닛 3개를 놓고 나머지는 인력 관리처에 둡니다. NPR이 소유한 모든 지방에 봇 도시를 놓습니다.";
    };
    paint();
    /* 색: 새 국가 기본색이 다른 자리에서 쓰이지 않으면 그 색, 아니면 탈락한 봇의 색 (사용 가능한 토큰 세트) */
    let colorTouched = false;
    const defColor = n => NATIONS[n] && !seatColorUser(g, NATIONS[n].color, oldId) ? NATIONS[n].color : old.color;
    $("rpColor").value = defColor($("rpNation").value);
    $("rpColor").addEventListener("change", () => { colorTouched = true; });
    $("rpNation").addEventListener("change", () => { if (!colorTouched) $("rpColor").value = defColor($("rpNation").value); });
    sheetActions(inner, [
      { label: "취소", onClick: closeSheet },
      { label: "교체", primary: true, onClick: () => {
        const to = $("rpNation").value, color = $("rpColor").value;
        if (!to) return;
        closeSheet();
        pushHistory(`${oldName} → ${NAME_KO[to] || to}봇 교체${rule8 ? " (선택 규칙 8)" : ""}`);
        replaceBot(state.game, nation, to, bp, army, color);
        if (rule8) {
          const gg = state.game; gg.pres = gg.pres || {};
          gg.pres[botId(to)] = oldPres + 10;
          if (r8Pres) gg.pres["human:0"] = (gg.pres["human:0"] || 0) + r8Pres;
        }
        persist(); renderGameView();
        toast(`${oldName}을(를) ${NAME_KO[to] || to}봇으로 바꿨습니다.${rule8 ? ` 인간 플레이어 위신 +${r8Pres}, 새 봇 위신 ${oldPres + 10}.` : ""} 새 준비 카드대로 지도를 맞추세요.`, rule8 ? 7000 : undefined);
      } }
    ]);
  });
}
function replaceBot(g, from, to, bp, army, color) {
  const idx = g.botPlayers.findIndex(b => b.nation === from);
  const old = g.botPlayers[idx];
  const nb = buildBot({ nation: to, bpLeft: bp, cardinals: 0 }, g.age, old.difficulty, { inactivePapalCuria: !!g.inactivePapalCuria });
  ["adminIdeas", "diploIdeas", "milIdeas", "QFTNW"].forEach(k => { nb[k] = old[k]; });
  nb.availableManpower = !army;
  if (color && COLOR_KO[color]) nb.color = color;
  if (old.fixedDifficulty) nb.fixedDifficulty = true;
  g.botPlayers[idx] = nb;
  const oldId = botId(from);
  g.wars = (g.wars || []).filter(w => w[0] !== oldId && w[1] !== oldId);
  g.truces = (g.truces || []).filter(t => t.v[0] !== oldId && t.v[1] !== oldId);
  if (g.emperor === from) g.emperor = "NPR";
  if (g.papalController === from) g.papalController = "NPR";
  /* v76: 탈락한 봇의 추기경은 교황청에서 치운다(1인&봇 규칙서 6쪽: 탈락한 봇의 토큰을 전부 제거) */
  if (g.curia) { const c = cuNorm(g.curia); if (c.rome === oldId) c.rome = ""; const rest = c.s.filter(v => v && v !== oldId); c.s = [...rest, ...Array(CU_SLOTS - rest.length).fill("")]; g.curia = c; }
  if (g.lastPlayedBotNation === from) g.lastPlayedBotNation = to;
  g.kr = g.kr || {};
  if (Array.isArray(g.kr.order)) g.kr.order = g.kr.order.map(r => r === oldId ? botId(to) : r);
  (g.kr.replaced = g.kr.replaced || []).push({ age: g.age, round: g.round, from, to });
  syncWarFlags(g);
  if (g.curia) curiaSync(g);
  /* v77: 보드 상태의 봇 군대 — 탈락한 봇의 군대는 치우고, 새 봇은 군대에 유닛 3개(시나리오 지시면 인력 전부)로 시작 (1인&봇 규칙서 6쪽) */
  try { if (typeof bHasData === "function" && bHasData() && g === state.game) { const oldR = natRealm(from), newR = natRealm(to); delete bx().army[oldR]; setBotArmy(newR, { n: army ? mpCalc(to).m : Math.min(3, mpCalc(to).m), r: "" }); } } catch (e) { console.warn("army replace", e); }
}

/* (v84) 자리(seat)의 국가·색 바꾸기 — 참고 앱처럼 게임 중에 국가를 바꾼다(국가 수는 그대로).
   봇: 새 국가의 봇 덱(이번 시대 제외 카드)으로 바꾸되, 이번 시대에 이미 쓴 카드는 버린 채로 둔다.
   봇 파워·발상·난이도·전쟁·휴전·위신·추기경·차례 순서는 이 자리에 그대로 이어진다. */
const seatColor = (g, id) => { if (id.startsWith("bot:")) { const b = g.botPlayers.find(o => botId(o.nation) === id); return b ? b.color : ""; }
  const i = +id.slice(6), kr = g.kr || {}; if ((kr.humanColors || [])[i]) return kr.humanColors[i]; const n = (kr.humanNations || [])[i]; return n && NATIONS[n] ? NATIONS[n].color : "euwhite"; };
const seatIds = g => [...g.botPlayers.map(b => botId(b.nation)), ...Array.from({ length: g.humanPlayersNum || 0 }, (_, i) => "human:" + i)];
const seatName = (g, id) => id.startsWith("bot:") ? (() => { const b = g.botPlayers.find(o => botId(o.nation) === id); return b ? natName(b) + "봇" : id; })() : (humanNames(g)[+id.slice(6)] || "인간 플레이어");
/* 이 색을 쓰는 다른 자리 이름 (없으면 "") */
const seatColorUser = (g, color, exceptId) => { const id = seatIds(g).find(s => s !== exceptId && seatColor(g, s) === color); return id ? seatName(g, id) : ""; };
function swapBotSeat(g, from, to, color, keepRoles) {
  const idx = g.botPlayers.findIndex(b => b.nation === from);
  if (idx < 0 || !NATIONS[to]) return;
  const old = g.botPlayers[idx], n = NATIONS[to], oldId = botId(from), newId = botId(to);
  /* 1) 이 자리를 가리키는 모든 기록(전쟁·휴전·위신·추기경·차례 순서·마지막 차례 상태 등)의 id를 새 국가로 */
  const others = g.botPlayers; g.botPlayers = null;
  const re = JSON.parse(JSON.stringify(g).split(JSON.stringify(oldId)).join(JSON.stringify(newId)));
  Object.keys(g).forEach(k => delete g[k]); Object.assign(g, re); g.botPlayers = others;
  /* 2) 봇: 새 국가의 덱(이번 시대 제외 카드), 국교·영향력·색 */
  const excluded = n.deck[g.age - 1] || [], allowed = [];
  for (let k = 1; k <= 24; k++) if (!excluded.includes(k)) allowed.push(k);
  const usedCards = ((old.deck && old.deck.discardedCards) || []).filter(c => allowed.includes(c));
  const nb = { ...old, nation: to, religion: n.religion, influence: n.influence, excludedCards: excluded.slice(),
    deck: { ...(old.deck || {}), deck: shuffle(allowed.filter(c => !usedCards.includes(c))), discardedCards: usedCards } };
  delete nb.label;
  nb.color = color && COLOR_KO[color] ? color : old.color;
  if (!canHaveCardinals(n.religion)) nb.cardinals = 0;
  g.botPlayers[idx] = nb;
  /* 3) 황제·교황청 통제자 자리 */
  g.kr = g.kr || {};
  const lbl = (k, held) => { if (!held) return; g.kr[k] = keepRoles ? String(g.kr[k] || "").split(NAME_KO[from] || from).join(NAME_KO[to] || to) : roleText("NPR", []); };
  lbl("emperorLabel", g.emperor === from); lbl("papalLabel", g.papalController === from);
  if (g.emperor === from) g.emperor = keepRoles ? to : "NPR";
  if (g.papalController === from) g.papalController = keepRoles ? to : "NPR";
  /* 교황청 통제자는 로마 추기경 칸이 정한다: 넘겨주지 않으면 로마 칸을 비플레이어 국가로 */
  if (!keepRoles && g.curia && cuNorm(g.curia).rome === newId) { const c = cuNorm(g.curia); c.rome = ""; g.curia = c; }
  if (g.lastPlayedBotNation === from) g.lastPlayedBotNation = to;
  (g.kr.replaced = g.kr.replaced || []).push({ age: g.age, round: g.round, from, to, swap: true });
  syncWarFlags(g);
  if (g.curia) curiaSync(g);
  /* 교황청 통제자는 추기경 트랙이 다시 정할 수 있으니 이름표도 그 결과에 맞춘다 */
  if (g.kr.papalLabel !== undefined) { const pc = g.papalController; const bb = g.botPlayers.find(o => o.nation === pc);
    g.kr.papalLabel = pc === "NPR" ? roleText("NPR", []) : pc === "Human" ? roleText("Human", []) : bb ? `${natName(bb)} · 봇` : g.kr.papalLabel; }
  /* 지도 도구: 봇 군대 기록을 새 국가로 */
  try { if (typeof bHasData === "function" && bHasData() && g === state.game) { const a = bx().army, oR = natRealm(from), nR = natRealm(to); if (a[oR]) { a[nR] = a[oR]; delete a[oR]; } } } catch (e) { console.warn("swap army", e); }
}
function swapHumanSeat(g, i, nation, color) {
  const kr = g.kr = g.kr || {}, oldName = (kr.humans || [])[i];
  ["humans", "humanNations", "humanRel", "humanColors"].forEach(k => { if (!Array.isArray(kr[k])) kr[k] = []; });
  if (nation) { kr.humanNations[i] = nation; kr.humans[i] = NAME_KO[nation] || nation; kr.humanRel[i] = NATIONS[nation] ? NATIONS[nation].religion : (kr.humanRel[i] || ""); }
  if (color && COLOR_KO[color]) kr.humanColors[i] = color;
  if (nation && oldName && kr.humans[i] !== oldName) ["papalLabel", "emperorLabel"].forEach(k => { if (kr[k]) kr[k] = kr[k].split(oldName).join(kr.humans[i]); });
}
function swapSeatSheet(id) {
  const g = state.game;
  if (F()) { toast("진행 중인 행동을 먼저 마치세요."); return; }
  const isBot = id.startsWith("bot:"), from = isBot ? id.slice(4) : ((g.kr || {}).humanNations || [])[+id.slice(6)] || "";
  const name = seatName(g, id), curColor = seatColor(g, id);
  const used = new Set([...g.botPlayers.map(b => b.nation), ...((g.kr && g.kr.humanNations) || []).filter(Boolean)]);
  const opts = Object.keys(NATIONS).filter(n => n === from || !used.has(n)).sort((a, b) => (NAME_KO[a] || a).localeCompare(NAME_KO[b] || b, "ko"));
  const role = isBot ? [g.emperor === from ? "황제" : "", g.papalController === from ? "교황청 통제자" : ""].filter(Boolean) : [];
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${esc(name)} · 국가·색 바꾸기</h2>
      <p class="small muted">이 자리(차례 순서 그대로)의 국가나 색을 바꿉니다. 예: 시나리오의 교황령 자리를 사보이로 바꿔 플레이. 국가 수를 늘리거나 줄이지는 않습니다. 탈락한 봇을 새 봇으로 바꿀 때는 봇 카드의 ‘봇 교체(탈락)’를 쓰세요.</p>
      <label class="field" for="swNation"><span class="label">국가</span>
        <select class="input" id="swNation">${NATIONS[from] ? "" : `<option value="" selected>${esc(name)} (지금)</option>`}${opts.map(n => `<option value="${esc(n)}" ${n === from ? "selected" : ""}>${esc(NAME_KO[n] || n)}${n === from ? " (지금)" : ""}</option>`).join("")}</select></label>
      <label class="field" for="swColor"><span class="label">색(플레이어 토큰 세트)</span>
        <select class="input" id="swColor">${Object.keys(COLOR_KO).map(c => `<option value="${c}" ${c === curColor ? "selected" : ""}>${COLOR_KO[c]}${c === curColor ? " (지금)" : seatColorUser(g, c, id) ? ` · ${esc(seatColorUser(g, c, id))} 사용 중` : ""}</option>`).join("")}</select></label>
      ${role.length ? `<div class="field"><span class="label" id="swRoleLbl">${esc(role.join("·"))} 자리</span>
        <div class="seg" role="radiogroup" aria-labelledby="swRoleLbl" id="swRole"><button type="button" role="radio" aria-checked="true" data-v="false">넘겨주지 않음</button><button type="button" role="radio" aria-checked="false" data-v="true">새 국가가 이어받음</button></div>
        <p class="small muted">보드에서 그 자리를 실제로 누가 차지하는지에 맞춰 고르세요. 넘겨주지 않으면 황제는 비플레이어 국가가 되고, 교황청 통제자는 로마 추기경 칸을 비운 뒤 추기경 트랙대로 다시 정합니다(예: 교황령 → 사보이).</p></div>` : ""}
      <div class="rulebox"><b>앱이 바꾸는 것</b><ul>
        ${isBot ? `<li>봇 덱을 새 국가 기준(${esc(AGE_KO[g.age - 1])} 제외 카드)으로 바꿉니다. 이번 시대에 이미 쓴 카드는 버린 채로 두고 나머지를 섞습니다.</li>
        <li>국교·영향력은 새 국가 기본값으로 바꿉니다. 봇 파워·발상·난이도·초점·개척자·추기경·위신·전쟁·휴전·차례 순서는 이 자리에 그대로 이어집니다.</li>` :
        `<li>인간 플레이어의 국가 이름·국교·색을 바꿉니다. 위신·전쟁·휴전·추기경·차례 순서는 그대로입니다.</li>`}
        <li>보드의 토큰·준비 카드는 직접 맞추세요. 새 국가 전용 이벤트·임무 카드도 직접 바꿉니다.</li>
      </ul></div>`);
    let keepRoles = false;
    if ($("swRole")) $("swRole").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { keepRoles = b.dataset.v === "true"; $("swRole").querySelectorAll("button").forEach(o => o.setAttribute("aria-checked", String(o === b))); }));
    sheetActions(inner, [
      { label: "취소", onClick: closeSheet },
      { label: "바꾸기", primary: true, onClick: () => {
        const to = $("swNation").value || from, color = $("swColor").value;
        if (to === from && color === curColor) { closeSheet(); return; }
        closeSheet();
        const toName = isBot ? (NAME_KO[to] || to) + "봇" : (NAME_KO[to] || to);
        pushHistory(`${name} → ${toName}${color !== curColor ? ` (${COLOR_KO[color]})` : ""}`);
        if (isBot) { if (to !== from) swapBotSeat(state.game, from, to, color, keepRoles); else { const b = state.game.botPlayers.find(o => o.nation === from); b.color = color; } }
        else swapHumanSeat(state.game, +id.slice(6), to !== from ? to : "", color);
        persist(); renderGameView();
        toast(`${name}을(를) ${to !== from ? toName : name}${color !== curColor ? `(${COLOR_KO[color]})` : ""}(으)로 바꿨습니다. 보드 토큰을 맞추세요.`);
      } }
    ]);
  });
}
