/* ================================================================ 카드 자료 (무역·이벤트·목표·발상·행동 카드)
   CARDS: 배포판 — 카드 이름·번호·분류와 무역 카드 수치만 담음(효과 문구 없음).
   카드 진열 상태는 보드 상태 bx().cards 에 둔다(이전 단계·행동 취소로 함께 되돌림):
     ev: [왼쪽, 가운데, 오른쪽 이벤트 코드], coin: { 코드: 두카트 }, ms: [공개된 목표 id], msDone: { id: [국가] },
     ideas: [진열된 발상 키], ideaDone: { 키: [국가] }
   봇 상인 위치: bx().merch[국가] = 무역소 이름 (해상 무역소면 무역소 편집의 상인 칸도 맞춘다) */
const CD = (() => { const by = (a, k) => Object.fromEntries(a.map(o => [o[k], o])); return { tr: by(CARDS.tr, "c"), ev: by(CARDS.ev, "c"), ms: by(CARDS.ms, "id"), id: by(CARDS.id, "k"), ac: by(CARDS.ac, "c") }; })();
const MS_CAT = ["경제", "확장", "정치", "전쟁"], FOCUS_CAT = { Economics: 0, Expansion: 1, Politics: 2, Warfare: 3 };
const AC_TY = { admin: "행정", dip: "외교", mil: "군사" };
const cst = () => { const b = bx(); b.cards = b.cards || {}; const c = b.cards; c.ev = c.ev || ["", "", ""]; c.coin = c.coin || {}; c.ms = c.ms || []; c.msDone = c.msDone || {}; c.ideas = c.ideas || []; c.ideaDone = c.ideaDone || {}; c.seen = c.seen || []; c.trAdd = c.trAdd || []; return c; };
/* 이벤트 덱 추적: seen = 진열에서 나간 카드(봇·인간이 처리했거나 라운드 끝에 버림). 덱은 전반부 덱을 후반부 덱 위에 올린 하나의 덱(규칙서 39쪽) */
const markSeen = code => { const c = cst(); if (code && !c.seen.includes(code)) c.seen.push(code); };
function flushDisplay() { const c = cst(); c.ev.forEach(markSeen); c.ev = ["", "", ""]; c.coin = {}; c.hid = null; c.up = null; }
/* 진열 공간 (규칙서 16.2·12쪽): 라운드 시작에 플레이어 수+1장을 놓고 왼쪽 3장만 앞면. 이벤트 행동마다 앞면 1장을 가져가고,
   남은 앞면 카드마다 2D를 올리고, 뒷면 카드가 남아 있으면 1장을 공개한다.
   cst().hid = 아직 뒷면인 카드 수, cst().up = 지금 앞면이어야 하는 카드 수 (null이면 플레이어 수로 정한 기본값) */
const evPRn = () => (typeof gamePRs === "function" && state.game ? gamePRs().length : 0);
const evHid = () => { const c = cst(); return c.hid != null ? c.hid : Math.max(0, evPRn() + 1 - 3); };
const evUp = () => { const c = cst(); return c.up != null ? c.up : Math.min(3, evPRn() + 1 || 3); };
const evList = () => cst().ev.filter(Boolean);
const evNeed = () => evList().length < evUp();
/* 앞면 이벤트 하나를 가져감: 남은 앞면 카드에 2D씩, 왼쪽으로 당기고, 뒷면 카드가 남아 있으면 오른쪽 빈칸에 새로 공개 */
function takeEvent(code) {
  const C = cst(); if (!code) return;
  const had = C.ev.includes(code);
  delete C.coin[code]; markSeen(code);
  if (!had) return;
  const h = evHid(), u = evUp(), rest = C.ev.filter(v => v && v !== code);
  rest.forEach(v => { C.coin[v] = (C.coin[v] || 0) + 2; });
  C.ev = [...rest, "", "", ""].slice(0, 3);
  if (h > 0) { C.hid = h - 1; C.up = u; } else { C.hid = 0; C.up = Math.max(0, Math.min(u, rest.length + 1) - 1); }
}
/* 봇 이벤트 선택의 ‘왼쪽에서 몇 번째’는 앞면 카드를 왼쪽부터 센다(빈칸은 건너뜀) */
const evPickAt = i => { const L = evList(); return i === 0 ? L[0] : i === 1 ? (L[1] || L[L.length - 1]) : L[L.length - 1]; };
/* 시나리오별 이벤트 덱 (시나리오 책자의 '이벤트 덱'·변형 규칙 항목에서 뽑음 — scev/build_scev.py)
   CARDS.sc[시나리오][코드] = "1" 전반부 덱 | "2" 후반부 덱 | "v" 변형 규칙·교체·추가 카드 | "x" 운명을 거슬러 책자의 대체·변형 카드
   카드 자료(사이트)에 없는 확장 카드는 코드만 있는 빈 카드로 둔다. 국가 전용 카드의 국가는 국가 카드 번호(0NN)로 찾는다. */
