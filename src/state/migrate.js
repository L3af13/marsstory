import { fixText } from "../core/text.js";
// Migrations and sanitising of loaded/imported saves. Throws on anything that isn't a save.
import { SCHEMA_VERSION, emptyWorld } from "./schema.js";
import { SKILLS } from "../rules/skills.js";
import { cleanShip, collapseIntel } from "./intel.js";
import { sanitizeNudges } from "../author/nudges.js";
import { sanitizeAsks } from "../author/ask.js";
import { sanitizeLeader } from "../leader/state.js";

const S = (v, max = 2000) => (typeof v === "string" ? fixText(v).slice(0, max) : v == null ? "" : String(v).slice(0, max));
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

const MIGRATIONS = {
  // 0 -> 1 would go here when the schema first changes.
};

export function migrate(raw) {
  let s = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!s || typeof s !== "object" || !s.player || typeof s.player !== "object") throw new Error("This isn't a Red Dust save.");
  let v = N(s.v, 0);
  if (v > SCHEMA_VERSION) throw new Error(`This save is from a newer version (v${v}).`);
  while (v < SCHEMA_VERSION) { const m = MIGRATIONS[v]; if (!m) { v = SCHEMA_VERSION; break; } s = m(s); v++; }
  return sanitize({ ...s, v: SCHEMA_VERSION });
}

function sanitizePlayer(p) {
  const st = O(p.stats); const sk = O(p.skills);
  const lab = (x) => (typeof x === "string" ? { id: "custom", label: S(x, 80), text: "" } : { id: S(O(x).id, 40), label: S(O(x).label, 80), text: S(O(x).text, 600), note: S(O(x).note, 300) });
  return {
    ...p,
    id: S(p.id, 40), name: S(p.name, 60) || "Unnamed", gender: S(p.gender, 20), age: N(p.age, 20), born: p.born === "Mars" ? "Mars" : "Earth",
    background: lab(p.background), job: lab(p.job), complication: lab(p.complication),
    homeColony: S(p.homeColony, 80), location: S(p.location, 120), faction: S(p.faction, 80),
    traits: A(p.traits).map((t) => S(t, 40)).slice(0, 4), traitNote: S(p.traitNote, 300),
    skills: Object.fromEntries(SKILLS.map((k) => [k, Math.max(0, Math.min(20, N(sk[k], 5)))])),
    blade: Math.max(0, Math.min(20, N(p.blade, 3))), bladeStyle: S(p.bladeStyle, 60),
    appearance: S(p.appearance, 600), personality: S(p.personality, 600), history: S(p.history, 1500),
    stats: { marks: Math.max(0, N(st.marks)), debt: Math.max(0, N(st.debt)), health: clamp(N(st.health, 80)), wellbeing: clamp(N(st.wellbeing, 50)), standing: clamp(N(st.standing, 25)), renown: clamp(N(st.renown, 3)) },
    alive: p.alive !== false, dynasty: { surname: S(O(p.dynasty).surname, 60), members: A(O(p.dynasty).members).map((x) => S(x, 40)) },
  };
}
const clamp = (v) => Math.max(0, Math.min(100, v));
function sanitizePerson(q, id) {
  q = O(q);
  return {
    ...q, id: S(q.id || id, 40), name: S(q.name, 80) || "Someone", gender: S(q.gender, 20), age: q.age == null ? null : N(q.age, null), born: S(q.born, 10),
    faction: S(q.faction, 80), role: S(q.role, 120), location: S(q.location, 120), traits: A(q.traits).map((t) => S(t, 40)).slice(0, 4),
    relation: S(q.relation, 80), apparentAttitude: S(q.apparentAttitude, 60), trueAttitude: S(q.trueAttitude, 60), agenda: S(q.agenda, 400), secrets: S(q.secrets, 400),
    knownFacts: A(q.knownFacts).map((f) => S(f, 300)).slice(-20), status: ["alive", "dead", "gone"].includes(q.status) ? q.status : "alive",
    ring: ["circle", "colony", "mars", "earth"].includes(q.ring) ? q.ring : "colony", notable: !!q.notable,
  };
}
// Leader mode (SPEC §14): old saves are person mode; a leader save without a valid leader record falls back to person.
function leaderPart(s) {
  const leader = s.mode === "leader" ? sanitizeLeader(s.leader) : null;
  return { mode: leader ? "leader" : "person", leader };
}
export function sanitize(s) {
  const people = {};
  for (const [id, q] of Object.entries(O(s.people))) { const p = sanitizePerson(q, id); people[p.id] = p; }
  const sc = O(s.scene);
  return {
    v: SCHEMA_VERSION, id: S(s.id, 40) || "g" + Date.now().toString(36), title: S(s.title, 120), created: S(s.created, 40), updated: S(s.updated, 40),
    time: /^\d{4}-\d{2}-\d{2}/.test(s.time) ? S(s.time, 20) : "2110-03-01T08:00Z",
    player: sanitizePlayer(O(s.player)), people,
    scene: { text: S(sc.text, 8000), choices: A(sc.choices).map((c) => ({ label: S(O(c).label ?? c, 160), action: S(O(c).action ?? O(c).label ?? c, 300) })).slice(0, 5), location: S(sc.location, 120), present: A(sc.present).map((x) => S(x, 40)).filter((x) => people[x]) },
    log: A(s.log).map((e) => ({ t: S(O(e).t, 20), kind: ["player", "story", "system"].includes(O(e).kind) ? e.kind : "system", text: S(O(e).text, 8000) })),
    chronicle: A(s.chronicle).map((c) => ({ from: S(O(c).from, 20), to: S(O(c).to, 20), text: S(O(c).text, 2000) })),
    facts: A(s.facts).map((f) => ({ id: S(O(f).id, 40), text: S(O(f).text, 300), t: S(O(f).t, 20), secret: !!O(f).secret })),
    journal: A(s.journal).map((j) => ({ t: S(O(j).t, 20), text: S(O(j).text, 400) })),
    // duplicates about the same subject (older builds appended one per storyteller turn) collapse into one
    intel: collapseIntel(A(s.intel).map((i) => ({ ...O(i), id: S(O(i).id, 40), about: S(O(i).about, 80), ...(O(i).by ? { by: S(O(i).by, 80) } : {}), kind: S(O(i).kind, 40), text: S(O(i).text, 500), source: S(O(i).source, 20), reliability: Math.max(0, Math.min(1, N(O(i).reliability, 0.5))), asOf: S(O(i).asOf, 20), where: S(O(i).where, 80), ship: cleanShip(O(i).ship) || undefined, ...(N(O(i).history, 0) > 1 ? { history: Math.round(N(O(i).history)), firstAsOf: S(O(i).firstAsOf || O(i).asOf, 20) } : {}) }))),
    world: { ...emptyWorld(), ...O(s.world) },
    nudges: sanitizeNudges(s.nudges), asks: sanitizeAsks(s.asks),
    ...leaderPart(s),
    settings: { tier: "default", showSuggestions: true, ...O(s.settings) },
    meta: { turns: 0, lastCondense: 0, opened: false, ...O(s.meta) },
  };
}
