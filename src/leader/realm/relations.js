// Leader mode L3: relations with the other powers (SPEC §14 "Relations"). Pure functions.
//
// HIDDEN: state.world.attitudes { [fromPower]: { [toPower]: 0-100 } } the true attitude of a power toward
//   another (seeded for the leader's power from colony relations and blocs). Never rendered.
// VISIBLE: state.leader.relations { [powerId]: {
//   attitude: {word, level 0-4, asOf, source: "reputation"|"envoy"|"answer"|"letter", note},   as the envoys READ it
//   treaties: [{id, type, with, since, terms, status, note}], envoy: personId|null, lastContact: "YYYY-MM-DD"|"",
//   dealings: [{month, text}] } }
// state.leader.realm { outbox: [{id, to, toName, kind: "quota", ask, text, written, sent, held, reachesEarth, answerDue, status}],
//   duels: [{district, sceneId, month, against}], rejected: [{month, text}] }   (the leader's own letters and affairs)
import { COLONIES } from "../data.js";
import { relKey, POWERS } from "../../world/data.js";
import { earthArrival, silenceAt, addDays } from "../../world/schedule.js";
import { ATTITUDE_LEVELS, levelOf, TREATY_TYPES, TREATY_STATUS, BREAK_COST, LIMITS, EARTH_DELIBERATION_DAYS, DIPLO_ABOUT, DIPLO_ANSWERS } from "./data.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const colonyOfPower = (pid) => Object.keys(COLONIES).find((n) => COLONIES[n].power === pid) || null;
const day = (t) => String(t || "").slice(0, 10);

// ---------------- who the leader deals with ----------------
/** Every power the leader can deal with, in groups, with only public facts (name, kind, seat, leaders). */
export function dealPowers(state) {
  const L = state.leader, own = L.power, W = state.world;
  const out = [];
  for (const p of POWERS) {
    if (p.id === own || !W.powers?.[p.id]) continue;
    const group = p.id === L.backer.id ? "backer" : p.kind === "earth" ? "earth" : ["bloc-colony", "colony", "free", "faith"].includes(p.kind) && colonyOfPower(p.id) ? "colonies" : p.kind === "band" ? "bands" : "houses";
    out.push({ id: p.id, name: p.name, kind: p.kind, bloc: p.bloc, seat: p.seat, leaders: p.leaders.slice(), group, earth: p.kind === "earth", backer: p.id === L.backer.id, colony: colonyOfPower(p.id) });
  }
  return out;
}
export const GROUPS = [["backer", "Your backer"], ["earth", "Earth"], ["colonies", "Colonies"], ["houses", "Houses and companies"], ["bands", "Dustrider bands"]];

// ---------------- true attitudes (hidden) ----------------
/** Seed the hidden attitudes of every power toward `own` (idempotent). rand: () => [0,1). */
export function seedAttitudes(world, own, rand = Math.random) {
  const att = world.attitudes = O(world.attitudes);
  const ownDef = POWERS.find((p) => p.id === own) || {};
  const ownCol = colonyOfPower(own);
  for (const p of POWERS) {
    if (p.id === own) continue;
    const row = att[p.id] = O(att[p.id]);
    if (Number.isFinite(row[own])) continue;
    const col = colonyOfPower(p.id);
    let v = col && ownCol ? N(world.pressures?.colonyRelations?.[relKey(col, ownCol)], 50)
      : p.bloc && p.bloc === ownDef.bloc ? 68 : p.kind === "band" ? 25 : p.kind === "earth" ? 45 : 50;
    v += Math.round((rand() * 2 - 1) * 6);
    row[own] = clamp(Math.round(v));
  }
  return att;
}
export const trueAttitude = (world, from, to) => N(O(O(world.attitudes)[from])[to], 50);
/** Shift a hidden attitude (and the colony relation if both are colonies). */
export function shiftAttitude(world, from, to, delta) {
  const att = world.attitudes = O(world.attitudes); const row = att[from] = O(att[from]);
  row[to] = clamp(Math.round(N(row[to], 50) + delta));
  const a = colonyOfPower(from), b = colonyOfPower(to);
  const k = a && b ? relKey(a, b) : null;
  if (k && world.pressures?.colonyRelations && k in world.pressures.colonyRelations) world.pressures.colonyRelations[k] = clamp(Math.round(world.pressures.colonyRelations[k] + delta / 2));
  return row[to];
}

