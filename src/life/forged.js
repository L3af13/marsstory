// The Forge inside the game (Phase 4): storyteller calls on forge skeletons, turning drafts into
// people in state.people, CSV export. Used by the Forge tab and by heir proposals.
import { forgePrompt, forgeCheck } from "../rules/forge.js";
import { plBy } from "../rules/places.js";
import { SKILLS } from "../rules/skills.js";

const str = (v, n = 600) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\u0000/g, "").trim().slice(0, n);
export const FAMILY_RELS = ["sibling", "child", "cousin", "spouse", "parent"];

// Everyone the rules must avoid colliding with, and the year.
export function envFor(ctx) {
  const s = ctx.state;
  return { people: [...(ctx.canon.people || []), ...Object.values(s?.people || {}), s?.player].filter(Boolean), year: +(s?.time || "2110").slice(0, 4) };
}
// Public lines only (name, age, faction, role, location): no hidden fields ever reach the forge prompt,
// because everything the forge writes is shown to the player.
export function peopleDigest(ctx, limit = 60) {
  const s = ctx.state;
  const line = (p) => `${p.name} (${p.age ?? "?"}, ${p.faction || "?"}; ${p.role || p.job?.label || "?"}; ${p.location || "?"}${p.status && p.status !== "alive" ? "; " + p.status : ""})`;
  const own = s ? [`${s.player.name} (${s.player.age}, ${s.player.faction}; the player character; ${s.player.location})`, ...Object.values(s.people).slice(-limit).map(line)] : [];
  return [...(ctx.canon.people || []).map(line), ...own].join("\n");
}
export const knownNames = (ctx) => [...(ctx.canon.people || []).map((p) => p.name), ...Object.values(ctx.state?.people || {}).map((p) => p.name), ctx.state?.player?.name].filter(Boolean);

function cleanOut(o) {
  o = o && typeof o === "object" ? o : {};
  const al = o.allegiances && typeof o.allegiances === "object" ? o.allegiances : {};
  return {
    personality: str(o.personality), appearance: str(o.appearance), backstory: str(o.backstory, 900), family_history: str(o.family_history), reputation: str(o.reputation),
    allegiances: { public: str(al.public, 200), hidden: str(al.hidden, 200) }, goal: str(o.goal), secret: str(o.secret),
    hooks: (Array.isArray(o.hooks) ? o.hooks : []).slice(0, 4).map((x) => ({ person: str(x && x.person, 80), tie: str(x && x.tie, 200) })).filter((x) => x.person),
  };
}
const blank = () => cleanOut({});

// Ask the storyteller to write skeletons. Returns drafts ({...skeleton, ...story, key, warn}).
// Without the storyteller (or on failure) returns rule-built skeletons with a warning.
export async function tell(ctx, sk, idea = "", { label = "The storyteller is writing" } = {}) {
  if (!ctx.sample.available) return sk.map((s) => ({ ...s, ...blank(), key: s.id, warn: ["The storyteller is offline: rule-built skeleton only."] }));
  const prompt = forgePrompt(sk, str(idea, 500), { canonDigest: ctx.canon.digest, peopleDigest: peopleDigest(ctx) });
  const names = knownNames(ctx);
  try {
    const { out, warnings } = await ctx.sample.jsonChecked(prompt, { modelTier: ctx.state?.settings?.tier || "default", label }, (o) => forgeCheck(sk, o, names));
    return sk.map((s, i) => {
      const o = (Array.isArray(out) && (out.find((x) => x && x.key === s.id) || out[i])) || {};
      return { ...s, ...cleanOut(o), key: s.id, name: s.name, warn: (warnings || []).filter((w) => w.startsWith(s.name)) };
    });
  } catch (e) {
    if (e.code === "not_granted" || e.code === "rate_limited") throw e;
    return sk.map((s) => ({ ...s, ...blank(), key: s.id, warn: ["Story not written: " + (e.message || e.code || "storyteller unavailable")] }));
  }
}

// Which ring a kept person lands in by default.
export function defaultRing(d, player) {
  if (d.tie && d.tie.person === player.name) return "circle";
  const loc = plBy(d.location);
  if (loc && (loc[3] === "earth" || loc[3] === "orbit")) return "earth";
  if (d.location === player.homeColony) return "colony";
  return "mars";
}
export function relationFor(d, player, head) {
  if (d.tie && d.tie.person === player.name) return d.tie.as || "";
  if (d.tie) return `${d.tie.as || "tied to"} of ${d.tie.person}`.slice(0, 80);
  if (d.family && head && d.family.rel !== "head") return `${head.name}'s ${d.family.rel}`.slice(0, 80);
  return "";
}

// A kept draft as a person record (schema v1 plus forged fields).
export function toPerson(d, state, { ring, head, idea = "" } = {}) {
  const player = state.player;
  const tiedToPlayer = !!(d.tie && d.tie.person === player.name);
  const f = { backstory: d.backstory, family_history: d.family_history, reputation: d.reputation, allegiances: { ...d.allegiances }, goal: d.goal, secret: d.secret, hooks: d.hooks.map((x) => ({ ...x })), idea: str(idea, 300) };
  return {
    id: d.key, name: str(d.name, 80) || "Someone", gender: d.gender, age: d.age, born: d.born, faction: d.faction, role: d.role, location: d.location,
    traits: [...(d.traits || [])], skills: { ...d.skills }, blade: d.blade, bladeStyle: d.bladeStyle,
    relation: relationFor(d, player, head), apparentAttitude: "", trueAttitude: "", agenda: str(d.goal, 400),
    secrets: [d.secret, d.allegiances?.hidden].filter(Boolean).join(" / ").slice(0, 400),
    knownFacts: tiedToPlayer && d.reputation ? [d.reputation.slice(0, 300)] : [], status: "alive", ring: ring || defaultRing(d, player), notable: false,
    personality: d.personality, appearance: d.appearance,
    forged: true, forgedAt: state.time, introduced: false, met: tiedToPlayer, family: d.family || null, forge: f,
  };
}

// Mark forged people as introduced once the story names them (turn:after).
export function markIntroduced(state, names) {
  const set = new Set(names.map((n) => String(n || "").trim().toLowerCase()).filter(Boolean));
  const hit = [];
  for (const q of Object.values(state.people || {})) if (q.forged && !q.introduced && set.has(q.name.toLowerCase())) { q.introduced = true; q.met = true; hit.push(q.name); }
  return hit;
}

export const CSV_COLS = ["name", "gender", "age", "born", "faction", "role", "location", "ring", "relation", "traits", ...SKILLS, "blade", "bladeStyle", "personality", "appearance", "backstory", "family_history", "reputation", "allegiance_public", "allegiance_hidden", "goal", "secret", "hooks", "family", "in_story"];
// CSV of forged people (forge-authored fields only: never the storyteller's later hidden notes).
export function toCSV(list) {
  const q = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return [CSV_COLS.join(","), ...list.map((p) => {
    const f = p.forge || {};
    return [p.name, p.gender, p.age, p.born, p.faction, p.role, p.location, p.ring, p.relation, (p.traits || []).join("; "), ...SKILLS.map((k) => p.skills?.[k] ?? ""), p.blade, p.bladeStyle,
      p.personality, p.appearance, f.backstory, f.family_history, f.reputation, f.allegiances?.public, f.allegiances?.hidden, f.goal, f.secret,
      (f.hooks || []).map((h) => `${h.person}: ${h.tie}`).join("; "), p.family ? p.family.rel : "", p.introduced ? "yes" : "no"].map(q).join(",");
  })].join("\r\n");
}
