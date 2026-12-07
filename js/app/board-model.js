/* ================================================================ 지도 도구 (설정 › 고급 기능, 기본 꺼짐)
   지도 자료: eu-play-helper 사이트의 지도 데이터(지역·해상 구역·인접 관계)에, 사용자가 준 1444 보드 그림에서
   옮긴 중앙 지도 자료(지방 크기·항구와 면한 해상 구역·수도·1444 소유·종교·HRE·산악 경계·무역소)를 덮어썼다.
   보드 상태(소유·적대 유닛)는 플레이어가 넣고, 앱은 규칙서 기준으로 계산과 정렬만 한다. */
const MAP_KEY = "eupop-kr.mapTools";
const MAP_SORT_KEY = "eupop-kr.mapSort";
let mapToolsOn = false; /* 배포판: 지도 기능 없음 */
let mapSort = store.get(MAP_SORT_KEY) === "en" ? "en" : "ko";
const AREA_KO = { "Central": "중앙 지도", "America": "아메리카", "Far East": "극동", "Africa": "아프리카", "India & Arabia": "인도·아라비아", "Northern & Central Asia": "북·중앙아시아" };
/* 보드 지방: [en, ko, 지역, x, y, 크기, 항구, 수도, 1444 소유, 표시(h HRE·g 금·i 섬), 면한 해상 구역] */
const PV = {};
(MAP.pv || []).forEach(a => { PV[a[0]] = { en: a[0], ko: a[1], r: a[2], x: a[3], y: a[4], s: a[5], port: !!a[6], cap: !!a[7], own: a[8], hre: a[9].includes("h"), gold: a[9].includes("g"), isl: a[9].includes("i"), seas: a[10], far: a[9].includes("f"), terr: a[9].includes("t") ? (a[11] || 1) : 0, dutch: a[9].includes("d") }; });
const MX = (() => {
  const R = {}, S = {}, T = {};
  MAP.regions.forEach(r => { R[r.id] = { ...r, provs: r.p.map(p => { const en = Array.isArray(p) ? p[0] : p; return PV[en] || { en, ko: Array.isArray(p) ? p[1] : p }; }) }; });
  MAP.seas.forEach(s => { S[s.id] = { ...s, regions: [] }; });
  MAP.trade.forEach(t => { T[t.id] = t; });
  Object.values(R).forEach(r => r.sea.forEach(s => { if (S[s]) S[s].regions.push(r.id); }));
  return { R, S, T };
})();
const mObj = id => MX.R[id] || MX.S[id] || MX.T[id] || null;
const mFull = id => { const o = mObj(id); return !o ? String(id) : o.ko === o.en ? o.en : `${o.ko} (${o.en})`; };
const pFull = p => p.ko === p.en ? p.en : `${p.ko} (${p.en})`;
const mapCmpObj = (A, B) => mapSort === "en" ? A.en.localeCompare(B.en, "en") : A.ko.localeCompare(B.ko, "ko");
const mapCmpId = (a, b) => mapCmpObj(mObj(a), mObj(b));
const MX_PROV = en => { for (const r of Object.values(MX.R)) { const p = r.provs.find(q => q.en === en); if (p) return p; } return { en }; };
const regTax = rid => MX.R[rid].provs.reduce((a, p) => a + (p.s || 1), 0);
const realmKo = en => en === "Rebels" ? "반군" : (state.game && state.game.board && state.game.board.cnpr && state.game.board.cnpr[en] && state.game.board.cnpr[en].ko) || (state.game && state.game.board && state.game.board.rko && state.game.board.rko[en]) || (MAP.rko && MAP.rko[en]) || NAME_KO[en] || en;
const SORT_WORD = () => mapSort === "en" ? "알파벳순(영문 지명)" : "가나다순(한국어 지명)";

/* ---------- 그래프 ---------- */
function mapNbrs(id) {
  const r = MX.R[id]; if (r) return [...r.land, ...r.sea];
  const s = MX.S[id]; if (s) return [...s.sea, ...s.regions];
  return [];
}
/* 칸 수: 지역 1칸, 해상 구역 1칸 (바다를 건너면 해상 구역도 한 칸으로 센다 — 앱의 해석) */
function mapDistFrom(src) {
  const d = { [src]: 0 }, q = [src];
  for (let i = 0; i < q.length; i++) for (const n of mapNbrs(q[i])) if (d[n] == null) { d[n] = d[q[i]] + 1; q.push(n); }
  return d;
}
/* 육지로는 인접하지 않고, 이 지역 항구가 면한 해상 구역을 함께 면한 지역 → { 지역: [공유 해상 구역] } */
function seaOnlyNbrs(rid) {
  const r = MX.R[rid], out = {};
  r.sea.forEach(s => (MX.S[s] ? MX.S[s].regions : []).forEach(o => { if (o !== rid && !r.land.includes(o)) (out[o] = out[o] || []).push(s); }));
  return out;
}
function regionOptionsHTML(sel, opts = {}) {
  const areas = {};
  Object.values(MX.R).forEach(r => (areas[r.a] = areas[r.a] || []).push(r));
  let h = opts.blank ? `<option value="">${esc(opts.blank)}</option>` : "";
  Object.keys(AREA_KO).forEach(a => {
    if (!areas[a]) return;
    h += `<optgroup label="${esc(AREA_KO[a])}">${areas[a].sort(mapCmpObj).map(r => `<option value="${r.id}"${r.id === sel ? " selected" : ""}>${esc(mFull(r.id))}</option>`).join("")}</optgroup>`;
  });
  if (opts.seas) h += `<optgroup label="해상 구역">${Object.values(MX.S).sort(mapCmpObj).map(s => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(mFull(s.id))}</option>`).join("")}</optgroup>`;
  if (opts.trade) h += `<optgroup label="해상 무역소">${Object.values(MX.T).sort(mapCmpObj).map(t => `<option value="${t.id}"${t.id === sel ? " selected" : ""}>${esc(mFull(t.id))} 무역소</option>`).join("")}</optgroup>`;
  return h;
}
function seaOptionsHTML(sel) {
  return Object.values(MX.S).sort(mapCmpObj).map(s => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(mFull(s.id))} · ${esc(AREA_KO[s.a] || s.a)}</option>`).join("");
}

/* ---------- 게임별 기록 (지방 표시는 다음 계산 때 다시 불러온다) ---------- */
function mapMemo() {
  const g = state.game;
  const m = g ? (g.mapMemo = g.mapMemo || {}) : {};
  ["own", "port", "excl", "hostR", "hostS", "inf", "place", "sick"].forEach(k => { m[k] = m[k] || {}; });
  return m;
}
/* v65: 단계를 넘기기 전 미리 계산(보드를 바꿨다 되돌림)하는 동안에는 저장하지 않는다 */
let bDry = 0;
const mapSave = () => { if (state.game && !bDry) persist(); };

/* ---------- 보드 상태 (지방마다 소유·도시·점령·종속국·소요) ----------
   g.board = { base: "1444" | "", d: { 영문 지방명: 바뀐 칸만 } }. 기준(base)이 1444이면 보드에 인쇄된 1444 상태를
   기준값으로 쓰고, 바뀐 칸만 d에 적는다. 소유국·점령국·종주국은 보드 깃발 이름(MAP.pv의 영문 국가명)으로 적는다. */
const PR_ALIAS = { "Ottomans 1": "Ottomans", "Ottomans 2": "Ottomans", "Papal States": "Papal St.", "Teutonic Order": "Teutonic Ord.", "Spain 1": "Castile", "Spain 2": "Aragon", "Kalmar Union": "Denmark" };
/* 국가 키 → 보드 국가. 시나리오 준비표가 정한 값(board.prn: 예) 칼마르 → 스웨덴)이 먼저 */
const natRealm = k => { if (!k) return ""; const b = state.game && state.game.board; return (b && b.prn && b.prn[k]) || PR_ALIAS[k] || String(k).replace(/ \d$/, ""); };
/* 역할 키("bot:국가" | "human:번호") → 보드 국가 */
function keyRealm(key) {
  if (!key) return "";
  const g = state.game, b = g && g.board;
  if (b && b.prk && b.prk[key]) return b.prk[key];
  const [t, v] = String(key).split(/:(.*)/s);
  if (t === "bot") return natRealm(v);
  if (t === "human") { const hn = (g && g.kr && g.kr.humanNations) || []; return hn[+v] ? natRealm(hn[+v]) : ""; }
  return "";
}
function gamePRs(g) {
  g = g || state.game;
  const out = g.botPlayers.map(b => ({ realm: keyRealm("bot:" + b.nation), label: natName(b) + "봇", key: "bot:" + b.nation }));
  humanNames(g).forEach((h, i) => { const R = keyRealm("human:" + i); if (R) out.push({ realm: R, label: h.replace(/ \(인간\)$/, "") + " (인간)", key: "human:" + i }); });
  return out;
}
function scStartYear(g) {
  const sc = g && g.kr && SCENARIOS.find(s => s.code === g.kr.scenario);
  return sc ? parseInt(sc.period, 10) : null;
}
/* 시나리오 준비표 (책자 PDF의 '플레이어 국가 준비' 표에서 읽은 자료, SCSETUP) */
function scSetupOf(g) {
  const kr = g && g.kr;
  if (!kr || typeof SCSETUP === "undefined") return null;
  const W = SCSETUP.who[kr.scenario + "|" + kr.variantKey];
  return W ? { W, rows: SCSETUP.rows[kr.scenario] || [] } : null;
}
function boardSide(g) { const s = scSetupOf(g); return s ? s.W.side : (scStartYear(g) === 1444 ? "1444" : ""); }
function boardSt() {
  const g = state.game;
  if (!g.board) { g.board = { base: boardSide(g) === "1444" ? "1444" : "", d: {}, farV: 1 }; applyScSetup(g); mapSave(); }
  return g.board;
}
/* 게임의 플레이어 국가마다 준비표 한 줄 */
function scRoleRows(g, s) {
  const kr = g.kr || {}, out = [];
  g.botPlayers.forEach(p => out.push({ key: "bot:" + p.nation, id: p.nation, label: natName(p) + "봇" }));
  (kr.humanNations || []).forEach((n, i) => out.push({ key: "human:" + i, id: n || (kr.humans || [])[i], label: ((kr.humans || [])[i] || "인간") + " (인간)" }));
  out.forEach(r => { const i = s.W.m[r.id]; r.row = i != null ? s.rows[i] : null; });
  return out;
}
/* 준비표를 보드 상태에 깐다: 도시(소유·크기)·종속국·소요·영향력·제국 영향력·영유권·핵심·동맹·왕실 결혼·유닛·함선 */
function applyScSetup(g) {
  const s = scSetupOf(g);
  if (!s) return false;
  const b = g.board;
  b.prk = {}; b.prn = {}; b.rko = {};
  const roles = scRoleRows(g, s);
  roles.forEach(r => {
    if (!r.row) return;
    b.prk[r.key] = r.row.realm;
    if (r.id) b.prn[r.id] = r.row.realm;
    if (!(MAP.rko || {})[r.row.realm] && !NAME_KO[r.row.realm]) b.rko[r.row.realm] = r.row.n;
  });
  const prSet = new Set(roles.filter(r => r.row).map(r => r.row.realm));
  const info = { code: g.kr.scenario, side: s.W.side, done: [], none: [], est: [], ch: [], notes: [], left: [], prRel: [] };
  roles.forEach(r => {
    const row = r.row;
    if (!row) { info.none.push(r.label); return; }
    const R = row.realm, cnt = { t: 0, v: 0, inf: 0, u: 0 }, bot = r.key.startsWith("bot:");
    const rel = REL_FROM_KO(row.rel); if (rel) bx().srel[R] = rel;
    (row.t || []).forEach(([en, sz]) => { if (!PV[en]) return; setProv(en, "own", R); setProv(en, "size", sz); setProv(en, "vas", ""); cnt.t++; });
    /* 1인&봇 규칙서 1쪽 '봇 준비': 봇의 종속국은 모두 알맞은 크기의 도시로 바꾼다 */
    (row.v || []).forEach(en => { if (!PV[en]) return; if (bot) { setProv(en, "own", R); setProv(en, "size", PV[en].s || 1); setProv(en, "vas", ""); cnt.t++; cnt.bv = (cnt.bv || 0) + 1; } else { setProv(en, "vas", R); cnt.v++; } });
    /* 준비표에 없는 먼 대륙 종속국(보드에 인쇄된 종속국, 예: 맘루크의 헤자즈)도 봇이면 도시로 */
    if (bot && b.base === "1444") Object.values(PV).forEach(p => { if (!p.far) return; const st = provState(p.en); if (st.vas === R && st.own !== R) { setProv(p.en, "own", R); setProv(p.en, "size", p.s || 1); setProv(p.en, "vas", ""); cnt.t++; cnt.bv = (cnt.bv || 0) + 1; } });
    (row.un || []).forEach(en => { if (PV[en]) setProv(en, "unrest", 1); });
    Object.entries(row.inf || {}).forEach(([rid, n]) => { if (MX.R[rid]) { setInf(rid, R, n); cnt.inf += n; } });
    Object.entries(row.imp || {}).forEach(([rid, n]) => { if (MX.R[rid]) setImp(rid, n); });
    (row.cl || []).forEach(rid => { if (MX.R[rid]) setClaim(rid, R, "claim"); });
    (row.co || []).forEach(rid => { if (MX.R[rid]) setClaim(rid, R, "core"); });
    ["a", "m"].forEach(k => (row[k] || []).forEach(N => { if (prSet.has(N)) { const o = roles.find(q => q.row && q.row.realm === N); info.prRel.push(`${r.label} ↔ ${o ? o.label : realmKo(N)} ${k === "a" ? "동맹" : "왕실 결혼"}`); } else setRel(N, R, k, 1); }));
    /* 봇: 지상 유닛은 지도에 놓지 않고 봇 매트의 군대 공간에, 함선은 해상 구역마다 1척만 (1인&봇 규칙서 1쪽) */
    const undeployed = (row.note || []).reduce((a, t) => { const m = /^(?:미배치|지도 밖) 유닛 (\d+)/.exec(t); return a + (m ? +m[1] : 0); }, 0);
    if (bot) { const n = Object.values(row.u || {}).reduce((a, k) => a + k, 0) + undeployed; if (n) setBotArmy(R, { n, r: "" }); cnt.mat = n; }
    else Object.entries(row.u || {}).forEach(([loc, n]) => { if (MX.R[loc]) { setUnits(loc, R, n); cnt.u += n; } });
    Object.entries(row.s || {}).forEach(([loc, n]) => { if (MX.S[loc]) setUnits(loc, R, bot ? 1 : n); });
    if (row.ch) info.ch.push({ key: r.key, label: r.label, R, opts: row.ch, pick: -1 });
    (row.note || []).forEach(t => { if (!bot || !/^(?:미배치|지도 밖) 유닛/.test(t)) info.notes.push(`${r.label}: ${t}`); });
    if (bot && cnt.bv) info.notes.push(`${r.label}: 준비 카드의 종속국 ${cnt.bv}곳을 도시로 놓음(봇은 종속국 없음)`);
    if (row.est) info.est.push(`${r.label}: ${row.card ? `준비 카드 ${row.card} 내용을 ${row.from} 표에서 가져옴` : `${row.from} 표에서 가져옴`}`);
    else if (row.from) info.notes.push(`${r.label}: 책자에 ‘${row.from}과 동일’`);
    info.done.push(`${r.label} 도시 ${cnt.t}${cnt.v ? `·종속국 ${cnt.v}` : ""}·영향력 ${cnt.inf}·${bot ? `군대 ${cnt.mat || 0}(봇 매트)` : `유닛 ${cnt.u}`}`);
  });
  /* 1444 면인데 늦게 시작: 인쇄된 PR 지방 중 준비표에 없는 곳 */
  if (b.base === "1444") Object.entries(s.W.left || {}).forEach(([en, o]) => {
    if (!PV[en]) return;
    if (o) { setProv(en, "own", o); setProv(en, "size", 0); info.notes.push(`${PV[en].ko}: 준비표에 없어 ${realmKo(o)} 소유(도시 없음)로 둠`); }
    else info.left.push(en);
  });
  /* 봇 인력: 준비 직후 도시 트랙으로 m 수치를 정한다 (먼 대륙 도시는 준비표에서 센 수) */
  /* 먼 대륙 도시: 준비표의 개수에서 보드에 인쇄돼 이미 놓인 먼 지방 도시(예: 맘루크의 상 이집트)는 빼고 ‘위치 미정’으로 */
  roles.forEach(r => { if (!r.key.startsWith("bot:")) return; const R = r.row ? r.row.realm : natRealm(r.id); if (r.row && r.row.far) bx().farC[R] = farUnplaced(R, r.row.far); bx().mp[R] = mpCalc(r.id).m; });
  b.sc = info;
  return true;
}
/* 준비표 선택지 (예: 네덜란드 — 암스테르담과 젤란트 / 브뤼헤와 겐트 / 안트베르펜과 브레다) */
function scChoose(ci, oi) {
  const b = boardSt(), c = b.sc && b.sc.ch[ci];
  if (!c) return;
  if (c.pick >= 0) c.opts[c.pick].forEach(en => { ["own", "size", "vas"].forEach(k => { const d = b.d[en]; if (d) delete d[k]; if (d && !Object.keys(d).length) delete b.d[en]; }); });
  c.pick = c.pick === oi ? -1 : oi;
  if (c.pick >= 0) c.opts[c.pick].forEach(en => { setProv(en, "own", c.R); setProv(en, "size", 1); setProv(en, "vas", ""); });
  mapSave();
}
/* 보드 전체를 시나리오 시작 상태로 */
function resetBoardToStart() {
  const g = state.game, keep = g.board && g.board.cnpr;
  g.board = { base: boardSide(g) === "1444" ? "1444" : "", d: {}, farV: 1 };
  if (keep) g.board.cnpr = keep;
  applyScSetup(g);
  mapSave();
}
const BS_EMPTY = { own: "", size: 0, occ: "", vas: "", unrest: 0, dn: "" };
function provBase(en, b) {
  const p = PV[en];
  if (!p || (b || boardSt()).base !== "1444") return BS_EMPTY;
  const pr = gamePRs().some(x => x.realm === p.own);
  return { own: p.own, size: pr ? p.s : 0, occ: "", vas: (MAP.ov1444 || {})[p.own] || "", unrest: 0, dn: "" };
}
function provState(en) { const b = boardSt(); return { ...provBase(en, b), ...(b.d[en] || {}) }; }
const provChanged = en => { const d = boardSt().d[en]; return !!(d && Object.keys(d).length); };
/* 지금 조세 가치: 도시가 있으면 도시 크기, 없으면 인쇄된 지방 크기 */
const provTaxNow = (en, st) => { st = st || provState(en); return st.size || (PV[en] ? PV[en].s : 1); };
function setProv(en, k, v) {
  const b = boardSt(), base = provBase(en, b), d = b.d[en] || {};
  if (v === base[k]) delete d[k]; else d[k] = v;
  if (Object.keys(d).length) b.d[en] = d; else delete b.d[en];
  mapSave();
}
/* 국가 목록 (영문 → 한국어). 보드 상태 고르기와 NPR 이름 맞추기에 쓴다 */
/* [한국어, 영문, 수도 지역] — 기본 목록 + 수도를 정한 추가 NPR */
const realmCapList = () => [...(MAP.realms || []), ...Object.entries(cnprAll()).filter(([, o]) => o.cap && PV[o.cap]).map(([en, o]) => [o.ko, en, PV[o.cap].r])];
const REALM_LIST = (() => {
  const m = {};
  (MAP.realms || []).forEach(([ko, en]) => { m[en] = ko; });
  Object.entries(MAP.rko || {}).forEach(([en, ko]) => { m[en] = ko; });
  Object.values(PV).forEach(p => { if (p.own && !m[p.own]) m[p.own] = p.own; });
  return Object.entries(m).map(([en, ko]) => ({ en, ko })).sort((a, b) => a.ko.localeCompare(b.ko, "ko"));
})();
function nprMatch(name) {
  const t = String(name || "").trim().toLowerCase();
  if (!t) return null;
  const hit = RL().find(r => r.ko.toLowerCase() === t || r.en.toLowerCase() === t);
  return hit ? hit.en : null;
}
/* ---------- v67: 목록에 없는 NPR 직접 추가 (이벤트로 생기는 사파비 같은 국가)
   게임마다 g.board.cnpr[id] = { ko, cap: 수도 지방(영문, 선택), rel: 국교(선택) }. id는 "@" + 이름.
   RL() = 기본 국가 목록 + 이 게임에서 추가한 NPR (국가 고르기·이름 맞추기에 씀) */
