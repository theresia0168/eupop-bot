const NAME_KO = {
  "Aragon": "아라곤", "Austria": "오스트리아", "Barbary": "바르바리", "Bavaria": "바이에른", "Bohemia": "보헤미아",
  "Brandenburg": "브란덴부르크", "Burgundy": "부르고뉴", "Castile": "카스티야", "Crimea": "크림 칸국", "Denmark": "덴마크",
  "England": "잉글랜드", "Florence": "피렌체", "France": "프랑스", "Germany": "독일", "Great Britain": "그레이트브리튼",
  "Great Horde": "이흐 칸국", "Horde": "호드", "Hungary": "헝가리", "Italy": "이탈리아", "Kalmar Union": "칼마르",
  "Lithuania": "리투아니아", "Mamluks": "맘루크", "Milan": "밀라노", "Morocco": "모로코", "Muscovy": "모스크바",
  "Naples": "나폴리", "Netherlands": "네덜란드", "Norway": "노르웨이", "Novgorod": "노브고로드", "Ottomans": "오스만",
  "Ottomans 1": "오스만 I", "Ottomans 2": "오스만 II", "Papal States": "교황령", "Persia": "페르시아", "Poland": "폴란드",
  "Portugal": "포르투갈", "Prussia": "프로이센", "Russia": "러시아", "Savoy": "사보이아", "Saxony": "작센",
  "Scotland": "스코틀랜드", "Spain 1": "스페인 I", "Spain 2": "스페인 II", "Sweden": "스웨덴", "Teutonic Order": "튜튼 기사단",
  "Transylvania": "트란실바니아", "Tunis": "튀니스", "Tuscany": "토스카나", "Venice": "베네치아"
};
const COLOR_KO = { euyellow: "노랑", eublue: "파랑", eured: "빨강", euwhite: "하양", eugreen: "초록", eupurple: "보라", eulightblue: "하늘색" };
const COLOR_VAR = { euyellow: "--n-yellow", eublue: "--n-blue", eured: "--n-red", euwhite: "--n-white", eugreen: "--n-green", eupurple: "--n-purple", eulightblue: "--n-lightblue" };
const RELIGION_KO = { "Catholic": "가톨릭", "Counter-reformed": "반종교개혁", "Protestant": "개신교", "Orthodox": "정교회", "Muslim": "이슬람", "Shia": "시아", "Revolutionary": "혁명" };
const HUMAN_ONLY_COLOR = { "합스부르크": "euyellow", "비잔티움": "eupurple", "울름": "eupurple", "쿠즈코/잉카": "euwhite" };
// 1인&봇 규칙서 2쪽 게임 난이도 표
const DIFFS = [
  { v: "Easy", ko: "쉬움", income: 6, focus: 3, warMin: 5, units: 7 },
  { v: "Normal", ko: "보통", income: 7, focus: 2, warMin: 5, units: 9 },
  { v: "Hard", ko: "어려움", income: 8, focus: 2, warMin: 6, units: 9 },
  { v: "Very Hard", ko: "매우 어려움", income: 9, focus: 2, warMin: 7, units: 11 }
];
const DIFF_BY = Object.fromEntries(DIFFS.map(d => [d.v, d]));
const BOOKS = [
  { n: 1, name: "시나리오 1", sub: "기본판" },
  { n: 2, name: "시나리오 2", sub: "기본판" },
  { n: 3, name: "시나리오 3", sub: "기본판" },
  { n: 4, name: "시나리오 4", sub: "운명을 거슬러" }
];
const AGE_KO = ["제1시대", "제2시대", "제3시대", "제4시대"];
const GAME_KEY = "eupop-kr.game";
const THEME_KEY = "eupop-kr.theme";
const VIEW_TITLES = { home: "유로파 봇 컴패니언", scenarios: "시나리오", setup: "봇 설정", custom: "사용자 지정 설정", ready: "봇 준비표", settings: "설정", game: "게임" };

const store = {
  get(k) { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage unavailable */ } }
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sealHTML = (color, size) => `<span class="seal${size ? " " + size : ""}" style="--seal: var(${COLOR_VAR[color] || "--n-white"})" aria-hidden="true"></span>`;
const natName = (p) => p.label || (p.nation ? NAME_KO[p.nation] : "?");
const playerColor = (p) => p.color || (p.nation ? NATIONS[p.nation].color : (HUMAN_ONLY_COLOR[p.label] || "euwhite"));
const shuffle = (a) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const canHaveCardinals = (r) => r === "Catholic" || r === "Counter-reformed";
const emperorBonus = (ia) => (ia === 2 || ia === 3) ? 1 : (ia === 4 || ia === 5) ? 2 : ia === 6 ? 3 : 0;
const todayLabel = () => { const d = new Date(); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };

const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

const state = {
  view: "home",
  stack: [],
  book: 1,
  scenario: null,
  variantIdx: 0,
  players: [],
  difficulty: "Normal",
  game: store.get(GAME_KEY),
  custom: { age: 1, round: 1, humans: 1, bots: [], difficulty: "Normal", papal: "NPR", emperor: "NPR", IA: 3, papalOn: true, hreOn: true, milestonesOn: true }
};

