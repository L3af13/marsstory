// Leader mode stage L2: the court (SPEC §14 "The court"). Installer for the PHASES list in main.js,
// after installLeader (it uses ctx.leader and the leader:* hooks).
// - Court tab (order 8): seats and holders (manner, tenure, perceived reliability), vacant and optional
//   seats, household, champion, marriages, challenges, the court record.
// - Court actions are orders (ctx.leader.addOrder, decree "court:<id>"), resolved by the month's ONE
//   combined call; the hidden facts each needs go in through addOrderContext, the members' report bias
//   and the court rules through addPromptSection; effects land in leader:resolve:after by the outcome.
// - Hidden court life each month (rules.js driftMonth): drift, subornation, plots, betrayals; betrayals
//   that surface reach the Briefing (leader:briefing sections), the journal and intel.
// - Duels: challenges become scenes (ctx.leader.playScene); the leader or the champion fights.
// - Fog: the UI reads the court only through visibleCourt(); court.hidden and the people's court numbers,
//   trueAttitude, agenda and secrets are never rendered (only what investigations and scandals reveal).
import { uid } from "../../core/ids.js";
import { fmtDate } from "../../core/dates.js";
import { monthRand } from "../../world/seed.js";
import { skeleton } from "../../rules/forge.js";
import { tell, toPerson, envFor, knownNames } from "../../life/forged.js";
import { factionFor, colonyView, councilList } from "../state.js";
import { mulberry32 } from "../../core/rng.js";
import {
  ensureCourt, sanitizeCourt, visibleCourt, actionText, actionProblems, courtPrompt, normalizeCourt, resolveActions, applyCourtReply, driftMonth, betrayalText,
  checkFigures, challenge, decline, duelSection, seatById, seatOf, knownPeople, canonChampions, household, rollCourtNumbers, MANNER, leaderIsSaint, isSaint, investigatorFor,
} from "./rules.js";
import { courtTab } from "./ui.js";
import { COURT_CSS } from "./styles.js";

const day = (t) => String(t || "").slice(0, 10);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

