// Checks on storyteller replies: structure, canon rules, and clamping.
// validate*() returns a list of problems (used for the single repair retry);
// normalize*() coerces a reply into safe, bounded values (always applied).
import { SKILLS } from "../rules/skills.js";
import { settlementBy } from "../rules/places.js";
import { doctrineBreaches, DOCTRINE_NOTE } from "../rules/ships.js";
import { normKind } from "../state/intel.js";
import { normalizeUpdates } from "../author/nudges.js";

const str = (v, max = 4000) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\u0000/g, "").slice(0, max).trim();
const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
export const STAT_LIMITS = { marks: [-5000, 5000], debt: [-5000, 5000], health: [-40, 30], wellbeing: [-20, 20], standing: [-8, 8], renown: [-5, 5] };
export const SOURCES = ["seen", "told", "rumour", "news", "report", "undercurrent"];

// ---------- structure ----------
export function structureProblems(o, { minWords = 60 } = {}) {
  const p = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  if (typeof o.narration !== "string" || !o.narration.trim()) p.push('"narration" must be a non-empty string.');
  else { const w = o.narration.trim().split(/\s+/).length; if (w < minWords) p.push(`"narration" is too short (${w} words; aim for 120-350).`); if (w > 600) p.push(`"narration" is too long (${w} words; aim for 120-350).`); }
  if (!Array.isArray(o.choices) || o.choices.filter((c) => typeof c === "string" && c.trim()).length < 2) p.push('"choices" must be an array of 3-4 short strings.');
  if (o.elapsed != null && (typeof o.elapsed !== "object" || Array.isArray(o.elapsed))) p.push('"elapsed" must be an object like {"hours": 2}.');
  if (o.people != null && !Array.isArray(o.people)) p.push('"people" must be an array.');
  if (o.intel != null && !Array.isArray(o.intel)) p.push('"intel" must be an array.');
  if (o.facts != null && !Array.isArray(o.facts)) p.push('"facts" must be an array of strings.');
  if (o.nudges != null && !Array.isArray(o.nudges)) p.push('"nudges" must be an array (or omitted).');
  return p;
}

