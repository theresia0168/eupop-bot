/* ================================================================ v76: 교황청 추기경 트랙 (규칙서 45–46쪽 19장)
   g.curia = { rome: 역할|"", s: [역할|"" ×6], n: 일반 칸 수(없으면 자동), noRome: 로마 칸을 쓰지 않음, romeFree: 로마를 지배해도 다른 추기경을 가질 수 있음 }
   역할 = "bot:국가" | "human:번호". 봇의 추기경 수(b.cardinals)와 교황청 통제자(g.papalController)는 트랙에서 정한다.
   · 일반 칸 수 = 가톨릭 플레이어 국가 수 + 1 (최대 6), 로마 칸은 따로
   · 추기경을 얻으면 1번 칸에 놓고 나머지를 오른쪽으로 한 칸씩 — 맨 오른쪽 칸에 있던 추기경은 소유자에게 돌아감(로마 제외)
   · 추기경을 잃으면(파문·추기경 사망) 남은 추기경을 왼쪽으로 밀어 빈칸을 채움 (41쪽 ‘추기경 사망’)
   · 로마 칸: 교황령과 동맹이거나 로마를 지배. 로마를 지배하면 로마 추기경만 가질 수 있음
   · 교황 통제자: 추기경이 가장 많은 플레이어(동률이면 가장 왼쪽), 단독 교황 통제자: 2개 이상으로 동률 없이 가장 많음 */

/* 시나리오 책자의 ‘교황청’ 준비 — 국가 키(또는 국가 없는 인간 국가의 이름). 게임에 없는 국가는 건너뛰고 앞으로 당긴다 */
const CURIA_SETUP = {
  "S1-01": { s: ["Castile", "Austria", "France", "England"] },
  "S1-02": { rome: "Papal States", s: ["Austria", "Netherlands", "Brandenburg"], v: { THREE_PLAYERS_AND_TWO_BOTS: { s: ["Austria", "France", "Netherlands", "Brandenburg"] } } },
  "S1-03": { s: ["Castile", "France", "Portugal", "England"] },
  "S1-04": { s: ["Castile", "Austria", "France", "England"] },
  "S1-05": { s: ["Spain 1", "France", "Austria"], v: { SIX_PLAYERS: { s: ["Spain 1", "France", "Austria", "Spain 2"] } } },
  "S1-06": { s: ["Austria", "Brandenburg", "Denmark"], v: { KALMAR: { s: ["Austria", "Brandenburg", "Kalmar Union"] }, THREE_BOTS: { s: ["Austria", "Brandenburg", "Kalmar Union", "Poland"] } } },
  "S2-01": { s: ["Castile", "Austria", "France", "England", "Poland"] },
  "S2-02": { s: ["Austria", "Poland", "Kalmar Union", "Sweden"] },
  "S2-03": { s: ["Castile", "Venice", "France"], v: { SIX_PLAYERS: { s: ["Spain 1", "Venice", "France", "Spain 2"] } } },
  "S2-04": { s: ["Spain 1", "Austria", "France"] },
  "S2-05": { rome: "Papal States", s: ["합스부르크", "France", "England"] },
  "S2-06": { s: ["Venice", "Venice"] },
  "S2-07": { s: ["Austria", "France", "울름"], v: { ALTERNATIVE: { s: ["Austria", "Venice", "울름"] } } },
  "S3-01": { rome: "Papal States", s: ["Venice", "Portugal", "Kalmar Union", "Netherlands", "Brandenburg"] },
  "S3-02": { rome: "Papal States", s: ["France", "Aragon", "Venice", "Austria"], n: 3, v: { TWO_PLAYERS_AND_THREE_BOTS: { n: 4 } } },
  "S3-04": { s: ["Portugal", "Poland", "France", "England", "Kalmar Union"] },
  "S3-05": { s: ["Castile", "France", "England"] },
  "S3-06": { s: ["Poland", "Sweden"], v: { FOUR_PLAYERS: { s: ["Austria", "Poland", "Sweden"] } } },
  "S3-07": { s: ["Castile", "Aragon", "France", "Portugal", "England", "Burgundy"] },
  "S3-08": { s: ["Spain 2", "Austria", "France"] },
  "S4-01": { s: ["Aragon", "Burgundy", "Hungary", "Lithuania"] },
  "S4-04": { s: ["Papal States", "Florence", "Milan", "Savoy"], noRomeIfPR: "Papal States", romeFree: true },
  "S4-05": { s: ["Milan", "Savoy", "Bavaria", "Saxony", "Brandenburg"] },
  "S4-06": { s: ["Aragon", "Castile", "Portugal"] },
  "S4-08": { s: ["Aragon", "Venice", "Austria", "Hungary", "Lithuania"] },
  "S4-09": { s: ["France", "Austria", "Burgundy"] },
  "S4-10": { s: ["Poland", "Teutonic Order", "Lithuania", "Sweden"] }
};
const CURIA_SRC = { 1: "시나리오 1 책자", 2: "시나리오 2 책자", 3: "시나리오 3 책자", 4: "운명을 거슬러 시나리오 4 책자" };
/* 국가가 없는 인간 국가의 국교 */
const CURIA_LABEL_REL = { "합스부르크": "Catholic", "울름": "Catholic", "비잔티움": "Orthodox", "쿠즈코/잉카": "Inti" };
const CU_SLOTS = 6;

