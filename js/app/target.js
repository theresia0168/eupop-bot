/* ---------- 대상 지정 차트 자동 굴림 (1인&봇 규칙서 6쪽) ----------
   - 차트 데이터(TGT)는 한국어판 시나리오 책자 1·2·4의 봇 국가 차트를 기준으로 합니다.
   - 첫 굴림과 자식 항목 굴림은 앱이 주사위를 굴리고, 형제·사촌 항목은 눈금을 올려 찾습니다.
   - 사용자는 나온 대상이 유효한지(그리고 '지역 내 국가'·'지방 소유국'이 누구인지)만 답합니다. */
const TGT_KIND_KO = { mil: "군사", dip: "외교" };
const TGT_INVALID_HINT = {
  mil: "무효한 군사 대상: 다른 국가의 종속국(→ 종주국으로 대체), 모든 지방이 플레이어 국가나 비플레이어 국가 소유(→ 대상 수도의 소유국으로 대체), 봇의 동맹, 봇과 휴전 중, 패스한 상대 플레이어나 그 비플레이어 동맹·제국 영방국, 봇이 그 비플레이어 국가 지역에 영향력 4 이상, 봇이 이미 모든 지방을 소유.",
  dip: "무효한 외교 대상: 상대 플레이어, 봇과 전쟁 중, 기본 조세 수입 10 이상인 역동적 NPR, 모든 지방을 이미 다른 국가(플레이어 국가나 역동적 NPR)가 소유."
};
const TGT_PICK_HINT = "‘지역 내 국가’는 그 지역에 수도가 있는 유효 국가 → 그 지역에서 가장 높은 조세 가치의 지방을 가진 유효 국가 → 가나다순으로 고릅니다. ‘지방 소유국’은 점령됐다면 적법한 소유국입니다.";
const tgtD6 = () => 1 + Math.floor(Math.random() * 6);
function tgtChartKey(nation) { return nation === "Kalmar Union" ? "KALMAR" : String(nation || "").toUpperCase().replace(/ /g, "_"); }
function tgtTreeId(kind, nation) { return TGT[kind][tgtChartKey(nation)] || null; }
function tgtKids(S, i) { return TGT.T[S.tree][String(i)] || null; }
function tgtSlot(ch, face) { return ch[Math.floor((face - 1) / (6 / ch.length))]; }
function tgtLabel(i) { const e = TGT.L[i]; return e[2] ? `${e[1]} (${e[2]})` : e[1]; }
function tgtScenarioBook() {
  const s = state.game && state.game.kr && state.game.kr.scenario;
  const m = s && /^S(\d)-/.exec(s);
  return m ? +m[1] : null;
}
function tgtHumanNations(g) {
  const kr = g.kr || {};
  if (Array.isArray(kr.humanNations) && kr.humanNations.length === g.humanPlayersNum) return kr.humanNations;
  const rev = {};
  Object.entries(NAME_KO).forEach(([k, v]) => { rev[v] = k; });
  if (Array.isArray(kr.humans) && kr.humans.length === g.humanPlayersNum) return kr.humans.map(h => rev[h] || null);
  return Array(g.humanPlayersNum).fill(null);
}
/* 차트의 국가 항목이 이 게임의 플레이어 국가(봇/인간)인지 */
function tgtPlayerMatch(i, x) {
  const e = TGT.L[i];
  if (e[0] !== "n") return null;
  const keys = e[3] || [];
  if (x.actor && keys.includes(x.actor)) return { type: "self" };
  const b = x.bots.find(bb => keys.includes(bb.nation));
  if (b) return { type: "bot", v: "bot:" + b.nation, nation: b.nation };
  const hn = tgtHumanNations(x.g);
  const krH = (x.g.kr && x.g.kr.humans) || [];
  for (let h = 0; h < x.g.humanPlayersNum; h++) {
    if ((hn[h] && keys.includes(hn[h])) || (krH[h] && krH[h] === e[1])) return { type: "human", v: "human:" + h };
  }
  return null;
}
function tgtStateKey(kind, actor) { return `tgtS_${kind}_${actor}`; }

