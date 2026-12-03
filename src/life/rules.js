// Life rules (Phase 4): kinship, heir candidates, inheritance math, the heir's sheet.
// Pure and DOM-free so it can be unit-tested in node (tools/test/test_life.mjs).
// These are game rules, not canon: see canon/OPEN_QUESTIONS.md ("Death and inheritance").
import { skeleton } from "../rules/forge.js";
import { conflicts, pickTraits } from "../rules/traits.js";
import { SKILLS } from "../rules/skills.js";
import { SETTLEMENTS } from "../rules/places.js";
import { surnameOf, firstName } from "../rules/names.js";
import { facBy } from "../rules/factions.js";
import { AGE_MIN, clampStat } from "../rules/player.js";

// ---------- kinship ----------
// Classes in order of preference (SPEC §10: children first, then siblings, spouse, other kin, then bonded circle).
export const CLASSES = ["child", "sibling", "spouse", "kin", "bonded"];
export const CLASS_LABEL = { child: "Child", sibling: "Sibling", spouse: "Spouse", kin: "Kin", bonded: "Sworn to you" };
const KIN_RE = [
  ["child", /\b(child|children|son|daughter|stepchild|stepson|stepdaughter|heir)\b/i],
  ["sibling", /\b(sibling|brother|sister|twin|half-brother|half-sister)\b/i],
  ["spouse", /\b(spouse|wife|husband|consort|betrothed)\b/i],
  ["kin", /\b(cousin|parent|mother|father|niece|nephew|uncle|aunt|grand\w*|in-law|kin|kinsman|kinswoman|guardian|foster\w*)\b/i],
];
// A bond strong enough to carry the story on when there is no family: an oath, a ward, an apprentice.
export const BOND_RE = /\b(sworn|oath|oathbound|ward|apprentice|prot[eé]g[eé]|retainer|sword-?(brother|sister)|blood-?(brother|sister))\b/i;
const ofOther = (rel) => /\b(of|'s)\b/i.test(rel); // "child of Lars Haas", "Lars's sister": kin of someone else

// What a person is to the player, from their relation (and knownFacts for oaths). null: not an heir.
export function kinClass(q, player) {
  if (!q) return null;
  const rel = String(q.relation || "");
  if (!ofOther(rel)) for (const [k, re] of KIN_RE) if (re.test(rel)) return k;
  if (player?.dynasty?.members?.includes(q.id)) return "kin";
  const facts = (q.knownFacts || []).join(" ");
  if (BOND_RE.test(rel) || (q.ring === "circle" && BOND_RE.test(facts))) return "bonded";
  return null;
}
const alive = (q) => !q.status || q.status === "alive";

// Candidates: [{person, klass, eligible, why}], best first. Only alive people from state.people.
export function heirCandidates(state) {
  const player = state.player;
  const out = [];
  for (const q of Object.values(state.people || {})) {
    if (!alive(q) || q.wasPlayer) continue;
    const klass = kinClass(q, player);
    if (!klass) continue;
    const age = Number.isFinite(+q.age) && q.age !== null && q.age !== "" ? +q.age : null;
    const eligible = age === null || age >= AGE_MIN;
    out.push({ person: q, klass, eligible, why: eligible ? "" : `Too young to carry the story (${age}).` });
  }
  const rank = (c) => CLASSES.indexOf(c.klass) * 1000 + (c.eligible ? 0 : 500) - (c.person.age || 0);
  return out.sort((a, b) => rank(a) - rank(b));
}

// ---------- inheritance ----------
// Shares of the estate by kinship. debt: how much of the remaining debt follows the heir
// (contracts follow the household; siblings and kin are pressed for half; an oath-bound heir
// takes a quarter as a debt of honour). estate: share of the purse that reaches the heir.
export const SHARES = {
  child: { debt: 1, estate: 1, renown: 0.5, standing: 0.5 },
  spouse: { debt: 1, estate: 1, renown: 0.4, standing: 0.5 },
  sibling: { debt: 0.5, estate: 0.75, renown: 0.4, standing: 0.4 },
  kin: { debt: 0.5, estate: 0.75, renown: 0.3, standing: 0.3 },
  bonded: { debt: 0.25, estate: 0.5, renown: 0.25, standing: 0.3 },
};
export const FUNERAL_COST = 20;     // marks: rites, the body, the wake
export const SEIZE_SHARE = 0.5;     // creditors take up to half the purse against the debt
export const OWN_MARKS = 10;        // the heir's own savings

const num = (n) => Number(n || 0).toLocaleString("en-US");
const pct = (x) => (x === 1 ? "all" : x === 0.5 ? "half" : x === 0.25 ? "a quarter" : x === 0.75 ? "three quarters" : Math.round(x * 100) + "%");

// dead: the dead player's stats; heir: {age}. Returns {stats, lines} where lines explain the math.
export function inherit(deadStats, klass, heir = {}) {
  const sh = SHARES[klass] || SHARES.kin;
  const s = { marks: 0, debt: 0, health: 80, wellbeing: 50, standing: 25, renown: 3, ...deadStats };
  const lines = [];
  const rites = Math.min(s.marks, FUNERAL_COST);
  let purse = s.marks - rites;
  const seized = s.debt > 0 ? Math.min(Math.round(purse * SEIZE_SHARE), s.debt) : 0;
  purse -= seized;
  const debtLeft = s.debt - seized;
  const estate = Math.round(purse * sh.estate);
  const debt = Math.round(debtLeft * sh.debt);
  const base = (heir.age ?? 25) < 18 ? 20 : 25;
  const standing = clampStat("standing", Math.round(base + (s.standing - base) * sh.standing));
  const renown = clampStat("renown", Math.max(3, Math.round(s.renown * sh.renown)));
  const health = (heir.age ?? 30) >= 50 ? 70 : (heir.age ?? 30) >= 35 ? 78 : 85;
  const wellbeing = clampStat("wellbeing", Math.max(15, Math.round((50 + s.wellbeing) / 2) - 12));
  if (rites) lines.push(`Funeral costs: ${num(rites)} marks.`);
  if (seized) lines.push(`Creditors take ${num(seized)} marks from the purse against the debt.`);
  lines.push(estate ? `The estate passes ${num(estate)} of ${num(purse)} marks to the heir (${pct(sh.estate)}).` : "Nothing is left in the purse.");
  if (debtLeft) lines.push(`Debt: the heir carries ${num(debt)} of the ${num(debtLeft)} marks still owed (${pct(sh.debt)}).`);
  else lines.push("No debt is left owing.");
  lines.push(`Renown: the heir starts at ${renown}/100, carried from the name (${s.renown}).`);
  lines.push(`Standing in the colony starts at ${standing}/100: partly inherited, partly earned anew.`);
  lines.push("Grief weighs on the heir's wellbeing; health is the heir's own.");
  return { stats: { marks: estate + OWN_MARKS, debt, health, wellbeing, standing, renown }, lines, parts: { rites, seized, purse, debtLeft, estate } };
}

// ---------- relations seen from the heir ----------
const G = (g, w, m, x) => (g === "Woman" ? w : g === "Man" ? m : x);
// What the dead player now is to the heir.
export function deadRelation(klass, deadGender) {
  if (klass === "child") return "late " + G(deadGender, "mother", "father", "parent");
  if (klass === "sibling") return "late " + G(deadGender, "sister", "brother", "sibling");
  if (klass === "spouse") return "late " + G(deadGender, "wife", "husband", "spouse");
  if (klass === "kin") return "late " + G(deadGender, "kinswoman", "kinsman", "kin");
  return "late sworn companion";
}
// Translate someone's relation to the dead player into their relation to the heir (a default the
// bridging scene can override). Non-kin relations become "<dead>'s boss" etc. unless the heir was sworn
// into the same circle.
export function translateRelation(rel, heirClass, deadName, gender) {
  const r = String(rel || "").trim();
  if (!r) return r;
  const k = KIN_RE.find(([, re]) => re.test(r))?.[0];
  const pare = /\b(parent|mother|father)\b/i.test(r), cous = /\bcousin\b/i.test(r);
  if (k && !ofOther(r)) {
    if (heirClass === "child") {
      if (k === "child") return G(gender, "sister", "brother", "sibling");
      if (k === "sibling") return G(gender, "aunt", "uncle", "aunt or uncle");
      if (k === "spouse") return G(gender, "mother", "father", "parent");
      if (pare) return G(gender, "grandmother", "grandfather", "grandparent");
      if (cous) return "cousin once removed";
    }
    if (heirClass === "sibling") {
      if (k === "child") return G(gender, "niece", "nephew", "niece or nephew");
      if (k === "sibling") return G(gender, "sister", "brother", "sibling");
      if (k === "spouse") return G(gender, "sister-in-law", "brother-in-law", "sibling-in-law");
      if (pare) return G(gender, "mother", "father", "parent");
      if (cous) return "cousin";
    }
    if (heirClass === "spouse") {
      if (k === "child") return "child";
      if (k === "sibling") return G(gender, "sister-in-law", "brother-in-law", "sibling-in-law");
      if (pare) return G(gender, "mother-in-law", "father-in-law", "parent-in-law");
    }
    return "kin";
  }
  if (heirClass === "bonded") return r;
  return `${firstName(deadName)}'s ${r}`.slice(0, 80);
}

// ---------- the heir's sheet ----------
const homeFrom = (loc, fallback) => (SETTLEMENTS.find((s) => String(loc || "").includes(s.name)) || {}).name || fallback;
const yearOf = (iso) => +String(iso || "2110").slice(0, 4);

// Build the new player from a person record. Fills anything missing through the forge rules.
export function buildHeir(person, dead, klass, { time, cause } = {}) {
  const year = yearOf(time);
  let age = Number.isFinite(+person.age) && person.age !== null && person.age !== "" ? Math.round(+person.age) : 25;
  age = Math.max(AGE_MIN, age);
  let born = person.born === "Mars" ? "Mars" : "Earth";
  const notes = [];
  if (born === "Mars" && age > year - 2092) { born = "Earth"; notes.push("Recorded as Earth-born: no one Mars-born is that old yet."); }
  const f = facBy(person.faction) || facBy(dead.faction);
  const fill = skeleton({ name: person.name, age, born, gender: ["Woman", "Man"].includes(person.gender) ? person.gender : undefined, faction: f ? f[0] : undefined }, { people: [], year });
  const cap = age < 18 ? 12 : 20;
  const hasSkills = person.skills && SKILLS.every((k) => Number.isFinite(+person.skills[k]));
  const skills = Object.fromEntries(SKILLS.map((k) => [k, Math.max(0, Math.min(cap, Math.round(hasSkills ? +person.skills[k] : fill.skills[k])))]));
  let traits = Array.isArray(person.traits) && person.traits.length ? person.traits.slice(0, 3) : fill.traits;
  if (conflicts(traits).length) traits = pickTraits(f, null, 3);
  const blade = Math.max(0, Math.min(cap, Math.round(Number.isFinite(+person.blade) ? +person.blade : fill.blade)));
  const bladeStyle = String(person.bladeStyle || fill.bladeStyle || "none to speak of").slice(0, 60);
  const inh = inherit(dead.stats, klass, { age });
  const deadLin = dead.lineage || {};
  const generation = (deadLin.generation || 1) + 1;
  const kin = klass !== "bonded";
  const debtTxt = inh.stats.debt ? `carries ${inh.stats.debt} marks of ${dead.name}'s debt` : `inherits no debt`;
  return {
    heir: {
      id: person.id, name: String(person.name).slice(0, 60), gender: ["Woman", "Man", "Other"].includes(person.gender) ? person.gender : "Other", age, born,
      background: { id: "heir", label: `Heir of ${dead.name}`.slice(0, 80), text: `${String(person.relation || CLASS_LABEL[klass])} of ${dead.name}, who died ${String(time || "").slice(0, 10)}${cause ? ` (${cause})` : ""}.`.slice(0, 600), note: "" },
      homeColony: homeFrom(person.location, dead.homeColony), location: dead.location || dead.homeColony,
      job: { id: "custom", label: String(person.role || "Between jobs").slice(0, 80), text: "" },
      faction: f ? f[0] : dead.faction,
      traits, traitNote: "", skills, blade, bladeStyle,
      complication: { id: "inheritance", label: "Inherited burdens", text: `Took up the story when ${dead.name} died; ${debtTxt}, and whatever grudges came with the name.` },
      appearance: String(person.appearance || "").slice(0, 600), personality: String(person.personality || "").slice(0, 600),
      history: (person.knownFacts || []).slice(-3).join(" ").slice(0, 1500),
      stats: inh.stats, alive: true,
      dynasty: { surname: kin ? dead.dynasty?.surname || surnameOf(dead.name) : surnameOf(person.name), members: [...new Set([...(dead.dynasty?.members || []), dead.id])].filter((x) => x !== person.id) },
      lineage: { generation, startedAt: time, founder: deadLin.founder || dead.name, predecessor: { id: dead.id, name: dead.name, died: time, cause: cause || "", relation: deadRelation(klass, dead.gender) } },
      possessions: [],
    },
    inheritance: inh, notes,
  };
}

// The dead player as a person record (kept in state.people with status "dead").
export function deadAsPerson(dead, klass, { time, cause, generation } = {}) {
  return {
    id: dead.id, name: dead.name, gender: dead.gender, age: dead.age, born: dead.born, faction: dead.faction, role: dead.job?.label || "", location: dead.location,
    traits: dead.traits || [], skills: dead.skills, blade: dead.blade, bladeStyle: dead.bladeStyle,
    relation: deadRelation(klass, dead.gender), apparentAttitude: "", trueAttitude: "", agenda: "", secrets: "",
    knownFacts: [`Died ${String(time || "").slice(0, 10)}${cause ? `: ${cause}` : ""}.`], status: "dead", ring: "circle", notable: false,
    personality: dead.personality || "", appearance: dead.appearance || "", wasPlayer: true, died: time, cause: cause || "", generation: generation || 1,
  };
}

// The life in brief, for the death screen (player-visible data only).
export function lifeInBrief(state, cause) {
  const p = state.player;
  const lin = state.meta?.lineage || [];
  const start = p.lineage?.startedAt || lin.at(-1)?.to || state.chronicle?.[0]?.from || state.journal?.[0]?.t || state.log?.[0]?.t || state.time;
  const days = Math.max(0, Math.round((Date.parse(String(state.time).replace(/Z?$/, "Z")) - Date.parse(String(start).replace(/Z?$/, "Z"))) / 864e5)) || 0;
  const deeds = (state.journal || []).filter((j) => !start || String(j.t) >= String(start).slice(0, 16)).map((j) => j.text).filter(Boolean);
  const left = Object.values(state.people || {}).filter((q) => alive(q) && (q.ring === "circle" || kinClass(q, p))).slice(0, 12)
    .map((q) => ({ name: q.name, relation: q.relation || q.role || "", attitude: q.apparentAttitude || "" }));
  const y = yearOf(state.time);
  return { start, name: p.name, born: y - (p.age || 0), died: y, age: p.age, origin: p.born, home: p.homeColony, faction: p.faction, job: p.job?.label || "", cause: cause || "unknown",
    days, deeds: deeds.slice(-8), left, generation: p.lineage?.generation || 1, stats: { ...p.stats } };
}
export const describeSpan = (days) => (days < 1 ? "under a day" : days < 14 ? `${days} day${days === 1 ? "" : "s"}` : days < 70 ? `${Math.round(days / 7)} weeks` : days < 730 ? `${Math.round(days / 30.4)} months` : `${(days / 365.25).toFixed(1)} years`);