/* ---------- Navigation ---------- */
function show(view) {
  state.view = view;
  document.querySelectorAll(".view[id^='v-']").forEach(s => { s.hidden = s.id !== "v-" + view; });
  $("barTitle").textContent = VIEW_TITLES[view];
  $("backBtn").hidden = view === "home";
  if (view === "home") renderHome();
  if (view === "scenarios") renderScenarios();
  if (view === "setup") renderSetup();
  if (view === "custom") renderCustom();
  if (view === "ready") renderReady();
  if (view === "settings") renderSettings();
  if (view === "game") renderGameView();
  renderFlow();
  window.scrollTo(0, 0);
}
function go(view) {
  if (state.view !== view) state.stack.push(state.view);
  show(view);
}
function back() {
  if (!$("sheet").hidden) { closeSheet(); return; }
  show(state.stack.pop() || "home");
}
$("backBtn").addEventListener("click", back);
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-go]");
  if (!t) return;
  const v = t.getAttribute("data-go");
  if (v === "scenarios" && state.view === "ready") state.stack = ["home"];
  go(v);
});

/* ---------- Toast & sheet ---------- */
let toastTimer;
function toast(msg, ms) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2800);
}
function openSheet(build) {
  const inner = $("sheetInner");
  inner.innerHTML = '<div class="sheet-grip" aria-hidden="true"></div>';
  build(inner);
  $("scrim").hidden = false;
  $("sheet").hidden = false;
  $("sheet").scrollTop = 0;
  const first = inner.querySelector("[autofocus]") || inner.querySelector("button, textarea, input");
  if (first) first.focus({ preventScroll: true });
}
function closeSheet() { $("sheet").hidden = true; $("scrim").hidden = true; }
$("scrim").addEventListener("click", closeSheet);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
function sheetActions(parent, actions) {
  const row = document.createElement("div");
  row.className = "sheet-actions" + (actions.length === 1 ? " single" : "");
  actions.forEach(a => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (a.primary ? "btn-primary" : "") + (a.danger ? " btn-danger" : "");
    b.textContent = a.label;
    b.addEventListener("click", a.onClick);
    row.appendChild(b);
  });
  parent.appendChild(row);
}
function confirmSheet(title, bodyHTML, okLabel, onOk, danger) {
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${esc(title)}</h2><div class="small">${bodyHTML}</div>`);
    sheetActions(inner, [
      { label: "취소", onClick: closeSheet },
      { label: okLabel, primary: !danger, danger: !!danger, onClick: () => { closeSheet(); onOk(); } }
    ]);
  });
}

/* ---------- Difficulty picker (shared) ---------- */
function renderDiff(container, value, onChange) {
  const d = DIFF_BY[value];
  container.innerHTML = `
    <div class="diff" role="radiogroup" aria-label="봇 난이도">
      ${DIFFS.map(x => `<button type="button" class="diff-opt" role="radio" aria-checked="${x.v === value}" data-v="${x.v}"><span>${x.ko}</span><span class="diff-num">라운드 +${x.income}</span></button>`).join("")}
    </div>
    <dl class="facts">
      <div><dt>4페이즈 획득 봇 파워</dt><dd>${d.income}</dd></div>
      <div><dt>초점 목표 달성 비용</dt><dd>${d.focus}</dd></div>
      <div><dt>전쟁 선포를 받을 때 최저 봇 파워</dt><dd>${d.warMin}</dd></div>
      <div><dt>방어·군사 행동 징병 유닛</dt><dd>${d.units}</dd></div>
    </dl>
    <p class="facts-src">1인&amp;봇 규칙서 2쪽 게임 난이도 표. 봇 게임이 처음이라면 쉬움을 권합니다.</p>`;
  container.querySelectorAll(".diff-opt").forEach(b => b.addEventListener("click", () => onChange(b.dataset.v)));
}

/* ---------- Stepper (shared) ---------- */
function renderStepper(container, value, min, max, onChange, disabled) {
  container.innerHTML = `<button type="button" aria-label="줄이기" ${disabled || value <= min ? "disabled" : ""}>−</button><output class="mono" aria-live="polite">${value}</output><button type="button" aria-label="늘리기" ${disabled || value >= max ? "disabled" : ""}>+</button>`;
  const [dec, , inc] = container.children;
  dec.addEventListener("click", () => onChange(Math.max(min, value - 1)));
  inc.addEventListener("click", () => onChange(Math.min(max, value + 1)));
}

/* ---------- Home ---------- */
function gameScenarioLine(g) {
  if (g.kr && g.kr.scenario) return `${g.kr.scenario} ${g.kr.title} · ${g.kr.variant}`;
  if (g.kr && g.kr.custom) return "사용자 지정 설정";
  return "불러온 게임";
}
function renderHome() {
  const g = state.game;
  const slot = $("savedSlot");
  if (!g) {
    slot.innerHTML = `<div class="empty">저장된 게임이 없습니다. <b>새 게임</b>에서 시나리오를 고르면 봇 설정이 이 브라우저에 저장됩니다.</div>`;
  } else {
    slot.innerHTML = `
      <div class="saved">
        <span class="label">진행 중인 게임</span>
        <div>
          <p class="saved-name">${esc(g.name)}</p>
          <p class="saved-meta">${esc(gameScenarioLine(g))} · ${AGE_KO[g.age - 1]} ${g.round}라운드</p>
        </div>
        <div class="seal-row">${g.botPlayers.map(b => `<span class="chip">${sealHTML(b.color, "sm")}${esc(natName(b))}</span>`).join("")}</div>
        <div class="btn-row">
          <button class="btn btn-primary" type="button" id="resumeBtn">게임 이어하기</button>
          <button class="btn" type="button" id="sheetBtn">봇 준비표</button>
        </div>
      </div>`;
    $("resumeBtn").addEventListener("click", () => go("game"));
    $("sheetBtn").addEventListener("click", () => go("ready"));
  }
  $("exportBtn").disabled = !g;
}

/* ---------- Scenarios ---------- */
function renderScenarios() {
  const tabs = $("bookTabs");
  tabs.innerHTML = BOOKS.map(b => `<button class="tab" type="button" role="tab" aria-selected="${b.n === state.book}" data-book="${b.n}"><span class="tab-num">${b.n}</span><span>${b.sub}</span></button>`).join("");
  tabs.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => { state.book = +t.dataset.book; renderScenarios(); }));
  const book = BOOKS[state.book - 1];
  const list = SCENARIOS.filter(s => s.book === state.book);
  $("bookTitle").textContent = book.n === 4 ? "시나리오 4 · 운명을 거슬러" : book.name;
  $("bookCount").textContent = `시나리오 ${list.length}개`;
  $("scList").innerHTML = list.map(s => `
    <li><button class="sc" type="button" data-code="${s.code}">
      <span class="sc-code">${s.code}</span>
      <span class="sc-body"><span class="sc-title">${esc(s.title)}</span><span class="sc-meta">${esc(s.players)} · ${s.period} · ${esc(s.rounds)}라운드</span></span>
      <span class="sc-var">${s.variants.length > 1 ? "변형 " + s.variants.length : "단일"}</span>
      ${CHEVRON}
    </button></li>`).join("");
  $("scList").querySelectorAll(".sc").forEach(b => b.addEventListener("click", () => openScenario(SCENARIOS.find(s => s.code === b.dataset.code))));
}
function isSolo(sc) { return sc.players === "1인" || sc.players === "솔로"; }
function selectVariant(i) {
  state.variantIdx = i;
  const sc = state.scenario;
  const v = sc.variants[i];
  state.players = v.setup.players.map(p => ({ ...p, isBot: !!p.canOnlyBeBot || (isSolo(sc) && !p.canOnlyBeHuman) }));
}
function variantSheet(sc, current, onPick) {
  let chosen = current;
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${sc.code} 변형 선택</h2><p class="small muted">${esc(sc.title)} · 시나리오 변형을 고르세요.</p>`);
    const list = document.createElement("div");
    list.className = "radio-list";
    list.setAttribute("role", "radiogroup");
    list.innerHTML = sc.variants.map((v, i) => `
      <button type="button" class="radio" role="radio" aria-checked="${i === chosen}" data-i="${i}">
        <span class="dot" aria-hidden="true"></span>
        <span class="radio-title">${esc(v.label)}</span>
        <span class="radio-sub">${v.setup.players.map(p => `<span class="who">${sealHTML(playerColor(p), "sm")}${esc(natName(p))}</span>`).join("")}${v.note ? `<span class="pill brass">${esc(v.note)}</span>` : ""}</span>
      </button>`).join("");
    inner.appendChild(list);
    list.querySelectorAll(".radio").forEach(r => r.addEventListener("click", () => {
      chosen = +r.dataset.i;
      list.querySelectorAll(".radio").forEach(x => x.setAttribute("aria-checked", String(+x.dataset.i === chosen)));
    }));
    sheetActions(inner, [
      { label: "취소", onClick: closeSheet },
      { label: "이 변형으로 설정", primary: true, onClick: () => { closeSheet(); onPick(chosen); } }
    ]);
  });
}
function openScenario(sc) {
  state.scenario = sc;
  if (sc.variants.length === 1) { selectVariant(0); prepSetup(); go("setup"); return; }
  variantSheet(sc, 0, (i) => { selectVariant(i); prepSetup(); go("setup"); });
}
function prepSetup() {
  $("suName").value = `${state.scenario.code} ${state.scenario.title} (${todayLabel()})`;
  $("suName").removeAttribute("aria-invalid");
  $("suNameErr").hidden = true;
}