const CNPR_PRE = "@";
const cnprAll = () => (state.game && state.game.board && state.game.board.cnpr) || {};
const isCnpr = R => !!cnprAll()[R];
let rlMemo = { k: null, L: REALM_LIST };
function RL() {
  const c = cnprAll(), k = JSON.stringify(c);
  if (rlMemo.k !== k) rlMemo = { k, L: [...REALM_LIST, ...Object.entries(c).map(([en, o]) => ({ en, ko: o.ko, custom: true }))].sort((a, b) => a.ko.localeCompare(b.ko, "ko")) };
  return rlMemo.L;
}
function cnprAdd(name, cap, rel) {
  const ko = String(name || "").trim().replace(/\s+/g, " ");
  if (!ko) return { err: "이름을 넣으세요." };
  const hit = nprMatch(ko); if (hit) return { en: hit, existed: true };
  const b = boardSt(); b.cnpr = b.cnpr || {};
  const en = CNPR_PRE + ko;
  b.cnpr[en] = { ko, ...(cap ? { cap } : {}), ...(rel ? { rel } : {}) };
  mapSave();
  return { en, existed: false };
}
/* 그 NPR이 보드 상태에 쓰였는가 (지방 소유·종속국·점령, 영향력·관계·유닛) */
function cnprUsed(en) {
  const b = boardSt();
  if (Object.values(b.d || {}).some(d => d.own === en || d.vas === en || d.occ === en)) return true;
  return ["inf", "cl", "units"].some(k => Object.values(b[k] || {}).some(o => o && o[en])) || !!(b.rel && b.rel[en]);
}
const CNPR_RELS = ["Catholic", "Counter-reformed", "Protestant", "Orthodox", "Muslim", "Shia", "Multi"];
const cnprProvOpts = () => Object.values(PV).slice().sort(mapCmpObj).map(p => `<option value="${esc(p.ko)}"></option>`).join("");
const cnprRelSel = (v, attr) => `<select class="input" ${attr}><option value="">수도 지역의 종교</option>${CNPR_RELS.map(r => `<option value="${r}"${r === v ? " selected" : ""}>${esc(REL_NAME[r] || r)}</option>`).join("")}</select>`;
function cnprFormHTML() {
  return `<div class="cnpr-new" role="group" aria-label="목록에 없는 NPR 추가">
    <b class="small">목록에 없는 NPR 추가 <span class="muted">(이 게임에만)</span></b>
    <label class="field"><span class="label">이름</span><input class="input" data-cnpr="name" placeholder="예: 사파비" autocomplete="off"></label>
    <label class="field"><span class="label">수도 지방 (선택 · 동맹·왕실 결혼 토큰 자리, 수도 우선 판단에 씀)</span><input class="input" data-cnpr="cap" list="cnprProvs" placeholder="예: 타브리즈" autocomplete="off"><datalist id="cnprProvs">${cnprProvOpts()}</datalist></label>
    <label class="field"><span class="label">국교 (선택)</span>${cnprRelSel("", 'data-cnpr="rel"')}</label>
    <p class="small cnpr-msg" aria-live="polite"></p>
    <div class="ans two"><button type="button" class="btn btn-primary" data-cnprok="1">추가하고 고르기</button><button type="button" class="btn btn-quiet" data-cnprx="1">취소</button></div>
  </div>`;
}
/* 보드 상태 패널: 추가한 NPR 목록 (수도·국교 고치기, 쓰이지 않았으면 지우기) */
function cnprPanelHTML() {
  const c = Object.entries(cnprAll());
  let h = `<div class="bx cnpr-panel"><b class="small">직접 추가한 NPR</b>`;
  if (!c.length) h += `<p class="small muted">아직 없습니다. 국가를 고르는 칸에서 ‘＋ 목록에 없는 NPR 직접 입력’을 고르면 추가됩니다(예: 오스만 이벤트의 사파비).</p>`;
  c.forEach(([en, o]) => {
    const n = provsOf(en).length;
    h += `<div class="cnpr-row"><div class="cnpr-h"><b>${esc(o.ko)}</b><span class="small muted">지방 ${n}곳 · 기본 조세 ${nprTax(en)}</span>${cnprUsed(en) ? "" : `<button type="button" class="mp-mini" data-cnprdel="${esc(en)}">지우기</button>`}</div>
      <label class="field"><span class="label">수도 지방</span><input class="input" data-cnprset="cap" data-en="${esc(en)}" list="cnprProvs2" value="${esc(o.cap && PV[o.cap] ? PV[o.cap].ko : "")}" placeholder="없음" autocomplete="off"></label>
      <label class="field"><span class="label">국교</span>${cnprRelSel(o.rel || "", `data-cnprset="rel" data-en="${esc(en)}"`)}</label></div>`;
  });
  if (c.length) h += `<datalist id="cnprProvs2">${cnprProvOpts()}</datalist><p class="small muted">보드 상태에 쓰인(지방·영향력·관계·유닛이 있는) NPR은 지울 수 없습니다.</p>`;
  return h + `<button type="button" class="btn btn-quiet" data-cnprnew="1">＋ NPR 추가</button></div>`;
}
let cnprSel = null;
function cnprOpen(anchor, sel) {
  document.querySelectorAll(".cnpr-new").forEach(e => e.remove());
  cnprSel = sel || null;
  const at = (sel && (sel.closest(".field") || sel)) || anchor;
  at.insertAdjacentHTML("afterend", cnprFormHTML());
  const f = at.nextElementSibling, inp = f && f.querySelector('[data-cnpr="name"]');
  if (inp) inp.focus();
}
function cnprSubmit(form) {
  const v = k => (form.querySelector(`[data-cnpr="${k}"]`) || {}).value || "";
  const msg = form.querySelector(".cnpr-msg"), capT = v("cap").trim();
  const cap = capT ? (provByKo(capT) || (PV[capT] ? capT : "")) : "";
  if (capT && !cap) { msg.textContent = `‘${capT}’ 지방을 찾지 못했습니다. 목록에서 고르거나 비워 두세요.`; return; }
  const r = cnprAdd(v("name"), cap, v("rel"));
  if (r.err) { msg.textContent = r.err; return; }
  const sel = cnprSel && cnprSel.isConnected ? cnprSel : null;
  form.remove(); cnprSel = null;
  toast(r.existed ? `이미 목록에 있는 ${eul(realmKo(r.en))} 골랐습니다.` : `NPR ‘${realmKo(r.en)}’ 추가함${sel ? " — 이 칸에 골랐습니다" : ""}.`);
  if (sel) {
    if (![...sel.options].some(o => o.value === r.en)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(r.en)}">${esc(realmKo(r.en))}</option>`);
    sel.value = r.en; sel.dispatchEvent(new Event("change", { bubbles: true }));
  } else if ($("mpBody")) mvRepaint();
}
/* 앞서 받는다(capture): ‘직접 입력’을 고르면 원래 값으로 되돌리고 입력 칸을 연다 — 다른 처리기가 "__new"를 국가로 쓰지 않게 */
document.addEventListener("change", e => {
  const t = e.target;
  if (t.closest && t.closest(".cnpr-new")) { e.stopPropagation(); return; }
  if (t.dataset && t.dataset.cnprset) {
    e.stopPropagation();
    const o = cnprAll()[t.dataset.en]; if (!o) return;
    if (t.dataset.cnprset === "rel") { if (t.value) o.rel = t.value; else delete o.rel; }
    else { const v = t.value.trim(), cap = v ? (provByKo(v) || (PV[v] ? v : "")) : ""; if (v && !cap) { toast(`‘${v}’ 지방을 찾지 못했습니다.`); return; } if (cap) o.cap = cap; else delete o.cap; }
    mapSave(); if ($("mpBody")) mvRepaint();
    return;
  }
  if (t.tagName === "SELECT" && t.value === "__new") {
    e.stopPropagation();
    const d = [...t.options].find(o => o.defaultSelected); t.value = d ? d.value : "";
    cnprOpen(t, t);
  }
}, true);
document.addEventListener("input", e => { if (e.target.closest && e.target.closest(".cnpr-new, .cnpr-panel")) e.stopPropagation(); }, true);
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.closest && e.target.closest(".cnpr-new") && e.target.tagName === "INPUT") { e.preventDefault(); e.stopPropagation(); cnprSubmit(e.target.closest(".cnpr-new")); } }, true);
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-cnprok],[data-cnprx],[data-cnprnew],[data-cnprdel]");
  if (!b) return;
  e.stopPropagation(); e.preventDefault();
  if (b.dataset.cnprok) cnprSubmit(b.closest(".cnpr-new"));
  else if (b.dataset.cnprx) { b.closest(".cnpr-new").remove(); cnprSel = null; }
  else if (b.dataset.cnprnew) cnprOpen(b, null);
  else if (b.dataset.cnprdel) { const en = b.dataset.cnprdel; if (!cnprUsed(en)) { const ko = realmKo(en); delete boardSt().cnpr[en]; mapSave(); toast(`NPR ‘${ko}’ 지움.`); if ($("mpBody")) mvRepaint(); } }
}, true);
function realmOfKey(key) {
  if (!key) return null;
  const [t, v] = key.split(/:(.*)/s);
  if (t === "bot" || t === "human") return keyRealm(key) || null;
  if (t === "npr") return nprMatch(v);
  return null;
}
/* 보드 상태로 본 이 국가(종속국 포함)의 지방 조세 가치 */
function boardOwnVal(p, key) {
  if (!PV[p.en]) return 0;
  const R = realmOfKey(key);
  if (!R) return 0;
  const st = provState(p.en);
  return st.own === R || st.vas === R ? provTaxNow(p.en, st) : 0;
}
/* 허용량 표시값: 플레이어가 허용량 탭에서 직접 바꾼 값이 있으면 그것, 없으면 보드 상태 */
const ownVal = (p, key, M) => { const o = (M || mapMemo()).own[key]; return o && o[p.en] != null ? o[p.en] : boardOwnVal(p, key); };
const exclVal = (p, key, M) => { const o = (M || mapMemo()).excl[key]; return o && o[p.en] != null ? !!o[p.en] : !!(PV[p.en] && provState(p.en).occ); };
const isFarRegion = rid => !!(MX.R[rid] && MX.R[rid].a !== "Central");
function mapOwners() {
  const g = state.game, out = [];
  g.botPlayers.forEach(b => out.push({ k: "bot:" + b.nation, label: natName(b) + "봇", type: "bot", nation: b.nation }));
  humanNames(g).forEach((h, i) => out.push({ k: "human:" + i, label: h.replace(/ \(인간\)$/, ""), type: "human" }));
  out.push({ k: "npr", label: "비플레이어 국가(NPR)", type: "npr" });
  return out;
}

