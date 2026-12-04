// Leader mode state (SPEC §14): the shape of state.leader, the leader's colony economy, the council,
// the dashboard view and the clamps. Pure functions (no DOM, no capabilities): unit-tested in
// tools/test/test_leader.mjs.
//
// OWNERSHIP (one source of truth):
// - The colony's numbers live in state.world.colonies[colony] (hidden for every other colony):
//     stats {population, marsBorn, airReserveDays, foodLocalPct, stability, deuterium, garrison}   (Phase 2)
//          + {waterReserveDays, powerPct}                                                          (added here)
//     economy {treasury, debt, quota, income, spending}   projects [{id, name, months, progress, cost, status, ...}]
//   They exist whether or not anyone plays the leader, so a person who rises to lead (L4) finds them there.
// - Everything about the leader as a ruler lives in state.leader (see makeLeader()): the seat, the
//   backer, legitimacy {people, backer}, the council seats, the orders being drafted, the briefing,
//   letters, scenes, history, and hidden bookkeeping (seeds, truth) that is never rendered.
import { COLONIES, SEATS, FAMILY_SEATS, OPTIONAL_SEATS, MANNERS, LEADER_LIMITS, STATUSES, leaderBackgroundBy, CUSTOM_LEADER } from "./data.js";
import { skeleton } from "../rules/forge.js";
import { SKILLS } from "../rules/skills.js";
import { surnameOf } from "../rules/names.js";
import { complicationBy } from "../rules/complications.js";
import { uid } from "../core/ids.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
export const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
export const round1 = (v) => Math.round(v * 10) / 10;
export const LEADER_VERSION = 1;