/* ---------- Setup ---------- */
function roleText(role, players) {
  if (role === "NPR") return "비플레이어 국가";
  if (role === "Human") return "인간 플레이어";
  const p = players.find(x => x.nation === role);
  if (!p) return NAME_KO[role] || role;
  return `${natName(p)} · ${p.isBot ? "봇" : "인간 플레이어"}`;
}
function renderSetup() {
  const sc = state.scenario;
  if (!sc) { show("scenarios"); return; }
  const v = sc.variants[state.variantIdx];
  const st = v.setup;
  $("suCode").textContent = `${sc.code} · ${BOOKS[sc.book - 1].name}`;
  $("suTitle").textContent = sc.title;
  $("suMeta").textContent = `${sc.period} · ${sc.ages} · ${sc.rounds}라운드`;
  const chip = $("suVariant");
  chip.innerHTML = `<span>${esc(v.label)}</span>${sc.variants.length > 1 ? '<span class="swap">변형 바꾸기</span>' : ""}`;
  chip.disabled = sc.variants.length < 2;
  chip.onclick = () => variantSheet(sc, state.variantIdx, (i) => { selectVariant(i); renderSetup(); });

  renderDiff($("suDiff"), state.difficulty, (val) => { state.difficulty = val; renderSetup(); });

  const bots = state.players.filter(p => p.isBot).length;
  const humans = state.players.length - bots;
  $("suTally").innerHTML = `<span class="key"><i class="k-human"></i>인간 플레이어 <b>${humans}</b></span><span class="key"><i class="k-bot"></i>봇 <b>${bots}</b></span>${v.note ? `<span class="pill brass">${esc(v.note)}</span>` : ""}`;

  const papalOn = !st.inactivePapalCuria, hreOn = !st.inactiveHRE;
  $("suNations").innerHTML = state.players.map((p, i) => {
    const locked = p.canOnlyBeBot || p.canOnlyBeHuman;
    const stateTxt = p.isBot ? (p.canOnlyBeBot ? "봇 고정" : "봇") : (p.canOnlyBeHuman ? "인간 고정" : "인간 플레이어");
    const subs = [];
    if (p.label && p.nation) subs.push(`${NAME_KO[p.nation]}봇 덱`);
    const roles = [];
    if (papalOn && st.papalController === p.nation) roles.push("교황청 통제자");
    if (hreOn && st.emperor === p.nation) roles.push("황제");
    return `<button type="button" class="nat ${p.isBot ? "is-bot" : "is-human"}" data-i="${i}" aria-pressed="${p.isBot}" ${locked ? 'aria-disabled="true"' : ""}>
      ${sealHTML(playerColor(p), "lg")}
      <span class="nat-name">${esc(natName(p))}</span>
      <span class="nat-sub"><span class="nat-state">${stateTxt}</span>${subs.length ? " · " + subs.join(" · ") : ""}${roles.length ? `<span class="nat-roles">${roles.join(" · ")}</span>` : ""}</span>
    </button>`;
  }).join("");
  $("suNations").querySelectorAll(".nat").forEach(b => b.addEventListener("click", () => {
    const p = state.players[+b.dataset.i];
    if (p.canOnlyBeBot || p.canOnlyBeHuman) { toast(`${natName(p)}은(는) 이 시나리오에서 ${p.canOnlyBeBot ? "봇" : "인간 플레이어"}로 고정입니다.`); return; }
    p.isBot = !p.isBot;
    renderSetup();
  }));

  const fixed = state.players.filter(p => p.isBot && p.difficulty);
  $("suFixedNote").hidden = !fixed.length;
  $("suFixedNote").textContent = fixed.map(p => `${natName(p)}봇은 시나리오 규칙에 따라 항상 ${DIFF_BY[p.difficulty].ko} 난이도를 사용합니다.`).join(" ");
  const pseudo = { kr: { scenario: sc.code, variantKey: v.key }, humanPlayersNum: state.players.filter(p => !p.isBot).length };
  $("suRules").innerHTML = scRulesHTML(pseudo, false);
  $("suRules").hidden = !scRules(pseudo).length;

  const rows = [];
  rows.push(["시작", `${AGE_KO[(st.age || 1) - 1]} ${st.round || 1}라운드`]);
  rows.push(["교황청 통제자", papalOn ? roleText(st.papalController, state.players) : "교황청 사용 안 함"]);
  rows.push(["황제", hreOn ? roleText(st.emperor, state.players) : "신성 로마 제국 사용 안 함"]);
  if (hreOn) rows.push(["제국 권위", String(st.IA !== undefined ? st.IA : 3)]);
  if (st.inactiveMilestones) rows.push(["목표", "사용 안 함"]);
  $("suRoles").innerHTML = rows.map(([k, val]) => `<dt>${k}</dt><dd>${esc(val)}</dd>`).join("");
}
$("setupForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("suName").value.trim();
  if (!name) { $("suName").setAttribute("aria-invalid", "true"); $("suNameErr").hidden = false; $("suName").focus(); return; }
  $("suName").removeAttribute("aria-invalid"); $("suNameErr").hidden = true;
  const bots = state.players.filter(p => p.isBot);
  if (!bots.length) { toast("봇이 최소 1개 있어야 합니다. 국가를 눌러 봇으로 바꾸세요."); return; }
  const sc = state.scenario;
  const body = `<p>${esc(bots.map(natName).join(", "))}을(를) 봇으로 시작합니다.</p>${state.game ? `<p class="muted" style="margin-top:8px">지금 저장된 게임 “${esc(state.game.name)}”은 덮어씁니다. 필요하면 먼저 내보내세요.</p>` : ""}`;
  confirmSheet(`${sc.code} 시나리오를 시작할까요?`, body, "시작", () => startScenario(name));
});

