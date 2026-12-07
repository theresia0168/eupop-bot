/* ================================================================ 보드 반영 · 보드 상태 판단
   1) 보드 반영 탭: 지도에서 지방을 여러 개 골라 한 번에 바꾼다(합병·종속국·점령·반환·소요·개발).
      플로우 단계(평화 처리 합병, 공성, 소요 제거 등)에서 바로 열리며, 고를 지방을 미리 골라 둔다.
   2) 보드 상태 판단: 플로우 질문 중 보드 상태로 답할 수 있는 것은 근거와 함께 답을 제안한다.
      보드 상태에는 유닛·영향력·영유권·동맹이 없으므로, 그런 부분은 직접 확인하라고 적는다. */
const REBELS = "Rebels";
/* 받침에 따라 조사 붙이기 */
const hasJong = w => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 ? (c - 0xAC00) % 28 > 0 : false; };
const iga = w => w + (hasJong(w) ? "이" : "가");
const wa = w => w + (hasJong(w) ? "과" : "와");
const eul = w => w + (hasJong(w) ? "을" : "를");
const bName = en => (PV[en] ? PV[en].ko : en);
const bList = (arr, n = 6) => arr.length <= n ? arr.join(", ") : `${arr.slice(0, n).join(", ")} 외 ${arr.length - n}곳`;
const ownedBy = (R, st) => !!R && (st.own === R || st.vas === R);
function bAll() { return Object.values(PV).map(p => ({ p, st: provState(p.en) })); }
const bHasData = () => !!(state.game && mapToolsOn && (boardSt().base || Object.keys(boardSt().d).length));

/* ---------- 보드 반영 탭 ---------- */
const AP_ACTS = [
  ["annex", "합병", "소유국을 바꾸고 점령·종속·소요 표시를 지운다. 플레이어 국가면 인쇄된 크기의 도시를 놓는다."],
  ["vassal", "종속국으로", "고른 지방에 종속국 토큰(종주국)을 놓는다. 점령 표시는 지운다."],
  ["occupy", "공성·점령", "공성한 결과를 놓는다(규칙서 28쪽): 반군 도시는 그 지방의 소요와 함께 치우고, 적 지방은 내 도시를 소요 면으로 놓아 점령하고, 다른 나라가 점령한 내 지방은 점령국 도시만 돌려보낸다(내 소요는 그대로)."],
  ["unocc", "점령 해제", "점령 토큰을 치운다(적법한 소유국에 반환). 소유국 도시의 소요는 그대로."],
  ["free", "종속 해제", "종속국 표시를 지워 독립 NPR로 분리한다."],
  ["unrestUp", "소요 놓기", "고른 지방에 소요를 놓는다(지방당 1개까지)."],
  ["unrestDown", "소요 제거", "고른 지방의 소요를 치운다."],
  ["develop", "대규모로 개발", "도시를 대도시로 바꾼다."],
  ["convert", "지역 개종", "고른 지방이 있는 지역의 종교를 바꾼다(종교 칸 단위 — 그 칸을 따르는 지역도 함께). 지역 빈 곳을 누르면 그 지역 지방이 모두 골라진다."]
];
const AP_NEED_ACTOR = new Set(["annex", "vassal", "occupy"]);
const apSt = { act: "annex", actor: "", target: "", rel: "", sel: [], note: "", undo: null, fromFlow: false };
function apPreset(o) {
  apSt.act = o.act || apSt.act; apSt.rel = o.rel || ""; apSt.actor = o.actor != null ? o.actor : apSt.actor; apSt.target = o.target != null ? o.target : apSt.target;
  apSt.sel = (o.pre || []).slice(); apSt.note = o.note || ""; apSt.fromFlow = !!o.fromFlow;
  if (apSt.act === "convert" && apSt.sel.length && PV[apSt.sel[0]] && typeof mvCenterOn === "function") mvCenterOn(PV[apSt.sel[0]].r, 1300);
}
function apApplyOne(en, act, actor) {
  const st = provState(en), p = PV[en];
  const pr = R => gamePRs().some(x => x.realm === R);
  if (act === "annex") { setProv(en, "own", actor); setProv(en, "occ", ""); setProv(en, "vas", ""); setProv(en, "unrest", 0); setProv(en, "size", pr(actor) ? (st.size || p.s || 1) : 0); ownerDnpr(en, actor); }
  else if (act === "vassal") { setProv(en, "vas", actor); setProv(en, "occ", ""); }
  else if (act === "occupy") siegeApply(en, actor);
  else if (act === "unocc") { setProv(en, "occ", ""); setProv(en, "ou", undefined); }
  else if (act === "free") setProv(en, "vas", "");
  /* 점령된 지방(PR 점령)은 위에 놓인 점령국 도시의 소요 면을 바꾼다 */
  else if (act === "unrestUp") { if (st.occ && st.occ !== REBELS) setProv(en, "ou", undefined); else setProv(en, "unrest", 1); }
  else if (act === "unrestDown") { if (st.occ && st.occ !== REBELS) setProv(en, "ou", 0); else setProv(en, "unrest", 0); }
  else if (act === "develop") setProv(en, "size", 2);
}
function apApply() {
  const b = boardSt();
  if (!apSt.sel.length) { toast("지도에서 지방을 먼저 고르세요."); return false; }
  if (AP_NEED_ACTOR.has(apSt.act) && !apSt.actor) { toast("누가 하는지(국가)를 고르세요."); return false; }
  if (apSt.act === "convert" && !apRelNow()) { toast("어느 종교로 바꾸는지 고르세요."); return false; }
  const X = bx();
  apSt.undo = { d: JSON.parse(JSON.stringify(b.d)), relig: { ...X.relig }, rev: { ...X.rev }, label: `${AP_ACTS.find(a => a[0] === apSt.act)[1]} ${apSt.act === "convert" ? apSpaces().length + "개 종교 칸" : apSt.sel.length + "곳"}` };
  if (apSt.act === "convert") { const v = apRelNow(); apSpaces().forEach(sp => convertSpace(sp, v)); }
  else apSt.sel.forEach(en => apApplyOne(en, apSt.act, apSt.actor));
  toast(`보드 상태에 반영했습니다: ${apSt.undo.label}`);
  if (apSt.fromFlow && typeof F === "function" && F()) F().flags.apDone = `${topFrame().chart}.${F().node}`;   // 이 단계는 넘길 때 다시 자동 반영하지 않음
  apSt.sel = []; apSt.note = "";
  mapSave();
  return true;
}
function apUndo() { if (!apSt.undo) return; const b = boardSt(); b.d = apSt.undo.d; if (apSt.undo.relig) { bx().relig = apSt.undo.relig; bx().rev = apSt.undo.rev; } toast(`반영을 되돌렸습니다: ${apSt.undo.label}`); apSt.undo = null; mapSave(); }
/* 상태판의 '점령당함'이 꺼져 있어도 보드 상태에 점령된 봇 지방이 있으면 켠 것으로 본다(자동 응답이 질문을 건너뛰지 않게) */
function boardOccFlags(pg) {
  if (!bHasData()) return;
  pg.botPlayers.forEach(b => {
    if (!b.occupied && occOf(natRealm(b.nation)).length) b.occupied = true;
  });
  mpSyncFlags(pg);
}
/* 봇 인력을 보드 상태로 추적 중이면 '인력 남음'은 가용 인력 > 0 */
function mpSyncFlags(pg) { mpEnsure(); if (bHasData()) pg.botPlayers.forEach(b => { if (mpTracked(b.nation)) b.availableManpower = mpAvail(b.nation) > 0; }); }
function apToggle(en) { const i = apSt.sel.indexOf(en); if (i >= 0) apSt.sel.splice(i, 1); else apSt.sel.push(en); }
function apToggleRegion(rid) {
  const ps = (MX.R[rid] ? MX.R[rid].provs : []).filter(p => PV[p.en]).map(p => p.en);
  if (!ps.length) return;
  const all = ps.every(en => apSt.sel.includes(en));
  if (all) apSt.sel = apSt.sel.filter(en => !ps.includes(en)); else ps.forEach(en => { if (!apSt.sel.includes(en)) apSt.sel.push(en); });
}
function apQuick(k) {
  const A = apSt.actor, T = apSt.target, L = bAll();
  const pick = f => L.filter(({ p, st }) => f(p, st)).map(({ p }) => p.en);
  const add = arr => arr.forEach(en => { if (!apSt.sel.includes(en)) apSt.sel.push(en); });
  if (k === "clear") apSt.sel = [];
  else if (k === "tAll") add(pick((p, st) => ownedBy(T, st)));
  else if (k === "tOccA") add(pick((p, st) => ownedBy(T, st) && st.occ === A));
  else if (k === "aOcc") add(pick((p, st) => st.occ === A));
  else if (k === "tOccOnA") add(pick((p, st) => ownedBy(A, st) && st.occ === T));
  else if (k === "aUnrest") add(unrestOf(A).map(({ p }) => p.en));
}
function apBodyHTML() {
  boardSt();
  const act = AP_ACTS.find(a => a[0] === apSt.act) || AP_ACTS[0];
  const sel = apSt.sel.filter(en => PV[en]);
  const tax = sel.reduce((a, en) => a + provTaxNow(en), 0);
  const A = apSt.actor, T = apSt.target, K = r => r === REBELS ? "반군" : realmKo(r);
  let h = "";
  if (apSt.note) h += `<p class="nhint">${esc(apSt.note)}</p>`;
  h += `<label class="field"><span class="label">무엇을</span><select class="input" id="apAct">${AP_ACTS.map(([k, l]) => `<option value="${k}"${k === act[0] ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <p class="small muted">${esc(act[2])}</p>`;
  if (act[0] === "convert") {
    const cur = apRelNow();
    h += `<label class="field"><span class="label">누가 (그 국교로 기본 선택)</span><select class="input" id="apActor">${realmOptsHTML(A, "고르세요")}</select></label>
      <label class="field"><span class="label">어느 종교로</span><select class="input" id="apRel"><option value="">고르세요</option>${relOpts().map(v => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(RK(v))}${A && v === realmRel(A) ? " (국교)" : ""}</option>`).join("")}<option value="Revolutionary"${cur === "Revolutionary" ? " selected" : ""}>혁명 토큰 올리기 (밑의 종교는 그대로)</option><option value="__unrev"${cur === "__unrev" ? " selected" : ""}>혁명 토큰 치우기</option></select></label>`;
    h += apConvHTML(cur);
    h += `<p class="small muted">규칙서 14쪽: 개종한 지역의 자기 도시 1곳에 소요를 놓고, 그 지역의 자기 소요마다 반군 주사위를 굴립니다 — 소요는 ‘소요 놓기’로 반영하세요. 수도가 그 지역인 NPR·종속국은 새 종교를 국교로 따릅니다(교황령 제외).</p>`;
  } else if (AP_NEED_ACTOR.has(act[0])) h += `<label class="field"><span class="label">${act[0] === "vassal" ? "종주국" : act[0] === "occupy" ? "점령국" : "합병하는 국가"}</span><select class="input" id="apActor">${realmOptsHTML(A, "고르세요", { rebels: act[0] === "occupy" })}</select></label>`;
  h += `<label class="field"><span class="label">상대 국가 (빠른 고르기에 씀)</span><select class="input" id="apTarget">${realmOptsHTML(T, "없음")}</select></label>`;
  const qb = (k, l) => `<button type="button" class="mp-tog" data-apq="${k}">${esc(l)}</button>`;
  const quick = [];
  if (T) quick.push(qb("tAll", `${K(T)}의 지방 모두`));
  if (T && A) quick.push(qb("tOccA", `${K(T)} 지방 중 ${iga(K(A))} 점령한 것`), qb("tOccOnA", `${iga(K(T))} 점령한 ${K(A)} 지방`));
  if (A) quick.push(qb("aOcc", `${iga(K(A))} 점령한 지방 모두`), qb("aUnrest", `${K(A)}의 소요 있는 지방`));
  if (sel.length) quick.push(qb("clear", "선택 비우기"));
  if (quick.length) h += `<div class="chips">${quick.join("")}</div>`;
  const conv = act[0] === "convert";
  h += `<div class="mp-result" aria-live="polite">${conv ? `<b class="small">반영하면 위의 개종 대상 지역 ${apSpaces().length}곳의 종교를 바꿉니다</b><details class="small"><summary>고른 지방 ${sel.length}곳 보기 (개종은 지역 단위라 지방은 크게 상관없음)</summary>` : `<b class="small">고른 지방 ${sel.length}곳 · 조세 가치 합 ${tax}</b>`}
    ${sel.length ? `<div class="chips">${sel.map(en => { const st = provState(en); return `<button type="button" class="mp-chip on" data-apx="${esc(en)}" title="누르면 빼기">${esc(bName(en))} <small>${esc([st.own ? K(st.own) : "", st.occ ? `${K(st.occ)} 점령` : "", st.unrest ? "소요" : "", apSt.act === "occupy" && apSt.actor ? `→ ${siegeOutcome(en, apSt.actor)}` : ""].filter(Boolean).join(" · "))}</small> ✕</button>`; }).join("")}</div>` : `<p class="small muted">아직 고른 지방이 없습니다.</p>`}${conv ? "</details>" : ""}
    <div class="ans two"><button type="button" class="btn btn-primary" data-apgo="1"${sel.length ? "" : " disabled"}>${conv ? `개종 반영 (지역 ${apSpaces().length}곳)` : `반영 (${sel.length}곳)`}</button><button type="button" class="btn" data-apundo="1"${apSt.undo ? "" : " disabled"}>${apSt.undo ? `되돌리기: ${esc(apSt.undo.label)}` : "되돌릴 것 없음"}</button></div></div>`;
  if (apSt.fromFlow) h += `<button type="button" class="btn btn-block" data-apback="1">반영을 마치고 흐름으로 돌아가기</button>`;
  return h;
}
/* 지역 개종: 대상 ‘지역’(종교 칸)을 크게 보여 주고, 후보 지역을 눌러 고른다. 지방 선택은 지역 단위로 묶어서 다룬다 */
function apConvHTML(cur) {
  const sp = apSpaces(), A = apSt.actor, to = cur && cur !== "__unrev" ? cur : "";
  const lab = x => `${spaceLabel(x)} · ${RK(regionRel(x))}${to ? " → " + RK(to) : ""}`;
  let h = `<div class="mp-conv"><span class="label">개종 대상 지역</span>`;
  h += sp.length ? `<div class="mp-conv-list">${sp.map(x => `<div class="mp-conv-it"><b>${esc(spaceLabel(x))}</b><span class="small">${esc(RK(regionRel(x)))}${to ? ` → <b>${esc(RK(to))}</b>` : ""}${spaceRegions(x).length > 1 ? ` · 종교 칸을 함께 쓰는 지역 ${spaceRegions(x).length}곳` : ""}</span><span class="mp-conv-b"><button type="button" class="mp-mini" data-apfocus="${esc(x)}">지도에서 보기</button><button type="button" class="mp-mini" data-apspx="${esc(x)}" aria-label="${esc(spaceLabel(x))} 빼기">빼기</button></span></div>`).join("")}</div>`
    : `<p class="small muted">아직 없습니다. 아래 후보 지역을 누르거나 지도에서 지역을 누르세요.</p>`;
  const C = A && (to || realmRel(A)) ? convCands(A, to || realmRel(A)) : [];
  const rest = C.filter(o => !sp.includes(o.s));
  if (rest.length) h += `<span class="label">후보 지역 (${esc(realmKo(A))}의 도시가 있고 종교가 다른 곳)</span><div class="chips">${rest.slice(0, 12).map(o => `<button type="button" class="mp-chip${o.ok ? "" : " muted"}" data-apsp="${esc(o.s)}" title="${esc(o.ok ? "조건을 갖춘 지역" : "다른 국교 국가의 지방이 있어 봇 규칙으로는 개종할 수 없는 지역")}">${esc(lab(o.s))}${o.ok ? "" : " · 조건 안 됨"}</button>`).join("")}</div>`;
  return h + `</div>`;
}
function apClick(d) {
  if (d.apsp) { if (apSt.act === "convert") { const ps = spaceProvs(d.apsp); apSt.sel = apSt.sel.filter(en => !ps.includes(en)).concat(ps); mvCenterOn(spaceRegions(d.apsp)[0] || d.apsp); } return true; }
  if (d.apspx) { const ps = spaceProvs(d.apspx); apSt.sel = apSt.sel.filter(en => !ps.includes(en)); return true; }
  if (d.apfocus) { const R = spaceRegions(d.apfocus); if (R.length) { mvUi.open = true; mvCenterOn(R[0], 1100); } return true; }
  if (d.apq) apQuick(d.apq);
  else if (d.apx) apToggle(d.apx);
  else if (d.apgo) { if (apApply() && apSt.fromFlow) { apSt.fromFlow = false; closeSheet(); return "closed"; } }
  else if (d.apundo) apUndo();
  else if (d.apback) { apSt.fromFlow = false; closeSheet(); return "closed"; }
  else return false;
  return true;
}
function apChange(t) {
  if (t.id === "apAct") apSt.act = t.value;
  else if (t.id === "apActor") apSt.actor = t.value;
  else if (t.id === "apTarget") apSt.target = t.value;
  else if (t.id === "apRel") apSt.rel = t.value;
  else return false;
  return true;
}
function apRoles(set) {
  const T = apSt.target;
  if (apSt.act === "convert") {
    const cur = apRelNow(), to = cur && cur !== "__unrev" ? (REL_SHORT[cur] || "") : "", sp = apSpaces();
    if (apSt.actor) convCands(apSt.actor, cur && cur !== "__unrev" ? cur : undefined).forEach(o => { if (!sp.includes(o.s)) spaceRegions(o.s).forEach(r => set(r, "nb")); });
    sp.forEach(x => spaceRegions(x).forEach(r => set(r, "sel", to ? "→" + to : "개종")));
    apSt.sel.forEach(en => set("p:" + en, "sel"));
    return;
  }
  if (T) Object.values(PV).forEach(p => { if (ownedBy(T, provState(p.en))) set("p:" + p.en, "tg"); });
  apSt.sel.forEach(en => set("p:" + en, "sel"));
}

/* ---------- 플로우 단계 → 보드 반영 미리 고르기 ---------- */
/* 대상 지정 차트의 결과(이름 / ‘X 내 국가’ / ‘X 소유국’)를 보드 상태의 NPR로 바꾼다 */
const nkey = t => String(t || "").replace(/[\s&·‡›\-]/g, "");
const TGT_NPR_ALIAS = { "트베르": "Tver", "브런즈윅": "Brunswick", "흑양조": "Qara Qoyunlu", "백양조": "Aq Qoyunlu", "기사단": "Knights", "이흐칸국": "Great Horde", "크림칸국": "Crimea", "사보이아": "Savoy", "튜튼기사단": "Teutonic Ord.", "브란덴부르크": "Brandenburg", "프로이센": "Teutonic Ord." };
const TGT_REG_ALIAS = { "남캅카스": "armenia", "헝가리왕령": "royal-hungary", "헝가리평원": "hungarian-plain", "마조비아마워폴스키에": "mazovia-malopolska", "체르케스": "circassia", "웨일스웨섹스": "wales-wessex", "에게군도": "aegean-archipelago", "크리미아": "crimea", "바이에른": "bavaria-swabia" };
const TGT_PROV_ALIAS = { "에디사나스": "에디사니스", "브뤼게": "브뤼헤", "클레페": "클레베", "쾨니히스부르크": "쾨니히스베르크", "몽벨리에": "몽펠리에", "사부아": "사보아", "티르고비슈테": "트르고비슈테", "쾨벤하운": "코펜하겐", "리스보아": "리스본", "알렉산드리아": "이스칸다리아", "이스칸다리야": "이스칸다리아" };
const regionByKo = ko => { const k = nkey(ko); return TGT_REG_ALIAS[k] || (Object.values(MX.R).find(r => nkey(r.ko) === k) || {}).id || ""; };
const provByKo = ko => { const k = nkey(TGT_PROV_ALIAS[nkey(ko)] || ko); return (Object.values(PV).find(p => nkey(p.ko) === k) || {}).en || ""; };
/* 지역 안의 국가 고르기 (1인&봇 규칙서 3쪽): 그 지역에 수도가 있는 국가 → 그 지역에서 조세 가치가 가장 높은 지방 → (무작위 대신 가나다) */
function regionNprPick(rid) {
  const ps = (MX.R[rid] ? MX.R[rid].provs : []).filter(p => PV[p.en]), set = new Set();
  ps.forEach(p => { const o = provState(p.en).own; if (o && o !== REBELS && !isPRRealm(o)) set.add(o); });
  const capIn = N => ps.some(p => PV[p.en].cap && PV[p.en].own === N && provState(p.en).own === N) ? 1 : 0;
  const best = N => Math.max(0, ...ps.filter(p => provState(p.en).own === N).map(p => provTaxNow(p.en)));
  return [...set].sort((a, b) => (capIn(b) - capIn(a)) || (best(b) - best(a)) || realmKo(a).localeCompare(realmKo(b), "ko"));
}
function tgtNprOf(t) {
  if (!t) return "";
  if (t.en) return t.en;
  const e = t.src != null && typeof TGT !== "undefined" ? TGT.L[t.src] : null;
  if (e && e[0] === "n") {
    for (const k of e[3] || []) { const R = natRealm(k); if (RL().some(r => r.en === R) && !isPRRealm(R)) return R; }
    for (const nm of String(e[1]).split("/")) { const R = TGT_NPR_ALIAS[nkey(nm)] || nprMatch(nm); if (R && !isPRRealm(R)) return R; }
    const en = provByKo(e[1]); if (en) { const o = provState(en).own; if (o && !isPRRealm(o)) return o; }
  }
  if (e && e[0] === "r") { const rid = regionByKo(String(e[1]).replace(/\s*내 국가$/, "")); if (rid) return regionNprPick(rid).map(warTop).filter(N => N && !isPRRealm(N))[0] || ""; }
  if (e && e[0] === "o") { const en = provByKo(String(e[1]).replace(/\s*소유국$/, "")); if (en) { const o = provState(en).own; return o && !isPRRealm(o) ? o : ""; } }
  return nprMatch(t.label) || "";
}
/* 고른 대상 그대로의 국가 (종속국일 수 있음) */
function flowEnemyRaw(x) {
  const e = x.f.enemy || x.f.target || null;
  if (!e) return x.f.nprRealm || "";
  if (e.type === "bot") return natRealm(e.nation);
  if (e.type === "human") return keyRealm("human:" + String(e.v).split(":")[1]);
  return x.f.nprRealm || tgtNprOf(e) || "";
}
/* 전쟁 상대: 종속국을 골랐다면 종주국 (v74, 규칙서 33쪽 11.4) */
function flowEnemyRealm(x) { return warTop(flowEnemyRaw(x)); }
const realmCapital = R => { const c = typeof cnprAll === "function" ? cnprAll()[R] : null; if (c) return c.cap && PV[c.cap] ? [c.cap] : []; return Object.values(PV).filter(p => p.cap && p.own === R).map(p => p.en); };
/* v81: 지금의 수도 — 보드에 밑줄로 인쇄된 수도라도, 지금 그 지방의 적법한 소유국의 수도일 때만 수도로 본다.
   예: 바르샤바는 마조비아의 수도로 인쇄돼 있지만 폴란드가 소유하면 폴란드의 지방일 뿐이다(폴란드의 수도는 크라쿠프). */
const capOfNow = (en, st) => { st = st || provState(en); const R = st.own; return !!R && R !== REBELS && realmCapital(R).includes(en); };
function sortRule(list, keys) { return list.slice().sort((a, b) => { for (const k of keys) { const v = k(b) - k(a); if (v) return v; } return mapCmpObj(PV[a], PV[b]); }); }
const AP_FLOW = {
  "convert.conv": x => {
    const B = natRealm(x.actor), rel = x.p.religion || realmRel(B), c = convCands(B, rel).filter(o => o.ok), top = c[0];
    return { act: "convert", actor: B, rel, pre: top ? spaceProvs(top.s) : [],
      note: top ? `개종할 지역: ${spaceLabel(top.s)} (${RK(regionRel(top.s))} → ${RK(rel)}). 기준: 조건을 갖춘 지역 중 조세 가치가 가장 높은 봇 도시가 있는 곳.${c.length > 1 ? ` 다른 후보: ${bList(c.slice(1).map(o => spaceLabel(o.s)), 4)}.` : ""} 반영한 뒤 그 지역 봇 도시 1곳에 소요를 놓으세요(‘소요 놓기’).` : "보드 상태로는 조건을 갖춘 지역이 없습니다. 개종할 지역의 지방을 직접 고르세요." };
  },
  "siege.doSiege": x => { const per = x.p.milIdeas >= 3 ? 2 : 1, cap = Math.min(x.f.siegeTax || 0, Math.min(3, x.p.bpLeft) * per), L = siegeCands(x); let t = 0; const pre = []; L.forEach(({ p, st }) => { const v = provTaxNow(p.en, st); if (t + v <= cap) { pre.push(p.en); t += v; } });
    return { act: "occupy", actor: natRealm(x.actor), target: flowEnemyRealm(x), pre, note: `공성한 지방을 고르세요. 이번 공성의 조세 가치는 ${cap}입니다. 적에게 점령된 자신의 지방 → 상대 플레이어의 지방·종속국 → NPR 순으로 골라 두었습니다. 반군 도시는 그 지방의 소요와 함께 치우고, 적 지방은 봇 도시를 소요 면으로 놓아 점령하고, 적이 점령한 봇 지방은 점령국 도시만 돌려보냅니다(봇의 소요는 그대로 — 규칙서 28쪽).` }; },
  "land.assaultDo": x => ({ act: "occupy", actor: natRealm(x.actor), note: "공성 강습으로 점령한 적 NPR 지방을 고르세요." }),
  "peace.annex": x => {
    const B = natRealm(x.actor), E = flowEnemyRealm(x);
    const pre = E ? bAll().filter(({ st }) => (st.own === E && (!st.occ || st.occ === B)) || (st.vas === E && st.own !== E && st.occ === B)).map(({ p }) => p.en) : [];
    return { act: "annex", actor: B, target: E, pre, note: E ? `${iga(realmKo(E))} 명목상 소유하고 ${realmKo(B)}·${iga(realmKo(E))} 지배하는 지방을 골라 두었습니다. 점령당하지 않은 ${realmKo(E)}의 종속국 지방은 ‘종속 해제’로 분리하세요.` : "적 국가를 고르고 ‘상대의 지방 모두’로 고르세요." };
  },
  "peace.surrDo": x => apReturnAll(x), "peace.returnAll": x => apReturnAll(x),
  "peace.ret5": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); const cap = realmCapital(E).filter(en => provState(en).occ === B); return { act: "unocc", actor: B, target: E, pre: cap, note: "적에게 돌려줄 지방(조세 가치 합 최대 5, 수도 포함)을 고르세요. 고른 지방의 조세 가치 합이 아래에 나옵니다." }; },
  "peace.swap": x => ({ act: "unocc", actor: natRealm(x.actor), target: flowEnemyRealm(x), note: "서로 돌려줄 지방을 조세 가치를 맞춰 고르세요(봇이 점령한 적 지방과 적이 점령한 봇 지방)." }),
  "peace.capWho": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); const pre = [...realmCapital(E), ...realmCapital(B)].filter(en => provState(en).occ); return { act: "unocc", actor: B, target: E, pre, note: "돌려주는 수도를 고르세요." }; },
  "diplomacy.annex": x => { const B = natRealm(x.actor), t = x.f.dtarget, T = t ? (t.en || nprMatch(t.label) || "") : ""; return { act: "annex", actor: B, target: T, pre: T ? bAll().filter(({ st }) => st.own === T).map(({ p }) => p.en) : [], note: T ? `${iga(realmKo(T))} 소유한 지방을 골라 두었습니다. ${realmKo(T)}의 종속국은 ‘종속 해제’로 분리하세요.` : "합병할 NPR을 ‘상대 국가’에서 고르세요." }; },
  "unrest.rm": x => { const S = suppressInfo(x); const c = S.ok.map(({ p }) => p.en); return { act: "unrestDown", actor: S.B, pre: sortRule(c, [en => realmCapital(S.B).includes(en) ? 1 : 0, en => provTaxNow(en)]).slice(0, 2), note: `소요가 있는 봇 지방 2곳에서 소요를 치웁니다(수도 우선, 그다음 대규모 지방).${suppressNote(S)}` }; },
  "spy.add2": x => { const T = x.f.spyTarget ? flowEnemyRealm({ f: { enemy: x.f.spyTarget } }) : ""; const c = T ? bAll().filter(({ st }) => ownedBy(T, st) && !st.occ && !st.unrest).map(({ p }) => p.en) : []; return { act: "unrestUp", actor: "", target: T, pre: sortRule(c, [en => provTaxNow(en)]).slice(0, 2), note: "대상의 소요 없는 지방 2곳(대규모 지방 우선, 그다음 가나다순)에 소요를 놓습니다." }; },
  "event.devDo": x => { const B = natRealm(x.actor); const c = bAll().filter(({ p, st }) => st.own === B && !st.occ && (st.size || p.s) === 1).map(({ p }) => p.en); return { act: "develop", actor: B, pre: sortRule(c, [en => botCoreProv(en, B) ? 1 : 0, en => provState(en).unrest ? 0 : 1]).slice(0, 1), note: `개발할 소규모 지방 하나를 고르세요(핵심 지방 우선 — 앱은 핵심 토큰을 모릅니다 — 그다음 소요가 없는 곳). 후보: ${bList(c.map(bName), 8) || "없음"}.` }; },
  "round.c": () => ({ act: "occupy", actor: REBELS, note: "반군이 점령한 지방을 고르세요." }),
  "round.i2": () => ({ act: "occupy", actor: REBELS, note: "반군 주사위로 반군이 점령한 지방을 고르세요." }),
  "round.g": () => ({ act: "unrestUp", note: "H단계에서 소요를 놓을 지방을 고르세요(전쟁 중인 봇은 소요 없는 지방 2곳, 소규모 지방 우선). 소요를 치우는 봇은 ‘소요 제거’로 바꿔 반영하세요." }),
  "round.i": () => ({ act: "unrestDown", note: "반군 주사위 결과로 소요를 치운 지방이 있으면 고르세요." })
};
function apReturnAll(x) {
  const B = natRealm(x.actor), E = flowEnemyRealm(x);
  const pre = E ? bAll().filter(({ st }) => (ownedBy(E, st) && st.occ === B) || (ownedBy(B, st) && st.occ === E)).map(({ p }) => p.en) : [];
  return { act: "unocc", actor: B, target: E, pre, note: E ? `${wa(realmKo(B))} ${realmKo(E)} 사이에 점령된 지방을 모두 골라 두었습니다.` : "상대 국가를 고르고 빠른 고르기로 점령 지방을 고르세요." };
}
const AP_GENERIC = new Set(["event.resA", "event.resB", "humEffect.eff"]);

/* ---------- 보드 상태 판단 ---------- */
const provsOf = R => bAll().filter(({ st }) => ownedBy(R, st));
const occOf = (R, by) => provsOf(R).filter(({ st }) => st.occ && (by == null || st.occ === by));
const taxOf = arr => arr.reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0);
const namesOf = arr => bList(arr.map(({ p }) => p.ko));
const NEED_NPR = "적 NPR을 아래에서 고르면 보드 상태로 판단합니다.";
const BJ = {
  "turn.atk": x => { const o = occOf(natRealm(x.actor)); return o.length ? { v: true, why: `점령된 봇 지방: ${namesOf(o)}` } : { why: "점령된 봇 지방은 없습니다. 봇 지역 안의 적·반군 유닛은 직접 확인하세요." }; },
  "defend.occ": x => { const o = occOf(natRealm(x.actor)); if (!o.length) return { v: false, why: "점령된 봇 지방이 없습니다." }; const rs = [...new Set(o.map(({ p }) => p.r))].map(r => MX.R[r].ko); return { why: `점령된 봇 지방이 있는 지역: ${bList(rs)}. 그 지역에 침략군이 없으면 예입니다.` }; },
  "siege.occStill": x => { const o = occOf(natRealm(x.actor)); return { v: o.length > 0, why: o.length ? `아직 점령됨: ${namesOf(o)}` : "점령된 봇 지방이 없습니다. 방금 공성으로 되찾았다면 보드 반영을 먼저 하세요." }; },
  "siege.empty": x => {
    /* v75: 플레이어 국가 전쟁 + 관계에 기록한 NPR 전쟁 */
    const E = enemyRealms(x), L = E.list.filter(R => R !== REBELS);
    if (!L.length && !E.unknownNpr) return null;
    const parts = []; let any = false;
    L.forEach(R => { const left = provsOf(R).filter(({ st }) => !st.occ); if (left.length) any = true; parts.push(`${realmKo(R)} 남은 지방 ${left.length}곳`); });
    if (any) return { v: false, why: parts.join(" · "), npr: E.unknownNpr };
    if (E.unknownNpr) return { why: (parts.length ? parts.join(" · ") + ". " : "") + NEED_NPR, npr: true };
    return { v: true, why: parts.join(" · ") };
  },
  "event.dev": x => { const B = natRealm(x.actor), big = bAll().filter(({ st }) => st.own === B && st.size === 2).length; return { v: x.p.bpLeft >= 10 && big < 8, why: `가용 봇 파워 ${x.p.bpLeft}, 대규모 지방(대도시) ${big}개` }; },
  "unrest.rm": x => { const S = suppressInfo(x), pre = AP_FLOW["unrest.rm"](x).pre; return { why: (pre.length ? `소요를 치울 지방: ${bList(pre.map(bName), 2)} (수도 우선, 그다음 대규모 지방)` : "소요를 진압할 수 있는 봇 지방이 없습니다.") + suppressNote(S) }; },
  "unrest.has": x => { const S = suppressInfo(x); return { v: S.ok.length > 0, why: (S.ok.length ? `소요를 진압할 수 있는 봇 지방: ${namesOf(S.ok)}` : "소요를 진압할 수 있는 봇 지방이 없습니다.") + suppressNote(S) }; },
  "spy.u3": x => { const T = x.f.spyTarget ? flowEnemyRealm({ f: { enemy: x.f.spyTarget } }) : ""; if (!T) return null; const u = unrestOf(T);
    return { v: u.length >= 3, why: `${realmKo(T)}의 소요가 있는 지방 ${u.length}곳${u.length ? `: ${namesOf(u)}` : ""}` }; },
  "peace.auto": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return { why: NEED_NPR, npr: true }; const a = occOf(E, B), b = occOf(B, E);
    return { v: !a.length && !b.length, why: `${iga(realmKo(B))} 점령한 적 지방 ${a.length}곳, ${iga(realmKo(E))} 점령한 봇 지방 ${b.length}곳. 활성 동맹의 지방 점령은 보드 상태로 알 수 없으니 확인하세요.`, npr: x.f.enemy && x.f.enemy.type === "npr" }; },
  "peace.total": x => { if (x.f.enemy && x.f.enemy.type !== "npr") return null; const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return { why: NEED_NPR, npr: true };
    const all = provsOf(E), occ = all.filter(({ st }) => st.occ === B), cap = realmCapital(E), capOcc = cap.length && cap.every(en => provState(en).occ === B);
    const t = taxOf(occ), T = taxOf(all);
    return { v: !!capOcc && t * 2 >= T, why: `수도 ${cap.map(bName).join(", ") || "자료 없음"} ${capOcc ? "점령함" : "점령 못 함"} · 점령한 조세 가치 ${t} / 전력 ${T}(지금 보드 상태 기준 — 전쟁 전 전력과 다르면 고쳐 판단하세요)`, npr: true }; },
  "peace.tPR": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return null; const left = provsOf(E).filter(({ st }) => st.occ !== B);
    return left.length ? { v: false, why: `점령하지 못한 ${realmKo(E)} 지방: ${namesOf(left)}` } : { why: `${realmKo(E)}의 지방을 모두 점령했습니다. 적에게 남은 지상 유닛이 없으면 예입니다.` }; },
  "peace.small": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return null; const b = occOf(B, E);
    if (b.length) return { v: false, why: `${iga(realmKo(E))} 점령한 봇 지방: ${namesOf(b)}` };
    if (isPRRealm(E)) { const T = prTaxInfo(E); return { v: T.total < 8, why: `${iga(realmKo(E))} 점령한 봇 지방은 없습니다. ${realmKo(E)}의 현재 조세 수입 ${T.total}(기본 ${T.base}${T.vas ? ` + 종속국 ${T.vas / 2}` : ""}${T.emp ? ` + 황제 제국 권위 ${T.emp}` : ""}${T.occ ? `, 점령당한 도시 ${T.occ}곳 제외` : ""}) — 보드 상태로 센 값입니다.` }; }
    return { why: `${iga(realmKo(E))} 점령한 봇 지방은 없습니다. ${realmKo(E)} 지방의 조세 가치 합은 ${taxOf(provsOf(E).filter(({ st }) => !st.occ))}(점령된 곳 제외)이며, 현재 조세 수입은 상태 매트로 확인하세요.` }; },
  "peace.occHigh": x => bjOccCmp(x), "peace.occLow": x => bjOccCmp(x),
  "peace.capital": x => { const E = flowEnemyRealm(x); if (!E) return { why: NEED_NPR, npr: true }; const cap = realmCapital(E); if (!cap.length) return { why: `${realmKo(E)}의 수도를 보드 자료에서 찾지 못했습니다.` };
    const o = cap.filter(en => provState(en).occ); return { v: o.length > 0, why: `${realmKo(E)}의 수도 ${cap.map(bName).join(", ")}: ${o.length ? `${realmKo(provState(o[0]).occ)}에 점령됨` : "점령되지 않음"}.${capOther(x)}`, npr: x.f.enemy && x.f.enemy.type === "npr" }; },
  "peace.occBot": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return { why: NEED_NPR, npr: true }; const b = occOf(B, E); return { v: b.length > 0, why: b.length ? `${iga(realmKo(E))} 점령한 봇 지방: ${namesOf(b)}` : `${iga(realmKo(E))} 점령한 봇 지방이 없습니다.`, npr: x.f.enemy && x.f.enemy.type === "npr" }; },
  "papal.muslim": x => {
    const B = natRealm(x.actor), mine = new Set(provsOf(B).map(({ p }) => p.r)), near = new Set(mine);
    mine.forEach(r => (MX.R[r].land || []).forEach(n => near.add(n)));
    const m = prRelMap(), hit = [...near].filter(r => MX.R[r] && MX.R[r].provs.filter(p => PV[p.en] && isMuslim(realmRel(provState(p.en).own, m))).length >= 2);
    return hit.length ? { why: `이슬람 국가 지방이 2곳 이상인 인접 지역: ${bList(hit.map(r => MX.R[r].ko))}. 활성화된 파문·십자군이 없으면 예입니다.` } : { v: false, why: "봇에게 인접한 지역 중 이슬람 국가 지방이 2곳 이상인 곳이 없습니다." };
  },
  "round.bonus": () => ({ why: state.game.botPlayers.map(b => { const R = natRealm(b.nation), L = bAll().filter(({ st }) => st.own === R && st.size); return `${natName(b)}봇 소도시 ${L.filter(({ st }) => st.size === 1).length}·대도시 ${L.filter(({ st }) => st.size === 2).length}`; }).join(" · ") + " (보드 상태 기준)" })
};
function bjOccCmp(x) {
  const B = natRealm(x.actor), E = flowEnemyRealm(x);
  if (!E) return { why: NEED_NPR, npr: true };
  const a = taxOf(provsOf(E).filter(({ st }) => st.occ === B)), b = taxOf(occOf(B, E));
  return { v: a > b, why: `${iga(realmKo(B))} 점령한 ${realmKo(E)} 지방 조세 가치 ${a} · ${iga(realmKo(E))} 점령한 봇 지방 ${b}`, npr: x.f.enemy && x.f.enemy.type === "npr" };
}
function boardJudge(chartId, nodeId, x) {
  if (!bHasData()) return null;
  const fn = BJ[`${chartId}.${nodeId}`];
  if (!fn) return null;
  try { return fn(x) || null; } catch (e) { return null; }
}
function boardJudgeHTML(chartId, nodeId, x) {
  let j = boardJudge(chartId, nodeId, x);
  const dp = bHasData() ? DT_PICK[`${chartId}.${nodeId}`] : null;
  if (dp) {
    const c = (() => { try { return dp.list(x); } catch (e) { return []; } })();
    const top = x.f.dtSel || (x.f.dtarget && c.includes(x.f.dtarget.en) ? x.f.dtarget.en : c[0]);
    const line = c.length ? `대상 후보(${dp.how}): ${nprListTxt(c, N => dp.set === "npr" ? `전력 ${nprStrength(N)}` : `기본 조세 ${nprTax(N)}`)}. ${dp.set === "npr" ? "비플레이어 국가(NPR)를 고르면" : dp.on ? "‘예’로 답하면" : "다음 단계로 가면"} ${eul(realmKo(top))} 대상으로 정합니다.` : `보드 상태로는 후보 NPR이 없습니다. ${dp.set === "npr" ? "NPR을 고른다면 " : ""}대상을 아래에서 직접 고르세요.`;
    j = j ? { ...j, why: j.why + " " + line } : { why: line };
    j.dt = c; j.npr = false; j.byStr = dp.set === "npr";
  } else if (chartId === "diplomacy" && (x.f.dtarget && x.f.dtarget.type === "npr") && bHasData()) {
    const N = dTargetNpr(x);
    j = j || { why: N ? `대상 NPR: ${realmKo(N)}` : NEED_NPR }; j.dtFix = true;
  } else if (x.f.target && x.f.target.type === "npr" && ["military", "papal"].includes(chartId) && bHasData()) {
    const N = flowEnemyRealm(x), raw = flowEnemyRaw(x), t = x.f.target, e = t.src != null && typeof TGT !== "undefined" ? TGT.L[t.src] : null;
    const how = t.repl === "vassal" && e ? ` (‘${e[1]}’ 대신 종주국 — 1인&봇 규칙서 6쪽, 규칙서 33쪽 11.4)` : e && e[0] === "r" ? ` (‘${e[1]}’에서 수도·조세 가치 기준으로 고름)` : e && e[0] === "o" ? ` (‘${e[1]}’ — 보드 상태의 소유국)` : "";
    /* v74: 종속국을 골랐다면 종주국과 전쟁 — 종주국이 플레이어 국가면 대상을 다시 골라야 한다 */
    const vas = raw && N && raw !== N ? ` — ${vassalNote(raw, N)}` : "";
    const prW = N && isPRRealm(N) ? ` ${eun(realmKo(N))} 플레이어 국가입니다. 종속국 대신 종주국에 전쟁을 선포하므로 대상 고르기로 돌아가 ${eul(realmKo(N))} 대상으로 고르세요(1인&봇 규칙서 6쪽).` : "";
    j = j ? { ...j } : { why: "" };
    if (!j.why.includes("대상 NPR")) j.why = (N ? `대상 NPR: ${realmKo(raw || N)}${how}${vas}.${prW} ` : "대상 NPR을 아래에서 고르면 보드 상태로 판단합니다. ") + j.why;
    j.npr = "tgt";
  }
  if (!j) return "";
  const nprSel = j.npr ? `<label class="field bj-npr"><span class="label">${j.npr === "tgt" ? "대상 NPR (바꾸면 이 국가로 판단)" : "적 NPR"}</span><select class="input" data-bjnpr="1">${realmOptsHTML(x.f.nprRealm || (j.npr === "tgt" ? flowEnemyRealm(x) : "") || "", "고르세요", { noPR: true })}</select></label>` : "";
  const preIn = j.pre ? `<div class="field"><span class="label">전쟁 전 ${esc(realmKo(j.pre))} 전력 (전쟁 선포 때 앱이 기록, 고칠 수 있음)</span><span class="mp-step"><button type="button" data-bjpre="-1" data-r="${esc(j.pre)}">−</button><b class="mono">${bx().prewar[j.pre] != null ? bx().prewar[j.pre] : "–"}</b><button type="button" data-bjpre="1" data-r="${esc(j.pre)}">+</button></span>${bx().prewar[j.pre] == null ? ` <button type="button" class="mp-mini" data-bjpre="now" data-r="${esc(j.pre)}">지금 전력(${nprStrength(j.pre)})으로 넣기</button>` : ""}</div>` : "";
  const dtIn = j.dt ? dtSelect(x, j.dt, j.byStr) : j.dtFix ? dtSelect(x, [dTargetNpr(x)].filter(Boolean)) : "";
  const seaIn = j.sea ? `<label class="field bj-npr"><span class="label">${esc(j.sea.label)}</span><select class="input" data-bjsea="1">${j.sea.list.map((o, i) => `<option value="${esc(o.s)}"${o.s === j.sea.sel ? " selected" : ""}>${i + 1}. ${esc(seaKo(o.s))}${o.note ? ` · ${esc(o.note)}` : ""}</option>`).join("")}</select></label>` : "";
  const pickIn = j.pick && typeof pickField === "function" ? pickField(`${chartId}.${nodeId}`, j.pick.label, j.pick.list, j.groups) : "";
  const coreIn = j.core ? `<label class="field bj-npr"><span class="label">${esc(j.core.label)}</span><select class="input" data-bjcore="1">${j.core.list.map((r, i) => `<option value="${esc(r)}"${r === j.core.sel ? " selected" : ""}>${i + 1}. ${esc(regKo(r))} · 조세 가치 ${regTaxNow(r)}</option>`).join("")}</select></label>` : "";
  const casIn = j.cas ? `<div class="field"><span class="label">이번 전투에서 잃은 봇 유닛</span><span class="mp-step"><button type="button" data-bjcas="-1"${j.cas.n <= 0 ? " disabled" : ""}>−</button><b class="mono">${j.cas.n}</b><button type="button" data-bjcas="1"${j.cas.n >= j.cas.max ? " disabled" : ""}>+</button></span></div>` : "";
  const actIn = j.act ? `<div class="ans${bjUndo ? " two" : ""}"><button type="button" class="btn${bjUndo ? "" : " btn-block"}" data-bjact="${esc(j.act.k)}">${esc(j.act.label)}</button>${bjUndo ? `<button type="button" class="btn btn-quiet" data-bjact="undo">되돌리기: ${esc(bjUndo.label)}</button>` : ""}</div>` : bjUndo ? `<button type="button" class="btn btn-quiet" data-bjact="undo">되돌리기: ${esc(bjUndo.label)}</button>` : "";
  /* 구조화 표시: lead(제목) · chips(순서 있는 항목) · rows(항목별 결과 {k, v, s, tone}) · why(설명, 작게) */
  const leadIn = j.lead ? `<p class="bj-lead">${esc(j.lead)}</p>` : "";
  const chipIn = j.chips && j.chips.length ? `<div class="bj-chips">${j.chips.map(c => `<span class="bj-chip">${esc(c)}</span>`).join("")}</div>` : "";
  const rowsIn = j.rows && j.rows.length ? `<ul class="bj-rows">${j.rows.map(r => `<li class="${r.tone || ""}"><div class="bj-r1"><b>${esc(r.k)}</b>${r.v != null && r.v !== "" ? `<span>${esc(r.v)}</span>` : ""}</div>${r.s ? `<small>${esc(r.s)}</small>` : ""}</li>`).join("")}</ul>` : "";
  const whyIn = j.why ? `<p class="${(j.rows && j.rows.length) || j.lead ? "bj-why" : "small"}">${esc(j.why)}</p>` : "";
  const top = j.pickFirst ? pickIn : "";
  return `<div class="bj"><span class="bj-h">보드 상태 판단${j.v === true ? " · <b>예</b>" : j.v === false ? " · <b>아니오</b>" : ""}</span>${top}${leadIn}${chipIn}${rowsIn}${whyIn}${nprSel}${dtIn}${preIn}${j.pickFirst ? "" : pickIn}${seaIn}${coreIn}${casIn}${actIn}${j.extra || ""}<p class="bj-foot">보드 상태 기준 · 실제와 다르면 답을 직접 고르세요</p></div>`;
}

/* ---------- 보드 상태: 지역·해상 구역 단위 (영향력·제국 영향력·영유권·핵심 토큰·유닛) 와 NPR 관계 (동맹·왕실 결혼) ----------
   g.board.inf[지역][국가] = 영향력 수, imp[지역] = 제국 영향력 수, cl[지역][국가] = "claim" | "core",
   units[지역·해상 구역][국가] = 유닛·함선 수 (반군은 "Rebels"), rel[NPR][국가] = { a: 0 없음·1 동맹·2 활성 동맹, m: 0 없음·1 왕실 결혼·2 계승 분쟁 },
   prewar[NPR] = 전쟁 선포 때의 NPR 전력 */
function bx() { const b = boardSt(); ["inf", "imp", "cl", "units", "rel", "prewar", "relig", "rev", "srel", "mat", "nw", "mp", "farC", "mpAdj", "tp", "cards", "merch", "army"].forEach(k => { b[k] = b[k] || {}; }); if (!b.farV) farMigrate(b); if (!b.nwV) nwMigrate(b); if (!b.armyV) armyMigrate(b); return b; }
const infAt = (rid, R) => ((bx().inf[rid] || {})[R]) || 0;
const impAt = rid => bx().imp[rid] || 0;
const infTotal = rid => Object.values(bx().inf[rid] || {}).reduce((a, n) => a + n, 0) + impAt(rid);
function bxSet(tab, key, R, v, empty) {
  const b = bx(), o = b[tab][key] = b[tab][key] || {};
  if (v === empty || v == null) delete o[R]; else o[R] = v;
  if (!Object.keys(o).length) delete b[tab][key];
  mapSave();
}
const setInf = (rid, R, n) => bxSet("inf", rid, R, Math.max(0, Math.min(5, n)) || 0, 0);
const setImp = (rid, n) => { const b = bx(); if (n > 0) b.imp[rid] = Math.min(5, n); else delete b.imp[rid]; mapSave(); };
/* 제국 영향력 (규칙서 43쪽 18.2): 아래 예외를 빼면 황제의 일반 영향력과 똑같이 센다.
   예외 — 5페이즈 B단계에만 놓거나 재분배, NPR HRE 소속국 지방이 있는 HRE 지역에만, 지역이 HRE를 탈퇴하면 즉시 제거, 예속화 행동 비용으로 제거할 수 없음.
   봇 큐브(30개 제한)와는 별개라 봇 상태의 영향력 수치에는 넣지 않는다. 비용으로 영향력을 버릴 때 봇 황제는 제국 영향력부터 버린다(5페이즈 B단계에 다시 놓으므로).
   empPR(): PR인 황제의 국가 (봇·인간). 인간 황제는 g.empRealm(선출 결과) → 인간이 한 명이면 그 국가 → 시나리오 시작 황제. NPR 황제, HRE 비활성, 어느 인간인지 모르면 "" */
/* 흐름 장부에 아직 대기 중인 HRE 값(제국 권위·황제·HRE 비활성 등)까지 반영한 게임.
   라운드 흐름에서 제국 권위가 바뀐 뒤 같은 흐름의 5페이즈(인력 갱신·제국 영향력 다시 놓기)가 새 값으로 판단하도록 */
const HRE_KEYS = ["IA", "emperor", "inactiveHRE", "empRealm", "empNpr", "hreRel", "opt19"];
function gHre() {
  const g = state.game, L = g && g.flow && g.flow.ledger; if (!L || !L.length) return g;
  const o = Object.create(g); L.forEach(e => { if (e.game && e.op === "set" && HRE_KEYS.includes(e.k)) o[e.k] = e.v; }); return o;
}
function empPR() {
  const g = gHre(); if (!g || g.inactiveHRE || !g.emperor || g.emperor === "NPR") return "";
  if (g.emperor !== "Human") return natRealm(g.emperor) || "";
  const H = gamePRs(g).filter(o => o.key.startsWith("human:")).map(o => o.realm);
  if (g.empRealm && H.includes(g.empRealm)) return g.empRealm;   // 황제 선출·등극으로 정해진 인간 황제
  if (H.length === 1) return H[0];
  const sc = g.kr && SCENARIOS.find(o => o.code === g.kr.scenario), v = sc && sc.variants.find(o => o.key === g.kr.variantKey), en = v && v.setup && v.setup.emperor;
  const R = en ? natRealm(en) : ""; return H.includes(R) ? R : "";
}
const empBot = () => { const g = gHre(); return !!(g && empPR() && g.botPlayers.some(b => b.nation === g.emperor)); };
const empImpAt = (rid, R) => R && R === empPR() ? impAt(rid) : 0;
const infOf = (rid, R) => infAt(rid, R) + empImpAt(rid, R);
/* 상대(다른 PR)의 영향력: 일반 영향력 + 다른 PR이 황제면 그 제국 영향력 */
const oppInfAt = (rid, R) => { const E = empPR(); return Object.entries(bx().inf[rid] || {}).reduce((a, [k, n]) => a + (k !== R ? n : 0), 0) + (E && E !== R ? impAt(rid) : 0); };
const claimAt = (rid, R) => ((bx().cl[rid] || {})[R]) || "";
const setClaim = (rid, R, v) => bxSet("cl", rid, R, v || "", "");
/* v77: 봇의 지상 유닛은 군대 하나(bx().army)로만 센다 — 지역의 봇 유닛 = 군대가 그 지역에 있으면 군대 크기 */
const unitsAt = (loc, R) => { if (MX.R[loc] && isArmyBot(R)) { const a = botArmy(R); return a.r === loc ? a.n : 0; } return ((bx().units[loc] || {})[R]) || 0; };
const setUnits = (loc, R, n) => {
  n = Math.max(0, Math.min(60, n)) || 0;
  if (MX.R[loc] && isArmyBot(R)) { if (n > 0) setBotArmy(R, { r: loc, n }); else if (botArmy(R).r === loc) setBotArmy(R, { r: "", n: 0 }); return; }
  bxSet("units", loc, R, n, 0);
};
const relOf = (N, R) => ((bx().rel[N] || {})[R]) || { a: 0, m: 0 };
function setRel(N, R, k, v) { const r = { ...relOf(N, R), [k]: v }; if (!r.w) delete r.w; bxSet("rel", N, R, r.a || r.m || r.w ? r : null, null); }
/* NPR의 기본 조세 수입(소유 지방의 조세 가치)과 전력(종속국 포함) */
const nprTax = N => provsOf(N).filter(({ st }) => st.own === N).reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0);
const nprStrength = N => taxOf(provsOf(N));
/* 동맹·왕실 결혼 토큰은 NPR의 수도 지방에 놓인다 → 그 수도가 있는 지역 */
const capRegion = N => { const c = realmCapital(N); return c.length ? PV[c[0]].r : null; };
const isPRRealm = R => gamePRs().some(x => x.realm === R);
function regionTaxNow(rid) { return MX.R[rid].provs.reduce((a, p) => a + (PV[p.en] ? provTaxNow(p.en) : (p.s || 1)), 0); }
/* 봇(국가)과 인접한 지역: 자기 지방이 있는 지역, 그 지역과 육지로 인접한 지역, 자기 항구가 면한 해상 구역에 항구가 면한 지역 */
function nearRegions(R) {
  const mine = new Set(provsOf(R).map(({ p }) => p.r)), out = new Set(mine);
  mine.forEach(r => { (MX.R[r].land || []).forEach(n => out.add(n)); });
  provsOf(R).forEach(({ p }) => { if (p.port) (p.seas || []).forEach(s => (MX.S[s] ? MX.S[s].regions : []).forEach(n => out.add(n))); });
  return out;
}
/* 인접한 NPR 목록 (먼 대륙 제외) */
function nearNPRs(R) {
  const near = nearRegions(R), set = new Set();
  bAll().forEach(({ p, st }) => { if (near.has(p.r) && st.own && st.own !== R && !isPRRealm(st.own) && st.own !== REBELS) set.add(st.own); });
  return [...set];
}

/* 전쟁 선포 때 NPR 전력 기록 (평화 처리의 완전한 승리 판단에 씀) */
/* 단계를 넘길 때 보드 상태를 바꾸면, 바꾸기 전 값을 돌려줘 ‘이전 단계’·‘행동 취소’ 때 되돌린다 */
const BSNAP_KEYS = ["units", "mat", "army", "mp", "nw", "prewar", "cl", "d", "inf", "rel", "tp", "imp", "cards", "merch", "relig", "rev", "srel", "farC", "mpAdj"];
function boardOnStep(chartId, nodeId, x, next) {
  bjUndo = null;
  if (!state.game || !bHasData()) return null;
  const pick = () => JSON.stringify(BSNAP_KEYS.map(k => bx()[k])), before = pick(), pre = JSON.parse(JSON.stringify(Object.fromEntries(BSNAP_KEYS.map(k => [k, bx()[k]]))));
  boardOnStep0(chartId, nodeId, x, next);
  return pick() !== before ? pre : null;
}
function boardRestore(bs) { if (bs && state.game && state.game.board) { Object.assign(bx(), JSON.parse(JSON.stringify(bs))); mapSave(); } }
function boardOnStep0(chartId, nodeId, x, next) {
  /* 외교 행동: '그러한 NPR 중 …을 대상으로 선택' 단계(와 '그 NPR'을 정하는 질문에 예)에서 대상 NPR을 정해 둔다 */
  const dk = `${chartId}.${nodeId}`, dp = DT_PICK[dk];
  if (dp) {
    const f = F().flags;
    if ((!dp.on || dp.on === next) && (dp.set !== "npr" || (f.target && f.target.type === "npr"))) {
      const c = dp.list(x), N = (f.dtSel && (c.includes(f.dtSel) || RL().some(r => r.en === f.dtSel))) ? f.dtSel : c[0];
      if (N && dp.set === "npr") f.nprRealm = N;
      else if (N) f.dtarget = { type: "npr", v: "npr", label: realmKo(N), en: N, from: dk };
    }
    delete f.dtSel;
  }
  /* 합병 대상이 정해지면 그 NPR의 지방을 기억해 둔다 → 합병 뒤 '새로운 지역' 판단 */
  if (dk === "diplomacy.annexQ" && next === "annex") { const f = F().flags, T = f.dtarget && f.dtarget.en, B = natRealm(x.actor); if (T) { f.annexProvs = provsOf(T).filter(({ st }) => st.own === T).map(({ p }) => p.en); f.annexT = T; f.annexCap = capRegion(T); f.annexTax = nprTax(T); f.annexOpp = oppInfIn(T, B); f.annexM = !!relOf(T, B).m; f.annexNeed = Math.max(0, f.annexTax + f.annexOpp - (f.annexM ? 1 : 0)); } }
  /* NUM 단계의 입력값을 기억 (규칙대로 보드에 반영할 때 그 수만큼) */
  if (typeof x.__num === "number") F().flags[`num_${dk}`] = x.__num;
  if (STEP_APPLY[dk]) { try { STEP_APPLY[dk](x, F().flags, x.actor ? natRealm(x.actor) : null, next); } catch (e) { console.error(e); } mapSave(); }
  if (typeof autoOnStep === "function") { try { autoOnStep(dk, x, next); } catch (e) { console.error(e); } }
  /* 해상: 함선을 놓으라는 단계를 넘기면 보드 상태에 놓고, 지면 그 함선을 치운다 */
  if (SHIP_NODES[dk] && x.actor) shipOnStep(dk, x);
  /* 핵심 토큰: 놓으라는 단계를 넘기면 보드 상태에 놓는다 */
  if (CORE_NODES[dk] && x.actor) coreOnStep(dk, x);
  /* 징병: 지시한 유닛 수와 가용 인력 중 작은 만큼 봇 군대에 더한다 (1인&봇 규칙서 4·5쪽) */
  if (RECRUIT_NODES[`${chartId}.${nodeId}`] && x.actor && mpTracked(x.actor) && (nodeId !== "dow" || x.p.availableManpower)) {
    const n = recruitN(x); if (n > 0) addToArmy(natRealm(x.actor), n);
  }
  if (chartId === "round" && nodeId === "p5") state.game.botPlayers.forEach(b => mpUpdate(b.nation));
  if (chartId === "land" && ["left", "both", "humanWin", "pr"].includes(nodeId)) delete F().flags.casApplied;
  if (chartId === "military" && nodeId === "dow") {
    const t = x.f.target;
    if (!t || t.type !== "npr") return;
    const N = flowEnemyRealm(x);   // 종속국을 골랐다면 종주국 (규칙서 33쪽 11.4)
    if (N && !isPRRealm(N)) { bx().prewar[N] = nprStrength(N); setNprWar(N, natRealm(x.actor), true, false); }
  }
}

/* 지역 찾기: 지역 단위 보드 상태 편집 */
function bxRowHTML(label, cells) { return `<div class="bx-row"><span class="bx-name">${label}</span><div class="bx-cells">${cells}</div></div>`; }
const bxCell = (lbl, html) => `<span class="bx-cell"><small>${esc(lbl)}</small>${html}</span>`;
const bxStep = (attr, key, R, v, max) => `<span class="mp-step" role="group"><button type="button" ${attr}="${esc(key)}" data-r="${esc(R)}" data-v="-1"${v <= 0 ? " disabled" : ""} aria-label="줄이기">−</button><b class="mono">${v}</b><button type="button" ${attr}="${esc(key)}" data-r="${esc(R)}" data-v="1"${v >= max ? " disabled" : ""} aria-label="늘리기">+</button></span>`;
function regionStateHTML(rid) {
  const r = MX.R[rid], prs = gamePRs(), tot = infTotal(rid), far = r.a !== "Central";
  const clSeg = R => { const v = claimAt(rid, R); return `<div class="seg bx-seg" role="radiogroup" aria-label="영유권">${[["", "없음"], ["claim", "영유권"], ["core", "핵심"]].map(([k, l]) => `<button type="button" role="radio" data-rcl="${rid}" data-r="${esc(R)}" data-v="${k}" aria-checked="${v === k}">${l}</button>`).join("")}</div>`; };
  let h = `<details class="mp-grp bx" data-grp="__reg"${capSt.open.__reg !== false ? " open" : ""}><summary><span class="mp-gname">보드 상태 · 이 지역</span><span class="mp-gmeta">영향력 ${tot}/5${far ? " · 먼 대륙" : ""}</span></summary><div class="mp-gbody">`;
  h += regionRelHTML(rid);
  if (!prs.length) return h + `<p class="small muted">플레이어 국가 자료가 없습니다.</p></div></details>`;
  prs.forEach(x => { h += bxRowHTML(esc(x.label), bxCell("영향력", bxStep("data-rinf", rid, x.realm, infAt(rid, x.realm), 5)) + (x.key.startsWith("bot:") && !far ? botArmyCellHTML(rid, x.realm) : x.key.startsWith("bot:") ? "" : bxCell("유닛", bxStep("data-runit", rid, x.realm, unitsAt(rid, x.realm), 60))) + clSeg(x.realm)); });
  h += bxRowHTML("반군", bxCell("유닛", bxStep("data-runit", rid, REBELS, unitsAt(rid, REBELS), 60)));
  if (r.hre) h += bxRowHTML("제국 영향력", bxCell("영향력", bxStep("data-rimp", rid, "", impAt(rid), 5)));
  if (tot > 5) h += `<p class="small warnline">한 지역의 영향력은 5개까지입니다(왕실 결혼 토큰은 세지 않음).</p>`;
  const caps = [...new Set(r.provs.filter(p => PV[p.en] && capOfNow(p.en)).map(p => provState(p.en).own).filter(N => N && !isPRRealm(N)))];
  if (caps.length) h += `<p class="small muted">이 지역에 수도가 있는 NPR: ${caps.map(N => esc(realmKo(N))).join(", ")} — 동맹·왕실 결혼은 그 수도 지방을 눌러 기록합니다.</p>`;
  return h + `<p class="small muted">인간 플레이어의 유닛은 이 지역의 지상 유닛 수(보병·기병·포병 합)입니다. 봇은 군대 하나만 쓰므로 군대 위치와 유닛 수만 기록합니다(1인&amp;봇 규칙서 2쪽).</p></div></details>`;
}
function seaStateHTML(sid) {
  const prs = gamePRs();
  let h = `<details class="mp-grp bx" data-grp="__reg"${capSt.open.__reg !== false ? " open" : ""}><summary><span class="mp-gname">보드 상태 · 이 해상 구역</span><span class="mp-gmeta">함선</span></summary><div class="mp-gbody">`;
  prs.forEach(x => { h += bxRowHTML(esc(x.label), bxCell("함선", bxStep("data-runit", sid, x.realm, unitsAt(sid, x.realm), 60))); });
  return h + `<p class="small muted">항구에 정박한 함선도 그 항구가 면한 해상 구역에 세면 됩니다(앱은 항구와 해상 구역을 나누지 않음).</p></div></details>`;
}
/* 지방 편집기 안: 이 지방 소유국(NPR)과 플레이어 국가의 관계 */
function nprRelHTML(N) {
  if (!N || isPRRealm(N) || N === REBELS) return "";
  const prs = gamePRs();
  if (!prs.length) return "";
  const seg = (R, k, opts) => { const v = relOf(N, R)[k] || 0; return `<div class="seg bx-seg" role="radiogroup">${opts.map(([n, l]) => `<button type="button" role="radio" data-rrel="${esc(N)}" data-r="${esc(R)}" data-k="${k}" data-v="${n}" aria-checked="${v === n}">${l}</button>`).join("")}</div>`; };
  return `<div class="bx"><b class="small">${esc(wa(realmKo(N)))}의 관계 (토큰은 수도에)</b>
    ${prs.map(x => bxRowHTML(esc(x.label), bxCell("동맹", seg(x.realm, "a", [[0, "없음"], [1, "동맹"], [2, "활성"]])) + bxCell("왕실 결혼", seg(x.realm, "m", [[0, "없음"], [1, "결혼"], [2, "계승 분쟁"]])) + bxCell(warTop(N) !== N ? `전쟁 (종주국 ${realmKo(warTop(N))})` : "전쟁", nprWarSeg(N, x.realm)))).join("")}
    <p class="small muted">${esc(realmKo(N))} 기본 조세 수입 ${nprTax(N)} · 전력(종속국 포함) ${nprStrength(N)}${bx().prewar[N] != null ? ` · 전쟁 선포 때 전력 ${bx().prewar[N]}` : ""}</p></div>`;
}
function bxClick(d) {
  if (relClick(d)) return true;
  const B = d.r;
  if (d.rinf) setInf(d.rinf, B, infAt(d.rinf, B) + +d.v);
  else if (d.rimp) setImp(d.rimp, impAt(d.rimp) + +d.v);
  else if ("rcl" in d) { if (d.v === "core") coreTokenPlaced(d.rcl, B); setClaim(d.rcl, B, d.v); }
  else if (d.runit) setUnits(d.runit, B, unitsAt(d.runit, B) + +d.v);
  else if (d.rrel) setRel(d.rrel, B, d.k, +d.v);
  else if (d.rwar) setNprWar(d.rwar, B, +d.v === 1);
  else return false;
  return true;
}

/* ---------- 보드 상태 판단 (유닛·영향력·영유권·동맹·결혼을 쓰는 질문) ---------- */
const landUnits = (R, centralOnly) => { if (isArmyBot(R)) { const a = botArmy(R); return a.r && (!centralOnly || MX.R[a.r].a === "Central") ? a.n : 0; } return Object.entries(bx().units).filter(([loc]) => MX.R[loc] && (!centralOnly || MX.R[loc].a === "Central")).reduce((a, [, o]) => a + (o[R] || 0), 0); };
const shipsOf = (R, centralOnly) => Object.entries(bx().units).filter(([loc]) => MX.S[loc] && (!centralOnly || MX.S[loc].a === "Central")).reduce((a, [, o]) => a + (o[R] || 0), 0);
const armyStacks = R => { if (isArmyBot(R)) { const a = botArmy(R); return a.r && a.n ? [{ r: a.r, n: a.n }] : []; } return Object.entries(bx().units).filter(([loc, o]) => MX.R[loc] && o[R] > 0).map(([loc, o]) => ({ r: loc, n: o[R] })); };
/* 봇 군대: 지도에 없으면 봇 매트의 군대 공간에 있는 유닛 */
const matArmy = R => { if (!isArmyBot(R)) return 0; const a = botArmy(R); return a.r ? 0 : a.n; };
const armySize = R => isArmyBot(R) ? botArmy(R).n : Math.max(0, ...armyStacks(R).map(s => s.n));
/* 봇의 적: 전쟁 중인 플레이어 국가 + (NPR과 전쟁 중이면 고른 NPR) + 반군 */
function enemyRealms(x, actor) {
  const ws = warsOf(x.g || state.game, botId(actor || x.actor)), out = [];   // 이번 흐름에서 선포한 전쟁(장부에 대기 중)도 포함
  let unknownNpr = false;
  ws.forEach(w => {
    if (w === "npr") { const N = warTop(x.f.nprRealm || bx().nw[natRealm(actor || x.actor)]); if (N) out.push(N); else unknownNpr = true; }
    else if (w.startsWith("bot:")) out.push(natRealm(w.slice(4)));
    else if (w.startsWith("human:")) { const h = keyRealm(w); if (h) out.push(h); }
  });
  if (x.p && x.p.nprWar && !ws.includes("npr")) {
    const B = natRealm(actor || x.actor), L = nprWarsOf(B), N = warTop(x.f.nprRealm || (L.length ? "" : bx().nw[B]));   // v75: 관계에 기록한 NPR 전쟁 모두
    out.push(...L); if (N) out.push(N); else if (!L.length) unknownNpr = true;
  }
  return { list: [...new Set(out)], unknownNpr };
}
/* 침략군: 봇 지방이 있는 지역에 있는 적·반군 유닛 */
function invaders(x) {
  const B = natRealm(x.actor), E = enemyRealms(x).list.concat([REBELS]), mine = new Set(provsOf(B).map(({ p }) => p.r));
  return [...mine].map(r => ({ r, n: E.reduce((a, R) => a + unitsAt(r, R), 0) })).filter(o => o.n > 0);
}
/* 군대가 있는 지역에서 공성할 수 있는 지방: 적 지방(점령 안 된) + 적·반군이 점령한 자기 지방 */
function siegeables(x) {
  const B = natRealm(x.actor), E = enemyRealms(x).list, stacks = armyStacks(B);
  const out = [];
  stacks.forEach(s => MX.R[s.r].provs.forEach(p => {
    if (!PV[p.en]) return; const st = provState(p.en);
    if ((E.some(R => ownedBy(R, st)) && st.occ !== B) || (ownedBy(B, st) && st.occ && st.occ !== B)) out.push(p.en);
  }));
  return { stacks, list: out };
}
const regionsOfNpr = N => [...new Set(provsOf(N).map(({ p }) => p.r))];
/* maxInfIn: 황제면 제국 영향력 포함 (동맹 결성 조건·지원군 요청·군사 대상 무효 판정)
   sumInfIn: 일반 영향력만 — 예속화(합병) 비용으로는 제국 영향력을 버릴 수 없음
   oppInfIn: 상대 PR의 영향력 (상대가 황제면 그 제국 영향력 포함) */
const maxInfIn = (N, R) => Math.max(0, ...regionsOfNpr(N).map(rid => infOf(rid, R)));
const sumInfIn = (N, R) => regionsOfNpr(N).reduce((a, rid) => a + infAt(rid, R), 0);
const oppInfIn = (N, R) => regionsOfNpr(N).reduce((a, rid) => a + oppInfAt(rid, R), 0);
let dTargetNpr = x => { const t = x.f.dtarget || x.f.target; if (!t) return x.f.nprRealm || ""; return t.type === "npr" ? (t.en || tgtNprOf(t) || x.f.nprRealm || "") : ""; };
/* 외교 행동의 대상 후보 (규칙 순서대로) */
const byTax = (a, b) => (nprTax(b) - nprTax(a)) || realmKo(a).localeCompare(realmKo(b), "ko");
const CHRIST = r => ["Catholic", "Counter-reformed", "Protestant", "Orthodox"].includes(r);
const canMarry = (N, B, x) => { const rb = x.p.religion || realmRel(B), rn = realmRel(N); if (rb === "Revolutionary" || relOf(N, B).m) return false; return isMuslim(rb) ? isMuslim(rn) : CHRIST(rn); };
/* 외교 행동의 첫 갈래(합병까지)는 '그러한 NPR' 후보 목록을 끝까지 들고 가며 거른다 (1인&봇 규칙서 11쪽):
   A+M 인접 NPR → 그중 봇 기본 조세가 더 높은 곳 / A 인접 NPR → 그중 봇이 두 배 이상인 곳 → 그중 합병할 영향력이 있는 곳.
   합병 대상은 지상으로 인접한 NPR 우선, 그다음 기본 조세가 가장 높은 곳. */
const viaHigher = x => dipPath() === "higher";
function dipPath() { const t = ((F() && F().trail) || []).filter(s => s.chart === "diplomacy" && (s.node === "higher" || s.node === "double")); return t.length ? t[t.length - 1].node : ""; }
function landNearRegions(R) { const mine = new Set(provsOf(R).map(({ p }) => p.r)), out = new Set(mine); mine.forEach(r => (MX.R[r].land || []).forEach(n => out.add(n))); return out; }
const landNear = (N, B) => { const L = landNearRegions(B); return provsOf(N).some(({ p }) => L.has(p.r)); };
/* 플레이어 국가의 조세 수입 (규칙서 10·21·28쪽): 기본 조세 = 도시 트랙(소규모 도시 1 · 대규모 도시 2, 먼 대륙 도시 포함),
   종속국 조세 = 종속국 토큰 하나당 ½. 점령당한 자기 도시·종속국은 트랙 칸을 큐브로 덮으므로 뺀다. */
function prTaxInfo(R) {
  let sm = 0, lg = 0, occ = 0, vas = 0;
  bAll().forEach(({ st }) => {
    if (st.own === R && st.size) { if (st.occ) { occ++; return; } if (st.size === 2) lg++; else sm++; }
    else if (st.vas === R && st.own !== R && !st.occ) vas++;
  });
  const far = bx().farC[R] || [0, 0]; sm += far[0] || 0; lg += far[1] || 0;
  const base = sm + 2 * lg, g = gHre(), emp = R && empPR() === R ? (g.IA || 0) : 0;   // 황제의 제국 권위는 조세 수입에 더하지만 기본 조세는 아님 (규칙서 43쪽)
  return { sm, lg, occ, vas, emp, base, total: base + vas / 2 + emp };
}
const botBaseTax = B => prTaxInfo(B).base;
const annexOk = (N, B) => sumInfIn(N, B) >= nprTax(N) + oppInfIn(N, B);
function dipSets(x) {
  const B = natRealm(x.actor), bt = botBaseTax(B), near = nearNPRs(B).filter(N => dipOk(N, B));
  const am = near.filter(N => relOf(N, B).a && relOf(N, B).m).sort(byTax), al = near.filter(N => relOf(N, B).a).sort(byTax);
  const higher = am.filter(N => bt > nprTax(N)), double = al.filter(N => bt >= 2 * nprTax(N));
  const path = dipPath(), q = path === "double" ? double : higher;
  const annex = q.filter(N => annexOk(N, B)).sort((a, b) => ((landNear(b, B) ? 1 : 0) - (landNear(a, B) ? 1 : 0)) || byTax(a, b));
  return { B, bt, am, al, higher, double, path, q, annex };
}
const taxCmpTxt = (L, bt, k) => nprListTxt(L, N => `기본 조세 ${nprTax(N)}${k === 2 ? ` → 두 배 ${2 * nprTax(N)}` : ""} ${k === 2 ? (bt >= 2 * nprTax(N) ? "✓" : "✗") : (bt > nprTax(N) ? "✓" : "✗")}`);
const DT_PICK = {
  "diplomacy.annexQ": { on: "annex", list: x => dipSets(x).annex, how: "합병할 영향력이 있는 후보 · 지상으로 인접한 곳 우선, 그다음 기본 조세 높은 순" },
  "diplomacy.rmPick": { list: x => { const B = natRealm(x.actor); return nearNPRs(B).filter(N => dipOk(N, B) && relOf(N, B).a && canMarry(N, B, x)).sort(byTax); }, how: "왕실 결혼을 맺을 수 있는 동맹 인접 NPR · 기본 조세 높은 순" },
  "diplomacy.pickInf": { list: x => { const B = natRealm(x.actor); return nearNPRs(B).filter(N => dipOk(N, B) && !relOf(N, B).a && maxInfIn(N, B) >= 2).sort((a, b) => ((relOf(b, B).m ? 1 : 0) - (relOf(a, B).m ? 1 : 0)) || byTax(a, b)); }, how: "영향력 2 이상·동맹 아닌 인접 NPR · 봇과 결혼한 곳 우선, 그다음 기본 조세 높은 순" },
  "diplomacy.pickLow": { list: x => { const B = natRealm(x.actor), near = new Set(nearNPRs(B)); return Object.keys(bx().rel).filter(N => !isPRRealm(N) && dipOk(N, B) && relOf(N, B).a && maxInfIn(N, B) < 2).sort((a, b) => ((near.has(b) ? 1 : 0) - (near.has(a) ? 1 : 0)) || byTax(a, b)); }, how: "영향력 2 미만으로 동맹인 NPR · 인접한 곳 우선, 그다음 기본 조세 높은 순" },
  "military.strongest": { set: "npr", list: x => { const B = natRealm(x.actor), w = warTop(bx().nw[B]), WL = nprWarsOf(B); return [...new Set((WL.length ? [w, ...WL].filter(N => WL.includes(N)) : [w, ...Object.keys(bx().prewar)]).map(warTop).filter(N => N && !isPRRealm(N) && provsOf(N).length))].sort((a, b) => (WL.length ? 0 : (a === w ? -1 : b === w ? 1 : 0)) || (nprStrength(b) - nprStrength(a))); }, how: "봇과 전쟁 중인 NPR(지도 도구 ‘NPR과의 전쟁’ 기록 · 전력 높은 순, 기록이 없으면 봇이 전쟁을 선포한 NPR · 최근 선포한 곳 우선)" },
  "military.claimRealm": { set: "npr", list: x => { const B = natRealm(x.actor), set = new Set(claimRegNPRs(B, claimRegsCentral(B))); return [...set].sort((a, b) => nprStrength(b) - nprStrength(a) || realmKo(a).localeCompare(realmKo(b), "ko")); }, how: "봇 영유권 지역에 지방이 있는 NPR(종속국은 종주국으로) · 전력 높은 순" },
  "military.cmRealm": { set: "npr", list: x => { const B = natRealm(x.actor), near = nearRegions(B), L = [...new Set(Object.keys(bx().rel).filter(N => relOf(N, B).m === 2 && near.has(capRegion(N)) && !isPRRealm(N)).map(warTop).filter(N => N && N !== B && !isPRRealm(N)))], set = new Set([...L, ...claimRegNPRs(B, claimRegsCentral(B))]); return [...set].sort((a, b) => ((L.includes(b) ? 1 : 0) - (L.includes(a) ? 1 : 0)) || nprStrength(b) - nprStrength(a)); }, how: "계승 분쟁 결혼 NPR, 그다음 봇 영유권 지역의 NPR(종속국은 종주국으로) · 전력 높은 순" },
  "papal.crusTarget": { set: "npr", list: x => { const B = natRealm(x.actor), m = prRelMap(); return [...new Set(nearNPRs(B).map(warTop))].filter(N => N && N !== B && !isPRRealm(N) && isMuslim(realmRel(N, m))).sort((a, b) => nprStrength(b) - nprStrength(a)); }, how: "봇과 인접한 이슬람 NPR(종속국은 종주국으로) · 전력 높은 순" },
  "diplomacy.pickTax": { list: x => dipSets(x).q, how: "앞 질문들을 통과한 인접 NPR · 기본 조세 높은 순" }
};
/* 대상 고르기 칸: 보드 상태 후보를 앞에, 기본 선택은 1순위(이미 정한 대상이 후보에 있으면 그것) */
function dtSelect(x, c, byStr) {
  const f = x.f, cur = f.dtSel || (f.dtarget && c.includes(f.dtarget.en) ? f.dtarget.en : "") || c[0] || "";
  const owners = new Set(bAll().map(({ st }) => st.own)), others = RL().filter(r => !c.includes(r.en) && !isPRRealm(r.en) && (owners.has(r.en) || r.custom || Object.values(PV).some(p => p.own === r.en)));
  return `<label class="field bj-npr"><span class="label">대상 NPR (다음 단계부터 이 국가로 판단)</span><select class="input" data-bjdt="1">${c.length ? `<optgroup label="보드 상태 후보 (규칙 순서)">${c.map((N, i) => `<option value="${esc(N)}"${N === cur ? " selected" : ""}>${i + 1}. ${esc(realmKo(N))} · ${byStr ? `전력 ${nprStrength(N)}` : `기본 조세 ${nprTax(N)}`}</option>`).join("")}</optgroup>` : `<option value="">후보 없음</option>`}<optgroup label="그 밖의 NPR">${others.map(r => `<option value="${esc(r.en)}"${r.en === cur ? " selected" : ""}>${esc(r.ko)}</option>`).join("")}</optgroup></select></label>`;
}
const nprListTxt = (L, f) => bList(L.map(N => `${realmKo(N)}${f ? `(${f(N)})` : ""}`), 6);
const SIEGE_Q = x => {
  const s = siegeables(x), en = enemyRealms(x);
  if (!s.stacks.length) return { v: false, why: "보드 상태에 봇 군대(유닛)가 없습니다." };
  if (s.list.length) return { v: true, why: `군대 ${s.stacks.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")} · 공성할 수 있는 지방: ${bList(s.list.map(bName))}. 섬 지방은 인접 해상 구역에 봇 함선이 있어야 합니다.` };
  return { v: en.unknownNpr ? undefined : false, why: `군대 ${s.stacks.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")} · 그 지역에 공성할 적 지방이 없습니다.${en.unknownNpr ? " " + NEED_NPR : ""}`, npr: en.unknownNpr };
};
Object.assign(BJ, {
  "turn.atk": x => { const B = natRealm(x.actor), o = occOf(B), iv = invaders(x), en = enemyRealms(x);
    if (o.length || iv.length) return { v: true, why: [o.length ? `점령된 봇 지방: ${namesOf(o)}` : "", iv.length ? `침략군: ${iv.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")}` : ""].filter(Boolean).join(" · ") };
    return { v: en.unknownNpr ? undefined : false, why: "점령된 봇 지방도, 봇 지역 안의 적·반군 유닛도 없습니다." + (en.unknownNpr ? " " + NEED_NPR : ""), npr: en.unknownNpr }; },
  "defend.inv": x => { const iv = invaders(x), en = enemyRealms(x); return iv.length ? { v: true, why: `침략군: ${iv.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")}` } : { v: en.unknownNpr ? undefined : false, why: "봇 지방이 있는 지역에 적·반군 유닛이 없습니다." + (en.unknownNpr ? " " + NEED_NPR : ""), npr: en.unknownNpr }; },
  "defend.x2": x => { const a = armySize(natRealm(x.actor)), iv = invaders(x); if (!iv.length) return null; return { v: iv.some(t => a >= 2 * t.n), why: `봇 군대 규모(유닛 수) ${a} · 침략군 ${iv.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")}` }; },
  "defend.x1": x => { const a = armySize(natRealm(x.actor)), iv = invaders(x); if (!iv.length) return null; return { v: iv.some(t => a >= t.n), why: `봇 군대 규모(유닛 수) ${a} · 침략군 ${iv.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")}` }; },
  "defend.onMap": x => { const B = natRealm(x.actor), s = armyStacks(B), mat = matArmy(B); return { v: s.length > 0, why: s.length ? `봇 유닛: ${s.map(t => `${MX.R[t.r].ko} ${t.n}`).join(", ")}` : `보드 상태의 지도에 봇 유닛이 없습니다${mat ? ` (봇 매트의 군대 공간에 ${mat})` : ""}.` }; },
  "military.onMap": x => BJ["defend.onMap"](x),
  "turn.sieq": SIEGE_Q, "defend.sieHere": SIEGE_Q, "defend.safeSiege": SIEGE_Q, "military.sieHere": SIEGE_Q, "land.after": SIEGE_Q,
  "defend.s2": x => { const j = SIEGE_Q(x); return { ...j, v: x.p.bpLeft < 2 ? false : j.v, why: `남은 봇 파워 ${x.p.bpLeft} · ${j.why}` }; },
  "land.inv": x => BJ["defend.inv"](x),
  "military.x2": x => { const N = x.f.target && x.f.target.type === "npr" ? flowEnemyRealm(x) : null; if (!N) return null; const a = armySize(natRealm(x.actor)), S = nprStrength(N); return { v: a >= 2 * S, why: `봇 군대 규모(유닛 수) ${a} · ${realmKo(N)} 전력 ${S}` }; },
  "military.near": x => { const B = natRealm(x.actor), s = armyStacks(B); if (!s.length) return null; const T0 = x.f.target ? flowEnemyRealm(x) : "", E = [...new Set([...enemyRealms(x).list, ...(T0 ? [T0] : []), REBELS])];
    const hostile = id => (MX.R[id] && (E.some(R => unitsAt(id, R) > 0) || MX.R[id].provs.some(p => PV[p.en] && E.some(R => ownedBy(R, provState(p.en)) && provState(p.en).occ !== B)))) || (MX.S[id] && E.some(R => unitsAt(id, R) > 0));
    const hits = new Set(); s.forEach(t => { const d = mapDistFrom(t.r); Object.entries(d).forEach(([id, n]) => { if (n >= 1 && n <= 2 && hostile(id)) hits.add(id); }); });
    const here = s.filter(t => hostile(t.r)).map(t => MX.R[t.r].ko), hereTxt = here.length ? ` 군대가 있는 ${here.join("·")}도 적대 지역이지만, 현재 지역은 앞의 ‘현재 지역을 공성할 수 있는가?’에서 따지므로 여기서는 1–2칸 떨어진 곳만 셉니다.` : "";
    const foes = E.filter(R => R !== REBELS).map(realmKo);
    return { v: hits.size > 0, why: (hits.size ? `1–2칸 안의 적대 지역·해상 구역: ${bList([...hits].map(id => mObj(id).ko))}` : "군대에서 1–2칸 안에 적대 유닛·적 지방이 없습니다(해상 구역도 한 칸으로 셈).") + ` 적: ${foes.length ? foes.join(", ") : "기록된 전쟁 상대 없음"}(이번 차례에 선포한 전쟁 포함) · 반군.` + hereTxt }; },
  "peace.army2": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return null; const a = armySize(B), e = landUnits(E, true); return { v: a >= 2 * e, why: `봇 군대 규모(유닛 수) ${a} · ${realmKo(E)}이 배치한 지상 유닛 ${e}(중앙 지도)` }; },
  "peace.botArmy": x => { const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return null; const a = armySize(B), e = armySize(E); return { v: a > e, why: `봇 군대 규모(유닛 수) ${a} · ${realmKo(E)} 군대 ${e}` }; },
  "peace.rebels": x => { const B = natRealm(x.actor), mine = new Set(provsOf(B).map(({ p }) => p.r)), rb = [...mine].reduce((a, r) => a + unitsAt(r, REBELS), 0), a = armySize(B); return { v: a > rb, why: `봇 군대 규모(유닛 수) ${a} · 봇 지역 안의 반군 ${rb}` }; },
  "peace.unrest2": x => { const B = natRealm(x.actor), u = unrestOf(B).filter(({ p }) => claimAt(p.r, B) !== "claim"); return { v: u.length >= 2, why: `영유권이 없는 지역의 소요 ${u.length}개${u.length ? `: ${namesOf(u)}` : ""}` }; },
  "diplomacy.am": x => { const B = natRealm(x.actor), L = nearNPRs(B).filter(N => relOf(N, B).a && relOf(N, B).m); return { v: L.length > 0, why: L.length ? `동맹이면서 왕실 결혼인 인접 NPR: ${nprListTxt(L, N => `기본 조세 ${nprTax(N)}`)}` : "인접 NPR 중 동맹이면서 왕실 결혼인 곳이 없습니다." }; },
  "diplomacy.allied": x => { const B = natRealm(x.actor), L = nearNPRs(B).filter(N => relOf(N, B).a); return { v: L.length > 0, why: L.length ? `동맹인 인접 NPR: ${nprListTxt(L, N => `기본 조세 ${nprTax(N)}`)}` : "동맹인 인접 NPR이 없습니다." }; },
  "diplomacy.inf2": x => { const B = natRealm(x.actor), L = nearNPRs(B).filter(N => !relOf(N, B).a && maxInfIn(N, B) >= 2); return { v: L.length > 0, why: L.length ? `영향력 2 이상이고 동맹이 아닌 인접 NPR: ${nprListTxt(L, N => `기본 조세 ${nprTax(N)}`)}` : "영향력이 2 이상이면서 동맹이 아닌 인접 NPR이 없습니다." }; },
  "diplomacy.lowAlly": x => { const B = natRealm(x.actor), L = Object.keys(bx().rel).filter(N => relOf(N, B).a && maxInfIn(N, B) < 2); return { v: L.length > 0, why: L.length ? `영향력 2 미만으로 동맹인 NPR: ${nprListTxt(L, N => `기본 조세 ${nprTax(N)}`)}` : "영향력 2 미만으로 동맹인 NPR이 없습니다." }; },
  "diplomacy.higher": x => { const S = dipSets(x); if (!S.am.length) return null;
    return { v: S.higher.length > 0, why: `봇 기본 조세 수입(봇 지방 조세 가치 합) ${S.bt} · 동맹이면서 왕실 결혼인 인접 NPR: ${taxCmpTxt(S.am, S.bt, 1)}${S.higher.length ? ` → 다음 질문 후보 ${nprListTxt(S.higher)}` : ""}. 봇의 기본 조세 수입이 상태 매트와 다르면 그 값으로 판단하세요.` }; },
  "diplomacy.annexQ": x => { const S = dipSets(x); if (!S.q.length) return null;
    return { v: S.annex.length > 0, why: `${S.path === "double" ? "두 배 질문" : "조세 비교 질문"}을 통과한 후보 — ${S.q.map(N => `${realmKo(N)}: 봇 영향력 ${sumInfIn(N, S.B)} / 필요 ${nprTax(N)} + 상대 ${oppInfIn(N, S.B)} → ${annexOk(N, S.B) ? "충분" : "부족"}${annexOk(N, S.B) ? (landNear(N, S.B) ? "(지상 인접)" : "(해상으로만 인접)") : ""}`).join(" · ")}` }; },
  "diplomacy.allyAlready": x => { const N = dTargetNpr(x); if (!N) return { why: NEED_NPR, npr: true }; const a = relOf(N, natRealm(x.actor)).a; return { v: !!a, why: `${realmKo(N)}: ${a ? "동맹" : "동맹 아님"}`, npr: true }; },
  "diplomacy.ally": x => { const N = dTargetNpr(x) || (nearNPRs(natRealm(x.actor)).filter(n => maxInfIn(n, natRealm(x.actor)) >= 2 && !relOf(n, natRealm(x.actor)).a).length === 1 ? nearNPRs(natRealm(x.actor)).find(n => maxInfIn(n, natRealm(x.actor)) >= 2 && !relOf(n, natRealm(x.actor)).a) : ""); if (!N) return null;
    const rid = capRegion(N); if (!rid) return null; const t = infTotal(rid); return { v: t < 5, why: `${realmKo(N)} 수도 지역 ${MX.R[rid].ko}의 영향력 ${t}/5` }; },
  "diplomacy.space": x => BJ["diplomacy.space2"](x),
  "diplomacy.space2": x => { const N = dTargetNpr(x); if (!N) return { why: NEED_NPR, npr: true }; const rs = regionsOfNpr(N).filter(rid => MX.R[rid].a === "Central"), free = rs.filter(rid => infTotal(rid) < 5);
    return { v: free.length > 0, why: `${realmKo(N)}의 지역: ${bList(rs.map(rid => `${MX.R[rid].ko} ${infTotal(rid)}/5`))}`, npr: true }; },
  "diplomacy.less": x => { const N = dTargetNpr(x); if (!N) return { why: NEED_NPR, npr: true }; const B = natRealm(x.actor), s = sumInfIn(N, B); return { v: s < nprTax(N), why: `${realmKo(N)} 지역의 봇 영향력 ${s} · 기본 조세 ${nprTax(N)}`, npr: true }; },
  "military.claimQ": x => { const B = natRealm(x.actor), L = Object.keys(bx().cl).filter(rid => claimAt(rid, B) === "claim" && MX.R[rid] && MX.R[rid].a === "Central"); return { v: L.length > 0, why: L.length ? `영유권: ${bList(L.map(r => MX.R[r].ko))}` : "중앙 지도에 봇의 영유권이 없습니다." }; },
  "military.dsQ": x => { const B = natRealm(x.actor), near = nearRegions(B), L = Object.keys(bx().rel).filter(N => relOf(N, B).m === 2 && near.has(capRegion(N))); return { v: L.length > 0, why: L.length ? `계승 분쟁 면인 왕실 결혼: ${nprListTxt(L)}` : "인접한 지역에 계승 분쟁 면인 왕실 결혼이 없습니다." }; },
  "military.allyQ": x => { const B = natRealm(x.actor), T = flowEnemyRealm(x); if (!T) return null; const tn = nearRegions(T);
    const L = Object.keys(bx().rel).filter(N => relOf(N, B).a && maxInfIn(N, B) >= 2 && regionsOfNpr(N).some(r => tn.has(r))); return { v: L.length > 0, why: L.length ? `${realmKo(T)}에 인접하고 영향력 2 이상인 동맹 NPR: ${nprListTxt(L)}` : `${realmKo(T)}에 인접하고 영향력 2 이상인 동맹 NPR이 없습니다.` }; },
  "military.valid": x => { const N = x.f.target && x.f.target.type === "npr" ? flowEnemyRealm(x) : null; if (!N) return null;
    if (isPRRealm(N)) return { why: "플레이어 국가는 NPR 대상으로 고를 수 없습니다." };
    const s = maxInfIn(N, natRealm(x.actor)); return { why: `${realmKo(N)} 지역의 봇 영향력 최대 ${s}${s >= 4 ? " — 4 이상이라 무효" : " — 4 미만"}. 대상의 다른 유효 조건은 직접 확인하세요.`, v: s >= 4 ? false : undefined }; },
});
/* 평화 처리 완전한 승리(NPR): 전쟁 선포 때 기록한 전력을 쓴다 */
BJ["peace.total"] = x => {
  if (x.f.enemy && x.f.enemy.type !== "npr") return null;
  const B = natRealm(x.actor), E = flowEnemyRealm(x);
  if (!E) return { why: NEED_NPR, npr: true };
  const all = provsOf(E), occ = all.filter(({ st }) => st.occ === B), cap = realmCapital(E), capOcc = cap.length && cap.every(en => provState(en).occ === B);
  const t = taxOf(occ), pre = bx().prewar[E];
  if (pre == null) return { why: `수도 ${cap.map(bName).join(", ") || "자료 없음"} ${capOcc ? "점령함" : "점령 못 함"} · 점령한 조세 가치 ${t}. 전쟁 전 ${realmKo(E)} 전력 기록이 없습니다 — 아래에 넣으면 판단합니다.`, npr: true, pre: E };
  return { v: !!capOcc && t * 2 >= pre, why: `수도 ${cap.map(bName).join(", ") || "자료 없음"} ${capOcc ? "점령함" : "점령 못 함"} · 점령한 조세 가치 ${t} / 전쟁 전 전력 ${pre}의 절반 ${Math.ceil(pre / 2)}`, npr: true, pre: E };
};

/* ---------- 종교 (규칙서 38쪽) ----------
   종교는 지역 단위이고, 일부 지역은 이웃 지역의 종교 칸을 따른다(MX.R[].relAt). 보드 상태에는 종교 칸마다
   바뀐 종교(bx().relig[칸]), 혁명 토큰(bx().rev[칸] — 밑의 종교는 그대로), 인간 PR의 국교(bx().srel[국가])를 적는다.
   봇의 국교는 봇 상태(religion)를 쓴다. NPR·종속국은 수도 지역의 종교가 바뀌면 그 종교를 따른다(교황령 제외, 다종교 제외). */
const REL_PRINT = { c: "Catholic", o: "Orthodox", m: "Muslim", d: "Multi" };
const REL_NAME = { Catholic: "가톨릭", "Counter-reformed": "반종교개혁", Protestant: "개신교", Orthodox: "정교회", Muslim: "이슬람", Shia: "시아파", Multi: "다종교", Revolutionary: "혁명" };
const REL_SHORT = { Catholic: "가톨", "Counter-reformed": "반종", Protestant: "개신", Orthodox: "정교", Muslim: "이슬", Shia: "시아", Multi: "다종", Revolutionary: "혁명" };
const RK = v => REL_NAME[v] || (v ? v : "모름");
const relSpace = rid => (MX.R[rid] && MX.R[rid].relAt && MX.R[MX.R[rid].relAt]) ? MX.R[rid].relAt : rid;
const printedRel = rid => REL_PRINT[(MX.R[relSpace(rid)] || {}).rel] || "";
const regionRelBase = rid => bx().relig[relSpace(rid)] || printedRel(rid);
const regionRel = rid => bx().rev[relSpace(rid)] ? "Revolutionary" : regionRelBase(rid);
const spaceRegions = sp => Object.values(MX.R).filter(r => r.a === "Central" && relSpace(r.id) === sp).map(r => r.id);
const spaceLabel = sp => spaceRegions(sp).map(r => MX.R[r].ko).join("·") || (MX.R[sp] ? MX.R[sp].ko : sp);
const spaceProvs = sp => spaceRegions(sp).flatMap(r => MX.R[r].provs.filter(p => PV[p.en]).map(p => p.en));
const relFamily = r => r === "Counter-reformed" ? "Catholic" : r;
/* 같은 신앙인가 (반종교개혁은 가톨릭으로 봄, 다종교는 누구와도 같지 않음) */
const sameFaith = (a, b) => !!a && !!b && a !== "Multi" && relFamily(a) === relFamily(b);
const isMuslim = r => r === "Muslim" || r === "Shia";
function setRegionRel(rid, v) { const sp = relSpace(rid), b = bx(); if (!v || v === printedRel(sp)) delete b.relig[sp]; else b.relig[sp] = v; mapSave(); }
function setRev(rid, on) { const sp = relSpace(rid), b = bx(); if (on) b.rev[sp] = 1; else delete b.rev[sp]; mapSave(); }
/* 지역 개종: 기존 토큰(혁명 포함)을 치우고 새 종교. 혁명은 위에 올린다 */
function convertSpace(sp, v) { if (v === "Revolutionary") setRev(sp, true); else if (v === "__unrev") setRev(sp, false); else { setRev(sp, false); setRegionRel(sp, v); } }
const REL_FROM_KO = t => { t = String(t || "").replace(/\s/g, ""); return /반종교개혁/.test(t) ? "Counter-reformed" : /개신교/.test(t) ? "Protestant" : /가톨릭/.test(t) ? "Catholic" : /정교회/.test(t) ? "Orthodox" : /시아/.test(t) ? "Shia" : /이슬람|무슬림|수니/.test(t) ? "Muslim" : ""; };
/* 플레이어 국가의 국교: 봇은 봇 상태(플로우 진행 반영), 인간은 보드 상태(준비표에서 채움) */
function prRelMap() {
  const m = {}, g = state.game, pg = typeof projectGame === "function" && g && g.flow ? projectGame() : g;
  ((pg && pg.botPlayers) || []).forEach(b => { const R = keyRealm("bot:" + b.nation); if (R) m[R] = b.religion || ""; });
  gamePRs().forEach(x => { if (x.key.startsWith("human:") && m[x.realm] == null) m[x.realm] = bx().srel[x.realm] || ""; });
  return m;
}
function nprRelOf(N) {
  if (!N) return "";
  if (N === "Papal St.") return "Catholic";
  const cu = cnprAll()[N]; if (cu) { if (cu.rel) return cu.rel; const r = capRegion(N); return r ? regionRel(r) : ""; }
  const c = capRegion(N);
  if (c) { const sp = relSpace(c), b = bx(); if (b.relig[sp] || b.rev[sp]) { const r = regionRel(c); if (r !== "Multi") return r; } }
  return REL_PRINT[(MAP.rrel || {})[N]] || "";
}
const realmRel = (R, m) => { m = m || prRelMap(); return R in m ? m[R] : nprRelOf(R); };
/* R(플레이어 국가)의 지방(종속국 포함)이 있는 중앙 지도 종교 칸 */
function relSpacesOf(R, ownOnly) { const set = new Set(); bAll().forEach(({ p, st }) => { if ((ownOnly ? st.own === R : ownedBy(R, st)) && MX.R[p.r] && MX.R[p.r].a === "Central") set.add(relSpace(p.r)); }); return [...set]; }
const resistOf = (R, m) => { const rel = realmRel(R, m); return relSpacesOf(R).filter(sp => !sameFaith(regionRel(sp), rel)); };
/* 개종할 수 있는 지역(1인&봇 규칙서 14쪽, 규칙서 14쪽): 그 종교 칸의 모든 지방을 봇이 소유하거나, 봇 지방이 1곳 이상이고 나머지는 같은 국교 국가 소유 */
function convCands(R, rel, m) {
  m = m || prRelMap(); rel = rel || realmRel(R, m);
  return relSpacesOf(R, true).filter(sp => !sameFaith(regionRel(sp), rel)).map(sp => {
    const provs = spaceProvs(sp), bad = provs.filter(en => { const o = provState(en).own; return o !== R && !sameFaith(realmRel(o, m), rel); });
    const mine = provs.filter(en => provState(en).own === R && provState(en).size);
    return { s: sp, ok: !bad.length, bad, best: Math.max(0, ...mine.map(en => provTaxNow(en))), tax: provs.reduce((a, en) => a + provTaxNow(en), 0) };
  }).sort((a, b) => (b.ok - a.ok) || (b.best - a.best) || (b.tax - a.tax) || spaceLabel(a.s).localeCompare(spaceLabel(b.s), "ko"));
}
const relOpts = () => { const L = ["Catholic", "Counter-reformed", "Protestant", "Orthodox", "Muslim", "Multi"], m = state.game ? prRelMap() : {}; if (Object.values(m).includes("Shia") || Object.values(bx().relig).includes("Shia")) L.splice(5, 0, "Shia"); return L; };
const apRelNow = () => apSt.rel || (apSt.actor ? (realmRel(apSt.actor) || "") : "");
const apSpaces = () => [...new Set(apSt.sel.filter(en => PV[en] && MX.R[PV[en].r] && MX.R[PV[en].r].a === "Central").map(en => relSpace(PV[en].r)))];
/* 지역 찾기: 이 지역의 종교 */
function regionRelHTML(rid) {
  const r = MX.R[rid];
  if (!r || r.a !== "Central") return "";
  const sp = relSpace(rid), b = bx(), base = regionRelBase(rid), pr = printedRel(rid), rev = !!b.rev[sp], others = spaceRegions(sp).filter(x => x !== rid), m = prRelMap();
  const chips = relOpts().map(v => `<button type="button" class="mp-tog" data-rrelig="${sp}" data-v="${v}" aria-pressed="${base === v}">${esc(RK(v))}${v === pr ? " · 인쇄" : ""}</button>`).join("");
  const res = gamePRs().filter(x => bAll().some(({ p, st }) => relSpace(p.r) === sp && ownedBy(x.realm, st)) && !sameFaith(regionRel(rid), m[x.realm])).map(x => `${x.label}(${RK(m[x.realm])})`);
  const caps = [...new Set(spaceRegions(sp).flatMap(q => MX.R[q].provs.filter(p => PV[p.en] && capOfNow(p.en)).map(p => provState(p.en).own)).filter(N => N && !isPRRealm(N) && N !== REBELS))];
  return `<div class="bx mp-relb"><b class="small">종교 · 지금 ${esc(RK(regionRel(rid)))}${rev ? ` (혁명 토큰 밑은 ${esc(RK(base))})` : ""}${b.relig[sp] ? ` · 인쇄 ${esc(RK(pr))}` : ""}</b>
    <div class="chips">${chips}<button type="button" class="mp-tog" data-rrev="${sp}" aria-pressed="${rev}">혁명 토큰</button></div>
    ${sp !== rid ? `<p class="small muted">이 지역은 ${esc(MX.R[sp].ko)}의 종교 칸을 따릅니다(같이 바뀜: ${esc(spaceLabel(sp))}).</p>` : others.length ? `<p class="small muted">이 종교 칸을 따르는 지역도 함께 바뀝니다: ${esc(others.map(q => MX.R[q].ko).join(", "))}.</p>` : ""}
    ${res.length ? `<p class="small warnline">종교 저항: ${esc(res.join(", "))}</p>` : ""}
    ${caps.length ? `<p class="small muted">수도가 여기인 NPR의 국교: ${esc(caps.map(N => `${realmKo(N)} ${RK(nprRelOf(N))}`).join(", "))}${b.relig[sp] || rev ? " (수도 지역 종교를 따름, 교황령·다종교 제외)" : ""}</p>` : ""}
    ${typeof boardSide === "function" && boardSide(state.game) === "1618" ? `<p class="small muted">‘인쇄’ 표시는 1444 면 기준입니다. 1618 면은 인쇄된 종교가 다를 수 있으니 실제 보드에 맞게 고르세요.</p>` : ""}</div>`;
}
/* 보드 상태 패널: 플레이어 국가의 국교 */
function prRelPanelHTML() {
  const prs = gamePRs(), m = prRelMap();
  if (!prs.length) return "";
  return `<div class="bx"><b class="small">플레이어 국가의 국교</b>${prs.map(x => bxRowHTML(esc(x.label), x.key.startsWith("bot:")
    ? `<span class="small">${esc(RK(m[x.realm]))} <span class="muted">(봇 상태에서 바뀜)</span></span>`
    : `<select class="input sm" data-srel="${esc(x.realm)}"><option value="">모름</option>${relOpts().filter(v => v !== "Multi").concat(["Revolutionary"]).map(v => `<option value="${v}"${m[x.realm] === v ? " selected" : ""}>${esc(RK(v))}</option>`).join("")}</select>`)).join("")}
    <p class="small muted">종교 저항·개종 판단에 씁니다. 인간 플레이어는 국교 변경·강제 개종 때 여기서 바꾸세요.</p></div>`;
}
function relClick(d) {
  if (tpClick(d)) return true;
  if (typeof cardClick === "function" && cardClick(d)) return true;
  if (d.rmpfix) { bx().mp[natRealm(d.rmpfix)] = mpCalc(d.rmpfix).m; mapSave(); return true; }
  if (d.rmp) { const R = natRealm(d.rmp), v = Math.max(3, Math.min(20, mpTotal(d.rmp) + +d.v)); bx().mp[R] = v; mapSave(); return true; }
  if (d.rfar != null && d.r) { const R = d.r, f = (bx().farC[R] || [0, 0]).slice(); f[+d.rfar] = Math.max(0, (f[+d.rfar] || 0) + +d.v); bx().farC[R] = f; mapSave(); return true; }
  if (d.rmpadj) { const R = d.rmpadj, v = (bx().mpAdj[R] || 0) + +d.v; if (v) bx().mpAdj[R] = v; else delete bx().mpAdj[R]; mapSave(); return true; }
  if (d.rmat) { const R = d.rmat; setBotArmy(R, { n: botArmy(R).n + +d.v }); return true; }
  if (d.rarmy != null && d.r) { setBotArmy(d.r, { r: d.rarmy }); return true; }
  if (d.rrelig) { setRegionRel(d.rrelig, d.v); return true; }
  if (d.rrev) { setRev(d.rrev, !bx().rev[d.rrev]); return true; }
  return false;
}
Object.assign(BJ, {
  "convert.dis": x => { const B = natRealm(x.actor), m = prRelMap(), rel = realmRel(B, m), L = resistOf(B, m);
    if (!rel) return null;
    return { v: L.length > 0, why: L.length ? `봇 국교 ${RK(rel)} · 종교 저항: ${bList(L.map(sp => `${spaceLabel(sp)}(${RK(regionRel(sp))})`))}` : `봇 지방이 있는 지역이 모두 ${RK(rel)}입니다.` }; },
  "convert.flip": x => { const B = natRealm(x.actor), m = prRelMap(), rel = realmRel(B, m), rs = relSpacesOf(B).map(regionRel);
    if (!rel || !rs.length) return null;
    const cnt = {}; rs.forEach(r => { cnt[r] = (cnt[r] || 0) + 1; });
    const v = (relFamily(rel) === "Catholic" && rs.every(r => r === "Protestant")) || (rel === "Protestant" && rs.every(r => relFamily(r) === "Catholic"));
    return { v, why: `봇 국교 ${RK(rel)} · 봇 지방이 있는 지역의 종교: ${Object.entries(cnt).map(([r, n]) => `${RK(r)} ${n}`).join(", ")} (‘모든 지역’을 봇 지방이 있는 지역으로 읽음)` }; },
  "convert.own": x => { const B = natRealm(x.actor), c = convCands(B, x.p.religion); if (!c.length) return null; const ok = c.filter(o => o.ok);
    return { v: ok.length > 0, why: ok.length ? `개종할 수 있는 지역: ${bList(ok.map(o => spaceLabel(o.s)), 4)} — 첫 후보 ${spaceLabel(ok[0].s)}` : `저항 지역마다 국교가 다른 국가의 지방이 있습니다: ${c.slice(0, 3).map(o => `${spaceLabel(o.s)}(${bList(o.bad.map(en => `${bName(en)}·${realmKo(provState(en).own) || "주인 모름"}`), 2)})`).join(", ")}` }; },
  "convert.change": x => { const B = natRealm(x.actor), rs = relSpacesOf(B).map(regionRel).filter(r => r !== "Multi"); if (!rs.length) return null;
    const cnt = {}; rs.forEach(r => { cnt[r] = (cnt[r] || 0) + 1; }); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    return { why: `봇 지방이 있는 지역의 종교: ${top.map(([r, n]) => `${RK(r)} ${n}`).join(", ")} → 다수는 ${top.length > 1 && top[0][1] === top[1][1] ? "동률(직접 고르세요)" : RK(top[0][0])}. 종교 칸 단위로 셌습니다.` }; },
  "diplomacy.double": x => { const S = dipSets(x); if (!S.al.length) return null;
    return { v: S.double.length > 0, why: `봇 기본 조세 수입(봇 지방 조세 가치 합) ${S.bt} · 동맹인 인접 NPR: ${taxCmpTxt(S.al, S.bt, 2)}${S.double.length ? ` → 다음 질문 후보 ${nprListTxt(S.double)}` : ""}. 봇의 기본 조세 수입이 상태 매트와 다르면 그 값으로 판단하세요.` }; },
  "diplomacy.rmCan": x => { const S = dipSets(x), L = S.al; if (!L.length) return null; const ok = L.filter(N => canMarry(N, S.B, x));
    return { v: ok.length > 0, why: `봇 국교 ${RK(x.p.religion || realmRel(S.B))} · 동맹인 인접 NPR: ${L.map(N => `${realmKo(N)}(${RK(realmRel(N))}${relOf(N, S.B).m ? "·이미 결혼" : ""}) ${canMarry(N, S.B, x) ? "가능" : "불가"}`).join(", ")}` }; },
  "diplomacy.rmCan2": x => { const N = dTargetNpr(x); if (!N) return null; const B = natRealm(x.actor), ok = canMarry(N, B, x);
    return { v: ok, why: `${realmKo(N)}: 국교 ${RK(realmRel(N))}${relOf(N, B).m ? " · 이미 왕실 결혼" : ""} · 봇 국교 ${RK(x.p.religion || realmRel(B))}` }; },
  "diplomacy.allyCan1": x => { const N = dTargetNpr(x); if (!N) return null; const B = natRealm(x.actor), mine = Object.keys(bx().rel).filter(n => relOf(n, B).a).length;
    const prA = gamePRs().filter(o => o.realm !== B && relOf(N, o.realm).a).map(o => o.realm), rs = regionsOfNpr(N);
    const stronger = prA.filter(R => rs.reduce((a, r) => a + infOf(r, R), 0) >= rs.reduce((a, r) => a + infOf(r, B), 0));
    const no = relOf(N, B).a ? "이미 봇의 동맹" : mine >= 3 ? `봇의 NPR 동맹이 이미 ${mine}개` : stronger.length ? `${stronger.map(realmKo).join(", ")}의 동맹이고 그쪽 영향력이 봇보다 적지 않음` : "";
    return { v: no ? false : undefined, why: `${realmKo(N)}: ${no || "보드 상태로 막는 조건 없음"} (봇 NPR 동맹 ${mine}개${prA.length ? ` · ${realmKo(N)}의 PR 동맹: ${prA.map(realmKo).join(", ")}` : ""}). 대상이 전쟁 중인지와 PR과의 동맹 수는 직접 확인하세요.` }; },
  "diplomacy.allyCan2": x => BJ["diplomacy.allyCan1"](x),
  "military.crusadeQ": x => { const t = x.f.target; const N = t ? flowEnemyRealm(x) : null; if (!N) return null;
    const r = realmRel(N); return { v: isMuslim(r) ? undefined : false, why: `대상 ${realmKo(N)}의 국교: ${RK(r)}${isMuslim(r) ? " — 교황 통제자·십자군 선포 가능 여부는 직접 확인" : ""}` }; }
});

/* ---------- NPR 동맹 지원군 요청 (규칙서 13·32쪽, 1인&봇 규칙서 4·11쪽) ----------
   공격(군사 행동): 대상과 인접하고 봇 영향력이 2 이상인 평화 상태 동맹 → 영향력 2 제거(왕실 결혼이면 1 덜), 활성 동맹으로.
   방어(전쟁 선포를 받음·참전): 공격측과 인접한 평화 상태 동맹 → 영향력 1 제거(왕실 결혼이면 0), 활성 동맹으로. */
function allyCallInfo(x, mode) {
  const B = natRealm(x.actor);
  const T = mode === "atk" ? flowEnemyRealm(x) : (x.f.attacker === "npr" ? warTop(x.f.nprRealm || "") : keyRealm(x.f.attacker || ""));
  if (!T) return { T: "", list: [], active: [], low: [], atWar: [] };
  const tn = nearRegions(T), mine = Object.keys(bx().rel).filter(N => N !== T && !isPRRealm(N) && relOf(N, B).a);
  const adj = mine.filter(N => regionsOfNpr(N).some(r => tn.has(r)));
  /* v75: 지원군 요청은 평화 상태인 동맹만 — 다른 플레이어 국가와 전쟁 중인 NPR(관계의 전쟁 기록)은 뺀다 (규칙서 13쪽) */
  const active = adj.filter(N => relOf(N, B).a === 2), atWar = adj.filter(N => relOf(N, B).a === 1 && nprFoesOf(warTop(N)).length), peace = adj.filter(N => relOf(N, B).a === 1 && !atWar.includes(N));
  const low = mode === "atk" ? peace.filter(N => maxInfIn(N, B) < 2) : peace.filter(N => maxInfIn(N, B) < 1 && !relOf(N, B).m);
  const list = peace.filter(N => !low.includes(N)).sort(byTax);
  return { T, list, active, low, atWar };
}
const ALLY_NODES = { "military.allyQ": "atk", "military.allyN": "atk", "military.allyRm": "atk", "dowd.ally": "def", "dowd.allyN": "def", "dowd.allyRm": "def", "dowj.jAlly": "def", "dowj.jAllyN": "def", "dowj.jAllyRm": "def" };
/* NUM 단계 기본값 (flows.js에서 부름) */
function allyDefault(x, mode, married) {
  try {
    if (!mapToolsOn || !bHasData()) return married ? 0 : 1;
    const L = allyCallInfo(x, mode).list, n = married ? (x.f[married] || 0) : 0;
    return married ? L.slice(0, n || L.length).filter(N => relOf(N, natRealm(x.actor)).m).length : Math.max(1, L.length);
  } catch (e) { return married ? 0 : 1; }
}
let bjUndo = null;
/* 지원군 요청 비용: 동맹마다 영향력 per개(왕실 결혼이면 1 덜)를 그 동맹의 지역에서(수도 지역 먼저). 봇 황제는 제국 영향력부터 버린다 */
const ctaN = (x, mode) => mode === "atk" ? (x.f.allyN || 0) : mode === "def" && x.f.dAllyN != null ? x.f.dAllyN : (x.f.jAllyN || 0);
function ctaRmPlan(x, mode) {
  const I = allyCallInfo(x, mode), B = natRealm(x.actor), per = mode === "atk" ? 2 : 1, isE = B === empPR();
  const n = ctaN(x, mode), L = I.list.slice(0, n || I.list.length), imp = { ...bx().imp }, used = {}, steps = []; let impN = 0, infN = 0;
  L.forEach(N => {
    let need = Math.max(0, per - (relOf(N, B).m ? 1 : 0));
    const cap = capRegion(N), rs = [cap, ...regionsOfNpr(N).filter(r => r !== cap)].filter(Boolean);
    if (isE) rs.forEach(r => { const t = Math.min(imp[r] || 0, need); if (t) { imp[r] -= t; need -= t; impN += t; steps.push([r, "imp", t]); } });
    rs.forEach(r => { const t = Math.min(infAt(r, B) - (used[r] || 0), need); if (t > 0) { used[r] = (used[r] || 0) + t; need -= t; infN += t; steps.push([r, "inf", t]); } });
  });
  return { L, steps, imp: impN, inf: infN, per };
}
const ctaStepsTxt = (P, k) => P.steps.filter(o => o[1] === k).map(([r, , t]) => `${regKo(r)} ${t}`).join(", ");
/* flows.js 의 지원군 요청 fx 가 부름: 봇 큐브(영향력 수치)에서 빼지 않을 제국 영향력 수 */
function ctaImpUsed(x, mode) {
  const c = x.f.ctaImp; if (c && c[mode] != null) return c[mode];
  try { if (!mapToolsOn || !bHasData() || natRealm(x.actor) !== empPR()) return 0; return ctaRmPlan(x, mode).imp; } catch (e) { return 0; }
}
function allyJudge(x, mode, step) {
  const I = allyCallInfo(x, mode), B = natRealm(x.actor), per = mode === "atk" ? 2 : 1;
  if (!I.T) return { why: mode === "atk" ? "대상 NPR을 아래에서 고르면 보드 상태로 판단합니다." : "공격측 NPR을 아래에서 고르면 보드 상태로 판단합니다.", npr: mode === "atk" ? "tgt" : true };
  const who = mode === "atk" ? `대상 ${realmKo(I.T)}` : `공격측 ${realmKo(I.T)}`;
  const extra = [I.active.length ? `이미 활성 동맹(평화 상태가 아님): ${nprListTxt(I.active)}` : "", I.atWar && I.atWar.length ? `전쟁 중이라 평화 상태가 아니어서 제외(‘NPR과의 전쟁’ 기록): ${nprListTxt(I.atWar, N => "상대 " + nprFoesOf(warTop(N)).map(realmKo).join("·"))}` : "", I.low.length ? `${mode === "atk" ? "영향력 2 미만" : "버릴 영향력이 없어"} 제외: ${nprListTxt(I.low, N => `영향력 ${maxInfIn(N, B)}`)}` : ""].filter(Boolean).join(" · ");
  const base = I.list.length ? `${who}에 인접한 평화 상태 동맹${mode === "atk" ? "(봇 영향력 2 이상)" : ""}: ${nprListTxt(I.list, N => `${relOf(N, B).m ? "왕실 결혼 · " : ""}영향력 ${maxInfIn(N, B)}`)}` : `${who}에 인접해 지원군을 부를 수 있는 동맹 NPR이 없습니다`;
  const why = `${base}.${extra ? " " + extra + "." : ""} 동맹이 평화 상태인지는 지도 도구 ‘NPR과의 전쟁’ 기록으로 봅니다 — 기록하지 않은 전쟁은 직접 확인하세요.`;
  if (step === "q") return { v: I.list.length > 0, why, npr: mode === "atk" ? "tgt" : I.T && x.f.attacker === "npr" };
  const mar = I.list.filter(N => relOf(N, B).m).length;
  if (step === "n") return { why: `${why} 보드 상태 기준 ${I.list.length}개${I.list.length ? "(기본값으로 넣어 둠)" : ""}.` };
  const P = ctaRmPlan(x, mode), L = P.L, rm = P.imp + P.inf;
  const impTxt = P.imp ? ` 봇이 황제라 제국 영향력부터 버립니다: 제국 영향력 ${P.imp}개(${ctaStepsTxt(P, "imp")}, 봇 큐브와 별개라 영향력 수치에서 빼지 않고 5페이즈 B단계에 다시 놓음)${P.inf ? ` + 영향력 ${P.inf}개(${ctaStepsTxt(P, "inf")})` : ""}.` : "";
  return { why: `${why} 그중 왕실 결혼 ${L.filter(N => relOf(N, B).m).length}개. 보드에서는 ${L.map(realmKo).join("·") || "없음"}을 활성 동맹으로 뒤집고 봇 영향력 ${rm}개를 그 NPR 지역에서 치웁니다(수도 지역 먼저).${impTxt}`,
    act: L.length ? { k: `ally:${mode}`, label: `보드에 반영: ${L.map(realmKo).join("·")} 활성 동맹, ${P.imp ? `제국 영향력 −${P.imp}${P.inf ? `, 영향력 −${P.inf}` : ""}` : `영향력 −${rm}`}` } : null, _L: L, _per: per };
}
Object.keys(ALLY_NODES).forEach(k => { const mode = ALLY_NODES[k], step = /\.(allyQ|ally|jAlly)$/.test(k) ? "q" : /AllyN$|allyN$/.test(k) ? "n" : "rm"; BJ[k] = x => allyJudge(x, mode, step); });
/* 판단 칸의 단추: 지원군 요청을 보드에 반영 / 되돌리기 */
function bjAct(k) {
  const f = F(); if (!f) return;
  if (k === "undo") { if (bjUndo) { const b = bx(); Object.entries(bjUndo.snap).forEach(([key, v]) => { b[key] = v; }); if (bjUndo.clear) bjUndo.clear(); toast(`되돌렸습니다: ${bjUndo.label}`); bjUndo = null; mapSave(); } return; }
  const cm = /^cas:(\d+)$/.exec(k);
  if (cm) { const x = ctx(), B = natRealm(x.actor); bjUndo = { label: `봇 유닛 ${cm[1]}개 사상`, snap: { units: JSON.parse(JSON.stringify(bx().units)), mat: { ...bx().mat }, army: JSON.parse(JSON.stringify(bx().army)) } }; const n = takeFromArmy(B, +cm[1]); delete F().flags.casN; F().flags.casApplied = true; toast(`보드 상태에 반영했습니다: 봇 유닛 ${n}개를 군대에서 빼 가용 인력으로`); return; }
  const pm = /^place:(.+)$/.exec(k);
  if (pm) { const x = ctx(), B = natRealm(x.actor), to = pm[1]; bjUndo = { label: `군대를 ${MX.R[to] ? MX.R[to].ko : to}로`, snap: { units: JSON.parse(JSON.stringify(bx().units)), mat: { ...bx().mat }, army: JSON.parse(JSON.stringify(bx().army)) } }; const n = moveArmy(B, to); toast(`보드 상태에 반영했습니다: 봇 군대(유닛 ${n}개)를 ${MX.R[to].ko}에`); mapSave(); return; }
  const m = /^ally:(atk|def)$/.exec(k); if (!m) return;
  const x = ctx(), mode = m[1], P = ctaRmPlan(x, mode), B = natRealm(x.actor);
  if (!P.L.length) return;
  bjUndo = { snap: { inf: JSON.parse(JSON.stringify(bx().inf)), imp: { ...bx().imp }, rel: JSON.parse(JSON.stringify(bx().rel)) }, label: `${P.L.map(realmKo).join("·")} 지원군 요청`, clear: () => { const c = F() && F().flags.ctaImp; if (c) delete c[mode]; } };
  P.L.forEach(N => setRel(N, B, "a", 2));
  P.steps.forEach(([rid, kind, t]) => { if (kind === "imp") setImp(rid, impAt(rid) - t); else setInf(rid, B, infAt(rid, B) - t); });
  const fl = F().flags; fl.ctaImp = { ...(fl.ctaImp || {}), [mode]: P.imp };
  toast(`보드 상태에 반영했습니다: ${bjUndo.label}`);
  mapSave();
}

/* ---------- 군대 배치·이동 (1인&봇 규칙서 5·8·10쪽) ----------
   보드 상태의 소유·유닛·영유권·함선으로 규칙의 우선순위를 따라 후보 지역을 줄 세운다. 거리는 지역·해상 구역을 각각 한 칸으로 세고,
   해상 구역은 봇 함선이 있는 곳만 지나간다(해상 수송로). 적대 지역에 들어서면 멈춘다. */
function foesOf(x) {
  const B = natRealm(x.actor), set = new Set(enemyRealms(x).list);
  if (x.f.target || x.f.enemy) { const R = flowEnemyRealm(x); if (R) set.add(R); }
  set.delete(B); return [...set];
}
const hostileUnitsIn = (id, E) => E.concat([REBELS]).reduce((a, R) => a + unitsAt(id, R), 0);
const enemyProvsIn = (rid, E, B) => (MX.R[rid] ? MX.R[rid].provs : []).filter(p => PV[p.en] && E.some(R => ownedBy(R, provState(p.en))) && provState(p.en).occ !== B).map(p => p.en);
const hostileReg = (rid, E, B) => hostileUnitsIn(rid, E) > 0 || enemyProvsIn(rid, E, B).length > 0;
/* v77: 적(반군 제외) — 규칙서 4쪽: 반군은 모든 플레이어에게 적대적이지만, ‘적’은 전쟁 중인 국가와 그 유닛 */
const enemyUnitsIn = (id, E) => E.filter(R => R !== REBELS).reduce((a, R) => a + unitsAt(id, R), 0);
const enemyReg = (rid, E, B) => enemyUnitsIn(rid, E) > 0 || enemyProvsIn(rid, E, B).length > 0;
/* 적 NPR이 이 지역을 지킬 병력: 그 지역의 NPR 군사 허용량(규칙서 36쪽 ‘NPR 지역 방어’), 활성 동맹이면 절반. 그 NPR에 적대적인 다른 플레이어 국가의 유닛이 이미 있으면 전투 없음 */
function nprDefIn(rid, N, B) {
  try {
    if (gamePRs().some(o => o.realm !== B && unitsAt(rid, o.realm) > 0 && realmWar(o.realm, N) === true)) return 0;
    const c = mapCapCalc({ kind: "land", target: rid, ownerKey: "npr:" + N }).total || 0;
    return gamePRs().some(o => relOf(N, o.realm).a === 2) ? Math.floor(c / 2) : c;
  } catch (e) { return 0; }
}
function enemyForce(rid, E, B) {
  const pr = enemyUnitsIn(rid, E), N = E.filter(R => R !== REBELS && !isPRRealm(R) && enemyProvsIn(rid, [R], B).length);
  const per = N.map(R => [R, nprDefIn(rid, R, B)]);
  return { n: pr + per.reduce((a, [, k]) => a + k, 0), pr, per, reb: unitsAt(rid, REBELS) };
}
const forceTxt = f => { const parts = [...(f.pr ? [`유닛 ${f.pr}`] : []), ...f.per.filter(([, k]) => k).map(([R, k]) => `${realmKo(R)} 방어 ${k}`)]; return parts.length > 1 || f.per.some(([, k]) => k) ? ` = ${parts.join(" + ")}` : ""; };
const centralR = rid => MX.R[rid] && MX.R[rid].a === "Central";
/* 여러 출발점에서의 칸 수. stopAt(id)이 참인 곳은 들어갈 수 있지만 지나갈 수 없다 */
function armyDist(starts, B, o = {}) {
  const d = {}, q = [];
  starts.forEach(s0 => { if (d[s0] == null) { d[s0] = 0; q.push(s0); } });
  for (let i = 0; i < q.length; i++) {
    const id = q[i];
    if (d[id] > 0 && o.stopAt && o.stopAt(id)) continue;
    if (o.max != null && d[id] >= o.max) continue;
    for (const n of mapNbrs(id)) {
      if (d[n] != null) continue;
      if (MX.S[n] && !o.anySea && !(unitsAt(n, B) > 0)) continue;
      if (MX.R[n] && !centralR(n)) continue;
      if (o.skip && o.skip(n)) continue;
      d[n] = d[id] + 1; q.push(n);
    }
  }
  return d;
}
const ownRegions = B => [...new Set(bAll().filter(({ p, st }) => st.own === B && centralR(p.r)).map(({ p }) => p.r))];
/* 최대 군대 허용량 (1인&봇 규칙서 5쪽): 수도와 봇 도시로 끊김 없이 지상 연결되면 무제한, 아니면 군사 허용량 + 3 */
function botMac(x, rid) {
  const B = natRealm(x.actor), capR = capRegion(B);
  const cityR = new Set(bAll().filter(({ p, st }) => st.own === B && st.size && !st.occ && centralR(p.r)).map(({ p }) => p.r));
  const comp = new Set(), q = capR && cityR.has(capR) ? [capR] : [];
  q.forEach(r => comp.add(r));
  for (let i = 0; i < q.length; i++) (MX.R[q[i]].land || []).forEach(n => { if (cityR.has(n) && !comp.has(n)) { comp.add(n); q.push(n); } });
  const linked = comp.has(rid) || (MX.R[rid].land || []).some(n => comp.has(n));
  const mc = mapCapCalc({ kind: "land", target: rid, ownerKey: "bot:" + x.actor }).total, lane = !linked && typeof laneLinked === "function" && laneLinked(x, rid);
  return { linked, mc, lane, mac: linked ? Infinity : lane ? Math.max(9, mc + 3) : mc + 3, txt: linked ? "최대 군대 허용량 무제한(수도와 지상 연결 — 추정)" : lane ? `최대 군대 허용량 ${Math.max(9, mc + 3)}(군사 허용량 ${mc} + 3, 봇 함선으로 해상 수송로가 이어져 최소 9)` : `최대 군대 허용량 ${mc + 3}(군사 허용량 ${mc} + 3, 해상 수송로로 이어지면 최소 9)` };
}
/* 군대를 옮긴다: 지도에 있으면 가장 큰 무리를, 없으면 봇 매트의 군대를 */
function moveArmy(B, to) {
  const a = botArmy(B); if (!a.n || !MX.R[to]) return 0;
  if (a.r !== to) setBotArmy(B, { r: to });
  return a.n;
}
const rTax = rid => (MX.R[rid] ? MX.R[rid].provs : []).reduce((a, p) => a + (PV[p.en] ? provTaxNow(p.en) : 0), 0);
const rName = rid => MX.R[rid] ? MX.R[rid].ko : rid;
const koCmp = (a, b) => rName(a).localeCompare(rName(b), "ko");
/* 배치 판단 결과: 1순위 지역과 후보, 보드 반영 단추 */
const armyFp = B => JSON.stringify(botArmy(B));
function placeResult(x, list, how, opt = {}) {
  const B = natRealm(x.actor), dk = typeof F === "function" && F() ? `${topFrame().chart}.${F().node}` : "";
  /* 이 단계를 처음 볼 때의 봇 군대 위치 — 넘길 때 그사이 직접 옮겼으면 자동으로 옮기지 않는다 */
  if (dk && !F().result) { const f = F().flags; f.placeFp = f.placeFp || {}; if (!(dk in f.placeFp)) f.placeFp[dk] = armyFp(B); }
  /* v77: 판단 결과 대신 다른 지역을 바로 고를 수 있게 — 고른 곳으로 넘길 때 옮긴다 */
  const a = botArmy(B), P = placeOpts(list, a);
  const sel = dk ? pkSel(dk, P.flat) : (list[0] ? list[0].r : "__stay");
  const pick = { label: "군대를 놓을 지역 (판단과 다르면 여기서 고르세요)", list: P.flat };
  if (!list.length) return { why: `${opt.none || "보드 상태로는 조건에 맞는 지역이 없습니다."}${sel !== "__stay" ? ` 고른 곳: ${rName(sel)}.` : ""}`, pick, groups: P.groups, act: a.n && sel !== "__stay" ? { k: `place:${sel}`, label: `보드에 반영: 봇 군대(유닛 ${a.n}개)를 ${rName(sel)}에 놓기` } : null };
  const top = list[0], to = sel === "__stay" ? "" : sel, mac = to ? botMac(x, to) : null, n = a.n;
  const chosen = to && to !== top.r ? ` · 고른 곳: ${rName(to)}(판단과 다름)` : sel === "__stay" ? " · 고른 곳: 옮기지 않음" : "";
  const why = `${how}: ${list.slice(0, 4).map((c, i) => `${i + 1}. ${rName(c.r)}${c.why ? `(${c.why})` : ""}`).join(" · ")}${list.length > 4 ? ` 외 ${list.length - 4}곳` : ""}. → ${rName(top.r)}${chosen}${mac ? ` · ${mac.txt}${n && mac.mac < n ? ` — 봇 군대의 유닛 ${n}개 중 ${n - mac.mac}개는 눕힘` : ""}` : ""}.${opt.note ? " " + opt.note : ""}`;
  return { why, pick, groups: P.groups, act: n && to ? { k: `place:${to}`, label: `보드에 반영: 봇 군대(유닛 ${n}개)를 ${rName(to)}에 놓기` } : null };
}
/* 고를 수 있는 지역: 판단 후보(우선순위 순) → 그 밖의 중앙 지도 지역(가나다순) → 옮기지 않음 */
function placeOpts(list, a) {
  const seen = new Set(list.map(c => c.r));
  const cand = list.map((c, i) => ({ v: c.r, label: `${i + 1}. ${rName(c.r)}${c.why ? ` · ${c.why}` : ""}` }));
  const other = Object.values(MX.R).filter(r => centralR(r.id) && !seen.has(r.id)).sort((p, q) => p.ko.localeCompare(q.ko, "ko")).map(r => ({ v: r.id, label: `${r.ko}${r.id === a.r ? " (지금 위치)" : ""}` }));
  const stay = [{ v: "__stay", label: a.r ? `옮기지 않음 (지금 ${rName(a.r)})` : "놓지 않음 (봇 매트에 그대로)" }];
  return { flat: [...cand, ...stay, ...other], groups: [["판단 결과 (우선순위 순)", cand], ["그대로 두기", stay], ["다른 지역", other]] };
}
/* 넘길 때 옮길 곳: 고른 곳, 고르지 않았으면 판단 1순위 */
function placeTarget(dk, x) {
  const j = BJ[dk] && BJ[dk](x); if (!j || !j.pick) return "";
  const v = pkSel(dk, j.pick.list); return v && v !== "__stay" ? v : "";
}
Object.assign(BJ, {
  /* 군사 행동: 지도에 군대가 없을 때 — 적과 가장 가까운 자신의 지역 (적이 있는 지역 우선, 그다음은 전력이 가장 높은 적에 가장 가까운 곳) */
  "military.placeNear": x => {
    const B = natRealm(x.actor), E = foesOf(x); if (!E.length) return { why: "적을 모릅니다. 대상 NPR이나 전쟁 상대를 먼저 정하세요.", npr: "tgt" };
    const str = R => isPRRealm(R) ? landUnits(R, true) : nprStrength(R), strongest = E.slice().sort((a, b) => str(b) - str(a))[0];
    const foeR = R => Object.values(MX.R).filter(r => centralR(r.id) && (unitsAt(r.id, R) > 0 || r.provs.some(p => PV[p.en] && ownedBy(R, provState(p.en))))).map(r => r.id);
    let d = armyDist(foeR(strongest), B); if (!ownRegions(B).some(r => d[r] != null)) d = armyDist(foeR(strongest), B, { anySea: true });
    const L = ownRegions(B).map(r => ({ r, here: enemyReg(r, E, B), d: d[r] == null ? 99 : d[r] }))
      .sort((a, b) => (b.here - a.here) || (a.d - b.d) || (rTax(b.r) - rTax(a.r)) || koCmp(a.r, b.r))
      .map(c => ({ r: c.r, why: c.here ? "적이 있음" : `${realmKo(strongest)}까지 ${c.d === 99 ? "연결 없음" : c.d + "칸"}` }));
    return placeResult(x, L, `적과 가까운 봇 지역 (가장 강한 적: ${realmKo(strongest)})`, { note: "동률이면 조세 가치가 높은 지역을 앞에 두었습니다." });
  },
  "military.macChk": x => { const B = natRealm(x.actor), st = armyStacks(B).sort((a, b) => b.n - a.n)[0]; if (!st) return null; const m = botMac(x, st.r); return { why: `${rName(st.r)}의 봇 군대(유닛 ${st.n}개) · ${m.txt}${m.mac < st.n ? ` → 유닛 ${st.n - m.mac}개는 눕혀 전투에 참여하지 않습니다` : ""}.` }; },
  /* 군대를 범위 안(2칸)의 적 지역까지 — 자신의 군대 이하 규모의 적군 중 가장 큰 적군이 있는 곳 우선, 그다음 영유권이 있는 곳 */
  "military.move": x => {
    /* v77: 옮겨 갈 곳은 ‘적 지역’ — 적(전쟁 중인 국가·종속국·활성 동맹)의 유닛이나 지방이 있는 지역. 반군만 있는 지역은 적대 지역이지만 적 지역이 아니다(규칙서 4쪽 용어).
       적군 규모 = 적 플레이어 국가의 지도 유닛 + 적 NPR이 그 지역을 지킬 병력(그 지역의 NPR 군사 허용량, 규칙서 36쪽) */
    const B = natRealm(x.actor), E = foesOf(x), a0 = botArmy(B); if (!a0.r) return { why: "보드 상태의 지도에 봇 군대가 없습니다." };
    const a = a0.n, hostile = id => MX.R[id] ? hostileReg(id, E, B) : hostileUnitsIn(id, E) > 0;
    const neutralClaim = id => MX.R[id] && !hostile(id) && claimAt(id, B) === "claim";
    const d = armyDist([a0.r], B, { max: 2, stopAt: hostile, skip: neutralClaim });
    const reach = Object.keys(d).filter(id => d[id] >= 1 && MX.R[id]);
    const L = reach.filter(id => enemyReg(id, E, B)).map(r => { const f = enemyForce(r, E, B); return { r, f, en: f.n, ok: f.n <= a, cl: claimAt(r, B) === "claim" }; })
      .sort((p, q) => ((q.ok && q.en > 0) - (p.ok && p.en > 0)) || (q.ok ? q.en : -1) - (p.ok ? p.en : -1) || (q.cl - p.cl) || koCmp(p.r, q.r))
      .map(c => ({ r: c.r, why: [c.en ? `적군 ${c.en}${forceTxt(c.f)}${c.ok ? "" : " — 봇보다 큼"}` : "적 지방", c.f.reb ? `반군 ${c.f.reb}도 있음` : "", c.cl ? "영유권" : "", `${d[c.r]}칸`].filter(Boolean).join(" · ") }));
    const rebOnly = reach.filter(id => hostile(id) && !enemyReg(id, E, B));
    const rebTxt = rebOnly.length ? ` 반군만 있는 ${eun(bList(rebOnly.map(rName), 3))} 적대 지역이지만 적 지역이 아니라 옮겨 갈 곳에서 뺐습니다(규칙서 4쪽: 적 = 전쟁 중인 국가와 그 유닛).` : "";
    return placeResult(x, L, `${rName(a0.r)}의 봇 군대(유닛 ${a}개)에서 2칸 안의 적 지역`, { none: `2칸 안에 갈 수 있는 적 지역이 없습니다(봇 함선이 없는 해상 구역은 건너지 않음).${rebTxt}`, note: `봇의 영유권이 있는 중립 지역은 지나가지 않았습니다. 중립 지역에 들어갈 때마다 그 지역의 봇 영향력 1개를 제거합니다(1인&봇 규칙서 5쪽).${rebTxt}` });
  },

  /* 적에게서 가장 가까운 비적대 지역으로 4칸까지 */
  "military.retreat": x => {
    const B = natRealm(x.actor), E = foesOf(x), st = armyStacks(B).sort((a, b) => b.n - a.n)[0]; if (!st) return { why: "보드 상태의 지도에 봇 군대가 없습니다." };
    const hostile = id => MX.R[id] ? hostileReg(id, E, B) : hostileUnitsIn(id, E) > 0;
    const reach = armyDist([st.r], B, { max: 4, skip: hostile });
    const foeR = Object.values(MX.R).filter(r => centralR(r.id) && enemyReg(r.id, E, B)).map(r => r.id), dE = armyDist(foeR, B, { anySea: true });
    const L = Object.keys(reach).filter(id => MX.R[id] && !hostile(id)).map(r => ({ r, d: dE[r] == null ? 99 : dE[r] })).sort((p, q) => (p.d - q.d) || koCmp(p.r, q.r)).map(c => ({ r: c.r, why: `적까지 ${c.d === 99 ? "?" : c.d}칸 · 이동 ${reach[c.r]}칸` }));
    return placeResult(x, L, "4칸 안의 비적대 지역 중 적과 가까운 순");
  },
  /* 방어 행동 */
  "defend.mac": x => { const iv = invaders(x); if (!iv.length) return null; const ok = iv.filter(t => botMac(x, t.r).mac >= t.n);
    return { v: ok.length > 0, why: iv.map(t => `${rName(t.r)} 침략군 ${t.n} · ${botMac(x, t.r).txt}`).join(" / ") }; },
  "defend.placeBig": x => { const iv = invaders(x), E = foesOf(x), pr = r => E.some(R => isPRRealm(R) && unitsAt(r, R) > 0) ? 1 : 0, ok = iv.filter(t => botMac(x, t.r).mac >= t.n);
    const L = (ok.length ? ok : iv).sort((a, b) => (pr(b.r) - pr(a.r)) || (b.n - a.n) || koCmp(a.r, b.r)).map(t => ({ r: t.r, why: `침략군 ${t.n}${pr(t.r) ? " · 플레이어 국가 적군" : ""}` }));
    return placeResult(x, L, "침략군이 큰 순(플레이어 국가 적군 우선, 최대 군대 허용량이 되는 곳)", { note: "방어 행동에서는 자기 영토 안으로 순간 이동할 수 있습니다." }); },
  "defend.placeSmall": x => { const iv = invaders(x), E = foesOf(x), pr = r => E.some(R => isPRRealm(R) && unitsAt(r, R) > 0) ? 1 : 0;
    const L = iv.sort((a, b) => (pr(b.r) - pr(a.r)) || (a.n - b.n) || koCmp(a.r, b.r)).map(t => ({ r: t.r, why: `침략군 ${t.n}${pr(t.r) ? " · 플레이어 국가 적군" : ""}` }));
    return placeResult(x, L, "침략군이 작은 순(플레이어 국가 적군 우선)"); },
  "defend.noBattleArea": x => { const B = natRealm(x.actor), E = foesOf(x), L = ownRegions(B).filter(r => !hostileUnitsIn(r, E)); return { v: L.length > 0, why: L.length ? `적대 유닛이 없는 봇 지역: ${bList(L.map(rName))}` : "봇 지역마다 적대 유닛이 있습니다." }; },
  "defend.placeSafe": x => { const B = natRealm(x.actor), E = foesOf(x), cap = capRegion(B);
    const occT = r => taxOf(occOf(B).filter(({ p }) => p.r === r));
    const L = ownRegions(B).filter(r => !hostileUnitsIn(r, E)).sort((a, b) => ((occT(b) > 0) - (occT(a) > 0)) || (occT(b) > 0 && occT(a) > 0 ? rTax(b) - rTax(a) : 0) || ((b === cap) - (a === cap)) || (rTax(b) - rTax(a)) || koCmp(a, b))
      .map(r => ({ r, why: occT(r) ? `점령된 봇 지방 ${occT(r)}` : r === cap ? "수도 지역" : `조세 가치 ${rTax(r)}` }));
    return placeResult(x, L, "적대 유닛이 없는 봇 지역(점령된 자기 지방이 있는 곳 → 수도 지역 → 조세 가치 높은 곳)"); },
  "defend.enemyArea": x => { const L = BJ_ENEMY_AREA(x); return { v: L.length > 0, why: L.length ? `전투 없이 들어갈 수 있는 적 지방 지역: ${bList(L.map(c => rName(c.r)))}` : "인접했거나 해상 수송로로 이어진 적 지역 중 적대 유닛이 없는 곳이 없습니다." }; },
  "defend.placeEnemy": x => placeResult(x, BJ_ENEMY_AREA(x), "조세 가치가 가장 높은 적 지방이 있는 지역 순")
});
function BJ_ENEMY_AREA(x) {
  const B = natRealm(x.actor), E = foesOf(x), mine = ownRegions(B);
  const adjLand = r => mine.some(m => (MX.R[m].land || []).includes(r));
  const seaLink = r => mine.some(m => (seaOnlyNbrs(m)[r] || []).some(sz => unitsAt(sz, B) > 0));
  return Object.values(MX.R).filter(r => centralR(r.id) && (mine.includes(r.id) || adjLand(r.id) || seaLink(r.id)) && enemyProvsIn(r.id, E, B).length && !hostileUnitsIn(r.id, E))
    .map(r => ({ r: r.id, t: Math.max(...enemyProvsIn(r.id, E, B).map(en => provTaxNow(en))), sea: !adjLand(r.id) && !mine.includes(r.id) }))
    .sort((a, b) => (b.t - a.t) || koCmp(a.r, b.r)).map(c => ({ r: c.r, why: `적 지방 조세 가치 ${c.t}${c.sea ? " · 해상 수송로" : ""}` }));
}

/* ---------- 봇 인력 (규칙서 9.3·5페이즈 A2, 1인&봇 규칙서 4·5쪽) ----------
   봇의 인력은 가용 인력이거나 군대에 배치된 인력 둘 중 하나이고, 소진된 인력이 없다(사상자는 가용 인력으로).
   m 수치 = 도시 트랙에서 드러난 가장 높은 인력 숫자(소규모 n번째 칸 → ⌈n/2⌉, 대규모 n번째 칸 → n) + 황제면 제국 권위, 최소 3, 최대 20.
   점령당한 자기 도시는 도시 트랙 칸을 큐브로 덮으므로 빼고, 남의 지방을 점령해 놓은 도시는 공급처에서 가져오므로 세지 않는다.
   m 수치는 5페이즈(정리) A2에만 바뀐다 → bx().mp[국가]에 기록하고, 가용 인력 = m 수치 − 군대(지도의 지상 유닛 + 봇 매트의 군대). */
const RECRUIT_NODES = { "defend.recDo": 1, "military.recDo": 1, "military.dow": 1, "dowj.rec": 1 };
const botLandUnits = R => { const a = botArmy(R); return a.r ? a.n : 0; };
const botArmyUnits = R => botArmy(R).n;
function mpCalc(nation) {
  const g = gHre(), R = natRealm(nation); let sm = 0, lg = 0, occ = 0;
  bAll().forEach(({ st }) => { if (st.own !== R || !st.size) return; if (st.occ) { occ++; return; } if (st.size === 2) lg++; else sm++; });
  const far = bx().farC[R] || [0, 0]; sm += far[0] || 0; lg += far[1] || 0;
  if (lg > 8) { sm += 2 * (lg - 8); lg = 8; }
  const emp = !g.inactiveHRE && g.emperor === nation ? (g.IA || 0) : 0, adj = bx().mpAdj[R] || 0;
  const raw = Math.ceil(sm / 2) + lg + emp + adj;
  const fp = farPlaced(R);
  return { sm, lg, occ, far: [(far[0] || 0) + fp[0], (far[1] || 0) + fp[1]], emp, adj, raw, m: Math.max(3, Math.min(20, raw)) };
}
const mpTracked = nation => !!(state.game && mapToolsOn && state.game.board && state.game.board.mp && state.game.board.mp[natRealm(nation)] != null);
/* m 수치가 아직 없는 봇(v44 전에 시작한 게임 등)은 보드 상태로 계산해 기록을 시작한다 */
function mpEnsure() {
  const g = state.game; if (!g || !bHasData()) return;
  let ch = false;
  g.botPlayers.forEach(b => {
    const R = natRealm(b.nation); if (bx().mp[R] != null) return;
    if (bx().farC[R] == null && typeof scSetupOf === "function") { const s = scSetupOf(g); const r = s && scRoleRows(g, s).find(o => o.key === "bot:" + b.nation); if (r && r.row && r.row.far) bx().farC[R] = farUnplaced(R, r.row.far); }
    bx().mp[R] = mpCalc(b.nation).m; ch = true;
  });
  if (ch) mapSave();
}
/* 봇 카드: 가용 인력 = m 수치 − 군대, m 수치·군대를 바로 고칠 수 있게 */
function botMpBarHTML(nation) {
  if (!mpTracked(nation)) return "";
  const R = natRealm(nation), m = mpTotal(nation), map = botLandUnits(R), mat = matArmy(R), army = map + mat, a = Math.max(0, m - army), nx = mpCalc(nation).m, where = botArmy(R).r;
  const st = (k, v, lo, hi, lbl) => `<span class="ctr-c"><span class="ctr-l">${lbl}</span><button type="button" aria-label="${lbl} 줄이기" data-mpn="${esc(nation)}" data-mpk="${k}" data-v="-1"${v <= lo ? " disabled" : ""}>−</button><b class="mono">${v}</b><button type="button" aria-label="${lbl} 늘리기" data-mpn="${esc(nation)}" data-mpk="${k}" data-v="1"${v >= hi ? " disabled" : ""}>+</button></span>`;
  return `<div class="mpbar"><div class="mpbar-h"><span class="ctr-l">가용 인력</span><b class="mono num">${a}</b><span class="small muted">= m 수치 ${m} − 군대 ${army}${army ? ` (${where ? `지도 ${esc(rName(where))}` : "봇 매트"})` : ""}</span>${army > m ? `<span class="small warnline">군대가 m 수치보다 ${army - m} 많음</span>` : ""}</div>
    <div class="mpbar-c">${st("m", m, 3, 20, "m 수치")}${st("army", army, 0, 60, "군대")}<span class="ctr-c mp-where"><span class="ctr-l">위치</span>${botArmyWhereHTML(R)}</span>${nx !== m ? `<span class="small muted">보드 기준 다음 5페이즈 m 수치 ${nx}</span>` : ""}</div></div>`;
}
function botMpClick(nation, k, v) {
  const R = natRealm(nation);
  if (k === "m") bx().mp[R] = Math.max(3, Math.min(20, mpTotal(nation) + v));
  else if (v > 0) addToArmy(R, v); else takeFromArmy(R, -v, false);
  mapSave();
}
const mpTotal = nation => { const v = bx().mp[natRealm(nation)]; return v != null ? v : mpCalc(nation).m; };
const mpAvail = nation => Math.max(0, mpTotal(nation) - botArmyUnits(natRealm(nation)));
function recruitN(x) { const base = unitsFor(x.p ? x.p.difficulty : "Normal"); return x.actor && bHasData() && mpTracked(x.actor) ? Math.min(base, mpAvail(x.actor)) : base; }
/* 군대에 더하기: 지도에 군대가 있으면 그 무리에, 없으면 봇 매트의 군대 공간에 */
function addToArmy(R, n) { setBotArmy(R, { n: botArmy(R).n + n }); }
/* 군대에서 빼기: 봇 매트 먼저(5페이즈 감소) 또는 지도의 무리 먼저(사상자) */
function takeFromArmy(R, n) {
  const a = botArmy(R), t = Math.max(0, Math.min(n, a.n));
  if (t) setBotArmy(R, { n: a.n - t });
  return t;
}
/* 5페이즈 A2: m 수치 갱신. 줄었는데 군대가 더 크면(가용 인력으로 못 메우면) 군대에서 공급처로 */
function mpUpdate(nation) {
  const R = natRealm(nation), m = mpCalc(nation).m, army = botArmyUnits(R);
  bx().mp[R] = m;
  if (army > m) takeFromArmy(R, army - m, true);
  mapSave();
}
const mpTxt = nation => { const c = mpCalc(nation); return `소규모 ${c.sm}·대규모 ${c.lg}${c.far[0] || c.far[1] ? `(먼 대륙 소 ${c.far[0] || 0}·대 ${c.far[1] || 0} 포함)` : ""}${c.occ ? ` · 점령당한 자기 도시 ${c.occ}곳 제외` : ""}${c.emp ? ` · 황제 +${c.emp}` : ""}${c.adj ? ` · 보정 ${c.adj > 0 ? "+" : ""}${c.adj}` : ""} → ${c.m}${c.raw !== c.m ? `(계산 ${c.raw}, 최소 3·최대 20)` : ""}`; };
/* 보드 상태 패널: 봇 인력 */
function botMatHTML() {
  const bots = state.game.botPlayers;
  if (!bots.length) return "";
  const row = b => {
    const R = natRealm(b.nation), tr = mpTracked(b.nation), m = mpTotal(b.nation), army = botArmyUnits(R), map = botLandUnits(R), c = mpCalc(b.nation), far = bx().farC[R] || [0, 0];
    return bxRowHTML(esc(natName(b) + "봇"), bxCell("m 수치", bxStep("data-rmp", b.nation, R, m, 20)) + bxCell("군대 유닛", bxStep("data-rmat", R, R, army, 60)) + bxCell("군대 위치", botArmyWhereHTML(R)) + `<span class="small">가용 <b>${Math.max(0, m - army)}</b>${army > m ? ` <span class="warnline">군대가 m 수치보다 ${army - m} 많음</span>` : ""}</span>`)
      + `<p class="small muted">보드 기준(다음 5페이즈에 바뀔 값): ${esc(mpTxt(b.nation))}${!tr ? " — 아직 기록 전이라 이 값을 씁니다" : c.m !== m ? ` · 지금 기록 ${m}` : ""}${!tr || c.m !== m ? ` <button type="button" class="btn sm" data-rmpfix="${esc(b.nation)}">m 수치를 ${c.m}(으)로 기록</button>` : ""}</p>`
      + bxRowHTML("", bxCell("위치 미정 먼 대륙 소도시", bxStep("data-rfar", "0", R, far[0] || 0, 40)) + bxCell("대도시", bxStep("data-rfar", "1", R, far[1] || 0, 8)) + bxCell("m 보정", bxStep("data-rmpadj", R, R, bx().mpAdj[R] || 0, 10)))
      + (() => { const k = farPlaced(R); return k[0] || k[1] ? `<p class="small muted">지도에 놓은 먼 대륙 도시: 소 ${k[0]} · 대 ${k[1]} (위 칸과 따로 셈 — 같은 도시를 지도에 놓았으면 위 칸을 줄이세요)</p>` : ""; })();
  };
  return `<div class="bx"><b class="small">봇 인력 (가용 = m 수치 − 군대)</b>${bots.map(row).join("")}
    <p class="small muted">봇의 인력은 가용 인력이거나 군대에 배치된 인력뿐이고 소진된 인력이 없습니다(1인&amp;봇 규칙서 4쪽) — 사상자는 지도에서 빼면 가용 인력으로 돌아갑니다. m 수치는 도시 트랙(소규모 n칸째 ⌈n/2⌉, 대규모 n칸째 n) + 황제의 제국 권위, 최소 3·최대 20이고, 라운드 종료 5페이즈 단계를 넘길 때 보드 기준 값으로 바뀝니다. 점령당한 자기 도시는 빼고, 남의 지방을 점령한 도시는 세지 않습니다(규칙서 28쪽). 먼 대륙 도시는 지도의 먼 지방·영토에 놓은 것과 ‘위치 미정’ 칸을 더해 셉니다. ‘+1 인력’ 토큰 같은 보정은 여기서 넣으세요.</p></div>`;
}
/* 판단: 징병·인력·사상자·5페이즈 */
Object.assign(BJ, {
  "defend.recDo": x => recruitJudge(x), "military.recDo": x => recruitJudge(x), "dowj.rec": x => recruitJudge(x),
  "military.dow": x => x.p.availableManpower ? recruitJudge(x, true) : null,
  "defend.recMp": x => mpLeftJudge(x), "military.recMp": x => mpLeftJudge(x), "military.dowMp": x => mpLeftJudge(x), "dowj.mp2": x => mpLeftJudge(x),
  "dowj.mp": x => mpLeftJudge(x, true),
  "land.round": x => casJudge(x), "land.npr": x => casJudge(x),
  "land.nprLose": x => wipeJudge(x), "land.humanWin": x => wipeJudge(x),
  "land.anyBot": x => leftJudge(x), "land.left": x => leftJudge(x),
  "round.p5": () => ({ why: state.game.botPlayers.map(b => `${natName(b)}봇 ${mpTotal(b.nation)} → ${mpCalc(b.nation).m} (${mpTxt(b.nation)})`).join(" / ") + ". 이 단계를 넘기면 보드 상태의 봇 m 수치를 이 값으로 바꾸고, 군대가 새 m 수치보다 크면 넘는 유닛을 봇 매트에서부터 공급처로 돌립니다." })
});
function recruitJudge(x, dow) {
  const B = natRealm(x.actor); if (!mpTracked(x.actor)) return { why: "봇 인력이 아직 보드 상태에 기록되지 않았습니다(보드 상태 패널의 봇 인력에서 넣으세요)." };
  const base = unitsFor(x.p.difficulty), a = mpAvail(x.actor), n = Math.min(base, a);
  return { why: `가용 인력 ${a}(m 수치 ${mpTotal(x.actor)} − 군대 ${botArmyUnits(B)}) · 난이도 징병 수 ${base} → 유닛 ${n}개 징병${n < base ? "(남은 인력만큼만, 봇 파워는 그대로 지불 — 1인&봇 규칙서 5쪽)" : ""}. 봇은 늘 봇 매트의 군대 공간에 징병하므로(4쪽), 이 단계를 넘기면 보드 상태의 봇 군대(${armyStacks(B).length ? "군대 미니어처가 지도에 있는 군대" : "봇 매트의 군대"})에 더합니다.` };
}
function mpLeftJudge(x, before) { if (!mpTracked(x.actor)) return null; const a = mpAvail(x.actor); return { v: a > 0, why: `${before ? "" : "징병한 뒤 "}가용 인력 ${a} (m 수치 ${mpTotal(x.actor)} − 군대 ${botArmyUnits(natRealm(x.actor))})` }; }
function casJudge(x) {
  const B = natRealm(x.actor), a = armySize(B), n = Math.min(a, (F() && F().flags.casN) || 0);
  return { why: `봇 군대(유닛 ${a}개). 전투로 잃은 봇 유닛 수를 넣고 반영하면 지도에서 빼고 가용 인력으로 돌립니다(봇은 소진된 인력이 없음).`, cas: { n, max: a },
    act: n ? { k: `cas:${n}`, label: `보드에 반영: 봇 유닛 ${n}개 사상 (군대 ${a} → ${a - n})` } : null };
}
function leftJudge(x) { const B = natRealm(x.actor), a = armySize(B), done = F() && F().flags.casApplied; return { v: done ? a > 0 : undefined, why: `보드 상태의 봇 군대(유닛 ${a}개)${done ? " — 이번 전투 사상자를 반영한 값" : " — 사상자를 반영하지 않아 판단하지 않습니다"}` }; }
function wipeJudge(x) { const B = natRealm(x.actor), n = botLandUnits(B); return n ? { why: `지도에 남은 봇 유닛 ${n}개.`, act: { k: `cas:${n}`, label: `보드에 반영: 지도의 봇 군대 제거 (유닛 ${n}개 → 가용 인력)` } } : null; }

/* ---------- 핵심 토큰 (규칙서 7.6, 1인&봇 규칙서 4·11·14쪽) ----------
   핵심 토큰을 놓으려면 그 지역의 지방을 모두 소유해야 하고(점령당한 지방은 소유가 아님), 지역의 지방이 모두 이미 그 국가의 핵심 지방이면 놓을 수 없다.
   핵심 지방 = 방패의 깃발(1444 면의 인쇄 자료) — 다른 국가의 핵심 토큰이 있으면 그것이 우선. DNPR 토큰은 앱이 모른다.
   봇은 영유권 토큰 7–8의 뒷면만 핵심 토큰으로 쓰므로 핵심 토큰은 최대 2개. 놓을 때 그 지역의 다른 핵심 토큰과 다른 봇의 영유권을 치운다(봇 자신의 영유권은 핵심 토큰이 대신함). */
const CORE_NODES = { "diplomacy.coreDo": 1, "unrest.place": 1, "unrest.move": 1, "peace.claims": 1 };
const botRealmSet = () => new Set(((state.game && state.game.botPlayers) || []).map(b => natRealm(b.nation)));
const coreRegs = B => Object.keys(bx().cl).filter(rid => claimAt(rid, B) === "core");
const regTaxNow = rid => MX.R[rid].provs.reduce((a, p) => a + (PV[p.en] ? provTaxNow(p.en, provState(p.en)) : 0), 0);
const regKo = rid => MX.R[rid] ? MX.R[rid].ko : rid;
const byRegTax = (a, b) => (regTaxNow(b) - regTaxNow(a)) || regKo(a).localeCompare(regKo(b), "ko");
function coreWhyNot(rid, B) {
  const r = MX.R[rid]; if (!r || r.a !== "Central") return "먼 대륙";
  const ps = r.provs.filter(p => PV[p.en]); if (!ps.length || ps.length < r.provs.length) return "지방 자료 없음";
  if (!ps.every(p => { const st = provState(p.en); return st.own === B && !st.occ; })) return "모든 지방을 소유하지 않음";
  if (claimAt(rid, B) === "core") return "이미 봇의 핵심 토큰";
  if (ps.every(p => isCoreOf(p.en, B))) return "지방이 모두 이미 봇의 핵심 지방";
  return "";
}
const coreCands = (B, only) => Object.keys(MX.R).filter(rid => (!only || only.has(rid)) && !coreWhyNot(rid, B)).sort(byRegTax);
function placeCore(rid, B) {
  const bots = botRealmSet();
  Object.entries(bx().cl[rid] || {}).forEach(([R, v]) => { if (R !== B && (v === "core" || bots.has(R))) setClaim(rid, R, ""); });
  coreTokenPlaced(rid, B);
  setClaim(rid, B, "core");
}
const coreTxt = B => { const c = coreRegs(B); return `봇 핵심 토큰 ${c.length}/2${c.length ? `(${c.map(r => `${regKo(r)} ${regTaxNow(r)}`).join(", ")})` : ""}`; };
const regListTxt = L => bList(L.map(r => `${regKo(r)}(조세 ${regTaxNow(r)})`), 6);
/* 합병으로 새로 얻은 지방이 있는 지역 (기억해 둔 게 없으면 null = 모든 지역) */
function annexRegions() { const L = F() && F().flags.annexProvs; return L && L.length ? new Set(L.map(en => PV[en] && PV[en].r).filter(Boolean)) : null; }
/* 고른 지역(없으면 1순위) */
const coreSel = (L) => { const s = F() && F().flags.coreSel; return s && L.includes(s) ? s : L[0]; };
const coreField = (L, lbl) => L.length ? { list: L, sel: coreSel(L), label: lbl } : null;
function moveFromTo(B) { const cur = coreRegs(B).sort(byRegTax), lo = cur[cur.length - 1], top = cur.length ? regTaxNow(cur[0]) : -1; const L = coreCands(B).filter(r => cur.every(c => regTaxNow(r) > regTaxNow(c))); return { cur, lo, L, top }; }
/* 이번 평화 처리로 모든 지방을 소유하게 된 지역의 봇 영유권 */
const fullClaims = B => Object.keys(bx().cl).filter(rid => claimAt(rid, B) === "claim" && MX.R[rid] && MX.R[rid].a === "Central" && MX.R[rid].provs.every(p => PV[p.en] && provState(p.en).own === B && !provState(p.en).occ)).sort(byRegTax);
function coreOnStep(dk, x) {
  const f = F().flags, B = natRealm(x.actor);
  if (dk === "diplomacy.coreDo") { const L = coreCands(B, annexRegions()), r = coreSel(L); if (r) placeCore(r, B); }
  else if (dk === "unrest.place") { const L = coreCands(B), r = coreSel(L); if (r && coreRegs(B).length < 2) placeCore(r, B); }
  else if (dk === "unrest.move") { const m = moveFromTo(B), r = coreSel(m.L); if (r && m.lo) { setClaim(m.lo, B, ""); placeCore(r, B); } }
  else if (dk === "peace.claims") {
    const L = fullClaims(B); let bp = x.p.bpLeft, n = 0;
    L.forEach(rid => {
      setClaim(rid, B, "");
      let k = 2; MX.R[rid].provs.forEach(p => { const st = provState(p.en); if (k && st.own === B && !st.occ && st.unrest) { setProv(p.en, "unrest", 0); k--; } });
    });
    L.forEach(rid => { if (coreRegs(B).length < 2 && bp >= 1 && !coreWhyNot(rid, B)) { placeCore(rid, B); bp--; n++; } });
    f.corePlaced = n; f.claimsDone = L.length;
  }
  delete f.coreSel; mapSave();
}
Object.assign(BJ, {
  "diplomacy.core": x => { const B = natRealm(x.actor), only = annexRegions(), L = coreCands(B, only), n = coreRegs(B).length;
    return { v: n < 2 && L.length > 0, why: `${coreTxt(B)} · ${only ? "합병한 지방이 있는 지역" : "합병한 지방을 몰라 모든 지역"} 중 핵심 토큰을 놓을 수 있는 곳: ${L.length ? regListTxt(L) : `없음${only ? ` (${[...only].map(r => `${regKo(r)}: ${coreWhyNot(r, B) || "가능"}`).join(", ")})` : ""}`}` }; },
  "diplomacy.coreDo": x => { const B = natRealm(x.actor), L = coreCands(B, annexRegions()); if (!L.length) return { why: "보드 상태로는 핵심 토큰을 놓을 지역이 없습니다." };
    return { why: `${coreTxt(B)}. 이 단계를 넘기면 고른 지역에 봇 핵심 토큰을 놓고, 그 지역의 다른 핵심 토큰과 다른 봇의 영유권을 치웁니다.`, core: coreField(L, "핵심 토큰을 놓을 지역 (조세 가치 높은 순)") }; },
  "unrest.core": x => { const B = natRealm(x.actor), L = coreCands(B), n = coreRegs(B).length;
    return { v: n < 2 && L.length > 0, why: `${coreTxt(B)} · 핵심 토큰을 놓을 수 있는 지역: ${L.length ? regListTxt(L) : "없음(모든 지방을 소유했고 아직 모두 봇의 핵심 지방은 아닌 지역이 없음)"}` }; },
  "unrest.place": x => { const B = natRealm(x.actor), L = coreCands(B); if (!L.length) return { why: "보드 상태로는 핵심 토큰을 놓을 지역이 없습니다." };
    return { why: `조건을 갖춘 지역 중 조세 가치 합계가 가장 높은 곳: ${regKo(L[0])}(${regTaxNow(L[0])}). 이 단계를 넘기면 고른 지역에 봇 핵심 토큰을 놓습니다(그 지역의 다른 봇 영유권 제거).`, core: coreField(L, "핵심 토큰을 놓을 지역 (조세 가치 높은 순)") }; },
  "unrest.higher": x => { const B = natRealm(x.actor), m = moveFromTo(B); if (!m.cur.length) return null;
    return { v: m.L.length > 0, why: `${coreTxt(B)} · 핵심 토큰이 있는 지역보다 조세 가치가 높은, 조건을 갖춘 지역: ${m.L.length ? regListTxt(m.L) : "없음"}` }; },
  "unrest.move": x => { const B = natRealm(x.actor), m = moveFromTo(B); if (!m.L.length || !m.lo) return { why: "보드 상태로는 옮길 지역이 없습니다." };
    return { why: `${regKo(m.lo)}(${regTaxNow(m.lo)})의 핵심 토큰을 치우고 고른 지역에 놓습니다. 이 단계를 넘기면 보드 상태에 반영합니다.`, core: coreField(m.L, "새로 핵심 토큰을 놓을 지역") }; },
  "peace.claims": x => { const B = natRealm(x.actor), L = fullClaims(B), n = coreRegs(B).length; if (!L.length) return { why: `봇이 모든 지방을 소유한 지역에 봇 영유권이 없습니다. ${coreTxt(B)}` };
    const can = L.filter(r => !coreWhyNot(r, B)), k = Math.max(0, Math.min(can.length, 2 - n, x.p.bpLeft));
    return { why: `모든 지방을 소유한 지역의 봇 영유권: ${regListTxt(L)} → 영유권 ${L.length}개 제거(지역마다 소요 2 제거, 위신 ${2 * L.length}). ${coreTxt(B)}${k ? ` → ${can.slice(0, k).map(regKo).join(", ")}에 핵심 토큰(봇 파워 ${k})` : " → 핵심 토큰은 놓지 않음"}. 이 단계를 넘기면 보드 상태에 반영합니다.` }; },
  "peace.coreN": x => { const f = F() && F().flags; return f && f.claimsDone != null ? { why: `앞 단계에서 놓은 핵심 토큰 ${f.corePlaced || 0}개 → 봇 파워 ${f.corePlaced || 0}` } : null; }
});

/* ---------- 해상 행동: 함선 놓기 (1인&봇 규칙서 5·12쪽) ----------
   봇은 해상 구역마다 함선 토큰 1개만 놓는다(함선 수가 아니라 봇 해군이 그 바다에 있다는 표시). 보드 상태에는 그 해상 구역의 봇 함선 1로 적는다.
   적대 해상 구역 = 적(전쟁 중인 국가) 함선이 있는 곳, 또는 적 NPR 항구에 면하고 봇 함선이 없어 해군 허용량이 차단되지 않은 곳(규칙서 4쪽).
   봇에게 신대륙 탐험이 없으면 먼 대륙 해상 구역은 무시한다. */
const SHIP_NODES = { "naval.battleShip": 1, "naval.place": 1, "navalBattle.nprLose": 1, "navalBattle.hWin": 1 };
const seaKo = s => MX.S[s] ? MX.S[s].ko : s;
const bySeaKo = (a, b) => seaKo(a).localeCompare(seaKo(b), "ko");
const tpCount = s => Object.values(MX.T).filter(t => (t.sea || []).includes(s)).length;
function botPortSeas(B) { const out = new Set(); provsOf(B).forEach(({ p, st }) => { if (st.own === B && !st.occ && isPort(p)) (p.seas || []).forEach(q => { if (MX.S[q]) out.add(q); }); }); return out; }
const botShipSeas = B => Object.entries(bx().units).filter(([loc, o]) => MX.S[loc] && o[B] > 0).map(([loc]) => loc);
const seaOk = (x, s) => !!MX.S[s] && (MX.S[s].a === "Central" || !!(x.p && x.p.QFTNW));
function hostileSeaList(x) {
  const B = natRealm(x.actor), E = enemyRealms(x).list, ports = botPortSeas(B), near = new Set(ports);
  botShipSeas(B).forEach(s => { near.add(s); (MX.S[s].sea || []).forEach(n => near.add(n)); });
  const ePort = {}; bAll().forEach(({ p, st }) => { if (isPort(p) && E.includes(st.own) && !isPRRealm(st.own) && !st.occ) (p.seas || []).forEach(q => { (ePort[q] = ePort[q] || new Set()).add(st.own); }); });
  return [...near].filter(s => seaOk(x, s)).map(s => {
    const why = [...E.filter(R => unitsAt(s, R) > 0).map(R => `${realmKo(R)} 함선`), ...(ePort[s] && !unitsAt(s, B) ? [`${[...ePort[s]].map(realmKo).join("·")} 항구`] : [])];
    return { s, why, port: ports.has(s) };
  }).filter(o => o.why.length).sort((a, b) => ((b.port ? 1 : 0) - (a.port ? 1 : 0)) || bySeaKo(a.s, b.s));
}
const byTpSea = (a, b) => (tpCount(b) - tpCount(a)) || bySeaKo(a, b);
const portSeaList = x => { const B = natRealm(x.actor); return [...botPortSeas(B)].filter(s => seaOk(x, s) && !unitsAt(s, B)).sort(byTpSea); };
const freeSeaList = x => { const B = natRealm(x.actor), set = new Set(); botShipSeas(B).forEach(s => (MX.S[s].sea || []).forEach(n => { if (MX.S[n] && MX.S[n].a === "Central" && !unitsAt(n, B)) set.add(n); })); return [...set].sort(byTpSea); };
/* '그러한 해상 구역'이 어느 질문에서 왔는지: 마지막으로 지난 port/free 질문 */
const navPlaceFrom = () => { const t = ((F() && F().trail) || []).filter(s => s.chart === "naval" && (s.node === "port" || s.node === "free")); return t.length ? t[t.length - 1].node : "port"; };
const seaSel = L => { const s = F() && F().flags.seaSel; return s && L.includes(s) ? s : L[0]; };
const tpNote = s => `무역소 ${tpCount(s)}곳에 인접`;
function shipOnStep(dk, x) {
  const f = F().flags, B = natRealm(x.actor);
  if (dk === "naval.battleShip") { const L = hostileSeaList(x).map(o => o.s), s = seaSel(L); if (s) { setUnits(s, B, 1); f.navSea = s; } }
  else if (dk === "naval.place") { const L = navPlaceFrom() === "free" ? freeSeaList(x) : portSeaList(x), s = seaSel(L); if (s) { setUnits(s, B, 1); f.navSea = s; } }
  else if ((dk === "navalBattle.nprLose" || dk === "navalBattle.hWin") && f.navSea) setUnits(f.navSea, B, 0);
  delete f.seaSel; mapSave();
}
Object.assign(BJ, {
  "naval.hostile": x => { const L = hostileSeaList(x), E = enemyRealms(x);
    if (!E.list.length) return { why: E.unknownNpr ? "전쟁 중인 NPR이 누구인지 몰라 판단하지 않습니다(보드 상태에 기록되지 않음)." : "보드 상태로는 봇의 전쟁 상대가 없습니다." };
    return { v: L.length > 0, why: L.length ? `봇 항구·함선에 인접한 적대 해상 구역: ${L.map(o => `${seaKo(o.s)}(${o.why.join(", ")}${o.port ? " · 봇 항구 인접" : ""})`).join(" / ")}` : `봇 항구·함선에 인접한 해상 구역에 적 함선이나 해군 허용량이 살아 있는 적 NPR 항구가 없습니다(전쟁 상대: ${E.list.map(realmKo).join(", ")}).` }; },
  "naval.battleShip": x => { const L = hostileSeaList(x); if (!L.length) return { why: "보드 상태로는 함선을 놓을 적대 해상 구역이 없습니다." };
    return { why: "봇의 항구에 인접한 곳 우선, 그다음 가나다순. 이 단계를 넘기면 고른 해상 구역에 봇 함선을 놓고, 이어지는 해상 전투에서 지면 그 함선을 치웁니다.", sea: { label: "함선을 놓을 해상 구역", list: L.map(o => ({ s: o.s, note: o.why.join(", ") + (o.port ? " · 봇 항구 인접" : "") })), sel: seaSel(L.map(o => o.s)) } }; },
  "naval.port": x => { const L = portSeaList(x); return { v: L.length > 0, why: L.length ? `봇 함선이 없는, 봇 항구에 인접한 해상 구역: ${bList(L.map(s => `${seaKo(s)}(무역소 ${tpCount(s)})`), 8)}` : "봇 항구에 인접한 해상 구역마다 봇 함선이 있습니다." }; },
  "naval.five": x => { const n = shipsOf(natRealm(x.actor), true); return { v: n >= 5, why: `중앙 지도의 봇 함선 ${n}척(해상 구역 ${n}곳)` }; },
  "naval.free": x => { const L = freeSeaList(x); return { v: L.length > 0, why: L.length ? `봇 함선이 없고 봇 함선에 인접한 중앙 지도 해상 구역: ${bList(L.map(s => `${seaKo(s)}(무역소 ${tpCount(s)})`), 8)}` : "봇 함선에 인접한 중앙 지도 해상 구역에는 모두 봇 함선이 있습니다(또는 봇 함선이 없음)." }; },
  "naval.place": x => { const from = navPlaceFrom(), L = from === "free" ? freeSeaList(x) : portSeaList(x); if (!L.length) return { why: "보드 상태로는 함선을 놓을 해상 구역이 없습니다." };
    return { why: `${from === "free" ? "봇 함선에 인접한 빈 해상 구역" : "봇 항구에 인접한 빈 해상 구역"} 중 무역소에 가장 많이 인접한 곳 우선, 그다음 가나다순. 이 단계를 넘기면 고른 해상 구역에 봇 함선을 놓습니다.`, sea: { label: "함선을 놓을 해상 구역", list: L.map(s => ({ s, note: tpNote(s) })), sel: seaSel(L) } }; },
  "navalBattle.nprLose": x => { const s = F() && F().flags.navSea; return s ? { why: `이 단계를 넘기면 ${seaKo(s)}의 봇 함선을 보드 상태에서 치웁니다.` } : null; },
  "navalBattle.hWin": x => { const s = F() && F().flags.navSea; return s ? { why: `이 단계를 넘기면 ${seaKo(s)}의 봇 함선을 보드 상태에서 치웁니다.` } : null; }
});

/* ======================================================================
   규칙 대조로 채운 단계 (v51) — 단계를 넘기면 보드 상태에 반영하고(이전 단계·행동 취소로 함께 되돌림), 판단 칸에 계획을 보여 준다.
   영향력·동맹·왕실 결혼(외교), 영유권·군대 키우기·십자군 징병·영향력 제거(군사·교황청), 공성 조세 가치·군대 거두기(공성·평화),
   지상 전투 뒤 반군·적 유닛 정리, 휴전 영유권, 활성 동맹 되돌리기, 해상 수송로 함선, 무역소 해적.
   ====================================================================== */
const STEP_APPLY = {};
const byRegKo = (a, b) => regKo(a).localeCompare(regKo(b), "ko");
const infOk = rid => centralR(rid) && MX.R[rid].provs.some(p => PV[p.en] && !isPRRealm(provState(p.en).own));
const infRoom = rid => infOk(rid) ? Math.max(0, 5 - infTotal(rid)) : 0;
/* 대상의 지역: 수도 지역 먼저, 그다음은 봇에게 직접 이득이 되는 선택이므로 지역 조세 가치가 높은 곳부터, 동률은 지도 도구 정렬(1인&봇 규칙서 3·11쪽) */
const byTaxDesc = (a, b) => (regTaxNow(b) - regTaxNow(a)) || (typeof mapCmpId === "function" ? mapCmpId(a, b) : byRegKo(a, b));
const tgtRegs = N => { const cap = capRegion(N); return [...new Set([cap, ...regionsOfNpr(N).sort(byTaxDesc)])].filter(r => r && centralR(r)); };
function infPlan(regs, n) { const P = []; let left = n; for (const r of regs) { if (left <= 0) break; const k = Math.min(left, infRoom(r)); if (k > 0) { P.push([r, k]); left -= k; } } return P; }
const planSum = P => P.reduce((a, [, k]) => a + k, 0);
const planTxt = P => P.length ? P.map(([r, k]) => `${regKo(r)} ${k}`).join(", ") : "놓을 자리 없음";
function infApply(P, B, n) { let left = n == null ? Infinity : n; const f = F().flags; P.forEach(([r, k]) => { const t = Math.min(k, left); if (t > 0) { setInf(r, B, infAt(r, B) + t); left -= t; f.infRegs = [...new Set([...(f.infRegs || []), r])]; } }); }
/* ---------- 외교 행동: 영향력·동맹·왕실 결혼 ---------- */
function dipInfPlan(x, kind) {
  const B = natRealm(x.actor), N = dTargetNpr(x);
  if (kind === "free") {
    const done = new Set(F().flags.infRegs || []), tr = N ? tgtRegs(N) : [], near = [...nearRegions(B)].filter(r => centralR(r) && !tr.includes(r)).sort(byTaxDesc);
    const L = [...tr, ...near].filter(r => !done.has(r)), one = L.find(r => infRoom(r) >= 2);
    return one ? [[one, 2]] : infPlan(L, 2);
  }
  return N ? infPlan(tgtRegs(N), 2 + infBonus(x)) : null;
}
function infDef(x, kind) { try { if (!bHasData() || !x.actor) return null; const P = dipInfPlan(x, kind); return P ? planSum(P) : null; } catch (e) { return null; } }
const NUM_KIND = { "diplomacy.addInf": "tgt", "diplomacy.pay2": "tgt", "diplomacy.add2free": "free" };
Object.entries(NUM_KIND).forEach(([k, kind]) => {
  BJ[k] = x => { const P = dipInfPlan(x, kind), N = dTargetNpr(x); if (!P) return { why: NEED_NPR, npr: true };
    return { why: `${kind === "free" ? `이번 차례에 영향력을 놓지 않은 지역(대상의 지역 우선, 그다음 봇에게 인접한 지역 · 각각 조세 가치가 높은 곳부터)` : `${realmKo(N)}의 지역(수도 우선, 그다음 조세 가치가 높은 곳부터)`} → ${planTxt(P)}. 실제로 놓은 수를 넣고 넘기면 그만큼 이 순서로 보드 상태에 자동으로 놓습니다(따로 반영할 필요 없음).` }; };
  STEP_APPLY[k] = (x, f, B) => { const P = dipInfPlan(x, kind); if (P) infApply(P, B, f[`num_${k}`]); };
});
BJ["diplomacy.marry"] = x => { const N = dTargetNpr(x); return N ? { why: `이 단계를 넘기면 ${realmKo(N)} 수도에 봇 왕실 결혼 토큰을 놓습니다(보드 상태의 관계).` } : { why: NEED_NPR, npr: true }; };
STEP_APPLY["diplomacy.marry"] = (x, f, B) => { const N = dTargetNpr(x); if (N) setRel(N, B, "m", 1); };
BJ["diplomacy.allyInf"] = x => { const N = dTargetNpr(x); if (!N) return { why: NEED_NPR, npr: true }; const r = capRegion(N); return { why: `이 단계를 넘기면 ${realmKo(N)}에 봇 동맹 토큰을 놓고 수도 지역 ${regKo(r)}에 영향력 1을 더합니다(${infTotal(r)}/5).` }; };
STEP_APPLY["diplomacy.allyInf"] = (x, f, B) => { const N = dTargetNpr(x); if (!N) return; setRel(N, B, "a", 1); const r = capRegion(N); if (r && infRoom(r) > 0) infApply([[r, 1]], B); };
BJ["diplomacy.allyOnly"] = x => { const N = dTargetNpr(x); return N ? { why: `이 단계를 넘기면 ${realmKo(N)}에 봇 동맹 토큰을 놓습니다.` } : { why: NEED_NPR, npr: true }; };
STEP_APPLY["diplomacy.allyOnly"] = (x, f, B) => { const N = dTargetNpr(x); if (N) setRel(N, B, "a", 1); };
function covertPlan(x) {
  const B = natRealm(x.actor), N = dTargetNpr(x); if (!N) return null;
  const P = []; let left = 2;
  for (const r of tgtRegs(N)) {
    const opp = gamePRs().map(o => o.realm).filter(R => R !== B && infAt(r, R) > 0).sort((a, b) => infAt(r, b) - infAt(r, a) || realmKo(a).localeCompare(realmKo(b), "ko"));
    for (const R of opp) { const t = Math.min(left, infAt(r, R)); if (t) { P.push([r, R, t]); left -= t; } if (!left) break; }
    if (!left) break;
  }
  return P;
}
BJ["diplomacy.covert"] = x => { const P = covertPlan(x); if (!P) return { why: NEED_NPR, npr: true };
  return { why: P.length ? `대상의 지역(수도 우선)에서 바꿀 상대 영향력: ${P.map(([r, R, t]) => `${regKo(r)} ${realmKo(R)} ${t}`).join(", ")} (한 지역에 여러 상대가 있으면 많은 쪽부터). 이 단계를 넘기면 보드 상태에서 바꿉니다.` : "대상의 지역에 상대 플레이어의 영향력이 없습니다." }; };
STEP_APPLY["diplomacy.covert"] = (x, f, B) => { (covertPlan(x) || []).forEach(([r, R, t]) => { setInf(r, R, infAt(r, R) - t); setInf(r, B, infAt(r, B) + t); }); };
/* 합병: 제거할 봇 영향력 = 대상의 현재 기본 조세 수입 + 상대 플레이어 영향력 (왕실 결혼이 있으면 1 적게). 합병으로 모든 지방이 플레이어 국가 소유가 된 지역의 영향력은 공급처로(규칙서 11.1) */
BJ["diplomacy.annexN"] = x => { const f = F().flags; if (f.annexNeed == null) return null;
  return { why: `합병 대상을 정할 때 기록: 기본 조세 ${f.annexTax} + 상대 영향력 ${f.annexOpp}${f.annexM ? " − 왕실 결혼 1" : ""} = ${f.annexNeed}. 넘기면 합병한 지역(수도 지역 우선)에서 그만큼 봇 영향력을 치우고, 모든 지방이 플레이어 국가 소유가 된 지역의 영향력은 공급처로 돌립니다.` }; };
STEP_APPLY["diplomacy.annexN"] = (x, f, B) => {
  const regs = [...new Set((f.annexProvs || []).map(en => PV[en] && PV[en].r).filter(Boolean))].sort((a, b) => (b === f.annexCap) - (a === f.annexCap) || byRegKo(a, b));
  let left = f["num_diplomacy.annexN"] != null ? f["num_diplomacy.annexN"] : (f.annexNeed || 0);
  regs.forEach(r => { const t = Math.min(left, infAt(r, B)); if (t) { setInf(r, B, infAt(r, B) - t); left -= t; } });
  regs.forEach(r => { if (!infOk(r) && centralR(r)) Object.keys(bx().inf[r] || {}).forEach(R => setInf(r, R, 0)); });
  const T = f.annexT; if (T && !provsOf(T).length) delete bx().rel[T];
};
/* ---------- 영유권 (1인&봇 규칙서 4쪽: 봇은 영유권 토큰 1–6만 영유권으로 씀) ---------- */
const claimRegs = B => Object.keys(bx().cl).filter(rid => claimAt(rid, B) === "claim");
function placeClaim(rid, B) {
  if (!rid || claimAt(rid, B)) return "";
  let freed = "";
  const cur = claimRegs(B);
  if (cur.length >= 6) {
    const cap = capRegion(B), dist = cap ? mapDistFrom(cap) : {};
    const far = cur.filter(r => !centralR(r)), cen = cur.filter(r => centralR(r)).sort((a, b) => (regTaxNow(a) - regTaxNow(b)) || ((dist[b] || 0) - (dist[a] || 0)) || byRegKo(a, b));
    freed = far[0] || cen[0];
    if (freed) setClaim(freed, B, "");
  }
  setClaim(rid, B, "claim");
  return freed;
}
const claimNote = (B, rid) => { const n = claimRegs(B).length; return `봇 영유권 ${n}/6${n >= 6 && rid ? " — 모두 쓰고 있어 조세 가치 합계가 가장 낮은 중앙 지도 지역의 영유권을 가져와 씁니다" : ""}`; };
/* 대상 국가에 놓는 영유권: 봇에게 인접한 대상 지역 우선(대상의 조세 가치가 큰 곳 → 가나다), 그다음 대상의 수도 지역 */
function tgtClaimRegs(B, T) {
  const near = nearRegions(B), tax = r => provsOf(T).filter(({ p, st }) => p.r === r && st.own === T).reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0);
  const regs = [...new Set(provsOf(T).map(({ p }) => p.r))].filter(r => centralR(r) && !claimAt(r, B));
  const adj = regs.filter(r => near.has(r)).sort((a, b) => tax(b) - tax(a) || byRegKo(a, b)), cap = capRegion(T);
  return [...new Set([...adj, ...(cap && regs.includes(cap) ? [cap] : []), ...regs.sort(byRegKo)])];
}
function claimJ(x, L, what) { const B = natRealm(x.actor); if (!L.length) return { why: `보드 상태로는 ${what}에 영유권을 놓을 지역이 없습니다(이미 봇 영유권·핵심 토큰이 있거나 대상 지방을 모름).` };
  return { why: `${claimNote(B, L[0])}. 이 단계를 넘기면 고른 지역에 봇 영유권을 놓습니다.`, core: coreField(L, "영유권을 놓을 지역") }; }
const enemyT = x => flowEnemyRealm(x);
BJ["military.claim"] = x => { const T = enemyT(x); if (!T) return { why: "대상 국가를 아래에서 고르면 영유권을 놓을 지역을 판단합니다.", npr: "tgt" }; return claimJ(x, tgtClaimRegs(natRealm(x.actor), T), realmKo(T)); };
STEP_APPLY["military.claim"] = (x, f, B) => { const T = enemyT(x); if (!T) return; const L = tgtClaimRegs(B, T), r = coreSel(L); if (r) placeClaim(r, B); };
function nprClaimRegs(x) {
  const B = natRealm(x.actor), T = enemyT(x); if (!T) return [];
  const t = x.f.target, e = t && t.src != null && typeof TGT !== "undefined" ? TGT.L[t.src] : null;
  let r = "";
  if (e && e[0] === "r") r = regionByKo(String(e[1]).replace(/\s*내 국가$/, ""));
  else if (e && e[0] === "o") { const en = provByKo(String(e[1]).replace(/\s*소유국$/, "")); r = en ? PV[en].r : ""; }
  if (!r) r = capRegion(T);
  return r && !claimAt(r, B) ? [r] : [];
}
BJ["military.nprClaim"] = x => { const L = nprClaimRegs(x); return L.length ? claimJ(x, L, "") : null; };
STEP_APPLY["military.nprClaim"] = (x, f, B) => { const L = nprClaimRegs(x), r = coreSel(L); if (r) placeClaim(r, B); };
/* 십자군: 영유권 + 유닛 2 징병(가용 인력 한도) */
function crusRegsPapal(B) {
  const near = nearRegions(B), m = prRelMap(), mine = new Set(provsOf(B).map(({ p }) => p.r));
  return [...near].filter(r => centralR(r) && !claimAt(r, B) && MX.R[r].provs.filter(p => PV[p.en] && isMuslim(realmRel(provState(p.en).own, m))).length >= 2).sort((a, b) => ((mine.has(b) ? 1 : 0) - (mine.has(a) ? 1 : 0)) || (regTaxNow(b) - regTaxNow(a)) || byRegKo(a, b));
}
const recruit2 = (x, B) => { if (!mpTracked(x.actor)) return 0; const n = Math.min(2, mpAvail(x.actor)); if (n > 0) addToArmy(B, n); return n; };
BJ["military.crusade"] = x => { const T = enemyT(x); if (!T) return null; const L = tgtClaimRegs(natRealm(x.actor), T), j = claimJ(x, L, realmKo(T)); j.why += mpTracked(x.actor) ? ` 유닛 2 징병: 가용 인력 ${mpAvail(x.actor)} → ${Math.min(2, mpAvail(x.actor))}개를 봇 군대에.` : ""; return j; };
STEP_APPLY["military.crusade"] = (x, f, B) => { const T = enemyT(x); if (T) { const L = tgtClaimRegs(B, T), r = coreSel(L); if (r) placeClaim(r, B); } recruit2(x, B); };
BJ["papal.crusade"] = x => { const B = natRealm(x.actor), L = crusRegsPapal(B), j = claimJ(x, L, "이슬람 국가 지방이 2곳 이상인 인접 지역"); j.why = `후보(봇 지방이 있는 지역 우선, 그다음 조세 가치): ${L.length ? regListTxt(L) : "없음"}. ` + j.why + (mpTracked(x.actor) ? ` 유닛 2 징병: 가용 인력 ${mpAvail(x.actor)} → ${Math.min(2, mpAvail(x.actor))}개.` : ""); return j; };
STEP_APPLY["papal.crusade"] = (x, f, B) => { const L = crusRegsPapal(B), r = coreSel(L); if (r) placeClaim(r, B); recruit2(x, B); };
/* 군사 행동: 대상의 모든 지역에서 봇 영향력 제거 */
const tgtAllRegs = T => [...new Set(provsOf(T).map(({ p }) => p.r))].filter(centralR);
function rmInfDef(x) { try { const T = enemyT(x), B = natRealm(x.actor); return T ? tgtAllRegs(T).reduce((a, r) => a + infAt(r, B), 0) : null; } catch (e) { return null; } }
/* 봇이 황제면 대상 국가 지역의 제국 영향력도 모두 제거 (규칙서 16쪽 5단계 + 43쪽 18.2). 봇 큐브가 아니라 영향력 수치는 그대로 */
const rmImpRegs = (x, T) => natRealm(x.actor) === empPR() ? tgtAllRegs(T).filter(r => impAt(r) > 0) : [];
BJ["military.rmInf"] = x => { const T = enemyT(x), B = natRealm(x.actor); if (!T) return null; const L = tgtAllRegs(T).filter(r => infAt(r, B) > 0), IL = rmImpRegs(x, T);
  const n = L.reduce((a, r) => a + infAt(r, B), 0), m = IL.reduce((a, r) => a + impAt(r), 0);
  if (!n && !m) return { why: `${realmKo(T)} 지역에 봇 영향력${natRealm(x.actor) === empPR() ? "·제국 영향력" : ""}이 없습니다.` };
  return { lead: `${realmKo(T)} 지역의 영향력 제거 (전쟁 선포 5단계)`, rows: [{ k: "영향력", v: `${n}개`, s: n ? `${L.map(r => `${regKo(r)} ${infAt(r, B)}`).join(", ")} · 봇 큐브로 돌아옴(숫자 답)` : "없음", tone: n ? "ok" : "" },
    ...(natRealm(x.actor) === empPR() ? [{ k: "제국 영향력", v: `${m}개`, s: m ? `${IL.map(r => `${regKo(r)} ${impAt(r)}`).join(", ")} · 봇 큐브와 별개, 숫자 답에 넣지 않음, 5페이즈 B단계에 제국 권위만큼 다시 놓음` : "없음", tone: m ? "ok" : "" }] : [])],
    why: "넘기면 보드 상태에서 치웁니다. 왕실 결혼 토큰은 제거하지 않습니다." }; };
STEP_APPLY["military.rmInf"] = (x, f, B) => { const T = enemyT(x); if (!T) return; const IL = rmImpRegs(x, T); let left = f["num_military.rmInf"] != null ? f["num_military.rmInf"] : Infinity; tgtAllRegs(T).forEach(r => { const t = Math.min(left, infAt(r, B)); if (t) { setInf(r, B, infAt(r, B) - t); left -= t; } }); IL.forEach(r => setImp(r, 0)); };
/* 황제가 전쟁 명분 없이 제국 영방국에 전쟁 선포 (규칙서 44쪽 18.5): HRE 지역에서 영향력 3 제거.
   봇 황제는 제국 영향력부터(5페이즈 B단계에 다시 놓으므로), 봇에게 해가 되는 효과라 조세 가치가 낮은 지역부터(1인&봇 규칙서 3쪽) */
function empNoCbPlan() {
  if (!empBot()) return null; const E = empPR();
  const H = Object.values(MX.R).filter(r => r.hre && centralR(r.id)).map(r => r.id).sort((a, b) => regionTaxNow(a) - regionTaxNow(b) || byRegKo(a, b));
  let need = 3; const steps = [];
  H.forEach(r => { const t = Math.min(impAt(r), need); if (t) { steps.push([r, "imp", t]); need -= t; } });
  H.forEach(r => { const t = Math.min(infAt(r, E), need); if (t) { steps.push([r, "inf", t]); need -= t; } });
  const sum = k => steps.filter(o => o[1] === k).reduce((a, o) => a + o[2], 0);
  return { E, steps, imp: sum("imp"), inf: sum("inf"), short: need };
}
/* flows.js 가 부름: 봇 큐브(영향력 수치)에서 뺄 수. 보드 상태가 없으면 제국 영향력이 제국 권위만큼 있다고 보고 계산 */
function empNoCbInf() { try { if (mapToolsOn && bHasData()) { const P = empNoCbPlan(); return P ? P.inf : 3; } } catch (e) { /* 아래 */ } return Math.max(0, 3 - ((gHre() && gHre().IA) || 0)); }
BJ["hreDef.empNoCb"] = () => { const P = empNoCbPlan(); if (!P) return null; const t = k => P.steps.filter(o => o[1] === k).map(([r, , n]) => `${regKo(r)} ${n}`).join(", ");
  return { lead: `${realmKo(P.E)}봇 황제: HRE 지역에서 영향력 3 제거`, rows: [{ k: "제국 영향력", v: `${P.imp}개`, s: P.imp ? `${t("imp")} · 먼저 버림(봇 큐브와 별개, 5페이즈 B단계에 다시 놓음)` : "없음", tone: P.imp ? "ok" : "" }, { k: "영향력", v: `${P.inf}개`, s: P.inf ? `${t("inf")} · 봇 큐브로 돌아옴` : "없음", tone: P.inf ? "ok" : "" }, ...(P.short ? [{ k: "모자람", v: `${P.short}개`, s: "HRE 지역에 남은 영향력이 없음", tone: "no" }] : [])],
    why: "조세 가치가 낮은 지역부터 버립니다. 넘기면 보드 상태에서 치웁니다." }; };
STEP_APPLY["hreDef.empNoCb"] = () => { const P = empNoCbPlan(); if (!P) return; P.steps.forEach(([r, k, t]) => { if (k === "imp") setImp(r, impAt(r) - t); else setInf(r, P.E, infAt(r, P.E) - t); }); };
/* ---------- 황제 선출 (규칙서 45쪽 18.9 · 시나리오 3 책자 선택 규칙 19 · S1-06 등극) ----------
   선제후 지역: 지도의 선제후 지역 중 HRE 소속국의 수도가 하나 이상 있는 곳(그 수도를 원래 국가가 갖고 있음). 비HRE 토큰·새 선제후 지역 토큰은 앱이 기록하지 않는다. */
const ELECTORS = () => Object.values(MX.R).filter(r => r.elector && centralR(r.id)).map(r => r.id).sort(byRegKo);
const capsIn = rid => bAll().filter(({ p }) => p.cap && p.r === rid);
const isElectorNow = rid => capsIn(rid).some(({ p, st }) => st.own === p.own);
const nprCapIn = rid => capsIn(rid).some(({ p, st }) => st.own === p.own && !isPRRealm(p.own));
/* 지금 황제의 국가: 인간·봇이면 그 국가, NPR이면 오스트리아(NPR일 때)로 본다 */
function empAnyRealm(g) { g = g || gHre(); if (!g || g.inactiveHRE) return ""; if (g.emperor === "Human") return empPR(); if (g.emperor === "NPR" || !g.emperor) return g.empNpr || (isPRRealm("Austria") ? "" : "Austria"); return natRealm(g.emperor); }
/* 지역 하나의 표(기본 규칙) 또는 투표권(선택 규칙 19) */
function electCtl(rid, base, elig) {
  const prs = gamePRs().map(o => o.realm), lab = R => realmKo(R);
  const cap = prs.find(R => capRegion(R) === rid && realmCapital(R).some(en => provState(en).own === R));
  if (cap) return base && !elig(cap) ? { R: "", why: `${lab(cap)}의 수도 — 피선출 자격 없음 → 투표 포기` } : { R: cap, why: "수도가 있음" };
  const L = MX.R[rid].provs.filter(p => PV[p.en]).map(p => provState(p.en)), vas = [...new Set(L.filter(st => st.vas).map(st => st.vas))];
  if (base) { const npr = L.some(st => !isPRRealm(st.own) && !st.vas); if (!npr && vas.length === 1 && elig(vas[0])) return { R: vas[0], why: "NPR 지방이 없고 종속국이 모두 이 PR의 것" }; }
  else if (!nprCapIn(rid) && vas.length === 1) return { R: vas[0], why: "NPR 수도가 없고 종속국을 가진 PR이 이 PR뿐" };
  const E = empPR(), I = prs.map(R => [R, infOf(rid, R)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!I.length) return { R: "", why: "PR의 영향력이 없음 → 표 없음" };
  const n = I[0][1], top = I.filter(o => o[1] === n).map(o => o[0]), it = R => `${lab(R)} ${infOf(rid, R)}${R === E && impAt(rid) ? `(제국 ${impAt(rid)} 포함)` : ""}`;
  if (top.length > 1) return base ? { tie: top, why: `영향력 동률: ${top.map(it).join(" · ")} — 현 황제가 정함` } : { R: "", why: `영향력 동률: ${top.map(it).join(" · ")} → 투표권 없음` };
  if (base && !elig(top[0])) return { R: "", why: `영향력 최다 ${it(top[0])} — 피선출 자격 없음 → 투표 포기` };
  return { R: top[0], why: `영향력 최다: ${I.slice(0, 3).map(([R]) => it(R)).join(" · ")}` };
}
function electTally(x) {
  if (!bHasData()) return null;
  const g = x.g, base = g.emperor === "Human", rel = (x.f.hreRel && x.f.hreRel.v) || g.hreRel || "Catholic", RM = prRelMap();
  const prs = gamePRs(g), keyOf = R => (prs.find(o => o.realm === R) || {}).key, lab = R => (prs.find(o => o.realm === R) || {}).label || realmKo(R);
  const elig = R => rel === "none" || !RM[R] || relFamily(RM[R]) === rel;
  const rows = [], picks = [], votes = {}, ctl = {};
  ELECTORS().filter(isElectorNow).forEach(rid => {
    const c = electCtl(rid, base, elig); let R = c.R;
    if (c.tie) { const dk = `elect.tie.${rid}`, list = c.tie.map(T => ({ v: T, label: lab(T) })); R = pkSel(dk, list); picks.push(pickField(dk, `${regKo(rid)}: 영향력 동률 — 현 황제(인간)가 표를 줄 PR`, list)); }
    if (R) ctl[R] = (ctl[R] || 0) + 1;
    rows.push({ k: regKo(rid), v: R ? `${lab(R)}${base ? "" : " (투표권)"}` : "표 없음", s: c.why, tone: R ? "ok" : "no" });
  });
  const cands = prs.map(o => o.realm).filter(elig), vrows = [];
  if (base) Object.entries(ctl).forEach(([R, n]) => { votes[R] = n; });
  else Object.entries(ctl).forEach(([R, n]) => {
    const isBot = (keyOf(R) || "").startsWith("bot:");
    let to = isBot && elig(R) ? R : "";
    if (!to && cands.length) { const dk = `elect.vote.${R}`, list = [...(elig(R) ? [R] : []), ...cands.filter(c => c !== R)].map(c => ({ v: c, label: lab(c) })); to = pkSel(dk, list); picks.push(pickField(dk, `${lab(R)}의 ${n}표를 줄 후보${isBot ? " (봇에게 자격이 없어 직접 고름)" : ""}`, list)); }
    if (to) votes[to] = (votes[to] || 0) + n;
    vrows.push({ k: `${lab(R)} ${n}표`, v: to ? `→ ${lab(to)}` : "줄 후보 없음", s: isBot ? (elig(R) ? "봇: 자격이 있어 자기 자신" : "봇: 자격 없음 → 직접 고름") : "인간 플레이어가 고름" });
  });
  let res = "none", top = [];
  if (cands.length) {
    const mx = Math.max(0, ...cands.map(R => votes[R] || 0)); top = cands.filter(R => (votes[R] || 0) === mx);
    if (top.length === 1 && (base || mx > 0)) res = keyOf(top[0]);
    else if (base) { const dk = "elect.final", list = top.map(R => ({ v: R, label: lab(R) })), w = pkSel(dk, list); picks.push(pickField(dk, `전체 득표 동률(${top.map(lab).join(" · ")}) — 현 황제(인간)가 고름`, list)); res = keyOf(w); }
    else res = "tie";
  }
  const relRows = prs.map(o => ({ k: o.label, v: RM[o.realm] ? RK(RM[o.realm]) : "국교 모름", s: elig(o.realm) ? `피선출 자격 있음 · ${votes[o.realm] || 0}표` : "피선출 자격 없음", tone: elig(o.realm) ? "ok" : "no" }));
  return { base, rel, elig, votes, res, rows, vrows, relRows, picks, top, cands };
}
BJ["elect.result"] = x => {
  const T = electTally(x); if (!T) return { why: "보드 상태가 없어 표를 계산하지 못합니다. 선제후 지역마다 표를 세어 결과를 직접 고르세요." };
  const lab = k => { const o = gamePRs(x.g).find(p => p.key === k); return o ? o.label : k; };
  const res = T.res === "none" ? "피선출 자격 있는 PR이 없어 현 황제 유지 · 제국 권위 −2" : T.res === "tie" ? "최다 득표 동률 → 현재 황제 유지" : `${lab(T.res)} 황제 선출${(x.g.IA || 0) < 3 ? ` · 제국 권위 ${x.g.IA} → ${x.g.IA + 1}` : ""}`;
  return { lead: `${T.base ? "기본 황제 선출 (규칙서 45쪽 18.9)" : "상급 황제 선출 (선택 규칙 19)"} — 결과: ${res}`, chips: [`HRE 공인 종교: ${HRE_REL_KO[T.rel]}`, `선제후 지역 ${T.rows.length}곳`],
    rows: [...T.rows, ...T.vrows, ...T.relRows], extra: T.picks.join(""),
    why: `${T.base ? "지역 표는 그 PR에게 갑니다(영향력 최다 PR에게 자격이 없으면 투표 포기로 봄). " : ""}국교를 모르는 플레이어 국가는 자격이 있는 것으로 셉니다. 보드 상태 판단 결과 표시가 붙은 답을 고르세요.` };
};
BJ["elect.trig"] = x => {
  const g = x.g, E = empAnyRealm(g), cap = E ? realmCapital(E) : [], who = cap.map(en => { const st = provState(en); return st.occ && st.occ !== E ? st.occ : st.own !== E ? st.own : ""; }).filter(Boolean);
  const noCap = !ELECTORS().some(nprCapIn), low = (g.IA || 0) <= 1;
  return { v: who.length || noCap || low ? true : undefined, rows: [
    { k: "제국 권위", v: `${g.IA}`, s: low ? "1 이하 — 이번에 떨어졌다면 해당" : "2 이상", tone: low ? "ok" : "no" },
    { k: "황제의 수도", v: E ? realmKo(E) : "모름", s: who.length ? `${who.map(realmKo).join(", ")}이(가) 지배 (3페이즈 A단계 기준)` : "황제가 지배", tone: who.length ? "ok" : "no" },
    { k: "원래 선제후 지역의 NPR 수도", v: noCap ? "없음" : "있음", s: "3페이즈 D단계가 끝날 때 기준", tone: noCap ? "ok" : "no" }] };
};
BJ["round.r19a"] = x => { const j = BJ["elect.trig"](x); const r = j.rows[1]; return { v: r.tone === "ok", rows: [r], why: x.g.emperor === "NPR" ? "NPR 황제는 오스트리아로 보고 판단했습니다." : "" }; };
BJ["round.r19d"] = () => { const L = ELECTORS().filter(nprCapIn); return { v: !L.length, why: L.length ? `NPR 수도가 남은 원래 선제후 지역: ${L.map(regKo).join(", ")}` : "원래 선제후 지역 어디에도 NPR 수도가 없습니다." }; };
function iaDropped(x) { if (x.f.iaElect) return false; const a = x.g.IA || 0; return a <= 1 && a < ((state.game && state.game.IA) || 0); }
BJ["round.s106"] = x => {
  const B = keyRealm("human:0"); if (!B) return null;
  const regs = ELECTORS().filter(rid => MX.R[rid].provs.some(p => PV[p.en] && !isPRRealm(provState(p.en).own) && !provState(p.en).vas));
  const bots = state.game.botPlayers.map(b => natRealm(b.nation)), mine = regs.reduce((a, r) => a + infOf(r, B), 0), theirs = regs.reduce((a, r) => a + bots.reduce((s, R) => s + infOf(r, R), 0), 0);
  const wien = PV.Wien ? provState("Wien") : null, occ = !!wien && wien.occ === B, ok = mine > theirs && occ;
  return { v: ok ? undefined : false, rows: [
    { k: "영향력", v: `${realmKo(B)} ${mine} : 봇 합계 ${theirs}`, s: `NPR 지방이 남은 선제후 지역: ${regs.map(regKo).join(", ") || "없음"} (봇 황제의 제국 영향력 포함)`, tone: mine > theirs ? "ok" : "no" },
    { k: "빈", v: occ ? "점령함" : "점령하지 않음", s: wien ? `소유 ${realmKo(wien.own)}${wien.occ ? ` · 점령 ${realmKo(wien.occ)}` : ""}` : "", tone: occ ? "ok" : "no" }],
    why: ok ? "두 조건을 모두 만족합니다. 등극할지는 플레이어가 정합니다." : "조건을 만족하지 않습니다." };
};
/* 군대가 3유닛 미만이면 3으로 (가용 인력 한도) */
const growN = (x, B) => mpTracked(x.actor) ? Math.max(0, Math.min(3 - armySize(B), mpAvail(x.actor))) : Math.max(0, 3 - armySize(B));
["military.grow", "defend.grow"].forEach(k => {
  BJ[k] = x => { const B = natRealm(x.actor), a = armySize(B), n = growN(x, B); return { why: a >= 3 ? `봇 군대(유닛 ${a}개) — 3유닛 이상이라 그대로 둡니다.` : `봇 군대(유닛 ${a}개) → 유닛 ${n}개를 더해 ${a + n}개${a + n < 3 ? "(가용 인력이 모자람)" : ""}. 넘기면 보드 상태에 반영합니다.` }; };
  STEP_APPLY[k] = (x, f, B) => { const n = growN(x, B); if (n > 0) addToArmy(B, n); };
});
/* 대상 전력 vs 봇 전력 (전력: NPR은 규칙서 36쪽, PR은 배치한 유닛 + 가용 인력 = 봇은 m 수치) */
BJ["military.strong"] = x => { const B = natRealm(x.actor), T = enemyT(x); if (!T) return { why: "대상 국가를 고르면 전력을 비교합니다.", npr: "tgt" };
  const bs = mpTracked(x.actor) ? mpTotal(x.actor) : botArmyUnits(B), tb = state.game.botPlayers.find(b => natRealm(b.nation) === T);
  const ts = isPRRealm(T) ? (tb && mpTracked(tb.nation) ? mpTotal(tb.nation) : null) : nprStrength(T);
  return ts == null ? { why: `봇 전력 ${bs}(배치 유닛 + 가용 인력). ${realmKo(T)}는 인간 플레이어라 전력(배치 유닛 + 가용 인력)을 직접 확인하세요 — 두 배 기준 ${2 * bs}.` } : { v: ts >= 2 * bs, why: `${realmKo(T)} 전력 ${ts} · 봇 전력 ${bs}(배치 유닛 + 가용 인력)의 두 배 ${2 * bs}` }; };
/* 전쟁 명분: 대상 지역의 봇 영유권, 대상이 가진 봇 핵심 지방, 계승 분쟁 결혼 (CB 토큰은 앱이 모름) */
const botCoreProv = (en, B) => isCoreOf(en, B);
BJ["military.cbQ"] = x => { const B = natRealm(x.actor), T = enemyT(x); if (!T) return null;
  const cl = tgtAllRegs(T).filter(r => claimAt(r, B)), cores = provsOf(T).filter(({ p, st }) => st.own === T && botCoreProv(p.en, B)), ds = relOf(T, B).m === 2;
  const vOnly = r => !provsOf(T).some(({ p, st }) => p.r === r && st.own === T);
  const has = [...(cl.length ? [`영유권 ${cl.map(r => regKo(r) + (vOnly(r) ? "(종속국 지역 — 종주국에 대한 정복 명분, 규칙서 33쪽 11.4)" : "")).join(", ")}`] : []), ...(cores.length ? [`${realmKo(T)}가 가진 봇 핵심 지방 ${bList(cores.map(({ p }) => p.ko), 4)}`] : []), ...(ds ? ["계승 분쟁 면 왕실 결혼"] : [])];
  return { v: has.length ? true : undefined, why: has.length ? `전쟁 명분: ${has.join(" · ")}` : "보드 상태로 찾은 전쟁 명분이 없습니다. 전쟁 명분(CB) 토큰·이벤트는 앱이 모르니 직접 확인하세요." }; };
/* ---------- 공성: 군대가 있는 지역의 공성할 수 있는 적대 지방 ---------- */
const armyReg = B => isArmyBot(B) ? botArmy(B).r : ((armyStacks(B).sort((a, b) => b.n - a.n)[0]) || {}).r || "";
function siegeCands(x) {
  const B = natRealm(x.actor), r = armyReg(B); if (!r) return [];
  const E = enemyRealms(x).list, myShipSeas = new Set(botShipSeas(B));
  return MX.R[r].provs.filter(p => PV[p.en]).map(p => { const st = provState(p.en); return { p, st }; }).filter(({ p, st }) => {
    const mine = st.own === B && st.occ && st.occ !== B, enemy = (E.includes(st.own) || (st.vas && E.includes(st.vas))) && st.occ !== B;
    if (!mine && !enemy) return false;
    if (PV[p.en].isl && !mine && !(p.seas || PV[p.en].seas || []).some(s => myShipSeas.has(s))) return false;
    return provTaxNow(p.en, st) <= 3;
  }).map(o => ({ ...o, rank: o.st.own === B ? 3 : isPRRealm(o.st.own) || isPRRealm(o.st.vas) ? 2 : 1 })).sort((a, b) => b.rank - a.rank || provTaxNow(a.p.en, a.st) - provTaxNow(b.p.en, b.st) || mapCmpObj(a.p, b.p));
}
function siegeDef(x) { try { if (!bHasData() || !x.actor) return null; const L = siegeCands(x); return armyReg(natRealm(x.actor)) ? L.reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0) : null; } catch (e) { return null; } }
BJ["siege.tax"] = x => { const B = natRealm(x.actor), r = armyReg(B); if (!r) return { why: "보드 상태에 봇 군대가 지도에 없습니다." }; const L = siegeCands(x);
  return { why: `봇 군대가 있는 ${regKo(r)}의 공성할 수 있는 적대 지방: ${L.length ? L.map(({ p, st }) => `${p.ko}(${provTaxNow(p.en, st)}${st.own === B ? "·점령당한 봇 지방" : ""})`).join(", ") : "없음"} → 합계 ${L.reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0)}. 섬 지방은 인접 해상 구역에 봇 함선이 있을 때만 셉니다.` }; };
/* 군대를 지도에서 거둔다: 유닛은 봇 매트의 군대 공간으로 (봇 군대는 사라지지 않음) */
function armyToMat(B) { const a = botArmy(B); if (!a.r) return 0; setBotArmy(B, { r: "" }); return a.n; }
BJ["siege.remove"] = x => { const B = natRealm(x.actor), r = armyReg(B); return r ? { why: `넘기면 ${regKo(r)}의 봇 군대(유닛 ${armySize(B)}개)를 지도에서 거둬 봇 매트의 군대 공간에 둡니다.` } : null; };
STEP_APPLY["siege.remove"] = (x, f, B) => armyToMat(B);
const keepArmy = (B) => { const r = armyReg(B); return r && MX.R[r].provs.some(p => { const st = PV[p.en] && provState(p.en); return st && ((st.own === B && ((st.unrest && !st.occ) || st.occ === REBELS)) || (st.occ === B && occU(st))); }); };
BJ["peace.peaceYes"] = x => { const B = natRealm(x.actor), r = armyReg(B); if (!r) return null; return { why: keepArmy(B) ? `${regKo(r)}의 봇 지방에 소요나 반군 도시가 있어 군대를 그대로 둡니다.` : `넘기면 ${regKo(r)}의 봇 군대를 지도에서 거둬 봇 매트에 둡니다.` }; };
STEP_APPLY["peace.peaceYes"] = (x, f, B) => { if (!keepArmy(B)) armyToMat(B); };
/* ---------- 지상 전투 뒤: 반군·적 유닛 정리, 진 봇 군대 제거 ---------- */
STEP_APPLY["land.pr"] = (x, f, B) => { f.landReg = armyReg(B); f.landArmy0 = armySize(B); };
BJ["land.nprWin"] = x => { const f = F().flags, r = f.landReg; return r && unitsAt(r, REBELS) ? { why: `넘기면 ${regKo(r)}의 반군 유닛 ${unitsAt(r, REBELS)}개를 치웁니다(NPR 유닛은 보드에 기록하지 않음).` } : null; };
STEP_APPLY["land.nprWin"] = (x, f) => { if (f.landReg) setUnits(f.landReg, REBELS, 0); };
BJ["land.nprLose"] = x => { const f = F().flags, B = natRealm(x.actor), r = f.landReg || armyReg(B); if (!r) return null; const h = Math.floor((f.landArmy0 || 0) / 2);
  return { why: `넘기면 ${regKo(r)}의 봇 군대를 지도에서 치우고${unitsAt(r, REBELS) ? `, 반군을 봇 군대 원래 유닛 수 ${f.landArmy0 || 0}의 절반(내림) ${h}만큼 치웁니다(${unitsAt(r, REBELS)} → ${Math.max(0, unitsAt(r, REBELS) - h)})` : ""}.` }; };
STEP_APPLY["land.nprLose"] = (x, f, B) => { const r = f.landReg || armyReg(B); if (!r) return; setUnits(r, REBELS, unitsAt(r, REBELS) - Math.floor((f.landArmy0 || 0) / 2)); setUnits(r, B, 0); };
BJ["land.humanWin"] = x => { const f = F().flags, B = natRealm(x.actor), r = f.landReg || armyReg(B); return r ? { why: `넘기면 ${regKo(r)}의 봇 군대(유닛 ${unitsAt(r, B)}개)를 지도에서 치웁니다.` } : null; };
STEP_APPLY["land.humanWin"] = (x, f, B) => { const r = f.landReg || armyReg(B); if (r) setUnits(r, B, 0); };
BJ["land.win"] = x => { const f = F().flags, B = natRealm(x.actor), r = f.landReg || armyReg(B); if (!r) return null; const E = enemyRealms(x).list.filter(R => isPRRealm(R) && unitsAt(r, R) > 0);
  return E.length ? { why: `넘기면 ${regKo(r)}의 패배한 군대(${E.map(R => `${realmKo(R)} ${unitsAt(r, R)}`).join(", ")})를 보드 상태에서 치웁니다.` } : null; };
STEP_APPLY["land.win"] = (x, f, B) => { const r = f.landReg || armyReg(B); if (!r) return; enemyRealms(x).list.filter(R => isPRRealm(R)).forEach(R => setUnits(r, R, 0)); };
/* ---------- 평화: 휴전 때 봇은 지방을 잃은 곳에 영유권 최대 1개 ---------- */
function truceRegs(x) {
  const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return [];
  return [...new Set(bAll().filter(({ p, st }) => st.own === E && !st.occ && botCoreProv(p.en, B)).map(({ p }) => p.r))].filter(r => centralR(r) && !claimAt(r, B)).sort(byRegTax);
}
BJ["peace.truce"] = x => { const L = truceRegs(x); return L.length ? { why: `적이 가진 봇 핵심 지방이 있는 지역(조세 가치 높은 순): ${regListTxt(L)}. 넘기면 고른 지역에 봇 영유권 1개를 놓습니다(‘지방을 잃은 곳’을 적이 가진 봇 핵심 지방으로 읽음). ${claimNote(natRealm(x.actor), L[0])}`, core: coreField(L, "영유권을 놓을 지역") } : null; };
STEP_APPLY["peace.truce"] = (x, f, B) => { const L = truceRegs(x), r = coreSel(L); if (r) placeClaim(r, B); };
/* ---------- 라운드 종료 3D-4: 평화 상태인 플레이어 국가의 활성 동맹을 동맹 면으로 ---------- */
/* 같은 라운드 흐름에서 끝낸 전쟁(장부 대기)도 반영: x.g = 장부를 적용한 게임 */
function peacefulPRs(x) { const g = (x && x.g) || state.game; return gamePRs().filter(o => !warsOf(g, o.key.startsWith("bot:") ? botId(o.key.slice(4)) : o.key).length); }
BJ["round.d4"] = x => { const P = peacefulPRs(x), L = []; P.forEach(o => Object.keys(bx().rel).forEach(N => { if (relOf(N, o.realm).a === 2) L.push(`${realmKo(N)}(${o.label})`); })); return { why: L.length ? `평화 상태 국가의 활성 동맹: ${L.join(", ")} → 넘기면 동맹 면으로 뒤집습니다.` : "평화 상태인 플레이어 국가의 활성 동맹이 없습니다." }; };
STEP_APPLY["round.d4"] = x => { peacefulPRs(x).forEach(o => Object.keys(bx().rel).forEach(N => { if (relOf(N, o.realm).a === 2) setRel(N, o.realm, "a", 1); })); };
/* ---------- 해상 수송로: 방어 행동(침략군 지역까지)·군사 행동(적 지역 쪽으로 연장) ---------- */
function seaPath(starts, goal) {
  const prev = {}, q = []; starts.forEach(s => { if (MX.S[s] && prev[s] === undefined) { prev[s] = null; q.push(s); } });
  for (let i = 0; i < q.length; i++) { const s = q[i]; if (goal(s)) { const path = []; for (let c = s; c; c = prev[c]) path.unshift(c); return path; } (MX.S[s].sea || []).forEach(n => { if (MX.S[n] && MX.S[n].a === MX.S[s].a && prev[n] === undefined) { prev[n] = s; q.push(n); } }); }
  return null;
}
const regSeas = rid => (MX.R[rid].sea || []).filter(s => MX.S[s]);
function capComp(B) {
  const capR = capRegion(B), cityR = new Set(bAll().filter(({ p, st }) => st.own === B && st.size && !st.occ && centralR(p.r)).map(({ p }) => p.r));
  const comp = new Set(), q = capR && cityR.has(capR) ? [capR] : []; q.forEach(r => comp.add(r));
  for (let i = 0; i < q.length; i++) (MX.R[q[i]].land || []).forEach(n => { if (cityR.has(n) && !comp.has(n)) { comp.add(n); q.push(n); } });
  return comp;
}
function defendLane(x) {
  const B = natRealm(x.actor), iv = invaders(x); if (!iv.length) return null;
  const comp = capComp(B), E = foesOf(x), pr = r => E.some(R => isPRRealm(R) && unitsAt(r, R) > 0) ? 1 : 0;
  const portSeas = []; bAll().forEach(({ p, st }) => { if (st.own === B && !st.occ && isPort(p) && comp.has(p.r)) (p.seas || []).forEach(s => portSeas.push(s)); });
  const out = iv.map(t => { const m = botMac(x, t.r); if (m.linked || m.mac >= t.n || Math.max(m.mc + 3, 9) < t.n) return null; const goal = new Set(regSeas(t.r)); const path = seaPath(portSeas, s => goal.has(s)); return path ? { ...t, path, need: path.filter(s => !unitsAt(s, B)), mac: m.mac } : null; }).filter(Boolean);
  return out.sort((a, b) => pr(b.r) - pr(a.r) || a.need.length - b.need.length || b.n - a.n);
}
BJ["defend.ship"] = x => { const L = defendLane(x); if (!L) return null; return { v: L.length > 0, why: L.length ? `해상 수송로로 최대 군대 허용량이 최소 9가 되면 충분한 침략군 지역: ${L.map(o => `${regKo(o.r)}(침략군 ${o.n}, 지금 ${o.mac}) — 함선 ${o.need.length}척: ${o.need.map(seaKo).join("→") || "이미 연결"}`).join(" / ")}` : "함선을 놓아도(최소 9) 침략군보다 작거나, 수도와 이어진 봇 항구에서 바다로 닿지 않습니다." }; };
BJ["defend.shipDo"] = x => { const L = defendLane(x); if (!L || !L.length) return null; const o = L[0]; return { why: `${regKo(o.r)}까지 해상 수송로(상대 플레이어 적군 지역 우선): ${o.path.map(seaKo).join(" → ")}. 넘기면 비어 있는 ${o.need.map(seaKo).join(", ") || "곳 없음"}에 봇 함선을 놓습니다.` }; };
STEP_APPLY["defend.shipDo"] = (x, f, B) => { const L = defendLane(x); if (!L || !L.length) return; L[0].need.forEach(s => setUnits(s, B, 1)); f.navSea = L[0].need.find(s => hostileSeaList(x).some(o => o.s === s)) || L[0].need[0] || f.navSea; };
function milLane(x) {
  const B = natRealm(x.actor), r = armyReg(B); if (!r) return null;
  const E = enemyRealms(x).list, hostileReg = rid => MX.R[rid].provs.some(p => { const st = PV[p.en] && provState(p.en); return st && (E.includes(st.own) || E.some(R => unitsAt(rid, R) > 0)); });
  const goalRegs = Object.keys(MX.R).filter(rid => centralR(rid) && rid !== r && hostileReg(rid)), goal = new Set(goalRegs.flatMap(regSeas));
  const path = seaPath(regSeas(r), s => goal.has(s)); if (!path) return { r, path: null };
  const need = path.filter(s => !unitsAt(s, B)), to = goalRegs.filter(g => regSeas(g).includes(path[path.length - 1]));
  return { r, path, need, to };
}
BJ["military.shipDo"] = x => { const L = milLane(x); if (!L) return null; if (!L.path) return { why: `봇 군대가 있는 ${regKo(L.r)}에서 바다로 닿는 적 지역이 없습니다.` };
  return { why: `봇 군대(${regKo(L.r)})에서 가장 가까운 적 지역(${L.to.map(regKo).join(", ")})까지 해상 수송로: ${L.path.map(seaKo).join(" → ")}. ${L.need.length ? `넘기면 비어 있는 첫 해상 구역 ${seaKo(L.need[0])}에 봇 함선 1척을 놓아 연장합니다.` : "이미 이어져 있습니다."}` }; };
STEP_APPLY["military.shipDo"] = (x, f, B) => { const L = milLane(x); if (L && L.path && L.need.length) { setUnits(L.need[0], B, 1); f.navSea = L.need[0]; f.placedShip = true; } };
/* ---------- 무역소 해적 (규칙서 25·35쪽: 해적선은 해상 무역소에 놓이고 쌓일 수 있음) ---------- */
const tpSt = id => (bx().tp[id] = bx().tp[id] || { pir: 0, mer: {} });
const tpPir = id => (bx().tp[id] && bx().tp[id].pir) || 0;
const tpMer = (id, R) => ((bx().tp[id] && bx().tp[id].mer) || {})[R] || 0;
const tpMerAll = id => Object.values((bx().tp[id] && bx().tp[id].mer) || {}).reduce((a, n) => a + n, 0);
const tpKo = id => MX.T[id] ? MX.T[id].ko : id;
function pirateTPs(x) {
  const B = natRealm(x.actor), ships = new Set(botShipSeas(B));
  return Object.values(MX.T).filter(t => tpPir(t.id) > 0 && (t.sea || []).some(s => ships.has(s))).map(t => t.id).sort((a, b) => (tpMer(b, B) - tpMer(a, B)) || (tpMerAll(a) - tpMerAll(b)) || tpKo(a).localeCompare(tpKo(b), "ko"));
}
BJ["naval.pirate"] = x => { const L = pirateTPs(x), any = Object.values(MX.T).filter(t => tpPir(t.id) > 0); return { v: L.length > 0, why: L.length ? `봇 함선에 인접한, 해적이 있는 무역소: ${L.map(id => `${tpKo(id)}(해적 ${tpPir(id)})`).join(", ")}` : any.length ? `해적이 있는 무역소(${any.map(t => tpKo(t.id)).join(", ")})에 인접한 봇 함선이 없습니다.` : "보드 상태에 해적이 있는 무역소가 없습니다(무역소를 눌러 해적을 기록)." }; };
BJ["naval.rmPirate"] = x => { const L = pirateTPs(x); if (!L.length) return null; return { why: `자신의 상인이 있는 무역소 우선, 그다음 상인이 가장 적은 곳: ${L.map(id => `${tpKo(id)}(봇 상인 ${tpMer(id, natRealm(x.actor))} · 상인 ${tpMerAll(id)})`).join(", ")}. 넘기면 ${tpKo(L[0])}의 해적 1척을 치웁니다.` }; };
STEP_APPLY["naval.rmPirate"] = (x) => { const L = pirateTPs(x); if (L.length) tpSt(L[0]).pir = Math.max(0, tpPir(L[0]) - 1); };
function tpStateHTML(id) {
  const prs = gamePRs(), s = tpSt(id);
  let h = `<details class="mp-grp bx" data-grp="__reg"${capSt.open.__reg !== false ? " open" : ""}><summary><span class="mp-gname">보드 상태 · 이 무역소</span><span class="mp-gmeta">해적 ${s.pir || 0} · 상인 ${tpMerAll(id)}</span></summary><div class="mp-gbody">`;
  h += bxRowHTML("해적", bxCell("해적선", bxStep("data-rtp", id, "__pir", s.pir || 0, 6)));
  prs.forEach(x => { h += bxRowHTML(esc(x.label), bxCell("상인", bxStep("data-rtp", id, x.realm, tpMer(id, x.realm), x.key.startsWith("bot:") ? 1 : 4))); });
  return h + `<p class="small muted">해적선 1척마다 이 무역소의 무역 수입이 한 줄씩 밀리고, 봇은 그만큼 봇 파워를 덜 받습니다. 봇은 상인을 하나만 쓰며 마지막으로 거래한 무역소에 둡니다. 해상 행동의 ‘해적에 인접한 함선’·‘해적 제거’ 판단에 씁니다.</p></div></details>`;
}
function tpClick(d) { if (!d.rtp) return false; const s = tpSt(d.rtp); if (d.r === "__pir") s.pir = Math.max(0, (s.pir || 0) + +d.v); else { const v = Math.max(0, tpMer(d.rtp, d.r) + +d.v); if (v) s.mer[d.r] = v; else delete s.mer[d.r]; } mapSave(); return true; }
/* ---------- 해상 수송로가 이미 이어져 있으면 최대 군대 허용량 최소 9 (1인&봇 규칙서 5쪽) ---------- */
function laneLinked(x, rid) {
  const B = natRealm(x.actor), comp = capComp(B), ports = [];
  bAll().forEach(({ p, st }) => { if (st.own === B && !st.occ && isPort(p) && comp.has(p.r)) (p.seas || []).forEach(s => { if (unitsAt(s, B) > 0) ports.push(s); }); });
  const goal = new Set(regSeas(rid)), prev = new Set(ports), q = [...ports];
  for (let i = 0; i < q.length; i++) { if (goal.has(q[i])) return true; (MX.S[q[i]].sea || []).forEach(n => { if (MX.S[n] && unitsAt(n, B) > 0 && !prev.has(n)) { prev.add(n); q.push(n); } }); }
  return false;
}
/* ---------- 다른 봇의 방어 지원군 참전 (봇은 상대 플레이어와 전쟁 중이 아니면 방어 지원군 요청을 모두 수락) ---------- */
BJ["military.joinQ"] = x => { const T = enemyT(x); if (!T || isPRRealm(T)) return null; const g = x.g || state.game;
  const L = g.botPlayers.filter(b => b.nation !== x.actor && relOf(T, natRealm(b.nation)).a), ok = L.filter(b => !warsOf(g, botId(b.nation)).some(w => w !== "npr"));
  return { v: ok.length > 0, why: L.length ? `${realmKo(T)}와 동맹인 다른 봇: ${L.map(b => `${natName(b)}봇${ok.includes(b) ? "(참전)" : "(상대 플레이어와 전쟁 중이라 거부)"}`).join(", ")}` : `${realmKo(T)}와 동맹인 다른 봇이 없습니다.` }; };
/* ---------- 봇 황제의 제국 영향력 재배치 (1인&봇 규칙서 3쪽) ---------- */
function empInfPlan() {
  const g = gHre(); if (!g || g.inactiveHRE) return null;
  const em = g.botPlayers.find(b => b.nation === g.emperor); if (!em) return null;
  const E = natRealm(em.nation), IA = g.IA || 0, imp = {};
  const others = rid => Math.max(0, ...gamePRs().filter(o => o.realm !== E).map(o => infAt(rid, o.realm))) - infAt(rid, E);
  const room = rid => 5 - (infTotal(rid) - impAt(rid)) - (imp[rid] || 0);
  const allyIn = rid => Object.keys(bx().rel).some(N => relOf(N, E).a && capRegion(N) === rid) ? 1 : 0;
  const tie = (a, b) => (allyIn(b) - allyIn(a)) || byRegKo(a, b);
  const EL = Object.values(MX.R).filter(r => r.elector).map(r => r.id), HRE = Object.values(MX.R).filter(r => r.hre && centralR(r.id)).map(r => r.id);
  let left = IA; const why = [];
  while (left > 0) {
    const c = EL.map(r => ({ r, need: others(r) + 1 - (imp[r] || 0) })).filter(o => o.need > 0 && o.need <= left && room(o.r) >= o.need).sort((a, b) => a.need - b.need || tie(a.r, b.r));
    if (!c.length) break; imp[c[0].r] = (imp[c[0].r] || 0) + c[0].need; left -= c[0].need; why.push(`${regKo(c[0].r)} ${c[0].need}(1순위: 다른 플레이어 국가보다 많아짐)`);
  }
  [[EL, "2순위: 선제후 지역"], [HRE, "3순위: 신성 로마 제국 지역"]].forEach(([L, lbl]) => { while (left > 0) { const c = L.filter(r => room(r) > 0).sort((a, b) => (imp[a] || 0) - (imp[b] || 0) || tie(a, b)); if (!c.length) break; imp[c[0]] = (imp[c[0]] || 0) + 1; left--; why.push(`${regKo(c[0])} 1(${lbl})`); } });
  return { E, IA, imp, left, why };
}
BJ["round.empInf"] = () => { const P = empInfPlan(); if (!P) return null; const cur = Object.entries(bx().imp).map(([r, n]) => `${regKo(r)} ${n}`).join(", ") || "없음";
  return { why: `지금 제국 영향력: ${cur}. 제국 권위 ${P.IA}만큼 다시 놓기: ${P.why.join(", ") || "놓을 곳 없음"}${P.left ? ` (남은 ${P.left}개는 놓을 곳이 없음)` : ""}. 선제후 지역의 동률은 봇의 동맹 NPR 수도가 있는 곳, 그다음 가나다순. 넘기면 보드 상태의 제국 영향력을 이대로 바꿉니다.` }; };
STEP_APPLY["round.empInf"] = () => { const P = empInfPlan(); if (!P) return; const b = bx(); Object.keys(b.imp).forEach(r => delete b.imp[r]); Object.entries(P.imp).forEach(([r, n]) => { if (n > 0) b.imp[r] = Math.min(5, n); }); };
/* ---------- 전투가 일어나는가 (규칙서 16·22·36쪽): 같은 지역에 적 유닛, 또는 적 NPR 지방이 있는 지역에 봇 군대 / 적대 해상 구역에 봇 함선 ---------- */
function landBattleAt(x, rid) {
  const E = enemyRealms(x).list; if (!rid) return null;
  const u = E.filter(R => unitsAt(rid, R) > 0), np = E.filter(R => !isPRRealm(R) && MX.R[rid].provs.some(p => PV[p.en] && provState(p.en).own === R && !provState(p.en).occ)), reb = unitsAt(rid, REBELS) > 0;
  return { v: u.length > 0 || np.length > 0, why: `봇 군대가 있는 ${regKo(rid)}: ${[...u.map(R => `${realmKo(R)} 유닛 ${unitsAt(rid, R)}`), ...np.map(R => `${realmKo(R)} 지방(NPR은 군사 허용량만큼 방어)`)].join(", ") || "적 유닛·적 NPR 지방 없음"}${reb ? ` · 반군 ${unitsAt(rid, REBELS)}` : ""}. 그 NPR에 적대적인 다른 국가의 유닛이 이번 차례 전부터 있었다면 전투가 없습니다.` };
}
/* 전쟁 선포 순간에는 적 NPR 항구에 면한 해상 구역의 봇 함선도 해상 전투 (규칙서 36쪽) */
function enemyPortSeaSet(x) { const E = enemyRealms(x).list, out = new Set(); bAll().forEach(({ p, st }) => { if (isPort(p) && E.includes(st.own) && !isPRRealm(st.own) && !st.occ) (p.seas || []).forEach(q => out.add(q)); }); return out; }
const navBattleNow = x => { const B = natRealm(x.actor), P = enemyPortSeaSet(x), E = enemyRealms(x).list, L = botShipSeas(B).filter(s => P.has(s) || E.some(R => unitsAt(s, R) > 0)); return { v: L.length > 0, why: L.length ? `적 함선이 있거나 적 NPR 항구에 면한 해상 구역의 봇 함선: ${L.map(seaKo).join(", ")}. 그 NPR에 적대적인 다른 국가의 함선이 이번 차례 전부터 있었다면 전투가 없습니다.` : "적 함선이 있거나 적 NPR 항구에 면한 해상 구역에 봇 함선이 없습니다." }; };
["military.landQ", "military.bQ1", "military.bQ2"].forEach(k => { BJ[k] = x => { const B = natRealm(x.actor), r = armyReg(B); return r ? landBattleAt(x, r) : { v: false, why: "봇 군대가 지도에 없습니다." }; }; });
BJ["military.navQ"] = x => navBattleNow(x);
BJ["military.bQ3"] = x => { const s = F() && F().flags.navSea; if (!s) return navBattleNow(x); const h = enemyPortSeaSet(x).has(s) || enemyRealms(x).list.some(R => unitsAt(s, R) > 0); return { v: h, why: `방금 함선을 놓은 ${seaKo(s)}: ${h ? "적 함선이 있거나 적 NPR 항구에 면함" : "적대 아님"}` }; };
BJ["defend.nb"] = x => BJ["military.bQ3"](x);
/* ---------- 평화: 현재 보드 상태 유지 (규칙서 30쪽) ----------
   양측은 점령한 지방을 그대로 가져가고, 점령된 수도는 반드시 적법한 소유국에 돌려준다(소유국이 점령국에 10D).
   v79: 활성 동맹도 같은 조약으로 처리한다(규칙서 29쪽 10.3 — PR이 활성 동맹 NPR을 대신해 평화를 처리하고, 적의 활성 동맹 지방은 수도를 빼고 가져올 수 있음).
   HRE 방어 중 황제의 적과 전쟁 중인 NPR 제국 영방국은 황제의 활성 동맹으로 본다(규칙서 44쪽 18.4 — 외부 공격측은 영방국과 따로 평화를 처리할 수 없음).
   봇은 유지한 적 핵심 지방의 조세 가치만큼 위신(1인&봇 규칙서 15쪽). */
const provSide = st => isPRRealm(st.vas) ? st.vas : isPRRealm(st.own) ? st.own : warTop(st.own);
function peaceAllies(B, E) {
  if (!B || !E || !isPRRealm(E)) return { bAl: [], eAl: [], why: {} };
  const emp = empPR(), why = {}, cand = new Set();
  Object.keys(bx().rel).forEach(N => cand.add(warTop(N)));
  bAll().forEach(({ st }) => { if (st.occ && st.own && !isPRRealm(st.own)) cand.add(warTop(st.own)); });
  const hreN = N => realmCapital(N).some(en => PV[en] && PV[en].hre);
  const atWar = (N, R) => nprWarOn(N, R) || bAll().some(({ st }) => !isPRRealm(st.own) && !isPRRealm(st.vas) && warTop(st.own) === N && st.occ === R);
  const side = (R, foe) => [...cand].filter(N => N && N !== REBELS && !isPRRealm(N) && atWar(N, foe) && !atWar(N, R) && (() => {
    if (relOf(N, R).a) { why[N] = `${realmKo(R)}의 동맹`; return true; }
    if (R === emp && hreN(N)) { why[N] = `HRE 방어 — 황제 ${realmKo(R)}의 활성 동맹으로 봄(규칙서 44쪽 18.4)`; return true; }
    return false; })()).sort((a, b) => realmKo(a).localeCompare(realmKo(b), "ko"));
  return { bAl: side(B, E), eAl: side(E, B), why };
}
function keepPlan(x) {
  const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!E) return null;
  const A = peaceAllies(B, E), eSide = new Set([E, ...A.eAl]), bSide = new Set([B, ...A.bAl]);
  const occBy = (S, R) => bAll().filter(({ st }) => st.occ === R && S.has(provSide(st)));
  const mineAll = occBy(eSide, B), theirsAll = occBy(bSide, E);
  const isCap = ({ p, st }) => capOfNow(p.en, st), mine = mineAll.filter(o => !isCap(o)), theirs = theirsAll.filter(o => !isCap(o)), caps = [...mineAll, ...theirsAll].filter(isCap);
  const core = mine.filter(({ p, st }) => provSide(st) === E && botCoreProv(p.en, E)), pres = core.reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0);
  return { B, E, A, mine, theirs, caps, core, pres };
}
/* v80: 수도 반환 보상 — 점령된 수도는 소유국에 돌려주고 소유국이 점령국에 10D(규칙서 30쪽). 소유국이 NPR이면 보상은 공급처에서 받는다.
   봇은 수도를 돌려주면 위신 2·봇 파워 4, 돌려받으면 봇 파워 2를 잃는다(1인&봇 규칙서 15쪽). 적·봇 자신의 수도는 ‘수도 반환’ 단계에서 처리하므로
   여기서 장부에 넣는 것은 그 밖의 수도(종속국·활성 동맹 NPR의 수도)를 봇이 돌려줄 때뿐이다. */
const keepCapOther = K => K.caps.filter(({ p }) => !realmCapital(K.E).includes(p.en) && !realmCapital(K.B).includes(p.en));
/* 패자에게 요구할 수 있는 두카트는 패전국 전체 조세 수입의 2배까지(지방 반환 뒤 기준, 규칙서 29쪽 참고).
   봇이 집행·제안하는 ‘현재 보드 상태 유지’에서는 봇의 적(과 그 활성 동맹·종속국)이 패자 쪽이다. */
function taxAfterKeep(R, K) {
  if (isPRRealm(R)) return prTaxInfo(R).total + K.caps.reduce((a, { p, st }) => a + (st.own === R ? (st.size || p.s || 1) : st.vas === R ? 0.5 : 0), 0);
  return nprTax(R) - [...K.mine, ...K.theirs].filter(({ st }) => st.own === R).reduce((a, { p, st }) => a + provTaxNow(p.en, st), 0);
}
function capDucats(c, K) {
  const side = provSide(c.st), loser = side === K.E || K.A.eAl.includes(side);
  if (!loser) return { n: 10, why: "" };
  const t = taxAfterKeep(side, K), cap = Math.max(0, Math.floor(2 * t));
  return cap < 10 ? { n: cap, why: `패자에게 요구할 수 있는 두카트는 지방 반환 뒤 ${realmKo(side)} 조세 수입 ${t}의 2배까지(규칙서 29쪽)` } : { n: 10, why: "" };
}
function capRetText(c, K) {
  const { st } = c, occ = st.occ, own = st.own, ob = botOfRealm(occ), covered = !keepCapOther(K).includes(c), d = capDucats(c, K);
  const humanPay = isPRRealm(own) && !botOfRealm(own), humanGet = !ob;
  const pay = isPRRealm(own) ? (botOfRealm(own) ? `${realmKo(own)}봇은 봇 파워 2를 잃음` : `${realmKo(own)}가 ${d.n}D를 냄`) : `${realmKo(own)}는 NPR이라 보상은 공급처에서`;
  const get = ob ? `${realmKo(occ)}봇 위신 2·봇 파워 4` : `${realmKo(occ)} ${d.n}D`, note = (humanPay || humanGet) && d.why ? ` · ${d.why}` : "";
  return `${capLabel(c)} → ${get} (${pay}${note}${covered ? " · ‘수도 반환’ 단계에서 처리" : ob ? " · 넘기면 장부에 기록" : ""})`;
}
function keepCapFx(x) { const K = keepPlan(x); if (!K) return []; return keepCapOther(K).map(({ st }) => botOfRealm(st.occ)).filter(Boolean).map(b => fx.gain(4, b.nation)); }
/* 이름 뒤에 소유국: 상대 본국 지방이 아니면 (뤼베크) 처럼 */
const keepNames = (L, main) => bList(L.map(({ p, st }) => provSide(st) === main ? p.ko : `${p.ko}(${realmKo(provSide(st))})`), 12);
const capLabel = ({ p, st }) => `${p.ko}(${realmKo(st.own)}의 수도${st.vas && st.vas !== st.own ? ` · ${realmKo(st.vas)}의 종속국` : ""}${st.occ ? ` · ${realmKo(st.occ)} 점령` : ""})`;
const keepAllyRows = K => { const L = [...K.A.bAl.map(N => [N, K.E]), ...K.A.eAl.map(N => [N, K.B])];
  return L.length ? [{ k: "같은 조약으로 끝나는 전쟁", s: `${L.map(([N, R]) => `${realmKo(R)}–${realmKo(N)} (${K.A.why[N]})`).join(" · ")}. 적의 활성 동맹에는 휴전을 놓지 않습니다(규칙서 29쪽 10.4).` }] : []; };
BJ["peace.keep"] = x => { const K = keepPlan(x); if (!K) return { why: "평화 상대를 고르면 보드 상태로 판단합니다.", npr: "tgt" };
  return { lead: `현재 보드 상태 유지 — ${realmKo(K.E)}`, rows: [
    { k: "봇이 가져옴", s: K.mine.length ? keepNames(K.mine, K.E) : "없음", tone: "ok" },
    ...(K.theirs.length ? [{ k: `${realmKo(K.E)}가 가져감`, s: keepNames(K.theirs, K.B), tone: "no" }] : []),
    { k: "위신", v: `+${K.pres}`, s: K.core.length ? `유지한 적 핵심 지방: ${namesOf(K.core)}` : "유지한 적 핵심 지방 없음" },
    ...K.caps.map(c => ({ k: `수도 반환: ${c.p.ko}`, s: capRetText(c, K), tone: botOfRealm(c.st.occ) ? "ok" : "" })),
    ...keepAllyRows(K)],
    why: `넘기면 보드 상태에서 소유를 바꾸고(가져온 지방에는 가져간 쪽 도시)${K.caps.length ? ", 점령된 수도는 소유국에 돌려줍니다" : ""}${K.A.bAl.length || K.A.eAl.length ? ". 활성 동맹과의 전쟁 기록은 휴전 단계에서 지웁니다" : ""}.` }; };
STEP_APPLY["peace.keep"] = (x, f) => { const K = keepPlan(x); if (!K) return; const pr = R => isPRRealm(R);
  if (f) f.peaceAl = { bAl: K.A.bAl, eAl: K.A.eAl, B: K.B, E: K.E };
  [[K.mine, K.B], [K.theirs, K.E]].forEach(([L, R]) => L.forEach(({ p, st }) => { setProv(p.en, "own", R); setProv(p.en, "occ", ""); setProv(p.en, "vas", ""); setProv(p.en, "size", pr(R) ? (st.size || PV[p.en].s) : 0); }));
  K.caps.forEach(({ p }) => { setProv(p.en, "occ", ""); setProv(p.en, "ou", undefined); }); };
/* ---------- 지상 전투 세부 판단 ---------- */
BJ["land.assault"] = x => { const B = natRealm(x.actor), r = F().flags.landReg || armyReg(B); if (!r) return null; const E = enemyRealms(x).list.filter(R => !isPRRealm(R)), L = MX.R[r].provs.filter(p => PV[p.en] && E.includes(provState(p.en).own) && !provState(p.en).occ);
  return { v: L.length > 0, why: L.length ? `${regKo(r)}의 적 NPR 지방: ${L.map(p => p.ko).join(", ")}` : `${regKo(r)}에 적 NPR 지방이 없습니다.` }; };
BJ["land.home"] = x => { const B = natRealm(x.actor), r = F().flags.landReg || armyReg(B); if (!r) return null; const E = enemyRealms(x).list.filter(isPRRealm), own = R => MX.R[r].provs.filter(p => PV[p.en] && ownedBy(R, provState(p.en))).length;
  return { why: `${regKo(r)}의 지방: 봇 ${own(B)}곳${E.map(R => ` · ${realmKo(R)} ${own(R)}곳`).join("")}. (주요) 방어국의 지방이 있으면 예입니다.` }; };
/* ---------- 교황청: 가톨릭 상대 플레이어 ---------- */
BJ["papal.cathOpp"] = x => { const B = natRealm(x.actor), m = prRelMap(), L = gamePRs().filter(o => o.realm !== B && relFamily(m[o.realm] || "") === "Catholic");
  return { v: L.length ? undefined : false, why: L.length ? `가톨릭 상대 플레이어: ${L.map(o => o.label).join(", ")}. 활성화된 파문·십자군 토큰은 앱이 모르니 직접 확인하세요.` : "가톨릭 상대 플레이어가 없습니다(보드 상태의 국교)." }; };
/* ---------- 표시 정리 (v53): 여러 항목을 나열하던 판단을 항목별 줄로 ---------- */
BJ["round.p5"] = () => ({ lead: "5페이즈 인력 관리처 갱신 (m 수치)", rows: state.game.botPlayers.map(b => { const a = mpTotal(b.nation), n = mpCalc(b.nation).m; return { k: `${natName(b)}봇`, v: `${a} → ${n}`, s: mpTxt(b.nation), tone: n !== a ? "ok" : "" }; }), why: "넘기면 보드 상태의 m 수치를 이 값으로 바꾸고, 군대가 새 m 수치보다 크면 넘는 유닛을 봇 매트에서부터 공급처로 돌립니다." });
BJ["naval.hostile"] = x => { const L = hostileSeaList(x), E = enemyRealms(x);
  if (!E.list.length) return { why: E.unknownNpr ? "전쟁 중인 NPR이 누구인지 몰라 판단하지 않습니다(보드 상태에 기록되지 않음)." : "보드 상태로는 봇의 전쟁 상대가 없습니다." };
  return { v: L.length > 0, lead: `전쟁 상대: ${E.list.map(realmKo).join(", ")}`, rows: L.map(o => ({ k: seaKo(o.s), v: o.port ? "봇 항구 인접" : "봇 함선 인접", s: o.why.join(", "), tone: "ok" })), why: L.length ? "" : "봇 항구·함선에 인접한 해상 구역에 적 함선이나 해군 허용량이 살아 있는 적 NPR 항구가 없습니다." }; };
BJ["round.empInf"] = () => { const P = empInfPlan(); if (!P) return null; const cur = Object.entries(bx().imp);
  return { lead: `제국 영향력 다시 놓기 (제국 권위 ${P.IA})`, chips: [`지금: ${cur.map(([r, n]) => `${regKo(r)} ${n}`).join(", ") || "없음"}`], rows: Object.entries(P.imp).map(([r, n]) => ({ k: regKo(r), v: `${n}개`, s: P.why.filter(w => w.startsWith(regKo(r) + " ")).map(w => w.replace(/^\S+\s\d+/, "").trim().replace(/^\(|\)$/g, "")).join(", ") })), why: `${P.left ? `남은 ${P.left}개는 놓을 곳이 없습니다. ` : ""}동률이면 봇의 동맹 NPR 수도가 있는 지역, 그다음 가나다순. 넘기면 보드 상태의 제국 영향력을 이대로 바꿉니다.` }; };
BJ["diplomacy.higher"] = x => { const S = dipSets(x); if (!S.am.length) return null;
  return { v: S.higher.length > 0, lead: `봇 기본 조세 수입 ${S.bt}`, rows: S.am.map(N => { const ok = S.bt > nprTax(N); return { k: realmKo(N), v: `기본 조세 ${nprTax(N)}`, s: ok ? "봇이 더 높음 → 다음 질문 후보" : "봇이 높지 않음", tone: ok ? "ok" : "no" }; }), why: "동맹이면서 왕실 결혼인 인접 NPR. 봇의 기본 조세 수입이 상태 매트와 다르면 그 값으로 판단하세요." }; };
BJ["diplomacy.double"] = x => { const S = dipSets(x); if (!S.al.length) return null;
  return { v: S.double.length > 0, lead: `봇 기본 조세 수입 ${S.bt}`, rows: S.al.map(N => { const ok = S.bt >= 2 * nprTax(N); return { k: realmKo(N), v: `기본 조세 ${nprTax(N)} · 두 배 ${2 * nprTax(N)}`, s: ok ? "두 배 이상 → 다음 질문 후보" : "두 배 미만", tone: ok ? "ok" : "no" }; }), why: "동맹인 인접 NPR. 봇의 기본 조세 수입이 상태 매트와 다르면 그 값으로 판단하세요." }; };
BJ["diplomacy.annexQ"] = x => { const S = dipSets(x); if (!S.q.length) return null;
  return { v: S.annex.length > 0, lead: `${S.path === "double" ? "두 배 질문" : "조세 비교 질문"}을 통과한 후보`, rows: S.q.map(N => { const ok = annexOk(N, S.B); return { k: realmKo(N), v: ok ? "합병 가능" : "영향력 부족", s: `봇 영향력 ${sumInfIn(N, S.B)} / 필요 ${nprTax(N)} + 상대 ${oppInfIn(N, S.B)}${ok ? (landNear(N, S.B) ? " · 지상 인접" : " · 해상으로만 인접") : ""}`, tone: ok ? "ok" : "no" }; }) }; };
BJ["naval.port"] = x => { const L = portSeaList(x); return { v: L.length > 0, rows: L.map(s => ({ k: seaKo(s), v: `무역소 ${tpCount(s)}곳 인접` })), why: L.length ? "봇 함선이 없는, 봇 항구에 인접한 해상 구역" : "봇 항구에 인접한 해상 구역마다 봇 함선이 있습니다." }; };
BJ["naval.free"] = x => { const L = freeSeaList(x); return { v: L.length > 0, rows: L.map(s => ({ k: seaKo(s), v: `무역소 ${tpCount(s)}곳 인접` })), why: L.length ? "봇 함선이 없고 봇 함선에 인접한 중앙 지도 해상 구역" : "봇 함선에 인접한 중앙 지도 해상 구역에는 모두 봇 함선이 있습니다(또는 봇 함선이 없음)." }; };
/* ====================================================================== 전투·평화 판단 보강 (v57)
   지상 전투(land)·해상 전투(navalBattle) 차트의 남은 질문, 봇 평화 처리(peace)와 라운드 종료 평화 처리(round.d1–d3) */
const prOf = R => gamePRs().find(o => o.realm === R);
const isBotR = R => { const o = prOf(R); return !!o && o.key.startsWith("bot:"); };
/* 이 전투를 봇의 행동(이동·함선 배치·전쟁 선포)이 일으켰는가 — 전투 차트는 봇 차례의 군사·방어·해상·탐험 행동에서만 부른다 */
function botStarted(x) { const fr = (F() && F().frames) || []; return fr.some(o => ["military", "defend", "naval", "explore", "siege"].includes(o.chart) && o.actor === x.actor) && !!(F() && F().kind === "turn"); }
const startedJ = x => botStarted(x) ? { v: true, why: "봇 차례의 행동(군대 이동·함선 배치·전쟁 선포)으로 일어난 전투라 봇이 공격측입니다." } : { why: "어느 쪽이 전투를 일으켰는지 흐름으로 알 수 없습니다. 직접 고르세요." };
/* 지상 전투 지역의 적 플레이어 국가 유닛 */
function landFoes(x) { const B = natRealm(x.actor), f = F() ? F().flags : {}, r = f.landReg || armyReg(B); if (!r) return null; const E = enemyRealms(x).list; return { B, r, prs: E.filter(isPRRealm).filter(R => unitsAt(r, R) > 0), npr: E.filter(R => !isPRRealm(R)), reb: unitsAt(r, REBELS) }; }
const foeRows = (loc, L) => L.map(R => ({ k: realmKo(R), v: `${unitsAt(loc, R)}`, s: isBotR(R) ? "봇" : "인간 플레이어" }));
BJ["land.pr"] = x => { const L = landFoes(x); if (!L) return { why: "봇 군대가 지도에 없습니다." };
  return { v: L.prs.length > 0, lead: `전투 지역: ${regKo(L.r)}`, rows: [...foeRows(L.r, L.prs), ...(L.reb ? [{ k: "반군", v: `${L.reb}` }] : []), ...(!L.prs.length && L.npr.length ? [{ k: "적 NPR", s: L.npr.map(realmKo).join(", ") }] : [])], why: L.prs.length ? "" : "이 지역에 적 플레이어 국가의 유닛이 없습니다(보드 상태 기준)." }; };
BJ["land.atk"] = x => startedJ(x);
BJ["land.multi"] = x => { const L = landFoes(x); if (!L) return null; return { v: L.prs.length > 1, rows: foeRows(L.r, L.prs), why: `${regKo(L.r)}의 적 플레이어 국가 ${L.prs.length}곳` }; };
BJ["land.both"] = x => { const L = landFoes(x); if (!L) return null; const b = unitsAt(L.r, L.B), e = L.prs.reduce((a, R) => a + unitsAt(L.r, R), 0);
  return { v: b > 0 && e > 0, lead: `${regKo(L.r)} — 봇 ${b} : 적 ${e}`, rows: foeRows(L.r, L.prs), why: "이번 굴림의 사상자를 보드 상태(판단 상자의 사상자 반영, 지도 도구의 유닛)에 반영한 뒤 기준입니다." }; };
/* 해상 전투: 전투가 벌어지는 해상 구역 */
function battleSea(x) { const f = F() ? F().flags : {}, B = natRealm(x.actor); if (f.navSea) return f.navSea; const E = enemyRealms(x).list, P = enemyPortSeaSet(x); return botShipSeas(B).find(s => P.has(s) || E.some(R => unitsAt(s, R) > 0)) || ""; }
function seaFoes(x) { const s = battleSea(x); if (!s) return null; const B = natRealm(x.actor), E = enemyRealms(x).list; return { B, s, prs: E.filter(isPRRealm).filter(R => unitsAt(s, R) > 0), nprPort: enemyPortSeaSet(x).has(s), npr: E.filter(R => !isPRRealm(R)) }; }
/* 봇 해상 전투 (1인&봇 규칙서 5·16쪽): 포병 주사위 = 1(외교 발상이 있으면 2) + 인접 해상 구역의 봇 함선 1척마다 1.
   전투 해상 구역에 면한 봇 항구 2개마다 확정 명중 1 — 주사위를 더 굴리는 것이 아니라 굴린 대포 결과로 센다(아군 NPR 함선 2척마다도 같음). */
const portsNear = (B, s) => bAll().filter(({ p, st }) => ownedBy(B, st) && !st.occ && isPort(p) && (p.seas || []).includes(s)).reduce((a, { st }) => a + (st.size === 2 ? 2 : 1), 0);
function navDice(B, s) { const b = state.game.botPlayers.find(o => natRealm(o.nation) === B); const base = b && b.diploIdeas > 0 ? 2 : 1, adj = ((MX.S[s] && MX.S[s].sea) || []).reduce((a, q) => a + unitsAt(q, B), 0), pt = portsNear(B, s);
  const auto = Math.floor(pt / 2);
  return { n: base + adj, auto, pt, txt: `주사위: 기본 ${base}${base === 2 ? "(외교 발상)" : ""} + 인접 해상 구역의 봇 함선 ${adj} = ${base + adj}개 · 확정 명중: 면한 봇 항구 ${pt}개 → ${auto}` }; }
const navDiceV = d => `포병 ${d.n}개${d.auto ? ` + 확정 명중 ${d.auto}` : ""}`;
BJ["navalBattle.pr"] = x => { const L = seaFoes(x); if (!L) return { why: "전투가 벌어지는 해상 구역을 보드 상태에서 찾지 못했습니다." };
  return { v: L.prs.length > 0, lead: `전투 해상 구역: ${seaKo(L.s)}`, rows: [...foeRows(L.s, L.prs), ...(L.nprPort ? [{ k: "적 NPR 항구", s: "이 해상 구역에 면함(해군 허용량)" }] : [])], why: L.prs.length ? "" : "이 해상 구역에 적 플레이어 국가의 함선이 없습니다(보드 상태 기준)." }; };
BJ["navalBattle.atk"] = x => startedJ(x);
BJ["navalBattle.multi"] = x => { const L = seaFoes(x); if (!L) return null; return { v: L.prs.length > 1, rows: foeRows(L.s, L.prs), why: `${seaKo(L.s)}의 적 플레이어 국가 ${L.prs.length}곳` }; };
BJ["navalBattle.hits"] = x => { const L = seaFoes(x); if (!L || !L.prs.length) return null; const bots = L.prs.filter(isBotR);
  return { v: bots.length === L.prs.length, rows: foeRows(L.s, L.prs), why: bots.length === L.prs.length ? "상대가 모두 봇입니다." : "상대에 인간 플레이어가 있습니다." }; };
BJ["navalBattle.bvbWin"] = x => { const L = seaFoes(x); if (!L) return null; const me = navDice(L.B, L.s), foes = L.prs.filter(isBotR);
  /* 굴린 대포 결과 수를 넣으면 명중을 더해 어느 쪽인지 알려 준다 (flags.navH[국가]) */
  const H = (F() && F().flags.navH) || {}, all = [L.B, ...foes], tot = R => (H[R] || 0) + navDice(R, L.s).auto, entered = all.every(R => H[R] != null);
  const mine = tot(L.B), best = Math.max(...foes.map(tot)), opt = !entered || !foes.length ? undefined : mine > best ? 0 : mine < best ? 1 : 2;
  const step = R => `<div class="field nav-h"><span class="label">${esc(realmKo(R))}봇이 굴린 대포 결과</span><span class="mp-step"><button type="button" data-navh="${esc(R)}" data-v="-1"${H[R] != null && H[R] <= 0 ? " disabled" : ""}>−</button><b class="mono">${H[R] != null ? H[R] : "–"}</b><button type="button" data-navh="${esc(R)}" data-v="1">+</button></span><small>명중 ${H[R] != null ? tot(R) : "?"} (확정 ${navDice(R, L.s).auto} 포함)</small></div>`;
  return { lead: "명중 비교 — 굴린 대포 결과를 넣으면 계산합니다", rows: [{ k: `${realmKo(L.B)}봇`, v: navDiceV(me), s: me.txt }, ...foes.map(R => { const d = navDice(R, L.s); return { k: `${realmKo(R)}봇`, v: navDiceV(d), s: d.txt }; })],
    opt, extra: all.map(step).join("") + (opt != null ? `<p class="nhint">${opt === 2 ? `명중 ${mine} : ${best} 동률 — ‘동률’을 골라 다시 굴리세요.` : `명중 ${mine} : ${best} — ${opt === 0 ? `${realmKo(L.B)}봇 승리` : `${realmKo(L.B)}봇 패배`}`}</p>` : ""),
    why: "명중 = 굴린 대포 결과 수 + 확정 명중. 명중이 적게 나온 봇의 함선을 제거하고, 동률이면 다시 굴립니다. 아군으로 참전한 NPR 함선 2척마다 확정 명중 1도 더합니다(앱은 모름)." }; };
/* 결과에 따라 진 봇의 함선을 보드 상태에서 치운다 · 다시 굴리면 넣은 결과를 지운다 */
STEP_APPLY["navalBattle.bvbWin"] = (x, f, B, next) => { const L = seaFoes(x); if (!L || !B) return; if (next === "win") L.prs.filter(isBotR).forEach(R => setUnits(L.s, R, 0)); else if (next === "lose") setUnits(L.s, B, 0); };
STEP_APPLY["navalBattle.bvbRe"] = (x, f) => { delete f.navH; };
/* 인간 플레이어와의 해상 전투: 봇만 굴린다 */
BJ["navalBattle.cards"] = x => { const L = seaFoes(x); if (!L) return null; const d = navDice(L.B, L.s), H = L.prs.filter(R => !isBotR(R));
  return { lead: `전투 해상 구역: ${seaKo(L.s)}`, rows: [{ k: `${realmKo(L.B)}봇`, v: navDiceV(d), s: d.txt }], why: `명중 = 굴린 대포 수 + 확정 명중.${H.length ? " 인간 플레이어가 제독이 있거나 전투 행동을 했다면 주사위를 1개 덜 굴립니다(확정 명중은 그대로)." : ""} 아군으로 참전한 NPR 함선 2척마다 확정 명중 1도 더합니다(앱은 모름).` }; };
BJ["navalBattle.hShips"] = x => { const L = seaFoes(x); if (!L) return null; const H = L.prs.filter(R => !isBotR(R)), n = H.reduce((a, R) => a + unitsAt(L.s, R), 0);
  return { v: n > 0, rows: foeRows(L.s, H), why: `${seaKo(L.s)}에 남은 인간 플레이어 함선 ${n}척 — 사상자를 보드 상태에 반영한 뒤 기준입니다.` }; };
BJ["navalBattle.nprRes"] = x => { const s = battleSea(x); if (!s) return null; const B = natRealm(x.actor), p = portsNear(B, s);
  return { lead: `기준: 대포 ${p + 2}개 이상이면 봇 패배`, rows: [{ k: "인접한 봇 항구", v: `${p}개`, s: `${seaKo(s)}에 면한 봇 항구(대규모 지방은 2개로 셈)` }], why: "굴린 대포 수가 기준 이상이면 예입니다." }; };
/* ---------- 평화 처리: 전쟁 하나의 단계 (규칙서 29쪽) ---------- */
const warFoe = (w, B) => w === "npr" ? warTop(bx().nw[B] || "") : w.startsWith("bot:") ? natRealm(w.slice(4)) : (keyRealm(w) || "");
function totalWin(X, Y) {
  if (!Y) return false;
  if (!isPRRealm(Y)) { const all = provsOf(Y), cap = realmCapital(Y), capOcc = cap.length && cap.every(en => provState(en).occ === X), t = taxOf(all.filter(({ st }) => st.occ === X)), base = bx().prewar[Y] != null ? bx().prewar[Y] : taxOf(all); return !!capOcc && t * 2 >= base; }
  return provsOf(Y).every(({ st }) => st.occ === X) && landUnits(Y, true) === 0;
}
function warStage(A, E) {
  if (!E) return { k: "", why: "상대 NPR 미기록" };
  const a = occOf(E, A), b = occOf(A, E);
  if (!a.length && !b.length) return { k: "auto", why: "양측 모두 점령한 지방 없음" };
  if (totalWin(A, E)) return { k: "total", why: `${realmKo(A)}의 완전한 승리` };
  if (isPRRealm(E) && totalWin(E, A)) return { k: "total", why: `${realmKo(E)}의 완전한 승리` };
  return { k: "rest", why: `점령 ${realmKo(A)} ${a.length}곳 · ${realmKo(E)} ${b.length}곳` };
}
const STAGE_KO = { auto: "자동 무조건 평화", total: "완전한 승리", rest: "미종식 전쟁" };
/* 봇 한 명의 전쟁 목록과 단계 */
function botWarRows(g, id, B) {
  const ws = warsOf(g, id), rows = ws.map(w => { const E = warFoe(w, B), st = warStage(B, E); return { w, E, st }; });
  /* v75: NPR 전쟁(관계에 기록한 전쟁, 없으면 선포 때 기억한 NPR) */
  const b = g.botPlayers.find(o => botId(o.nation) === id);
  if (b && b.nprWar && !ws.includes("npr")) { const L = botNprWars(B, g); (L.length ? L : [""]).forEach(E => rows.push({ w: "npr", E, st: warStage(B, E) })); }
  return rows;
}
const peaceSeenKey = x => `${x.f.peaceStage || "-"}:${x.actor}`;
STEP_APPLY["peace.enemy"] = (x, f) => { const r = optRole(f.enemy) || "npr", k = `${f.peaceStage || "-"}:${x.actor}`; f.peaceSeen = { ...(f.peaceSeen || {}) }; f.peaceSeen[k] = [...new Set([...(f.peaceSeen[k] || []), r])]; };
BJ["peace.enemy"] = x => { const B = natRealm(x.actor), L = botWarRows(x.g, botId(x.actor), B), stg = x.f.peaceStage, seen = ((x.f.peaceSeen || {})[peaceSeenKey(x)]) || [];
  if (!L.length) return { why: "기록된 전쟁이 없습니다." };
  return { lead: stg ? `이번 단계: ${STAGE_KO[stg]}` : "봇의 전쟁", rows: L.map(o => ({ k: o.E ? realmKo(o.E) : "NPR(미기록)", v: o.st.k ? STAGE_KO[o.st.k] : "모름", s: `${o.st.why}${seen.includes(o.w) ? " · 이 단계에서 이미 처리함" : ""}`, tone: !seen.includes(o.w) && (!stg || o.st.k === stg || stg === "rest") ? "ok" : "no" })), why: "초록 줄이 이 단계에서 처리할 전쟁입니다(보드 상태의 점령 기준)." }; };
BJ["peace.whiteOk"] = x => { const e = x.f.enemy; if (!e) return null;
  if (e.type === "npr") return { v: true, why: "NPR은 무조건 평화를 항상 받아들입니다." };
  if (e.type === "human") return { why: "인간 플레이어가 정합니다." };
  const B = natRealm(x.actor), E = natRealm(e.nation), occT = (R, by) => taxOf(occOf(R, by)), enforce = armySize(E) > armySize(B) && occT(B, E) > occT(E, B);
  const u = unrestOf(E).filter(({ p }) => claimAt(p.r, E) !== "claim").length, ok = !enforce && u >= 2;
  return { v: ok, rows: [{ k: "평화 집행", v: enforce ? "할 수 있음" : "할 수 없음", s: `${realmKo(E)} 군대 ${armySize(E)} : 봇 ${armySize(B)} · 점령한 조세 가치 ${occT(B, E)} : ${occT(E, B)}`, tone: enforce ? "no" : "ok" }, { k: "영유권 없는 지역의 소요", v: `${u}개`, s: "2 이상이어야 받아들임", tone: u >= 2 ? "ok" : "no" }], why: "적 봇은 평화를 집행할 수 없고 자신의 영유권이 없는 지역에 소요가 2 이상이면 받아들입니다." }; };
BJ["peace.keepOk"] = x => { const e = x.f.enemy; if (!e) return null;
  if (e.type === "human") return { why: "인간 플레이어가 정합니다." };
  if (e.type !== "bot") return null;
  const B = natRealm(x.actor), E = natRealm(e.nation), a = armySize(B), b = armySize(E), t1 = taxOf(occOf(E, B)), t2 = taxOf(occOf(B, E)), ok = a === b && t1 === t2;
  return { v: ok, rows: [{ k: "군대 규모", v: `${a} : ${b}`, tone: a === b ? "ok" : "no" }, { k: "점령한 조세 가치", v: `${t1} : ${t2}`, tone: t1 === t2 ? "ok" : "no" }], why: "적 봇은 양쪽 군대 규모가 같고 양쪽이 점령한 지방의 조세 가치가 같을 때만 받아들입니다." }; };
BJ["peace.more"] = x => { const B = natRealm(x.actor), stg = x.f.peaceStage, seen = ((x.f.peaceSeen || {})[peaceSeenKey(x)]) || [];
  const L = botWarRows(x.g, botId(x.actor), B).filter(o => !seen.includes(o.w) && (!stg || stg === "rest" || o.st.k === stg));
  return { v: L.length > 0, rows: L.map(o => ({ k: o.E ? realmKo(o.E) : "NPR(미기록)", v: o.st.k ? STAGE_KO[o.st.k] : "모름", s: o.st.why })), why: L.length ? "아직 처리하지 않은 전쟁입니다." : `${stg ? `이 단계(${STAGE_KO[stg]})에서 ` : ""}처리할 전쟁이 남아 있지 않습니다(이번 평화 처리에서 고른 적은 뺌).` }; };
/* 라운드 종료 평화 처리 1–3단계: 플레이어마다 그 단계의 전쟁 (flows.js peaceCandidates가 선택지에 표시) */
function stageWarsOf(g, id, stage) {
  let R = "", rows = [];
  if (id.startsWith("bot:")) { R = natRealm(id.slice(4)); rows = botWarRows(g, id, R); }
  else { R = keyRealm(id); rows = warsOf(g, id).filter(w => w.startsWith("bot:")).map(w => { const E = natRealm(w.slice(4)); return { w, E, st: warStage(R, E) }; }); }
  return rows.filter(o => stage === "rest" ? true : o.st.k === stage);
}
["d1", "d2", "d3"].forEach((n, i) => { const stage = ["auto", "total", "rest"][i]; BJ[`round.${n}`] = x => {
  const L = peaceCandidates(x, stage).filter(o => o.v !== "done"); if (!L.length) return { v: undefined, why: "이 단계에서 처리할 전쟁이 없습니다." };
  return { lead: `${STAGE_KO[stage]} 단계`, rows: L.map(o => { const W = stageWarsOf(x.g, o.v, stage); return { k: o.label, v: W.length ? `${W.length}건` : "없음", s: W.map(w => `${w.E ? realmKo(w.E) : "NPR"}: ${w.st.why}`).join(" · ") || "이 단계의 전쟁 없음", tone: W.length ? "ok" : "no" }; }),
    why: "선 플레이어부터 시계 방향입니다. 초록 줄의 플레이어를 차례대로 고르세요(보드 상태의 점령 기준, 완전한 승리는 전쟁 전 NPR 전력 기록을 씀)." }; }; });

/* ================================================================ v63: 넘길 때 보드 상태에 자동 반영
   규칙으로 결과가 정해지는 단계는 ‘보드 반영’ 탭을 열지 않아도 넘길 때 반영한다(이전 단계·행동 취소로 되돌아감).
   - 같은 단계에서 보드 반영 탭으로 직접 반영했으면(flags.apDone) 다시 하지 않는다.
   - 군대 배치·이동은 그 단계에서 ‘보드에 반영’ 단추를 눌렀거나 지도 도구로 군대를 직접 옮겼으면 하지 않는다.
   - 지원군 요청은 ‘보드에 반영’ 단추를 누르지 않았을 때만. */
const AP_AUTO = new Set(["siege.doSiege", "land.assaultDo", "diplomacy.annex", "peace.annex", "peace.surrDo", "peace.returnAll", "convert.conv", "unrest.rm", "spy.add2", "event.devDo"]);
const PLACE_AUTO = new Set(["military.placeNear", "military.move", "military.retreat", "defend.placeBig", "defend.placeSmall", "defend.placeSafe", "defend.placeEnemy"]);
const CTA_AUTO = { "military.allyRm": "atk", "dowd.allyRm": "def", "dowj.jAllyRm": "def" };
const AP_KO = Object.fromEntries(AP_ACTS.map(a => [a[0], a[1]]));
function assaultProvs(x) {
  const B = natRealm(x.actor), r = (F() && F().flags.landReg) || armyReg(B); if (!r) return [];
  const E = enemyRealms(x).list.filter(R => !isPRRealm(R));
  return MX.R[r].provs.filter(p => PV[p.en] && E.includes(provState(p.en).own) && provState(p.en).occ !== B).map(p => p.en);
}
function apAutoPlan(dk, x) {
  if (dk === "land.assaultDo") { const pre = assaultProvs(x); return pre.length ? { act: "occupy", actor: natRealm(x.actor), pre } : null; }
  const P = AP_FLOW[dk] ? AP_FLOW[dk](x) : null;
  if (!P || !(P.pre || []).length) return null;
  if (AP_NEED_ACTOR.has(P.act) && !P.actor) return null;
  if (P.act === "convert" && !P.rel) return null;
  return P;
}
/* 지역 개종 뒤 소요(규칙서 14쪽): 개종한 지역의 봇 도시 한 곳 — 봇에게 해가 되므로 소요 없는 도시 중 조세 가치가 낮은 곳, 그다음 정렬 순 */
function convUnrestCity(P) {
  const sps = new Set(P.pre.map(en => relSpace(PV[en].r)));
  const L = bAll().filter(({ p, st }) => st.own === P.actor && st.size && !st.occ && !st.unrest && sps.has(relSpace(p.r))).map(({ p }) => p.en);
  return sortRule(L, [en => -provTaxNow(en)])[0] || "";
}
function apAutoText(P) {
  if (P.act === "convert") { const u = convUnrestCity(P); return `지역 개종 ${[...new Set(P.pre.map(en => relSpace(PV[en].r)))].map(spaceLabel).join(", ")} → ${RK(P.rel)}${u ? ` · 소요 ${bName(u)}(개종한 봇 도시 1곳 — 반군 주사위는 직접)` : ""}`; }
  if (P.act === "occupy") return `공성·점령 (${realmKo(P.actor)}) ${bList(P.pre.map(en => `${bName(en)}: ${siegeOutcome(en, P.actor)}`), 5)}`;
  return `${AP_KO[P.act] || P.act} ${bList(P.pre.map(bName), 5)}${P.act === "annex" || P.act === "occupy" ? ` (${realmKo(P.actor)})` : ""}`;
}
function apAutoRun(dk, x) {
  const P = apAutoPlan(dk, x); if (!P) return "";
  if (P.act === "convert") { const u = convUnrestCity(P); [...new Set(P.pre.map(en => relSpace(PV[en].r)))].forEach(sp => convertSpace(sp, P.rel)); if (u) setProv(u, "unrest", 1); }
  else P.pre.forEach(en => apApplyOne(en, P.act, P.actor));
  /* 합병 뒤 정리: 외교 합병 — 대상의 종속국은 독립 NPR로 분리, 대상과의 동맹·왕실 결혼 기록은 치움 / 평화 합병 — 점령당하지 않은 적의 종속국은 NPR로 분리 */
  if (dk === "diplomacy.annex" && P.target) { bAll().forEach(({ p, st }) => { if (st.vas === P.target) setProv(p.en, "vas", ""); }); nprFoesOf(P.target).forEach(R => setNprWar(P.target, R, false, true)); delete bx().rel[P.target]; }
  if (dk === "peace.annex" && P.target) { bAll().forEach(({ p, st }) => { if (st.vas === P.target && st.own !== P.target && !st.occ) setProv(p.en, "vas", ""); }); if (!isPRRealm(P.target) && !provsOf(P.target).some(({ st }) => st.own === P.target)) nprFoesOf(P.target).forEach(R => setNprWar(P.target, R, false, true)); }
  mapSave();
  return apAutoText(P);
}
function ctaAutoRun(x, mode) {
  const P = ctaRmPlan(x, mode), B = natRealm(x.actor); if (!P.L.length) return "";
  P.L.forEach(N => setRel(N, B, "a", 2));
  P.steps.forEach(([rid, kind, t]) => { if (kind === "imp") setImp(rid, impAt(rid) - t); else setInf(rid, B, infAt(rid, B) - t); });
  const fl = F().flags; fl.ctaImp = { ...(fl.ctaImp || {}), [mode]: P.imp };
  return `${P.L.map(realmKo).join("·")} 활성 동맹 · 영향력 ${P.imp + P.inf}개 제거`;
}
function autoOnStep(dk, x) {
  if (!bHasData()) return;
  const f = F().flags;
  if (AP_AUTO.has(dk)) { if (f.apDone === dk) delete f.apDone; else apAutoRun(dk, x); }
  if (PLACE_AUTO.has(dk) && x.actor) {
    const B = natRealm(x.actor), fp = f.placeFp && f.placeFp[dk];
    if (fp == null || fp === armyFp(B)) { const to = placeTarget(dk, x); if (to) moveArmy(B, to); }
    if (f.placeFp) delete f.placeFp[dk];
  }
  if (CTA_AUTO[dk] && x.actor) { const mode = CTA_AUTO[dk]; if (!(f.ctaImp && f.ctaImp[mode] != null)) ctaAutoRun(x, mode); }
}
/* 넘기면 무엇을 반영하는지 단계 본문에 적는다 */
function autoNoteHTML(chart, node, x) {
  if (!mapToolsOn || !bHasData() || !F() || F().result) return "";
  const dk = `${chart}.${node}`, f = F().flags; let t = "";
  try {
    if (AP_AUTO.has(dk)) { if (f.apDone === dk) t = "보드 반영 탭으로 이미 반영했습니다 — 넘길 때 다시 반영하지 않습니다."; else { const P = apAutoPlan(dk, x); t = P ? `넘기면 보드 상태에 자동 반영: ${apAutoText(P)}. 다르게 하려면 ‘보드 반영’ 탭에서 직접 반영하세요(그러면 자동 반영은 건너뜀).` : "보드 상태로는 자동으로 반영할 지방이 정해지지 않습니다. 필요하면 ‘보드 반영’ 탭에서 직접 반영하세요."; } }
    else if (PLACE_AUTO.has(dk) && x.actor) { const B = natRealm(x.actor), fp = f.placeFp && f.placeFp[dk], j = BJ[dk] && BJ[dk](x); if (fp != null && fp !== armyFp(B)) t = "이 단계에서 봇 군대를 이미 옮겼습니다 — 넘길 때 다시 옮기지 않습니다."; else if (j && j.act) t = `넘기면 보드 상태에 자동 반영: ${j.act.label.replace(/^보드에 반영: /, "")}. 다른 곳이라면 판단 상자의 ‘군대를 놓을 지역’에서 고르세요.`; else if (j && j.pick) t = "넘겨도 봇 군대를 옮기지 않습니다(‘군대를 놓을 지역’에서 고를 수 있음)."; }
    else if (CTA_AUTO[dk] && x.actor) { const mode = CTA_AUTO[dk]; if (!(f.ctaImp && f.ctaImp[mode] != null)) { const P = ctaRmPlan(x, mode); if (P.L.length) t = `넘기면 보드 상태에 자동 반영: ${P.L.map(realmKo).join("·")}을 활성 동맹으로 뒤집고 봇 영향력 ${P.imp + P.inf}개를 치웁니다.`; } }
    else if (dk === "colonize.place" && x.actor) { const rid = colonyPick(natRealm(x.actor)); t = rid ? `넘기면 보드 상태에서 봇의 식민지 영유권이 있는 영토 ${regKo(rid)}에 봇 소도시를 놓고 영유권을 치웁니다(봇 지방에 인접한 곳 → 항구 순).` : "보드 상태에 봇의 식민지 영유권(영토의 영유권)이 없어, 넘기면 ‘위치 미정 먼 대륙 소도시’를 1 늘립니다(조세 수입·인력 계산에 씀). 어느 영토인지 알면 지도에서 그 영토에 봇 도시를 놓고 위치 미정 수를 줄이세요."; }
    else if (dk === "human.qOff" && f.peaceBot) { const B = natRealm(f.peaceBot), r = armyReg(B); if (r) t = keepArmy(B) ? `${regKo(r)}의 봇 지방에 소요나 반군 도시가 있어 군대를 그대로 둡니다.` : `넘기면 ${regKo(r)}의 봇 군대를 지도에서 치워 봇 매트로 옮깁니다.`; }
    else if (dk === "round.e") { const n = Object.values(bx().rel).reduce((a, o) => a + Object.values(o).filter(r => r.m === 2).length, 0); if (n) t = `넘기면 보드 상태의 계승 분쟁 면 왕실 결혼 ${n}개를 결혼 면으로 뒤집습니다.`; }
  } catch (e) { return ""; }
  return t ? `<p class="nhint auto-note">${esc(t)}</p>` : "";
}
/* 식민화: 식민지 영유권 하나를 소규모 지방으로 → 먼 대륙 소도시 +1 */
STEP_APPLY["colonize.place"] = (x, f, B) => { if (!B) return; const rid = colonyPick(B); if (rid) { const en = MX.R[rid].provs[0].en; setProv(en, "own", B); setProv(en, "size", 1); setClaim(rid, B, ""); return; } const c = (bx().farC[B] || [0, 0]).slice(); c[0] = (c[0] || 0) + 1; bx().farC[B] = c; };
/* 인간 플레이어와의 평화로 봇의 전쟁이 모두 끝남 → 봇 군대를 지도에서 치움(소요·반군 도시가 있는 지역이면 그대로) */
STEP_APPLY["human.qOff"] = (x, f) => { if (!f.peaceBot) return; const B = natRealm(f.peaceBot); if (armyReg(B) && !keepArmy(B)) armyToMat(B); };
/* 3페이즈 E: 계승 분쟁 면 왕실 결혼을 모두 결혼 면으로 */
STEP_APPLY["round.e"] = () => { const b = bx(); Object.entries(b.rel).forEach(([N, o]) => Object.entries(o).forEach(([R, r]) => { if (r.m === 2) setRel(N, R, "m", 1); })); };

/* ================================================================ v65: 영향력·토큰 변화 강조
   단계를 넘기면 보드 상태가 어떻게 바뀌는지(영향력·제국 영향력·영유권·핵심 토큰·동맹·왕실 결혼)를
   ‘미리 넘겨 보고 되돌리는’ 방식으로 계산해 단계 본문에 크게 보여 준다 — 실제로 넘길 때와 같은 코드를 쓰므로 미리 보기와 반영이 어긋나지 않는다.
   넘긴 뒤에는 실제로 바뀐 것을 다음 단계 위쪽(‘방금 보드에 반영’)과 지난 단계 목록에 남긴다. */
const CHG_KEYS = ["inf", "imp", "cl", "rel"];
const CHG_CL = { "": "없음", claim: "영유권", core: "핵심 토큰" }, CHG_RA = ["없음", "동맹", "활성 동맹"], CHG_RM = ["없음", "왕실 결혼", "계승 분쟁"];
function chgDiff(pre, post) {
  const out = [], ks = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])], o = (m, k) => (m || {})[k] || {};
  ks(pre.inf, post.inf).forEach(rid => { const a = o(pre.inf, rid), b = o(post.inf, rid); ks(a, b).forEach(R => { const f = a[R] || 0, t = b[R] || 0; if (f !== t) out.push({ t: "inf", rid, R, from: f, to: t, d: t - f }); }); });
  ks(pre.imp, post.imp).forEach(rid => { const f = (pre.imp || {})[rid] || 0, t = (post.imp || {})[rid] || 0; if (f !== t) out.push({ t: "imp", rid, from: f, to: t, d: t - f }); });
  ks(pre.cl, post.cl).forEach(rid => { const a = o(pre.cl, rid), b = o(post.cl, rid); ks(a, b).forEach(R => { const f = a[R] || "", t = b[R] || ""; if (f !== t) out.push({ t: "cl", rid, R, from: f, to: t, d: !f ? 1 : !t ? -1 : 0 }); }); });
  ks(pre.rel, post.rel).forEach(N => { const a = o(pre.rel, N), b = o(post.rel, N); ks(a, b).forEach(R => { const f = a[R] || {}, t = b[R] || {};
    [["a", "ra"], ["m", "rm"]].forEach(([k, tt]) => { const fv = f[k] || 0, tv = t[k] || 0; if (fv !== tv) out.push({ t: tt, N, R, rid: capRegion(N), from: fv, to: tv, d: !fv ? 1 : !tv ? -1 : 0 }); }); }); });
  /* 같은 지역끼리 모으고, 지역 안에서는 영향력 → 제국 영향력 → 영유권 → 동맹 순 */
  const ord = { inf: 0, imp: 1, cl: 2, ra: 3, rm: 4 }, first = {};
  out.forEach((c, i) => { const k = c.rid || c.N; if (first[k] == null) first[k] = i; });
  return out.sort((a, b) => (first[a.rid || a.N] - first[b.rid || b.N]) || (ord[a.t] - ord[b.t]));
}
const chgPick = b => Object.fromEntries(CHG_KEYS.map(k => [k, JSON.parse(JSON.stringify(b[k] || {}))]));
/* 넘기기 전 snapshot(bsnap)과 지금 보드의 차이 */
function chgFromSnap(bs) { if (!bs || !state.game || !state.game.board) return []; return chgDiff(chgPick(bs), chgPick(bx())); }
/* 이 단계를 next로 넘겼을 때의 보드 변화 (보드·flags는 그대로 되돌린다) */
const chgMay = dk => !!(STEP_APPLY[dk] || AP_AUTO.has(dk) || CTA_AUTO[dk] || CORE_NODES[dk]);
function boardDry(chart, nodeId, next, num) {
  if (!state.game || !bHasData() || !F() || F().result) return [];
  const b = bx(), fl = F().flags, keys = Object.keys(b), bS = {}, fS = {};
  keys.forEach(k => { bS[k] = JSON.stringify(b[k]); });
  Object.keys(fl).forEach(k => { fS[k] = JSON.stringify(fl[k]); });
  const pre = chgPick(b), undo = bjUndo;
  let post = null;
  bDry++;
  try {
    const x = ctx(), node = curNode();
    if (node && node.t === "num" && typeof num === "number") { x.__num = num; if (node.store) fl[node.store] = num; }
    boardOnStep0(chart, nodeId, x, next);
    post = chgPick(b);
  } catch (e) { post = null; }
  finally {
    bDry--;
    Object.keys(b).forEach(k => { if (!(k in bS)) delete b[k]; });
    keys.forEach(k => { if (JSON.stringify(b[k]) !== bS[k]) { if (bS[k] === undefined) delete b[k]; else b[k] = JSON.parse(bS[k]); } });
    Object.keys(fl).forEach(k => { if (!(k in fS)) delete fl[k]; });
    Object.keys(fS).forEach(k => { if (JSON.stringify(fl[k]) !== fS[k]) { if (fS[k] === undefined) delete fl[k]; else fl[k] = JSON.parse(fS[k]); } });
    bjUndo = undo;
  }
  return post ? chgDiff(pre, post) : [];
}
const chgWho = R => { const p = state.game ? gamePRs().find(q => q.realm === R) : null; return p ? p.label : realmKo(R); };
/* 한 줄: [큰 부호·수] [지역 / 무엇이] [전 → 후] */
function chgRow(c) {
  const cls = c.d > 0 ? "add" : c.d < 0 ? "rm" : "flip";
  let n, what, v;
  if (c.t === "inf") { n = (c.d > 0 ? "+" : "−") + Math.abs(c.d); what = `${chgWho(c.R)} 영향력 ${c.d > 0 ? "놓기" : "제거"}`; v = `${c.from} → ${c.to}`; }
  else if (c.t === "imp") { n = (c.d > 0 ? "+" : "−") + Math.abs(c.d); what = `제국 영향력 ${c.d > 0 ? "놓기" : "제거"}`; v = `${c.from} → ${c.to}`; }
  else if (c.t === "cl") { n = c.d > 0 ? "+" : c.d < 0 ? "−" : "↻"; what = `${chgWho(c.R)} ${c.d > 0 ? `${CHG_CL[c.to]} 놓기` : c.d < 0 ? `${CHG_CL[c.from]} 제거` : `${CHG_CL[c.from]} → ${CHG_CL[c.to]}`}`; v = ""; }
  else { const K = c.t === "ra" ? CHG_RA : CHG_RM; n = c.d > 0 ? "+" : c.d < 0 ? "−" : "↻"; what = `${realmKo(c.N)}–${chgWho(c.R)} ${c.d > 0 ? `${K[c.to]} 토큰 놓기` : c.d < 0 ? `${K[c.from]} 토큰 제거` : `${K[c.from]} → ${K[c.to]} (뒤집기)`}`; v = ""; }
  const where = c.t === "ra" || c.t === "rm" ? (c.rid ? (regKo(c.rid) === realmKo(c.N) ? `${regKo(c.rid)} (수도 지역)` : `${regKo(c.rid)} · ${realmKo(c.N)} 수도`) : realmKo(c.N)) : regKo(c.rid);
  return `<li class="${cls}"><span class="chg-n">${esc(n)}</span><span class="chg-w"><b>${esc(where)}</b><small>${esc(what)}</small></span>${v ? `<span class="chg-v">${esc(v)}</span>` : ""}</li>`;
}
/* 머리줄 요약: 영향력 +3 · 영향력 −2 … */
function chgSum(L) {
  const s = {}, add = (k, n) => { s[k] = (s[k] || 0) + n; };
  L.forEach(c => {
    if (c.t === "inf" || c.t === "imp") add(`${c.t === "imp" ? "제국 영향력" : "영향력"}|${c.d > 0 ? "add" : "rm"}`, Math.abs(c.d));
    else if (c.t === "cl") add(`${c.d > 0 ? CHG_CL[c.to] : c.d < 0 ? CHG_CL[c.from] : CHG_CL[c.to]}|${c.d > 0 ? "add" : c.d < 0 ? "rm" : "flip"}`, 1);
    else add(`${c.t === "ra" ? "동맹" : "왕실 결혼"}|${c.d > 0 ? "add" : c.d < 0 ? "rm" : "flip"}`, 1);
  });
  return Object.entries(s).map(([k, n]) => { const [w, t] = k.split("|"); return { w, t, n, txt: t === "flip" ? `${w} 뒤집기 ${n}` : `${w} ${t === "add" ? "+" : "−"}${n}` }; });
}
const chgShort = L => chgSum(L).map(o => o.txt).join(" · ");
const chgWhere = L => [...new Set(L.map(c => c.rid ? regKo(c.rid) : realmKo(c.N)))];
let chgMapList = {};
function chgBoxHTML(L, title, kind, id) {
  if (!L || !L.length) return "";
  const key = `c${Object.keys(chgMapList).length}`; chgMapList[key] = L;
  const pills = chgSum(L).map(o => `<span class="chg-pill ${o.t}">${esc(o.txt)}</span>`).join("");
  const hasReg = L.some(c => c.rid && (MX.R[c.rid]));
  return `<div class="ichg ${kind}"${id ? ` id="${id}"` : ""} role="status"><div class="chg-h"><b>${esc(title)}</b><span class="chg-sum">${pills}</span></div><ul>${L.map(chgRow).join("")}</ul>${hasReg ? `<button type="button" class="mp-mini chg-map" data-chgmap="${key}">지도에서 위치 보기</button>` : ""}</div>`;
}
/* 단계 본문: 넘기면 바뀌는 것 */
function chgPrevHTML(node, x, num) {
  if (!mapToolsOn || !node || !bHasData() || !F() || F().result) return "";
  const chart = topFrame().chart, nid = F().node, dk = `${chart}.${nid}`;
  if (!chgMay(dk)) return "";
  try {
    if (node.t === "q") {
      const Y = boardDry(chart, nid, node.yes), N = boardDry(chart, nid, node.no), same = JSON.stringify(Y) === JSON.stringify(N);
      if (same) return chgBoxHTML(Y, "넘기면 보드에 반영", "prev", "chgPrev");
      return `<div class="chg-two" id="chgPrev">${chgBoxHTML(Y, "‘예’로 넘기면 보드에 반영", "prev")}${chgBoxHTML(N, "‘아니오’로 넘기면 보드에 반영", "prev")}</div>`;
    }
    if (node.t === "num") {
      if (num == null) { const def = typeof node.def === "function" ? node.def(x) : (node.def !== undefined ? node.def : 0); num = Math.max(numBound(node, "min", x, 0), Math.min(numBound(node, "max", x, 20), def)); }
      const L = boardDry(chart, nid, node.next, num);
      return L.length ? chgBoxHTML(L, `${num}(으)로 답하고 넘기면 보드에 반영`, "prev", "chgPrev") : `<div id="chgPrev"></div>`;
    }
    if (["do", "income", "colonists"].includes(node.t)) return chgBoxHTML(boardDry(chart, nid, node.next), "넘기면 보드에 반영", "prev", "chgPrev");
  } catch (e) { return ""; }
  return "";
}
/* 입력 단계: 숫자를 바꾸면 미리 보기도 다시 */
function chgPrevNum(v) {
  const el = $("chgPrev"); if (!el || !F() || F().result) return;
  const node = curNode(); if (!node || node.t !== "num") return;
  const h = chgPrevHTML(node, ctx(), v);
  el.outerHTML = h || `<div id="chgPrev"></div>`;
}
/* 다음 단계 위쪽: 방금(마지막으로 직접 넘긴 단계와 그 뒤 앱이 자동으로 넘긴 단계) 보드에 반영한 것 */
function chgDoneHTML() {
  const f = F(); if (!mapToolsOn || !f || !f.trail.length) return "";
  const L = [];
  for (let i = f.trail.length - 1; i >= 0; i--) { const s = f.trail[i]; if (s.chg) L.unshift(...s.chg); if (!s.auto) break; }
  return chgBoxHTML(L, "방금 보드에 반영함", "done");
}
/* 지도에서 위치 보기: 지역 찾기 탭에 바뀐 지역을 배지(+2 / −1)로 표시 */
function chgRoles(L) {
  const R = {};
  L.forEach(c => {
    const rid = c.rid; if (!rid || !MX.R[rid]) return;
    const o = R[rid] = R[rid] || { add: 0, rm: 0, flip: 0, parts: [] };
    if (c.t === "inf" || c.t === "imp") { o[c.d > 0 ? "add" : "rm"] += Math.abs(c.d); }
    else o[c.d > 0 ? "add" : c.d < 0 ? "rm" : "flip"] += 1;
  });
  Object.values(R).forEach(o => { o.cls = o.add && !o.rm ? "chgadd" : o.rm && !o.add ? "chgrm" : "chgmix"; o.badge = [o.add ? "+" + o.add : "", o.rm ? "−" + o.rm : "", !o.add && !o.rm && o.flip ? "↻" : ""].filter(Boolean).join("/"); });
  return R;
}
function chgOpenMap(key) {
  const L = chgMapList[key]; if (!L) return;
  if (typeof lookSt !== "undefined") { lookSt.id = null; lookSt.prov = null; }
  const R = chgRoles(L), ids = Object.keys(R);
  mvChg = { L, R };
  if (ids.length) { const xs = ids.map(id => mObj(id)).filter(Boolean); if (xs.length) { const x0 = Math.min(...xs.map(o => o.x)), x1 = Math.max(...xs.map(o => o.x)), y0 = Math.min(...xs.map(o => o.y)), y1 = Math.max(...xs.map(o => o.y)); mvCenterOnXY((x0 + x1) / 2, (y0 + y1) / 2, Math.max(1500, (x1 - x0) * 1.6, (y1 - y0) * 2.2)); } }
  openMapTools("look", { keepChg: true });
}
function chgBannerHTML() {
  if (!mvChg) return "";
  return `<div class="chg-ban"><span><b>바뀌는 지역</b> ${esc(chgWhere(mvChg.L).join(", "))}</span><span class="small muted">초록 +는 놓기, 빨강 −는 제거</span><button type="button" class="mp-mini" data-chgoff="1">표시 끄기</button></div>`;
}

/* ================================================================ v68: 핵심 지방 · 먼 대륙 지방
   핵심 지방(규칙서 3·21쪽 7.6): 방패에 그려진 깃발의 국가. 그 지역의 핵심 토큰, 그 지방의 DNPR 토큰이 깃발보다 우선한다.
   - 핵심 토큰이 있는 지역의 지방은 그 PR만의 핵심 지방. 핵심 토큰을 놓으면 그 지역의 DNPR 토큰·다른 핵심 토큰을 치운다.
   - DNPR 토큰(규칙서 35쪽)은 그 DNPR의 핵심(깃발보다 우선). PR의 핵심 지방에는 놓을 수 없고, PR이 합병·종속화해도 도시 밑에 남는다.
   - 더치 핵심 지방(규칙서 5쪽): 깃발 뒤에 네덜란드 깃발이 함께 그려진 지방은 네덜란드의 핵심이기도 하다.
   - 영토(먼 대륙의 동그라미 숫자, 규칙서 4쪽)는 누구의 핵심 지방도 아니다 — 식민지가 돼도 그대로.
   - 1444 면이 아닌 게임은 인쇄된 깃발 자료가 없어 토큰으로 정해진 것만 안다. */
const CORE_KO = { token: "핵심 토큰", dnpr: "DNPR 토큰", flag: "인쇄된 깃발", dutch: "더치 핵심 지방 — 깃발 뒤의 네덜란드 깃발" };
function coreList(en, o = {}) {
  const p = PV[en]; if (!p) return [];
  const cl = bx().cl[p.r] || {}, F = Object.keys(cl).filter(R => cl[R] === "core");
  if (F.length) return F.map(R => ({ R, k: "token" }));
  const st = provState(en);
  if (st.dn && !o.noDn) return [{ R: st.dn, k: "dnpr" }];
  if (p.terr || boardSt().base !== "1444" || !p.own) return [];
  const L = [{ R: p.own, k: "flag" }];
  if (p.dutch && p.own !== "Netherlands") L.push({ R: "Netherlands", k: "dutch" });
  return L;
}
const isCoreOf = (en, R) => !!R && coreList(en).some(c => c.R === R);
function coreLineHTML(en) {
  const p = PV[en], st = provState(en), L = coreList(en);
  if (!L.length) return `<span class="small muted">${p && p.terr ? `영토 — 누구의 핵심 지방도 아님${st.own ? " (식민지여도 마찬가지)" : ""}` : boardSt().base !== "1444" ? "모름 — 이 게임은 1444 면이 아니라 인쇄된 깃발 자료가 없습니다(핵심 토큰·DNPR 토큰만 반영)" : "없음"}</span>`;
  const own = st.own, notCore = own && !L.some(c => c.R === own);
  return L.map(c => `<b>${esc(realmKo(c.R))}</b> <span class="small muted">(${esc(CORE_KO[c.k])})</span>`).join(" · ")
    + (notCore ? `<p class="small warnline">소유국 ${esc(realmKo(own))}의 핵심 지방이 아님 — 반란·평화 처리로 해방될 수 있습니다(규칙서 30·37쪽).</p>` : "");
}
/* 지역 찾기: 지역의 지방마다 소유국 · 핵심 */
function regionCoreHTML(rid) {
  const r = MX.R[rid]; if (!r || !state.game) return "";
  const rows = r.provs.filter(p => PV[p.en]).map(p => {
    const st = provState(p.en), L = coreList(p.en), own = st.own, notCore = own && L.length && !L.some(c => c.R === own);
    const ownT = own ? `${realmKo(own)}${st.size ? (st.size === 2 ? " 대도시" : " 소도시") : ""}${st.vas ? ` · ${realmKo(st.vas)}의 종속국` : ""}${st.occ ? ` · ${realmKo(st.occ)} 점령` : ""}` : (PV[p.en].terr ? "빈 영토" : "없음");
    const coreT = L.length ? L.map(c => `${realmKo(c.R)}${c.k === "flag" ? "" : `(${c.k === "token" ? "핵심 토큰" : c.k === "dnpr" ? "DNPR" : "더치"})`}`).join("·") : PV[p.en].terr ? "영토" : boardSt().base !== "1444" ? "모름" : "없음";
    return `<li class="${notCore ? "warn" : ""}"><button type="button" class="mp-chip" data-lprov="${esc(p.en)}">${esc(p.ko)}</button><span>소유 <b>${esc(ownT)}</b></span><span>핵심 <b>${esc(coreT)}</b>${notCore ? " ≠ 소유국" : ""}</span></li>`;
  });
  return rows.length ? `<div class="mp-dl"><span class="label">지방별 소유 · 핵심</span><ul class="core-ul">${rows.join("")}</ul></div>` : "";
}
/* 소유국을 NPR로 바꿀 때 DNPR 토큰 (1444 면): 깃발의 국가로 돌아가면 치우고, 다른 NPR이 가지면 그 NPR의 DNPR 토큰을 놓는다
   (도시가 없는 지방의 소유는 깃발이나 DNPR 토큰으로만 표시하므로 — 규칙서 4쪽). PR의 핵심 지방이나 그 NPR의 핵심(더치 핵심 등)이면 놓지 않는다. */
function ownerDnpr(en, R) {
  const p = PV[en]; if (!p || !R || R === REBELS || isPRRealm(R) || boardSt().base !== "1444") return;
  const st = provState(en), base = coreList(en, { noDn: true });
  if (!p.terr && R === p.own) { if (st.dn) setProv(en, "dn", ""); return; }
  if (st.dn === R) return;
  if (base.some(c => c.R === R)) { if (st.dn) setProv(en, "dn", ""); return; }
  if (base.some(c => isPRRealm(c.R))) return;
  setProv(en, "dn", R);
}
/* 핵심 토큰을 놓으면 그 지역의 DNPR 토큰을 치운다(규칙서 21쪽) */
function coreTokenPlaced(rid, B) { const r = MX.R[rid]; if (!r) return; r.provs.forEach(p => { if (PV[p.en] && provState(p.en).dn) setProv(p.en, "dn", ""); }); }
/* 먼 대륙 도시: 보드에 놓인(위치를 아는) 것 + 위치 미정(bx().farC)으로 센다 */
function farPlaced(R) { let sm = 0, lg = 0; bAll().forEach(({ p, st }) => { if (!p.far || st.own !== R || !st.size || st.occ) return; if (st.size === 2) lg++; else sm++; }); return [sm, lg]; }
const farUnplaced = (R, n) => { const k = farPlaced(R); return [Math.max(0, (n[0] || 0) - k[0]), Math.max(0, (n[1] || 0) - k[1])]; };
/* v68 전 게임: 먼 대륙 도시 개수(farC)에 이번에 보드에 놓인 인쇄된 먼 지방 도시가 겹치지 않게 한 번만 뺀다 */
function farMigrate(b) {
  b.farV = 1;
  try { Object.keys(b.farC || {}).forEach(R => { b.farC[R] = farUnplaced(R, b.farC[R] || [0, 0]); }); } catch (e) { }
}
/* 식민화(1인&봇 규칙서 9쪽): 봇의 식민지 영유권이 있는 빈 영토 — 봇 지방에 인접한 곳, 그다음 항구(해안) */
function colonyPick(B) {
  const terr = r => r.provs[0] && PV[r.provs[0].en] && PV[r.provs[0].en].terr;
  const cand = Object.values(MX.R).filter(r => r.a !== "Central" && terr(r) && claimAt(r.id, B) === "claim" && !provState(r.provs[0].en).own);
  if (!cand.length) return "";
  const mine = new Set(bAll().filter(({ st }) => st.own === B && st.size).map(({ p }) => p.r));
  const adj = r => (r.land || []).some(n => mine.has(n)) ? 1 : 0, port = r => ((r.sea || []).length || (r.coast || []).length) ? 1 : 0;
  return cand.sort((a, b) => adj(b) - adj(a) || port(b) - port(a) || a.ko.localeCompare(b.ko, "ko"))[0].id;
}

/* v69: 봇 카드의 ‘공성 가능’을 보드 상태로 (군대가 있는 지역에 공성할 적대 지방이 있는가) */
function siegeJ(nation, pg) { if (!bHasData()) return null; try { const g = pg || state.game, p = g.botPlayers.find(o => o.nation === nation); return SIEGE_Q({ actor: nation, g, p, f: {} }); } catch (e) { return null; } }
const siegeByBoard = (nation, pg) => { const j = siegeJ(nation, pg); return j && typeof j.v === "boolean" ? j.v : undefined; };
const siegeWhy = (nation, pg) => { const j = siegeJ(nation, pg); return j ? j.why : ""; };

/* v72: 봇 카드의 ‘침입당함’(봇 지방이 있는 지역의 적·반군 유닛)·‘점령당함’(적·반군이 점령한 봇 지방)을 보드 상태로 */
function attackJ(nation, pg) {
  if (!bHasData()) return null;
  try {
    const g = pg || state.game, p = g.botPlayers.find(o => o.nation === nation), x = { actor: nation, g, p, f: {} }, B = natRealm(nation);
    const iv = invaders(x), en = enemyRealms(x), o = occOf(B);
    return { inside: iv.length ? true : en.unknownNpr ? undefined : false, occ: o.length > 0,
      ivTxt: iv.length ? iv.map(t => `${regKo(t.r)} ${t.n}`).join(", ") : "", occTxt: o.length ? namesOf(o) : "", unknown: en.unknownNpr };
  } catch (e) { return null; }
}

/* ================================================================ v73: 공성·점령과 소요 (규칙서 28쪽 9.8 5단계 · 37쪽 14.1·14.4)
   - 반군 점령 지방을 공성하면 반군 도시와 그 지방의 소요를 치운다. 소유국이 공성한 쪽의 적이면 공성한 쪽 도시를 소요 면으로 놓는다.
   - 다른 나라가 점령한 내(또는 중립·우호국) 지방을 되찾으면 점령국 도시만 돌려보낸다 — 소유국 도시의 소요는 그대로.
   - 적 지방(점령 안 됨, 또는 적이 점령)을 공성하면 공성한 쪽 도시를 소요 면으로 겹쳐 놓아 점령한다.
   점령국 도시의 소요 면은 st.ou(기록이 없으면 있음으로 본다). 점령된 지방의 소유국 소요는 덮여 있어 세지 않는다. */
const occU = st => st.occ && st.occ !== REBELS ? (st.ou == null ? 1 : +st.ou) : 0;
/* R이 세는 소요: 점령되지 않은 자기 지방(도시·종속국)의 소요 + R이 점령한 지방의 소요 면 도시 */
const unrestOf = R => bAll().filter(({ st }) => (ownedBy(R, st) && !st.occ && st.unrest > 0) || (st.occ === R && occU(st)));
/* v78: 소요 진압(규칙서 17쪽) — 자기 도시·종속국의 소요만 진압한다. 다음 지방은 안 된다:
   적 유닛이나 반군이 있는 지역의 지방 · 플레이어가 점령한 지방 · 적이 점령한 지방.
   봇 소요 행동(1인&봇 규칙서 14쪽 ‘봇이 소유한 지방에서 소요 제거’)도 같다 — 점령한 지방은 소유한 지방이 아니다(규칙서 4쪽 ‘소유’). */
function suppressInfo(x) {
  const B = natRealm(x.actor), E = enemyRealms(x).list;
  const blocked = rid => enemyUnitsIn(rid, E) > 0 || unitsAt(rid, REBELS) > 0;
  const own = bAll().filter(({ st }) => ownedBy(B, st) && !st.occ && st.unrest > 0);
  return { B, ok: own.filter(({ p }) => !blocked(p.r)), reg: own.filter(({ p }) => blocked(p.r)),
    occ: bAll().filter(({ st }) => st.occ === B && occU(st)), lost: bAll().filter(({ st }) => ownedBy(B, st) && st.occ && st.unrest > 0) };
}
const suppressNote = S => [
  S.occ.length ? ` 봇이 점령한 지방의 소요는 진압할 수 없어 뺐습니다(규칙서 17쪽): ${namesOf(S.occ)}.` : "",
  S.reg.length ? ` 적 유닛이나 반군이 있는 지역의 지방이라 뺐습니다(규칙서 17쪽): ${namesOf(S.reg)}.` : "",
  S.lost.length ? ` 적·반군에게 점령당한 봇 지방도 진압할 수 없습니다: ${namesOf(S.lost)}.` : ""].join("");
/* 두 국가가 전쟁 중인가 — 알면 true/false, 모르면 undefined */
/* v74: 종속국은 종주국으로 바꿔 본다(규칙서 33쪽 11.4).
   v75: 플레이어 국가와 NPR의 전쟁은 NPR 관계의 전쟁 기록으로 본다. 봇은 ‘NPR과 전쟁 중’이 꺼져 있으면 전쟁이 아니고,
   켜져 있는데 기록이 없으면 선포 때 기억한 NPR(nw)로, 그것도 없으면 모름. 인간 플레이어는 기록이 없으면 전쟁 중이 아닌 것으로 본다. */
function realmWar(A, O) {
  A = warTop(A); O = warTop(O);
  if (!A || !O || A === O) return false;
  const g = state.game && state.game.flow && typeof projectGame === "function" ? projectGame() : state.game, kA = prKeyOfRealm(A), kO = prKeyOfRealm(O);
  if (kA && kO) return warsOf(g, kA).includes(kO);
  if (!kA && !kO) return undefined;
  const P = kA ? A : O, N = kA ? O : A, k = kA || kO, b = k.startsWith("bot:") ? g.botPlayers.find(o => botId(o.nation) === k) : null;
  if (!b) return nprWarOn(N, P);
  if (!warsOf(g, k).includes("npr") && !b.nprWar) return false;
  if (nprWarOn(N, P)) return true;
  if (nprWarsOf(P).length) return false;
  const nw = bx().nw[P]; return nw ? warTop(nw) === N : undefined;
}
function siegeApply(en, actor) {
  const st = provState(en), O = st.own, mine = ownedBy(actor, st);
  if (st.occ === REBELS) {
    setProv(en, "unrest", 0);
    if (!mine && O && realmWar(actor, O) !== false) { setProv(en, "occ", actor); setProv(en, "ou", undefined); }
    else { setProv(en, "occ", ""); setProv(en, "ou", undefined); }
  } else if (st.occ && st.occ !== actor) {
    if (mine || realmWar(actor, O) === false) { setProv(en, "occ", ""); setProv(en, "ou", undefined); }
    else { setProv(en, "occ", actor); setProv(en, "ou", undefined); }
  } else if (!st.occ && !mine) { setProv(en, "occ", actor); setProv(en, "ou", undefined); }
}
/* 공성하면 어떻게 되는지 한 줄 */
function siegeOutcome(en, actor) {
  const st = provState(en), O = st.own, mine = ownedBy(actor, st);
  if (st.occ === REBELS) return !mine && O && realmWar(actor, O) !== false ? "반군 도시·소요 치우고 소요 면 도시로 점령" : "반군 도시와 소요를 치우고 되찾음";
  if (st.occ && st.occ !== actor) return mine ? "점령국 도시만 돌려보냄(소요 그대로)" : realmWar(actor, O) === false ? "점령국 도시를 돌려보내 소유국에 반환" : "소요 면 도시로 점령";
  return mine ? "이미 지배 중" : "소요 면 도시로 점령";
}

/* ================================================================ v74: 종속국에 선포한 전쟁 = 종주국에 선포한 전쟁
   규칙서 33쪽 11.4 ‘종속국과 전쟁’: 종속국은 전시·평화 처리에서 독립적으로 행동하지 못하므로, 종속국 대신 종주국에게 전쟁을 선포하고
   종주국과 평화를 처리한다. 종속국 지역의 영유권은 종주국에 대한 정복 전쟁 명분이다(22쪽).
   1인&봇 규칙서 6쪽 ‘무효한 군사 대상’: 대상이 타국의 종속국이면 대신 종주국을 고른다.
   종속국 = 보드 상태에서 그 국가의 지방에 다른 국가의 종속국 토큰(st.vas)이 놓인 NPR. 플레이어 국가는 종속국으로 보지 않는다. */
const eun = w => w + (hasJong(w) ? "은" : "는");
const ro = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00, j = c >= 0 && c <= 11171 ? c % 28 : 0; return w + (j && j !== 8 ? "으로" : "로"); };
let vasMemo = { k: null, m: {} };
function vasMap() {
  const b = boardSt(), k = (b.base || "") + "|" + JSON.stringify(b.d) + "|" + gamePRs().map(o => o.realm).join(",");
  if (vasMemo.k === k) return vasMemo.m;
  const cnt = {};
  bAll().forEach(({ st }) => {
    if (!st.own || !st.vas || st.vas === st.own || st.own === REBELS || isPRRealm(st.own)) return;
    const c = cnt[st.own] = cnt[st.own] || {}; c[st.vas] = (c[st.vas] || 0) + 1;
  });
  const m = {};
  Object.entries(cnt).forEach(([R, c]) => { m[R] = Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b))[0]; });
  vasMemo = { k, m };
  return m;
}
/* R이 종속국이면 그 종주국(종주국이 다시 종속국이면 끝까지), 아니면 "" — 보드 상태를 쓰지 않으면 늘 "" */
function overlordOf(R) {
  if (!R || R === REBELS || !bHasData()) return "";
  const m = vasMap(); let cur = R; const seen = new Set([R]);
  for (let i = 0; i < 8 && m[cur] && !seen.has(m[cur]); i++) { cur = m[cur]; seen.add(cur); }
  return cur !== R ? cur : "";
}
/* 전쟁 상대로 볼 국가: 종속국이면 종주국 */
const warTop = R => (R && overlordOf(R)) || R || "";
const vassalNote = (V, O) => `${eun(realmKo(V))} ${realmKo(O)}의 종속국이라 종주국 ${wa(realmKo(O))} 전쟁합니다(규칙서 33쪽 11.4)`;
/* 대상 지정 차트 항목이 보드 상태로 종속국이면 {V, O, pr}: 국가 항목(플레이어가 맡지 않은 국가)과 ‘지방 소유국’ 항목만 판단한다 */
function tgtVassalOf(i, x) {
  if (!bHasData() || typeof TGT === "undefined") return null;
  const e = TGT.L[i]; if (!e || !"no".includes(e[0])) return null;
  if (typeof tgtPlayerMatch === "function" && tgtPlayerMatch(i, x)) return null;
  let V = "";
  if (e[0] === "o") { const en = provByKo(String(e[1]).replace(/\s*소유국$/, "")); if (en) { const st = provState(en); V = st.own && !isPRRealm(st.own) ? st.own : ""; } }
  else V = tgtNprOf({ src: i, label: e[1] });
  const O = V ? overlordOf(V) : "";
  return O ? { V, O, pr: isPRRealm(O) ? prKeyOfRealm(O) : "" } : null;
}
/* 영유권 지역에 지방(종속국 지방 포함)이 있는 상대 플레이어 국가 — 종속국 지방은 종주국 것으로 본다 */
function claimRegPRs(B, regs) {
  const set = new Set();
  regs.forEach(rid => (MX.R[rid] ? MX.R[rid].provs : []).forEach(p => { if (!PV[p.en]) return; const st = provState(p.en), R = st.vas && isPRRealm(st.vas) ? st.vas : warTop(st.own); if (R && R !== B && R !== REBELS && isPRRealm(R)) set.add(R); }));
  return [...set];
}
const claimRegsCentral = B => Object.keys(bx().cl).filter(rid => claimAt(rid, B) === "claim" && MX.R[rid] && MX.R[rid].a === "Central");
/* 영유권 지역의 NPR(종속국이면 종주국으로 바꾸고, 종주국이 플레이어 국가면 뺀다) */
function claimRegNPRs(B, regs) {
  const set = new Set();
  regs.forEach(rid => MX.R[rid].provs.forEach(p => { const o = PV[p.en] && provState(p.en).own; if (!o || o === REBELS || isPRRealm(o)) return; const T = warTop(o); if (T && T !== B && !isPRRealm(T)) set.add(T); }));
  return [...set];
}
/* 영유권·왕실 결혼으로 대상을 고르는 단계: 상대 플레이어(종속국 지방 포함)가 있으면 그 선택지를 권한다 */
function claimPickJ(x, withMarriage) {
  const B = natRealm(x.actor), regs = claimRegsCentral(B), prs = claimRegPRs(B, regs);
  const opts = opponentOptions(x, [NPR_OPT]);
  const vas = [];
  regs.forEach(rid => MX.R[rid].provs.forEach(p => { const st = PV[p.en] && provState(p.en); if (st && st.own && !isPRRealm(st.own)) { const O = overlordOf(st.own); if (O) vas.push(`${realmKo(st.own)} → ${realmKo(O)}`); } }));
  const vasTxt = vas.length ? ` 종속국은 종주국으로 바꿔 셉니다: ${bList([...new Set(vas)], 4)}(규칙서 33쪽 11.4).` : "";
  if (prs.length) {
    const i = opts.findIndex(o => prs.some(R => optRole(o) === prKeyOfRealm(R)));
    return { opt: i >= 0 ? i : undefined, why: `봇 영유권 지역에 지방(종속국 포함)이 있는 상대 플레이어: ${bList(prs.map(realmKo), 4)} — 상대 플레이어를 우선합니다.${vasTxt}` };
  }
  const npr = claimRegNPRs(B, regs).length || (withMarriage && DT_PICK["military.cmRealm"].list(x).length);
  return vasTxt || npr ? { why: vasTxt.trim(), opt: npr ? opts.length - 1 : undefined } : null;
}
BJ["military.claimRealm"] = x => claimPickJ(x);
BJ["military.cmRealm"] = x => claimPickJ(x, true);

/* ================================================================ v75: 플레이어 국가와 NPR의 전쟁 (NPR 관계에 전쟁 추가)
   rel[NPR][PR].w = 1 — 전쟁 중. 종속국은 종주국으로 기록한다(규칙서 33쪽 11.4).
   봇: 군사 행동의 전쟁 선포 때 기록하고, 평화 처리(휴전·평화 상태)에서 지운다. 봇의 ‘NPR과 전쟁 중’ 표시와 맞춘다.
   인간 플레이어: 앱이 NPR 전쟁 선포를 모르므로 지도 도구에서 기록한다 → 공성·점령 판단(realmWar)에 쓴다. */
const nprWarOn = (N, R) => !!(N && R && relOf(N, R).w);
const nprWarsOf = R => Object.keys(bx().rel).filter(N => nprWarOn(N, R)).sort((a, b) => realmKo(a).localeCompare(realmKo(b), "ko"));
const nprFoesOf = N => Object.keys(bx().rel[N] || {}).filter(R => nprWarOn(N, R));
const botOfRealm = (R, g) => ((g || state.game).botPlayers || []).find(o => natRealm(o.nation) === R) || null;
/* 봇의 NPR 전쟁 상대: ‘NPR과 전쟁 중’이 켜져 있을 때 보드 기록 → 없으면 선포 때 기억한 NPR */
function botNprWars(B, g) {
  const b = botOfRealm(B, g); if (!b || !b.nprWar) return [];
  const L = nprWarsOf(B); if (L.length) return L;
  const N = warTop(bx().nw[B] || ""); return N ? [N] : [];
}
/* 전쟁 기록 켜고 끄기. sync: 봇의 ‘NPR과 전쟁 중’ 표시도 맞춘다(흐름 중이면 장부로) */
function setNprWar(N, R, on, sync = true) {
  N = warTop(N);
  if (!N || !R || N === R || N === REBELS || isPRRealm(N) || !isPRRealm(R)) return;
  setRel(N, R, "w", on ? 1 : 0);
  const b = botOfRealm(R);
  if (b) {
    const L = nprWarsOf(R);
    if (on) bx().nw[R] = N; else if (warTop(bx().nw[R] || "") === N) { if (L.length) bx().nw[R] = L[0]; else delete bx().nw[R]; }
    if (on && bx().prewar[N] == null) bx().prewar[N] = nprStrength(N);
    if (sync && typeof editBot === "function") { const pb = typeof projectGame === "function" ? projectGame().botPlayers.find(o => o.nation === b.nation) : b; if (!!(pb && pb.nprWar) !== L.length > 0) editBot(b.nation, { k: "nprWar", op: "set", v: L.length > 0 }); }
  }
  mapSave();
}
/* 예전 기록 옮기기: 봇의 ‘NPR과 전쟁 중’ + 선포 때 기억한 NPR(nw) → 관계의 전쟁 */
function nwMigrate(b) {
  b.nwV = 1;
  const g = state.game; if (!g || !g.botPlayers || !b.nw) return;
  g.botPlayers.forEach(o => { const B = natRealm(o.nation), N = b.nw[B]; if (o.nprWar && N && !isPRRealm(N)) { const rel = b.rel || (b.rel = {}), e = rel[N] = rel[N] || {}; e[B] = { ...(e[B] || { a: 0, m: 0 }), w: 1 }; } });
}
/* 지방 편집기의 관계 칸: 전쟁 (종속국이면 종주국과의 전쟁) */
function nprWarSeg(N, R) {
  const T = warTop(N), v = nprWarOn(T, R) ? 1 : 0;
  return `<div class="seg bx-seg" role="radiogroup">${[[0, "없음"], [1, "전쟁 중"]].map(([n, l]) => `<button type="button" role="radio" data-rwar="${esc(T)}" data-r="${esc(R)}" data-v="${n}" aria-checked="${v === n}">${l}</button>`).join("")}</div>`;
}
/* 보드 상태 패널: 플레이어 국가마다 NPR과의 전쟁 */
function nprWarPanelHTML() {
  const prs = gamePRs(); if (!prs.length) return "";
  const pg = state.game.flow && typeof projectGame === "function" ? projectGame() : state.game;
  const rows = prs.map(x => {
    const L = nprWarsOf(x.realm), b = botOfRealm(x.realm, pg);
    const chips = L.map(N => `<span class="wchip">${esc(realmKo(N))}${nprFoesOf(N).length > 1 ? `<small> · ${esc(nprFoesOf(N).filter(R => R !== x.realm).map(realmKo).join("·"))}도</small>` : ""}<button type="button" class="x" aria-label="${esc(realmKo(N))}과의 전쟁 기록 지우기" data-rwar="${esc(N)}" data-r="${esc(x.realm)}" data-v="0">×</button></span>`).join("");
    const legacy = b && b.nprWar && !L.length ? `<span class="small muted">NPR과 전쟁 중 — 상대 미기록</span>` : "";
    const off = b && !b.nprWar && L.length ? `<span class="small muted">봇 상태는 ‘NPR과 전쟁 중’이 꺼져 있어 전쟁으로 보지 않습니다</span>` : "";
    const add = `<select class="input sm" data-nwadd="${esc(x.realm)}" aria-label="${esc(x.label)}의 NPR 전쟁 추가">${realmOptsHTML("", "+ NPR 추가", { noPR: true })}</select>`;
    return bxRowHTML(esc(x.label), `<div class="war-chips nw-cell">${chips || legacy || `<span class="small muted">없음</span>`}${off}${add}</div>`);
  }).join("");
  return `<div class="bx"><b class="small">NPR과의 전쟁</b>${rows}
    <p class="small muted">봇은 군사 행동으로 전쟁을 선포하면 기록되고, 평화 처리로 전쟁이 끝나면 지워집니다. 인간 플레이어의 NPR 전쟁은 앱이 모르니 여기서 기록하세요 — 공성·점령 판단과 NPR 동맹의 지원군 요청(평화 상태인 동맹만), 외교 대상 판단에 씁니다. 종속국을 고르면 종주국으로 기록합니다(규칙서 33쪽 11.4).</p></div>`;
}
/* 평화 처리: 이 NPR과의 전쟁이 끝나면(휴전) 기록을 지우고, 봇이 평화 상태가 되면 남은 NPR 전쟁도 지운다 */
/* 이미 있는 단계 반영(영유권 놓기·군대 치우기 등) 뒤에 이어서 한다 */
const chainStep = (k, fn) => { const prev = STEP_APPLY[k]; STEP_APPLY[k] = (...a) => { if (prev) prev(...a); fn(...a); }; };
/* v79: 이 평화 처리에 함께 묶이는 활성 동맹(HRE 방어 포함)의 전쟁도 끝낸다 — 적의 활성 동맹에는 휴전을 놓지 않는다(규칙서 29쪽 10.3·10.4, 44쪽 18.4).
   보드 상태 유지로 점령이 풀리면 동맹을 다시 찾을 수 없으므로 적을 고를 때 기억해 둔다. */
const capOther = x => { const K = keepPlan(x); if (!K) return ""; const L = K.caps.filter(({ p }) => !realmCapital(K.E).includes(p.en)), E0 = K.caps.find(({ p, st }) => realmCapital(K.E).includes(p.en) && st.occ === K.B);
  const own = E0 && !botOfRealm(K.E) ? (d => ` 수도를 돌려받는 ${iga(realmKo(K.E))} 내는 보상: ${d.n}D${d.why ? `(${d.why})` : ""}.`)(capDucats(E0, K)) : "";
  return own + (L.length ? ` 그 밖에 점령된 수도: ${L.map(capLabel).join(", ")} — 현재 보드 상태 유지 조약이면 이 수도들도 소유국에 돌려줍니다(규칙서 30쪽).` : ""); };
chainStep("peace.enemy", (x, f) => { if (!f.enemy || f.enemy.type === "npr") { delete f.peaceAl; return; } const B = natRealm(x.actor), E = flowEnemyRealm({ ...x, f }); if (!E) return; const A = peaceAllies(B, E); f.peaceAl = { bAl: A.bAl, eAl: A.eAl, B, E }; });
chainStep("peace.truce", (x, f, B) => { if (!B || !f.enemy || f.enemy.type === "npr") return; const E = flowEnemyRealm(x); if (!E || !isPRRealm(E)) return;
  const A = f.peaceAl && f.peaceAl.E === E && f.peaceAl.B === B ? f.peaceAl : peaceAllies(B, E);
  A.bAl.forEach(N => setNprWar(N, E, false, true)); A.eAl.forEach(N => setNprWar(N, B, false, false)); });
chainStep("peace.truce", (x, f, B) => { if (!B || !f.enemy || f.enemy.type !== "npr") return; const E = flowEnemyRealm(x); if (E) setNprWar(E, B, false, true); });
chainStep("peace.atPeace", (x, f, B, next) => { if (B && next === "peaceYes") nprWarsOf(B).forEach(N => setNprWar(N, B, false, false)); });
chainStep("human.qOff", (x, f) => { const B = f.peaceBot ? natRealm(f.peaceBot) : ""; if (B) nprWarsOf(B).forEach(N => setNprWar(N, B, false, false)); });
/* 흐름의 자동 답에 쓰는: 봇에게 남은 NPR 전쟁이 있는가 */
const botNprWarsLeft = (x, nation) => { try { return bHasData() ? botNprWars(natRealm(nation || x.actor), x.g).length > 0 : false; } catch (e) { return false; } };
/* 동맹 조건(1인&봇 규칙서 11쪽 주석 1)의 ‘대상이 평화 상태’: ‘NPR과의 전쟁’ 기록으로 본다 (종속국은 종주국의 전쟁) */
const allyCanBase = BJ["diplomacy.allyCan1"];
BJ["diplomacy.allyCan1"] = x => {
  const j = allyCanBase(x), N = dTargetNpr(x); if (!j || !N) return j;
  const T = warTop(N), foes = nprFoesOf(T), why = j.why.replace("대상이 전쟁 중인지와 PR과의 동맹 수는 직접 확인하세요.", "PR과의 동맹 수는 직접 확인하세요.");
  if (foes.length) return { ...j, v: false, why: `${realmKo(N)}${T !== N ? `(종주국 ${realmKo(T)})` : ""}: ${bList(foes.map(realmKo), 3)} — 전쟁 중이라 평화 상태가 아님(‘NPR과의 전쟁’ 기록). ${why}` };
  return { ...j, why: `${why} 대상의 전쟁은 지도 도구 ‘NPR과의 전쟁’ 기록으로 봅니다(기록 없음).` };
};
/* 외교 대상: 봇과 전쟁 중인 NPR은 무효(1인&봇 규칙서 6쪽) */
const dipOk = (N, B) => !botNprWars(B).includes(warTop(N));

/* ================================================================ v77: 봇 군대 = 하나 (1인&봇 규칙서 2·5쪽)
   봇의 인력은 가용 인력이거나 군대에 배치된 인력뿐이고, 지도에는 봇 제1군대 미니어처 하나로 표시한다.
   → 지역마다 봇 유닛 수를 따로 세지 않고, 봇마다 ‘군대 유닛 수(배치한 인력)’와 ‘군대가 있는 지역(없으면 봇 매트)’만 기록한다.
   bx().army[봇 국가] = { n, r } — n이 0이면 군대 미니어처도 지도에서 치운다(규칙서 24쪽: 유닛이 모두 제거되면 미니어처를 치움). */
const isArmyBot = R => !!(R && R !== REBELS && state.game && state.game.botPlayers.some(b => keyRealm("bot:" + b.nation) === R || natRealm(b.nation) === R));
const botArmy = R => { const a = bx().army[R]; return { n: a ? Math.max(0, +a.n || 0) : 0, r: a && a.r && MX.R[a.r] ? a.r : "" }; };
function setBotArmy(R, o) {
  if (!R) return;
  const a = { ...botArmy(R), ...o };
  a.n = Math.max(0, Math.min(60, Math.round(+a.n || 0)));
  if (!a.n) a.r = "";
  if (!a.n) delete bx().army[R]; else bx().army[R] = { n: a.n, r: a.r && MX.R[a.r] ? a.r : "" };
  mapSave();
}
/* 예전 기록 옮기기: 지역마다 적었던 봇 지상 유닛 + 봇 매트의 군대 → 군대 하나 (가장 큰 무리가 있던 지역) */
function armyMigrate(b) {
  b.armyV = 1;
  const g = state.game; if (!g || !g.botPlayers) return;
  b.army = b.army || {};
  g.botPlayers.forEach(o => {
    const R = keyRealm("bot:" + o.nation); if (!R) return;
    let n = +(b.mat || {})[R] || 0, best = "", bn = 0;
    if (b.army[R]) return;
    Object.entries(b.units || {}).forEach(([loc, u]) => { if (!MX.R[loc] || !u || !u[R]) return; n += u[R]; if (u[R] > bn) { bn = u[R]; best = loc; } delete u[R]; if (!Object.keys(u).length) delete b.units[loc]; });
    if (b.mat) delete b.mat[R];
    if (n) b.army[R] = { n: Math.min(60, n), r: best };
  });
}
/* 지역 찾기 패널: 봇 칸 — 군대가 여기 있으면 크기·치우기, 없으면 여기로 옮기기 */
function botArmyCellHTML(rid, R) {
  const a = botArmy(R);
  if (a.r === rid) return bxCell("군대", `<span class="mp-step" role="group"><button type="button" data-rmat="${esc(R)}" data-r="${esc(R)}" data-v="-1" aria-label="군대 유닛 줄이기">−</button><b class="mono">${a.n}</b><button type="button" data-rmat="${esc(R)}" data-r="${esc(R)}" data-v="1"${a.n >= 60 ? " disabled" : ""} aria-label="군대 유닛 늘리기">+</button></span><button type="button" class="btn sm btn-quiet" data-rarmy="" data-r="${esc(R)}">봇 매트로</button>`);
  return bxCell("군대", a.n ? `<button type="button" class="btn sm" data-rarmy="${esc(rid)}" data-r="${esc(R)}">군대(유닛 ${a.n})를 여기로</button><small class="muted">${a.r ? `지금 ${esc(rName(a.r))}` : "지금 봇 매트"}</small>` : `<small class="muted">군대 유닛 0 — 봇 인력에서 늘리세요</small>`);
}
/* 봇 인력 패널: 군대 위치 고르기 */
function botArmyWhereHTML(R) {
  const a = botArmy(R);
  const regs = Object.values(MX.R).filter(r => centralR(r.id)).sort((p, q) => p.ko.localeCompare(q.ko, "ko"));
  return `<select class="input sm" data-rarmysel="${esc(R)}" aria-label="봇 군대 위치"${a.n ? "" : " disabled"}><option value=""${a.r ? "" : " selected"}>봇 매트(지도에 없음)</option>${regs.map(r => `<option value="${esc(r.id)}"${r.id === a.r ? " selected" : ""}>${esc(r.ko)}</option>`).join("")}</select>`;
}

/* ===================== v82: 전원 봇 QA(2-1 그랜드 캠페인)에서 찾은 버그·수동 단계 ===================== */
/* (1) 외교 행동의 두 번째 대상: ‘빈 공간’·‘영향력이 기본 조세보다 적은가’·‘영향력 3개 놓기’는 두 번째 차트로 고른 대상 기준 */
const DT2_NODES = ["space2", "less", "pay2"];
{ const base = dTargetNpr;
  dTargetNpr = x => { const t2 = x.f.dtarget2; const n = typeof F === "function" && F() ? F().node : "";
    if (t2 && DT2_NODES.includes(n) && topFrame && topFrame().chart === "diplomacy") return t2.type === "npr" ? (t2.en || tgtNprOf(t2) || "") : "";
    return base(x); }; }

/* (2) 상대가 처리한 평화로 전쟁이 모두 끝난 봇도 군대를 지도에서 거둔다(1인&봇 규칙서 평화 처리 ‘평화 상태라면 군대 제거’) */
function peaceArmyHome(R, exceptId, g) {
  const b = botOfRealm(R); if (!b) return false; g = g || state.game;
  const id = botId(b.nation), other = warsOf(g, id).filter(w => w !== exceptId);
  if (other.length || nprWarsOf(R).length || !armyReg(R) || keepArmy(R)) return false;
  armyToMat(R); return true;
}
chainStep("peace.truce", (x, f) => { if (!f.enemy || f.enemy.type !== "bot") return; peaceArmyHome(natRealm(f.enemy.nation), botId(x.actor), x.g); });
chainStep("human.qOff", (x, f) => { if (f.peaceBot) peaceArmyHome(natRealm(f.peaceBot), f.humanKey || "", x.g); });

/* (3) 평화 처리: 처리할 적을 권하고, NPR이면 그 NPR을 고른다. 같은 단계의 NPR 전쟁 여러 개를 따로 센다 */
const warRowKey = o => o.w === "npr" ? "npr:" + (o.E || "") : o.w;
/* 이미 처리한 전쟁인가: NPR 전쟁은 NPR마다 따로. 어느 NPR인지 기록이 없는 전쟁은 NPR 전쟁을 하나라도 처리했으면 처리한 것으로 본다(같은 적을 다시 고르는 반복 방지) */
const warRowSeen = (o, seen) => seen.includes(warRowKey(o)) || (o.w === "npr" && (!o.E ? seen.some(k => String(k).startsWith("npr")) : false));
function peaceNextRow(x) { const B = natRealm(x.actor), stg = x.f.peaceStage, seen = ((x.f.peaceSeen || {})[peaceSeenKey(x)]) || [];
  return botWarRows(x.g, botId(x.actor), B).find(o => !warRowSeen(o, seen) && (!stg || stg === "rest" || o.st.k === stg)) || null; }
STEP_APPLY["peace.enemy"] = (x, f) => {
  const B = natRealm(x.actor), nx = peaceNextRow({ ...x, f });
  if (f.enemy && f.enemy.type === "npr" && (!f.nprRealm || !nprWarOn(f.nprRealm, B)) && nx && nx.E) f.nprRealm = nx.E;
  const r = f.enemy && f.enemy.type === "npr" ? "npr:" + (f.nprRealm || "") : (optRole(f.enemy) || "npr"), k = `${f.peaceStage || "-"}:${x.actor}`;
  const add = [r]; if (nx && f.enemy && ((f.enemy.type === "npr") === (nx.w === "npr"))) add.push(warRowKey(nx));
  f.peaceSeen = { ...(f.peaceSeen || {}) }; f.peaceSeen[k] = [...new Set([...(f.peaceSeen[k] || []), ...add])];
};
{ const base = BJ["peace.enemy"];
  BJ["peace.enemy"] = x => { const j = base(x); if (!j) return j; const o = peaceNextRow(x); if (!o) return j;
    const opts = CHARTS.peace.nodes.enemy.options(x), i = o.w === "npr" ? opts.findIndex(p => p.type === "npr") : opts.findIndex(p => optRole(p) === o.w);
    if (i >= 0) { j.opt = i; j.why += ` 다음 처리: ${o.E ? realmKo(o.E) : "NPR"}${o.w === "npr" && o.E ? "(넘기면 이 NPR로 정합니다)" : ""}.`; }
    if (j.rows) { const seen = ((x.f.peaceSeen || {})[peaceSeenKey(x)]) || []; j.rows.forEach((r, n) => { const row = botWarRows(x.g, botId(x.actor), natRealm(x.actor))[n]; if (row && warRowSeen(row, seen)) { r.tone = "no"; if (!/이미 처리/.test(r.s)) r.s += " · 이 단계에서 이미 처리함"; } }); }
    return j; }; }
BJ["peace.more"] = x => { const o = peaceNextRow(x), stg = x.f.peaceStage;
  return { v: !!o, why: o ? `아직 처리하지 않은 전쟁: ${o.E ? realmKo(o.E) : "NPR"}(${o.st.k ? STAGE_KO[o.st.k] : "모름"})` : `${stg ? `이 단계(${STAGE_KO[stg]})에서 ` : ""}처리할 전쟁이 남아 있지 않습니다(이번 평화 처리에서 고른 적은 뺌).` }; };
/* 라운드 종료 평화 처리 1–3단계: 이 단계 전쟁이 있는 첫 플레이어, 없으면 ‘단계 끝’ */
["d1", "d2", "d3"].forEach((n, k) => { const stage = ["auto", "total", "rest"][k], base = BJ[`round.${n}`];
  BJ[`round.${n}`] = x => { const j = base(x) || { why: "" }; let opts = []; try { opts = CHARTS.round.nodes[n].options(x); } catch (e) { return j; }
    let i = opts.findIndex(o => o.v !== "done" && o.v && stageWarsOf(x.g, o.v, stage).length > 0); if (i < 0) i = opts.findIndex(o => o.v === "done" || /끝|없음/.test(o.label));
    if (i >= 0) j.opt = i; return j; }; });

/* (4) 보드 상태로 정할 수 있는 예/아니오 */
{ const base = BJ["land.home"];
  BJ["land.home"] = x => { const j = base(x); if (!j) return j; const B = natRealm(x.actor), r = F().flags.landReg || armyReg(B);
    const atk = (() => { try { const a = BJ["land.atk"](x); return a ? a.v : undefined; } catch (e) { return undefined; } })();
    if (atk === undefined) return j;
    const D = atk ? enemyRealms(x).list.filter(R => R !== REBELS) : [B];
    const home = MX.R[r].provs.some(p => PV[p.en] && D.some(R => ownedBy(R, provState(p.en))));
    return { ...j, v: home, why: j.why + ` 방어측: ${atk ? "적" : "봇"}.` }; }; }
BJ["defend.rec"] = x => { const a = mpAvail(x.actor); return { v: x.p.bpLeft >= 2 && a > 0, why: `남은 봇 파워 ${x.p.bpLeft} · 가용 인력 ${a}` }; };
BJ["siege.warq"] = x => { if (x.war) return { v: true, why: "전쟁 중입니다." }; const B = natRealm(x.actor), r = armyReg(B); if (!r) return { v: false, why: "봇 군대가 지도에 없습니다." };
  const L = MX.R[r].provs.filter(p => PV[p.en] && provState(p.en).own === B && ((provState(p.en).unrest && !provState(p.en).occ) || provState(p.en).occ === REBELS));
  return { v: L.length > 0, why: L.length ? `${regKo(r)}의 소요·반군 도시가 있는 봇 지방: ${L.map(p => PV[p.en].ko).join(", ")}` : `${regKo(r)}의 봇 지방에 소요나 반군 도시가 없습니다.` }; };
/* 군사 행동: 가장 높은 전력의 적 국가(상대 플레이어 우선) */
const prPower = R => { const b = botOfRealm(R); return armySize(R) + (b ? mpAvail(b.nation) : 0); };
BJ["military.strongest"] = x => { const B = natRealm(x.actor), id = botId(x.actor), opts = CHARTS.military.nodes.strongest.options(x);
  const prs = opts.map((o, i) => ({ o, i, r: optRole(o) })).filter(o => o.r && o.r !== "npr" && warsOf(x.g, id).includes(o.r));
  if (prs.length) { prs.forEach(o => o.s = prPower(o.o.type === "bot" ? natRealm(o.o.nation) : keyRealm(o.r))); prs.sort((a, b) => b.s - a.s);
    return { opt: prs[0].i, why: `전쟁 중인 상대 플레이어: ${prs.map(o => `${fmt(o.o.label, x)} 전력 ${o.s}${o.o.type === "human" ? "(지도의 유닛만)" : ""}`).join(", ")} — 상대 플레이어 우선.` }; }
  const i = opts.findIndex(o => o.type === "npr"); return i >= 0 ? { opt: i, why: "전쟁 중인 상대 플레이어가 없어 NPR을 고릅니다." } : null; };
{ const base = BJ["military.x2"];
  BJ["military.x2"] = x => { const j = base(x); if (j) return j; const T = flowEnemyRealm(x); if (!T || !isPRRealm(T)) return null;
    const a = armySize(natRealm(x.actor)), S = prPower(T), hum = !botOfRealm(T);
    return { v: hum ? undefined : a >= 2 * S, why: `봇 군대 규모(유닛 수) ${a} · ${realmKo(T)} 전력 ${S}(배치 유닛${hum ? " — 인간 플레이어의 가용 인력은 앱이 모름" : " + 가용 인력"})` }; }; }
{ const base = BJ["military.joinQ"];
  BJ["military.joinQ"] = x => { const j = base(x); if (j) return j; const T = enemyT(x); if (!T) return null;
    return { v: false, why: `${realmKo(T)}는 플레이어 국가입니다. 봇은 플레이어 국가와 동맹을 맺지 않으므로(라운드마다 해제) 지원군 요청으로 참전하는 봇이 없습니다.` }; }; }
/* HRE: 이 전쟁 선포와 신성 로마 제국의 관계 */
const hreMember = R => !!R && realmCapital(R).some(en => PV[en] && PV[en].hre);
BJ["hreDef.kind"] = x => { const at = x.f.attacker, T = flowEnemyRealm(x), emp = empPR();
  const A = !at || at === "npr" ? "" : at.startsWith("bot:") ? natRealm(at.slice(4)) : keyRealm(at);
  if (!A || !T) return null;
  let opts = []; try { opts = CHARTS.hreDef.nodes.kind.options(x); } catch (e) { return null; }
  const v = A === emp && hreMember(T) ? "empNoCb" : T === emp && hreMember(T) && !hreMember(A) ? "self" : hreMember(T) && !hreMember(A) ? "ext" : hreMember(T) && hreMember(A) ? "inner" : "none";
  const i = opts.findIndex(o => o.v === v);
  return { opt: i, why: `공격측 ${realmKo(A)}(${hreMember(A) ? "HRE 소속" : "HRE 밖"}) → 대상 ${realmKo(T)}(${hreMember(T) ? "HRE 소속" : "HRE 밖"}) · 황제 ${emp ? realmKo(emp) : "NPR/인간"}. 소속은 수도가 HRE 경계 안에 있는지로 봅니다.${["inner", "empNoCb"].includes(v) ? " 전쟁 명분이 있다면 ‘해당 없음’입니다." : ""}` }; };
/* 다음 진행: 이벤트 덱이 바닥났으면 시대 종료 */
BJ["round.adv"] = x => { let opts = []; try { opts = CHARTS.round.nodes.adv.options(x); } catch (e) { return null; }
  let left = null; try { const D = evDeckState(curAge()); if (D) left = D.half ? D.r1 + D.r2 : D.rv; } catch (e) {}
  const age = left === 0 || (left == null && x.g.round >= 4);
  const i = opts.findIndex(o => o.v === (age && x.g.age < 4 ? "age" : "round"));
  return { opt: i, why: left == null ? "이벤트 덱 기록이 없어 라운드 수로 판단했습니다." : `이번 시대 이벤트 덱에 남은 카드 ${left}장(진열·지나간 카드와 변형 규칙 카드 제외)${left === 0 ? " — 덱이 바닥나 시대 종료" : ""}.` }; };

/* (5) 대상 지정 차트: 보드 상태로 확실한 무효는 자동으로 넘기고, 유효한 답을 권한다 (1인&봇 규칙서 6쪽 ‘무효한 대상’) */
function tgtEntryRealm(i) { const e = TGT.L[i]; if (!e) return "";
  if (e[0] === "o") { const en = provByKo(String(e[1]).replace(/\s*소유국$/, "")); return en ? provState(en).own || "" : ""; }
  if (e[0] === "x") return "";
  return tgtNprOf({ src: i, label: e[1] }); }
function tgtBoardBad(S, i, x) {
  if (!bHasData() || !x.actor) return null;
  const B = natRealm(x.actor), N = tgtEntryRealm(i); if (!N || N === REBELS) return null;
  if (N === B) return "봇 자신(보드 상태의 소유국)";
  if (isPRRealm(N)) { if (S.kind === "dip") return "상대 플레이어(보드 상태의 소유국)"; const k = prKeyOfRealm(N); if (k && hasTruce(x.g, botId(x.actor), k)) return "봇과 휴전 중"; return null; }
  const own = provsOf(N).some(({ st }) => st.own === N);
  if (S.kind === "dip") {
    if (nprWarOn(N, B)) return "봇과 전쟁 중";
    if (!own) return "모든 지방을 이미 다른 국가가 소유";
    if (F() && F().node === "chart2" && x.f.dtarget && dTargetNpr({ ...x, f: { ...x.f, dtarget2: null } }) === N) return "이번 차례에 이미 지정된 대상";
    return null;
  }
  if (relOf(N, B).a) return "봇의 동맹";
  return null;
}
{ const base = tgtAuto;
  tgtAuto = (S, i, x) => { const a = base(S, i, x); if (a) return a; const why = (() => { try { return tgtBoardBad(S, i, x); } catch (e) { return null; } })(); return why ? { why: `보드 상태: ${why}` } : null; }; }
/* 유효하다면 어느 답인가: 보드 상태의 소유국이 플레이어 국가면 그 국가, NPR이면 NPR, 모든 지방을 남이 가졌으면 ‘수도의 소유국’ */
function tgtBoardSug(S, x) {
  if (!bHasData() || S.phase !== "ask" || S.cur == null) return null;
  const N = tgtEntryRealm(S.cur); if (!N || N === REBELS) return null;
  if (isPRRealm(N)) { const k = prKeyOfRealm(N), i = tgtPlayerOpts(x).findIndex(o => optRole(o) === k); return i >= 0 ? { tv: String(i), why: `보드 상태의 소유국: ${realmKo(N)}` } : null; }
  if (S.kind === "mil" && !provsOf(N).some(({ st }) => st.own === N)) return { ta: "capital", why: `${realmKo(N)}의 지방을 모두 다른 국가가 소유 — 대상 수도의 소유국으로 대체` };
  return { tv: "npr", why: `${realmKo(N)} — 보드 상태로 무효 조건 없음(동맹·전쟁·휴전 등 앱이 모르는 조건은 직접 확인)` };
}

/* (v82) NPR 전쟁 기록 정리: 합병돼 지방이 하나도 없는 NPR은 전쟁 상대가 아니다(선포 때 기억한 NPR이 남아 유령 전쟁이 되던 문제) */
const nprHasProv = N => { try { return !bHasData() || bAll().some(({ st }) => st.own === N || st.vas === N); } catch (e) { return true; } };
{ const base = botNprWars;
  botNprWars = function (B, g) { const L = base(B, g).filter(nprHasProv);
    if (!L.length && bx().nw && bx().nw[B] && !nprHasProv(warTop(bx().nw[B]))) delete bx().nw[B];
    return L; }; }
{ const base = setNprWar;
  setNprWar = function (N, R, on, sync = true) { base(N, R, on, sync); if (!on && R && bx().nw && !nprWarsOf(R).length) { delete bx().nw[R]; } }; }
chainStep("peace.annex", (x, f, B) => { if (!B || !f.enemy || f.enemy.type !== "npr") return; const E = flowEnemyRealm(x) || (bx().nw || {})[B]; if (E) setNprWar(E, B, false, true); });

/* (v82) 이벤트 효과의 군사 행동: 처리한 면(A/B)의 문구에 봇 국가의 ‘전쟁 선포’·‘군사 행동’이 있는지로 권한다 */
BJ["event.evMil"] = x => null; const _evMilOff = x => { try {
  const c = F().flags.evPick, e = CD.ev[c]; if (!e || e.stub) return null;
  const tr = F().trail || [], k = tr.some(t => t.node === "resB") ? "B" : "A";
  const t = e.eff.find(s => s.startsWith(k + ")")) || e.eff[k === "A" ? 0 : 1] || "";
  const opts = CHARTS.event.nodes.evMil.options(x), B = natRealm(x.actor), ko = realmKo(B);
  const act = /군사 행동/.test(t) && t.includes(ko), dow = /전쟁\s*선포/.test(t) && t.includes(ko);
  const v = dow ? "dow" : act ? "act" : "none", i = opts.findIndex(o => o.v === v);
  return { opt: i, why: v === "none" ? `처리한 ${k}) 면에 ${ko}의 전쟁 선포·군사 행동 문구가 없습니다.` : `처리한 ${k}) 면: “${t.slice(0, 120)}” — ${ko}의 ${v === "dow" ? "전쟁 선포" : "군사 행동"} 문구가 있습니다. ‘가능’이면 봇은 할 수 있을 때 합니다(1인&봇 규칙서 9쪽).` };
} catch (err) { return null; } };

/* (v82) 수도 반환 쪽: 보드에서 누가 누구의 (지금 소유국의) 수도를 점령했는지로 권한다 */
BJ["peace.capWho"] = x => { try {
  if (!bHasData()) return null; const B = natRealm(x.actor), E = flowEnemyRealm(x); if (!B || !E) return null;
  const eCap = realmCapital(E).filter(en => capOfNow(en) && provState(en).occ === B), bCap = realmCapital(B).filter(en => capOfNow(en) && provState(en).occ === E);
  const v = eCap.length && bCap.length ? "both" : eCap.length ? "botReturns" : bCap.length ? "enemyReturns" : "";
  if (!v) return { why: "보드에서 서로 점령한 (지금 소유국의) 수도를 찾지 못했습니다. 실제 보드를 보고 고르세요." };
  const opts = CHARTS.peace.nodes.capWho.options(x);
  return { opt: opts.findIndex(o => o.v === v), why: [eCap.length ? `${realmKo(B)}가 점령한 ${realmKo(E)} 수도: ${eCap.map(en => PV[en].ko).join(", ")}` : "", bCap.length ? `${realmKo(E)}가 점령한 ${realmKo(B)} 수도: ${bCap.map(en => PV[en].ko).join(", ")}` : ""].filter(Boolean).join(" · ") };
} catch (e) { return null; } };
