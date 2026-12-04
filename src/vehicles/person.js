// Person mode: "Your vehicle", the machine the player crews when their job involves one (crawler crew,
// hauling, salvage, a security patrol). Visible information only: what the character knows (name, type,
// condition, crew as people appear, notes). Stored on the player sheet: state.player.vehicle =
//   {name, type, condition: new|worn|patched|broken, crew: [personId], notes, since, source: "story"|"named", lost?: date, history: [{t, text}]}
// The storyteller sees a short section and may return an optional "vehicle" field in the turn reply.
// Pure functions (no DOM).
import * as V from "../rules/vehicles.js";

const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const S = (v, n = 200) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const CONDS = ["new", "worn", "patched", "broken"];

// job -> the machine it puts you on (and the words that name it in a custom job's text)
const JOB_TYPE = { crawler: "crawler", hauling: "roadtrain", salvage: "rover", security: "rover" };
const TEXT_TYPE = [[/crawler/i, "crawler"], [/road ?train|haul/i, "roadtrain"], [/thrummer/i, "thrummer"], [/tiltrotor/i, "tiltrotor"], [/skyhook/i, "skyhook"], [/hopper/i, "hopper"], [/borer|tunnel/i, "borer"], [/rover|patrol|salvage/i, "rover"]];
/** The vehicle type the player's job implies, or null. */
export function jobVehicle(player) {
  const j = O(player?.job);
  if (JOB_TYPE[j.id]) return JOB_TYPE[j.id];
  if (j.id === "custom" || !j.id) { const t = `${j.label || ""} ${j.text || ""}`; for (const [re, type] of TEXT_TYPE) if (re.test(t)) return type; }
  return null;
}
const ROLE_WORD = { crawler: "crawler crew", roadtrain: "road-train crew", rover: "rover crew" };
export const jobRole = (player) => { const j = O(player?.job); return j.id === "security" ? "patrol" : j.id === "salvage" ? "salvage run" : ROLE_WORD[jobVehicle(player)] || "crew"; };

// ---------------- names ----------------
const NUM = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const NUMRE = `(?:${NUM.join("|")}|\\d{1,2})`;
const NOUN = { crawler: "Crawler", roadtrain: "Tractor", rover: "Rover", thrummer: "Thrummer", tiltrotor: "Tiltrotor", skyhook: "Skyhook", hopper: "Hopper", borer: "Borer" };
const NICK = { crawler: ["Old Nine", "the Ice Mother", "Slow Mercy", "the Long Shift"], roadtrain: ["the Long Haul", "Dust Mule", "Iron Caravan"], rover: ["Gravel Dog", "the Kettle", "Rust Bucket", "Blue Hope"], thrummer: ["Moth", "Little Bee"], tiltrotor: ["Heron"], skyhook: ["Big Lift"], hopper: ["Grasshopper"], borer: ["the Mole"] };
/** A name the story already gave this kind of machine (log, chronicle, facts, journal), or "". */
export function storyName(state, type) {
  const texts = [...A(state?.log).map((e) => e.text), ...A(state?.chronicle).map((c) => c.text), ...A(state?.facts).map((f) => f.text), ...A(state?.journal).map((j) => j.text)].map((t) => String(t || ""));
  const noun = NOUN[type] || "Crawler";
  const alt = type === "roadtrain" ? "(?:Tractor|Road Train|Train|Hauler Rig)" : type === "rover" ? "(?:Rover|Patrol|Unit)" : noun;
  const re1 = new RegExp(`\\b(${alt} ${NUMRE})\\b`);
  const re2 = new RegExp(`\\b(?:${noun.toLowerCase()}|${type === "roadtrain" ? "road train|tractor" : noun.toLowerCase()})\\s+(?:called|named)\\s+(?:the\\s+)?[\"“']?([A-Z][\\w'-]+(?:\\s+[A-Z][\\w'-]+){0,2})`);
  for (let i = texts.length - 1; i >= 0; i--) { const m = re1.exec(texts[i]) || re2.exec(texts[i]); if (m) return S(m[1], 40); }
  return "";
}
export function generatedName(type, rand = Math.random) {
  if (rand() < 0.7) return `${NOUN[type] || "Crawler"} ${NUM[Math.floor(rand() * NUM.length)]}`;
  const pool = NICK[type] || NICK.crawler; return pool[Math.floor(rand() * pool.length)];
}
/** Who crews it with the player: the circle's crewmates (and the boss and rival, who work the same job). */
export function crewFor(state) {
  const circle = Object.values(O(state?.people)).filter((p) => p.ring === "circle" && p.status !== "dead" && p.status !== "gone");
  const crew = circle.filter((p) => /crew|crewmate|shift|driver|partner/i.test(`${p.relation} ${p.role}`));
  const more = circle.filter((p) => /^(boss|rival)$/i.test(String(p.relation || "")));
  return [...new Set([...crew, ...more].map((p) => p.id))].slice(0, 5);
}
/** Does the story mention the machine at all (old saves: create the vehicle right away only then)? */
export function storyMentions(state, type) {
  const re = { crawler: /crawler/i, roadtrain: /road ?train|tractor|hauler rig/i, rover: /rover|patrol/i }[type] || new RegExp(V.classBy(type)?.class || type, "i");
  return [...A(state?.log).slice(-12).map((e) => e.text), ...A(state?.chronicle).map((c) => c.text)].some((t) => re.test(String(t || "")));
}
/** A new vehicle for the player (does not mutate). */
export function makeVehicle(state, { rand = Math.random } = {}) {
  const type = jobVehicle(state.player); if (!type) return null;
  const named = storyName(state, type);
  const poor = /Gaia|Bountiful|Noctis|Medusae|Deuteronilus/i.test(String(state.player.homeColony || "")) || /debt|dustrider|failed/i.test(String(state.player.background?.id || ""));
  return {
    name: named || generatedName(type, rand), type, condition: poor ? "patched" : rand() < 0.35 ? "patched" : "worn",
    crew: crewFor(state), notes: "", since: String(state.time || "").slice(0, 10), source: named ? "story" : "named", history: [],
  };
}
/** Clean the player's vehicle from a save; null when there is none. */
export function sanitizeVehicle(v, people = {}) {
  const x = O(v); const type = V.classBy(x.type)?.id; if (!type || !S(x.name)) return null;
  return {
    name: S(x.name, 40), type, condition: CONDS.includes(x.condition) ? x.condition : "worn",
    crew: [...new Set(A(x.crew).map((id) => S(id, 40)).filter((id) => people[id]))].slice(0, 8),
    notes: S(x.notes, 300), since: S(x.since, 10), source: x.source === "story" ? "story" : "named", ...(x.lost ? { lost: S(x.lost, 10) } : {}),
    history: A(x.history).map((h) => ({ t: S(O(h).t, 20), text: S(O(h).text, 200) })).filter((h) => h.text).slice(-8),
  };
}
/** What the Character tab shows: names of the crew as they appear, nothing hidden. */
export function visibleVehicle(state) {
  const v = state?.player?.vehicle; if (!v) return null;
  const cl = V.classBy(v.type);
  return {
    name: v.name, type: v.type, className: cl?.class || v.type, what: cl?.what || "", role: cl?.role || "", condition: v.condition, lost: v.lost || "", since: v.since, notes: v.notes,
    crew: A(v.crew).map((id) => state.people[id]).filter(Boolean).map((p) => ({ id: p.id, name: p.name, relation: p.relation || "", manner: p.apparentAttitude || "", status: p.status || "alive" })),
    history: A(v.history).slice(-4),
  };
}