/* ---------- Bot construction (matches the reference app's save format) ---------- */
function buildBot(p, age, difficulty, opts) {
  const n = NATIONS[p.nation];
  const religion = p.religion || n.religion;
  let cardinals = p.cardinals !== undefined ? p.cardinals : (canHaveCardinals(n.religion) && canHaveCardinals(religion) ? 1 : 0);
  if (opts.inactivePapalCuria) cardinals = 0;
  const excluded = (p.deck && p.deck.excluded) || n.deck[age - 1];
  const ids = [];
  for (let i = 1; i <= 24; i++) if (!excluded.includes(i)) ids.push(i);
  const bot = {
    nation: p.nation,
    color: p.color || n.color,
    religion,
    difficulty: p.difficulty || difficulty,
    deck: { deck: shuffle(ids), discardedCards: [] },
    availableManpower: true, enemyInside: false, occupied: false,
    atWar: !!p.atWar, canSiege: false, pickedEvent: false, passedRound: false,
    bpLeft: p.bpLeft !== undefined ? p.bpLeft : 9,
    bpSpent: 0,
    influence: p.influence !== undefined ? p.influence : n.influence,
    cardinals,
    focus: "none",
    focusCubes: 0,
    colonists: p.colonists || 0,
    colonialClaims: p.colonialClaims || 0,
    adminIdeas: p.adminIdeas || 0,
    diploIdeas: p.diploIdeas !== undefined ? p.diploIdeas : (p.QFTNW ? 1 : 0),
    milIdeas: p.milIdeas || 0,
    QFTNW: !!p.QFTNW,
    extraBpIncome: p.extraBpIncome || 0,
    excludedCards: excluded.slice()
  };
  if (p.label) bot.label = p.label;
  if (p.difficulty) bot.fixedDifficulty = true;
  return bot;
}
function saveGame(g) { state.game = g; store.set(GAME_KEY, g); }