/* 새 탐색: 같은 행동 안에서 다시 굴리면, 앞서 무효였던 항목과 앞서 고른(그 뒤 거부된) 대상을 건너뜁니다. */
function tgtNewSearch(kind, x, prev) {
  const tree = tgtTreeId(kind, x.actor);
  const S = { kind, tree, inv: prev ? prev.inv.slice() : [], exp: [], stack: [], cur: null, how: "", log: [], phase: "ask", res: null, repl: null, round: prev ? prev.round + 1 : 1 };
  if (!tree) { S.phase = "nochart"; return S; }
  if (prev && prev.res && prev.res.src != null && !S.inv.includes(prev.res.src)) S.inv.push(prev.res.src);
  S.carry = S.inv.slice();
  const face = tgtD6();
  const c = tgtSlot(tgtKids(S, 0), face);
  S.stack.push({ node: 0, face, tried: [c] });
  S.cur = c; S.how = `주사위 ${face}`; S.face = face;
  tgtSettle(S, x);
  return S;
}
function tgtAuto(S, i, x) {
  const e = TGT.L[i];
  if (e[0] === "R" || e[0] === "H") return { special: true };
  if (S.inv.includes(i)) return (S.carry || []).includes(i) ? { why: "앞선 굴림에서 무효였거나 이미 고른 대상" } : { why: "이미 무효로 판정한 대상", quiet: true };
  if (tgtScenarioBook() === 1 && (TGT.east[S.tree] || []).includes(i)) return { why: "동유럽 보드를 쓰지 않는 시나리오 (책자 * 표시)" };
  const pm = tgtPlayerMatch(i, x);
  if (pm && pm.type === "self") return { why: "봇 자신" };
  if (S.kind === "dip") {
    if (pm || e[0] === "x") return { why: "상대 플레이어" };
  } else if (pm && hasTruce(x.g, botId(x.actor), pm.v)) {
    return { why: "봇과 휴전 중" };
  } else if (pm && pm.type === "bot") {
    const b = x.bots.find(bb => bb.nation === pm.nation);
    if (b && b.passedRound) return { why: "이 라운드에 패스한 상대 플레이어" };
  } else if (pm && pm.type === "human") {
    if ((x.g.humanPassed || [])[+pm.v.split(":")[1]]) return { why: "이 라운드에 패스한 상대 플레이어" };
  }
  return null;
}
/* 종주국으로 대체할 때 대체 대상이 앱이 아는 이유로 무효인가: 봇 자신, 휴전, 패스한 상대 플레이어 */
function tgtReplBad(v, x) {
  if (x.actor && typeof natRealm === "function" && natRealm(x.actor) === v.O) return "봇 자신";
  if (!v.pr) return "";
  if (hasTruce(x.g, botId(x.actor), v.pr)) return "봇과 휴전 중";
  if (v.pr.startsWith("bot:")) { const b = x.bots.find(bb => botId(bb.nation) === v.pr); if (b && b.passedRound) return "이 라운드에 패스한 상대 플레이어"; }
  else if ((x.g.humanPassed || [])[+v.pr.split(":")[1]]) return "이 라운드에 패스한 상대 플레이어";
  return "";
}
/* 대체 대상(종주국)이 보드 상태로 정해졌을 때의 NPR 선택지 */
const tgtReplNprOpt = S => S && S.replR && !(typeof isPRRealm === "function" && isPRRealm(S.replR)) ? { ...NPR_OPT, en: S.replR, label: `${realmKo(S.replR)} (비플레이어 국가)` } : NPR_OPT;
function tgtSettle(S, x) {
  for (let guard = 0; guard < 600; guard++) {
    if (S.cur == null) { S.phase = "none"; return; }
    const a = tgtAuto(S, S.cur, x);
    if (!a) {
      /* v74: 보드 상태로 종속국이면 종주국으로 대체한다 (1인&봇 규칙서 6쪽 ‘무효한 군사 대상’, 규칙서 33쪽 11.4) */
      const v = S.kind === "mil" && typeof tgtVassalOf === "function" ? tgtVassalOf(S.cur, x) : null;
      if (v) {
        const bad = tgtReplBad(v, x);
        if (bad) { S.log.push({ i: S.cur, how: S.how, r: "자동 무효", why: `${realmKo(v.V)} → 종주국 ${realmKo(v.O)}도 무효(${bad})` }); S.repl = null; S.replR = null; tgtInvalidate(S, S.cur); continue; }
        S.log.push({ i: S.cur, how: S.how, r: "자동 무효", why: `보드 상태: ${realmKo(v.V)}의 종주국 ${ro(realmKo(v.O))} 대체` });
        S.repl = "vassal"; S.replR = v.O; S.replFrom = v.V; S.phase = "repl"; return;
      }
      S.phase = "ask"; return;
    }
    if (a.special) { tgtSpecial(S, x); return; }
    if (!a.quiet) S.log.push({ i: S.cur, how: S.how, r: "자동 무효", why: a.why });
    tgtInvalidate(S, S.cur);
  }
  S.cur = null; S.phase = "none";
}
/* 무효: 대체가 없으면 자식 항목으로 내려가 굴리고, 없으면 형제 → 사촌 순으로 눈금을 올린다 */
function tgtInvalidate(S, i) {
  if (!S.inv.includes(i)) S.inv.push(i);
  const ch = tgtKids(S, i);
  if (ch && !S.exp.includes(i)) {
    S.exp.push(i);
    const face = tgtD6();
    const c = tgtSlot(ch, face);
    S.stack.push({ node: i, face, tried: [c] });
    S.cur = c; S.how = `자식 항목 굴림 ${face}`; S.face = face;
    return;
  }
  tgtBacktrack(S);
}
function tgtBacktrack(S) {
  while (S.stack.length) {
    const fr = S.stack[S.stack.length - 1];
    const ch = tgtKids(S, fr.node);
    for (let k = 1; k <= 5; k++) {
      const face = ((fr.face - 1 + k) % 6) + 1;
      const c = tgtSlot(ch, face);
      if (!fr.tried.includes(c)) {
        fr.tried.push(c); fr.face = face;
        S.cur = c; S.face = face;
        S.how = `${fr.node === 0 ? "첫 항목" : "형제 항목"} 눈금 올림 ${face}`;
        return;
      }
    }
    S.stack.pop();
    if (S.stack.length) S.stack[S.stack.length - 1].up = true;
  }
  S.cur = null;
}
function tgtSpecial(S, x) {
  const e = TGT.L[S.cur];
  const res = { type: "special", spec: e[0] === "R" ? "raid" : "heresy", label: e[1], src: S.cur, srcKo: e[1], fromChart: true };
  if (res.spec === "raid") {
    const d = tgtD6();
    const horde = ["Horde", "Great Horde", "Crimea"].includes(x.actor);
    const nodes = horde ? ["키예프", "아스트라한", "카잔"] : ["세비야", "제노바", "아드리아해"];
    res.die = d; res.node = nodes[Math.floor((d - 1) / 2)];
  }
  S.log.push({ i: S.cur, how: S.how, r: "특수 행동" });
  S.res = res; S.phase = "special";
}
function tgtResult(S, opt, extra) {
  return { ...opt, src: S.cur, srcKo: tgtLabel(S.cur), fromChart: true, ...(extra || {}) };
}