// ---------------- what the envoys read ----------------
/** A reading of a true attitude, blurred: spread is how far off the reader can be (points). */
export function readAttitude(value, { spread = 15, rand = Math.random } = {}) {
  const seen = clamp(value + (rand() * 2 - 1) * spread);
  const level = levelOf(seen);
  return { word: ATTITUDE_LEVELS[level].word, level };
}
/** state.leader.relations for every power (idempotent): first readings come from reputation (blurred). */
export function ensureRelations(state, rand = Math.random) {
  const L = state.leader, W = state.world;
  const rel = L.relations = O(L.relations);
  L.realm = O(L.realm);
  L.realm.outbox = A(L.realm.outbox); L.realm.duels = A(L.realm.duels); L.realm.rejected = A(L.realm.rejected);
  seedAttitudes(W, L.power, rand);
  for (const p of dealPowers(state)) {
    if (rel[p.id]) continue;
    rel[p.id] = { attitude: { ...readAttitude(trueAttitude(W, p.id, L.power), { spread: 18, rand }), asOf: day(state.time), source: "reputation", note: "" }, treaties: [], envoy: null, lastContact: "", dealings: [] };
  }
  return rel;
}
export function sanitizeRelations(v) {
  const out = {};
  for (const [pid, r0] of Object.entries(O(v))) {
    if (!POWERS.some((p) => p.id === pid)) continue;
    const r = O(r0), at = O(r.attitude);
    const lv = Math.max(0, Math.min(4, Math.round(N(at.level, 2))));
    out[pid] = {
      attitude: { word: ATTITUDE_LEVELS[lv].word, level: lv, asOf: S(at.asOf, 10), source: ["reputation", "envoy", "answer", "letter"].includes(at.source) ? at.source : "reputation", note: S(at.note, 300) },
      treaties: A(r.treaties).slice(-12).map((t0) => { const t = O(t0); return { id: S(t.id, 30) || "t" + Math.random().toString(36).slice(2, 8), type: TREATY_TYPES[t.type] ? t.type : "trade", with: pid, since: S(t.since, 10), terms: S(t.terms, 400), status: TREATY_STATUS.includes(t.status) ? t.status : "awaiting answer", note: S(t.note, 300) }; }),
      envoy: S(r.envoy, 40) || null, lastContact: S(r.lastContact, 10), dealings: A(r.dealings).slice(-LIMITS.dealings).map((x) => ({ month: S(O(x).month, 7), text: S(O(x).text, 300) })),
    };
  }
  return out;
}
export function noteDealing(rel, month, text) { rel.dealings = A(rel.dealings); rel.dealings.push({ month, text: S(text, 300) }); if (rel.dealings.length > LIMITS.dealings) rel.dealings.splice(0, rel.dealings.length - LIMITS.dealings); }
/** A fresh reading after contact; an envoy at their court reads more truly. */
export function refreshReading(state, pid, { source = "answer", note = "", rand = Math.random } = {}) {
  const L = state.leader, rel = L.relations?.[pid]; if (!rel) return;
  const envoy = rel.envoy && state.people?.[rel.envoy];
  const comp = envoy ? N(envoy.court?.competence, 5) : 0;
  const spread = envoy ? Math.max(4, 14 - comp) : source === "letter" ? 14 : 12;
  rel.attitude = { ...readAttitude(trueAttitude(state.world, pid, L.power), { spread, rand }), asOf: day(state.time), source, note: S(note, 300) };
}