// ---------- canon ----------
// notables: canon people [{name, location, faction}]; places: data/places.json
export function canonProblems(o, state, { notables = [], places = [] } = {}) {
  const p = [];
  if (!o || typeof o.narration !== "string") return p;
  const text = o.narration;
  // Guns are rare: routine gunplay breaks canon.
  const gun = (text.match(/\b(gunfire|gunfight|shoot(?:s|ing)?|shot(?:s)? (?:rang|fired)|pistol|rifle|bullets?|opens? fire|fired (?:a|his|her|their) (?:gun|weapon))\b/gi) || []).length;
  if (gun >= 3) p.push("Firearms are rare on Mars and a shot fired in a colony is a major event; don't make gunplay routine. Use blades, fists, doors and seals.");
  // Spacecraft doctrine: the Torch Rule and Scar doctrine (rules/ships.js).
  for (const b of doctrineBreaches([text])) p.push(`${DOCTRINE_NOTE[b.rule]} Rewrite this: "${b.text}"`);
  // Saints decline duels.
  if (/\bduel/i.test(text) && /\b(Saint|Bountiful)\b/.test(text) && /\b(accepts?|fights?|agree[sd]?) (?:the |a )?duel/i.test(text)) p.push("Saints refuse duels; a Saint should not accept or fight a duel.");
  // Hidden numbers must not be narrated.
  if (/\b(standing|renown|wellbeing|reputation|stability|sentiment|grip)\b[^.]{0,25}\b(\+|-)?\d+\b/i.test(text) && /\b(points?|score|rating|by \d)/i.test(text)) p.push("Don't narrate game numbers; show consequences in the fiction.");
  // Notables appear in person only where they plausibly are.
  const here = String(o.location || state?.player?.location || "");
  for (const name of arr(o.present)) {
    const n = notables.find((x) => x.name === name || x.name.split(",")[0] === name);
    if (!n || !here) continue;
    const at = String(n.location || "");
    const same = at && (here.includes(at) || at.includes(here) || at.split(/ and |, /).some((part) => here.includes(part)));
    const known = state?.people && Object.values(state.people).some((q) => q.name === n.name && q.location && here.includes(q.location));
    if (!same && !known && at !== "Unknown") p.push(`${n.name} is at ${at}, not at ${here}. They can be present only if the story has shown them travelling there; otherwise remove them from "present" and the scene.`);
  }
  // Travel takes time.
  const from = state?.player?.location, to = o.location;
  if (from && to && from !== to) {
    const a = coordsOf(from, places), b = coordsOf(to, places);
    if (a && b) {
      const km = distanceKm(a, b);
      const h = elapsedHours(o.elapsed);
      if (km > 150 && h < km / 400) p.push(`Travel from ${from} to ${to} is about ${Math.round(km)} km; that takes at least ${Math.ceil(km / 400)} hours even by tiltrotor or hopper (days by rover or road train). Set "elapsed" accordingly or keep the player where they are.`);
    }
  }
  return p;
}
export function coordsOf(name, places) {
  const n = String(name || "");
  const p = places.find((x) => x.coords && (n === x.name || n.includes(x.name) || n.includes(x.name.split(" (")[0])));
  return p ? p.coords : null;
}
export function distanceKm(a, b) {
  const R = 3389.5, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
export function elapsedHours(el) {
  if (!el || typeof el !== "object") return 0;
  const m = { minutes: 1 / 60, hours: 1, days: 24, weeks: 168, months: 730 };
  return Object.entries(el).reduce((s, [k, v]) => s + (m[k] || 0) * (Number(v) || 0), 0);
}

// ---------- normalize ----------
export function clampStatChanges(sc) {
  const out = {};
  if (!sc || typeof sc !== "object") return out;
  for (const [k, [lo, hi]] of Object.entries(STAT_LIMITS)) {
    const v = Number(sc[k]);
    if (Number.isFinite(v) && v !== 0) out[k] = Math.round(Math.max(lo, Math.min(hi, v)));
  }
  return out;
}
export function clampSkillChanges(sk) {
  const out = {}; let n = 0;
  if (!sk || typeof sk !== "object") return out;
  for (const k of SKILLS) {
    const v = Number(sk[k]);
    if (Number.isFinite(v) && v !== 0 && n < 2) { out[k] = v > 0 ? 1 : -1; n++; }
  }
  return out;
}
export function normalizePerson(p) {
  if (!p || typeof p !== "object") return null;
  const name = str(p.name, 80).replace(/[<>]/g, "");
  if (!name) return null;
  return {
    name, new: !!p.new, role: str(p.role, 120), faction: str(p.faction, 80), relation: str(p.relation, 80),
    apparentAttitude: str(p.apparentAttitude, 60), trueAttitude: str(p.trueAttitude, 60), agenda: str(p.agenda, 300), secret: str(p.secret || p.secrets, 300),
    note: str(p.note, 300), location: str(p.location, 80), gender: ["Woman", "Man"].includes(p.gender) ? p.gender : "", age: Number.isFinite(+p.age) && +p.age > 0 && +p.age < 100 ? Math.round(+p.age) : null,
    status: ["alive", "dead", "gone"].includes(p.status) ? p.status : "", ring: ["circle", "colony", "mars", "earth"].includes(p.ring) ? p.ring : "",
    appearance: str(p.appearance, 300), personality: str(p.personality, 300),
  };
}
export function normalizeIntel(i) {
  if (!i || typeof i !== "object") return null;
  const text = str(i.text, 400); if (!text) return null;
  const rel = Number(i.reliability);
  return { about: str(i.about, 80) || "general", kind: normKind(str(i.kind, 40)), text, source: SOURCES.includes(i.source) ? i.source : "told", reliability: Number.isFinite(rel) ? Math.max(0, Math.min(1, rel)) : 0.5, where: str(i.where, 80) };
}
export function normalizeTurn(o) {
  const choices = arr(o.choices).map((c) => str(typeof c === "object" && c ? c.label || c.action : c, 140)).filter(Boolean).slice(0, 4);
  return {
    narration: str(o.narration, 6000),
    elapsed: o.elapsed && typeof o.elapsed === "object" ? o.elapsed : { minutes: 30 },
    location: str(o.location, 80),
    present: arr(o.present).map((n) => str(n, 80)).filter(Boolean).slice(0, 12),
    choices,
    statChanges: clampStatChanges(o.statChanges),
    skillChanges: clampSkillChanges(o.skillChanges),
    people: arr(o.people).map(normalizePerson).filter(Boolean).slice(0, 8),
    facts: arr(o.facts).map((f) => str(f, 240)).filter(Boolean).slice(0, 6),
    intel: arr(o.intel).map(normalizeIntel).filter(Boolean).slice(0, 6),
    journal: str(o.journal, 240),
    nudges: normalizeUpdates(o.nudges), // optional author's-nudge statuses (author/nudges.js); [] when absent
    office: o.office && typeof o.office === "object" && !Array.isArray(o.office) ? o.office : null, // leader mode L4: raw, judged in src/leader/life/rules.js
    vehicle: o.vehicle && typeof o.vehicle === "object" && !Array.isArray(o.vehicle) ? o.vehicle : null, // vehicles: raw, judged in src/vehicles/person.js
    death: o.death && typeof o.death === "object" ? { cause: str(o.death.cause, 200) || "unknown" } : o.death === true ? { cause: "unknown" } : null,
  };
}
export const knownSettlement = (n) => !!settlementBy(n);