/* 플로우 노드 */
function tgtState(node, x) { return F().flags[tgtStateKey(node.kind, x.actor)]; }
function tgtArrive(node, x) {
  const f = F();
  const key = tgtStateKey(node.kind, x.actor);
  const S = f.flags[key];
  if (S && S.live) return;
  const nS = tgtNewSearch(node.kind, x, S || null);
  nS.live = true;
  f.flags[key] = nS;
}
function tgtPromptText(node, x) {
  const S = tgtState(node, x);
  const k = TGT_KIND_KO[node.kind];
  if (!S) return `${k} 대상 지정 차트를 굴린다.`;
  if (S.phase === "nochart") return `이 봇 국가의 ${k} 대상 지정 차트 자료가 없다. 시나리오 책자 차트에서 직접 굴려 대상을 고른다.`;
  if (S.phase === "none") return `${k} 대상 지정 차트에 남은 유효한 대상이 없다.`;
  if (S.phase === "special") return `${k} 대상 지정 차트: ${S.how} → ${S.res.label}.`;
  if (S.phase === "repl") return S.replR ? `${tgtLabel(S.cur)}${S.replFrom ? `(${realmKo(S.replFrom)})` : ""} 대신 종주국 ${eul(realmKo(S.replR))} 대상으로 한다. 유효한가?` : `${tgtLabel(S.cur)} 대신 ${S.repl === "vassal" ? "종주국" : "대상 수도의 소유국"}을 대상으로 한다. 누구이며, 유효한가?`;
  return `${k} 대상 지정 차트: ${S.how} → ${tgtLabel(S.cur)}. 유효한 대상인가?`;
}
function tgtPlayerOpts(x) {
  return opponentOptions(x);
}
/* 화면 본문 질문(후보 카드와 겹치지 않는 짧은 문장) */
function tgtShortText(node, x) {
  const S = tgtState(node, x);
  if (!S || S.phase === "nochart" || S.phase === "none" || S.phase === "special") return tgtPromptText(node, x);
  if (S.phase === "repl") return S.replR ? `대체 대상(종주국 ${realmKo(S.replR)})이 유효한가?` : `대체 대상(${S.repl === "vassal" ? "종주국" : "대상 수도의 소유국"})이 유효한가?`;
  return `${TGT_KIND_KO[node.kind]} 대상 지정 차트에서 나온 대상이 유효한가?`;
}
function tgtBodyHTML(node, x) {
  const S = tgtState(node, x);
  if (!S) return "";
  const k = TGT_KIND_KO[node.kind];
  const src = TGT.src[S.tree];
  const btn = (attrs, label, sub, cls) => `<button type="button" class="opt${cls ? " " + cls : ""}" ${attrs}><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</button>`;
  const path = S.log.map(l => `<li><span class="mono">${esc(l.how)}</span><span>${esc(tgtLabel(l.i))}</span><b>${esc(l.r)}${l.why ? ` · ${esc(l.why)}` : ""}</b></li>`).join("");
  const pathHTML = S.log.length ? `<details class="tg-log"><summary>지나온 항목 ${S.log.length}개</summary><ol class="tg-path">${path}</ol></details>` : "";
  const srcHTML = src ? `<p class="small muted">${esc(x.botName(x.actor))} ${k} 대상 지정 차트 · 시나리오 ${src[0]} 책자 ${src[1]}쪽</p>` : "";
  const manualOpts = tgtManualOpts(node, x);
  const manualList = `<div class="opts grid2">${manualOpts.map((o, i) => btn(`data-tm="${i}"`, o.label, o.sub)).join("")}</div>`;
  const manual = `<details class="tg-manual"><summary>주사위를 직접 굴렸다면: 대상 직접 고르기</summary>${manualList}</details>`;
  if (S.phase === "nochart") return `<div class="ans">${manualList}</div>`;
  if (S.phase === "none") {
    return `<div class="ans">
      <p class="nhint">차트를 끝까지 돌았지만 유효한 대상이 없습니다. 시나리오 전용 규칙상 차례를 계속한다면, 다른 기준이 없을 때 가장 가까운 유효한 국가를 대상으로 고릅니다.</p>
      ${manualList}
      <button type="button" class="btn btn-block" data-ta="end">대상 없이 이 행동을 마친다</button>${pathHTML}</div>`;
  }
  if (S.phase === "special") {
    const r = S.res;
    const desc = r.spec === "raid"
      ? `일반적인 군사 행동 대신 무역소 ${r.node}(주사위 ${r.die})에서 습격합니다. ${x.botName(x.actor)}의 상인을 제외한 모든 상인을 소진시키고, 영향을 받은 각 플레이어 국가는 그 무역소에 인접한 지방이나 종속국 하나에 소요를 얻으며, 봇은 위신 2를 얻습니다.`
      : `일반적인 군사 행동 대신 봇은 +1 인력 토큰을 얻습니다. 봇 국가에 인접한 지역 중 봇 국교와 종교가 다른 곳이 있다면 그 지역에 영유권 1개를 얻고, 없다면 소규모 지방 하나를 대규모로 개발합니다.`;
    return `<div class="ans"><div class="tg-cand"><span class="tg-die mono" aria-label="주사위 ${S.face}">${S.face}</span><div><b>${esc(r.label)}</b><small>${esc(S.how)}</small></div></div>
      <p class="nhint">${esc(desc)}</p>
      <button type="button" class="btn btn-primary btn-block" data-ta="special">확인하고 진행</button>${pathHTML}${srcHTML}</div>`;
  }
  const e = TGT.L[S.cur];
  const pm = tgtPlayerMatch(S.cur, x);
  const typeKo = { n: "국가", r: "지역 내 국가", o: "지방 소유국", p: "비플레이어 국가", x: "상대 플레이어" }[e[0]] || "";
  const pmName = pm ? (pm.type === "bot" ? x.botName(pm.nation) : x.humans[+pm.v.split(":")[1]]) : "";
  const cand = S.phase === "repl"
    ? `<div class="tg-cand"><span class="tg-die mono" aria-hidden="true">⇄</span><div><b>${S.repl === "vassal" ? `종주국${S.replR ? ` — ${esc(realmKo(S.replR))}` : ""}` : "대상 수도의 소유국"}</b><small>${esc(tgtLabel(S.cur))}의 대체 대상${S.replR ? ` · ${esc(S.how)}` : ""}</small></div></div>${S.replR ? `<p class="nhint">보드 상태: ${esc(eun(realmKo(S.replFrom || "")))} ${esc(realmKo(S.replR))}의 종속국입니다. 무효한 군사 대상이라 종주국으로 대체합니다(1인&amp;봇 규칙서 6쪽). 종속국은 전시·평화 처리 때 독립적으로 행동하지 못하므로 종주국에 전쟁을 선포합니다(규칙서 33쪽 11.4). 종주국이 봇의 동맹이거나 그 지역에 봇 영향력이 4 이상이면 ‘대체 대상도 무효’를 고르세요.</p>` : ""}`
    : `<div class="tg-cand"><span class="tg-die mono" aria-label="주사위 ${S.face}">${S.face}</span><div><b>${esc(tgtLabel(S.cur))}</b><small>${esc(S.how)} · ${esc(typeKo)}${pmName ? ` · ${esc(pmName)}` : ""}</small></div></div>`;
  const players = tgtPlayerOpts(x);
  const nprBtn = (sub) => btn(`data-tv="npr"`, NPR_OPT.label, sub, "pri");
  let valid = "", invalid = "";
  if (S.phase === "repl") {
    const sk = S.replR && typeof prKeyOfRealm === "function" ? prKeyOfRealm(S.replR) : "", nO = tgtReplNprOpt(S);
    valid = `<p class="tg-sub">유효하다면 대체 대상을 고르세요</p><div class="opts grid2">${players.map((o, i) => btn(`data-tv="${i}"`, o.label, o.sub, sk && optRole(o) === sk ? "pri sug" : "")).join("")}${S.replR && !sk ? btn(`data-tv="npr"`, nO.label, "보드 상태의 종주국", "pri sug") : nprBtn("")}</div>`;
    invalid = `<p class="tg-sub">무효라면</p><div class="opts">${btn(`data-ta="replInvalid"`, "대체 대상도 무효", "원래 대상의 자식 항목을 두고 다시 굴립니다")}</div>`;
  } else if (node.kind === "dip") {
    valid = `<div class="ans two">${btn(`data-tv="npr"`, "유효", "이 비플레이어 국가가 대상", "pri")}${btn(`data-ta="invalid"`, "무효", "다음 항목을 찾습니다")}</div>`;
  } else {
    if (pm) {
      const o = players.find(pp => pp.v === pm.v);
      valid = `<div class="ans two">${btn(`data-tv="${players.indexOf(o)}"`, `유효 — ${o.label}`, o.sub, "pri")}${btn(`data-ta="invalid"`, "무효", "다음 항목을 찾습니다")}</div>`;
    } else if (e[0] === "n" || e[0] === "p") {
      valid = `<div class="ans two">${btn(`data-tv="npr"`, "유효", "비플레이어 국가 · 곧바로 영유권", "pri")}${btn(`data-ta="invalid"`, "무효", "다음 항목을 찾습니다")}</div>`;
      if (e[0] === "n" && players.length) valid += `<details class="tg-more"><summary>플레이어가 맡은 국가라면</summary><div class="opts grid2">${players.map((o, i) => btn(`data-tv="${i}"`, `유효 — ${o.label}`, o.sub)).join("")}</div></details>`;
    } else {
      valid = `<p class="tg-sub">유효하다면 그 국가를 고르세요</p><div class="opts grid2">${players.map((o, i) => btn(`data-tv="${i}"`, o.label, o.sub)).join("")}${e[0] !== "x" ? nprBtn("곧바로 영유권") : ""}${e[0] === "o" && x.p && x.p.QFTNW ? btn(`data-ta="vacant"`, "빈 영토", "식민지 영유권 놓고 차례 종료") : ""}</div>
        <div class="opts">${btn(`data-ta="invalid"`, "무효", "자식 항목 → 형제 항목 순으로 다음 대상을 찾습니다")}</div>`;
    }
    invalid = `<details class="tg-more"><summary>무효이지만 대체 대상이 있다면</summary><div class="opts">
      ${btn(`data-ta="vassal"`, "다른 국가의 종속국", "종주국으로 대체합니다")}
      ${btn(`data-ta="capital"`, "모든 지방이 다른 국가 소유", "대상 수도의 소유국으로 대체합니다")}</div></details>`;
  }
  const vacNote = node.kind === "mil" && e[0] === "o" && S.phase !== "repl" && !(x.p && x.p.QFTNW) ? " 빈 영토라면 신대륙 탐험이 없으므로 무효입니다." : "";
  const eastNote = (TGT.east[S.tree] || []).includes(S.cur) && tgtScenarioBook() !== 1 ? " 시나리오 1 책자에 * 표시된 항목입니다(동유럽 보드가 있어야 유효)." : "";
  const rules = `<details class="tg-more"><summary>무효 조건${e[0] === "r" || e[0] === "o" ? " · 대상 고르는 법" : ""}</summary><p class="nhint">${esc(TGT_INVALID_HINT[node.kind])}${e[0] === "r" || e[0] === "o" ? " " + esc(TGT_PICK_HINT) : ""}</p></details>`;
  return `<div class="ans">${cand}
    ${node.note ? `<p class="nhint">${esc(node.note)}</p>` : ""}${vacNote || eastNote ? `<p class="nhint">${esc((vacNote + eastNote).trim())}</p>` : ""}
    ${valid}${invalid}${rules}${pathHTML}${srcHTML}${manual}</div>`;
}
function tgtManualOpts(node, x) {
  const extra = node.kind === "mil" ? [NPR_OPT, ...(x.p && x.p.QFTNW ? [{ v: "vacant", type: "vacant", label: "빈 영토", sub: "신대륙 탐험 보유" }] : [])] : [];
  return node.kind === "dip" ? [{ v: "npr", type: "npr", label: "비플레이어 국가(NPR) 대상 결정" }] : opponentOptions(x, extra);
}
function tgtCommit(node, x, label, S2, how) {
  const f = F();
  const key = tgtStateKey(node.kind, x.actor);
  if (how === "done" || how === "special" || how === "end") S2.live = false;
  const next = how === "done" ? node.next : how === "special" ? node.special : how === "end" ? node.none : f.node;
  commitStep(label, [fx.flag(key, S2)], next, how === "done" || how === "special" ? { store: S2.res } : {});
  afterStep();
}
/* 대상 지정 차트 응답: {k:"valid", opt} | {k:"manual", opt} | {k:"invalid"|"replInvalid"|"vassal"|"capital"|"vacant"|"special"|"end"} */
function answerTarget(act) {
  const x = ctx(); const node = curNode();
  const S = tgtState(node, x);
  if (!S) return;
  const S2 = JSON.parse(JSON.stringify(S));
  const a = act.k;
  if (a === "valid") {
    const opt = act.opt;
    const wasRepl = S2.phase === "repl";
    S2.log.push({ i: S2.cur, how: S2.how, r: wasRepl ? `대체 → ${opt.label}` : `유효 → ${opt.label}` });
    S2.res = tgtResult(S2, opt, wasRepl ? { repl: S2.repl } : {});
    if (!wasRepl && opt.type === "npr") S2.res.label = `${tgtLabel(S2.cur)} (비플레이어 국가)`;
    tgtCommit(node, x, wasRepl ? `대체 대상: ${opt.label}` : `유효 — ${opt.type === "npr" ? "비플레이어 국가" : opt.label}`, S2, "done");
  } else if (a === "manual") {
    S2.res = { ...act.opt, src: S2.cur, fromChart: true, manual: true };
    tgtCommit(node, x, `직접 선택: ${act.opt.label}`, S2, "done");
  } else if (a === "invalid" || a === "replInvalid") {
    S2.log.push({ i: S2.cur, how: S2.how, r: a === "replInvalid" ? "대체 대상도 무효" : "무효" });
    S2.repl = null; S2.replR = null; S2.replFrom = null;
    tgtInvalidate(S2, S2.cur);
    tgtSettle(S2, x);
    tgtCommit(node, x, a === "replInvalid" ? "대체 대상도 무효" : "무효", S2, "stay");
  } else if (a === "vassal" || a === "capital") {
    S2.repl = a; S2.phase = "repl";
    const v = a === "vassal" && typeof tgtVassalOf === "function" ? tgtVassalOf(S2.cur, x) : null;
    S2.replR = v ? v.O : null; S2.replFrom = v ? v.V : null;
    tgtCommit(node, x, a === "vassal" ? "무효 — 종속국, 종주국으로 대체" : "무효 — 수도 소유국으로 대체", S2, "stay");
  } else if (a === "vacant") {
    S2.log.push({ i: S2.cur, how: S2.how, r: "빈 영토" });
    S2.res = tgtResult(S2, { v: "vacant", type: "vacant", label: "빈 영토", sub: "신대륙 탐험 보유" });
    tgtCommit(node, x, "빈 영토", S2, "done");
  } else if (a === "special") {
    tgtCommit(node, x, `${S2.res.label}${S2.res.node ? ` (${S2.res.node})` : ""}`, S2, "special");
  } else if (a === "end") {
    tgtCommit(node, x, "유효한 대상 없음 — 행동 종료", S2, "end");
  }
}
/* 테스트·자동화용: 현재 단계에서 고를 수 있는 응답 목록 */
function targetChoices(node, x) {
  const S = tgtState(node, x);
  if (!S) return [];
  const players = tgtPlayerOpts(x);
  const npr = node.kind === "dip" ? { v: "npr", type: "npr", label: "비플레이어 국가(NPR)" } : NPR_OPT;
  if (S.phase === "nochart") return tgtManualOpts(node, x).map(opt => ({ k: "manual", opt }));
  if (S.phase === "none") return [...tgtManualOpts(node, x).map(opt => ({ k: "manual", opt })), { k: "end" }];
  if (S.phase === "special") return [{ k: "special" }];
  if (S.phase === "repl") return [...players.map(opt => ({ k: "valid", opt })), { k: "valid", opt: tgtReplNprOpt(S) }, { k: "replInvalid" }];
  const e = TGT.L[S.cur];
  const out = [{ k: "invalid" }];
  if (node.kind === "dip") return [...out, { k: "valid", opt: npr }];
  const pm = tgtPlayerMatch(S.cur, x);
  if (pm) out.push({ k: "valid", opt: players.find(p => p.v === pm.v) });
  else if (e[0] === "n" || e[0] === "p") out.push({ k: "valid", opt: NPR_OPT });
  else { players.forEach(opt => out.push({ k: "valid", opt })); if (e[0] !== "x") out.push({ k: "valid", opt: NPR_OPT }); }
  if (e[0] === "o" && x.p && x.p.QFTNW) out.push({ k: "vacant" });
  out.push({ k: "vassal" }, { k: "capital" });
  return out;
}
function tgtWire(node, x) {
  const root = $("flowMain");
  const S = tgtState(node, x);
  if (!S) return;
  const players = tgtPlayerOpts(x);
  /* v82: 보드 상태로 권하는 답 */
  try { const g = typeof tgtBoardSug === "function" ? tgtBoardSug(S, x) : null;
    if (g) { const b = root.querySelector(g.ta ? `[data-ta="${g.ta}"]` : `[data-tv="${g.tv}"]`);
      if (b) { b.classList.add("sug"); const d = b.closest("details"); if (d) d.open = true; const nt = document.createElement("p"); nt.className = "tg-sub tg-sug"; nt.textContent = "보드 상태 판단: " + g.why; const box = b.closest(".ans, .opts"); if (box) box.parentNode.insertBefore(nt, box); } } } catch (e) { console.error(e); }
  root.querySelectorAll("[data-tv]").forEach(b => b.addEventListener("click", () => {
    const opt = b.dataset.tv === "npr" ? (node.kind === "dip" ? { v: "npr", type: "npr", label: "비플레이어 국가(NPR)" } : S.phase === "repl" ? tgtReplNprOpt(S) : NPR_OPT) : players[+b.dataset.tv];
    answerTarget({ k: "valid", opt });
  }));
  root.querySelectorAll("[data-tm]").forEach(b => b.addEventListener("click", () => answerTarget({ k: "manual", opt: tgtManualOpts(node, x)[+b.dataset.tm] })));
  root.querySelectorAll("[data-ta]").forEach(b => b.addEventListener("click", () => answerTarget({ k: b.dataset.ta })));
}