const curiaOn = g => { g = g || state.game; return !!(g && g.curia && !g.inactivePapalCuria); };
const cuEmpty = () => ({ rome: "", s: Array(CU_SLOTS).fill(""), n: null });
const cuNorm = c => { const o = { ...cuEmpty(), ...(c || {}) }; o.s = Array.from({ length: CU_SLOTS }, (_, i) => (c && c.s && c.s[i]) || ""); return o; };
/* 게임의 플레이어 국가 역할 (차례 순서) */
function cuRoles(g) {
  g = g || state.game;
  const ord = g.kr && Array.isArray(g.kr.order) ? g.kr.order.slice() : [...Array.from({ length: g.humanPlayersNum || 0 }, (_, i) => "human:" + i), ...g.botPlayers.map(b => botId(b.nation))];
  return ord.filter(id => id.startsWith("human:") ? +id.slice(6) < (g.humanPlayersNum || 0) : g.botPlayers.some(b => botId(b.nation) === id));
}
function cuName(g, id) {
  if (!id) return "";
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(o => botId(o.nation) === id); return b ? natName(b) + "봇" : (NAME_KO[id.slice(4)] || id.slice(4)) + "봇"; }
  return (hnamesOf(g)[+id.slice(6)] || "인간 플레이어");
}
function cuColor(g, id) {
  if (!id) return "";
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(o => botId(o.nation) === id); return (b && (b.color || (NATIONS[b.nation] || {}).color)) || "euwhite"; }
  const i = +id.slice(6), kr = g.kr || {};
  if ((kr.humanColors || [])[i]) return kr.humanColors[i];
  const n = (kr.humanNations || [])[i]; return n && NATIONS[n] ? NATIONS[n].color : "euwhite";
}
/* 플레이어 국가의 국교: 봇은 봇 상태, 인간은 지도 도구의 국교 → 시나리오 준비 → 국가 기본값 */
function cuRelig(g, id) {
  if (id.startsWith("bot:")) { const b = g.botPlayers.find(o => botId(o.nation) === id); return b ? b.religion || "" : ""; }
  const i = +id.slice(6), kr = g.kr || {};
  try { if (typeof bHasData === "function" && bHasData()) { const R = keyRealm(id), v = R && bx().srel[R]; if (v) return v; } } catch (e) { /* 보드 없음 */ }
  if ((kr.humanRel || [])[i]) return kr.humanRel[i];
  const n = (kr.humanNations || [])[i]; return n && NATIONS[n] ? NATIONS[n].religion || "" : "";
}
const cuCath = (g, id) => { const r = cuRelig(g, id); return !r || canHaveCardinals(r); };
/* 일반 칸 수: 가톨릭 플레이어 국가 수 + 1 (최대 6) — 시나리오나 사용자가 정했으면 그 값 */
const cuAutoN = g => Math.min(CU_SLOTS, cuRoles(g).filter(id => cuCath(g, id)).length + 1);
const cuN = g => { const c = g.curia || {}; return Math.max(1, Math.min(CU_SLOTS, c.n || cuAutoN(g))); };
/* 왼쪽부터 순서: 로마, 1번, 2번 … */
const cuSeq = (g, c) => { c = c || g.curia; return [...(c.noRome ? [] : [c.rome || ""]), ...c.s.slice(0, cuN(g))]; };
function cuCounts(g, c) { const m = {}; cuSeq(g, c).forEach(id => { if (id) m[id] = (m[id] || 0) + 1; }); return m; }
/* 교황 통제자: 추기경이 가장 많은 플레이어, 동률이면 가장 왼쪽 */
function cuCtrl(g, c) {
  const m = cuCounts(g, c), max = Math.max(0, ...Object.values(m)); if (!max) return "";
  return cuSeq(g, c).find(id => id && m[id] === max) || "";
}
/* 단독 교황 통제자: 2개 이상으로 동률 없이 가장 많음 */
function cuSole(g, c) {
  const m = cuCounts(g, c), L = Object.entries(m).sort((a, b) => b[1] - a[1]);
  return L.length && L[0][1] >= 2 && (L.length === 1 || L[0][1] > L[1][1]) ? L[0][0] : "";
}
const cuPc = id => !id ? "NPR" : id.startsWith("bot:") ? id.slice(4) : "Human";
/* 로마를 지배하는(소유·점령) 플레이어 국가 — 보드 상태를 쓸 때만 */
function cuRomeRuler(g) {
  try {
    if (typeof bHasData !== "function" || !bHasData() || !PV.Roma) return "";
    const st = provState("Roma"), R = st.occ && st.occ !== REBELS ? st.occ : st.own;
    return (gamePRs(g).find(o => o.realm === R) || {}).key || "";
  } catch (e) { return ""; }
}
/* 교황령과 동맹인 플레이어 국가 — 보드 상태를 쓸 때만 */
function cuPapalAllies(g) {
  try { if (typeof bHasData !== "function" || !bHasData()) return []; return gamePRs(g).filter(o => relOf("Papal St.", o.realm).a).map(o => o.key); } catch (e) { return []; }
}
/* 로마를 지배하는 동안은 다른 추기경을 얻지 못함 */
const cuRomeLock = (g, c, id) => !c.noRome && !c.romeFree && c.rome === id && cuRomeRuler(g) === id;