function startScenario(name) {
  const sc = state.scenario, v = sc.variants[state.variantIdx], st = v.setup;
  const bots = state.players.filter(p => p.isBot);
  const humans = state.players.filter(p => !p.isBot);
  const age = st.age || 1;
  const opts = { inactiveHRE: !!st.inactiveHRE, inactivePapalCuria: !!st.inactivePapalCuria, inactiveMilestones: !!st.inactiveMilestones };
  const toRole = (r) => (r === "Human" || r === "NPR" || bots.some(b => b.nation === r)) ? r : "Human";
  let papal = toRole(st.papalController), emperor = toRole(st.emperor);
  if (opts.inactivePapalCuria) papal = "NPR";
  if (opts.inactiveHRE) emperor = "NPR";
  const game = {
    name, age, round: st.round || 1,
    papalController: papal, emperor,
    IA: st.IA !== undefined ? st.IA : 3,
    lastTurn: false, actionPhaseEnd: false, passedHumansNum: 0,
    humanPlayersNum: humans.length,
    botPlayers: bots.map(p => buildBot(p, age, state.difficulty, opts)),
    lastPlayedBotNation: null
  };
  game.botPlayers.forEach(b => { b.bpLeft = scStartBp(sc.code, v.key, b.nation, b.difficulty, b.bpLeft); });
  if (opts.inactiveHRE) game.inactiveHRE = true;
  if (opts.inactivePapalCuria) game.inactivePapalCuria = true;
  if (opts.inactiveMilestones) game.inactiveMilestones = true;
  game.kr = {
    scenario: sc.code, title: sc.title, variant: v.label, variantKey: v.key,
    papalLabel: opts.inactivePapalCuria ? "교황청 사용 안 함" : roleText(st.papalController, state.players),
    emperorLabel: opts.inactiveHRE ? "신성 로마 제국 사용 안 함" : roleText(st.emperor, state.players),
    humans: humans.map(natName),
    humanNations: humans.map(p => p.nation || null),
    humanRel: humans.map(p => p.religion || (p.nation && NATIONS[p.nation] ? NATIONS[p.nation].religion : "") || (typeof CURIA_LABEL_REL !== "undefined" ? CURIA_LABEL_REL[p.label] || "" : "")),
    humanColors: humans.map(playerColor),
    order: (() => { let h = 0; return state.players.map(p => p.isBot ? "bot:" + p.nation : "human:" + (h++)); })(),
    createdAt: new Date().toISOString()
  };
  /* 시나리오 책자에 '전쟁 중인 상태로 시작'으로 적힌 전쟁 (시나리오 3 책자 S3-06 1618년 시작 변형) */
  const START_WARS = { "S3-06|SIXTEEN_EIGHTEEN": [["Russia", "Poland"]] };
  const roleOfNation = (n) => bots.some(b => b.nation === n) ? "bot:" + n : (humans.findIndex(h => h.nation === n) >= 0 ? "human:" + humans.findIndex(h => h.nation === n) : null);
  game.wars = (START_WARS[`${sc.code}|${v.key}`] || []).map(([a, b]) => [roleOfNation(a), roleOfNation(b)]).filter(w => w[0] && w[1]);
  ensureGameFields(game);
  saveGame(game);
  if (typeof boardSt === "function") { try { boardSt(); saveGame(game); } catch (e) { console.warn("board setup", e); } }
  /* v76: 교황청 추기경 트랙 — 시나리오 책자의 ‘교황청’ 준비 */
  if (!opts.inactivePapalCuria && typeof curiaFromSetup === "function") { try { const c = curiaFromSetup(sc.code, v.key, game.kr.order, state.players); if (c) { game.curia = c; curiaSync(game); saveGame(game); } } catch (e) { console.warn("curia setup", e); } }
  gameHistory = []; store.set(HIST_KEY, gameHistory);
  state.stack = ["home"];
  show("ready");
  toast("봇 준비표를 만들었습니다.");
}

