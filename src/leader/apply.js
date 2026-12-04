// Applying one month of leader mode (SPEC §14): the combined reply goes into state in one mutate:
// the world turn for every other power (world/turn.js applyWorldTurn, the same validation and canon
// rules as Phase 2), the leader's colony deltas (clamped), the chain, the books, projects, legitimacy,
// order outcomes, next month's briefing, letters, scenes, the chronicle, and one month of time.
// Pure functions over a state draft (no DOM, no capabilities).
import { applyWorldTurn, arriveOrders, scheduledLeaks } from "../world/turn.js";
import { syncScheduled } from "../world/seed.js";
import { sourceProfile, routeLeak } from "../world/leaks.js";
import { earthArrival, silenceAt, addDays } from "../world/schedule.js";
import { COLONIES, LEADER_LIMITS } from "./data.js";
import { clampColonyDeltas, clampLegit, applyColonyDeltas, chainStep, closeBooks, updateProjects, councilList, reportReliability, monthEnd, clamp, round1, legitDanger } from "./state.js";
import { uid } from "../core/ids.js";

const A = (v) => (Array.isArray(v) ? v : []);
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

/** The leader's sources: council-level and official for their own colony and backer (SPEC §8). */
export function leaderProfile(state, geo) {
  const prof = sourceProfile(state, geo);
  const L = state.leader, info = COLONIES[L.colony] || {};
  prof.tier = "council";
  prof.allied = [...new Set([...prof.allied, L.power, ...(info.forces || []), L.backer.id].filter(Boolean))];
  const council = councilList(state).map(({ person }) => ({ name: person.name, official: true, location: L.colony }));
  prof.insiders = [...prof.insiders, ...council];
  prof.knows = [...new Set([...prof.knows, ...council.map((c) => c.name.toLowerCase())])];
  return prof;
}

/** Report items -> intel items (source "report", by the member) plus the hidden truth record. */
export function reportIntel(reports, state, { asOf, month }) {
  const intel = [], truth = [];
  const members = new Map(councilList(state).map((c) => [c.seat, c]));
  for (const r of reports) {
    const m = members.get(r.seat); if (!m) continue;
    const rel = reportReliability(m.person);
    for (const it of r.items || []) {
      intel.push({ about: it.about, kind: it.kind || "news", text: it.text, source: "report", reliability: rel.apparent, asOf, where: it.where, by: m.person.name });
      truth.push({ month, by: m.person.name, about: it.about, apparent: rel.apparent, reliability: rel.truth, ...(it.figure ? { figure: { stat: it.figure.stat, reported: it.figure.reported, true: null } } : {}) });
    }
  }
  return { intel, truth };
}

/** The new briefing from a reply's reports (council members' names attached). */
export function makeBriefing(state, { month, reports, envoys = [], chronicle = "", source = "model", made }) {
  const members = new Map(councilList(state).map((c) => [c.seat, c]));
  return {
    month, made: made || state.time, source, chronicle: String(chronicle || "").slice(0, 2000),
    reports: reports.filter((r) => members.has(r.seat)).map((r) => { const m = members.get(r.seat); return { seat: r.seat, personId: m.person.id, name: m.person.name, title: m.title, text: r.text, items: (r.items || []).length }; }),
    envoys: envoys.slice(0, LEADER_LIMITS.envoys), extra: [],
  };
}

/** Letters whose time has come (Earth letters wait out the Silence). Mutates; returns the delivered. */
export function deliverLetters(state) {
  const L = state.leader; if (!L) return [];
  const today = String(state.time).slice(0, 10), silent = !!silenceAt(today);
  const due = [], keep = [];
  for (const l of A(L.pendingLetters)) ((l.deliverAt <= today && !(l.earth && silent)) ? due : keep).push(l);
  L.pendingLetters = keep;
  const col = state.world?.colonies?.[L.colony];
  for (const l of due) {
    if (l.quotaChange && col?.economy) col.economy.quota = clamp(round1(N(col.economy.quota) + l.quotaChange), 0, 8);
    L.letters.push({ id: l.id, from: l.from, text: l.text, sent: l.sent, arrived: today, earth: !!l.earth });
  }
  if (L.letters.length > 20) L.letters.splice(0, L.letters.length - 20);
  return due;
}

/** Queue letters written this month: Earth letters arrive late (earthArrival), local ones on the 1st. */
export function queueLetters(state, letters, { month }) {
  const L = state.leader; const written = monthEnd(month);
  for (const l of letters) {
    const earth = !!l.earth && L.backer.earth;
    const deliverAt = earth ? earthArrival(addDays(written, -10), 12) : addDays(written, 1);
    L.pendingLetters.push({ id: uid("l"), from: l.from, text: l.text, sent: written, deliverAt, earth, quotaChange: l.quotaChange || 0 });
  }
  if (L.pendingLetters.length > 12) L.pendingLetters.splice(0, L.pendingLetters.length - 12);
}