/* ---- 트랙 조작 (새 트랙을 돌려준다) ---- */
function cuAdd(g, c0, id) {
  const c = cuNorm(c0), n = cuN(g);
  if (cuRomeLock(g, c, id)) return { c, blocked: true };
  const bumped = c.s[n - 1] || "";
  c.s = [id, ...c.s.slice(0, n - 1), ...c.s.slice(n)].slice(0, CU_SLOTS);
  return { c, bumped };
}
/* 한 개 잃기: 칸을 정하지 않으면 그 플레이어의 가장 오른쪽 일반 추기경 (로마 추기경은 그대로) */
function cuRm(g, c0, id, slot) {
  const c = cuNorm(c0), n = cuN(g);
  let i = slot != null ? slot : -1;
  if (i < 0) for (let k = n - 1; k >= 0; k--) if (c.s[k] === id) { i = k; break; }
  if (i < 0 || (id && c.s[i] !== id)) return { c, none: true };
  const rest = c.s.slice(0, n).filter((_, k) => k !== i).filter(Boolean);
  c.s = [...rest, ...Array(CU_SLOTS - rest.length).fill("")];
  return { c, removed: i };
}
/* 추기경 사망 자동 처리(41쪽): 추기경이 가장 많은 플레이어(동률이면 그들 모두)의 추기경 중 가장 오른쪽 — 봇이 처리하면 봇의 추기경은 무시(1인&봇 규칙서 9쪽) */
function cuDeath(g, c0, ignoreBots) {
  const c = cuNorm(c0), n = cuN(g), m = {};
  c.s.slice(0, n).forEach(id => { if (id && !(ignoreBots && id.startsWith("bot:"))) m[id] = (m[id] || 0) + 1; });
  const max = Math.max(0, ...Object.values(m)); if (!max) return { c, none: true };
  for (let k = n - 1; k >= 0; k--) if (c.s[k] && m[c.s[k]] === max) return { ...cuRm(g, c, c.s[k], k), who: c.s[k] };
  return { c, none: true };
}
/* 로마 칸: how = "rome"(로마 지배 — 다른 추기경을 버림) | "ally"(교황령 동맹) */
function cuRomeSet(g, c0, id, how) {
  const c = cuNorm(c0); c.rome = id || "";
  if (id && how === "rome" && !c.romeFree) { const rest = c.s.filter(v => v && v !== id); c.s = [...rest, ...Array(CU_SLOTS - rest.length).fill("")]; }
  return { c };
}
/* 게임 장부 항목 적용: { k: "curia", op, v } */
function curiaApply(g, e) {
  const c = g.curia || cuEmpty();
  let r = { c };
  if (e.op === "set") r = { c: cuNorm(e.v) };
  else if (e.op === "off") { delete g.curia; return; }
  else if (e.op === "add") r = cuAdd(g, c, e.v);
  else if (e.op === "rm") r = cuRm(g, c, e.v[0], e.v[1]);
  else if (e.op === "death") r = cuDeath(g, c, !!e.v);
  else if (e.op === "rome") r = cuRomeSet(g, c, e.v[0], e.v[1]);
  else if (e.op === "n") r = { c: { ...cuNorm(c), n: e.v || null } };
  g.curia = cuNorm(r.c);
  curiaSync(g);
}
/* 봇 추기경 수 증감(fx.add("cardinals")) → 트랙: 얻으면 1번 칸에, 잃으면 그 봇의 가장 오른쪽 일반 추기경 */
function curiaBotDelta(g, e) {
  const id = botId(e.who), cur = cuCounts(g)[id] || 0;
  let d = e.op === "set" ? (+e.v || 0) - cur : (+e.v || 0);
  for (; d > 0; d--) g.curia = cuNorm(cuAdd(g, g.curia, id).c);
  for (; d < 0; d++) g.curia = cuNorm(cuRm(g, g.curia, id).c);
  curiaSync(g);
}
/* 봇의 추기경 수와 교황청 통제자를 트랙에 맞춘다 */
function curiaSync(g) {
  if (!g.curia || g.inactivePapalCuria) return;
  const m = cuCounts(g);
  g.botPlayers.forEach(b => { b.cardinals = m[botId(b.nation)] || 0; });
  const pc = cuPc(cuCtrl(g));
  if (g.papalController !== pc) applyGameEntry(g, { k: "papalController", op: "set", v: pc, game: true });
}
/* 시나리오 준비로 트랙 만들기 */
function curiaFromSetup(code, vkey, order, players) {
  const base = CURIA_SETUP[code]; if (!base) return null;
  const S = { ...base, ...((base.v || {})[vkey] || {}) };
  const roleOf = k => { const i = players.findIndex(p => p.nation === k || p.label === k); return i >= 0 ? order[i] : ""; };
  const c = cuEmpty();
  const L = S.s.map(roleOf).filter(Boolean);
  L.slice(0, CU_SLOTS).forEach((id, i) => { c.s[i] = id; });
  if (S.n) c.n = S.n;
  if (S.noRomeIfPR && roleOf(S.noRomeIfPR)) c.noRome = true;
  if (S.romeFree) c.romeFree = true;
  if (S.rome && !c.noRome) c.rome = roleOf(S.rome);
  return c;
}
/* 추적 시작: 시나리오 준비가 있으면 그것으로, 없으면 봇의 추기경 수대로 차례 순서로 채움 */
function curiaInit(g) {
  const kr = g.kr || {}, sc = kr.scenario && SCENARIOS.find(s => s.code === kr.scenario), v = sc && sc.variants.find(vv => vv.key === (kr.variantKey || scVariant(g)));
  let c = sc && v && Array.isArray(kr.order) ? curiaFromSetup(sc.code, v.key, kr.order, v.setup.players) : null;
  if (!c) {
    c = cuEmpty(); let i = 0;
    cuRoles(g).forEach(id => { const b = id.startsWith("bot:") && g.botPlayers.find(o => botId(o.nation) === id); for (let k = 0; b && k < (b.cardinals || 0) && i < CU_SLOTS; k++) c.s[i++] = id; });
  }
  return c;
}
/* 문장용 */
const cuSlotName = i => i < 0 ? "로마" : `${i + 1}번`;
function cuSeqText(g, c) {
  c = c || g.curia; const n = cuN(g);
  return [...(c.noRome ? [] : [`로마 ${c.rome ? cuName(g, c.rome) : "비어 있음"}`]), ...c.s.slice(0, n).map((id, i) => `${i + 1}번 ${id ? cuName(g, id) : "비어 있음"}`)].join(" · ");
}
/* 봇이 1번 칸에 추기경을 놓을 때의 결과 문장 (교황청 행동) */
function cuAddPreview(g, id) {
  const r = cuAdd(g, g.curia, id);
  if (r.blocked) return `${cuName(g, id)}은 로마를 지배하고 있어 다른 추기경을 얻지 못합니다(규칙서 45쪽).`;
  return `1번 칸에 놓고 나머지를 오른쪽으로 한 칸씩 옮깁니다.${r.bumped ? ` 맨 오른쪽(${cuN(g)}번) 칸의 ${cuName(g, r.bumped)} 추기경이 밀려나 돌아갑니다.` : " 밀려나는 추기경은 없습니다."} 놓은 뒤: ${cuSeqText(g, r.c)}.`;
}
/* 경고: 가톨릭이 아닌 보유자, 로마를 지배하면서 다른 추기경 보유, 로마 자격 */
function cuWarnings(g) {
  const c = g.curia, n = cuN(g), out = [];
  const holders = [...new Set(cuSeq(g).filter(Boolean))];
  holders.filter(id => !cuCath(g, id)).forEach(id => out.push(`${cuName(g, id)}의 국교가 가톨릭이 아니라 추기경을 가질 수 없습니다(규칙서 45쪽 19장).`));
  const ruler = cuRomeRuler(g);
  if (!c.noRome && ruler && c.rome !== ruler && cuCath(g, ruler)) out.push(`보드 상태: ${cuName(g, ruler)}이 로마를 지배합니다 — 로마 칸은 그 플레이어의 것입니다(교황령 동맹보다 우선).`);
  if (!c.noRome && !c.romeFree && ruler && c.rome === ruler && c.s.slice(0, n).includes(ruler)) out.push(`${cuName(g, ruler)}은 로마를 지배하는 동안 로마 추기경 외 다른 추기경을 가질 수 없습니다.`);
  if (!c.noRome && c.rome && c.rome !== ruler && typeof bHasData === "function" && bHasData() && !cuPapalAllies(g).includes(c.rome)) out.push(keyRealm(c.rome) === "Papal St." ? `보드 상태: ${cuName(g, c.rome)}이 로마를 지배하지 않습니다 — 로마 칸 자격이 없습니다.` : `보드 상태: ${cuName(g, c.rome)}은 교황령과 동맹이 아니고 로마도 지배하지 않습니다 — 로마 칸 자격이 없습니다.`);
  if (c.s.slice(n).some(Boolean)) out.push(`일반 칸이 ${n}개로 줄어 ${n + 1}번 칸 이후의 추기경은 세지 않습니다 — 정리하면 소유자에게 돌아갑니다.`);
  return out;
}
/* 4페이즈 E단계 단독 교황 통제자 위신: 가톨릭 플레이어 국가 수 − 1 (최대 3) */
const cuSolePres = g => Math.min(3, Math.max(0, cuRoles(g).filter(id => cuCath(g, id)).length - 1));