/* ---------- 군사·해군 허용량 (규칙서 22–23·36쪽, 1인&봇 규칙서 5쪽) ---------- */
const capSt = { kind: "land", owner: null, npr: "", nprType: false, nprNear: false, target: null, conn: null, lane: false, active: false, enemyShips: false, open: {} };
const capOwnerKey = () => capSt.owner === "npr" ? "npr:" + (capSt.npr || "").trim() : capSt.owner;
const capOwnerType = () => (capSt.owner || "").split(":")[0];
function mapCapCalc(st, memo) {
  const M = memo || mapMemo(), key = st.ownerKey;
  const hostR = M.hostR[key] || {}, hostS = M.hostS[key] || {};
  const npr = String(key || "").startsWith("npr:");
  /* 규칙서 36쪽 '먼 대륙의 NPR': 먼 지방은 병약 토큰이 있는 지방을 빼고 조세 가치를 두 배로 계산 */
  const val = (p, rid) => { if (exclVal(p, key, M)) return [0, 0]; const v = ownVal(p, key, M); return npr && v && isFarRegion(rid) && !M.sick[p.en] ? [v * 2, 1] : [v, 0]; };
  /* seas: null = 모든 지방, 배열 = 그 해상 구역 중 하나에 면한 항구만 (보드 자료가 없는 먼 대륙 지방은 항구 표시만 본다) */
  let farN = 0;
  const sumF = (rid, seas) => MX.R[rid].provs.reduce((a, p) => { if (seas && !portFaces(p, seas, M)) return a; const [v, f] = val(p, rid); return [a[0] + v, a[1] + f]; }, [0, 0]);
  const sum = (rid, seas) => { const [v, f] = sumF(rid, seas); sum.f = f; return v; };
  const groups = [];
  if (st.kind === "land") {
    const r = MX.R[st.target];
    if (!r) return { groups, total: 0, parts: {} };
    groups.push({ type: "self", rid: r.id, sub: sum(r.id), far: sum.f, cut: null });
    r.land.slice().sort(mapCmpId).forEach(n => groups.push({ type: "land", rid: n, sub: sum(n), far: sum.f, cut: hostR[n] ? "적대 유닛이 있는 지역" : null }));
    const so = seaOnlyNbrs(r.id);
    Object.keys(so).sort(mapCmpId).forEach(n => {
      const openSeas = so[n].filter(s => !hostS[s]);
      groups.push({ type: "sea", rid: n, seas: so[n], open: openSeas.length ? openSeas : so[n], sub: sum(n, openSeas.length ? openSeas : so[n]), far: sum.f, cut: hostR[n] ? "적대 유닛이 있는 지역" : !openSeas.length ? "이어 주는 해상 구역이 모두 적대" : null });
    });
  } else {
    const s = MX.S[st.target];
    if (!s) return { groups, total: 0, parts: {} };
    s.regions.slice().sort(mapCmpId).forEach(n => groups.push({ type: "port", rid: n, seas: [s.id], open: [s.id], sub: sum(n, [s.id]), far: sum.f, cut: null }));
  }
  const parts = {};
  groups.forEach(gr => { parts[gr.type] = (parts[gr.type] || 0) + (gr.cut ? 0 : gr.sub); if (!gr.cut) farN += gr.far || 0; });
  return { groups, total: Object.values(parts).reduce((a, b) => a + b, 0), parts, farN };
}
function capResultHTML(c) {
  const t = capOwnerType(), T = c.total;
  const farTxt = c.farN ? ` <span class="small">(먼 지방 ${c.farN}개는 조세 가치 2배)</span>` : "";
  if (capSt.kind === "land") {
    const line = `군사 허용량 <b class="mono">${T}</b> = 이 지역 ${c.parts.self || 0} + 육지 인접 ${c.parts.land || 0} + 바다 건너 항구 ${c.parts.sea || 0}${farTxt}`;
    if (t === "bot") {
      const conn = capSt.conn;
      let mac = "";
      if (conn === true) mac = `최대 군대 허용량: <b>무제한</b>`;
      else if (conn === false) { const v = T + 3, w = capSt.lane ? Math.max(v, 9) : v; mac = `최대 군대 허용량: <b class="mono">${w}</b> (군사 허용량 ${T} + 3${capSt.lane && v < 9 ? ", 해상 수송로로 이어져 최소 9" : ""})`; }
      return `<p>${line}</p>
        <div class="mp-q"><span class="small">이 지역이 봇 수도와 봇 도시로 끊김 없이 지상 연결되어 있는가?</span>
          <div class="seg mp-seg2" role="radiogroup"><button type="button" role="radio" data-conn="1" aria-checked="${conn === true}">예</button><button type="button" role="radio" data-conn="0" aria-checked="${conn === false}">아니오</button></div></div>
        ${conn === false ? `<div class="mp-q"><span class="small">지상 연결이 끊긴 곳을 해상 수송로가 이어 주는가?</span>
          <div class="seg mp-seg2" role="radiogroup"><button type="button" role="radio" data-lane="1" aria-checked="${capSt.lane}">예</button><button type="button" role="radio" data-lane="0" aria-checked="${!capSt.lane}">아니오</button></div></div>` : ""}
        ${mac ? `<p class="mp-big">${mac}</p>` : ""}
        <p class="small muted">1인&amp;봇 규칙서 5쪽. 군사 행동에서 해상 수송로를 한 번에 건너는 봇 유닛은 9개까지입니다.</p>`;
    }
    if (t === "npr") {
      const v = capSt.active ? Math.ceil(T / 2) : T;
      return `<p>${line}</p>
        <div class="chips">${togHTML("active", capSt.active, "PR의 활성 동맹 (절반, 올림)")}</div>
        <p class="mp-big">NPR 방어 보병 <b class="mono">${v}</b>개</p>
        ${nprNote()}
        <p class="small muted">규칙서 36쪽: NPR은 그 지역 군사 허용량만큼의 보병으로 방어하고, 종속국 지방도 셉니다. 먼 지방(먼 대륙 지역의 지방)은 병약 토큰이 놓인 지방을 빼고 조세 가치를 두 배로 칩니다 — 앱이 먼 지방만 자동으로 2배 하며, 병약 토큰이 있으면 그 지방의 ‘병약’을 켜세요. 한 차례에 같은 NPR과 전투가 여럿이면 지방 하나는 한 전투에만 기여합니다(23쪽) — 이미 쓴 지방은 ‘제외’로 표시하세요.</p>`;
    }
    return `<p>${line}</p><p class="mp-big">이 지역에 징병할 수 있는 정규·동맹 유닛 <b class="mono">${T}</b>개</p><p class="small muted">용병은 군사 허용량의 제한을 받지 않습니다(규칙서 22쪽). 여러 곳에 징병하면 지방 하나는 한 곳에만 기여합니다(23쪽).</p>`;
  }
  const line = `해군 허용량 <b class="mono">${T}</b> (이 해상 구역에 면한 항구의 조세 가치 합, 대규모 항구는 2)${farTxt}`;
  if (t === "bot") return `<p>${line}</p><p class="mp-big">봇 항구 <b class="mono">${T}</b>개 → 인간 플레이어와 해상 전투 때 자동 명중 <b class="mono">${Math.floor(T / 2)}</b></p><p class="small muted">1인&amp;봇 규칙서 5쪽: 대규모 항구는 언제나 항구 2개(규칙서 4쪽). NPR과 해상 전투에서는 대포 결과가 ‘인접한 봇 항구 수 + 2’ = <b class="mono">${T + 2}</b> 이상이면 봇이 집니다.</p>`;
  if (t === "npr") return `<p>${line}</p><p class="mp-big">NPR 방어 함선 <b class="mono">${T}</b>척</p>${nprNote()}<p class="small muted">규칙서 23·36쪽: 종속국 항구도 셉니다. 먼 지방 항구는 자동으로 조세 가치 2배(병약 토큰이 있으면 ‘병약’을 켜세요). 비활성 항구와 차례 시작 때 차단되어 있던 항구는 빼세요(항구 표시를 끄면 됩니다).</p>`;
  return `<p>${line}</p><div class="chips">${togHTML("enemyShips", capSt.enemyShips, "이 해상 구역에 적 함선 있음")}</div><p class="mp-big">${capSt.enemyShips ? "적 함선이 있는 해상 구역으로는 징병할 수 없습니다" : `이 해상 구역에 징병할 수 있는 함선 <b class="mono">${T}</b>척`}</p><p class="small muted">규칙서 23쪽: 점령된 지방은 기여하지 않습니다.</p>`;
}
/* 항구 여부: 플레이어가 바꾼 표시가 있으면 그것, 없으면 보드 자료 */
const isPort = (p, M) => { const v = (M || mapMemo()).port[p.en]; return v != null ? !!v : !!p.port; };
const portFaces = (p, seas, M) => isPort(p, M) && (!p.seas || !p.seas.length || p.seas.some(q => seas.includes(q)));
const nprNote = () => { const nm = (capSt.npr || "").trim(); if (!nm) return ""; const r = nprMatch(nm); return r ? `<p class="small muted">보드 상태에서 ${esc(realmKo(r))}(종속국 포함)의 지방을 불러왔습니다. 아래에서 고친 값이 우선합니다.</p>` : `<p class="small warnline">‘${esc(nm)}’과(와) 같은 이름의 국가를 보드 상태에서 찾지 못했습니다. 지방 표시는 직접 해야 합니다. 목록에서 이름을 고르면 보드 상태를 불러옵니다.</p>`; };
/* NPR 허용량: 고른 지역(해상 구역)에서 허용량이 0보다 큰 NPR만 — 보드 상태의 소유·종속국으로 찾는다 */
function capNprCands() {
  if (!capSt.target || !mObj(capSt.target) || typeof bHasData !== "function" || !bHasData()) return null;
  const base = mapCapCalc({ kind: capSt.kind, target: capSt.target, ownerKey: "npr:" }), seen = new Set();
  base.groups.forEach(gr => MX.R[gr.rid].provs.forEach(p => {
    if (!PV[p.en]) return;
    if ((gr.type === "sea" || gr.type === "port") && !portFaces(p, gr.open || gr.seas)) return;
    const st = provState(p.en);
    [st.own, st.vas].forEach(R => { if (R && R !== REBELS && R !== "Pirates" && !isPRRealm(R)) seen.add(R); });
  }));
  return [...seen].map(R => {
    const ko = (RL().find(r => r.en === R) || { ko: realmKo(R) }).ko, name = nprMatch(ko) === R ? ko : R;
    const c = mapCapCalc({ kind: capSt.kind, target: capSt.target, ownerKey: "npr:" + name });
    return { R, ko, name, mc: c.total, here: capSt.kind === "land" ? (c.parts.self || 0) > 0 : true };
  }).filter(x => x.mc > 0).sort((a, b) => (b.here - a.here) || (b.mc - a.mc) || a.ko.localeCompare(b.ko, "ko"));
}
function capNprFieldHTML() {
  const cur = (capSt.npr || "").trim(), cands = capNprCands(), unit = capSt.kind === "land" ? "군사 허용량" : "해군 허용량";
  const typed = `<input class="input" id="mpNpr" list="mpNprList" value="${esc(capSt.npr)}" placeholder="예: 베네치아" autocomplete="off"><datalist id="mpNprList">${RL().map(r => `<option value="${esc(r.ko)}"></option>`).join("")}</datalist>`;
  if (!cands) return `<label class="field"><span class="label">NPR 이름 (보드 상태에서 그 국가의 지방을 불러옴)</span>${typed}</label>${capSt.target ? "" : `<p class="small muted">${capSt.kind === "land" ? "지역" : "해상 구역"}을 먼저 고르면 그곳에서 허용량이 있는 NPR만 골라 보여 줍니다.</p>`}`;
  if (!cands.length && !capSt.nprType) return `<p class="small muted">보드 상태로는 이곳에서 ${unit}이 생기는 NPR이 없습니다(소유·종속국 기준, 점령된 지방 제외). 보드 상태가 실제와 다르면 이름을 직접 넣으세요.</p><label class="field"><span class="label">NPR 이름 (직접 입력)</span>${typed}</label>`;
  const opt = x => `<option value="${esc(x.name)}"${x.name === cur ? " selected" : ""}>${esc(x.ko)} · ${unit} ${x.mc}</option>`;
  const land = capSt.kind === "land", here = cands.filter(x => x.here), near = cands.filter(x => !x.here);
  /* 지역: 기본은 그 지역에 지방(종속국 포함)이 있는 NPR만. 인접 지역의 지방으로만 허용량이 생기는 NPR은 켜야 보인다 */
  const nearShown = capSt.nprNear ? near : near.filter(x => x.name === cur);
  const shown = land ? here.concat(nearShown) : cands, inList = shown.some(x => x.name === cur);
  const groups = land
    ? (here.length ? `<optgroup label="이 지역에 지방이 있는 NPR">${here.map(opt).join("")}</optgroup>` : "") + (nearShown.length ? `<optgroup label="인접 지역의 지방으로만 허용량이 생기는 NPR">${nearShown.map(opt).join("")}</optgroup>` : "")
    : `<optgroup label="이 해상 구역에 항구가 있는 NPR">${cands.map(opt).join("")}</optgroup>`;
  const extra = cur && !inList && !capSt.nprType ? `<option value="${esc(cur)}" selected>${esc(cur)} (이곳 허용량 0 · 목록 밖)</option>` : "";
  const head = land ? (here.length ? `이 지역에 지방이 있는 NPR ${here.length}곳` : "이 지역에 지방이 있는 NPR 없음") : `NPR ${cands.length}곳`;
  return `<label class="field"><span class="label">NPR (보드 상태 기준 · 소유·종속국)</span><select class="input" id="mpNprSel"><option value=""${!cur && !capSt.nprType ? " selected" : ""}>${head} — 고르세요</option>${groups}${extra}<option value="__type"${capSt.nprType ? " selected" : ""}>목록에 없음 · 직접 입력…</option></select></label>
    ${land && near.length ? `<div class="chips"><button type="button" class="mp-tog" data-tog="nprNear" aria-pressed="${!!capSt.nprNear}">인접 지역 NPR도 보기 (${near.length}곳)</button></div>` : ""}
    ${capSt.nprType ? `<label class="field"><span class="label">NPR 이름 (직접 입력)</span>${typed}</label>` : ""}`;
}
const togHTML = (k, on, label) => `<button type="button" class="mp-tog" data-tog="${k}" aria-pressed="${!!on}">${esc(label)}</button>`;
function provRowsHTML(rid, key, portCol, seas) {
  const M = mapMemo(), own = M.own[key] || {}, npr = String(key).startsWith("npr:"), far = isFarRegion(rid);
  return MX.R[rid].provs.slice().sort(mapCmpObj).map(p => {
    const v = ownVal(p, key, M), auto = own[p.en] == null && v > 0, ex = exclVal(p, key, M), pt = isPort(p, M), away = portCol && pt && seas && !portFaces(p, seas, M);
    const sz = p.s ? `<span class="mp-psz" title="보드에 인쇄된 지방 크기">${p.s === 2 ? "대" : "소"}</span>` : "";
    return `<div class="mp-row${v ? " on" : ""}${portCol && (!pt || away) ? " off" : ""}">
      <span class="mp-name">${esc(pFull(p))}${sz}${auto ? `<span class="mp-auto" title="보드 상태에서 가져온 값">보드</span>` : ""}${away ? `<small class="muted"> · ${esc(p.seas.map(mFull).join(", "))}에만 면함</small>` : ""}</span>
      <span class="mp-vals" role="group" aria-label="${esc(p.en)} 조세 가치">${[0, 1, 2].map(n => `<button type="button" data-own="${esc(p.en)}" data-v="${n}" aria-pressed="${v === n}" title="${n ? `이 국가 소유 · 조세 가치 ${n}` : "이 국가 소유 아님"}">${n || "–"}</button>`).join("")}</span>
      ${portCol ? `<button type="button" class="mp-mini" data-port="${esc(p.en)}" aria-pressed="${pt}">항구</button>` : ""}
      ${v ? `<button type="button" class="mp-mini" data-excl="${esc(p.en)}" aria-pressed="${ex}" title="점령됨 또는 이번 차례에 다른 전투·징병에 이미 씀">제외</button>` : ""}
      ${v && npr && far ? `<button type="button" class="mp-mini" data-sick="${esc(p.en)}" aria-pressed="${!!M.sick[p.en]}" title="병약 토큰이 있는 먼 지방은 2배로 치지 않음">병약</button>` : ""}
    </div>`;
  }).join("");
}
function capBodyHTML() {
  const owners = mapOwners();
  if (!capSt.owner || !owners.some(o => o.k === capSt.owner)) capSt.owner = owners[0].k;
  const key = capOwnerKey(), M = mapMemo();
  const tgtSel = capSt.kind === "land"
    ? `<select class="input" id="mpTarget">${regionOptionsHTML(capSt.target, { blank: "지역을 고르세요" })}</select>`
    : `<select class="input" id="mpTarget"><option value="">해상 구역을 고르세요</option>${seaOptionsHTML(capSt.target)}</select>`;
  let h = `<div class="seg" role="radiogroup" aria-label="계산 대상"><button type="button" role="radio" data-kind="land" aria-checked="${capSt.kind === "land"}">지역 · 군사 허용량</button><button type="button" role="radio" data-kind="sea" aria-checked="${capSt.kind === "sea"}">해상 구역 · 해군 허용량</button></div>
    <label class="field"><span class="label">국가</span><select class="input" id="mpOwner">${owners.map(o => `<option value="${o.k}"${o.k === capSt.owner ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>
    <label class="field"><span class="label">${capSt.kind === "land" ? "계산할 지역" : "계산할 해상 구역"}</span>${tgtSel}</label>
    ${capSt.owner === "npr" ? capNprFieldHTML() : ""}`;
  if (!capSt.target || !mObj(capSt.target)) return h + `<p class="small muted">지역을 고르면 그 지역과 육지로 인접한 지역, 바다로 이어진 지역의 지방 목록이 나옵니다. 이 국가가 소유한 지방에 조세 가치(소규모 1, 대규모 2)를 표시하세요. 표시는 이 게임에 저장되어 다음 계산 때 다시 불러옵니다.</p>`;
  const c = mapCapCalc({ kind: capSt.kind, target: capSt.target, ownerKey: key });
  h += `<div class="mp-result" aria-live="polite">${capResultHTML(c)}</div>`;
  if (capSt.kind === "land") {
    const r = MX.R[capSt.target], hostS = M.hostS[key] || {};
    if (r.sea.length) h += `<div class="mp-q"><span class="small">이 지역 항구가 면한 해상 구역 — 적 함선이 있거나 차단된 곳을 ‘적대’로 표시</span><div class="chips">${r.sea.slice().sort(mapCmpId).map(s => `<button type="button" class="mp-tog" data-hosts="${s}" aria-pressed="${!!hostS[s]}">${esc(mFull(s))}${hostS[s] ? " · 적대" : ""}</button>`).join("")}</div></div>`;
  }
  const hostR = M.hostR[key] || {};
  const TYPE_KO = { self: "이 지역", land: "육지로 인접", sea: "바다 건너 · 항구만", port: "이 해상 구역에 면한 지역 · 항구만" };
  c.groups.forEach(gr => {
    const isOpen = capSt.open[gr.rid] != null ? capSt.open[gr.rid] : (gr.type === "self" || gr.type === "land" || gr.sub > 0);
    h += `<details class="mp-grp${gr.cut ? " cut" : ""}" data-grp="${gr.rid}"${isOpen ? " open" : ""}>
      <summary><span class="mp-gname">${esc(mFull(gr.rid))}</span><span class="mp-gmeta">${TYPE_KO[gr.type]} · ${gr.cut ? `제외: ${esc(gr.cut)}` : `소계 ${gr.sub}`}</span></summary>
      <div class="mp-gbody">
        ${gr.type === "self" ? `<p class="small muted">적대 유닛이 있어도 이 지역 안의 지방은 그대로 셉니다(규칙서 23쪽).</p>` : ""}
        ${gr.type === "land" || gr.type === "sea" ? `<div class="chips"><button type="button" class="mp-tog" data-hostr="${gr.rid}" aria-pressed="${!!hostR[gr.rid]}">이 지역에 적대 유닛 있음</button></div>` : ""}
        ${gr.type === "sea" ? `<p class="small muted">공유 해상: ${gr.seas.map(s => esc(mFull(s))).join(", ")} — 그 해상 구역에 면한 항구만 셉니다(보드 자료). 비활성·차단된 항구는 ‘항구’를 끄세요.</p>` : ""}
        ${gr.type === "port" ? `<p class="small muted">이 해상 구역에 면한 항구만 셉니다(보드 자료). 비활성·차단된 항구는 ‘항구’를 끄세요.</p>` : ""}
        ${provRowsHTML(gr.rid, key, gr.type === "sea" || gr.type === "port", gr.open)}
      </div></details>`;
  });
  h += `<div class="rulebox"><b>계산 기준 · 규칙서 22–23쪽</b><ul>
    <li>그 지역과 육지로 인접한 지역에 있는 이 국가(종속국 포함) 지방의 조세 가치 합입니다. 해당 지역이 면한 비적대 해상 구역에 면한 항구도 더합니다.</li>
    <li>점령된 지방은 기여하지 않습니다. 적대 유닛이 있는 지역의 지방은 그 지역 자신의 계산에만 기여합니다.</li>
    <li>바다로만 이어진 지역의 항구는 두 지역을 잇는 해상 구역이 모두 적대이면 빠집니다.</li>
    <li>중앙 지도의 항구 여부와 항구가 면한 해상 구역은 1444 보드 그림에서 옮긴 자료로 미리 채웁니다(경계선 위 항구는 양쪽 모두).</li>
    <li>소유·조세 가치는 보드 상태(지역 찾기 탭에서 지방을 눌러 고침)에서 가져오고, ‘보드’ 표시가 붙습니다. 여기서 직접 바꾼 값이 우선합니다. 보드 상태에서 점령된 지방은 자동으로 ‘제외’됩니다.</li>
  </ul></div>`;
  return h;
}

/* ---------- 영향력 순서 (1인&봇 규칙서 3·4쪽) ---------- */
const infSt = { mode: "short", bot: null, need: 1, used: 0, avail: null, cap: null, add: "" };
/* 보드 상태 목록에서 ‘빼기’는 보드 영향력을 지우지 않고 이 목록의 후보에서만 뺀다 (봇별) */
infSt.excl = {};
const infExcl = () => (infSt.excl[infSt.bot] = infSt.excl[infSt.bot] || []);
/* 보드 상태가 있으면 큐브 부족·잃을 때 목록은 보드 상태의 이 봇 영향력에서 만든다(여기서 바꾼 값은 보드 상태에 기록) */
const infBoard = () => typeof bHasData === "function" && bHasData() && infSt.mode !== "place";
function infRows() { if (infBoard()) return infBoardRows(); const M = mapMemo(); return (M.inf[infSt.bot] = M.inf[infSt.bot] || []); }
function infBoardRows() {
  const B = natRealm(infSt.bot), b = bx(), allyN = {}, marN = {};
  Object.entries(b.rel).forEach(([N, o]) => { const r = o[B], rid = r && capRegion(N); if (!rid) return; if (r.a) (allyN[rid] = allyN[rid] || []).push(N); if (r.m) (marN[rid] = marN[rid] || []).push(N); });
  const ex = infExcl();
  return Object.keys(b.inf).filter(rid => MX.R[rid] && infAt(rid, B) > 0 && !ex.includes(rid)).map(rid => ({ r: rid, n: infAt(rid, B), tax: regionTaxNow(rid), ally: !!allyN[rid], allyTax: allyN[rid] ? Math.min(...allyN[rid].map(nprTax)) : 0, mar: !!marN[rid], allyNames: allyN[rid] || [], marNames: marN[rid] || [], _b: true }));
}
function mapInfOrder(st, rows) {
  const steps = [], skipped = [];
  let left = st.need;
  const take = (label, have, sub) => { if (left <= 0 || have <= 0) return; const n = Math.min(left, have); left -= n; steps.push({ label, n, sub }); };
  const cmp = (a, b) => mapCmpId(a.r, b.r);
  if (st.mode === "short") {
    const dist = st.cap ? mapDistFrom(st.cap) : {};
    const dv = r => dist[r.r] == null ? Infinity : dist[r.r];
    take("봇 매트의 사용 봇 파워 큐브", st.used, "1단계");
    rows.filter(r => !r.ally && !r.mar).sort((a, b) => (dv(b) - dv(a)) || cmp(a, b))
      .forEach(r => take(`${mFull(r.r)}의 영향력`, r.n, `2단계 · 동맹·왕실 결혼 없는 지역 · 수도에서 ${dv(r) === Infinity ? "연결 없음" : dv(r) + "칸"}`));
    rows.filter(r => r.ally).sort((a, b) => ((a.allyTax || 0) - (b.allyTax || 0)) || cmp(a, b))
      .forEach(r => take(`${mFull(r.r)}의 영향력`, r.n, `3단계 · 동맹 지역 · 동맹국 기본 조세 ${r.allyTax || 0}`));
    rows.filter(r => !r.ally && r.mar).forEach(r => skipped.push(`${mFull(r.r)}: 왕실 결혼만 있는 지역은 회수 대상이 아닙니다`));
    take("가용 봇 파워 큐브", st.avail || 0, "4단계");
  } else {
    rows.slice().sort((a, b) => ((a.tax || 0) - (b.tax || 0)) || cmp(a, b))
      .forEach(r => take(`${mFull(r.r)}의 영향력`, r.n, `지역 조세 가치 ${r.tax || 0}`));
  }
  return { steps, left, skipped };
}
function infBodyHTML() {
  const g = state.game;
  if (!infSt.bot || !g.botPlayers.some(b => b.nation === infSt.bot)) infSt.bot = g.botPlayers[0] ? g.botPlayers[0].nation : null;
  if (!infSt.bot) return `<p class="small muted">봇이 없는 게임입니다.</p>`;
  const b = g.botPlayers.find(o => o.nation === infSt.bot);
  if (infSt.avail == null) infSt.avail = b.bpLeft || 0;
  if (infSt.cap == null) infSt.cap = MAP.caps[infSt.bot] || "";
  const modeSeg = `<div class="seg" role="radiogroup" aria-label="상황">${[["short", "큐브 부족"], ["loss", "잃을 때"], ["place", "놓을 때"]].map(([k, l]) => `<button type="button" role="radio" data-imode="${k}" aria-checked="${infSt.mode === k}">${l}</button>`).join("")}</div>`;
  if (infSt.mode === "place") return modeSeg + placeBodyHTML(b);
  const rows = infRows(), short = infSt.mode === "short";
  let h = `${modeSeg}
    <p class="small muted">${short ? "1인&봇 규칙서 4쪽 ‘토큰 제한’: 봇이 봇 파워를 얻거나 영향력을 놓아야 하는데 공급처에 큐브가 없을 때 어디서 가져오는지 정리합니다." : "1인&봇 규칙서 3쪽 ‘봇 선택 과정’: 봇에게 직접 해가 되는 효과는 조세 가치가 가장 낮은 지역부터, 동률이면 " + SORT_WORD() + "으로 고릅니다. 파문(가톨릭 지역), 제국 영방국 공격(HRE 지역)처럼 효과가 지정한 지역만 넣으세요."}</p>
    <label class="field"><span class="label">봇</span><select class="input" id="mpInfBot">${g.botPlayers.map(o => `<option value="${esc(o.nation)}"${o.nation === infSt.bot ? " selected" : ""}>${esc(natName(o))}봇</option>`).join("")}</select></label>
    <div class="mp-nums">
      <label class="field"><span class="label">${short ? "필요한 큐브" : "제거할 영향력"}</span>${numSel("need", infSt.need, 1, 15)}</label>
      ${short ? `<label class="field"><span class="label">사용 봇 파워 큐브</span>${numSel("used", infSt.used, 0, 30)}</label><label class="field"><span class="label">가용 봇 파워</span>${numSel("avail", infSt.avail, 0, 30)}</label>` : ""}
    </div>
    ${short ? `<label class="field"><span class="label">봇 수도 지역 (거리 기준)</span><select class="input" id="mpCap">${regionOptionsHTML(infSt.cap, { blank: "고르세요" })}</select></label>` : ""}`;
  const res = mapInfOrder(infSt, rows);
  h += `<div class="mp-result" aria-live="polite"><b class="small">${short ? "가져오는 순서" : "제거하는 순서"}</b>
    ${res.steps.length ? `<ol class="mp-order">${res.steps.map(s => `<li><span>${esc(s.label)} <b class="mono">${s.n}</b>개</span><span class="small muted">${esc(s.sub)}</span></li>`).join("")}</ol>` : `<p class="small muted">아래에 봇 영향력이 있는 지역을 넣으세요.</p>`}
    ${res.left > 0 && res.steps.length ? `<p class="small warnline">${res.left}개가 모자랍니다. ${short ? "더 가져올 곳이 없습니다." : "넣은 지역의 영향력을 모두 제거해도 모자랍니다."}</p>` : ""}
    ${res.skipped.map(s => `<p class="small muted">${esc(s)}</p>`).join("")}</div>`;
  h += `<div class="mp-q"><span class="label">봇 영향력이 있는 지역</span>
    ${infBoard() ? `<p class="small muted">보드 상태의 영향력·동맹·왕실 결혼을 씁니다. − / + 로 바꾼 영향력은 보드 상태에 기록됩니다. ‘빼기’는 이 계산의 후보에서만 빼고 보드 영향력은 건드리지 않습니다(효과가 지정한 지역만 남길 때). 동맹·왕실 결혼은 지역 찾기에서 그 NPR 수도를 눌러 고칩니다.</p>` : ""}
    <select class="input" id="mpInfAdd">${regionOptionsHTML("", { blank: "지역 추가…" })}</select>
    <span class="small muted">지도에서 지역을 누르면 영향력 +1, 우클릭(휴대폰은 길게 누르기)하면 −1이고 0이 되면 빠집니다.</span></div>`;
  const dist = short && infSt.cap ? mapDistFrom(infSt.cap) : null;
  const exl = infBoard() ? infExcl().filter(rid => infAt(rid, natRealm(infSt.bot)) > 0) : [];
  if (exl.length) h += `<p class="small muted mp-excl">후보에서 뺀 지역 (보드 영향력은 그대로): ${exl.map(rid => `<button type="button" class="mp-chip" data-iback="${rid}" aria-label="${esc(mFull(rid))} 후보에 다시 넣기">${esc(mObj(rid).ko)} ${infAt(rid, natRealm(infSt.bot))} ↺</button>`).join("")} <button type="button" class="mp-mini" data-iback="*">모두 되돌리기</button></p>`;
  h += rows.map((r, i) => `<div class="mp-irow">
      <div class="mp-ihead"><span class="mp-name">${esc(mFull(r.r))}${dist ? `<span class="small muted"> · 수도에서 ${dist[r.r] == null ? "연결 없음" : dist[r.r] + "칸"}</span>` : ""}</span><button type="button" class="mp-mini" data-irm="${i}" aria-label="${esc(mFull(r.r))} 빼기">빼기</button></div>
      <div class="mp-icells">
        <span class="small">영향력</span>${stepHTML("inf", "n", i, r.n || 0, mFull(r.r) + " 영향력")}
        ${r._b ? (short ? `<span class="small">${r.ally ? `동맹: ${esc(r.allyNames.map(realmKo).join(", "))}(기본 조세 ${r.allyTax})` : "동맹 없음"} · ${r.mar ? `왕실 결혼: ${esc(r.marNames.map(realmKo).join(", "))}` : "왕실 결혼 없음"}</span>` : `<span class="small">지역 조세 가치 ${r.tax}</span>`)
        : short ? `<button type="button" class="mp-tog" data-iflag="ally" data-i="${i}" aria-pressed="${!!r.ally}">봇 동맹</button>
          ${r.ally ? `<label class="small">동맹국 기본 조세 ${numSel("allyTax", r.allyTax || 0, 0, 40, i)}</label>` : ""}
          <button type="button" class="mp-tog" data-iflag="mar" data-i="${i}" aria-pressed="${!!r.mar}">봇 왕실 결혼</button>`
        : `<label class="small">지역 조세 가치 ${numSel("tax", r.tax != null ? r.tax : regTax(r.r), 0, 20, i)}</label>`}
      </div></div>`).join("");
  h += `<div class="rulebox"><b>${short ? "토큰 제한 순서 · 1인&봇 규칙서 4쪽" : "선택 기준 · 1인&봇 규칙서 3쪽"}</b><ul>${short
    ? `<li>1) 봇 매트의 사용 봇 파워 큐브 → 2) 이 봇의 동맹·왕실 결혼이 없는 지역의 영향력(봇 수도에서 먼 지역부터) → 3) 그런 지역이 없으면 동맹 지역 중 기본 조세가 가장 낮은 곳 → 4) 가용 봇 파워 큐브.</li>
       <li>‘먼 지역’의 칸 수는 앱의 해석입니다: 지역과 해상 구역을 각각 한 칸으로 세어 가장 짧은 길을 잽니다. 동률은 ${SORT_WORD()}입니다.</li>
       <li>3단계의 ‘기본 조세’는 동맹국의 기본 조세 수입으로 읽었습니다. 규칙서 문구가 ‘동맹 지역 중 기본 조세가 가장 낮은 지역’이라 해석이 갈릴 수 있습니다.</li>`
    : `<li>지역 조세 가치는 그 지역 모든 지방의 조세 가치 합입니다(소규모 1, 대규모 2). 기본값은 보드에 인쇄된 지방 크기의 합(먼 대륙은 지방 수)이니, 도시를 키운 곳은 올리세요.</li>
       <li>왕실 결혼 토큰은 영향력 하나로 치지만 제거할 수 없습니다(규칙서 32쪽).</li>`}</ul></div>`;
  return h;
}
/* − 숫자 + (0–5). list: "inf" = 큐브 부족·잃을 때 목록, "pl" = 놓을 때 목록 */
const stepHTML = (list, k, i, v, label) => `<span class="mp-step" role="group" aria-label="${esc(label)}"><button type="button" data-step="-1" data-sl="${list}" data-sk="${k}" data-i="${i}" aria-label="${esc(label)} 줄이기"${v <= 0 ? " disabled" : ""}>−</button><b class="mono" aria-live="polite">${v}</b><button type="button" data-step="1" data-sl="${list}" data-sk="${k}" data-i="${i}" aria-label="${esc(label)} 늘리기"${v >= 5 ? " disabled" : ""}>+</button></span>`;
const numSel = (k, v, min, max, i) => `<select class="input sm mp-num" data-num="${k}"${i != null ? ` data-i="${i}"` : ""}>${Array.from({ length: max - min + 1 }, (_, j) => min + j).map(n => `<option value="${n}"${n === v ? " selected" : ""}>${n}</option>`).join("")}</select>`;

/* ---------- 봇이 영향력을 놓을 때 (1인&봇 규칙서 3·11쪽, 규칙서 15·32·40쪽) ---------- */
const PL_SITS = [
  ["act", "외교 행동: 대상 지역에 영향력 2개 (수도 우선)"],
  ["pay", "외교 행동: 봇 파워 2를 내고 대상 국가 지역에 2개"],
  ["free", "외교 행동: 이번 차례에 놓지 않은 지역에 2개"],
  ["covert", "외교 행동(첩보): 상대 영향력 2개를 봇 영향력으로 교체"],
  ["event", "이벤트로 영향력을 얻거나 놓음"]
];
const plSt = { sit: "act", target: "", bonus: null, opp: { present: {}, war: null, die: null }, oppBot: null, undo: null };
/* 흐름 단계 중 넘길 때 앱이 스스로 보드에 영향력을 놓는 곳 (app_board.js STEP_APPLY) — 지도 도구에서 또 반영하면 두 번 놓인다 */
const PL_AUTO = { "diplomacy.addInf": "act", "diplomacy.pay2": "pay", "diplomacy.add2free": "free", "diplomacy.covert": "covert", "diplomacy.allyInf": "act" };
const plAutoNode = () => { if (typeof F !== "function" || !F() || F().result) return ""; const k = `${topFrame().chart}.${F().node}`; return PL_AUTO[k] ? k : ""; };
/* 누구의 영향력인가(3쪽): 한 명으로 정해지면 그 국가 */
function plOppRealm() {
  const o = plSt.opp, opps = plOpponents(state.game), cands = opps.filter(p => o.present[p.id]), war = cands.filter(p => o.war && o.war[p.id]), pool = war.length ? war : cands;
  let id = pool.length === 1 ? pool[0].id : "";
  /* 여럿이면 주사위 기준(1–3 위신, 4–6 조세 수입)으로 한 명이 정해질 때만 */
  if (!id && pool.length > 1 && o.die != null && typeof oppTop === "function") { const r = oppTop(oppVals(pool.map(p => p.id), x => x), o.die <= 3); if (r && !r.tie) id = r.top[0].id; }
  if (!id) return "";
  return id.startsWith("bot:") ? natRealm(id.slice(4)) : keyRealm(id);
}
/* 계산한 순서를 보드 상태에 반영 (지역당 5개 제한은 지금 보드 상태로 다시 확인) */
function plApply(bonus) {
  if (!(typeof bHasData === "function" && bHasData())) { toast("보드 상태가 없어 반영할 수 없습니다."); return; }
  const B = natRealm(infSt.bot), sit = plSt.sit, rows = plRows(), res = mapPlaceOrder({ sit }, rows, bonus), opp = plOppRealm();
  if (!res.steps.length) { toast("반영할 것이 없습니다."); return; }
  if (sit === "covert" && !opp) { toast("‘누구의 영향력인가’에서 상대를 한 명으로 정하세요."); return; }
  const before = JSON.parse(JSON.stringify(bx().inf)), done = [], short = [];
  res.steps.forEach(st => {
    if (sit === "covert") { const t = Math.min(st.n, infAt(st.r, opp)); if (t) { setInf(st.r, opp, infAt(st.r, opp) - t); setInf(st.r, B, infAt(st.r, B) + t); done.push(`${mObj(st.r).ko} ${t}`); } if (t < st.n) short.push(`${mObj(st.r).ko} ${st.n - t}`); return; }
    let room = Math.max(0, 5 - infTotal(st.r));
    if (sit === "event" && st.n > room && opp) { const d = Math.min(st.n - room, infAt(st.r, opp)); if (d) { setInf(st.r, opp, infAt(st.r, opp) - d); room += d; } }
    const t = Math.min(st.n, room);
    if (t) { setInf(st.r, B, infAt(st.r, B) + t); done.push(`${mObj(st.r).ko} ${t}`); }
    if (t < st.n) short.push(`${mObj(st.r).ko} ${st.n - t}`);
  });
  plSt.undo = { inf: before, label: `${natName(state.game.botPlayers.find(b => b.nation === infSt.bot))}봇 ${sit === "covert" ? "교체" : "영향력"} ${done.join(", ") || "없음"}` };
  rows.length = 0; mapSave();
  toast(`보드 상태에 반영했습니다: ${done.join(", ") || "없음"}${short.length ? ` · 자리가 없어 못 놓음: ${short.join(", ")}` : ""}`);
}
function plRows() { const M = mapMemo(); return (M.place[infSt.bot] = M.place[infSt.bot] || []); }
const plTax = r => r.tax != null ? r.tax : regTax(r.r);
/* 놓을 때 후보 지역: 보드 상태가 있으면 지금 영향력(모두)·상대 영향력·지역 조세 가치를 보드 상태에서 채운다 */
function plFresh(rid) {
  const r = { r: rid, cur: 0, opp: 0, tax: regTax(rid), grp: "tgt", n: 0 };
  if (typeof bHasData === "function" && bHasData()) { const B = natRealm(infSt.bot); r.cur = Math.min(5, infTotal(rid)); r.opp = oppInfAt(rid, B); r.tax = regionTaxNow(rid); }
  return r;
}
function mapPlaceOrder(st, rows, bonus) {
  const byName = (a, b) => mapCmpId(a.r, b.r);
  const out = { steps: [], left: 0, notes: [] };
  if (st.sit === "event") {
    rows.forEach(r => { const n = r.n || 0; if (!n) return; const space = Math.max(0, 5 - (r.cur || 0)); out.steps.push({ r: r.r, n, discard: Math.max(0, n - space), sub: `지금 ${r.cur || 0}개 · 빈자리 ${space}` }); });
    return out;
  }
  if (st.sit === "covert") {
    let left = 2;
    rows.filter(r => (r.opp || 0) > 0).sort((a, b) => ((b.cap ? 1 : 0) - (a.cap ? 1 : 0)) || (plTax(b) - plTax(a)) || byName(a, b))
      .forEach(r => { if (left <= 0) return; const n = Math.min(left, r.opp); left -= n; out.steps.push({ r: r.r, n, sub: `${r.cap ? "대상 수도 지역 · " : ""}상대 영향력 ${r.opp}개 중` }); });
    out.left = left;
    return out;
  }
  let list;
  if (st.sit === "act") list = rows.slice().sort((a, b) => ((b.cap ? 1 : 0) - (a.cap ? 1 : 0)) || (plTax(b) - plTax(a)) || byName(a, b));
  else if (st.sit === "pay") list = rows.slice().sort((a, b) => (plTax(b) - plTax(a)) || byName(a, b));
  else list = rows.filter(r => !r.done).sort((a, b) => (((a.grp === "near") ? 1 : 0) - ((b.grp === "near") ? 1 : 0)) || (plTax(b) - plTax(a)) || byName(a, b));
  const base = 2, extra = st.sit === "free" ? 0 : bonus, add = {}, addBase = {};
  let placed = 0;
  for (let k = 0; k < base + extra; k++) {
    const isExtra = k >= base;
    const r = list.find(q => (q.cur || 0) + (add[q.r] || 0) < 5 && (isExtra || (addBase[q.r] || 0) < 2));
    if (!r) break;
    add[r.r] = (add[r.r] || 0) + 1; if (!isExtra) addBase[r.r] = (addBase[r.r] || 0) + 1; placed++;
  }
  list.forEach(r => { if (!add[r.r]) return; const ex = add[r.r] - (addBase[r.r] || 0);
    out.steps.push({ r: r.r, n: add[r.r], sub: [r.cap && st.sit === "act" ? "대상 수도 지역" : "", st.sit === "free" ? (r.grp === "near" ? "봇에게 인접한 지역" : "대상의 지역") : "", `지역 조세 가치 ${plTax(r)}`, `놓은 뒤 ${(r.cur || 0) + add[r.r]}/5`, ex ? `외교 발상 추가분 ${ex}개 포함` : ""].filter(Boolean).join(" · ") }); });
  out.left = base + extra - placed;
  return out;
}
/* 1인&봇 규칙서 3쪽 ‘상대 플레이어 선택’: 봇과 전쟁 중인 상대 우선, 없거나 여럿이면 주사위(1–3 위신, 4–6 조세 수입), 동률은 인간 플레이어 → 무작위 */
function plOpponents(g) {
  const out = humanNames(g).map((h, i) => ({ id: "human:" + i, label: h.replace(/ \(인간\)$/, "") }));
  g.botPlayers.filter(b => b.nation !== infSt.bot).forEach(b => out.push({ id: botId(b.nation), label: natName(b) + "봇" }));
  return out;
}
function plOppHTML(g) {
  const o = plSt.opp, opps = plOpponents(g);
  if (plSt.oppBot !== infSt.bot) { plSt.oppBot = infSt.bot; o.present = {}; o.die = null; o.war = null; }
  if (!o.war) { o.war = {}; const w = warsOf(g, botId(infSt.bot)); opps.forEach(p => { if (w.includes(p.id)) o.war[p.id] = true; }); }
  const cands = opps.filter(p => o.present[p.id]), war = cands.filter(p => o.war[p.id]);
  let res = "";
  if (!cands.length) res = `<span class="small muted">그 지역에 영향력이 있는 상대를 표시하세요.</span>`;
  else {
    const pool = war.length ? war : cands;
    if (pool.length === 1) res = `<b>${esc(pool[0].label)}</b>의 영향력${war.length ? " (봇과 전쟁 중인 상대)" : " (그 지역에 있는 유일한 상대)"}`;
    else if (o.die == null) res = `<span class="small">${war.length ? "전쟁 중인 상대가 여럿입니다" : "전쟁 중인 상대가 없습니다"}. 주사위로 기준을 정합니다.</span> <button type="button" class="mp-mini" data-opproll="1">주사위 굴리기</button>`;
    else res = `주사위 <b class="mono">${o.die}</b> → ${esc(pool.map(p => p.label).join(", "))} 중 <b>${o.die <= 3 ? "위신이 가장 높은" : "조세 수입이 가장 높은"}</b> 상대의 영향력. 동률이면 인간 플레이어, 그다음은 무작위. <button type="button" class="mp-mini" data-opproll="1">다시 굴리기</button>`;
  }
  const vals = cands.length && o.die != null && (war.length ? war : cands).length > 1 && typeof oppValsHTML === "function" ? oppValsHTML(oppVals((war.length ? war : cands).map(p => p.id), id => (opps.find(p => p.id === id) || {}).label || id), o.die <= 3) : "";
  return `<div class="mp-q mp-opp"><span class="label">누구의 영향력인가 · 1인&amp;봇 규칙서 3쪽</span>
    ${opps.map(p => `<div class="mp-oprow"><span class="mp-name">${esc(p.label)}</span><button type="button" class="mp-tog" data-oppp="${p.id}" aria-pressed="${!!o.present[p.id]}">영향력 있음</button><button type="button" class="mp-tog" data-oppw="${p.id}" aria-pressed="${!!o.war[p.id]}">봇과 전쟁 중</button></div>`).join("")}
    <p class="small">${res}</p>${vals}</div>`;
}
function placeBodyHTML(b) {
  const g = state.game, rows = plRows(), sit = plSt.sit;
  const defBonus = b.diploIdeas >= 3 ? 2 : b.diploIdeas >= 1 ? 1 : 0;
  const bonus = plSt.bonus == null ? defBonus : plSt.bonus;
  const realms = realmCapList().slice().sort((x, y) => x[0].localeCompare(y[0], "ko"));
  let h = `<label class="field"><span class="label">상황</span><select class="input" id="mpPlSit">${PL_SITS.map(([k, l]) => `<option value="${k}"${k === sit ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
    <label class="field"><span class="label">봇</span><select class="input" id="mpInfBot">${g.botPlayers.map(o => `<option value="${esc(o.nation)}"${o.nation === infSt.bot ? " selected" : ""}>${esc(natName(o))}봇</option>`).join("")}</select></label>`;
  if (sit !== "event") h += `<label class="field"><span class="label">대상 국가 (수도 지역을 표시하는 데 씀)</span><select class="input" id="mpPlTarget"><option value="">고르세요</option>${realms.map(([ko, en, rid], i) => `<option value="${esc(en)}"${en === plSt.target ? " selected" : ""}>${esc(ko)} · 수도 ${esc(mObj(rid) ? mObj(rid).ko : rid)}</option>`).join("")}</select></label>`;
  if (sit === "act" || sit === "pay") h += `<div class="mp-nums"><label class="field"><span class="label">외교 발상 추가분</span>${plNum("bonus", bonus, 0, 2)}</label></div><p class="small muted">외교 발상 ${b.diploIdeas || 0}개 기준 +${defBonus}. 봇 공급처에 큐브가 없으면 0으로 바꾸고 ‘큐브 부족’을 보세요.</p>`;
  const res = mapPlaceOrder({ sit }, rows, bonus);
  const verb = sit === "covert" ? "교체" : "놓기";
  h += `<div class="mp-result" aria-live="polite"><b class="small">${sit === "event" ? "지역별 처리" : sit === "covert" ? "교체하는 곳" : "놓는 순서"}</b>
    ${res.steps.length ? `<ol class="mp-order">${res.steps.map(st => `<li><span>${esc(mFull(st.r))} — ${sit === "covert" ? "상대 영향력" : "봇 영향력"} <b class="mono">${st.n}</b>개 ${verb}${st.discard ? `, 그 전에 상대 영향력 <b class="mono">${st.discard}</b>개를 버림` : ""}</span><span class="small muted">${esc(st.sub)}</span></li>`).join("")}</ol>` : `<p class="small muted">아래에 ${sit === "event" ? "이벤트가 지정한 지역" : sit === "free" ? "후보 지역(대상의 지역과 봇에게 인접한 지역)" : "대상 국가가 지방을 가진 지역"}을 넣으세요.</p>`}
    ${res.left > 0 && res.steps.length ? `<p class="small warnline">${res.left}개는 ${sit === "covert" ? "교체할 상대 영향력이 없습니다" : "놓을 빈자리가 없습니다"}.${sit === "act" ? " 처음부터 빈자리가 없었다면 차트의 ‘대상 지역에 빈 공간이 있는가?’가 아니오이므로 첩보 행동으로 갑니다." : ""}</p>` : ""}
    ${res.left > 0 && !res.steps.length && rows.length ? `<p class="small warnline">${sit === "covert" ? "교체할 상대 영향력이 없습니다." : "놓을 빈자리가 없습니다."}</p>` : ""}
    ${plApplyHTML(res, bonus)}</div>`;
  if (sit === "covert" || (sit === "event" && res.steps.some(st => st.discard))) h += plOppHTML(g);
  h += `<div class="mp-q"><span class="label">${sit === "event" ? "이벤트가 지정한 지역" : "후보 지역"}</span><select class="input" id="mpPlAdd">${regionOptionsHTML("", { blank: "지역 추가…" })}</select>
    <span class="small muted">지도에서 지역을 누르면 ${sit === "covert" ? "상대 영향력" : sit === "event" ? "놓을 개수" : "지금 영향력"} +1${sit === "covert" || sit === "event" ? "" : "(처음 누르면 0개로 추가)"}, 우클릭(휴대폰은 길게 누르기)하면 −1이고 ${sit === "covert" || sit === "event" ? "0이 되면" : "0에서 한 번 더 하면"} 빠집니다.</span></div>`;
  h += rows.map((r, i) => `<div class="mp-irow">
      <div class="mp-ihead"><span class="mp-name">${esc(mFull(r.r))}${r.cap ? `<span class="small muted"> · 대상 수도 지역</span>` : ""}</span><button type="button" class="mp-mini" data-plrm="${i}" aria-label="${esc(mFull(r.r))} 빼기">빼기</button></div>
      <div class="mp-icells">
        ${sit === "covert" ? `<span class="small">상대 영향력</span>${stepHTML("pl", "opp", i, r.opp || 0, mFull(r.r) + " 상대 영향력")}` : `<span class="small">지금 영향력(모두)</span>${stepHTML("pl", "cur", i, r.cur || 0, mFull(r.r) + " 지금 영향력")}`}
        ${sit === "event" ? `<span class="small">놓을 개수</span>${stepHTML("pl", "n", i, r.n || 0, mFull(r.r) + " 놓을 개수")}` : `<label class="small">지역 조세 가치 ${plNum("tax", plTax(r), 0, 20, i)}</label>`}
        ${sit === "act" || sit === "covert" ? `<button type="button" class="mp-tog" data-plflag="cap" data-i="${i}" aria-pressed="${!!r.cap}">대상 수도 지역</button>` : ""}
        ${sit === "free" ? `<button type="button" class="mp-tog" data-plgrp="${r.grp === "near" ? "tgt" : "near"}" data-i="${i}" aria-pressed="${r.grp === "near"}">${r.grp === "near" ? "봇에게 인접한 지역" : "대상의 지역"}</button><button type="button" class="mp-tog" data-plflag="done" data-i="${i}" aria-pressed="${!!r.done}">이번 차례에 이미 놓음</button>` : ""}
      </div></div>`).join("");
  const rules = {
    act: [`대상의 수도 지역을 먼저 채우고, 그다음은 봇에게 직접 이득이 되는 선택이므로 지역 조세 가치가 높은 곳부터, 동률이면 ${SORT_WORD()}입니다(1인&봇 규칙서 3·11쪽).`, "기본 2개는 한 지역에 2개까지(규칙서 15쪽), 외교 발상 추가분은 이 제한을 무시합니다(11쪽 주석 3)."],
    pay: [`차트에 수도 우선 지시가 없어 지역 조세 가치가 높은 곳부터, 동률이면 ${SORT_WORD()}로 놓습니다(3쪽).`, "기본 2개는 한 지역에 2개까지, 외교 발상 추가분은 이 제한을 무시합니다."],
    free: ["이번 차례에 봇 영향력을 놓지 않은 지역만 씁니다. 대상의 지역을 먼저, 그다음 봇에게 인접한 지역입니다(11쪽).", `같은 묶음 안에서는 지역 조세 가치가 높은 곳부터, 동률이면 ${SORT_WORD()}입니다. 외교 발상 추가분은 없습니다.`],
    covert: ["대상 지역 안의 상대 영향력 2개를 봇 영향력으로 바꿉니다. 대상의 수도 지역이 먼저입니다(11쪽).", "첩보 행동이므로 인간 플레이어는 방첩 행동 카드로 무효화할 수 있습니다."],
    event: ["그 지역에 NPR이나 종속국이 소유한 지방이 하나 이상 있어야 놓을 수 있습니다(규칙서 40쪽).", "지역당 5개 제한에 걸리면 필요한 만큼 상대 영향력을 버리고 자리를 만들 수 있습니다(40쪽). 누구 것을 버리는지는 위의 ‘누구의 영향력인가’로 정합니다."]
  }[sit];
  h += `<div class="rulebox"><b>기준</b><ul>${rules.map(t => `<li>${esc(t)}</li>`).join("")}<li>지역당 영향력은 5개까지이고, 왕실 결혼 토큰은 이 5개에 세지 않습니다(규칙서 32쪽). 모든 지방을 플레이어 국가가 소유한 지역과 먼 대륙에는 놓을 수 없습니다.</li></ul></div>`;
  return h;
}
function plApplyHTML(res, bonus) {
  if (!(typeof bHasData === "function" && bHasData())) return `<p class="small muted">보드 상태가 있으면 이 순서를 보드에 바로 반영할 수 있습니다.</p>`;
  const auto = plAutoNode();
  if (auto && PL_AUTO[auto] === plSt.sit) return `<p class="small nhint">지금 흐름 단계(${esc(auto.split(".")[1])})는 넘길 때 앱이 이 봇의 영향력을 보드 상태에 자동으로 놓습니다. 여기서 반영하면 두 번 놓이니, 이 목록은 확인용으로만 쓰세요.</p>${plSt.undo ? `<button type="button" class="btn btn-quiet" data-plundo="1">되돌리기: ${esc(plSt.undo.label)}</button>` : ""}`;
  const opp = plOppRealm(), needOpp = plSt.sit === "covert" || (plSt.sit === "event" && res.steps.some(st => st.discard));
  return `<div class="ans two"><button type="button" class="btn btn-primary" data-plgo="1"${res.steps.length && !(plSt.sit === "covert" && !opp) ? "" : " disabled"}>보드에 반영${res.steps.length ? ` (${res.steps.reduce((a, st) => a + st.n, 0)}개)` : ""}</button><button type="button" class="btn" data-plundo="1"${plSt.undo ? "" : " disabled"}>${plSt.undo ? `되돌리기: ${esc(plSt.undo.label)}` : "되돌릴 것 없음"}</button></div>
    <p class="small muted">반영하면 이 봇의 영향력을 보드 상태에 놓고 후보 목록을 비웁니다.${needOpp ? (opp ? ` 버릴·바꿀 상대 영향력은 ${esc(realmKo(opp))}의 것으로 처리합니다.` : " 버릴 상대 영향력은 ‘누구의 영향력인가’에서 상대가 한 명으로 정해져야 앱이 처리합니다(아니면 빈자리만큼만 놓음).") : ""}</p>`;
}
const plNum = (k, v, min, max, i) => `<select class="input sm mp-num" data-pnum="${k}"${i != null ? ` data-i="${i}"` : ""}>${Array.from({ length: max - min + 1 }, (_, j) => min + j).map(n => `<option value="${n}"${n === v ? " selected" : ""}>${n}</option>`).join("")}</select>`;

/* ---------- 지역 찾아보기 ---------- */
const lookSt = { id: null, prov: null };
const goChip = id => `<button type="button" class="mp-chip" data-goto="${id}">${esc(mFull(id))}</button>`;
const REL_KO = { c: "가톨릭", o: "정교회", m: "이슬람", d: "다종교" };
function provInfoHTML(en) {
  const p = PV[en];
  if (!p) return "";
  const dl = (t, v) => `<div class="mp-dl"><span class="label">${esc(t)}</span><div>${v}</div></div>`;
  const ov = MAP.ov1444 && MAP.ov1444[p.own];
  const tags = [p.terr ? `영토 · 동그라미 숫자 ${p.terr}` : p.s === 2 ? "대규모 지방 · 조세 가치 2" : "소규모 지방 · 조세 가치 1", p.far && !p.terr ? "먼 지방" : "", p.cap ? (typeof capOfNow === "function" && typeof bHasData === "function" && bHasData() && !capOfNow(p.en) ? `인쇄된 ${realmKo(p.own)} 수도 · 지금 소유국의 수도 아님` : "수도") : "", p.hre ? "HRE" : "", p.gold ? "금" : "", p.isl ? "섬 지방" : "", p.dutch ? "더치 핵심 지방" : ""].filter(Boolean);
  let h = `<div class="mp-prov"><div class="mp-prov-h"><b>${esc(pFull(p))}</b><span class="small muted">${esc(mFull(p.r))}의 지방</span></div>
    <div class="chips">${tags.map(t => `<span class="mp-tag">${esc(t)}</span>`).join("")}</div>`;
  h += dl("1444 소유", p.terr ? `<span class="small muted">없음 — 영토(인쇄된 깃발이 없고, 식민화할 수 있음)</span>` : `${esc(realmKo(p.own))}${ov ? ` <span class="small muted">· ${esc(realmKo(ov))}의 종속국</span>` : ""}`);
  if (typeof coreLineHTML === "function") h += dl("핵심 지방", coreLineHTML(en));
  if (p.far) { h += `<p class="small muted">먼 대륙은 지방 하나가 곧 지역입니다(규칙서 4쪽). 먼 대륙 항구는 도시·종속국·DNPR 토큰이 놓여야 활성이라 앱은 항구로 세지 않습니다.</p>`; return h + provStateHTML(en) + `</div>`; }
  h += dl("항구", p.port ? `${p.s === 2 ? "대규모 항구(항구 2개) · " : ""}${p.seas.map(goChip).join("")}` : `<span class="small muted">항구 없음</span>`);
  if (p.isl) h += `<p class="small muted">섬 지방: 공성하려면 인접 해상 구역에 자기 함선이 있어야 합니다(규칙서 4쪽).</p>`;
  return h + provStateHTML(en) + `</div>`;
}
/* 보드 상태 편집기 */
let bsConfirm = false;
function realmOptsHTML(sel, blank, o = {}) {
  const prs = gamePRs(), prSet = new Set(prs.map(x => x.realm));
  let h = `<option value="">${esc(blank)}</option>`;
  if (o.rebels) h += `<option value="Rebels"${sel === "Rebels" ? " selected" : ""}>반군</option>`;
  if (prs.length && !o.noPR) h += `<optgroup label="플레이어 국가">${prs.map(x => `<option value="${esc(x.realm)}"${x.realm === sel ? " selected" : ""}>${esc(realmKo(x.realm))} · ${esc(x.label)}</option>`).join("")}</optgroup>`;
  const cn = Object.entries(cnprAll()).filter(([en]) => !prSet.has(en)).sort((a, b) => a[1].ko.localeCompare(b[1].ko, "ko"));
  if (cn.length) h += `<optgroup label="직접 추가한 NPR">${cn.map(([en, o]) => `<option value="${esc(en)}"${en === sel ? " selected" : ""}>${esc(o.ko)}</option>`).join("")}</optgroup>`;
  h += `<optgroup label="그 밖의 국가">${REALM_LIST.filter(r => !prSet.has(r.en)).map(r => `<option value="${esc(r.en)}"${r.en === sel ? " selected" : ""}>${esc(r.ko)}${r.ko !== r.en ? ` (${esc(r.en)})` : ""}</option>`).join("")}</optgroup>`;
  if (sel && sel !== "Rebels" && !RL().some(r => r.en === sel) && !prSet.has(sel)) h += `<option value="${esc(sel)}" selected>${esc(realmKo(sel))}</option>`;
  if (state.game && !o.noNew) h += `<option value="__new">＋ 목록에 없는 NPR 직접 입력…</option>`;
  return h;
}
function provStateHTML(en) {
  const b = boardSt(), st = provState(en), chg = provChanged(en), p = PV[en];
  const prName = r => { const x = gamePRs().find(q => q.realm === r); return x ? x.label : ""; };
  const sum = [st.own ? realmKo(st.own) + (prName(st.own) ? ` (${prName(st.own)})` : "") : "소유국 없음",
    st.size ? (st.size === 2 ? "대도시" : "소도시") : "도시 없음", `조세 가치 ${provTaxNow(en, st)}`,
    st.vas ? `${realmKo(st.vas)}의 종속국` : "", st.occ ? `${realmKo(st.occ)}에 점령됨${st.occ !== REBELS && typeof occU === "function" ? (occU(st) ? " (점령국 도시 소요 면)" : " (점령국 도시 소요 없음)") : ""}` : "", st.unrest ? (st.occ ? "소유국 도시에 소요(덮여 있어 세지 않음)" : "소요 있음") : "", st.dn ? `${realmKo(st.dn)} DNPR 토큰` : ""].filter(Boolean);
  const seg = [[0, "없음"], [1, "소도시"], [2, "대도시"]].map(([v, l]) => `<button type="button" role="radio" data-bsset="size" data-en="${esc(en)}" data-v="${v}" aria-checked="${st.size === v}">${l}</button>`).join("");
  return `<div class="mp-bs">
    <div class="mp-bs-h"><b class="small">보드 상태</b>${chg ? `<span class="mp-tag chg">${b.base === "1444" ? "1444에서 바뀜" : "기록함"}</span>` : ""}</div>
    <p class="small">${sum.map(esc).join(" · ")}</p>
    <label class="field"><span class="label">소유국</span><select class="input" data-bs="own" data-en="${esc(en)}">${realmOptsHTML(st.own, "없음")}</select></label>
    <div class="field"><span class="label">도시 (플레이어 국가의 도시 토큰)</span><div class="seg" role="radiogroup" aria-label="도시">${seg}</div></div>
    <label class="field"><span class="label">종속국 — 종주국</span><select class="input" data-bs="vas" data-en="${esc(en)}">${realmOptsHTML(st.vas, "종속국 아님")}</select></label>
    <label class="field"><span class="label">점령 — 점령국</span><select class="input" data-bs="occ" data-en="${esc(en)}">${realmOptsHTML(st.occ, "점령 안 됨", { rebels: true })}</select></label>
    <label class="field"><span class="label">DNPR 토큰 — 인쇄된 깃발보다 우선해 그 DNPR의 핵심 지방이 됨, 플레이어 도시·종속국 밑에도 남음</span><select class="input" data-bs="dn" data-en="${esc(en)}">${realmOptsHTML(st.dn, "없음", { noPR: true })}</select></label>
    ${st.occ && st.occ !== REBELS ? `<div class="field"><span class="label">점령국(${esc(realmKo(st.occ))}) 도시의 소요 — 공성해 점령하면 소요 면으로 놓음(규칙서 28쪽)</span><div class="seg" role="radiogroup" aria-label="점령국 도시 소요"><button type="button" role="radio" data-bsset="ou" data-en="${esc(en)}" data-v="0" aria-checked="${!occU(st)}">없음</button><button type="button" role="radio" data-bsset="ou" data-en="${esc(en)}" data-v="1" aria-checked="${!!occU(st)}">있음</button></div></div>` : ""}
    <div class="field"><span class="label">${st.occ ? `소유국 도시의 소요 — 점령된 동안은 덮여 세지 않음${st.occ === REBELS ? ", 반군 도시를 공성하면 함께 치움" : ", 되찾아도 그대로"}` : "소요 (지방당 1개)"}</span><div class="seg" role="radiogroup" aria-label="소요"><button type="button" role="radio" data-bsset="unrest" data-en="${esc(en)}" data-v="0" aria-checked="${!st.unrest}">없음</button><button type="button" role="radio" data-bsset="unrest" data-en="${esc(en)}" data-v="1" aria-checked="${!!st.unrest}">있음</button></div></div>
    ${nprRelHTML(st.own)}
    ${chg ? `<button type="button" class="btn btn-quiet" data-bsreset="${esc(en)}">${b.base === "1444" ? "이 지방을 1444 상태로 되돌리기" : "이 지방 기록 지우기"}</button>` : ""}
    <p class="small muted">${b.base === "1444" ? "기준은 보드에 인쇄된 1444 상태입니다(플레이어 국가 지방에는 인쇄된 크기의 도시, 종주국 깃발이 작게 그려진 지방은 종속국)." : "이 게임은 1444 보드 상태를 기준으로 쓰지 않아 직접 기록한 칸만 있습니다."} 소유국을 NPR로 바꾸면 도시가 ‘없음’으로, 플레이어 국가로 바꾸면 인쇄된 크기의 도시로 맞춰집니다. 조세 가치는 도시가 있으면 도시 크기, 없으면 인쇄된 지방 크기입니다.</p>
  </div>`;
}
function scSetupHTML() {
  const b = boardSt(), sc = b.sc, has = !!scSetupOf(state.game);
  if (!sc) return has ? `<p class="small muted">이 시나리오의 준비표(책자의 ‘플레이어 국가 준비’ 표)가 있습니다. 보드 상태가 이미 있어 자동으로 깔지 않았습니다.</p><button type="button" class="btn" data-scfill="1">${bsConfirm ? "한 번 더 누르면 보드 상태를 지우고 준비표로 다시 깝니다" : "준비표로 보드 상태 다시 깔기"}</button>` : "";
  const li = (t, L) => L.length ? `<p class="small"><b>${esc(t)}</b> ${L.map(esc).join(" · ")}</p>` : "";
  let h = `<div class="bx mp-sc"><b class="small">시나리오 ${esc(sc.code)} 준비표로 시작 상태를 깔았습니다${sc.side === "1618" ? " (1618 면)" : ""}</b>`;
  if (sc.done.length) h += `<ul class="small mp-scl">${sc.done.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
  if (gamePRs().some(x => x.key.startsWith("bot:"))) h += `<p class="small muted">봇은 1인&amp;봇 규칙서 1쪽 ‘봇 준비’대로 깔았습니다: 종속국은 도시로, 지상 유닛은 지도 대신 봇 매트의 군대 공간에(아래 ‘봇 매트의 군대’), 함선은 해상 구역마다 1척. 상인은 첫 번째 무역소에만 놓는데, 앱은 상인을 기록하지 않습니다.</p>`;
  sc.ch.forEach((c, ci) => {
    h += `<div class="field"><span class="label">${esc(c.label)} — 시작 도시 고르기 (준비표: 다음 중 선택)</span><div class="seg" role="radiogroup">${c.opts.map((o, oi) => `<button type="button" role="radio" data-scch="${ci}:${oi}" aria-checked="${c.pick === oi}">${o.map(en => esc((PV[en] || { ko: en }).ko)).join("·")}</button>`).join("")}</div></div>`;
  });
  h += li("준비표를 못 찾음:", sc.none.map(l => `${l} (${sc.side === "1618" ? "보드 상태에 지방 없음 — 직접 넣으세요" : "인쇄된 1444 보드 상태 그대로"})`));
  h += li("다른 표에서 가져옴(확인 필요):", sc.est);
  h += li("참고:", sc.notes.concat(sc.prRel.length ? [`플레이어 국가끼리 관계(앱은 NPR 관계만 기록): ${sc.prRel.join(", ")}`] : []));
  if (sc.left.length) h += li("준비표에 없는 인쇄 지방(소유 확인):", sc.left.map(en => (PV[en] || { ko: en }).ko));
  return h + `<p class="small muted">책자 PDF의 표를 기계로 읽은 자료라 빠지거나 틀린 칸이 있을 수 있습니다. 먼 대륙 도시·상인·무역소·HRE 황제와 시나리오가 따로 놓으라는 종교 토큰은 넣지 않았습니다(플레이어 국가의 국교는 넣음). 시나리오 전용 규칙의 추가 준비(NPR 토큰·DNPR 등)는 직접 고치세요.${sc.side === "1618" ? " 1618 면 보드 자료는 없어 NPR 지방은 비어 있습니다(플레이어 국가 지방만 채움)." : ""}</p></div>`;
}
function boardPanelHTML() {
  const b = boardSt(), ch = Object.keys(b.d).filter(provChanged);
  const y = scStartYear(state.game), side = boardSide(state.game), withSc = !!b.sc;
  let h = `<details class="mp-grp mp-bpanel" data-grp="__board"${bsConfirm || capSt.open.__board ? " open" : ""}><summary><span class="mp-gname">보드 상태</span><span class="mp-gmeta">${b.base === "1444" ? "기준 1444 보드" : side === "1618" ? "1618 면 (NPR 자료 없음)" : "기준 없음"}${withSc ? " · 준비표" : ""} · 바뀐 지방 ${ch.length}개</span></summary><div class="mp-gbody">`;
  h += scSetupHTML();
  h += prRelPanelHTML() + (typeof nprWarPanelHTML === "function" ? nprWarPanelHTML() : "") + botMatHTML() + cnprPanelHTML() + (typeof cardPanelHTML === "function" ? cardPanelHTML() : "");
  if (b.base !== "1444" && side !== "1618") h += `<p class="small muted">${y ? `이 시나리오는 ${y}년에 시작해 1444 보드 상태를 자동으로 깔지 않았습니다.` : "직접 만든 게임이라 시작 상태를 모릅니다."} 1444 면으로 시작했다면 아래 버튼으로 채우세요.</p><button type="button" class="btn" data-bsfill="1">1444 보드 상태로 채우기</button>`;
  else h += `<p class="small muted">지도에서 지방 방패를 누르면 소유·도시·종속국·점령·소요를, 지역을 누르면 영향력·영유권·핵심·유닛을 고칠 수 있습니다. 바뀐 지방은 방패에 노란 점선, 점령된 지방은 빨간 점선이 둘립니다.</p>`;
  if (ch.length || withSc) h += `${ch.length ? `<div class="chips">${ch.sort((a, c) => mapCmpObj(PV[a] || { ko: a, en: a }, PV[c] || { ko: c, en: c })).map(en => `<button type="button" class="mp-chip" data-lprov="${esc(en)}">${esc((PV[en] || { ko: en }).ko)}</button>`).join("")}</div>` : ""}
    <button type="button" class="btn btn-quiet" data-bsall="1">${bsConfirm ? (withSc ? "한 번 더 누르면 보드 상태 전체(영향력·유닛 포함)를 시나리오 시작 상태로 되돌립니다" : `한 번 더 누르면 바뀐 지방 ${ch.length}개를 모두 되돌립니다`) : withSc ? "보드 전체를 시나리오 시작 상태로 되돌리기" : (b.base === "1444" ? "보드 전체를 1444 상태로 되돌리기" : "기록 모두 지우기")}</button>`;
  return h + `</div></details>`;
}
function lookBodyHTML() {
  let h = `<label class="field"><span class="label">지역·해상 구역·무역소</span><select class="input" id="mpLook">${regionOptionsHTML(lookSt.id, { blank: "고르세요", seas: true, trade: true })}</select></label>`;
  const id = lookSt.id, g = state.game;
  if (!id || !mObj(id)) return h + boardPanelHTML() + `<p class="small muted">지도에서 지역·해상 구역을 누르거나, 지방 방패를 누르면 그 지방을 봅니다. 중앙 지도는 1444 보드 그림에서 옮긴 자료(지방 ${(MAP.pv || []).length}개)를, 먼 대륙은 지역 단위 인접 자료만 씁니다.</p>`;
  const dl = (t, v) => `<div class="mp-dl"><span class="label">${esc(t)}</span><div>${v}</div></div>`;
  const chips = ids => ids.length ? `<div class="chips">${ids.slice().sort(mapCmpId).map(goChip).join("")}</div>` : `<span class="small muted">없음</span>`;
  const r = MX.R[id], s = MX.S[id], t = MX.T[id];
  const farP = r && r.a !== "Central" && r.provs[0] && PV[r.provs[0].en] ? r.provs[0].en : null;
  if (lookSt.prov && PV[lookSt.prov] && PV[lookSt.prov].r === id) h += provInfoHTML(lookSt.prov);
  else if (farP) h += provInfoHTML(farP);
  if (r) {
    const facts = [AREA_KO[r.a] || r.a, `지방 ${r.provs.length}개`];
    if (r.provs.some(p => p.s)) facts.push(`인쇄된 조세 가치 ${regTax(id)}`);
    if (r.rel) facts.push((r.a === "Central" ? RK(regionRel(id)) + (regionRel(id) !== printedRel(id) ? ` (인쇄 ${RK(printedRel(id))})` : "") : REL_KO[r.rel]) + (r.relAt ? ` (${MX.R[r.relAt] ? MX.R[r.relAt].ko : r.relAt} 종교 칸 공유)` : ""));
    if (r.hre === 1) facts.push("HRE 지역"); else if (Array.isArray(r.hre)) facts.push("일부 HRE");
    if (r.elector) facts.push("선제후 지역");
    h += `<p class="small muted">${facts.map(esc).join(" · ")}</p>`;
    h += dl("지방", `<div class="chips">${r.provs.map(p => `<button type="button" class="mp-chip${lookSt.prov === p.en ? " on" : ""}" data-lprov="${esc(p.en)}">${esc(p.ko)}${p.s === 2 ? " ●" : ""}${p.cap ? " ◆" : ""}</button>`).join("")}</div>${r.provs.some(p => p.s) ? `<p class="small muted">● 대규모 · ◆ 수도${Array.isArray(r.hre) ? ` · HRE 안: ${r.hre.map(en => esc((PV[en] || { ko: en }).ko)).join(", ")}` : ""}</p>` : ""}`);
    if (!farP && typeof regionCoreHTML === "function") h += regionCoreHTML(id);
    h += regionStateHTML(id);
    h += dl("육지로 인접", chips(r.land));
    if (r.mt && r.mt.length) h += dl("산악 경계", `${chips(r.mt)}<p class="small muted">산악 경계 너머 적대·중립 지역으로는 한 번에 3유닛까지, 군사력 1마다 3유닛 더(규칙서 25쪽).</p>`);
    h += dl("항구가 면한 해상 구역", chips(r.sea));
    const noPort = (r.coast || []).filter(x => !r.sea.includes(x));
    if (noPort.length) h += `<p class="small muted">${noPort.map(mFull).map(esc).join(", ")}과(와) 해안 경계는 있지만 이 지역에는 그쪽 항구가 없습니다.</p>`;
    const so = seaOnlyNbrs(id);
    if (Object.keys(so).length) h += dl("바다로만 이어진 지역", chips(Object.keys(so)));
    const tp = Object.values(MX.T).filter(x => x.sea.some(q => r.sea.includes(q))).map(x => x.id);
    if (tp.length) h += dl("항구가 면한 해상 구역의 해상 무역소", chips(tp));
    const inl = (MAP.inland || []).filter(x => x.r === id || x.adj.includes(id));
    if (inl.length) h += dl("내륙 무역소", inl.map(x => `<span class="mp-tag">${esc(x.ko)}${x.r === id ? "" : " (사막, 인접)"}</span>`).join(" "));
  } else if (s) {
    h += `<p class="small muted">${esc(AREA_KO[s.a] || s.a)} · 해상 구역${s.tp ? ` · 무역 보호 칸 ${s.tp}` : ""}${s.gal ? ` · 갈리선 항해 가능(${esc(s.gal)})` : ""}</p>`;
    h += seaStateHTML(id);
    h += dl("인접 해상 구역", chips(s.sea));
    h += dl("항구가 면한 지역", chips(s.regions));
    const ports = Object.values(PV).filter(p => p.port && p.seas.includes(s.id));
    if (ports.length) h += dl("면한 항구", `<div class="chips">${ports.sort(mapCmpObj).map(p => `<button type="button" class="mp-chip" data-lprov="${esc(p.en)}">${esc(p.ko)}${p.s === 2 ? " ●" : ""}</button>`).join("")}</div>`);
    const tp = Object.values(MX.T).filter(x => x.sea.includes(s.id)).map(x => x.id);
    if (tp.length) h += dl("해상 무역소", chips(tp));
  } else if (t) {
    h += `<p class="small muted">해상 무역소</p>` + (state.game && typeof tpStateHTML === "function" ? tpStateHTML(id) : "") + dl("면한 해상 구역", chips(t.sea));
  }
  h += boardPanelHTML();
  if (g && g.botPlayers.length) {
    const rows = g.botPlayers.map(b => { const c = MAP.caps[b.nation]; if (!c) return `<li>${esc(natName(b))}봇: 수도 자료 없음</li>`; const d = mapDistFrom(c)[id]; return `<li>${esc(natName(b))}봇 (수도 ${esc(mFull(c))}): ${d == null ? "연결 없음" : d + "칸"}</li>`; });
    h += dl("봇 수도에서 거리", `<ul class="small mp-ul">${rows.join("")}</ul><p class="small muted">지역·해상 구역을 각각 한 칸으로 센 가장 짧은 길입니다(앱의 해석).</p>`);
  }
  return h;
}

/* ---------- 봇 대상 지정 차트 (1인&봇 규칙서 3·6쪽) — 이벤트 등에서 봇이 국가를 골라야 할 때 ---------- */
const tgtSt = { bot: null, kind: "mil", view: "roll", S: null };
function tgtX() {
  const g = state.game;
  return { actor: tgtSt.bot, g, bots: g.botPlayers, humans: humanNames(g), p: g.botPlayers.find(b => b.nation === tgtSt.bot) || null,
    botName: n => { const b = g.botPlayers.find(o => o.nation === n); return b ? natName(b) + "봇" : (NAME_KO[n] || n); } };
}
const TGT_TYPE_KO = { n: "국가", r: "지역 내 국가", o: "지방 소유국", p: "비플레이어 국가", x: "상대 플레이어", R: "특수 행동", H: "특수 행동" };
/* 같은 대상이 이어지는 눈금을 묶는다: [1,1,2,3,4,4] → 1–2, 3, 4, 5–6 */
function tgtFaces(ch) {
  const per = 6 / ch.length, out = [];
  ch.forEach((i, k) => { const a = k * per + 1, b = (k + 1) * per; const last = out[out.length - 1]; if (last && last.i === i && last.b === a - 1) last.b = b; else out.push({ i, a, b }); });
  return out;
}
function tgtTreeHTML(tree, node, path) {
  const ch = TGT.T[tree][String(node)];
  if (!ch) return "";
  const east = TGT.east[tree] || [];
  return `<ol class="tgt-tree">${tgtFaces(ch).map(f => {
    const e = TGT.L[f.i], kids = TGT.T[tree][String(f.i)] && !path.includes(f.i);
    const face = f.a === f.b ? `${f.a}` : `${f.a}–${f.b}`;
    const head = `<span class="tgt-face mono">${face}</span><span class="tgt-lbl">${esc(tgtLabel(f.i))}</span><span class="tgt-type">${esc(TGT_TYPE_KO[e[0]] || "")}${east.includes(f.i) ? " · *" : ""}</span>`;
    return kids ? `<li><details class="tgt-sub" data-tgn="${f.i}" data-tgp="${[...path, f.i].join(",")}"><summary>${head}</summary><div class="tgt-kids"></div></details></li>` : `<li><div class="tgt-row">${head}</div></li>`;
  }).join("")}</ol>`;
}
function tgtBodyHTMLStandalone() {
  const g = state.game;
  if (!tgtSt.bot || !g.botPlayers.some(b => b.nation === tgtSt.bot)) tgtSt.bot = g.botPlayers[0] ? g.botPlayers[0].nation : null;
  if (!tgtSt.bot) return `<p class="small muted">봇이 없는 게임입니다.</p>`;
  const x = tgtX(), tree = tgtTreeId(tgtSt.kind, tgtSt.bot), src = tree ? TGT.src[tree] : null, kKo = TGT_KIND_KO[tgtSt.kind];
  let h = `<p class="small muted">1인&amp;봇 규칙서 3쪽 ‘국가 선택’: 이벤트 등에서 봇이 국가를 골라야 하면 현재 상태에 맞게 군사 차트나 외교 차트를 굴립니다. 사용법(자식 항목 → 형제 항목 → 사촌 항목)은 6쪽과 같습니다. 왕실 결혼·동맹을 얻거나 잃는 이벤트는 차트 대신 기본 조세 수입이 가장 높은(얻을 때)·낮은(잃을 때) NPR을 고릅니다(9쪽).</p>
    <label class="field"><span class="label">봇</span><select class="input" id="mpTgtBot">${g.botPlayers.map(o => `<option value="${esc(o.nation)}"${o.nation === tgtSt.bot ? " selected" : ""}>${esc(natName(o))}봇</option>`).join("")}</select></label>
    <div class="seg" role="radiogroup" aria-label="차트"><button type="button" role="radio" data-tgkind="mil" aria-checked="${tgtSt.kind === "mil"}">군사 차트</button><button type="button" role="radio" data-tgkind="dip" aria-checked="${tgtSt.kind === "dip"}">외교 차트</button></div>
    <div class="seg" role="radiogroup" aria-label="보기"><button type="button" role="radio" data-tgview="roll" aria-checked="${tgtSt.view === "roll"}">앱이 굴림</button><button type="button" role="radio" data-tgview="chart" aria-checked="${tgtSt.view === "chart"}">차트 전체 보기</button></div>`;
  if (!tree) return h + `<p class="nhint">${esc(x.botName(tgtSt.bot))}의 ${kKo} 대상 지정 차트 자료가 없습니다. 시나리오 책자의 차트를 보고 직접 굴리세요.</p>`;
  const srcLine = src ? `<p class="small muted">${esc(x.botName(tgtSt.bot))} ${kKo} 대상 지정 차트 · 시나리오 ${src[0]} 책자 ${src[1]}쪽${(TGT.east[tree] || []).length ? " · * 표시는 동유럽 보드가 있어야 유효(시나리오 1 책자)" : ""}</p>` : "";
  if (tgtSt.view === "chart") return h + srcLine + `<div class="tgt-wrap"><p class="small muted">첫 굴림의 눈금별 대상입니다. 하위 항목이 있는 대상을 누르면 자식 항목(그 대상이 무효일 때 굴리는 표)이 펼쳐집니다.</p>${tgtTreeHTML(tree, 0, [])}</div>`;
  const S = tgtSt.S;
  const pathHTML = S && S.log.length ? `<details class="tg-log"><summary>지나온 항목 ${S.log.length}개</summary><ol class="tg-path">${S.log.map(l => `<li><span class="mono">${esc(l.how)}</span><span>${esc(tgtLabel(l.i))}</span><b>${esc(l.r)}${l.why ? ` · ${esc(l.why)}` : ""}</b></li>`).join("")}</ol></details>` : "";
  const rules = `<details class="tg-more"><summary>무효 조건 · 대상 고르는 법</summary><p class="nhint">${esc(TGT_INVALID_HINT[tgtSt.kind])} ${esc(TGT_PICK_HINT)}</p></details>`;
  const again = `<button type="button" class="btn btn-block" data-tgroll="1">${S ? "처음부터 다시 굴리기" : "주사위 굴리기"}</button>`;
  if (!S) return h + srcLine + again + rules;
  let body = "";
  if (S.phase === "none") body = `<p class="nhint">차트를 끝까지 돌았지만 유효한 대상이 없습니다.</p>`;
  else if (S.phase === "done") body = `<div class="tg-cand"><span class="tg-die mono" aria-hidden="true">✓</span><div><b>${esc(S.resLabel)}</b><small>${esc(S.how)}</small></div></div>`;
  else if (S.phase === "repl") body = `<div class="tg-cand"><span class="tg-die mono" aria-hidden="true">⇄</span><div><b>종주국 — ${esc(realmKo(S.replR))}</b><small>${esc(tgtLabel(S.cur))}의 대체 대상 · ${esc(S.how)}</small></div></div>
      <p class="nhint">보드 상태: ${esc(eun(realmKo(S.replFrom || "")))} ${esc(realmKo(S.replR))}의 종속국입니다. 무효한 군사 대상이라 종주국으로 대체합니다(1인&amp;봇 규칙서 6쪽, 규칙서 33쪽 11.4).</p>
      <div class="ans two"><button type="button" class="opt pri sug" data-tgrepl="vassal"><span>유효 — ${esc(realmKo(S.replR))}</span><small>종주국을 대상으로 정합니다</small></button><button type="button" class="opt" data-tgno="1"><span>대체 대상도 무효</span><small>원래 대상의 자식 항목을 두고 다시 굴립니다</small></button></div>`;
  else if (S.phase === "special") body = `<div class="tg-cand"><span class="tg-die mono" aria-label="주사위 ${S.face}">${S.face}</span><div><b>${esc(S.res.label)}</b><small>${esc(S.how)} · 특수 행동(군사 행동 대신 하는 행동)</small></div></div>
      <p class="nhint">국가가 아니라 행동이 나온 항목입니다. 이벤트에서 국가를 골라야 한다면 다음 항목으로 넘어가세요.</p>
      <button type="button" class="btn btn-block" data-tgnext="1">다음 항목 찾기</button>`;
  else {
    const e = TGT.L[S.cur], pm = tgtPlayerMatch(S.cur, x);
    const pmName = pm ? (pm.type === "bot" ? x.botName(pm.nation) : x.humans[+pm.v.split(":")[1]]) : "";
    body = `<div class="tg-cand"><span class="tg-die mono" aria-label="주사위 ${S.face}">${S.face}</span><div><b>${esc(tgtLabel(S.cur))}</b><small>${esc(S.how)} · ${esc(TGT_TYPE_KO[e[0]] || "")}${pmName ? ` · ${esc(pmName)}` : ""}</small></div></div>
      ${e[0] === "r" || e[0] === "o" ? `<p class="nhint">${esc(TGT_PICK_HINT)}</p>` : ""}
      <div class="ans two"><button type="button" class="opt pri" data-tgok="1"><span>유효</span><small>이 대상으로 정합니다</small></button><button type="button" class="opt" data-tgno="1"><span>무효</span><small>자식 → 형제 → 사촌 항목 순으로 찾습니다</small></button></div>
      ${tgtSt.kind === "mil" ? `<details class="tg-more"><summary>무효이지만 대체 대상이 있다면</summary><div class="opts"><button type="button" class="opt" data-tgrepl="vassal"><span>다른 국가의 종속국</span><small>종주국으로 대체합니다</small></button><button type="button" class="opt" data-tgrepl="capital"><span>모든 지방이 다른 국가 소유</span><small>대상 수도의 소유국으로 대체합니다</small></button></div></details>` : ""}`;
  }
  return h + srcLine + `<div class="ans">${body}${pathHTML}</div>` + again + rules;
}
function tgtStandaloneClick(d) {
  const x = tgtX();
  if (d.tgkind) { tgtSt.kind = d.tgkind; tgtSt.S = null; }
  else if (d.tgview) tgtSt.view = d.tgview;
  else if (d.tgroll) tgtSt.S = tgtNewSearch(tgtSt.kind, x, null);
  else if (d.tgok) { const S = tgtSt.S, pm = tgtPlayerMatch(S.cur, x); S.log.push({ i: S.cur, how: S.how, r: "유효" }); S.resLabel = tgtLabel(S.cur) + (pm && pm.type !== "self" ? ` — ${pm.type === "bot" ? x.botName(pm.nation) : x.humans[+pm.v.split(":")[1]]}` : ""); S.phase = "done"; }
  else if (d.tgrepl) { const S = tgtSt.S, v = !S.replR && d.tgrepl === "vassal" && typeof tgtVassalOf === "function" ? tgtVassalOf(S.cur, x) : null; if (v) { S.replR = v.O; S.replFrom = v.V; } S.log.push({ i: S.cur, how: S.how, r: "대체" }); S.resLabel = `${tgtLabel(S.cur)} 대신 ${d.tgrepl === "vassal" ? (S.replR ? `종주국 ${realmKo(S.replR)}` : "그 종주국") : "대상 수도의 소유국"}`; S.phase = "done"; }
  else if (d.tgno || d.tgnext) { const S = tgtSt.S; if (d.tgno) S.log.push({ i: S.cur, how: S.how, r: S.phase === "repl" ? "대체 대상도 무효" : "무효" }); S.repl = null; S.replR = null; S.replFrom = null; tgtInvalidate(S, S.cur); tgtSettle(S, x); }
  else return false;
  return true;
}

/* ---------- 시트 ---------- */
let mapTab = "cap";
/* opt.only = "tgt": 지도 도구를 켜지 않아도 쓰는 봇 군사·외교 차트만 연다(탭·지도 없음) */
let mpOnly = null, mapTabLast = "cap";
function openMapTools(tab, opt = {}) {
  if (!state.game) return;
  /* v66: 봇 군사·외교 차트는 보드 상태를 쓰지 않으므로 지도 도구 탭에서 빼고 늘 따로 연다 */
  if (tab === "tgt") opt = { ...opt, only: "tgt" };
  mpOnly = opt.only || null;
  if (!opt.keepChg && typeof mvChg !== "undefined") mvChg = null;
  if (mpOnly) tab = mpOnly;
  else if (!tab && mapTab === "tgt") tab = mapTabLast;
  if (tab) mapTab = tab;
  if (mapTab !== "tgt") mapTabLast = mapTab;
  if (opt.owner) capSt.owner = opt.owner;
  if (opt.npr) { capSt.npr = opt.npr; capSt.nprType = false; }
  if (opt.kind) { if (opt.kind !== capSt.kind) capSt.target = null; capSt.kind = opt.kind; }
  if (opt.infMode) infSt.mode = opt.infMode;
  if (opt.plSit) plSt.sit = opt.plSit;
  if (opt.bot && opt.bot !== infSt.bot) plSt.bonus = null;
  if (opt.tgtKind) { if (tgtSt.kind !== opt.tgtKind) tgtSt.S = null; tgtSt.kind = opt.tgtKind; }
  if (opt.ap) { apPreset(opt.ap); const f0 = (opt.ap.pre || []).find(en => PV[en]); if (f0) mvCenterOnXY(PV[f0].x, PV[f0].y, mvCam ? mvCam.w : 1700); }
  if (opt.bot && opt.tgtKind && state.game.botPlayers.some(b => b.nation === opt.bot)) { if (tgtSt.bot !== opt.bot) tgtSt.S = null; tgtSt.bot = opt.bot; }
  if (opt.bot && state.game.botPlayers.some(b => b.nation === opt.bot)) { if (infSt.bot !== opt.bot) { infSt.cap = null; infSt.avail = null; } infSt.bot = opt.bot; }
  if (!mvCam) { const b0 = opt.bot || (state.game.botPlayers[0] && state.game.botPlayers[0].nation); const c0 = b0 && MAP.caps[b0]; if (c0) mvCenterOn(c0, 1700); }
  openSheet(inner => {
    inner.insertAdjacentHTML("beforeend", `<h2 id="sheetTitle">${mpOnly === "tgt" ? "봇 군사·외교 차트" : "지도 도구"}</h2>
      <div class="seg" role="radiogroup" aria-label="지도 도구" id="mpTabs"${mpOnly ? " hidden" : ""}></div>
      <div class="mp-body" id="mpBody"></div>`);
    sheetActions(inner, [{ label: "닫기", onClick: closeSheet }]);
    const body = $("mpBody");
    body.addEventListener("click", mapBodyClick);
    body.addEventListener("change", mapBodyChange);
    body.addEventListener("input", e => { if (e.target.id === "mpNpr") { capSt.npr = e.target.value; } });
    body.addEventListener("toggle", e => {
      const d = e.target.closest && e.target.closest("details[data-grp]"); if (d) capSt.open[d.dataset.grp] = d.open;
      const t = e.target.matches && e.target.matches("details[data-tgn]") ? e.target : null;
      if (t && t.open) { const box = t.querySelector(":scope > .tgt-kids"); if (box && !box.innerHTML) { const tree = tgtTreeId(tgtSt.kind, tgtSt.bot); box.innerHTML = tgtTreeHTML(tree, +t.dataset.tgn, t.dataset.tgp.split(",").map(Number)); } }
    }, true);
    paintMap();
  });
}
function paintMap() {
  const tabs = $("mpTabs");
  if (!tabs) return;
  if (mpOnly) mapTab = mpOnly;
  tabs.innerHTML = [["cap", "허용량"], ["inf", "영향력 순서"], ["look", "지역 찾기"], ["apply", "보드 반영"]].map(([k, l]) => `<button type="button" role="radio" data-tab="${k}" aria-checked="${mapTab === k}">${l}</button>`).join("");
  tabs.querySelectorAll("button").forEach(b => b.onclick = () => { mapTab = mapTabLast = b.dataset.tab; paintMap(); });
  const withMap = mapTab !== "tgt";
  const body = mapTab === "cap" ? capBodyHTML() : mapTab === "inf" ? infBodyHTML() : mapTab === "tgt" ? tgtBodyHTMLStandalone() : mapTab === "apply" ? apBodyHTML() : lookBodyHTML();
  $("mpBody").innerHTML = (mapTab === "look" && typeof chgBannerHTML === "function" ? chgBannerHTML() : "") + (withMap ? `<div class="mv-wrap">${mapViewHTML(mvRoles(), MV_HINT[mapTab])}</div>` : "") + body;
  if (withMap) wireMapView($("mpBody"), mvPick, { alt: false });
}
function mapBodyClick(e) {
  const t = e.target.closest("button");
  if (!t) return;
  const M = mapMemo(), key = capOwnerKey(), d = t.dataset;
  if (d.chgoff) { mvChg = null; paintMap(); return; }
  if (!d.bsall && !d.scfill) bsConfirm = false;
  if (bxClick(d)) { mvRepaint(); return; }
  if (mapTab === "apply") { const r = apClick(d); if (r === "closed") return; if (r) { mvRepaint(); return; } }
  if (d.ipop) { mvInfPopAct(d.ipop); mvRepaint(); return; }
  const tog = (obj, k) => { if (obj[k]) delete obj[k]; else obj[k] = true; };
  if (d.kind) { capSt.kind = d.kind; capSt.target = null; capSt.open = {}; }
  else if (d.own) { const o = (M.own[key] = M.own[key] || {}), p = PV[d.own] || MX_PROV(d.own), v = +d.v; if (v === boardOwnVal(p, key)) delete o[d.own]; else o[d.own] = v; mapSave(); }
  else if (d.port) { const p = PV[d.port] || MX_PROV(d.port); M.port[d.port] = !isPort(p, M); if (M.port[d.port] === !!p.port) delete M.port[d.port]; mapSave(); }
  else if (d.excl) { const o = (M.excl[key] = M.excl[key] || {}), p = PV[d.excl] || MX_PROV(d.excl), nv = !exclVal(p, key, M); if (nv === !!(PV[d.excl] && provState(d.excl).occ)) delete o[d.excl]; else o[d.excl] = nv; mapSave(); }
  else if (d.sick) { tog(M.sick, d.sick); mapSave(); }
  else if (d.step) { const rows = d.sl === "pl" ? plRows() : infRows(), r = rows[+d.i]; if (r) { const v = Math.max(0, Math.min(5, (r[d.sk] || 0) + +d.step)); if (r._b) setInf(r.r, natRealm(infSt.bot), v); else { r[d.sk] = v; mapSave(); } } }
  else if (d.bsset) { setProv(d.en, d.bsset, +d.v); }
  else if (d.bsstep) { const st = provState(d.en); setProv(d.en, d.bsstep, Math.max(0, Math.min(5, (st[d.bsstep] || 0) + +d.v))); }
  else if (d.bsreset) { delete boardSt().d[d.bsreset]; mapSave(); }
  else if (d.bsfill) { const b = boardSt(); b.base = "1444"; mapSave(); }
  else if (d.bsall) { if (!bsConfirm) { bsConfirm = true; } else { bsConfirm = false; if (boardSt().sc) resetBoardToStart(); else { boardSt().d = {}; mapSave(); } } }
  else if (d.scfill) { if (!bsConfirm) { bsConfirm = true; } else { bsConfirm = false; resetBoardToStart(); } }
  else if (d.scch) { const [ci, oi] = d.scch.split(":").map(Number); scChoose(ci, oi); }
  else if (d.hostr) { tog((M.hostR[key] = M.hostR[key] || {}), d.hostr); mapSave(); }
  else if (d.hosts) { tog((M.hostS[key] = M.hostS[key] || {}), d.hosts); mapSave(); }
  else if (d.conn) capSt.conn = d.conn === "1";
  else if (d.lane) capSt.lane = d.lane === "1";
  else if (d.tog) capSt[d.tog] = !capSt[d.tog];
  else if (d.imode) infSt.mode = d.imode;
  else if (d.irm != null) { if (infBoard()) { const r = infRows()[+d.irm]; if (r && !infExcl().includes(r.r)) infExcl().push(r.r); } else { infRows().splice(+d.irm, 1); mapSave(); } }
  else if (d.iback != null) { const ex = infExcl(); if (d.iback === "*") ex.length = 0; else { const k = ex.indexOf(d.iback); if (k >= 0) ex.splice(k, 1); } }
  else if (d.iflag) { const r = infRows()[+d.i]; r[d.iflag] = !r[d.iflag]; mapSave(); }
  else if (d.goto) { lookSt.id = d.goto; lookSt.prov = null; mvCenterOn(d.goto); }
  else if (d.lprov) { const p = PV[d.lprov]; if (p) { lookSt.prov = p.en; lookSt.id = p.r; mvCenterOnXY(p.x, p.y); } }
  else if (d.mvtoggle) { mvUi.open = !mvUi.open; mvSaveUi(); }
  else if (d.mvbig) { mvUi.big = !mvUi.big; mvSaveUi(); }
  else if (d.mvpr) { mvUi.pr = !mvUi.pr; mvSaveUi(); }
  else if (d.mvimg) { if (mvImgOn()) mvUi.img = false; else { mvUi.img = true; mvImgFail = false; } mvSaveUi(); }
  else if (d.plrm != null) { plRows().splice(+d.plrm, 1); mapSave(); }
  else if (d.plgo) { const b = state.game.botPlayers.find(o => o.nation === infSt.bot) || {}, defB = b.diploIdeas >= 3 ? 2 : b.diploIdeas >= 1 ? 1 : 0; plApply(plSt.bonus == null ? defB : plSt.bonus); }
  else if (d.plundo) { if (plSt.undo) { bx().inf = plSt.undo.inf; toast(`되돌렸습니다: ${plSt.undo.label}`); plSt.undo = null; mapSave(); } }
  else if (d.plflag) { const r = plRows()[+d.i]; r[d.plflag] = !r[d.plflag]; mapSave(); }
  else if (d.plgrp) { plRows()[+d.i].grp = d.plgrp; mapSave(); }
  else if (d.oppp) { tog(plSt.opp.present, d.oppp); plSt.opp.die = null; }
  else if (d.oppw) { tog(plSt.opp.war, d.oppw); plSt.opp.die = null; }
  else if (d.opproll) plSt.opp.die = 1 + Math.floor(Math.random() * 6);
  else if (!tgtStandaloneClick(d)) return;
  const sc = $("sheet").scrollTop;
  paintMap();
  $("sheet").scrollTop = sc;
}
function mapBodyChange(e) {
  const t = e.target, d = t.dataset;
  if (apChange(t)) { mvRepaint(); return; }
  if (typeof cardChange === "function" && cardChange(t)) { mvRepaint(); return; }
  if (t.id === "mpOwner") { capSt.owner = t.value; capSt.conn = null; capSt.lane = false; capSt.open = {}; }
  else if (t.id === "mpNpr") capSt.npr = t.value;
  else if (t.id === "mpNprSel") { if (t.value === "__type") { capSt.nprType = true; if (capSt.npr && capNprCands() && capNprCands().some(x => x.name === capSt.npr)) capSt.npr = ""; } else { capSt.npr = t.value; capSt.nprType = false; } }
  else if (t.id === "mpTarget") { capSt.target = t.value || null; capSt.open = {}; capSt.conn = null; capSt.lane = false; if (capSt.target) mvCenterOn(capSt.target); }
  else if (t.id === "mpInfBot") { infSt.bot = t.value; infSt.cap = null; infSt.avail = null; plSt.bonus = null; }
  else if (t.id === "mpCap") infSt.cap = t.value || "";
  else if (t.id === "mpInfAdd") { const ex = infBoard() ? infExcl() : [], k = ex.indexOf(t.value); if (k >= 0) { ex.splice(k, 1); if (!infAt(t.value, natRealm(infSt.bot))) setInf(t.value, natRealm(infSt.bot), 1); } else if (t.value && !infRows().some(r => r.r === t.value)) { if (infBoard()) setInf(t.value, natRealm(infSt.bot), 1); else { infRows().push({ r: t.value, n: 1, tax: regTax(t.value) }); mapSave(); } } }
  else if (t.id === "mpLook") { lookSt.id = t.value || null; lookSt.prov = null; if (lookSt.id) mvCenterOn(lookSt.id); }
  else if (d.srel) { bx().srel[d.srel] = t.value; if (!t.value) delete bx().srel[d.srel]; mapSave(); }
  else if (d.rarmysel) { setBotArmy(d.rarmysel, { r: t.value }); }
  else if (d.nwadd) { const N = t.value, T = N && typeof warTop === "function" ? warTop(N) : N; if (T && !isPRRealm(T)) { setNprWar(T, d.nwadd, true); if (T !== N) toast(`${realmKo(N)}는 ${realmKo(T)}의 종속국이라 종주국 ${realmKo(T)}과의 전쟁으로 기록했습니다(규칙서 33쪽 11.4).`, 5000); } else if (N) toast("플레이어 국가끼리의 전쟁은 국가 카드의 ‘전쟁 상대’에서 기록합니다."); }
  else if (d.bs) {
    const en = d.en, v = t.value, prevOcc = provState(en).occ;
    setProv(en, d.bs, v);
    /* 소유국을 바꾸면 도시도 맞춘다: NPR이면 도시 없음, 플레이어 국가면 인쇄된 크기의 도시 (앱의 기본값, 바꿀 수 있음) */
    /* 점령국을 바꾸면 점령국 도시의 소요 면을 기본(있음)으로. 반군 도시를 치우면 그 지방의 소요도 치운다(규칙서 28·37쪽) */
    if (d.bs === "occ") { setProv(en, "ou", undefined); if (prevOcc === REBELS && v !== REBELS && provState(en).unrest) { setProv(en, "unrest", 0); toast("반군 도시를 치우면서 그 지방의 소요도 치웠습니다(규칙서 28쪽). 공성이 아니었다면 소요를 다시 놓으세요."); } }
    if (d.bs === "own") { const pr = gamePRs().some(x => x.realm === v), st = provState(en); if (!pr && st.size) setProv(en, "size", 0); else if (pr && !st.size) setProv(en, "size", PV[en] ? (PV[en].s || 1) : 1); if (typeof ownerDnpr === "function") ownerDnpr(en, v); }
    /* DNPR 토큰: 플레이어 국가의 핵심 지방에는 놓을 수 없다 (규칙서 35쪽) */
    if (d.bs === "dn" && v && typeof coreList === "function") { const pc = coreList(en, { noDn: true }).filter(c => isPRRealm(c.R)); if (pc.length) { setProv(en, "dn", ""); toast(`${realmKo(pc[0].R)}의 핵심 지방이라 DNPR 토큰을 놓을 수 없습니다(규칙서 35쪽).`); } }
  }
  else if (t.id === "mpTgtBot") { tgtSt.bot = t.value; tgtSt.S = null; }
  else if (t.id === "mpPlSit") plSt.sit = t.value;
  else if (t.id === "mpPlTarget") {
    plSt.target = t.value;
    const rz = realmCapList().find(z => z[1] === t.value), rows = plRows();
    rows.forEach(r => { r.cap = false; });
    if (rz && MX.R[rz[2]]) { mvCenterOn(rz[2]); let r = rows.find(q => q.r === rz[2]); if (!r) { r = { ...plFresh(rz[2]), n: undefined }; rows.unshift(r); } r.cap = true; }
    mapSave();
  }
  else if (t.id === "mpPlAdd") { if (t.value && !plRows().some(r => r.r === t.value)) { plRows().push({ ...plFresh(t.value), n: plSt.sit === "event" ? 1 : 0 }); mapSave(); } }
  else if (d.pnum) {
    const v = +t.value;
    if (d.i != null) { plRows()[+d.i][d.pnum] = v; mapSave(); }
    else plSt[d.pnum] = v;
  }
  else if (d.num) {
    const v = +t.value;
    if (d.i != null) { infRows()[+d.i][d.num] = v; mapSave(); }
    else infSt[d.num] = v;
  } else return;
  const sc = $("sheet").scrollTop;
  paintMap();
  $("sheet").scrollTop = sc;
}

/* ---------- 설정 · 게임 화면 · 플로우 단계 연결 ---------- */
function renderMapSettings() {
  const seg = $("mapSeg");
  if (!seg) return;
  seg.innerHTML = [["off", "끄기"], ["on", "켜기"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${(mapToolsOn ? "on" : "off") === v}" data-v="${v}">${l}</button>`).join("");
  seg.querySelectorAll("button").forEach(b => b.onclick = () => { mapToolsOn = false; store.set(MAP_KEY, mapToolsOn ? "on" : "off"); renderMapSettings(); });
  const so = $("mapSortSeg");
  so.innerHTML = [["ko", "가나다순"], ["en", "알파벳순"]].map(([v, l]) => `<button type="button" role="radio" aria-checked="${mapSort === v}" data-v="${v}">${l}</button>`).join("");
  so.querySelectorAll("button").forEach(b => b.onclick = () => { mapSort = b.dataset.v; store.set(MAP_SORT_KEY, mapSort); renderMapSettings(); });
  $("mapSortField").hidden = !mapToolsOn;
}
/* 단계별 도구: 명시한 단계 + 본문·힌트에 ‘허용량’ 또는 영향력 제거가 나오는 단계 */
const MAP_NODE_TOOLS = {
  "land.npr": ["mcNpr"], "navalBattle.cards": ["ncBot"], "navalBattle.npr": ["ncNpr"], "navalBattle.nprRes": ["ncBot"],
  "diplomacy.allyInf": ["infShort"], "diplomacy.addInf": ["plAct", "infShort"], "diplomacy.add2free": ["plFree", "infShort"], "diplomacy.pay2": ["plPay", "infShort"], "diplomacy.covert": ["plCovert"],
  "hreDef.npr": ["mcNpr"], "military.near": ["look"], "military.move": ["look"], "military.placeNear": ["look"],
  "event.resA": ["tgt", "plEvent"], "event.resB": ["tgt", "plEvent"], "event.evTgt": ["tgt"], "humEffect.eff": ["tgt", "plEvent"]
};
/* 모두 제거하거나(대상 지역 전부), 옮기거나, 인간 플레이어가 고르는 단계는 순서가 필요 없다 */
const MAP_NODE_SKIP = new Set(["military.rmInf", "military.move", "convert.change", "human.sInf", "human.sInfN"]);
const MAP_TOOL_LABEL = { apply: "보드 반영", plAct: "영향력 놓을 곳", plPay: "영향력 놓을 곳", plFree: "영향력 놓을 곳", plCovert: "교체할 영향력", plEvent: "이벤트 영향력 놓기", tgt: "봇 군사·외교 차트", look: "지역 찾아보기", mc: "군사 허용량 계산", mcNpr: "NPR 방어 유닛 계산", ncBot: "봇 항구 수 계산", ncNpr: "NPR 방어 함선 계산", infShort: "큐브가 모자랄 때 순서", infLoss: "영향력 제거 순서" };
function mapToolsFor(chartId, nodeId, text) {
  const id = `${chartId}.${nodeId}`, out = new Set(MAP_NODE_TOOLS[id] || []);
  if (MAP_NODE_SKIP.has(id)) return [...out];
  if (AP_FLOW[id] || AP_GENERIC.has(id)) out.add("apply");
  if (/허용량/.test(text) && !out.has("mcNpr")) out.add("mc");
  if (/영향력[^.]{0,40}(제거|버리|버린|버려|잃)|(제거|버리|잃)[^.]{0,12}영향력/.test(text)) out.add("infLoss");
  return [...out];
}
function mapNodeButtonsHTML(chartId, nodeId, text) {
  /* 지도 도구를 껐어도 봇 군사·외교 차트는 지도·보드 상태 없이 쓸 수 있다 */
  const tools = mapToolsFor(chartId, nodeId, text).filter(k => mapToolsOn || k === "tgt");
  return tools.length ? `<div class="mp-nodebtns">${tools.map(k => `<button type="button" class="btn btn-quiet mp-nodebtn" data-maptool="${k}">${mapToolsOn && k !== "tgt" ? "지도 도구 · " : ""}${MAP_TOOL_LABEL[k]}</button>`).join("")}</div>` : "";
}
/* 플로우에서 이미 고른 적 NPR (평화 처리·군사 행동 대상) */
function flowNprName(fl) {
  const e = fl.enemy && fl.enemy.type === "npr" ? fl.enemy : fl.target && fl.target.type === "npr" ? fl.target : null;
  const R = fl.nprRealm || (e && nprMatch(e.label)) || "";
  return R ? ((RL().find(r => r.en === R) || { ko: realmKo(R) }).ko) : undefined;
}
$("flowMain").addEventListener("click", e => {
  const b = e.target.closest("[data-maptool]");
  if (!b || !F()) return;
  const actor = topFrame().actor, k = b.dataset.maptool;
  const botOwner = actor ? "bot:" + actor : null;
  const fl = F().flags || {};
  const bot = actor || fl.peaceBot || null;
  if (k === "apply") { const id = `${topFrame().chart}.${F().node}`, pre = AP_FLOW[id] ? AP_FLOW[id](ctx()) : {}; openMapTools("apply", { ap: { ...pre, fromFlow: true } }); }
  else if (k === "look") openMapTools("look");
  else if (k === "tgt") openMapTools("tgt", { bot: actor || undefined, tgtKind: tgtSt.kind || "mil", only: "tgt" });
  else if (k === "mc") openMapTools("cap", { kind: "land", owner: botOwner || undefined });
  else if (k === "mcNpr") openMapTools("cap", { kind: "land", owner: "npr", npr: flowNprName(fl) });
  else if (k === "ncBot") openMapTools("cap", { kind: "sea", owner: botOwner || undefined });
  else if (k === "ncNpr") openMapTools("cap", { kind: "sea", owner: "npr", npr: flowNprName(fl) });
  else if (k.startsWith("pl")) openMapTools("inf", { infMode: "place", plSit: { plAct: "act", plPay: "pay", plFree: "free", plCovert: "covert", plEvent: "event" }[k], bot });
  else openMapTools("inf", { infMode: k === "infShort" ? "short" : "loss", bot });
});
$("gMap").addEventListener("click", () => openMapTools());
/* v65: 단계 본문의 보드 변화 → 지도에서 위치 보기 */
$("flowMain").addEventListener("click", e => { const b = e.target.closest("[data-chgmap]"); if (b && typeof chgOpenMap === "function") chgOpenMap(b.dataset.chgmap); });
/* 보드 상태 판단: 전쟁 전 NPR 전력 고치기 */
$("flowMain").addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-bjpre]");
  if (!b || !F()) return;
  const N = b.dataset.r, pw = bx().prewar, v = b.dataset.bjpre;
  if (v === "now") pw[N] = nprStrength(N); else pw[N] = Math.max(0, (pw[N] != null ? pw[N] : nprStrength(N)) + +v);
  mapSave(); renderFlow();
});
/* 보드 상태 판단에서 적 NPR 고르기 */
$("flowMain").addEventListener("change", e => {
  const s = e.target.closest && e.target.closest("[data-bjnpr]");
  if (!s || !F()) return;
  F().flags.nprRealm = s.value || null; persist(); renderFlow();
});
/* 보드 상태 판단에서 외교 대상 NPR 고르기 (고르는 단계면 넘길 때 정하고, 이미 정한 뒤면 바로 바꾼다) */
$("flowMain").addEventListener("change", e => {
  const pk = e.target.closest && e.target.closest("[data-bjpick]");
  if (pk && F()) { const fl = F().flags; fl.pk = fl.pk || {}; fl.pk[pk.dataset.bjpick] = pk.value; persist(); renderFlow(); return; }
  if (F() && typeof cardChange === "function" && cardChange(e.target)) { persist(); renderFlow(); return; }
  const sv = e.target.closest && e.target.closest("[data-bjsea]");
  if (sv && F()) { F().flags.seaSel = sv.value; persist(); renderFlow(); return; }
  const c = e.target.closest && e.target.closest("[data-bjcore]");
  if (c && F()) { F().flags.coreSel = c.value; persist(); renderFlow(); return; }
  const s = e.target.closest && e.target.closest("[data-bjdt]");
  if (!s || !F()) return;
  const fl = F().flags, pick = DT_PICK[`${topFrame().chart}.${F().node}`];
  if (pick) { if (s.value) fl.dtSel = s.value; else delete fl.dtSel; }
  else if (s.value) fl.dtarget = { type: "npr", v: "npr", label: realmKo(s.value), en: s.value, from: "manual" };
  persist(); renderFlow();
});
$("flowMain").addEventListener("click", e => {
  const pq = e.target.closest("[data-presq]");
  if (pq && F() && typeof addManualEntry === "function") { addManualEntry({ k: "pres", op: "add", v: [pq.dataset.presq, +pq.dataset.v], game: true }); return; }
  const cb = e.target.closest("[data-cdcoin],[data-cdmsx],[data-cdidx],[data-cdidr],[data-cdevall],[data-cdseenx],[data-cdflush],[data-cdtrc],[data-cdtrall],[data-cdtake],[data-cdcnt]");
  if (cb && F() && typeof cardClick === "function" && cardClick(cb.dataset)) { persist(); renderFlow(); return; }
  const nh = e.target.closest("[data-navh]");
  if (nh && F()) { const fl = F().flags, R = nh.dataset.navh; fl.navH = fl.navH || {}; fl.navH[R] = Math.max(0, (fl.navH[R] || 0) + +nh.dataset.v); persist(); renderFlow(); return; }
  const c = e.target.closest("[data-bjcas]");
  if (c && F()) { const fl = F().flags; fl.casN = Math.max(0, (fl.casN || 0) + +c.dataset.bjcas); persist(); renderFlow(); return; }
  const b = e.target.closest("[data-bjact]");
  if (!b || !F()) return;
  bjAct(b.dataset.bjact); persist(); renderFlow();
});