/**
 * Apply a normalised combined reply (prompts.js normalizeResolution) to the state draft.
 * opts: {month, key, geo, rand}. Returns {intel: [items to add through ctx.intel], from, to, notes}.
 * Sets world.lastTurn = key, so Phase 2's time:advanced handler never runs this month a second time.
 */
export function applyResolution(st, r, { month, key, geo, rand = Math.random }) {
  const W = st.world, L = st.leader, col = W.colonies[L.colony];
  const from = st.time;
  // ---- the world turn for every other power (same apply as Phase 2) ----
  arriveOrders(W, month);
  const res = applyWorldTurn(W, r.world, { month, key, geo, rand, source: "leader" });
  syncScheduled(W, `${key}-01`);
  const prof = leaderProfile(st, geo);
  for (const l of [...res.leaks, ...scheduledLeaks(W, month)]) {
    const rt = routeLeak(l, prof, { geo, rand });
    if (rt) W.pending.push({ ...rt.item, deliverAt: rt.deliverAt, earth: rt.earth });
  }
  if (W.pending.length > 60) W.pending.splice(0, W.pending.length - 60);
  // ---- the leader's colony ----
  const d = clampColonyDeltas(r.colony, col);
  applyColonyDeltas(col, d);
  const notes = chainStep(col.stats);
  updateProjects(col, r.projects, month);
  const books = closeBooks(col);
  const lg = clampLegit(r.legitimacy);
  // small drifts the rules own: a missed quota costs the backer's patience, unrest costs the people's
  const quota = N(col.economy.quota), out = N(col.stats.deuterium);
  if (quota > 0 && out < quota * 0.9) { lg.backer -= 2; notes.push("The quota fell short."); }
  if (N(col.stats.stability) < 30) lg.people -= 1;
  L.legitimacy.people = clamp(Math.round(L.legitimacy.people + lg.people));
  L.legitimacy.backer = clamp(Math.round(L.legitimacy.backer + lg.backer));
  if (legitDanger(L.legitimacy)) notes.push("Your hold on office is in danger.");
  // ---- outcomes, history, carried orders ----
  L.history.push({ month, chronicle: r.chronicle, outcomes: r.outcomes.map(({ n, text, status, reason }) => ({ n, text, status, reason })), legitimacy: { ...L.legitimacy }, deltas: { ...d, groups: undefined, legitimacy: { people: lg.people, backer: lg.backer }, net: books.net }, notes });
  if (L.history.length > 24) L.history.splice(0, L.history.length - 24);
  L.recentDecrees = A(L.orders).map((o) => o.decree).filter(Boolean).slice(0, 40);
  L.orders = r.outcomes.filter((o) => o.status === "ongoing").map((o) => ({ id: uid("o"), text: o.text, from: "carried" })).slice(0, 12);
  // ---- scenes: this month's are now resolved; new ones are offered ----
  for (const sc of L.scenes) if (!sc.fed && sc.status !== "playing") { sc.fed = true; if (sc.status === "offered") sc.status = "set aside"; }
  for (const sc of r.scenes) L.scenes.push({ id: uid("s"), month: key, title: sc.title, kind: sc.kind, setup: sc.setup, where: sc.where, who: sc.who, status: "offered", outcome: "", fed: false });
  if (L.scenes.length > 12) L.scenes.splice(0, L.scenes.length - 12);
  L.seeds = r.seeds;
  // ---- the chronicle and journal (visible: written as the leader knows it) ----
  const end = monthEnd(month);
  if (r.chronicle) st.chronicle.push({ from: `${month}-01`, to: end, text: r.chronicle.slice(0, 2000) });
  const done = r.outcomes.filter((o) => o.status === "done").length;
  st.journal.push({ t: `${end}T20:00Z`, text: `${month}: month in office closed; ${r.outcomes.length ? `${done} of ${r.outcomes.length} orders done` : "no orders given"}.` });
  // ---- time: one month, to the 1st of the next ----
  const next = `${key}-01T08:00Z`;
  if (String(st.time) < next) st.time = next;
  L.month = key; L.turns += 1;
  W.lastTurn = key; W.turns = (W.turns || 0) + 1; W.lastRunTime = st.time;
  const today = String(st.time).slice(0, 10);
  W.incoming = (W.incoming || []).filter((i) => i.expires >= today);
  // ---- next month's briefing ----
  queueLetters(st, r.letters, { month });
  deliverLetters(st);
  L.briefing = makeBriefing(st, { month: key, reports: r.reports, envoys: r.envoys, chronicle: "", source: "model" });
  L.suggested = { month: key, items: r.decrees || [] };
  const ri = reportIntel(r.reports, st, { asOf: end, month: key });
  L.truth.push(...ri.truth); if (L.truth.length > 60) L.truth.splice(0, L.truth.length - 60);
  const envoyIntel = r.envoys.map((e) => ({ about: e.from, kind: "news", text: `Envoy: ${e.text}`.slice(0, 400), source: "told", reliability: 0.7, asOf: end, where: L.colony }));
  return { intel: [...ri.intel, ...envoyIntel], from, to: st.time, notes, res };
}