/* ---------- Custom setup ---------- */
const PICK_ORDER = Object.keys(NATIONS).sort((a, b) => NAME_KO[a].localeCompare(NAME_KO[b], "ko"));
function roleOptions(selected) {
  const c = state.custom;
  const opts = [["NPR", "비플레이어 국가"], ["Human", "인간 플레이어"], ...c.bots.map(n => [n, `${NAME_KO[n]} · 봇`])];
  return opts.map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(l)}</option>`).join("");
}
function renderCustom() {
  const c = state.custom;
  if (!$("cuName").value) $("cuName").value = `사용자 지정 게임 (${todayLabel()})`;
  $("cuAge").innerHTML = AGE_KO.map((a, i) => `<button type="button" role="radio" aria-checked="${c.age === i + 1}" data-v="${i + 1}">${a}</button>`).join("");
  $("cuAge").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { c.age = +b.dataset.v; renderCustom(); }));
  renderStepper($("cuRound"), c.round, 1, 16, (v) => { c.round = v; renderCustom(); });
  renderStepper($("cuHumans"), c.humans, 0, 6, (v) => { c.humans = v; renderCustom(); });

  $("cuPickedCount").textContent = c.bots.length ? `봇 ${c.bots.length}개: ${c.bots.map(n => NAME_KO[n]).join(", ")}` : "아직 선택한 봇이 없습니다. 봇으로 둘 국가를 모두 고르세요.";
  $("cuPick").innerHTML = PICK_ORDER.map(n => `<button type="button" class="pick" aria-pressed="${c.bots.includes(n)}" data-n="${esc(n)}">${sealHTML(NATIONS[n].color, "sm")}<span>${NAME_KO[n]}</span></button>`).join("");
  $("cuPick").querySelectorAll(".pick").forEach(b => b.addEventListener("click", () => {
    const n = b.dataset.n;
    c.bots = c.bots.includes(n) ? c.bots.filter(x => x !== n) : [...c.bots, n];
    if (!["NPR", "Human", ...c.bots].includes(c.papal)) c.papal = "NPR";
    if (!["NPR", "Human", ...c.bots].includes(c.emperor)) c.emperor = "NPR";
    renderCustom();
  }));

  renderDiff($("cuDiff"), c.difficulty, (v) => { c.difficulty = v; renderCustom(); });

  [["cuOptPapal", "papalOn"], ["cuOptHRE", "hreOn"], ["cuOptMilestones", "milestonesOn"]].forEach(([id, key]) => {
    const sw = $(id);
    sw.setAttribute("aria-checked", String(c[key]));
    sw.onclick = () => {
      c[key] = !c[key];
      if (key === "papalOn" && !c.papalOn) c.papal = "NPR";
      if (key === "hreOn" && !c.hreOn) c.emperor = "NPR";
      renderCustom();
    };
  });
  const papalSel = $("cuPapal"), empSel = $("cuEmperor");
  papalSel.innerHTML = roleOptions(c.papal);
  empSel.innerHTML = roleOptions(c.emperor);
  papalSel.disabled = !c.papalOn;
  empSel.disabled = !c.hreOn;
  papalSel.onchange = () => { c.papal = papalSel.value; };
  empSel.onchange = () => { c.emperor = empSel.value; };
  renderStepper($("cuIA"), c.IA, 0, 6, (v) => { c.IA = v; renderCustom(); }, !c.hreOn);
}
$("customForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const c = state.custom;
  const name = $("cuName").value.trim();
  if (!name) { $("cuName").setAttribute("aria-invalid", "true"); $("cuNameErr").hidden = false; $("cuName").focus(); return; }
  $("cuName").removeAttribute("aria-invalid"); $("cuNameErr").hidden = true;
  if (!c.bots.length) { toast("봇이 최소 1개 있어야 합니다."); return; }
  const body = `<p>${esc(c.bots.map(n => NAME_KO[n]).join(", "))}을(를) 봇으로, ${AGE_KO[c.age - 1]} ${c.round}라운드에서 시작합니다.</p>${state.game ? `<p class="muted" style="margin-top:8px">지금 저장된 게임 “${esc(state.game.name)}”은 덮어씁니다.</p>` : ""}`;
  confirmSheet("게임을 시작할까요?", body, "시작", () => startCustom(name));
});
function startCustom(name) {
  const c = state.custom;
  const opts = { inactiveHRE: !c.hreOn, inactivePapalCuria: !c.papalOn, inactiveMilestones: !c.milestonesOn };
  const game = {
    name, age: c.age, round: c.round,
    papalController: opts.inactivePapalCuria ? "NPR" : c.papal,
    emperor: opts.inactiveHRE ? "NPR" : c.emperor,
    IA: c.IA,
    lastTurn: false, actionPhaseEnd: false, passedHumansNum: 0,
    humanPlayersNum: c.humans,
    botPlayers: c.bots.map(n => buildBot({ nation: n }, c.age, c.difficulty, opts)),
    lastPlayedBotNation: null
  };
  // Extra income as in the reference app: emperor bonus from imperial authority, +1 for papal controller.
  const emp = game.botPlayers.find(b => b.nation === game.emperor);
  if (emp) emp.extraBpIncome += emperorBonus(game.IA);
  const pap = game.botPlayers.find(b => b.nation === game.papalController);
  if (pap) pap.extraBpIncome += 1;
  if (opts.inactiveHRE) game.inactiveHRE = true;
  if (opts.inactivePapalCuria) game.inactivePapalCuria = true;
  if (opts.inactiveMilestones) game.inactiveMilestones = true;
  const lab = (r) => r === "NPR" ? "비플레이어 국가" : r === "Human" ? "인간 플레이어" : `${NAME_KO[r]} · 봇`;
  game.kr = {
    custom: true,
    papalLabel: opts.inactivePapalCuria ? "교황청 사용 안 함" : lab(game.papalController),
    emperorLabel: opts.inactiveHRE ? "신성 로마 제국 사용 안 함" : lab(game.emperor),
    createdAt: new Date().toISOString()
  };
  saveGame(game);
  gameHistory = []; store.set(HIST_KEY, gameHistory);
  state.stack = ["home"];
  show("ready");
  toast("봇 준비표를 만들었습니다.");
}

/* ---------- Ready ---------- */
function roleFallback(r) {
  if (r === "NPR") return "비플레이어 국가";
  if (r === "Human") return "인간 플레이어";
  return `${NAME_KO[r] || r} · 봇`;
}
function renderReady() {
  const g = state.game;
  if (!g) { show("home"); return; }
  const kr = g.kr || {};
  const bots = g.botPlayers;
  const head = $("rdHead");
  head.innerHTML = `
    <p class="doc-code">${kr.scenario ? esc(`${kr.scenario} ${kr.title} · ${kr.variant}`) : kr.custom ? "사용자 지정 설정" : "불러온 게임"}</p>
    <h2 class="doc-title">${esc(g.name)}</h2>
    <div class="chips">
      <span class="pill">${AGE_KO[g.age - 1]} ${g.round}라운드</span>
      <span class="pill">인간 플레이어 ${g.humanPlayersNum}</span>
      <span class="pill brass">봇 ${bots.length}</span>
    </div>`;
  const rows = [];
  if (kr.humans && kr.humans.length) rows.push(["인간 플레이어 국가", kr.humans.join(", ")]);
  rows.push(["교황청 통제자", kr.papalLabel || (g.inactivePapalCuria ? "교황청 사용 안 함" : roleFallback(g.papalController))]);
  rows.push(["황제", kr.emperorLabel || (g.inactiveHRE ? "신성 로마 제국 사용 안 함" : roleFallback(g.emperor))]);
  if (!g.inactiveHRE) rows.push(["제국 권위", String(g.IA)]);
  if (g.inactiveMilestones) rows.push(["목표", "사용 안 함"]);
  $("rdRoles").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
  $("rdRules").innerHTML = scRulesHTML(g, true);
  $("rdRules").hidden = !scRules(g).length;

  $("rdBots").innerHTML = bots.map(b => {
    const d = DIFF_BY[b.difficulty] || DIFF_BY.Normal;
    const excluded = b.excludedCards || (NATIONS[b.nation] ? NATIONS[b.nation].deck[g.age - 1] : []);
    const deckNote = b.label ? ` · ${NAME_KO[b.nation]}봇 덱` : "";
    const flags = [];
    if (b.QFTNW) flags.push('<span class="pill brass">신대륙 탐험 보유</span>');
    if (b.atWar) flags.push('<span class="pill warn">전쟁 중으로 시작</span>');
    if (b.fixedDifficulty) flags.push('<span class="pill">난이도 고정</span>');
    if (g.papalController === b.nation) flags.push('<span class="pill">교황청 통제자</span>');
    if (g.emperor === b.nation) flags.push('<span class="pill">황제</span>');
    return `<article class="bot">
      <header class="bot-head">
        ${sealHTML(b.color, "lg")}
        <div>
          <h3>${esc(natName(b))}</h3>
          <p class="bot-sub">${turnPos(g, "bot:" + b.nation) ? `${turnPos(g, "bot:" + b.nation)}번째 차례${turnPos(g, "bot:" + b.nation) === 1 ? "(선)" : ""} · ` : ""}${COLOR_KO[b.color]} · ${RELIGION_KO[b.religion]}${deckNote}</p>
        </div>
        <span class="pill">${d.ko}</span>
      </header>
      <dl class="stats">
        <div><dt>가용 봇 파워</dt><dd>${b.bpLeft}</dd></div>
        <div><dt>라운드 봇 파워 수입</dt><dd>${scIncome(g, b)}${scIncomeNote(g, b) !== d.ko ? `<small>${esc(scIncomeNote(g, b).replace(d.ko + " ", ""))}</small>` : ""}</dd></div>
        <div><dt>영향력 (지도 위)</dt><dd>${b.influence}</dd></div>
        <div><dt>추기경</dt><dd>${b.cardinals}</dd></div>
        <div><dt>발상 행정·외교·군사</dt><dd>${b.adminIdeas}·${b.diploIdeas}·${b.milIdeas}</dd></div>
        <div><dt>개척자 / 식민지 영유권</dt><dd>${b.colonists} / ${b.colonialClaims}</dd></div>
      </dl>
      ${flags.length ? `<div class="chips">${flags.join("")}</div>` : ""}
      <div class="deckline">
        <span class="muted">봇 덱에서 제거 (${AGE_KO[g.age - 1]})</span>
        <span class="cards">${excluded.map(n => `<span class="cardno">${String(n).padStart(2, "0")}</span>`).join("")}</span>
        <span>남는 카드 ${24 - excluded.length}장</span>
      </div>
    </article>`;
  }).join("");
}
$("rdExport").addEventListener("click", () => exportSheet());

/* ---------- Export / import ---------- */
function exportSheet() {
  const g = state.game;
  if (!g) return;
  const text = JSON.stringify(cleanGame(g), null, 2);
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">게임 내보내기</h2>
      <p class="small muted">아래 내용을 복사해 .json 파일로 저장하세요. 이 페이지와 원본 EUPOP Bot Companion 모두 이 형식을 불러올 수 있습니다.</p>
      <label class="field" for="exText"><span class="label">게임 데이터 (JSON)</span><textarea class="input" id="exText" readonly></textarea></label>`);
    $("exText").value = text;
    sheetActions(inner, [
      { label: "닫기", onClick: closeSheet },
      { label: "복사", primary: true, onClick: () => {
        const ta = $("exText");
        const fallback = () => { ta.focus(); ta.select(); toast("텍스트를 선택했습니다. 길게 눌러 복사하세요."); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => toast("게임 데이터를 복사했습니다."), fallback);
        } else fallback();
      } }
    ]);
  });
}
$("exportBtn").addEventListener("click", () => { if (state.game) exportSheet(); });