(() => { const rn = CARDS.rn || {}; Object.values(CARDS.sc || {}).forEach(S => Object.keys(S).forEach(c => { if (CD.ev[c]) return; const g = /A-/.test(c) ? "A" : /B$/.test(c) ? "B" : "realm"; CD.ev[c] = { c, age: +c[0], g, cty: g === "realm" ? (rn[c.slice(1, 3)] || "") : "", ko: "", en: "", ed: "x", cond: [], eff: [], notes: [], stub: true }; })); })();
const evName = c => { const e = CD.ev[c]; return e ? (e.stub ? `${e.c} · 카드 자료 없음${e.cty ? ` (${e.cty})` : ""}` : `${e.c} ${e.ko}${e.cty ? ` (${e.cty})` : ""}`) : c; };
const STUB_ROW = { k: "자료", s: "이 카드는 카드 자료에 없습니다(운명을 거슬러 확장 카드). 실제 카드를 보고 처리하세요." };
const evRealm = e => { if (!e || !e.cty) return ""; const r = RL().find(o => o.ko === e.cty) || RL().find(o => realmKo(o.en) === e.cty); return r ? r.en : ""; };
const realmOfKoName = ko => { const r = RL().find(o => o.ko === ko); return r ? r.en : ""; };
const cardTxt = (L, pre) => (L || []).map(s => `${pre || ""}${s}`).join(" / ");
const curAge = () => (state.game && state.game.age) || 1;
/* ---------- 일반 선택 칸 (판단 상자 안): F().flags.pk[단계] ---------- */
const pkOf = dk => { const f = F() && F().flags; return f && f.pk ? f.pk[dk] : undefined; };
const pkSel = (dk, list) => { const v = pkOf(dk); return v != null && list.some(o => o.v === v) ? v : (list[0] ? list[0].v : ""); };
function pickField(dk, label, list, groups) {
  const sel = pkSel(dk, list);
  const opt = o => `<option value="${esc(o.v)}"${o.v === sel ? " selected" : ""}>${esc(o.label)}</option>`;
  const body = groups ? groups.map(([g, L]) => L.length ? `<optgroup label="${esc(g)}">${L.map(opt).join("")}</optgroup>` : "").join("") : list.map(opt).join("");
  return `<label class="field bj-npr"><span class="label">${esc(label)}</span><select class="input" data-bjpick="${esc(dk)}">${body || `<option value="">후보 없음</option>`}</select></label>`;
}
/* ---------- 카드 진열 편집 (보드 상태 패널과 이벤트 단계의 판단 상자에서 함께 씀) ---------- */
let evAll = !!store.get("eupop.evAll");
const SC_EV_GRP = [["1", "전반부 덱"], ["2", "후반부 덱"], ["v", "변형 규칙·교체·추가 카드"], ["x", "운명을 거슬러 대체·변형 카드"]];
const scEv = () => { const g = state.game, k = g && g.kr && g.kr.scenario; return (k && CARDS.sc && CARDS.sc[k]) || null; };
const evKindOrd = c => /A-/.test(c) ? 1 : /B$/.test(c) ? 2 : 0;
const evSort = L => L.slice().sort((a, b) => evKindOrd(a) - evKindOrd(b) || a.localeCompare(b));
/* 이 시나리오·이 시대에 쓰는 이벤트 — [[무리 이름, [코드…]]…]. 시나리오 자료가 없으면 null */
function scEvGroups(age) {
  const S = scEv(); if (!S) return null;
  const L = Object.keys(S).filter(c => +c[0] === age); if (!L.length) return null;
  const half = L.some(c => S[c] === "1" || S[c] === "2");
  return SC_EV_GRP.map(([k, g]) => [k === "v" && !half ? "이 시나리오 카드" : g, evSort(L.filter(c => S[c] === k))]).filter(([, A]) => A.length);
}
/* 지금 덱에 남은 카드 (나간 카드·진열 중인 카드 제외) */
function evDeckState(age) {
  const S = scEv(), c = cst(), out = new Set([...c.seen, ...c.ev.filter(Boolean)]);
  if (!S) return null;
  const L = Object.keys(S).filter(k => +k[0] === age), rem = k => L.filter(x => S[x] === k && !out.has(x)).length;
  const half = L.some(x => S[x] === "1" || S[x] === "2"), r1 = rem("1"), r2 = rem("2"), rv = rem("v"), rx = rem("x");
  return { half, r1, r2, rv, rx, cur: !half ? "" : r1 > 0 ? "1" : "2", seenN: c.seen.filter(x => +x[0] === age).length };
}
function evOpts(cur, slot) {
  const age = curAge(), c = cst(), others = new Set(c.ev.filter((v, i) => v && i !== slot)), seen = new Set(c.seen);
  const ok = k => k === cur || (!others.has(k) && !seen.has(k));
  const opt = k => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(evName(k))}${CD.ev[k] && CD.ev[k].ed && !CD.ev[k].stub ? " · 확장" : ""}</option>`;
  const SG = !evAll && scEvGroups(age), D = SG && evDeckState(age);
  let grp;
  if (SG) {
    grp = SG.map(([g, A]) => [g, A.filter(ok)]);
    if (D && D.half) { const n = { "전반부 덱": D.r1, "후반부 덱": D.r2 }; grp = grp.map(([g, A]) => [n[g] != null ? `${g} · 덱에 ${n[g]}장${(g === "전반부 덱" ? D.cur === "1" : D.cur === "2") ? " (지금 뽑는 덱)" : ""}` : g, A]); if (D.cur === "2") grp.sort((a, b) => (b[0].startsWith("후반부") ? 1 : 0) - (a[0].startsWith("후반부") ? 1 : 0)); }
    if (cur && !SG.some(([, A]) => A.includes(cur))) grp.push(["시나리오 덱 밖 (지금 고른 카드)", [cur]]);
  } else { const L = CARDS.ev.filter(e => e.age === age || e.c === cur); grp = [["국가 전용", L.filter(e => e.g === "realm")], ["일반 A", L.filter(e => e.g === "A")], ["일반 B", L.filter(e => e.g === "B")]].map(([g, A]) => [g, A.map(e => e.c).filter(ok)]); const X = evSort(Object.values(CD.ev).filter(e => e.stub && e.age === age).map(e => e.c)).filter(ok); if (X.length) grp.push(["카드 자료 없는 확장 카드", X]); if (cur && !grp.some(([, A]) => A.includes(cur))) grp.push(["지금 고른 카드", [cur]]); }
  return `<option value="">비어 있음</option>` + grp.filter(([, A]) => A.length).map(([g, A]) => `<optgroup label="${esc(g)}">${A.map(opt).join("")}</optgroup>`).join("");
}
function evScopeHTML() {
  const S = scEv(), k = state.game && state.game.kr && state.game.kr.scenario, age = curAge();
  if (!S) return `<p class="small muted">${k ? `${esc(k)} 시나리오의 이벤트 덱 자료가 없어 이 시대의 모든 이벤트를 보여 줍니다.` : "시나리오 이벤트 덱 자료가 없어 이 시대의 모든 이벤트를 보여 줍니다."} 진열에서 나간 카드는 목록에서 뺍니다.</p>`;
  const n = (scEvGroups(age) || []).reduce((a, [, A]) => a + A.length, 0), D = evDeckState(age);
  const deck = D ? (D.half ? `지금 뽑는 덱: <b>${D.cur === "1" ? "전반부" : "후반부"}</b> · 덱에 전반부 ${D.r1}장 · 후반부 ${D.r2}장` : `덱에 ${D.rv + D.rx}장`) : "";
  return `<p class="small muted cd-scope">${evAll ? `이 시대의 모든 이벤트를 보여 주는 중` : `${esc(k)} 이벤트 덱 ${n}장 중에서 보여 주는 중 (시나리오 책자의 이벤트 덱·변형 규칙 기준)`} <button type="button" class="mp-mini" data-cdevall="1">${evAll ? "이 시나리오 카드만" : "전체 보기"}</button></p>${deck ? `<p class="small cd-scope">${deck}${D.half && D.cur === "1" && D.r1 < 4 ? " — 전반부가 거의 끝나 이번 공개에서 후반부 카드가 나올 수 있음" : ""}</p>` : ""}`;
}
function evSeenHTML() {
  const c = cst(), age = curAge(), L = c.seen.filter(x => +x[0] === age);
  return `<details class="cd-seen"><summary class="small">진열에서 나간 카드 ${L.length}장 <span class="muted">(누르면 덱으로 되돌림)</span></summary>${L.length ? `<div class="chips">${L.map(x => `<button type="button" class="mp-chip" data-cdseenx="${esc(x)}" title="잘못 기록했으면 눌러 덱으로 되돌리기">${esc(evName(x))} ✕</button>`).join("")}</div>` : `<p class="small muted">아직 없음</p>`}
    <button type="button" class="mp-mini" data-cdflush="1">진열 비우기 (지금 진열된 카드를 나간 카드로)</button><p class="small muted">봇·인간이 처리한 이벤트와 라운드 종료 때 진열에 남은 카드는 앱이 자동으로 나간 카드로 기록합니다.</p></details>`;
}
function evRowHTML() {
  const c = cst(), pos = ["왼쪽", "가운데", "오른쪽"], need = evNeed(), n = evList().length, up = evUp(), hid = evHid();
  const msg = !need ? "" : n === 0 ? `이번 라운드에 앞면으로 공개된 이벤트 ${up}장을 왼쪽부터 고르세요.` : `앞면 이벤트가 ${n}장입니다. 이벤트를 가져간 뒤 뒷면 카드 1장을 공개했으면 그 카드를 빈칸에 고르세요. 더 공개할 뒷면 카드가 없었다면 ‘앞면’ 수를 줄이세요.`;
  const stp = (k, v, max, lab) => `<span class="small">${lab}</span><span class="mp-step"><button type="button" data-cdcnt="${k}" data-v="-1"${v <= 0 ? " disabled" : ""} aria-label="${lab} 줄이기">−</button><b class="mono">${v}</b><button type="button" data-cdcnt="${k}" data-v="1"${v >= max ? " disabled" : ""} aria-label="${lab} 늘리기">+</button></span>`;
  const cnt = `<div class="cd-cnt">${stp("up", up, 3, "앞면")}${stp("hid", hid, 9, "뒷면 남음")}<span class="small muted">기본값: 플레이어 국가 ${evPRn()}개 + 1장 진열, 왼쪽 3장 앞면(규칙서 16.2)</span></div>`;
  let firstNeed = true;
  const slot = (code, i) => { const nd = need && !code && i < up && firstNeed; if (nd) firstNeed = false;
    return `<div class="cd-slot${nd ? " need" : ""}"><span class="small ${nd ? "" : "muted"}">${nd ? (n ? "새로 공개 →" : pos[i]) : pos[i]}</span><select class="input sm" data-cdev="${i}">${evOpts(code, i)}</select>${code ? `<span class="mp-step"><button type="button" data-cdcoin="${esc(code)}" data-v="-1" aria-label="두카트 줄이기">−</button><b class="mono">${c.coin[code] || 0}D</b><button type="button" data-cdcoin="${esc(code)}" data-v="1" aria-label="두카트 늘리기">+</button></span><button type="button" class="mp-mini" data-cdtake="${esc(code)}" title="이 이벤트를 누가 가져감: 남은 앞면 카드에 2D씩, 왼쪽으로 당기고 뒷면 카드가 남았으면 오른쪽에 새로 공개">가져감</button>` : ""}</div>`; };
  return `<div class="cd-row${need ? " cd-need" : ""}"><b class="small">이벤트 진열 (${AGE_KO[curAge() - 1]} 카드)</b>${msg ? `<p class="small warnline">${esc(msg)}</p>` : ""}${evScopeHTML()}${c.ev.map(slot).join("")}${cnt}${evSeenHTML()}</div>`;
}
function msRowHTML() {
  const c = cst(), age = curAge(), have = new Set(c.ms);
  const add = CARDS.ms.filter(m => m.age <= age && !have.has(m.id));
  return `<div class="cd-row"><b class="small">공개된 목표</b>${c.ms.length ? `<div class="chips">${c.ms.map(id => { const m = CD.ms[id]; const d = c.msDone[id] || []; return `<button type="button" class="mp-chip on" data-cdmsx="${esc(id)}" title="누르면 빼기">${esc(MS_CAT[m.cat])} · ${esc(m.ko)}${d.length ? ` <small>달성: ${esc(d.map(realmKo).join(", "))}</small>` : ""} ✕</button>`; }).join("")}</div>` : `<p class="small muted">아직 없음</p>`}
    <select class="input sm" data-cdmsadd="1"><option value="">+ 목표 추가</option>${MS_CAT.map((g, i) => `<optgroup label="${g}">${add.filter(m => m.cat === i).map(m => `<option value="${esc(m.id)}">${esc(m.ko)} (${AGE_KO[m.age - 1]})</option>`).join("")}</optgroup>`).join("")}</select></div>`;
}
function ideaRowHTML() {
  const c = cst(), prs = gamePRs(), have = new Set(c.ideas);
  const add = CARDS.id.filter(o => o.age <= curAge() && !have.has(o.k));
  const row = k => { const o = CD.id[k], d = c.ideaDone[k] || []; return `<div class="cd-idea"><span class="small"><b>${esc(IDEA_KO[o.ty])}</b> ${esc(o.ko)} <button type="button" class="mp-mini" data-cdidx="${esc(k)}" aria-label="진열에서 빼기">✕</button></span><span class="cd-who">${prs.map(x => `<button type="button" class="mp-tog" data-cdidr="${esc(k)}" data-r="${esc(x.realm)}" aria-pressed="${d.includes(x.realm)}">${esc(x.label)}</button>`).join("")}</span></div>`; };
  return `<div class="cd-row"><b class="small">진열된 발상 · 연구한 국가</b>${c.ideas.length ? ["admin", "diplo", "mil"].map(t => c.ideas.filter(k => CD.id[k].ty === t).map(row).join("")).join("") : `<p class="small muted">아직 없음</p>`}
    <select class="input sm" data-cdidadd="1"><option value="">+ 발상 추가</option>${["admin", "diplo", "mil"].map(t => `<optgroup label="${IDEA_KO[t]}">${add.filter(o => o.ty === t).map(o => `<option value="${esc(o.k)}">${esc(o.ko)}</option>`).join("")}</optgroup>`).join("")}</select></div>`;
}
function cardPanelHTML() {
  if (!state.game) return "";
  return `<details class="mp-grp bx" data-grp="__cards"${capSt.open.__cards ? " open" : ""}><summary><span class="mp-gname">카드 진열</span><span class="mp-gmeta">이벤트 ${cst().ev.filter(Boolean).length}${evNeed() ? " · 새 공개 필요" : ""} · 목표 ${cst().ms.length} · 발상 ${cst().ideas.length}</span></summary><div class="mp-gbody">${evRowHTML()}${trDeckHTML()}${msRowHTML()}${ideaRowHTML()}${merchHTML()}
    <p class="small muted">${esc(CARDS.src)}. 봇 이벤트 선택·초점 목표·발상 연구 판단에 씁니다.</p></div></details>`;
}
function merchHTML() { const L = state.game.botPlayers.map(b => `${natName(b)}봇: ${esc((bx().merch || {})[natRealm(b.nation)] || "모름")}`); return `<p class="small">봇 상인 위치 — ${L.join(" · ")}</p>`; }
function cardClick(d) {
  const c = cst();
  if (d.cdevall) { evAll = !evAll; store.set("eupop.evAll", evAll); return true; }
  if (d.cdseenx) { c.seen = c.seen.filter(x => x !== d.cdseenx); mapSave(); return true; }
  if (d.cdflush) { flushDisplay(); mapSave(); return true; }
  if (d.cdtake) { takeEvent(d.cdtake); mapSave(); return true; }
  if (d.cdcnt) { if (d.cdcnt === "up") c.up = Math.max(0, Math.min(3, evUp() + +d.v)); else c.hid = Math.max(0, evHid() + +d.v); mapSave(); return true; }
  if (d.cdtrc) { const n = +d.cdtrc, i = c.trAdd.indexOf(n); if (i >= 0) c.trAdd.splice(i, 1); else c.trAdd.push(n); mapSave(); return true; }
  if (d.cdtrall) { trAll = !trAll; store.set("eupop.trAll", trAll); return true; }
  if (d.cdcoin) { c.coin[d.cdcoin] = Math.max(0, (c.coin[d.cdcoin] || 0) + +d.v); if (!c.coin[d.cdcoin]) delete c.coin[d.cdcoin]; mapSave(); return true; }
  if (d.cdmsx) { c.ms = c.ms.filter(id => id !== d.cdmsx); mapSave(); return true; }
  if (d.cdidx) { c.ideas = c.ideas.filter(k => k !== d.cdidx); mapSave(); return true; }
  if (d.cdidr) { const L = c.ideaDone[d.cdidr] = c.ideaDone[d.cdidr] || []; const i = L.indexOf(d.r); if (i >= 0) L.splice(i, 1); else L.push(d.r); mapSave(); return true; }
  return false;
}
function cardChange(t) {
  const d = t.dataset, c = cst();
  if (d.cdev != null) { const old = c.ev[+d.cdev]; c.ev[+d.cdev] = t.value; if (old && old !== t.value && !c.ev.includes(old)) delete c.coin[old]; mapSave(); return true; }
  if (d.cdmsadd) { if (t.value && !c.ms.includes(t.value)) c.ms.push(t.value); mapSave(); return true; }
  if (d.cdidadd) { if (t.value && !c.ideas.includes(t.value)) c.ideas.push(t.value); mapSave(); return true; }
  return false;
}
/* ---------- 이벤트 행동 (1인&봇 규칙서 9쪽) ---------- */
const opponentRealms = x => gamePRs().filter(o => o.realm !== natRealm(x.actor)).map(o => o.realm);
const evCands = (x, who) => { const B = natRealm(x.actor), O = new Set(opponentRealms(x)); return cst().ev.filter(Boolean).filter(c => { const R = evRealm(CD.ev[c]); return who === "own" ? R === B : O.has(R); }); };
const evWarOpp = x => { const g = x.g || state.game, ws = warsOf(g, botId(x.actor)).map(id => keyRealm(id) || (id.startsWith("bot:") ? natRealm(id.slice(4)) : "")); return evCands(x, "opp").filter(c => ws.includes(evRealm(CD.ev[c]))); };
const effRows = L => (L || []).map(t => { const m = /^([AB]\))\s*([^:：]{1,40})[:：]\s*(.*)$/.exec(t) || /^([^:：]{1,24})[:：]\s*(.*)$/.exec(t); return m ? (m.length === 4 ? { k: `${m[1]} ${m[2]}`, s: m[3] } : { k: m[1], s: m[2] }) : { k: "", s: t }; }).map(r => ({ ...r, k: r.k || "·" }));
const evRows = c => { const e = CD.ev[c]; if (!e) return []; if (e.stub) return [STUB_ROW]; return [...effRows(e.eff), ...(e.cond.length ? [{ k: "조건", s: cardTxt(e.cond) }] : []), ...e.notes.map(n => ({ k: "참고", s: n }))]; };
const evShow = c => { const e = CD.ev[c]; if (!e) return ""; if (e.stub) return evName(c); return `${evName(c)} — ${cardTxt(e.eff)}${e.notes.length ? ` · ${cardTxt(e.notes)}` : ""}`; };
const evPicked = () => F() && F().flags.evPick;
const needRow = () => { const n = evList().length; return { why: n ? `진열이 아직 갱신되지 않았습니다: 앞면 이벤트 ${n}장, 앞면이어야 하는 카드 ${evUp()}장. 앞 차례에 이벤트를 가져가면 남은 카드가 왼쪽으로 당겨지고 뒷면 카드 1장이 오른쪽에 공개됩니다 — 새로 공개된 카드를 아래 빈칸에 고르면 판단합니다.` : "카드 진열(아래)에서 이번 라운드에 공개된 이벤트를 고르면 판단합니다.", extra: evRowHTML() }; };
/* 진열이 덜 채워졌으면(새 공개 대기) 판단하지 않고 진열 편집을 먼저 보인다. 판단할 때도 진열 편집은 늘 함께 보인다 */
const evGate = fn => x => { if (evNeed() || !evList().length) return needRow(); const j = fn(x); return j ? { ...j, extra: (j.extra || "") + evRowHTML() } : { extra: evRowHTML() }; };
Object.assign(BJ, {
  "event.roll": evGate(() => ({ lead: "공개된 이벤트", rows: evRowsBrief0() })),
  "event.e1": evGate(() => evSlotJ(0)), "event.e2": evGate(() => evSlotJ(1)), "event.e3": evGate(() => evSlotJ(2)),
  "event.oppRev": evGate(x => { const L = evCands(x, "opp"); return { v: L.length > 0, rows: evRowsBrief(x), why: L.length ? "" : "공개된 이벤트 중 상대 플레이어의 국가 전용 이벤트가 없습니다." }; }),
  "event.ownRev": evGate(x => { const L = evCands(x, "own"); return { v: L.length > 0, rows: evRowsBrief(x), why: L.length ? "" : "공개된 이벤트 중 봇의 국가 전용 이벤트가 없습니다." }; }),
  "event.warOpp": evGate(x => { const L = evWarOpp(x); return { v: L.length > 0, why: L.length ? `전쟁 중인 상대의 국가 전용 이벤트: ${L.map(evName).join(", ")}` : "국가 전용 이벤트가 공개된 상대 중 전쟁 중인 국가가 없습니다." }; }),
  "event.pickOpp": evGate(x => { const W = evWarOpp(x), L = W.length && (F().trail || []).some(t => t.node === "warOpp") ? W : evCands(x, "opp"); return L.length ? { why: "넘기면 고른 이벤트를 봇이 선택한 이벤트로 기록합니다.", pick: { label: "선택할 상대의 국가 전용 이벤트", list: L.map(c => ({ v: c, label: evName(c) })) } } : null; }),
  "event.pickOwn": evGate(x => { const L = evCands(x, "own"); return L.length ? { why: "넘기면 이 이벤트를 봇이 선택한 이벤트로 기록합니다.", pick: { label: "봇의 국가 전용 이벤트", list: L.map(c => ({ v: c, label: evName(c) })) } } : null; }),
  "event.bpDelta": () => evNeed() && evList().length ? { why: "앞 단계에서 이벤트를 진열에서 치웠습니다. 뒷면 카드를 1장 공개했다면 아래 빈칸에 고르세요(다음 이벤트 판단에 씀).", extra: evRowHTML() } : null,
  "event.coinA": () => coinJ(), "event.coinB": () => coinJ(), "event.coinC": () => coinJ(),
  "event.isOpp": x => { const c = evPicked(), e = CD.ev[c]; if (!e) return null; const R = evRealm(e), opp = opponentRealms(x).includes(R); return { v: opp, lead: evName(c), rows: [{ k: "종류", v: e.g === "realm" ? `${e.cty} 전용` : "일반 이벤트", s: e.g === "realm" ? (opp ? "상대 플레이어 국가" : R === natRealm(x.actor) ? "봇 자신의 국가" : "플레이어 국가가 아님") : "" }, { k: "처리", v: opp ? "B" : "A", tone: "ok" }] }; },
  "event.resA": () => resJ("A"), "event.resB": () => resJ("B"),
  "event.side": () => { const e = CD.ev[evPicked()]; return e ? { lead: `${evName(e.c)} — 부가 효과·참고`, rows: e.notes.length ? e.notes.map(n => ({ k: "·", s: n })) : [{ k: "·", s: "자료에 없음" }] } : null; },
  "unpicked.q": () => sideRowJ(), "round.a0": () => sideRowJ()
});
function evSlotJ(i) { const c = evPickAt(i), n = evList().length; if (!c) return needRow(); return { lead: `${["가장 왼쪽", "왼쪽에서 두 번째", "가장 오른쪽"][i]}: ${evName(c)}`, rows: evRows(c), why: `넘기면 이 이벤트를 봇이 선택한 것으로 기록합니다.${n < 3 ? ` 앞면 이벤트가 ${n}장뿐이라 ${i === 1 && n < 2 ? "두 번째 카드가 없어 남은 카드" : "그 가운데"}를 고릅니다.` : ""}` }; }
const evRowsBrief0 = () => cst().ev.map((c, i) => ({ k: ["1 왼쪽", "2 가운데", "3 오른쪽"][i], v: c ? evName(c) : "비어 있음", s: c && cst().coin[c] ? `두카트 ${cst().coin[c]}` : "", tone: c ? "" : "no" }));
/* 진열된 이벤트마다 누구의 이벤트인지 */
function evRowsBrief(x) { const B = natRealm(x.actor), O = new Set(opponentRealms(x)); return cst().ev.map((c, i) => { if (!c) return { k: ["1 왼쪽", "2 가운데", "3 오른쪽"][i], v: "비어 있음", tone: "no" }; const e = CD.ev[c], R = evRealm(e); const who = e.g !== "realm" ? "일반 이벤트" : R === B ? "봇 자신의 국가 전용" : O.has(R) ? "상대 플레이어 국가 전용" : e.cty ? `${e.cty} 전용(플레이어 국가 아님)` : "국가 전용(어느 국가인지 자료 없음 — 카드를 확인하세요)"; return { k: ["1 왼쪽", "2 가운데", "3 오른쪽"][i], v: e.stub ? evName(c) : `${e.c} ${e.ko}`, s: who + (cst().coin[c] ? ` · 두카트 ${cst().coin[c]}` : ""), tone: R === B || O.has(R) ? "ok" : "no" }; }); }
function coinJ() { const c = evPicked(); if (!c) return null; const n = cst().coin[c] || 0; return { v: n > 0, why: `${evName(c)}에 놓인 두카트: ${n}` }; }
function resJ(k) { const c = evPicked(), e = CD.ev[c]; if (!e) return null; if (e.stub) return { lead: evName(c), rows: [STUB_ROW], why: RES_WHY() }; const t = e.eff.find(s => s.startsWith(k + ")")) || e.eff[k === "A" ? 0 : 1] || ""; return { lead: evName(c), rows: [...effRows([t]), ...(e.cond.length ? [{ k: "조건", s: cardTxt(e.cond) }] : [])], why: RES_WHY() }; }
function RES_WHY() { const h = evHid(); return `넘기면 이 이벤트를 진열에서 치우고, 남은 앞면 이벤트마다 2D를 올린 뒤 왼쪽으로 당깁니다(규칙서 12쪽). ${h > 0 ? `뒷면 카드가 ${h}장 남아 있으니 1장을 공개해 오른쪽 빈칸에 고르세요.` : "남은 뒷면 카드가 없어 새로 공개하지 않습니다."}`; }
function sideRowJ() { const L = cst().ev.filter(Boolean); return L.length ? { lead: "진열에 남은 이벤트의 부가 효과", rows: L.map(c => ({ k: evName(c), s: cardTxt(CD.ev[c].notes) || "자료에 없음" })), extra: evRowHTML() } : { why: "카드 진열에서 남은 미선택 이벤트를 고르면 부가 효과를 보여 줍니다.", extra: evRowHTML() }; }
["event.e1", "event.e2", "event.e3"].forEach((k, i) => { STEP_APPLY[k] = (x, f) => { const c = evPickAt(i); if (c) f.evPick = c; }; });
["event.pickOpp", "event.pickOwn"].forEach(k => { STEP_APPLY[k] = (x, f) => { const j = BJ[k](x); if (j && j.pick) f.evPick = pkSel(k, j.pick.list); }; });
["event.resA", "event.resB"].forEach(k => { STEP_APPLY[k] = (x, f) => { const c = f.evPick; if (c) takeEvent(c); }; });
/* 라운드 종료(5페이즈): 진열에 남은 카드는 버려지고 다음 라운드에 새로 공개 (규칙서 39쪽 16.2) */
STEP_APPLY["round.deck"] = () => { if (cst().ev.some(Boolean)) flushDisplay(); };
/* ---------- 초점 행동: 초점과 일치하는 목표 (목표 카드 종류: 경제·확장·정치·전쟁) ---------- */
const msCands = x => { const cat = FOCUS_CAT[x.p.focus], B = natRealm(x.actor); return cst().ms.filter(id => CD.ms[id] && CD.ms[id].cat === cat && !(cst().msDone[id] || []).includes(B)); };
BJ["focus.milestone"] = x => { const cat = FOCUS_CAT[x.p.focus]; if (cat == null) return null; if (!cst().ms.length) return { why: "카드 진열에서 공개된 목표를 고르면 판단합니다.", extra: msRowHTML() };
  const L = msCands(x); return { v: L.length > 0, lead: `봇 초점: ${MS_CAT[cat]}`, rows: L.map(id => ({ k: CD.ms[id].ko, s: cardTxt(CD.ms[id].cond), tone: "ok" })), why: L.length ? "" : `공개된 목표 중 봇이 아직 달성하지 않은 ${MS_CAT[cat]} 목표가 없습니다.`, extra: msRowHTML() }; };
BJ["focus.achieve"] = x => { const L = msCands(x); if (!L.length) return null; const id = pkSel("focus.achieve", L.map(v => ({ v }))), m = CD.ms[id], n = (cst().msDone[id] || []).length;
  return { pickFirst: true, pick: { label: "달성할 목표", list: L.map(v => ({ v, label: CD.ms[v].ko })) }, lead: m.ko, rows: [{ k: "조건", s: cardTxt(m.cond) }, { k: "보상", v: `${n + 1}번째 달성 · 위신 ${[5, 3, 1][n] || 0}`, s: cardTxt(m.eff), tone: "ok" }], why: "넘기면 이 목표를 봇이 달성한 것으로 기록합니다." }; };
STEP_APPLY["focus.achieve"] = (x, f, B) => { const L = msCands(x); if (!L.length) return; const id = pkSel("focus.achieve", L.map(v => ({ v }))); const D = cst().msDone; D[id] = [...new Set([...(D[id] || []), B])]; };
/* ---------- 발상 행동: 진열된 발상 (연구하지 않은 발상 우선, 그다음 무작위) ---------- */
const ideaCands = x => { const B = natRealm(x.actor), t = x.f.ideaType; return cst().ideas.filter(k => CD.id[k] && CD.id[k].ty === t && !(cst().ideaDone[k] || []).includes(B)); };
BJ["idea.avail"] = x => { if (!cst().ideas.length) return { why: "카드 진열에서 진열된 발상을 고르면 판단합니다.", extra: ideaRowHTML() }; const L = ideaCands(x); return { v: L.length > 0, lead: `${IDEA_KO[x.f.ideaType]} 발상 중 봇이 연구하지 않은 것`, rows: L.map(k => ({ k: CD.id[k].ko, v: (cst().ideaDone[k] || []).length ? `연구: ${(cst().ideaDone[k] || []).map(realmKo).join(", ")}` : "아무도 연구 안 함" })), why: L.length ? "" : `진열된 ${IDEA_KO[x.f.ideaType]} 발상을 봇이 모두 연구했습니다.`, extra: ideaRowHTML() }; };
BJ["idea.allDone"] = x => { const B = natRealm(x.actor), L = cst().ideas; if (!L.length) return null; const left = L.filter(k => !(cst().ideaDone[k] || []).includes(B)); return { v: left.length === 0, why: left.length ? `아직 연구하지 않은 발상: ${left.map(k => CD.id[k].ko).join(", ")}` : "진열된 발상을 모두 연구했습니다." }; };
BJ["idea.research"] = x => { const L = ideaCands(x); if (!L.length) return null; const none = k => !(cst().ideaDone[k] || []).length;
  const S = [...L.filter(none), ...L.filter(k => !none(k))], list = S.map(k => ({ v: k, label: `${CD.id[k].ko}${none(k) ? " · 아무도 연구 안 함" : ""}` })), k = pkSel("idea.research", list), o = CD.id[k];
  return { pickFirst: true, pick: { label: "연구할 발상", list }, lead: `${o.ko} (${IDEA_KO[o.ty]} · ${o.cost})`, rows: [...effRows(o.eff), ...o.notes.map(n => ({ k: "참고", s: n }))], why: `연구하지 않은 발상 우선${L.filter(none).length !== 1 ? ", 여럿이거나 없으면 무작위(주사위)로 고르세요" : ""}. 넘기면 봇이 연구한 것으로 기록합니다.` }; };
STEP_APPLY["idea.research"] = (x, f, B) => { const j = BJ["idea.research"](x); if (!j || !j.pick) return; const k = pkSel("idea.research", j.pick.list); f.ideaKey = k; const D = cst().ideaDone; D[k] = [...new Set([...(D[k] || []), B])]; };
BJ["idea.qq"] = x => { const k = F() && F().flags.ideaKey; return k ? { v: k === "quest-new-world", why: `방금 연구한 발상: ${CD.id[k] ? CD.id[k].ko : k}` } : null; };
/* ---------- 무역 (규칙서 34쪽 무역소 적격성, 1인&봇 규칙서 4·12쪽) ---------- */
/* 수도에서 무역소까지 봇의 도시·종속국·영향력(지역, 황제면 제국 영향력 포함)과 함선(해상 구역)으로 이어진 곳 */
function tradeReach(R) {
  const cap = capRegion(R), pres = new Set();
  bAll().forEach(({ p, st }) => { if (st.own === R || st.vas === R) pres.add(p.r); });
  Object.entries(bx().inf).forEach(([rid, o]) => { if (o[R] > 0) pres.add(rid); });
  if (R === empPR()) Object.entries(bx().imp).forEach(([rid, n]) => { if (n > 0) pres.add(rid); });   // 황제의 제국 영향력도 연결 (규칙서 43쪽)
  const ships = new Set(botShipSeas(R)), seen = new Set(), q = [];
  if (cap) { seen.add(cap); q.push(cap); }
  for (let i = 0; i < q.length; i++) {
    const id = q[i];
    if (MX.R[id]) { (MX.R[id].land || []).forEach(n => { if (pres.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } }); (MX.R[id].sea || []).forEach(s => { if (ships.has(s) && !seen.has(s)) { seen.add(s); q.push(s); } }); }
    else if (MX.S[id]) { (MX.S[id].sea || []).forEach(s => { if (ships.has(s) && !seen.has(s)) { seen.add(s); q.push(s); } }); (MX.S[id].regions || []).forEach(r => { if (pres.has(r) && !seen.has(r)) { seen.add(r); q.push(r); } }); }
  }
  return seen;
}
const nodeSeas = nd => nd.tp ? (MX.T[nd.tp] ? MX.T[nd.tp].sea : []) : (nd.far || []);
function nodeOk(nd, R, reach) {
  reach = reach || tradeReach(R);
  if (nd.reg) {
    const R0 = nd.reg, near = [R0, ...((MX.R[R0] && MX.R[R0].land) || [])];
    const city = bAll().some(({ p, st }) => st.own === R && st.size && near.includes(p.r));
    const conn = near.some(r => reach.has(r));
    return { ok: city && conn, why: !city ? "인접한 봇 도시 없음" : !conn ? "수도와 연결 안 됨" : "인접한 봇 도시 있음" };
  }
  /* 해상·먼 대륙 무역소: 인접 해상 구역에 수도와 이어진 자기 함선이 있어야 한다(항구만으로는 연결되지 않음, 규칙서 15·34쪽) */
  const S = nodeSeas(nd);
  if (S.some(s => reach.has(s))) return { ok: true, why: "수도와 연결됨(인접 해상 구역의 함선)" };
  return { ok: false, why: S.some(s => unitsAt(s, R) > 0) ? "인접 해상 구역에 함선은 있으나 수도와 연결 안 됨" : "인접 해상 구역에 함선 없음" };
}
/* 인간 플레이어의 무역소 적격성(규칙서 34쪽): 수도와 연결만 보면 된다. 내륙 무역소는 그 지역 자체는 빼고 인접 지역까지 연결 */
function humNodeOk(nd, R, reach) {
  reach = reach || tradeReach(R);
  if (nd.reg) { const near = [nd.reg, ...((MX.R[nd.reg] && MX.R[nd.reg].land) || [])], ok = near.some(r => reach.has(r)); return { ok, why: ok ? "수도와 연결됨" : "수도와 연결 안 됨" }; }
  return nodeOk(nd, R, reach);
}
const nodeCondOk = (nd, R) => { if (!nd.cond || !nd.cond.length) return { ok: true, txt: "" };
  const L = nd.pv.map(([n]) => n).filter(n => PV[n]); const own = L.filter(n => provState(n).own === R);
  const need = nd.cond.join(" ");
  if (!L.length) return { ok: null, txt: `카드 조건(직접 확인): ${need}` };
  return { ok: own.length > 0, txt: `카드 조건: ${need} → ${own.length ? `${own.join(", ")} 소유` : "주요 지방 없음"}` }; };
function tradeResult(card, R) {
  const reach = tradeReach(R);
  for (const nd of card.nodes) {
    const ok = nodeOk(nd, R, reach), cd = nodeCondOk(nd, R);
    if (ok.ok && cd.ok !== false) {
      const base = nd.tp || nd.reg ? 2 : 3, pir = nd.tp ? tpPir(nd.tp) : 0;
      return { nd, bp: Math.max(0, base - pir), why: `${nd.ko}(${ndKind(nd)}) — ${ok.why}${pir ? ` · 해적 ${pir}` : ""}${cd.txt ? ` · ${cd.txt}` : ""}`, sub: [`${ndKind(nd)} 무역소 · ${ok.why}`, base === 3 ? "먼 대륙이라 봇 파워 3" : "", pir ? `해적 ${pir}척만큼 감소` : "", cd.txt, nd.far ? "인접 해상 구역은 추정" : ""].filter(Boolean).join(" · ") };
    }
  }
  return { nd: null, bp: 0, why: `거래할 수 있는 무역소 없음 (${card.nodes.map(nd => `${nd.ko}: ${nodeOk(nd, R, reach).why}`).join(" · ")})` };
}
const ndKind = nd => nd.reg ? "내륙" : nd.tp ? "해상" : "먼 대륙";
const trTitle = t => `${t.c} ${t.ko.split(" — ")[0]}${t.mark ? ` ${t.mark}` : ""}`;
function tradeRows(t) {
  return state.game.botPlayers.map(b => { const R = natRealm(b.nation), reach = tradeReach(R), r = tradeResult(t, R);
    if (r.nd) return { k: `${natName(b)}봇`, v: `${r.nd.ko} · 봇 파워 ${r.bp}`, s: r.sub, tone: "ok" };
    const g = {}; t.nodes.forEach(nd => { const w = nodeOk(nd, R, reach).why, c = nodeCondOk(nd, R); const k = nodeOk(nd, R, reach).ok && c.ok === false ? "카드 조건 미충족" : w; (g[k] = g[k] || []).push(nd.ko); });
    return { k: `${natName(b)}봇`, v: "거래 없음", s: Object.entries(g).map(([w, L]) => `${L.join("·")}: ${w}`).join(" / "), tone: "no" }; });
}
/* ---------- 무역 덱 (시나리오 책자의 '무역 덱' 항목 · 규칙서 34–35쪽 12.1·12.6) ----------
   카드마다 deck(시작 덱) · aside(따로 빼 둠 → 그 카드의 먼 대륙 번호에 처음 영유권·DNPR 토큰이 놓이면 합류) · out(이 시나리오에서 안 씀).
   합류한 먼 대륙 번호는 보드 상태 bx().cards.trAdd 에 둔다. */
const TR_AR = { 1: "아메리카", 2: "아프리카", 3: "인도·아라비아", 4: "극동" };
let trAll = !!store.get("eupop.trAll");
const trRule = () => { const g = state.game, k = g && g.kr && g.kr.scenario; return (k && CARDS.trd && CARDS.trd[k]) || null; };
function trBase(t, R) {
  if (!R) return "deck";
  if (R.only) return R.only.includes(t.c) ? "deck" : "out";
  const has = L => !!t.mark && (L || []).includes(t.mark), exc = (R.exceptCol || []).some(n => t.col.includes(n));
  let s = "deck";
  if (has(R.removeMarks)) s = exc ? "aside" : "out";
  else if (has(R.asideMarks)) s = exc ? "deck" : "aside";
  if ((R.aside || []).includes(t.c)) s = "aside";
  if (s === "aside" && (R.backCol || []).some(n => t.col.includes(n))) s = "deck";
  if ((R.remove || []).includes(t.c)) s = "out";
  if ((R.keep || []).includes(t.c)) s = "deck";
  return s;
}
function trState() {
  const R = trRule(), add = cst().trAdd, o = {};
  CARDS.tr.forEach(t => { const b = trBase(t, R); o[t.c] = b === "aside" && t.col.some(n => add.includes(n)) ? "joined" : b; });
  return o;
}
const trLabel = t => `${t.c} ${t.ko}${t.mark ? ` ${t.mark}` : ""}`;
function trGroups() {
  const S = trState(), by = k => CARDS.tr.filter(t => S[t.c] === k).map(t => ({ v: t.c, label: trLabel(t) }));
  const deck = [...by("deck"), ...by("joined")].sort((a, b) => a.v.localeCompare(b.v));
  return [["무역 덱", deck], ...(trAll ? [["따로 빼 둔 카드 (먼 대륙 발견 전)", by("aside")], ["이 시나리오에서 안 씀", by("out")]] : [])].filter(([, L]) => L.length);
}
const trList = () => trGroups().flatMap(([, L]) => L);
function trDeckHTML() {
  const R = trRule(), S = trState(), n = k => Object.values(S).filter(v => v === k).length, add = cst().trAdd;
  const k = state.game && state.game.kr && state.game.kr.scenario;
  return `<div class="cd-row cd-tr"><b class="small">무역 덱 (${R ? `${esc(k)} · ${esc(R.src || "시나리오 책자")}` : "시나리오 규칙 자료 없음 — 모든 카드"})</b>
    <p class="small">덱 ${n("deck") + n("joined")}장${n("joined") ? `(합류 ${n("joined")}장 포함)` : ""} · 따로 빼 둠 ${n("aside")}장 · 안 씀 ${n("out")}장${R && R.note ? ` · ${esc(R.note)}` : ""}</p>
    <span class="small muted">먼 대륙 첫 영유권·DNPR 토큰이 놓인 대륙 (빼 둔 그 번호 카드가 덱에 합류)</span>
    <span class="cd-who">${Object.entries(TR_AR).map(([v, a]) => `<button type="button" class="mp-tog" data-cdtrc="${v}" aria-pressed="${add.includes(+v)}">${v} ${a}</button>`).join("")}</span>
    <button type="button" class="mp-mini" data-cdtrall="1">${trAll ? "무역 카드 선택지: 덱만" : "무역 카드 선택지: 빼 둔·안 쓰는 카드도"}</button></div>`;
}
const curTrade = dk => CD.tr[pkSel(dk, trList())];
BJ["naval.trade"] = x => { const t = curTrade("naval.trade"); if (!t) return null;
  const S = trState(), st = S[t.c];
  return { pickFirst: true, pick: { label: "뽑은 무역 카드", list: trList() }, groups: trGroups(), extra: trDeckHTML(), lead: `${trTitle(t)}${st === "aside" ? " · 아직 덱에 없는 카드" : st === "out" ? " · 이 시나리오에서 안 쓰는 카드" : ""}`, chips: t.nodes.map((nd, i) => `${i + 1}. ${nd.ko} · ${ndKind(nd)}${nd.sec.length ? ` (보조 ${nd.sec.join(", ")})` : ""}`), rows: tradeRows(t),
    why: "봇은 위쪽 무역소부터 확인해 거래할 수 있는 첫 곳에서 거래합니다. 연결 = 수도에서 봇의 도시·종속국·영향력(지역)과 함선(해상 구역)으로 이어짐. 해상·먼 대륙 무역소는 인접 해상 구역에 그렇게 이어진 봇 함선이 있어야 하고, 항구만으로는 연결되지 않습니다. 보조 무역소는 쓰지 않습니다." }; };
STEP_APPLY["naval.trade"] = (x, f) => { const t = curTrade("naval.trade"); if (t) f.tradeCard = t.c; };
function moveMerch(R, nd) { if (!nd) return; const b = bx(); b.merch = b.merch || {}; b.merch[R] = nd.n; Object.values(MX.T).forEach(t => { const s = bx().tp[t.id]; if (s && s.mer && s.mer[R]) delete s.mer[R]; }); if (nd.tp) tpSt(nd.tp).mer[R] = 1; }
BJ["naval.merch"] = x => { const t = CD.tr[F().flags.tradeCard]; if (!t) return null; const L = state.game.botPlayers.map(b => ({ b, r: tradeResult(t, natRealm(b.nation)) })).filter(o => o.r.bp > 0);
  return L.length ? { lead: `${trTitle(t)} — 봇 상인 옮기기`, rows: L.map(o => ({ k: `${natName(o.b)}봇`, v: o.r.nd.ko, s: `지금: ${(bx().merch || {})[natRealm(o.b.nation)] || "모름"}` })), why: "넘기면 보드 상태의 봇 상인 위치를 바꿉니다." } : { why: "봇 파워를 얻은 봇이 없습니다." }; };
STEP_APPLY["naval.merch"] = (x, f) => { const t = CD.tr[f.tradeCard]; if (!t) return; state.game.botPlayers.forEach(b => { const r = tradeResult(t, natRealm(b.nation)); if (r.bp > 0) moveMerch(natRealm(b.nation), r.nd); }); };
/* 봇 무역 카드에서 무역 수입을 거둔 인간 플레이어 (1인&봇 규칙서 12쪽): 1명마다 행동하는 봇 위신 2 */
function humTradeRows(x) {
  const t = CD.tr[x.f.tradeCard]; if (!t) return null;
  return gamePRs().filter(o => o.key.startsWith("human:")).map(o => {
    const R = o.realm, reach = tradeReach(R);
    const ok = t.nodes.filter(nd => humNodeOk(nd, R, reach).ok && nodeCondOk(nd, R).ok !== false);
    const mer = ok.filter(nd => nd.tp && tpMer(nd.tp, R) > 0);
    const pir = ok.filter(nd => nd.tp && tpPir(nd.tp) > 0);
    const v = !ok.length ? "연결된 무역소 없음" : mer.length ? `거래 가능 · ${mer.map(nd => nd.ko).join("·")}에 상인 있음` : "연결됨 · 상인 위치 확인";
    const sub = [ok.length ? `연결된 무역소: ${ok.map(nd => `${nd.ko}(${ndKind(nd)})`).join(", ")}` : t.nodes.map(nd => `${nd.ko}: ${humNodeOk(nd, R, reach).why}`).join(" · "),
      ok.some(nd => !nd.tp) ? "내륙·먼 대륙 무역소의 상인 위치는 앱이 모름" : "", pir.length ? `해적 ${pir.map(nd => `${nd.ko} ${tpPir(nd.tp)}`).join(", ")} — 해적 1척마다 수입을 받는 플레이어가 1명 줄어듦` : ""].filter(Boolean).join(" · ");
    return { o, n: mer.length ? 1 : 0, k: o.label, v, s: sub, tone: mer.length ? "ok" : ok.length ? "" : "no" };
  });
}
function humTradeDef(x) { try { const L = humTradeRows(x); return L && bHasData() ? L.reduce((a, r) => a + r.n, 0) : 0; } catch (e) { return 0; } }
BJ["naval.humTr"] = x => { const L = humTradeRows(x); if (!L) return null; const t = CD.tr[x.f.tradeCard];
  return { lead: `${trTitle(t)} — 인간 플레이어 무역`, rows: L, why: `기본값은 연결된 해상 무역소에 상인이 있다고 기록된 인간 플레이어 수입니다. 상인 위치를 앱이 모르는 무역소가 있으면 직접 맞추세요. 넘기면 1명마다 ${x.botName(x.actor)} 위신 2를 장부에 기록합니다${scNoPrestige(x.g, x.actor) ? "(이 시나리오에서는 이 봇의 위신을 기록하지 않음)" : ""}.` }; };
/* 무역 카드 → 봇 파워 입력 기본값 */
function tradeBotDefaults(x) { const t = CD.tr[x.f.tradeCard]; if (!t || !bHasData()) return null; const o = {}; state.game.botPlayers.forEach(b => { o[b.nation] = tradeResult(t, natRealm(b.nation)).bp; }); return o; }
/* 인간 플레이어의 무역 행동: 거래한 무역소를 고르면 부가 수입을 받을 봇 판단 (1인&봇 규칙서 4쪽) */
function allNodes(kind) { const seen = new Map(); CARDS.tr.forEach(t => t.nodes.forEach(nd => { if (seen.has(nd.n)) return; const k = nd.reg ? "inland" : nd.tp ? "sea" : "far"; if (!kind || k === kind) seen.set(nd.n, nd); })); return [...seen.values()].sort((a, b) => a.ko.localeCompare(b.ko, "ko")); }
const humNode = x => { const kind = x.f.tradeKind && x.f.tradeKind.v, L = allNodes(kind), v = pkSel("human.tBots", L.map(nd => ({ v: nd.n }))); return L.find(nd => nd.n === v); };
BJ["human.tBots"] = x => { const kind = x.f.tradeKind && x.f.tradeKind.v, L = allNodes(kind); if (!L.length) return null; const nd = humNode(x);
  const rows = state.game.botPlayers.map(b => { const R = natRealm(b.nation); let ok, why;
    if (kind === "inland") { const near = [nd.reg, ...((MX.R[nd.reg] && MX.R[nd.reg].land) || [])]; ok = bAll().some(({ p, st }) => st.own === R && st.size && near.includes(p.r)); why = ok ? "인접한 봇 도시 있음" : "인접한 봇 도시 없음"; }
    else { const r = nodeOk(nd, R), cd = nodeCondOk(nd, R); ok = r.ok && cd.ok !== false; why = [r.why, cd.txt].filter(Boolean).join(" · "); }
    return { k: `${natName(b)}봇`, v: ok ? "받음" : "못 받음", s: why, tone: ok ? "ok" : "no" }; });
  return { pickFirst: true, pick: { label: "거래한 무역소", list: L.map(n => ({ v: n.n, label: n.ko })) }, lead: `${nd.ko} (${ndKind(nd)})`, rows, why: "받는 봇을 아래에서 고르세요. 거래 뒤 그 봇들의 상인을 이 무역소로 옮깁니다." }; };
STEP_APPLY["human.tBots"] = (x, f) => { const nd = humNode(x); if (nd) f.humNode = nd.n; };
STEP_APPLY["human.tPay"] = (x, f) => { const nd = allNodes().find(n => n.n === f.humNode); if (!nd) return; (f.tradeBots || []).forEach(n => moveMerch(natRealm(n), nd)); };
/* ---------- 행동 카드: 봇이 받은 효과 입력 때 카드 문구 ---------- */
BJ["humEffect.eff"] = x => { const list = CARDS.ac.map(a => ({ v: a.c, label: `${a.c} ${a.ko}` })), v = pkSel("humEffect.eff", list), a = CD.ac[v]; if (!a) return null;
  return { pickFirst: true, pick: { label: "인간 플레이어가 쓴 행동 카드 (문구 보기)", list }, groups: ["admin", "dip", "mil"].map(t => [AC_TY[t], CARDS.ac.filter(a => a.ty === t).map(a => ({ v: a.c, label: `${a.c} ${a.ko}` }))]),
    lead: `${a.c} ${a.ko}`, chips: [AC_TY[a.ty], `비용 ${a.cost}`], rows: [...effRows(a.eff), ...(a.cond.length ? [{ k: "조건", s: cardTxt(a.cond) }] : []), ...(a.per ? [{ k: `인물 ${a.per.n}`, v: a.per.role === "advisor" ? "조언자" : a.per.role === "leader" ? "지도자" : a.per.role, s: [a.per.bonus, a.per.hire].filter(Boolean).join(" · ") }] : [])] }; };
/* ---------- 인간 플레이어의 이벤트 행동: 고른 이벤트의 문구, 진열에서 치우기 ---------- */
BJ["human.eBots"] = x => { if (evNeed() || !evList().length) return needRow(); const row = cst().ev.filter(Boolean); const list = [...row.map(c => ({ v: c, label: `진열: ${evName(c)}` })), { v: "", label: "진열에 없는 이벤트(문구 없이 진행)" }];
  const c = pkSel("human.eBots", list); return c ? { pickFirst: true, pick: { label: "인간 플레이어가 고른 이벤트", list }, lead: evName(c), rows: evRows(c), why: RES_WHY(), extra: evRowHTML() } : { pickFirst: true, pick: { label: "인간 플레이어가 고른 이벤트", list }, why: "진열에 없는 이벤트로 진행합니다(진열은 그대로).", extra: evRowHTML() }; };
STEP_APPLY["human.eBots"] = () => { if (evNeed() || !evList().length) return; const row = cst().ev.filter(Boolean), list = [...row.map(c => ({ v: c })), { v: "" }], c = pkSel("human.eBots", list); if (c) takeEvent(c); };
/* ---------- 탐험: 먼 대륙에 놓는 첫 영유권 → 그 대륙 번호의 무역 카드를 덱에 (규칙서 12.6) ---------- */
BJ["explore.firstClaim"] = () => { const add = cst().trAdd, R = trRule(), list = [{ v: "", label: "이미 영유권이 있는 대륙 (합류 없음)" }, ...Object.entries(TR_AR).map(([n, a]) => ({ v: n, label: `${n} ${a}${add.includes(+n) ? " · 이미 합류함" : ""}` }))];
  const v = pkSel("explore.firstClaim", list), S = trState(), L = v ? CARDS.tr.filter(t => t.col.includes(+v) && S[t.c] === "aside") : [];
  return { pickFirst: true, pick: { label: "영유권을 놓은 먼 대륙 번호 (먼 대륙 보드 오른쪽 위 모서리)", list }, lead: v ? `${v} ${TR_AR[v]} — 덱에 합류할 카드 ${L.length}장` : "합류하는 카드 없음",
    rows: L.map(t => ({ k: t.c, s: t.ko })), why: `${R ? "" : "시나리오 무역 덱 규칙 자료가 없어 표시(*·†) 카드를 빼 둔 카드로 보지 않습니다. "}넘기면 이 대륙을 발견한 것으로 기록하고, 무역 카드 선택지에 이 카드들을 넣습니다.` }; };
STEP_APPLY["explore.firstClaim"] = () => { const v = pkSel("explore.firstClaim", [{ v: "" }, ...Object.keys(TR_AR).map(n => ({ v: n }))]); if (v && !cst().trAdd.includes(+v)) cst().trAdd.push(+v); };

/* ================================================================ 위신 (규칙서 42쪽 위신 트랙)
   g.pres[플레이어 국가 키] — 게임 화면 카드에서 직접 고치고, 흐름에서 앱이 아는 봇 위신 변화는 장부에 자동으로 넣는다.
   인간 플레이어의 위신은 앱 밖에서 바뀌므로 카드에서 맞춰 둬야 상대 플레이어 선택(1–3 위신) 판단이 맞는다. */
const presMe = (x, n) => (!n || !x.actor) ? [] : [[botId(x.actor), n]];
const prKeyOfRealm = R => { const o = gamePRs().find(p => p.realm === R); return o ? o.key : ""; };
const roleOfOpt = o => !o ? "" : o.type === "bot" ? botId(o.nation) : o.type === "human" ? String(o.v || "") : "";
/* 발상 연구: 2, 먼저 연구한 플레이어가 2명 이하면 그들도 1씩 (규칙서 12·21쪽) */
function ideaPres(x, k) {
  const B = natRealm(x.actor), prev = (((cst().ideaDone || {})[k]) || []).filter(R => R !== B);
  return [...presMe(x, 2), ...(prev.length <= 2 ? prev.map(prKeyOfRealm).filter(Boolean).map(id => [id, 1]) : [])];
}
const PRES_AUTO = {
  "turn.nocard": x => presMe(x, 1),
  "turn.prest": x => presMe(x, x.card ? x.card.paid : 0),
  "military.crusade": x => presMe(x, 1),
  "papal.crusade": x => presMe(x, 1),
  "papal.excomDo": x => { const id = roleOfOpt(x.f.excom); return id ? [[id, -1]] : []; },
  "diplomacy.annex": x => presMe(x, 3),
  "explore.research": x => ideaPres(x, "quest-new-world"),
  "explore.claimT": x => presMe(x, 2),
  "explore.discard": x => presMe(x, 2 + (x.p.colonists || 0)),
  "convert.change": x => presMe(x, -3),
  "convert.conv": x => presMe(x, 2),
  "focus.achieve": x => { const L = msCands(x); if (!L.length) return []; const id = pkSel("focus.achieve", L.map(v => ({ v }))); return presMe(x, [5, 3, 1][(cst().msDone[id] || []).length] || 0); },
  "focus.p3": x => presMe(x, 3),
  "idea.research": x => { const j = BJ["idea.research"](x); return j && j.pick ? ideaPres(x, pkSel("idea.research", j.pick.list)) : presMe(x, 2); },
  "peace.endWar": x => { const e = roleOfOpt(x.f.enemy); return [...presMe(x, -1), ...(e ? [[e, -1]] : [])]; },
  /* 보드 상태로 셀 수 있는 평화 처리 위신 (보드 반영 전에 계산) */
  "peace.annex": x => { if (!bHasData()) return []; const P = AP_FLOW["peace.annex"](x); return presMe(x, P.pre.reduce((a, en) => a + provTaxNow(en), 0)); },
  "peace.surrDo": x => { if (!bHasData()) return []; const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return []; const t = taxOf(occOf(E, B)), n = 2 + Math.min(12, 2 * t), e = roleOfOpt(x.f.enemy); return [...presMe(x, n), ...(e ? [[e, -n]] : [])]; },
  "peace.keep": x => { if (!bHasData()) return []; const K = keepPlan(x); if (!K) return []; const m = {}; presMe(x, K.pres).forEach(([id, v]) => { m[id] = (m[id] || 0) + v; });
    keepCapOther(K).forEach(({ st }) => { const b = botOfRealm(st.occ); if (b) m[botId(b.nation)] = (m[botId(b.nation)] || 0) + 2; });   // v80: 종속국·활성 동맹 NPR의 수도를 돌려준 봇 위신 2
    return Object.entries(m).filter(([, v]) => v); },
  /* 3페이즈 E: 계승 분쟁 면 왕실 결혼마다 그 국가 위신 3, 점령당한 봇은 점령당한 자기 도시 조세 가치만큼(최대 5) */
  "round.e": x => { if (!bHasData()) return []; const out = [];
    gamePRs().forEach(o => { const n = Object.values(bx().rel).filter(m => m[o.realm] && m[o.realm].m === 2).length; if (n) out.push([o.key, -3 * n]); });
    state.game.botPlayers.forEach(b => { const B = natRealm(b.nation), t = taxOf(occOf(B).filter(({ st }) => st.size)); if (t) out.push([botId(b.nation), -Math.min(5, t)]); });
    return out; }
};
/* 위신을 직접 기록하는 단계에서도 앱이 따로 위신 단추를 보이지 않을 곳 (노드 fx가 처리) */
const PRES_SKIP = { "naval.trade": 1, "naval.humTr": 1 };
function presAuto(chart, node, x) {
  const fn = PRES_AUTO[`${chart}.${node}`]; if (!fn) return [];
  let L = []; try { L = fn(x) || []; } catch (e) { L = []; }
  return L.filter(([id, n]) => id && n && !(id.startsWith("bot:") && scNoPrestige(x.g, id.slice(4)))).map(([id, n]) => fx.pres(id, n));
}
function presNodeHTML(chart, nodeId, node, x, hint) {
  const key = `${chart}.${nodeId}`, nm = id => roleName(x, id), cur = id => ((x.g && x.g.pres) || {})[id] || 0;
  if (PRES_AUTO[key]) { const L = presAuto(chart, nodeId, x); return L.length ? `<p class="nhint pres-note">넘기면 위신을 장부에 기록합니다: ${esc(L.map(e => `${nm(e.v[0])} ${e.v[1] > 0 ? "+" : ""}${e.v[1]}`).join(", "))}</p>` : ""; }
  if (PRES_SKIP[key] || !x.actor) return "";
  const txt = `${fmt(node.text || "", x)} ${hint || ""}`;
  if (!/위신/.test(txt)) return "";
  const ids = [botId(x.actor)], e = roleOfOpt(x.f.enemy); if (e && !ids.includes(e)) ids.push(e);
  return `<div class="pres-q"><span class="small">이 단계의 위신 변화는 앱이 계산하지 않습니다. 바뀐 만큼 기록하세요(장부로):</span>${ids.map(id => `<span class="pres-qi"><span class="small">${esc(nm(id))} <b class="mono">${cur(id)}</b></span><span class="ctr-c"><button type="button" data-presq="${esc(id)}" data-v="-1" aria-label="${esc(nm(id))} 위신 줄이기">−</button><button type="button" data-presq="${esc(id)}" data-v="1" aria-label="${esc(nm(id))} 위신 늘리기">+</button></span></span>`).join("")}</div>`;
}
/* 신대륙 탐험 연구(탐험 행동)도 발상 연구로 기록 */
STEP_APPLY["explore.research"] = (x, f, B) => { if (!CD.id["quest-new-world"]) return; const D = cst().ideaDone; D["quest-new-world"] = [...new Set([...(D["quest-new-world"] || []), B])]; };
/* ---------- 상대 플레이어 선택 주사위(1인&봇 규칙서 3쪽): 기록된 위신·보드 상태로 센 조세 수입으로 가장 높은 상대 ---------- */
function oppVals(ids, labelOf, g) {
  g = g || (state.game.flow ? projectGame() : state.game);
  return ids.map(id => { const R = keyRealm(id), T = R && bHasData() ? prTaxInfo(R) : null; return { id, label: labelOf(id), pres: (g.pres || {})[id] || 0, tax: T ? T.total : null, human: id.startsWith("human:") }; });
}
function oppTop(vals, byPres) {
  const k = byPres ? "pres" : "tax"; if (!vals.length || vals.some(v => v[k] == null)) return null;
  const mx = Math.max(...vals.map(v => v[k])); let top = vals.filter(v => v[k] === mx);
  if (top.length > 1 && top.some(v => v.human)) top = top.filter(v => v.human);
  return { top, tie: top.length > 1 };
}
function oppValsHTML(vals, byPres, note) {
  const r = oppTop(vals, byPres), allZero = byPres && vals.every(v => !v.pres);
  return `<div class="opp-vals"><span class="small">${byPres ? "기록된 위신" : "조세 수입(보드 상태로 셈)"}${note ? ` · ${esc(note)}` : ""}</span><div class="chips">${vals.map(v => `<span class="mp-tag${r && r.top.includes(v) ? " on" : ""}">${esc(v.label)} ${byPres ? v.pres : v.tax == null ? "?" : fmtHalf(v.tax)}</span>`).join("")}</div>`
    + (r ? `<p class="small">→ <b>${esc(r.top.map(v => v.label).join(", "))}</b>${r.tie ? " (동률 — 무작위로 고르세요)" : ""}</p>` : !byPres ? `<p class="small muted">보드 상태가 없어 조세 수입을 셀 수 없습니다.</p>` : "")
    + (allZero ? `<p class="small warnline">위신이 모두 0입니다. 아직 기록하지 않았다면 게임 화면 카드에서 위신을 맞춰 두세요.</p>` : "") + `</div>`;
}
function oppValHTML(node, x, d) {
  const me = x.actor ? botId(x.actor) : null, all = gamePRs().map(o => o.key).filter(k => k !== me);
  const ws = me ? warsOf(x.g, me).filter(id => id !== "npr") : [], dead = !!(x.p && x.p.enemyEmpty);
  const war = node.oppRoll !== "plain" && !dead && ws.length >= 2 ? ws : null;
  const ids = war || all; if (!ids.length) return "";
  return oppValsHTML(oppVals(ids, id => roleName(x, id), x.g), d <= 3, war ? "전쟁 중인 상대 중" : "상대 플레이어 전체 — 이 단계에 후보 조건(가톨릭, 국가 전용 이벤트 공개 등)이 있으면 그 안에서 다시 보세요");
}
