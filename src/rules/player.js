// Building the player from the creation wizard's draft.
import { uid } from "../core/ids.js";
import { rng } from "../core/rng.js";
import { SKILLS, SKILL_MAX } from "./skills.js";
import { BACKGROUNDS, backgroundBy, backgroundFitsHome } from "./backgrounds.js";
import { JOBS, jobBy } from "./jobs.js";
import { COMPLICATIONS, complicationBy } from "./complications.js";
import { SETTLEMENTS, settlementBy, START_YEAR } from "./places.js";
import { pickTraits, conflicts, TRAITS, SOLO } from "./traits.js";
import { pickName, surnameOf } from "./names.js";
import { facBy } from "./factions.js";

export const AGE_MIN = 14, AGE_MAX = 70;
export const clampStat = (k, v) => (k === "marks" || k === "debt" ? Math.max(0, Math.round(v)) : Math.max(0, Math.min(100, Math.round(v))));

// Oldest a Mars-born player can be at this home (≤18 and ≤ years since founding).
export function marsBornMax(home, year = START_YEAR) {
  const s = settlementBy(home); if (!s) return -1;
  return Math.min(year - 2092, year - s.founded);
}
export function ageLimits(d, year = START_YEAR) {
  let lo = AGE_MIN, hi = AGE_MAX; const why = [];
  const b = backgroundBy(d.background);
  if (b?.ageMin) { lo = Math.max(lo, b.ageMin); why.push(`${b.label}: at least ${b.ageMin}`); }
  if (b?.ageMax) { hi = Math.min(hi, b.ageMax); why.push(`${b.label}: at most ${b.ageMax}`); }
  if (d.born === "Mars") { const m = year - 2092; if (m < hi) { hi = m; why.push(`Mars-born: at most ${m} (first births ~2092)`); } }
  if (d.born === "Mars" && d.homeColony) { const m = marsBornMax(d.homeColony, year); hi = Math.min(hi, m); why.push(`Mars-born at ${d.homeColony}: at most ${Math.max(0, m)}`); }
  return { lo, hi, why };
}

// Returns {step: [messages]} for whatever is wrong with the draft.
export function validateDraft(d, year = START_YEAR) {
  const e = {};
  const add = (k, m) => (e[k] = e[k] || []).push(m);
  if (!d.name || !String(d.name).trim()) add("who", "Give your character a name.");
  if (String(d.name || "").length > 60) add("who", "That name is too long.");
  if (!["Woman", "Man", "Other"].includes(d.gender)) add("who", "Choose a gender.");
  if (!["Earth", "Mars"].includes(d.born)) add("who", "Choose where you were born.");
  const age = Number(d.age);
  if (!Number.isInteger(age)) add("who", "Age must be a whole number.");
  if (!d.background) add("background", "Choose a background.");
  if (d.background === "custom" && !String(d.backgroundText || "").trim()) add("background", "Write a line or two about your past.");
  const b = backgroundBy(d.background);
  if (b?.born && d.born && d.born !== b.born) add("background", `${b.label} must be ${b.born}-born.`);
  if (!d.homeColony || !settlementBy(d.homeColony)) add("home", "Choose a home colony.");
  if (b && d.homeColony && !backgroundFitsHome(b, d.homeColony)) add("home", `${b.label} doesn't fit ${d.homeColony}.`);
  if (!d.job) add("home", "Choose a job.");
  if (d.job === "custom" && !String(d.jobText || "").trim()) add("home", "Describe your job.");
  const lim = ageLimits(d, year);
  if (d.born === "Mars" && d.homeColony && lim.hi < AGE_MIN) add("who", `Nobody Mars-born at ${d.homeColony} is old enough to play yet (founded ${settlementBy(d.homeColony).founded}). Choose Earth-born or another home.`);
  else if (Number.isInteger(age) && (age < lim.lo || age > lim.hi)) add("who", `Age must be between ${lim.lo} and ${lim.hi}${lim.why.length ? " (" + lim.why.join("; ") + ")" : ""}.`);
  const tr = d.traits || [];
  if (tr.length !== 3) add("traits", "Pick exactly three traits.");
  const c = conflicts(tr); if (c.length) add("traits", `${c[0]} and ${c[1]} are opposites.`);
  if (!d.complication) add("complication", "Choose a complication.");
  if (d.complication === "custom" && !String(d.complicationText || "").trim()) add("complication", "Describe your complication.");
  return e;
}