// ---------------- the storyteller ----------------
/** The turn prompt section (<= ~0.6 KB). */
export function personSection(state) {
  const v = visibleVehicle(state); if (!v) return "";
  const crew = v.crew.filter((c) => c.status !== "dead").map((c) => c.name).join(", ") || "none named";
  return `${state.player.name} works aboard ${v.lost ? "(LOST " + v.lost + ") " : ""}${v.name}, a ${v.className.toLowerCase()} (${v.condition}). Crew: ${crew}.${v.notes ? " Notes: " + v.notes : ""}
If this turn changes it, add "vehicle": {"condition": "new|worn|patched|broken", "name": "only if renamed", "crewAdd": ["exact names"], "crewRemove": ["exact names"], "lost": false, "replacement": {"type": "crawler|roadtrain|rover|...", "name": ""}, "note": "short"}. Only what happened on screen; repairs take days.`;
}
/**
 * Apply the turn's optional "vehicle" field. Condition: any step worse; at most one step better a turn
 * (repairs take time). Crew: only people who exist (and are alive), at most 8. Lost: the machine is gone;
 * a replacement may come with the lost flag or later. Returns {notes, changed}.
 */
export function applyTurnVehicle(state, raw, { t } = {}) {
  const x = O(raw); const p = state.player; let v = p.vehicle;
  const notes = [];
  if (!Object.keys(x).length) return { notes, changed: false };
  const rep = O(x.replacement); const repType = V.classBy(rep.type)?.id;
  if (v && x.lost === true && !v.lost) { v.lost = String(t || state.time).slice(0, 10); notes.push(`${v.name} was lost.`); }
  if ((!v || v.lost) && repType) {
    const old = v;
    v = p.vehicle = { name: S(rep.name, 40) || generatedName(repType), type: repType, condition: CONDS.includes(rep.condition) ? rep.condition : "worn", crew: old ? old.crew.slice() : crewFor(state), notes: "", since: String(t || state.time).slice(0, 10), source: "story", history: old ? [...A(old.history), { t: String(t || state.time).slice(0, 10), text: `Replaced ${old.name}.` }].slice(-8) : [] };
    notes.push(`New posting: ${v.name}.`);
  }
  if (!v || v.lost) return { notes, changed: notes.length > 0 };
  if (CONDS.includes(x.condition) && x.condition !== v.condition) {
    const from = CONDS.indexOf(v.condition), to = CONDS.indexOf(x.condition);
    const step = to < from ? Math.max(to, from - 1) : to;
    if (step !== from) { notes.push(`${v.name} is now ${CONDS[step]}.`); v.condition = CONDS[step]; }
  }
  const name = S(x.name, 40); if (name && name !== v.name && /^[A-Za-z0-9][\w '’-]{1,39}$/.test(name)) { notes.push(`${v.name} is now called ${name}.`); v.name = name; }
  const byName = (n) => Object.values(state.people).find((q) => q.name.toLowerCase() === String(n || "").trim().toLowerCase());
  for (const n of A(x.crewAdd).slice(0, 4)) { const q = byName(n); if (q && q.status !== "dead" && !v.crew.includes(q.id) && v.crew.length < 8) { v.crew.push(q.id); notes.push(`${q.name} joined the crew.`); } }
  for (const n of A(x.crewRemove).slice(0, 4)) { const q = byName(n); if (q && v.crew.includes(q.id)) { v.crew = v.crew.filter((id) => id !== q.id); notes.push(`${q.name} left the crew.`); } }
  const note = S(x.note, 160); if (note) v.notes = note;
  if (notes.length) { v.history = [...A(v.history), ...notes.map((text) => ({ t: String(t || state.time).slice(0, 10), text }))].slice(-8); }
  return { notes, changed: notes.length > 0 || !!note };
}