function validateGame(g) {
  if (!g || typeof g !== "object") return "JSON 객체가 아닙니다.";
  if (typeof g.name !== "string" || !g.name.trim()) return "게임 이름(name)이 없습니다.";
  if (![1, 2, 3, 4].includes(g.age)) return "시대(age)는 1–4여야 합니다.";
  if (typeof g.round !== "number" || g.round < 0) return "라운드(round) 값이 올바르지 않습니다.";
  if (typeof g.humanPlayersNum !== "number" || g.humanPlayersNum < 0) return "인간 플레이어 수가 올바르지 않습니다.";
  if (!Array.isArray(g.botPlayers) || !g.botPlayers.length) return "봇 목록(botPlayers)이 비어 있습니다.";
  for (const b of g.botPlayers) {
    if (!NATIONS[b.nation]) return `알 수 없는 국가: ${b.nation}`;
    if (!COLOR_KO[b.color]) return `${NAME_KO[b.nation]}의 색상 값이 올바르지 않습니다.`;
    if (!RELIGION_KO[b.religion]) return `${NAME_KO[b.nation]}의 국교 값이 올바르지 않습니다.`;
    if (!DIFF_BY[b.difficulty]) return `${NAME_KO[b.nation]}의 난이도 값이 올바르지 않습니다.`;
    if (!b.deck || !Array.isArray(b.deck.deck)) return `${NAME_KO[b.nation]}의 봇 덱 정보가 없습니다.`;
  }
  return null;
}
function importText(text) {
  let g;
  try { g = JSON.parse(text); } catch (e) { return "JSON 형식이 아닙니다. 내보낸 내용을 그대로 붙여 넣으세요."; }
  const err = validateGame(g);
  if (err) return err;
  if (typeof g.IA !== "number") g.IA = 3;
  g.flow = null;
  ensureGameFields(g);
  saveGame(g);
  gameHistory = []; store.set(HIST_KEY, gameHistory);
  closeSheet();
  state.stack = ["home"];
  show("ready");
  toast("게임을 불러왔습니다.");
  return null;
}
$("loadBtn").addEventListener("click", () => {
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">게임 불러오기</h2>
      <p class="small muted">내보낸 .json 파일을 고르거나 내용을 붙여 넣으세요. 원본 EUPOP Bot Companion에서 내보낸 파일도 읽습니다.</p>
      <label class="field" for="imFile"><span class="label">파일</span><input class="input" type="file" id="imFile" accept=".json,application/json"></label>
      <label class="field" for="imText"><span class="label">또는 붙여 넣기</span><textarea class="input" id="imText" placeholder='{"name": "...", "age": 1, ...}'></textarea></label>
      <p class="field-err" id="imErr" hidden></p>`);
    const showErr = (m) => { $("imErr").textContent = m; $("imErr").hidden = !m; };
    $("imFile").addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { const err = importText(String(r.result)); if (err) showErr(err); };
      r.onerror = () => showErr("파일을 읽지 못했습니다. 다시 골라 주세요.");
      r.readAsText(f);
    });
    sheetActions(inner, [
      { label: "취소", onClick: closeSheet },
      { label: "불러오기", primary: true, onClick: () => {
        const t = $("imText").value.trim();
        if (!t) { showErr("파일을 고르거나 JSON을 붙여 넣으세요."); return; }
        const err = importText(t);
        if (err) showErr(err);
      } }
    ]);
  });
});

/* ---------- Settings ---------- */
const hostTheme = document.documentElement.getAttribute("data-theme");
function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === "light" || mode === "dark") root.setAttribute("data-theme", mode);
  else if (hostTheme) root.setAttribute("data-theme", hostTheme);
  else root.removeAttribute("data-theme");
}
let themeMode = store.get(THEME_KEY) || "system";
const DICE_KEY = "eupop-kr.dice";
let diceMode = store.get(DICE_KEY) || "auto";
applyTheme(themeMode);
function renderSettings() {
  const opts = [["system", "기기 설정"], ["light", "밝게"], ["dark", "어둡게"]];
  $("themeSeg").innerHTML = opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${themeMode === v}" data-v="${v}">${l}</button>`).join("");
  $("themeSeg").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    themeMode = b.dataset.v;
    store.set(THEME_KEY, themeMode);
    applyTheme(themeMode);
    renderSettings();
  }));
  $("diceSeg").innerHTML = [["auto", "앱이 굴림"], ["manual", "직접 입력"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${diceMode === v}" data-v="${v}">${l}</button>`).join("");
  $("diceSeg").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { diceMode = b.dataset.v; store.set(DICE_KEY, diceMode); renderSettings(); }));
  const g = state.game;
  $("stSavedText").textContent = g ? `“${g.name}” (${gameScenarioLine(g)})` : "이 브라우저에 저장된 게임이 없습니다.";
  $("stClear").disabled = !g;
  renderMapSettings();
}
$("stClear").addEventListener("click", () => {
  if (!state.game) return;
  confirmSheet("저장된 게임을 지울까요?", `<p>“${esc(state.game.name)}”을(를) 이 브라우저에서 지웁니다. 되돌릴 수 없습니다.</p>`, "지우기", () => {
    state.game = null;
    store.del(GAME_KEY);
    gameHistory = []; store.del(HIST_KEY);
    renderSettings();
    toast("저장된 게임을 지웠습니다.");
  }, true);
});

/* ---------- Boot ---------- */