export function randomDraft(year = START_YEAR, part = null, d0 = {}) {
  const d = { ...d0 };
  const all = !part;
  if (all || part === "home") {
    const b0 = backgroundBy(d.background);
    const okHomes = SETTLEMENTS.filter((s) => (all || !b0 || backgroundFitsHome(b0, s.name)) && (all || d.born !== "Mars" || marsBornMax(s.name, year) >= Number(d.age)));
    d.homeColony = rng.weighted(okHomes.length ? okHomes : SETTLEMENTS, (s) => Math.sqrt(s.pop)).name;
    d.job = rng.pick(JOBS).id;
  }
  if (all || part === "background") {
    const ok = BACKGROUNDS.filter((b) => all || (backgroundFitsHome(b, d.homeColony) && (!b.born || !d.born || b.born === d.born) && (!b.ageMin || +d.age >= b.ageMin) && (!b.ageMax || +d.age <= b.ageMax)));
    d.background = rng.pick(ok.length ? ok : BACKGROUNDS).id;
  }
  if (all || part === "who") {
    const b = backgroundBy(d.background);
    d.gender = rng.pick(["Woman", "Man"]);
    const mmax = d.homeColony ? marsBornMax(d.homeColony, year) : 17;
    d.born = b?.born || (mmax >= Math.max(AGE_MIN, b?.ageMin || 0) && rng.chance(0.3) ? "Mars" : "Earth");
    const lim = ageLimits(d, year);
    d.age = rng.int(lim.lo, Math.max(lim.lo, Math.min(lim.hi, d.born === "Mars" ? lim.hi : 45)));
    const s = settlementBy(d.homeColony); const f = facBy(s?.faction || "Unaligned");
    d.name = pickName(rng.pick(f[2]), d.gender === "Other" ? rng.pick(["Woman", "Man"]) : d.gender, d.born, f);
  }
  if (all || part === "traits") { const s = settlementBy(d.homeColony); d.traits = pickTraits(facBy(s?.faction || "Unaligned"), null, 3); d.traitText = ""; }
  if (all || part === "complication") { d.complication = rng.pick(COMPLICATIONS).id; d.complicationText = ""; }
  return d;
}

export function buildPlayer(d, year = START_YEAR) {
  const b = backgroundBy(d.background); const j = jobBy(d.job); const c = complicationBy(d.complication);
  const s = settlementBy(d.homeColony);
  const skills = {}; for (const k of SKILLS) skills[k] = 5;
  for (const src of [b?.skills, j?.skills]) for (const [k, v] of Object.entries(src || {})) skills[k] += v;
  const cap = Number(d.age) < 18 ? 12 : SKILL_MAX;
  for (const k of SKILLS) skills[k] = Math.max(0, Math.min(cap, skills[k]));
  const blade = Math.max(0, Math.min(cap, 3 + (b?.blade || 0) + (j?.blade || 0)));
  const bladeStyle = b?.bladeStyle || (d.background === "saint" ? "knife (for work)" : blade < 4 ? "none to speak of" : b?.id === "qilian" ? "short sword" : b?.id === "dustrider" ? "sickle" : b?.id === "disgraced" ? "short sword" : "knife");
  const name = String(d.name).trim().slice(0, 60);
  const stats = { marks: b?.marks ?? 50, debt: (b?.debt ?? 0) + (c?.debt || 0), health: 80 + (c?.health || 0), wellbeing: b?.wellbeing ?? 50, standing: b?.standing ?? 25, renown: b?.renown ?? 3 };
  for (const k in stats) stats[k] = clampStat(k, stats[k]);
  return {
    id: uid("pc"), name, gender: d.gender, age: Number(d.age), born: d.born,
    background: { id: b?.id || "custom", label: b?.label || "Custom", text: d.background === "custom" ? String(d.backgroundText || "").slice(0, 600) : b?.blurb || "", note: b?.note || "" },
    homeColony: s.name, location: s.name,
    job: { id: j?.id || "custom", label: d.job === "custom" ? "Custom job" : j.label, text: d.job === "custom" ? String(d.jobText || "").slice(0, 300) : j.blurb },
    faction: s.faction,
    traits: [...d.traits], traitNote: String(d.traitText || "").slice(0, 300),
    skills, blade, bladeStyle,
    complication: { id: c?.id || "custom", label: c?.label || "Custom", text: d.complication === "custom" ? String(d.complicationText || "").slice(0, 600) : c?.blurb || "" },
    appearance: "", personality: "", history: "",
    stats, alive: true,
    dynasty: { surname: surnameOf(name), members: [] },
  };
}
export { BACKGROUNDS, JOBS, COMPLICATIONS, SETTLEMENTS, TRAITS, SOLO };