/* ---- 게임 화면 패널 ---- */
const cuUi = { open: null };
function curiaPanelHTML(g, pg) {
  if (g.inactivePapalCuria) return "";
  if (!pg.curia) return `<div class="curia off"><span class="small muted">교황청 추기경 트랙을 추적하지 않습니다.</span> <button type="button" class="btn btn-quiet sm" id="cuStart">추기경 트랙 추적 시작</button></div>`;
  const c = cuNorm(pg.curia), n = cuN(pg), roles = cuRoles(pg), ctrl = cuCtrl(pg), sole = cuSole(pg), m = cuCounts(pg);
  const opt = (sel, allowEmpty = true) => `${allowEmpty ? `<option value="">비어 있음</option>` : ""}${roles.map(id => `<option value="${esc(id)}"${id === sel ? " selected" : ""}${cuCath(pg, id) || id === sel ? "" : " disabled"}>${esc(cuName(pg, id))}${cuCath(pg, id) ? "" : " · 가톨릭 아님"}</option>`).join("")}`;
  const cell = (i, id) => `<label class="cu-cell${id ? "" : " empty"}${id && id === ctrl ? " ctrl" : ""}"><span class="cu-no">${cuSlotName(i)}</span>${id ? sealHTML(cuColor(pg, id), "sm") : `<span class="cu-dot" aria-hidden="true"></span>`}<select class="input sm" data-cuslot="${i}" aria-label="교황청 ${cuSlotName(i)} 칸">${opt(id)}</select></label>`;
  const track = `${c.noRome ? "" : cell(-1, c.rome)}${c.s.slice(0, n).map((id, i) => cell(i, id)).join("")}`;
  const cnt = Object.entries(m).sort((a, b) => b[1] - a[1]).map(([id, k]) => `${esc(cuName(pg, id))} ${k}`).join(" · ") || "추기경 없음";
  const who = ctrl ? `${esc(cuName(pg, ctrl))}${sole === ctrl ? " (단독)" : ""}` : "없음";
  const warn = cuWarnings(pg);
  const ruler = cuRomeRuler(pg), allies = cuPapalAllies(pg);
  const romeHint = c.noRome ? "이 시나리오는 로마 칸을 쓰지 않습니다." : `로마 칸 자격: 교황령과 동맹이거나 로마 지배${typeof bHasData === "function" && bHasData() ? ` — 보드 상태: ${ruler ? `로마 지배 ${cuName(pg, ruler)}` : "로마 지배 플레이어 없음"}${allies.length ? `, 교황령 동맹 ${allies.map(id => cuName(pg, id)).join("·")}` : ", 교황령 동맹 없음"}` : ""}.`;
  const sel = (id, ph) => `<select class="input sm" id="${id}" aria-label="${ph}"><option value="">${ph}</option>${roles.filter(r => cuCath(pg, r)).map(r => `<option value="${esc(r)}">${esc(cuName(pg, r))}</option>`).join("")}</select>`;
  return `<details class="curia"${cuUi.open === false ? "" : " open"} id="cuBox">
    <summary><b>교황청 추기경</b> <span class="small muted">교황 통제자 ${who}</span></summary>
    <div class="cu-track">${track}</div>
    <p class="small muted">${cnt}. 일반 칸 ${n}개${c.n ? " (정해 둔 수)" : ` = 가톨릭 플레이어 국가 ${n - 1} + 1`}. 동률이면 가장 왼쪽 추기경의 주인이 교황 통제자이고, 2개 이상으로 동률 없이 가장 많으면 단독 교황 통제자입니다(규칙서 45쪽).</p>
    ${warn.length ? `<ul class="cu-warn small">${warn.map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
    <div class="cu-acts">
      <div class="cu-act">${sel("cuGainWho", "추기경을 얻은 플레이어")}<button type="button" class="btn sm" id="cuGain">1번 칸에 놓기</button></div>
      <div class="cu-act">${sel("cuLoseWho", "추기경을 잃은 플레이어")}<button type="button" class="btn sm" id="cuLose">1개 잃기</button></div>
      <div class="cu-act"><button type="button" class="btn sm" id="cuDeath">추기경 사망 · 자동 처리</button><button type="button" class="btn sm btn-quiet" id="cuDeathB">봇이 처리(봇 추기경 무시)</button></div>
      ${c.noRome ? "" : `<div class="cu-act"><select class="input sm" id="cuRomeWho" aria-label="로마 칸"><option value="">로마 칸 비우기</option>${roles.filter(r => cuCath(pg, r)).map(r => `<option value="${esc(r)}">${esc(cuName(pg, r))}</option>`).join("")}</select><button type="button" class="btn sm" id="cuRomeAlly">교황령 동맹으로</button><button type="button" class="btn sm" id="cuRomeRule">로마 지배로</button></div>`}
      <div class="cu-act"><label class="small" for="cuN">일반 칸 수</label><select class="input sm" id="cuN">${[0, 1, 2, 3, 4, 5, 6].map(k => `<option value="${k}"${(c.n || 0) === k ? " selected" : ""}>${k ? k + "개" : `자동(${cuAutoN(pg)}개)`}</option>`).join("")}</select><button type="button" class="btn sm btn-quiet" id="cuOff">추적 끄기</button></div>
    </div>
    <p class="small muted">${esc(romeHint)} 추기경을 얻으면 1번 칸에 놓고 나머지를 오른쪽으로 옮기며 맨 오른쪽 추기경은 돌아갑니다. 잃으면(파문·추기경 사망) 남은 추기경을 왼쪽으로 당깁니다. 칸을 직접 고쳐도 됩니다. 봇의 추기경 수와 교황청 통제자는 이 트랙을 따릅니다.</p>
  </details>`;
}
function curiaWire(root, g, pg) {
  if (!root) return;
  const ed = e => editGame({ k: "curia", ...e });
  const val = id => (root.querySelector("#" + id) || {}).value || "";
  const on = (id, f) => { const el = root.querySelector("#" + id); if (el) el.addEventListener("click", f); };
  on("cuStart", () => { ed({ op: "set", v: curiaInit(state.game) }); toast("교황청 추기경 트랙을 추적합니다. 실제 교황청과 다르면 칸을 고쳐 주세요.", 5000); });
  const box = root.querySelector("#cuBox"); if (box) box.addEventListener("toggle", () => { cuUi.open = box.open; });
  root.querySelectorAll("[data-cuslot]").forEach(s => s.addEventListener("change", () => {
    const c = cuNorm(pg.curia), i = +s.dataset.cuslot;
    if (i < 0) c.rome = s.value; else c.s[i] = s.value;
    ed({ op: "set", v: c });
  }));
  on("cuGain", () => { const id = val("cuGainWho"); if (!id) { toast("추기경을 얻은 플레이어를 고르세요."); return; }
    const r = cuAdd(pg, pg.curia, id); if (r.blocked) { toast(`${cuName(pg, id)}은 로마를 지배하는 동안 다른 추기경을 얻지 못합니다(규칙서 45쪽).`, 5000); return; }
    ed({ op: "add", v: id }); if (r.bumped) toast(`${cuName(pg, r.bumped)}의 추기경이 맨 오른쪽 칸에서 밀려나 돌아갔습니다.`, 5000); });
  on("cuLose", () => { const id = val("cuLoseWho"); if (!id) { toast("추기경을 잃은 플레이어를 고르세요."); return; }
    const r = cuRm(pg, pg.curia, id); if (r.none) { toast(`${cuName(pg, id)}에게 잃을 일반 추기경이 없습니다(로마 추기경은 파문으로 잃지 않음).`, 5000); return; }
    ed({ op: "rm", v: [id] }); });
  const death = ib => { const r = cuDeath(pg, pg.curia, ib); if (r.none) { toast("제거할 추기경이 없습니다."); return; } ed({ op: "death", v: ib }); toast(`추기경 사망: ${cuName(pg, r.who)}의 ${cuSlotName(r.removed)} 칸 추기경을 제거했습니다.`, 5000); };
  on("cuDeath", () => death(false)); on("cuDeathB", () => death(true));
  on("cuRomeAlly", () => ed({ op: "rome", v: [val("cuRomeWho"), "ally"] }));
  on("cuRomeRule", () => { const id = val("cuRomeWho"); ed({ op: "rome", v: [id, "rome"] }); if (id && !pg.curia.romeFree) toast(`${cuName(pg, id)}은 로마를 지배하므로 다른 추기경을 버렸습니다(규칙서 45쪽).`, 5000); });
  const nSel = root.querySelector("#cuN"); if (nSel) nSel.addEventListener("change", () => ed({ op: "n", v: +nSel.value || null }));
  on("cuOff", () => confirmSheet("교황청 추기경 트랙 추적을 끌까요?", "<p>봇의 추기경 수와 교황청 통제자는 지금 값 그대로 두고, 앞으로는 예전처럼 직접 고칩니다.</p>", "끄기", () => ed({ op: "off" })));
}
/* 파문으로 제거할 수 있는 상대의 일반 추기경 주인 (로마 추기경 제외) */
const cuOppCards = (g, me) => [...new Set(g.curia ? cuNorm(g.curia).s.slice(0, cuN(g)).filter(id => id && id !== me) : [])];
/* 라운드 종료 4페이즈: 교황 통제자 보너스와 단독 교황 통제자 위신 */
function cuRoundText(x) {
  const g = x.g, ctrl = cuCtrl(g), sole = cuSole(g), nm = id => cuName(g, id), k = cuSolePres(g), cn = cuRoles(g).filter(id => cuCath(g, id)).length;
  const bot = ctrl && ctrl.startsWith("bot:") ? `${nm(ctrl)}은 교황 통제자로서 봇 파워 1을 얻는다(수입에 포함됨). ` : "";
  const pres = scNoSolePapalPrestige(g) ? "이 시나리오에서는 단독 교황 통제자에게 주어지는 위신이 없다." : sole ? `단독 교황 통제자 ${nm(sole)}은 위신 ${k}을(를) 얻는다(가톨릭 플레이어 국가 ${cn} − 1, 최대 3) — 앱이 위신에 기록한다.` : "단독 교황 통제자가 없어 교황청 위신은 없다.";
  return `교황청 추기경 트랙: ${cuSeqText(g)}. 교황 통제자 ${ctrl ? nm(ctrl) : "없음"}. ${bot}${pres} 활성 권력 투쟁과 십자군의 위신은 봇도 평소처럼 계산한다.`;
}