export function installCourt(ctx) {
  if (!ctx.leader) return;
  const style = document.createElement("style");
  style.textContent = COURT_CSS;
  document.head.appendChild(style);

  const L0 = () => ctx.state?.leader;
  const isLeader = () => ctx.state?.mode === "leader" && !!L0();
  const extra = () => ctx.leader.extraSeats();
  const powerName = (id) => ctx.state?.world?.powers?.[id]?.name || id;
  const seedRand = (k) => monthRand(ctx.state?.world?.seed || 1, k);
  let rolls = {};

  // ---------------- the record exists and is clean ----------------
  ctx.hooks.on("game:started", () => { if (isLeader()) ctx.mutate((s) => { ensureCourt(s.leader); }); });
  ctx.hooks.on("save:loaded", () => { if (isLeader()) ctx.mutate((s) => { s.leader.court = sanitizeCourt(s.leader.court); }); });
  const court = () => (isLeader() ? L0().court || null : null);

  // ---------------- queueing business ----------------
  function prune(s) { const c = ensureCourt(s.leader); const ids = new Set(s.leader.orders.map((o) => o.id)); c.actions = c.actions.filter((a) => ids.has(a.orderId)); return c; }
  function queue(action) {
    if (!isLeader()) return { error: "Not in office." };
    if (ctx.game.busy) return { error: "Wait for the storyteller." };
    ctx.mutate((s) => { prune(s); });
    const s = ctx.state, L = s.leader;
    const q = action.personId && action.personId !== "player" ? s.people[action.personId] : null;
    const a = { id: uid("ca"), status: "pending", month: L.month, seat: "", personId: "", name: q ? q.name : "", target: "", marks: 0, depth: "", a: null, b: null, ...action };
    if (q) a.name = q.name;
    if (a.type === "dismiss" && q && !a.seat) a.seat = seatOf(L, q.id);
    const tre = colonyView(s)?.treasury.marks || 0;
    const probs = actionProblems(a, s, { treasury: tre });
    if (probs.length) return { error: probs[0] };
    const r = ctx.leader.addOrder(actionText(a, s, extra()), { from: "decree", decree: "court:" + a.id });
    if (r.error) return r;
    a.orderId = r.order.id;
    ctx.mutate((st) => { ensureCourt(st.leader).actions.push(a); });
    return { action: a };
  }
  function cancel(id) {
    const a = court()?.actions.find((x) => x.id === id); if (!a) return;
    ctx.leader.removeOrder(a.orderId);
    ctx.mutate((s) => { const c = ensureCourt(s.leader); c.actions = c.actions.filter((x) => x.id !== id); });
  }

  // ---------------- the forge: a candidate for a seat, or a duelist ----------------
  async function findCandidate(seatId, idea = "") {
    if (!isLeader()) return null;
    const s = ctx.state, L = s.leader;
    const champion = seatId === "champion";
    const seat = champion ? { id: "champion", title: "Champion", role: "champion" } : seatById(L, seatId, extra());
    if (!seat) return null;
    // roles in order of fit (the forge keeps the first that suits the faction); adults, Earth-born (few Mars-born are grown yet)
    const roles = champion ? ["champion", "soldier"] : [...new Set([seat.family ? "house" : seat.role || "official", "official", "officer"])];
    const env = envFor(ctx);
    const sk = skeleton({ faction: factionFor(L.colony), roles, location: L.colony, ring: "colony", born: "Earth", ageMin: 24, ...(champion ? { ageMax: 46 } : {}) }, { ...env, _used: new Set(knownNames(ctx)) });
    const drafts = await tell(ctx, [sk], idea || `Put forward as a candidate for ${champion ? "the leader's champion (a duelist)" : `the ${seat.title} seat`} on the council of ${L.colony}.`, { label: "Finding someone" });
    const d = drafts[0]; if (!d) return null;
    const rand = mulberry32((Date.now() ^ sk.name.length * 2654435761) >>> 0);
    let id = null;
    ctx.mutate((st) => {
      const p = toPerson(d, st, { ring: "colony" });
      const today = day(st.time);
      const court = rollCourtNumbers(rand, p, { fresh: true });
      Object.assign(p, {
        forged: false, courtCandidate: seatId, met: true, introduced: false, apparentAttitude: MANNER(rand), court,
        trueAttitude: court.loyalty >= 70 ? "loyal" : court.loyalty >= 45 ? "dutiful, for now" : court.ambition >= 60 ? "contemptuous, ambitious" : "resentful",
        agenda: p.agenda || "make the most of the chance", secrets: p.secrets || "nothing worse than pride",
        forge: { backstory: d.backstory || "", reputation: d.reputation || "" }, // public face only: never the forge's goal or secret
        knownFacts: [d.reputation, `Put forward ${champion ? "as a champion" : `for the ${seat.title} seat`} (${fmtDate(today, { short: true })}).`].filter(Boolean),
      });
      st.people[p.id] = p; id = p.id;
      const c = ensureCourt(st.leader); c.candidates.push(p.id); if (c.candidates.length > 8) c.candidates.shift();
    });
    return id;
  }
  /** A canon duelist joins the people the leader knows (to be named champion). */
  function adoptCanon(key) {
    const np = (ctx.canon.people || []).find((p) => p.name === key); if (!np) return null;
    const name = String(np.name).split(",")[0].trim();
    const have = Object.values(ctx.state.people).find((p) => p.name === name); if (have) return have.id;
    let id = null;
    ctx.mutate((st) => {
      const pid = uid("n");
      st.people[pid] = { id: pid, name, gender: "", age: np.age ?? null, born: np.born || "Earth", faction: np.faction, role: np.role, location: np.location || st.leader.colony, traits: [], relation: "", apparentAttitude: "formal", trueAttitude: "", agenda: "", secrets: "",
        knownFacts: [np.notes].filter(Boolean), status: "alive", ring: "mars", notable: true, met: true, blade: /never lost|undefeated/i.test(np.notes || "") ? 17 : 13, bladeStyle: /sickle/i.test(np.notes || "") ? "sickle" : "short sword" };
      id = pid;
    });
    return id;
  }

  // ---------------- duels ----------------
  const ids = { uid };
  function challengeSomeone(personId, terms) {
    const s = ctx.state, q = s.people[personId];
    if (!q || !isLeader()) return { error: "Choose someone." };
    if (leaderIsSaint(s)) return { error: "Saints refuse duels." };
    if (isSaint(q)) return { error: `${q.name} is a Saint and will not fight.` };
    let d;
    ctx.mutate((st) => { d = challenge(st, { by: st.player.name, against: q.name, againstId: q.id, toward: "other", terms }, { ...ids, month: st.leader.month, today: day(st.time) }); });
    return { duel: d };
  }
  function fight(duelId, fighter) {
    const c = court(); const d = c?.duels.find((x) => x.id === duelId); if (!d || d.status !== "pending") return;
    if (fighter === "champion" && (!c.champion || !d.terms.champions)) return;
    ctx.mutate((st) => { const x = st.leader.court.duels.find((y) => y.id === duelId); x.fighter = fighter; x.status = "fighting"; });
    return ctx.leader.playScene(d.sceneId);
  }
  function declineDuel(duelId) { ctx.mutate((st) => { decline(st, duelId, { ...ids, month: st.leader.month, today: day(st.time) }); }); }
  // A duel scene that was played becomes a fought duel (its outcome feeds the month through L1's scenes too).
  function settleDuels(st) {
    const L = st.leader, c = ensureCourt(L);
    for (const d of c.duels) {
      if (d.status !== "pending" && d.status !== "fighting") continue;
      const sc = L.scenes.find((x) => x.id === d.sceneId); if (!sc) continue;
      if (sc.status === "played") {
        d.status = "fought"; d.fighter = d.fighter || "leader"; d.outcome = String(sc.outcome || "").slice(0, 600);
        c.events.push({ id: uid("ce"), month: L.month, t: day(st.time), kind: "duel", personId: d.byId || d.againstId, title: `The duel with ${d.toward === "leader" ? d.by : d.against} was fought`, text: d.fighter === "champion" && c.champion ? `${c.champion.name} fought in your name, to ${d.terms.to}.` : `You fought in person, to ${d.terms.to}.`, brief: false });
      }
    }
  }
  // L1's endScene: settle the duel right after the scene ends.
  const endScene = ctx.leader.endScene;
  ctx.leader.endScene = async () => { await endScene(); if (isLeader()) ctx.mutate((st) => settleDuels(st)); };
  ctx.hooks.on("turn:before", (p) => {
    const s = ctx.state; if (!isLeader() || !s.leader.scene) return;
    const d = (s.leader.court?.duels || []).find((x) => x.sceneId === s.leader.scene.id); if (!d) return;
    p.addPromptSection("The duel", duelSection(s, d.fighter ? d : { ...d, fighter: "leader" }));
  });

  // ---------------- the combined monthly call ----------------
  // Court decrees (Orders tab) become structured business when the month is resolved.
  function decreeAction(st, o) {
    const m = /^court-(reward|investigate|oath)-([\w-]+)$/.exec(o.decree || ""); if (!m) return null;
    const pid = st.leader.council[m[2]]; const q = pid && st.people[pid]; if (!q) return null;
    return { id: uid("ca"), type: m[1], seat: m[2], personId: q.id, name: q.name, target: "", marks: m[1] === "reward" ? 2000 : m[1] === "investigate" ? 1000 : 0, depth: m[1] === "investigate" ? "quiet" : "", a: null, b: null, orderId: o.id, month: st.leader.month, status: "pending" };
  }
  ctx.hooks.on("leader:resolve:before", ({ key, orders, addPromptSection, addOrderContext }) => {
    if (!isLeader()) return;
    const lapsed = [];
    ctx.mutate((st) => {
      const c = ensureCourt(st.leader);
      for (const o of orders) if (/^court-/.test(o.decree || "") && !c.actions.some((a) => a.orderId === o.id)) { const a = decreeAction(st, o); if (a) c.actions.push(a); }
      prune(st);
      settleDuels(st);
      // a challenge left unanswered by the month's end: the champion answers it off-stage, or it counts as refused
      for (const d of c.duels) {
        if (d.status !== "pending") continue;
        if (d.toward === "leader" && c.champion && d.terms.champions && st.people[c.champion.personId]?.status !== "dead") {
          d.fighter = "champion"; d.status = "fought"; d.outcome = `Fought off-stage by ${c.champion.name}.`; lapsed.push(d);
          const sc = st.leader.scenes.find((x) => x.id === d.sceneId); if (sc && sc.status === "offered") sc.status = "set aside";
        } else decline(st, d.id, { ...ids, month: st.leader.month, today: day(st.time) });
      }
    });
    const r = courtPrompt(ctx.state, orders, { rand: seedRand(`${key}:court-roll`), extra: extra() });
    rolls = r.rolls;
    addPromptSection("The court (hidden)", r.section);
    for (const t of r.contexts) addOrderContext(t);
    for (const d of lapsed) addOrderContext(`court duel [${d.id}]: ${d.by} against ${d.against}, to ${d.terms.to} for ${d.terms.stakes}; the leader's champion ${d.outcome.replace(/^Fought off-stage by /, "").replace(/\.$/, "")} fought it off-stage: decide who won and report it in court.duels.`);
    for (const d of court().duels.filter((x) => x.status === "fought" && x.month === ctx.state.leader.month && !lapsed.includes(x))) addOrderContext(`court duel [${d.id}]: fought up close (see PERSONAL SCENES); report its result in court.duels.`);
  });

  ctx.hooks.on("leader:resolve:after", ({ key, result }) => {
    if (!isLeader()) return;
    const reply = normalizeCourt(result?.raw?.court, ctx.state, extra());
    const rand = seedRand(`${key}:court`);
    const intel = [];
    ctx.mutate((st) => {
      const L = st.leader, c = ensureCourt(L), today = day(st.time);
      const journal = (t) => st.journal.push({ t: st.time, text: t });
      applyCourtReply(st, reply, { month: key, extra: extra() });
      const res = resolveActions(st, result.outcomes, reply, { rolls, rand, uid, month: key, today, powerName, carried: L.orders.filter((o) => o.from === "carried") });
      for (const a of c.actions) { const o = L.orders.find((x) => x.id === a.orderId); if (o) { o.from = "decree"; o.decree = "court:" + a.id; } }
      res.journal.forEach(journal); intel.push(...res.intel);
      if (res.spent) L.history[L.history.length - 1]?.notes?.push(`Court business cost ${fmt(res.spent)} marks.`);
      // duels the storyteller settled
      for (const r of reply.duels) {
        const d = c.duels.find((x) => x.id === r.id); if (!d || !r.outcome) continue;
        const verdict = r.outcome === "won" ? "Your side won." : r.outcome === "lost" ? "Your side lost." : r.outcome === "drawn" ? "Neither side prevailed." : "It was not fought.";
        d.outcome = `${verdict} ${d.outcome || ""}`.trim().slice(0, 600);
        if (d.status !== "declined") d.status = "fought";
        for (const n of r.dead) { const q = Object.values(st.people).find((p) => p.name === n); if (q) { q.status = "dead"; const sid = seatOf(L, q.id); if (sid) delete L.council[sid]; if (c.champion?.personId === q.id) c.champion = null; } }
        c.events.push({ id: uid("ce"), month: key, t: today, kind: "duel", personId: d.byId || d.againstId, title: `The duel's verdict: ${d.toward === "leader" ? d.by : d.against}`, text: verdict + (r.dead.length ? ` Dead: ${r.dead.join(", ")}.` : ""), brief: true });
      }
      // betrayals the storyteller surfaced
      const bySeat = new Map(councilList(st, extra()).map((m) => [m.seat, m.person]));
      for (const b of reply.betrayals) {
        const q = bySeat.get(b.seat); if (!q) continue;
        const v = betrayalText({ kind: b.kind, name: q.name, power: c.hidden.suborned[q.id] || "", amount: 0 }, { powerName, colony: L.colony });
        if (b.kind === "defect") { delete L.council[b.seat]; q.relation = "fled your council"; q.ring = "mars"; q.apparentAttitude = "hostile"; }
        c.events.push({ id: uid("ce"), month: key, t: today, kind: "betrayal", personId: q.id, title: v.title, text: b.text || v.text, brief: true });
        journal(`${v.title}.`);
      }
      // challenges the storyteller declared
      for (const ch of reply.challenges) {
        const q = Object.values(st.people).find((p) => p.name === ch.by && p.status !== "dead"); if (!q || q.name === st.player.name) continue;
        const d = challenge(st, { by: q.name, byId: q.id, against: st.player.name, toward: "leader", terms: ch, why: ch.why }, { uid, month: key, today });
        journal(d.status === "declined" ? `${q.name} challenged you; you declined, as Saints do.` : `${q.name} challenged you to a duel, to ${d.terms.to}.`);
      }
      // the court's own month
      const drift = driftMonth(st, { rand, extra: extra(), month: key });
      for (const b of drift.betrayals) {
        if (!b.surfaced) continue;
        const v = betrayalText(b, { powerName, colony: L.colony });
        if (b.kind !== "conspire") c.events.push({ id: uid("ce"), month: key, t: today, kind: "betrayal", personId: b.personId, title: v.title, text: v.text, brief: true });
        journal(`${v.title}.`);
        const q = st.people[b.personId];
        if (q) { const f = `${v.text} (${fmtDate(today, { short: true })})`; q.knownFacts = [...(q.knownFacts || []), f].slice(-20); }
        intel.push({ about: b.name, kind: "person", text: v.text.slice(0, 400), source: "seen", reliability: 0.9, asOf: today, where: L.colony });
        if (b.kind === "conspire" && q) challenge(st, { by: q.name, byId: q.id, against: st.player.name, toward: "leader", terms: { to: "yield", stakes: `the leadership of ${L.colony}`, champions: true }, why: v.text }, { uid, month: key, today });
      }
      if (c.events.length > 40) c.events.splice(0, c.events.length - 40);
    });
    for (const i of intel) ctx.intel.add(i);
  });

  // ---------------- the briefing: what surfaced, and figures the leader can check ----------------
  ctx.hooks.on("leader:briefing", ({ month, addSection }) => {
    if (!isLeader()) return;
    let figs = [];
    ctx.mutate((st) => {
      figs = checkFigures(st, month, { reportsOnly: true });
      const c = ensureCourt(st.leader);
      for (const f of figs.filter((x) => x.wrong)) c.events.push({ id: uid("ce"), month, t: day(st.time), kind: "figure", personId: f.personId, title: `${f.name}'s figure didn't match`, text: `${f.name} reported ${fmt(f.reported)} for ${f.stat}; your own ledgers show ${fmt(Math.round(f.true * 10) / 10)}.`, brief: false });
    });
    for (const e of (court()?.events || []).filter((x) => x.month === month && x.brief).slice(-3)) addSection({ title: `Court: ${e.title}`, by: "", text: e.text });
  });

  // ---------------- decrees ----------------
  function courtDecrees(v, s) {
    const L = s.leader; if (!L) return [];
    const c = L.court || {}; const out = [];
    const who = (sid) => { const id = L.council[sid]; return id ? s.people[id] : null; };
    const ls = who("lifeSupport");
    if (ls && v.chain.every((x) => x.state === "ok") && v.treasury.marks >= 2000) out.push({ id: "court-reward-lifeSupport", weight: 2.5, label: "Reward the life-support chief", text: `Court: reward ${ls.name} with 2,000 marks from the treasury for keeping the chain sound.` });
    const tr = who("treasury");
    if (tr && v.treasury.marks >= 1000) out.push({ id: "court-investigate-treasury", weight: v.treasury.net < 0 || (c.perceived?.[tr.id]?.wrong || 0) > 0 ? 4.5 : 1.4, label: "Investigate the treasury", text: `Court: a quiet inquiry into ${tr.name}'s dealings (1,000 marks).` });
    const sec = who("security");
    if (sec && v.stability.value < 50 && !c.oaths?.[sec.id]) out.push({ id: "court-oath-security", weight: 3, label: "Demand the security chief's oath", text: `Court: ${sec.name} to swear an oath of loyalty to you before witnesses.` });
    return out;
  }
  ctx.leader.registerDecrees(courtDecrees);
  /** Court decrees for the Court tab (not already ordered), as structured business. */
  function decrees() {
    const v = ctx.leader.view(); if (!v) return [];
    const have = new Set(ctx.state.leader.orders.map((o) => o.decree).filter(Boolean));
    return courtDecrees(v, ctx.state).filter((d) => !have.has(d.id));
  }
  function queueDecree(id) {
    const st = ctx.state; const fake = decreeAction(st, { decree: id, id: "" }); if (!fake) return { error: "That business no longer applies." };
    const { id: _i, orderId: _o, status: _s, month: _m, ...a } = fake;
    return queue(a);
  }

  // ---------------- the API ----------------
  const api = {
    get active() { return isLeader(); },
    view: () => (isLeader() ? visibleCourt(ctx.state, extra()) : null),
    queue, cancel, findCandidate, adoptCanon, challenge: challengeSomeone, fight, decline: declineDuel, decrees, queueDecree,
    known: (opts) => (isLeader() ? knownPeople(ctx.state, opts) : []),
    household: () => (isLeader() ? household(ctx.state) : []),
    canonChampions: () => (isLeader() ? canonChampions(ctx.state, ctx.canon.people || []) : []),
    candidates: () => (isLeader() ? (court()?.candidates || []).map((id) => ctx.state.people[id]).filter(Boolean).map((q) => ({ personId: q.id, name: q.name, age: q.age, role: q.role, for: q.courtCandidate || "", reputation: q.forge?.reputation || "", backstory: q.forge?.backstory || "", manner: q.apparentAttitude || "" })) : []),
    investigator: (pid) => (isLeader() ? investigatorFor(ctx.state, pid)?.name || "" : ""),
    seats: () => (isLeader() ? visibleCourt(ctx.state, extra()).seats : []),
  };
  ctx.court = api;
  ctx.registerTab(courtTab(ctx, api));
}