// ---------------- months ----------------
export const monthOf = (iso) => String(iso || "").slice(0, 7);
export function nextMonth(m) { const [y, mo] = String(m).split("-").map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; }
export function monthEnd(m) { const [y, mo] = String(m).split("-").map(Number); const d = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${m}-${String(d).padStart(2, "0")}`; }

// ---------------- the leader record ----------------
/** A fresh state.leader. colony: a major colony name; notable: the canon name played, or "". */
export function makeLeader({ colony, title, time, notable = "", background = "", displaced = [] }) {
  const info = COLONIES[colony];
  if (!info) throw new Error("Unknown colony: " + colony);
  const bg = leaderBackgroundBy(background);
  const legit = notable ? { people: 55, backer: 62 } : { ...(bg || CUSTOM_LEADER).legit };
  return {
    v: LEADER_VERSION, colony, power: info.power, title: S(title, 120), since: String(time || "").slice(0, 10),
    backer: { id: info.backer.id, name: info.backer.name, earth: !!info.backer.earth },
    notable: S(notable, 80), background: S(background, 40), displaced: A(displaced).map((x) => S(x, 80)).slice(0, 4),
    month: monthOf(time), turns: 0, seeded: false,
    legitimacy: { people: clamp(legit.people), backer: clamp(legit.backer) },
    council: {},            // seat id -> person id (people live in state.people; their court numbers are hidden)
    orders: [],             // [{id, text, from: "player"|"decree"|"carried", decree?}] the month's draft
    briefing: null,         // {month, made, source: "model"|"rules", chronicle?, reports: [{seat, personId, name, title, text, items: n}], envoys: [{from, text}], extra: [{title, by, text}]}
    letters: [],            // received: [{id, from, text, sent, arrived, earth}]
    history: [],            // [{month, chronicle, outcomes: [{n, text, status, reason}], legitimacy: {people, backer}, deltas}]
    scenes: [],             // [{id, month, title, kind, setup, where, who: [], status: "offered"|"playing"|"played"|"set aside", outcome}]
    scene: null,            // {id, logStart, startedAt} while a scene is being played in the Story tab
    // hidden bookkeeping: never rendered
    pendingLetters: [],     // [{id, from, text, sent, deliverAt, earth, quotaChange}]
    seeds: [],              // next month's notes from the storyteller
    truth: [],              // [{month, by, about, apparent, reliability, figure}] what a report hid or bent (for later scandals)
  };
}

/** The leader's colony gets its economy fields (idempotent; deterministic from canon). */
export function ensureColonyEconomy(col, name, place = null) {
  const info = COLONIES[name] || {};
  const st = col.stats = O(col.stats);
  const power = String(place?.public?.Power || "Fusion");
  if (!Number.isFinite(st.waterReserveDays)) st.waterReserveDays = Math.round(N(st.airReserveDays, 60) * 0.9 + 10);
  if (!Number.isFinite(st.powerPct)) st.powerPct = /salvaged/i.test(power) ? 88 : /solar/i.test(power) ? 96 : 100;
  if (!Number.isFinite(st.deuterium)) st.deuterium = 0;
  const ec = col.economy = O(col.economy);
  if (!Number.isFinite(ec.treasury)) ec.treasury = N(info.treasury, 50000);
  if (!Number.isFinite(ec.debt)) ec.debt = N(info.debt, 0);
  if (!Number.isFinite(ec.quota)) ec.quota = round1(N(st.deuterium) * N(info.quotaShare, 1));
  if (!Array.isArray(col.projects)) col.projects = [];
  const b = budget(col);
  if (!Number.isFinite(ec.income)) ec.income = b.income;
  if (!Number.isFinite(ec.spending)) ec.spending = b.spending;
  return col;
}

// ---------------- economy (game rules, not canon: canon/OPEN_QUESTIONS.md) ----------------
/** Monthly income and spending in marks, with their lines. */
export function budget(col) {
  const st = O(col.stats), ec = O(col.economy);
  const pop = N(st.population), out = Math.max(0, N(st.deuterium)), quota = Math.max(0, N(ec.quota));
  const proj = A(col.projects).filter((p) => p.status === "active").reduce((s, p) => s + Math.max(0, N(p.cost)), 0);
  const fuel = quota > 0 ? Math.min(out, quota) * 6000 + Math.max(0, out - quota) * 15000 : out * 15000;
  const inc = [["Deuterium" + (quota > 0 ? " (quota at the bloc price, surplus at market)" : " sold on contract"), Math.round(fuel)], ["Store, rents and services", Math.round(pop * 2.5)]];
  const spend = [["Life support and upkeep", Math.round(pop * 1.5)], ["Imported food and parts", Math.round(pop * ((100 - clamp(N(st.foodLocalPct))) / 100) * 3)], ["Garrison and watch", Math.round(N(st.garrison) * 25)], ["Debt service", Math.round(N(ec.debt) * 0.01)], ["Projects", Math.round(proj)]];
  const income = inc.reduce((s, x) => s + x[1], 0), spending = spend.reduce((s, x) => s + x[1], 0);
  return { income, spending, net: income - spending, lines: { income: inc, spending: spend } };
}

// ---------------- the life-support chain ----------------
const linkState = (v, ok, strained) => (v >= ok ? "ok" : v >= strained ? "strained" : "failing");
/** The chain as the dashboard shows it: power feeds air and water; water feeds food. */
export function chain(stats) {
  const st = O(stats);
  const power = { id: "power", label: "Power", value: Math.round(N(st.powerPct, 100)), unit: "% of demand", state: linkState(N(st.powerPct, 100), 95, 80), dragged: [] };
  const air = { id: "air", label: "Air", value: Math.round(N(st.airReserveDays)), unit: "days in reserve", state: linkState(N(st.airReserveDays), 60, 30), dragged: [] };
  const water = { id: "water", label: "Water", value: Math.round(N(st.waterReserveDays)), unit: "days in reserve", state: linkState(N(st.waterReserveDays), 60, 30), dragged: [] };
  const food = { id: "food", label: "Food", value: Math.round(N(st.foodLocalPct)), unit: "% grown here", state: linkState(N(st.foodLocalPct), 40, 20), dragged: [] };
  if (power.state !== "ok") { air.dragged.push("power"); water.dragged.push("power"); }
  if (water.state === "failing") food.dragged.push("water");
  return [power, air, water, food];
}
/** One month of the chain dragging itself down (after the storyteller's deltas). Mutates stats; returns notes. */
export function chainStep(stats) {
  const st = stats, notes = [];
  const pw = N(st.powerPct, 100);
  if (pw < 85) {
    const loss = Math.round((85 - pw) * 0.6);
    st.airReserveDays = clamp(N(st.airReserveDays) - loss, 0, 400); st.waterReserveDays = clamp(N(st.waterReserveDays) - loss, 0, 400);
    notes.push(`Power short (${pw}%): air and water reserves fell by ${loss} days.`);
  }
  if (N(st.waterReserveDays) < 30) { st.foodLocalPct = clamp(N(st.foodLocalPct) - 2); notes.push("Water short: the greenhouses were cut back."); }
  if (N(st.airReserveDays) < 15) { st.stability = clamp(N(st.stability) - 3); notes.push("Air nearly gone: fear in the corridors."); }
  return notes;
}

// ---------------- legitimacy ----------------
export const legitOverall = (l) => Math.round((clamp(N(l?.people)) + clamp(N(l?.backer))) / 2);
export const peopleWords = (v) => (v >= 75 ? "cheered in the corridors" : v >= 55 ? "accepted" : v >= 40 ? "grumbled about" : v >= 25 ? "resented" : "openly defied");
export const backerWords = (v) => (v >= 75 ? "trusted" : v >= 55 ? "satisfied" : v >= 40 ? "watching you" : v >= 25 ? "losing patience" : "looking for your replacement");
export const stabilityWords = (v) => (v >= 75 ? "settled" : v >= 55 ? "steady" : v >= 40 ? "uneasy" : v >= 25 ? "tense" : "on the edge");
export const moodWords = (v) => (v >= 75 ? "content" : v >= 55 ? "satisfied" : v >= 40 ? "restless" : v >= 25 ? "angry" : "furious");
/** Removal danger (L4 acts on it; L1 only warns): either side under 20. */
export const legitDanger = (l) => clamp(N(l?.people)) < 20 || clamp(N(l?.backer)) < 20;

// ---------------- clamps ----------------
const lim = (v, m) => clamp(Math.round(N(v) * 10) / 10, -m, m);
/** Clamp a resolution's colony deltas (one month). Returns clean deltas. */
export function clampColonyDeltas(d, col) {
  const L = LEADER_LIMITS, x = O(d), st = O(col?.stats), ec = O(col?.economy);
  const pop = N(st.population), gar = N(st.garrison), tre = Math.abs(N(ec.treasury)), debt = Math.abs(N(ec.debt));
  const out = {
    airReserveDays: Math.round(lim(x.airReserveDays, L.airReserveDays)), waterReserveDays: Math.round(lim(x.waterReserveDays, L.waterReserveDays)),
    foodLocalPct: Math.round(lim(x.foodLocalPct, L.foodLocalPct)), powerPct: Math.round(lim(x.powerPct, L.powerPct)), stability: Math.round(lim(x.stability, L.stability)),
    deuterium: lim(x.deuterium, L.deuterium),
    population: Math.round(clamp(N(x.population), -Math.ceil(pop * L.populationPct / 100), Math.ceil(pop * L.populationPct / 100))),
    garrison: Math.round(clamp(N(x.garrison), -Math.ceil(gar * L.garrisonPct / 100) - 5, Math.ceil(gar * L.garrisonPct / 100) + 5)),
    treasury: Math.round(clamp(N(x.treasury), -Math.max(L.treasuryMin, tre * L.treasuryPct / 100), Math.max(L.treasuryMin, tre * L.treasuryPct / 100))),
    debt: Math.round(clamp(N(x.debt), -Math.max(L.debtMin, debt * L.debtPct / 100), Math.max(L.debtMin, debt * L.debtPct / 100))),
    mood: S(x.mood, 200), groups: {},
  };
  for (const [gid, g] of Object.entries(O(x.groups))) {
    if (!col?.groups?.[gid]) continue;
    out.groups[gid] = { mood: Math.round(lim(O(g).mood, L.groupMood)), demand: S(O(g).demand, 120) };
  }
  return out;
}
export const clampLegit = (d) => ({ people: Math.round(lim(O(d).people, LEADER_LIMITS.legitimacy)), backer: Math.round(lim(O(d).backer, LEADER_LIMITS.legitimacy)), why: S(O(d).why, 200) });

/** Apply clean deltas to the colony (mutates). */
export function applyColonyDeltas(col, d) {
  const st = col.stats, ec = col.economy;
  st.airReserveDays = clamp(N(st.airReserveDays) + d.airReserveDays, 0, 400);
  st.waterReserveDays = clamp(N(st.waterReserveDays) + d.waterReserveDays, 0, 400);
  st.foodLocalPct = clamp(N(st.foodLocalPct) + d.foodLocalPct);
  st.powerPct = clamp(N(st.powerPct, 100) + d.powerPct, 0, 120);
  st.stability = clamp(N(st.stability) + d.stability);
  st.deuterium = clamp(round1(N(st.deuterium) + d.deuterium), 0, 6);
  st.population = Math.max(0, N(st.population) + d.population);
  st.garrison = Math.max(0, N(st.garrison) + d.garrison);
  ec.treasury = Math.round(N(ec.treasury) + d.treasury);
  ec.debt = Math.max(0, Math.round(N(ec.debt) + d.debt));
  if (d.mood) col.mood = d.mood;
  for (const [gid, g] of Object.entries(d.groups)) { const gr = col.groups[gid]; if (!gr) continue; gr.mood = clamp(N(gr.mood) + g.mood); if (g.demand) gr.demand = g.demand; }
}
/** Run the month's books after the deltas: income, spending, projects' costs; overdraft becomes debt. */
export function closeBooks(col) {
  const b = budget(col), ec = col.economy;
  ec.income = b.income; ec.spending = b.spending;
  ec.treasury = Math.round(N(ec.treasury) + b.net);
  if (ec.treasury < 0) { ec.debt = Math.round(N(ec.debt) - ec.treasury); ec.treasury = 0; }
  return b;
}

// ---------------- projects ----------------
const slugId = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
/** Merge the storyteller's project updates (new, progress, status). Active projects not mentioned advance one month. */
export function updateProjects(col, list, month) {
  const projects = col.projects = A(col.projects);
  const touched = new Set();
  for (const raw of A(list).slice(0, LEADER_LIMITS.projects)) {
    const p = O(raw); const name = S(p.name, 80); let id = S(p.id, 48);
    let cur = projects.find((x) => x.id === id) || (name ? projects.find((x) => x.name.toLowerCase() === name.toLowerCase()) : null);
    if (!cur) {
      if (!name || projects.filter((x) => x.status === "active").length >= 10) continue;
      id = id && !projects.some((x) => x.id === id) ? slugId(id) || "p" : slugId(name) || "p";
      while (projects.some((x) => x.id === id)) id += "-2";
      cur = { id, name, months: clamp(Math.round(N(p.months, 3)) || 3, 1, LEADER_LIMITS.projectMonths), progress: 0, cost: Math.max(0, Math.min(50000, Math.round(N(p.cost)))), status: "active", started: month, note: "" };
      projects.push(cur);
    }
    touched.add(cur.id);
    if (cur.status !== "active") { if (STATUS_P.includes(p.status) && p.status === "active") cur.status = "active"; else continue; }
    const step = clamp(Math.round(N(p.progress, 1)), 0, 3);
    cur.progress = clamp(cur.progress + step, 0, cur.months);
    if (Number.isFinite(+p.cost) && p.cost !== "") cur.cost = Math.max(0, Math.min(50000, Math.round(N(p.cost))));
    if (S(p.note)) cur.note = S(p.note, 200);
    if (STATUS_P.includes(p.status)) cur.status = p.status;
    if (cur.progress >= cur.months && cur.status === "active") cur.status = "done";
    if (cur.status === "done") { cur.progress = cur.months; cur.finished = cur.finished || month; }
  }
  for (const p of projects) if (p.status === "active" && !touched.has(p.id)) { p.progress = clamp(p.progress + 1, 0, p.months); if (p.progress >= p.months) { p.status = "done"; p.finished = month; } }
  if (projects.length > 24) projects.splice(0, projects.length - 24);
  return projects;
}
const STATUS_P = ["active", "done", "stalled", "abandoned"];

// ---------------- players ----------------
const TRAIT_SKILLS = { Ruthless: { Intrigue: 2 }, Charming: { Diplomacy: 2 }, Methodical: { Stewardship: 2 }, Loyal: { Stewardship: 1 }, Suspicious: { Intrigue: 1 }, Pragmatic: { Stewardship: 1, Martial: 1 }, Stern: { Martial: 1 },
  Respected: { Diplomacy: 1 }, Proud: { Diplomacy: 1 }, Bitter: { Intrigue: 1 }, Cunning: { Intrigue: 2 }, Just: { Learning: 1, Diplomacy: 1 }, Stubborn: { Stewardship: 1 }, Diplomatic: { Diplomacy: 2 },
  Driven: { Stewardship: 2 }, Charismatic: { Diplomacy: 2 }, Visionary: { Learning: 2 }, Exacting: { Stewardship: 1 }, Ambitious: { Intrigue: 1 }, "Sharp-tongued": { Diplomacy: 1 }, Diligent: { Stewardship: 1 },
  Impatient: { Martial: 1 }, Fair: { Diplomacy: 1 }, Scarred: { Martial: 2 }, Practical: { Stewardship: 2 }, Kind: { Diplomacy: 1 }, Firm: { Martial: 1 }, Calm: { Diplomacy: 1 }, Principled: { Learning: 1 } };
const traitList = (t) => (Array.isArray(t) ? t : String(t || "").split(/,\s*/)).map((x) => S(x, 40)).filter(Boolean).slice(0, 4);
/** The canon notables who can be played as this colony's leader. */
export function leaderOptions(colony, canonPeople = []) {
  const info = COLONIES[colony]; if (!info) return [];
  return info.leaders.map((l) => { const p = canonPeople.find((x) => x.name === l.name); return p ? { ...p, title: l.title, traits: traitList(p.traits) } : null; }).filter(Boolean);
}
/** A player sheet for a canon notable leading their colony. */
export function notablePlayer(np, colony, title) {
  const traits = traitList(np.traits);
  const skills = { Diplomacy: 10, Martial: 6, Stewardship: 10, Intrigue: 8, Learning: 8 };
  for (const t of traits) for (const [k, v] of Object.entries(TRAIT_SKILLS[t] || {})) skills[k] += v;
  for (const k of SKILLS) skills[k] = clamp(skills[k], 0, 20);
  const name = S(np.name, 60), age = N(np.age, 45);
  return {
    id: uid("pc"), name, gender: /^(Helen|Wei|Ana|Anouk|Priya|Leila|Ifeoma|Cassia|Margaret|Grace|Mother)\b/.test(name) ? "Woman" : "Man", age, born: np.born === "Mars" ? "Mars" : "Earth",
    background: { id: "notable", label: "Canon notable", text: S(np.role, 200), note: S(np.notes, 300) },
    homeColony: colony, location: colony, job: { id: "leader", label: S(title, 120), text: S(np.role, 200) }, faction: S(np.faction, 80),
    traits, traitNote: "", skills, blade: /Scarred|Stern|Brave/.test(traits.join(" ")) ? 9 : 5, bladeStyle: /Saints/.test(np.faction) ? "none (Saints refuse duels)" : "short sword",
    complication: { id: "canon", label: "Known trouble", text: S(np.notes, 300) },
    appearance: "", personality: "", history: "",
    stats: { marks: 1500, debt: 0, health: age > 60 ? 70 : 85, wellbeing: 55, standing: 80, renown: 60 }, alive: true,
    dynasty: { surname: surnameOf(name), members: [] },
  };
}
/** A player sheet from the wizard's leader draft. */
export const leaderTitle = (bgId, colony) => String((leaderBackgroundBy(bgId) || CUSTOM_LEADER).title || "Leader of {c}").replace("{c}", colony);
export function buildLeaderPlayer(d, colony) {
  const b = leaderBackgroundBy(d.background) || CUSTOM_LEADER;
  const info = COLONIES[colony];
  const title = String(b.title || "Leader of {c}").replace("{c}", colony);
  const skills = {}; for (const k of SKILLS) skills[k] = 7;
  for (const [k, v] of Object.entries(b.skills || {})) skills[k] += v;
  for (const k of SKILLS) skills[k] = clamp(skills[k], 0, 20);
  const name = String(d.name || "").trim().slice(0, 60);
  const c = complicationBy(d.complication);
  return {
    id: uid("pc"), name, gender: d.gender, age: Number(d.age), born: d.born,
    background: { id: b.id, label: b.label, text: d.background === "custom" ? S(d.backgroundText, 600) : b.blurb, note: "" },
    homeColony: colony, location: colony, job: { id: "leader", label: title, text: `Leads ${colony}; answers to ${info ? info.backer.name : "no one"}.` },
    faction: factionFor(colony), traits: [...(d.traits || [])], traitNote: S(d.traitText, 300),
    skills, blade: clamp(3 + (b.blade || 0), 0, 20), bladeStyle: b.id === "bishop" ? "none (Saints refuse duels)" : (b.blade || 0) >= 4 ? "short sword" : "knife",
    complication: c ? { id: c.id, label: c.label, text: c.blurb } : { id: "custom", label: "Custom", text: S(d.complicationText, 600) },
    appearance: "", personality: "", history: "",
    stats: { marks: b.marks ?? 500, debt: c?.debt || 0, health: 82 + (c?.health || 0), wellbeing: 55, standing: 70, renown: b.renown ?? 15 }, alive: true,
    dynasty: { surname: surnameOf(name), members: [] },
  };
}
const FACTION_OF = { "Utopia settlements": "Qilian Construction Corps", "Zhurong Landing": "Continental Compact (state)", "Corvane Arcadia": "House Corvane", "Accord state colony": "Atlantic Accord (state)", "Federation colony": "European Federation (state)",
  "Sol Nascente colony": "Sol Nascente", "Bustani": "Bustani consortium", "Concord lease": "Khatri-Mansour", "Gaia's Gate": "Gaia's Gate", "Bountiful": "Church of the New World Saints" };
export const factionFor = (colony) => FACTION_OF[colony] || "Unaligned";

// ---------------- the council ----------------
const SECRETS = ["skims a little from the store accounts", "sends private reports to the backer behind the leader's back", "owes Lisle & Vandermeer more than they could ever repay", "keeps a lover in a rival colony",
  "passes word to the Undercurrent", "covered up a scrubber failure last year", "was promised the leader's seat by someone on Earth", "nothing worse than pride", "is quietly sick and hiding it", "took a bribe to look away from a smuggler's pad"];
const AGENDAS = { lifeSupport: ["keep the air honest and the budget fat", "get the scrubber stack replaced before it fails"], security: ["more men and a freer hand", "settle an old score with the dustriders"], treasury: ["balance the books before the backer audits them", "build a private reserve"],
  liaison: ["stay the backer's favourite", "be posted home with honours"], faith: ["keep the faithful fed and heard", "slow the colony's growth"], spouse: ["secure the family's place", "a marriage alliance for the house"], heir: ["be named heir in public", "prove themselves before it's too late"] };
/** The seats a leader has: the five council seats, plus spouse and heir for family backgrounds. */
export function seatsFor(leader, extra = []) {
  const bg = leaderBackgroundBy(leader?.background);
  return [...SEATS, ...(bg && bg.family ? FAMILY_SEATS : []), ...extra];
}
export function seatTitle(seat, colony) { return seat.id === "liaison" ? COLONIES[colony]?.liaisonTitle || seat.title : seat.title; }
/**
 * Seat the council: canon notables where canon puts them, generated people elsewhere (rules/forge.js).
 * Mutates state (people + leader.council). rand: () => [0,1). env: forge env {people, year}.
 * Hidden per member: court {competence 1-10, loyalty 0-100, ambition 0-100}, trueAttitude, agenda, secrets.
 */
export function seatCouncil(state, { canonPeople = [], rand = Math.random, env = {}, extraSeats = [] } = {}) {
  const L = state.leader, info = COLONIES[L.colony];
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const fills = { ...(info.seats || {}), ...((info.altSeats || {})[state.player.name] || {}) };
  const used = new Set([...canonPeople.map((p) => p.name), ...Object.values(state.people).map((p) => p.name), state.player.name]);
  for (const seat of seatsFor(L, extraSeats)) {
    if (L.council[seat.id] && state.people[L.council[seat.id]]) continue;
    const title = seatTitle(seat, L.colony);
    const canonName = fills[seat.id] && fills[seat.id] !== state.player.name ? fills[seat.id] : null;
    const np = canonName ? canonPeople.find((p) => p.name === canonName) : null;
    let person;
    if (np) {
      const traits = traitList(np.traits);
      person = { id: uid("n"), name: np.name, gender: "", age: np.age ?? null, born: np.born || "Earth", faction: np.faction, role: `${title} (${np.role})`, location: L.colony, traits, relation: `council: ${seat.short}`, notable: true };
      const loyal = /Loyal/.test(traits.join(" ")) ? 70 : /Ambitious|Resentful|Bitter/.test(traits.join(" ")) ? 35 : 55;
      person.court = { competence: 6 + Math.floor(rand() * 4), loyalty: clamp(loyal + Math.round((rand() - 0.5) * 20)), ambition: /Ambitious|Proud/.test(traits.join(" ")) ? 70 + Math.floor(rand() * 25) : 30 + Math.floor(rand() * 40) };
    } else {
      const rel = seat.id === "spouse" ? "spouse" : seat.id === "heir" ? "child" : "";
      const sk = skeleton({ faction: factionFor(L.colony), role: seat.role || (seat.family ? "house" : "official"), location: L.colony, ...(rel ? { tie: { name: state.player.name, age: state.player.age, faction: state.player.faction }, rel } : {}),
        ...(seat.id === "heir" ? { ageMin: 16, ageMax: Math.max(16, state.player.age - 18) } : {}), ...(seat.id === "spouse" ? { surname: state.player.dynasty?.surname || undefined } : {}) }, { ...env, _used: used });
      used.add(sk.name);
      person = { id: sk.id, name: sk.name, gender: sk.gender, age: sk.age, born: sk.born, faction: sk.faction, role: title, location: L.colony, traits: sk.traits, skills: sk.skills, blade: sk.blade, bladeStyle: sk.bladeStyle, relation: seat.family ? seat.id : `council: ${seat.short}`, notable: false };
      person.court = { competence: 2 + Math.floor(rand() * 8), loyalty: clamp(seat.family ? 55 + Math.floor(rand() * 40) : 25 + Math.floor(rand() * 65)), ambition: 15 + Math.floor(rand() * 75) };
    }
    const c = person.court;
    Object.assign(person, {
      apparentAttitude: pick(MANNERS), trueAttitude: c.loyalty >= 70 ? "loyal" : c.loyalty >= 45 ? "dutiful, for now" : c.ambition >= 60 ? "contemptuous, ambitious" : "resentful",
      agenda: pick(AGENDAS[seat.id] || ["their own advancement"]), secrets: pick(SECRETS), knownFacts: [`Sits on your council as ${title}.`], status: "alive", ring: "circle", seat: seat.id, personality: "", appearance: "",
    });
    state.people[person.id] = person;
    L.council[seat.id] = person.id;
  }
  return L.council;
}
/** Council members in seat order: [{seat, title, person}] (person is the full record: never render hidden fields). */
export function councilList(state, extraSeats = []) {
  const L = state.leader; if (!L) return [];
  const known = seatsFor(L, extraSeats);
  const ids = Object.keys(L.council || {});
  const order = [...known.map((s) => s.id).filter((id) => ids.includes(id)), ...ids.filter((id) => !known.some((s) => s.id === id))];
  return order.map((sid) => { const seat = known.find((s) => s.id === sid) || OPTIONAL_SEATS.find((s) => s.id === sid) || { id: sid, title: sid, short: sid }; const person = state.people[L.council[sid]]; return person ? { seat: sid, title: seatTitle(seat, L.colony), short: seat.short, person } : null; }).filter(Boolean);
}
/** Apparent reliability of a member's report (competence only) and the hidden true one (loyalty too). */
export function reportReliability(person) {
  const c = O(person?.court); const comp = clamp(N(c.competence, 5), 1, 10);
  const apparent = Math.round((0.4 + comp * 0.05) * 100) / 100;
  const truth = Math.round(clamp(apparent - (N(c.loyalty, 50) < 40 ? 0.25 : N(c.loyalty, 50) < 55 ? 0.08 : 0), 0.1, 0.95) * 100) / 100;
  return { apparent, truth };
}

// ---------------- the dashboard view: ONLY the leader's own colony ----------------
/**
 * Everything the Colony tab, Ask and the decree generators may read. Built from the leader's own colony
 * and from entities owned by the colony's own powers (non-secret). Never other colonies, never powers' plans.
 */
export function colonyView(state) {
  const L = state?.leader; if (!L) return null;
  const col = state.world?.colonies?.[L.colony]; if (!col) return null;
  const info = COLONIES[L.colony] || {};
  const st = col.stats || {}, ec = col.economy || {};
  const b = budget(col);
  const own = new Set([info.power, ...(info.forces || [])]);
  const forces = [];
  for (const e of Object.values(state.world.entities || {})) {
    if (!own.has(e.owner) || e.secret || e.ship?.cover) continue;
    if (e.ship) forces.push({ kind: "ship", label: `${e.ship.name}`, cls: e.ship.class, where: String(e.at || e.body || "orbit"), dropships: N(e.ship.craft?.Dropship), status: S(e.status, 80) });
    else if (e.kind === "garrison") forces.push({ kind: "garrison", label: S(e.label, 120), where: String(e.at || ""), size: N(e.size) });
  }
  const quota = N(ec.quota), out = N(st.deuterium);
  return {
    colony: L.colony, title: L.title, since: L.since, backer: L.backer.name, backerEarth: L.backer.earth, month: L.month,
    population: N(st.population), marsBorn: N(st.marsBorn), mood: S(col.mood, 200),
    chain: chain(st), stability: { value: Math.round(N(st.stability)), word: stabilityWords(N(st.stability)) },
    deuterium: { output: round1(out), quota: round1(quota), pct: quota > 0 ? Math.round((out / quota) * 100) : null },
    treasury: { marks: Math.round(N(ec.treasury)), debt: Math.round(N(ec.debt)), income: b.income, spending: b.spending, net: b.net, lines: b.lines },
    garrison: { men: Math.round(N(st.garrison)), forces },
    groups: Object.entries(col.groups || {}).map(([id, g]) => ({ id, label: g.label, mood: Math.round(N(g.mood)), word: moodWords(N(g.mood)), demand: g.demand })),
    legitimacy: { people: Math.round(L.legitimacy.people), backer: Math.round(L.legitimacy.backer), overall: legitOverall(L.legitimacy), peopleWord: peopleWords(L.legitimacy.people), backerWord: backerWords(L.legitimacy.backer), danger: legitDanger(L.legitimacy) },
    projects: A(col.projects).map((p) => ({ id: p.id, name: p.name, months: p.months, progress: p.progress, cost: p.cost, status: p.status, note: p.note || "" })),
  };
}

// ---------------- saves ----------------
const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10) : "");
/** Sanitise state.leader from a save (null for person mode). */
export function sanitizeLeader(v) {
  const x = O(v); if (!x.colony || !COLONIES[x.colony]) return null;
  const L = makeLeader({ colony: x.colony, title: S(x.title, 120) || "Leader", time: isoDay(x.since) || "2110-03-01", notable: S(x.notable, 80), background: S(x.background, 40), displaced: x.displaced });
  L.since = isoDay(x.since) || L.since;
  L.month = /^\d{4}-\d{2}$/.test(String(x.month)) ? x.month : L.month;
  L.turns = Math.max(0, Math.round(N(x.turns)));
  L.seeded = !!x.seeded;
  L.legitimacy = { people: clamp(N(O(x.legitimacy).people, 50)), backer: clamp(N(O(x.legitimacy).backer, 50)) };
  L.council = Object.fromEntries(Object.entries(O(x.council)).map(([k, id]) => [S(k, 30), S(id, 40)]).filter(([k, id]) => k && id));
  L.orders = A(x.orders).map((o) => ({ id: S(O(o).id, 40) || uid("o"), text: S(O(o).text, LEADER_LIMITS.orderLen), from: ["player", "decree", "carried"].includes(O(o).from) ? o.from : "player", ...(S(O(o).decree, 40) ? { decree: S(o.decree, 40) } : {}) })).filter((o) => o.text).slice(0, LEADER_LIMITS.orders);
  L.suggested = x.suggested ? { month: S(O(x.suggested).month, 7), items: A(O(x.suggested).items).map((d) => ({ label: S(O(d).label, 60), text: S(O(d).text, 400) })).filter((d) => d.label && d.text).slice(0, 6) } : null;
  L.recentDecrees = A(x.recentDecrees).map((d) => S(d, 80)).filter(Boolean).slice(0, 40);
  const b = O(x.briefing);
  L.briefing = x.briefing ? { month: S(b.month, 7), made: S(b.made, 20), source: b.source === "model" ? "model" : "rules", chronicle: S(b.chronicle, 2000),
    reports: A(b.reports).map((r) => ({ seat: S(O(r).seat, 30), personId: S(O(r).personId, 40), name: S(O(r).name, 80), title: S(O(r).title, 120), text: S(O(r).text, 1500), items: Math.max(0, Math.round(N(O(r).items))) })).slice(0, 12),
    envoys: A(b.envoys).map((e) => ({ from: S(O(e).from, 80), text: S(O(e).text, 800) })).slice(0, 6), extra: A(b.extra).map((e) => ({ title: S(O(e).title, 80), by: S(O(e).by, 80), text: S(O(e).text, 1500) })).slice(0, 8) } : null;
  const letter = (l) => ({ id: S(O(l).id, 40) || uid("l"), from: S(O(l).from, 120), text: S(O(l).text, 1200), sent: isoDay(O(l).sent), arrived: isoDay(O(l).arrived), deliverAt: isoDay(O(l).deliverAt), earth: !!O(l).earth, quotaChange: lim(O(l).quotaChange, LEADER_LIMITS.quota) });
  L.letters = A(x.letters).map(letter).slice(-20).map(({ deliverAt, quotaChange, ...r }) => r);
  L.pendingLetters = A(x.pendingLetters).map(letter).slice(-12).map(({ arrived, ...r }) => r);
  L.history = A(x.history).map((h) => ({ month: S(O(h).month, 7), chronicle: S(O(h).chronicle, 2000), outcomes: A(O(h).outcomes).map((o) => ({ n: Math.round(N(O(o).n)), text: S(O(o).text, LEADER_LIMITS.orderLen), status: STATUSES.includes(O(o).status) ? o.status : "failed", reason: S(O(o).reason, 300) })).slice(0, LEADER_LIMITS.orders),
    legitimacy: { people: clamp(N(O(O(h).legitimacy).people)), backer: clamp(N(O(O(h).legitimacy).backer)) }, deltas: O(O(h).deltas), notes: A(O(h).notes).map((n) => S(n, 200)).slice(0, 6) })).slice(-24);
  L.scenes = A(x.scenes).map((sc) => ({ id: S(O(sc).id, 40) || uid("s"), month: S(O(sc).month, 7), title: S(O(sc).title, 120), kind: S(O(sc).kind, 30), setup: S(O(sc).setup, 800), where: S(O(sc).where, 80), who: A(O(sc).who).map((w) => S(w, 80)).slice(0, 4),
    status: ["offered", "playing", "played", "set aside"].includes(O(sc).status) ? sc.status : "offered", outcome: S(O(sc).outcome, 1500), fed: !!O(sc).fed })).slice(-12);
  L.scene = x.scene && O(x.scene).id ? { id: S(x.scene.id, 40), logStart: Math.max(0, Math.round(N(x.scene.logStart))), startedAt: S(x.scene.startedAt, 20) } : null;
  L.seeds = A(x.seeds).map((s) => S(s, 300)).filter(Boolean).slice(0, LEADER_LIMITS.seeds);
  L.truth = A(x.truth).map((t) => ({ month: S(O(t).month, 7), by: S(O(t).by, 80), about: S(O(t).about, 80), apparent: clamp(N(O(t).apparent), 0, 1), reliability: clamp(N(O(t).reliability), 0, 1), ...(O(t).figure ? { figure: { stat: S(O(O(t).figure).stat, 40), reported: N(O(O(t).figure).reported), true: N(O(O(t).figure).true) } } : {}) })).slice(-60);
  for (const k of Object.keys(x)) if (!(k in L) && /^[a-z][A-Za-z0-9]{0,30}$/.test(k)) L[k] = x[k]; // fields later stages add (L2-L4) survive a load
  return L;
}