// ---------------- treaties ----------------
let tseq = 0;
export const treatyId = () => "t" + Date.now().toString(36).slice(-4) + (tseq++).toString(36);
export function proposeTreaty(rel, { type, terms, month }) {
  const t = { id: treatyId(), type: TREATY_TYPES[type] ? type : "trade", with: "", since: "", terms: S(terms, 400), status: "awaiting answer", note: "", proposed: month };
  rel.treaties.push(t); return t;
}
/** Apply a power's answer to a proposal or renegotiation. */
export function answerTreaty(t, { answer, terms, reason, date }) {
  if (answer === "accepted") { t.status = "active"; t.since = date; if (S(terms)) t.terms = S(terms, 400); }
  else if (answer === "countered") { t.status = "countered"; if (S(terms)) t.terms = S(terms, 400); }
  else if (answer === "refused") t.status = "refused";
  t.note = S(reason, 300);
  return t;
}
/** Break a treaty: honour costs (mutates state). Returns the notes. */
export function breakTreaty(state, pid, tid, { date }) {
  const L = state.leader, rel = L.relations?.[pid]; if (!rel) return null;
  const t = rel.treaties.find((x) => x.id === tid && (x.status === "active" || x.status === "countered" || x.status === "awaiting answer"));
  if (!t) return null;
  const wasActive = t.status === "active";
  t.status = "broken"; t.note = `Broken ${date}.`;
  if (!wasActive) return { cost: null, text: `You withdrew the ${TREATY_TYPES[t.type].toLowerCase()} proposal.` };
  const isBacker = pid === L.backer.id;
  const cost = { people: BREAK_COST.people, backer: isBacker ? BREAK_COST.backerIfBacker : BREAK_COST.backer, renown: BREAK_COST.renown };
  L.legitimacy.people = clamp(L.legitimacy.people + cost.people);
  L.legitimacy.backer = clamp(L.legitimacy.backer + cost.backer);
  if (state.player?.stats) state.player.stats.renown = clamp(N(state.player.stats.renown) + cost.renown);
  shiftAttitude(state.world, pid, L.power, BREAK_COST.with);
  for (const p of POWERS) if (p.id !== pid && p.id !== L.power) shiftAttitude(state.world, p.id, L.power, BREAK_COST.others);
  return { cost, text: `You broke the ${TREATY_TYPES[t.type].toLowerCase()} treaty with ${POWERS.find((p) => p.id === pid)?.name || pid}. Word travels: a ruler who breaks faith is trusted less everywhere.` };
}

// ---------------- letters to Earth (the leader's own, delayed; the Silence holds them) ----------------
/** A letter written on `written` (YYYY-MM-DD): leaves after the Silence, reaches Earth, gets an answer. */
export function sendEarthLetter(L, { to, toName, kind = "quota", ask = "", text, written }) {
  const s = silenceAt(written);
  const sent = s ? addDays(s.ends, 1) : written;
  const reachesEarth = earthArrival(sent, 12);
  const answerDue = addDays(reachesEarth, EARTH_DELIBERATION_DAYS);
  const letter = { id: "ob" + Math.random().toString(36).slice(2, 8), to, toName: S(toName, 120), kind, ask: S(ask, 20), text: S(text, 600), written, sent, held: s ? `held by the Silence (${s.starts} to ${s.ends})` : "", reachesEarth, answerDue, replyBy: earthArrival(answerDue, 12), status: "in transit" };
  L.realm.outbox.push(letter);
  if (L.realm.outbox.length > LIMITS.outbox) L.realm.outbox.splice(0, L.realm.outbox.length - LIMITS.outbox);
  return letter;
}
/** Letters the backer answers during `month` (their answer is due by its end). */
export const lettersDue = (L, monthEndDay) => A(L.realm?.outbox).filter((l) => l.status !== "answered" && l.answerDue <= monthEndDay);
export function markArrivals(L, today) { for (const l of A(L.realm?.outbox)) if (l.status === "in transit" && l.reachesEarth <= today) l.status = "on Earth"; }

// ---------------- validating the model's diplomacy answers ----------------
/** Clean diplomacy entries: only for powers the leader addressed this month (or letters due). */
export function cleanDiplomacy(list, { addressed = new Set(), letters = new Set() } = {}) {
  const out = [], rejected = [];
  for (const raw of A(list).slice(0, LIMITS.diplomacy)) {
    const x = O(raw); const power = S(x.power, 40), about = S(x.about, 20), answer = S(x.answer, 12);
    if (!DIPLO_ABOUT.includes(about) || !DIPLO_ANSWERS.includes(answer)) { rejected.push({ x, reason: "unknown about/answer" }); continue; }
    if (about === "quota" ? !letters.has(S(x.letter, 20)) : !addressed.has(power)) { rejected.push({ x, reason: "nobody asked them" }); continue; }
    out.push({ power, about, answer, letter: S(x.letter, 20), treaty: S(x.treaty, 30), terms: S(x.terms, 400), reason: S(x.reason, 300), text: S(x.text, 900), shift: Math.max(-LIMITS.relationsShift, Math.min(LIMITS.relationsShift, Math.round(N(x.shift)))), quotaChange: Math.max(-0.5, Math.min(0.5, Math.round(N(x.quotaChange) * 10) / 10)) });
  }
  return { out, rejected };
}
