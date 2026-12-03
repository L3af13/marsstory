// Succession (Phase 4): the heir becomes the player; one storyteller call writes the bridging scene.
import { addElapsed, normElapsed, monthsCrossed, fmtDate } from "../core/dates.js";
import { uid } from "../core/ids.js";
import { skeleton } from "../rules/forge.js";
import { facBy } from "../rules/factions.js";
import { normalizePerson, normalizeTurn } from "../story/check.js";
import { buildHeir, deadAsPerson, lifeInBrief, translateRelation, heirCandidates, CLASS_LABEL } from "./rules.js";
import { bridgingPrompt, bridgingProblems } from "./prompts.js";
import { tell } from "./forged.js";

const clone = (x) => JSON.parse(JSON.stringify(x));
const S = (v, n) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, n) : "");

// The world as it will stand for the heir (before the storyteller writes anything).
export function prepare(state, cand) {
  const dead = clone(state.player);
  const cause = state.meta?.deathCause || "unknown";
  const brief = lifeInBrief(state, cause);
  const { heir, inheritance, notes } = buildHeir(cand.person, dead, cand.klass, { time: state.time, cause });
  const temp = clone(state);
  delete temp.people[cand.person.id];
  for (const q of Object.values(temp.people)) if (q.status !== "dead" && q.relation) q.relation = translateRelation(q.relation, cand.klass, dead.name, q.gender);
  temp.people[dead.id] = deadAsPerson(dead, cand.klass, { time: state.time, cause, generation: dead.lineage?.generation || 1 });
  temp.player = heir;
  return { dead, cause, brief, heir, inheritance, notes, temp, klass: cand.klass };
}

async function collectSections(ctx, payload) {
  const sections = [];
  const add = (title, text) => { if (title && text) sections.push({ title: String(title).slice(0, 80), text: String(text).slice(0, 6000) }); };
  const prev = ctx.addPromptSection;
  ctx.addPromptSection = add;
  try { await ctx.hooks.emit("turn:before", { ...payload, state: ctx.state, addPromptSection: add }); }
  finally { ctx.addPromptSection = prev; }
  return sections;
}

// Run the succession for a candidate {person, klass}. Throws StoryError on storyteller failure (state untouched).
export async function succeed(ctx, cand, { onText } = {}) {
  const s0 = ctx.state;
  if (!s0 || s0.player.alive) throw new Error("No death to succeed.");
  const prep = prepare(s0, cand);
  const { dead, cause, brief, heir, inheritance, temp, klass } = prep;
  let out = null;
  if (ctx.sample.available) {
    const sections = await collectSections(ctx, { kind: "succession", action: "", heir: heir.name, dead: dead.name });
    const prompt = bridgingPrompt({ state: s0, temp, canon: ctx.canon, dead, brief, klass, inheritance, sections });
    ({ out } = await ctx.sample.jsonChecked(prompt, { modelTier: s0.settings?.tier || "default", label: "Writing the funeral", onText }, (o) => bridgingProblems(o, temp)));
    if (!out || typeof out.narration !== "string" || !out.narration.trim()) { const e = new Error("The storyteller's reply came back garbled. Try again."); e.code = "malformed"; throw e; }
  }
  const t = normalizeTurn({ ...(out || {}), statChanges: {}, skillChanges: {}, intel: [], death: null,
    narration: out?.narration || `${dead.name} is laid to rest at ${dead.homeColony}. The debts are counted, the bunk is cleared, and the people who knew ${dead.name} look at you now. You are ${heir.name}, and what was theirs is yours to carry.`,
    choices: out?.choices?.length ? out.choices : ["Go through what was left to you", "Find out who is owed what", "Speak to the circle", "Get back to work"],
    elapsed: out?.elapsed || { days: 5 } });
  const from = s0.time;
  const el = normElapsed(t.elapsed);
  ctx.mutate((s) => {
    const to = addElapsed(s.time, el);
    const startedAt = dead.lineage?.startedAt || brief.start;
    s.people = temp.people;
    const hp = out?.heir && typeof out.heir === "object" ? out.heir : {};
    heir.appearance = S(hp.appearance, 600) || heir.appearance;
    heir.personality = S(hp.personality, 600) || heir.personality;
    heir.history = S(hp.history, 1500) || heir.history;
    if (S(hp.complication, 600)) heir.complication.text = S(hp.complication, 600);
    heir.possessions = (Array.isArray(out?.possessions) ? out.possessions : []).map((x) => S(typeof x === "string" ? x : x && x.name, 120)).filter(Boolean).slice(0, 8);
    heir.lineage.startedAt = to;
    if (t.location) heir.location = t.location;
    s.player = heir;
    // the circle as it stands for the heir
    const find = (name) => { const n = String(name || "").toLowerCase(); return Object.values(s.people).find((q) => q.name.toLowerCase() === n); };
    for (const raw of Array.isArray(out?.people) ? out.people : []) {
      const np = normalizePerson(raw); if (!np || np.name === heir.name || np.name === dead.name) continue;
      let q = find(np.name);
      if (!q) {
        const f = facBy(np.faction);
        const sk = skeleton({ name: np.name, faction: f ? f[0] : heir.faction, gender: np.gender || undefined, age: np.age ?? undefined }, { people: Object.values(s.people), year: +to.slice(0, 4) });
        q = s.people[sk.id] = { id: sk.id, name: sk.name, gender: sk.gender, age: sk.age, born: sk.born, faction: np.faction || sk.faction, role: np.role || sk.role, location: np.location || heir.location, traits: sk.traits, skills: sk.skills, blade: sk.blade, bladeStyle: sk.bladeStyle, relation: "", apparentAttitude: "", trueAttitude: "", agenda: "", secrets: "", knownFacts: [], status: "alive", ring: "colony", notable: false, personality: "", appearance: "" };
      }
      if (q.wasPlayer) continue;
      for (const k of ["relation", "apparentAttitude", "trueAttitude", "agenda", "role", "location", "appearance", "personality", "ring", "status"]) if (np[k]) q[k] = np[k];
      if (np.secret) q.secrets = np.secret;
      if (np.note) { q.knownFacts = [...(q.knownFacts || []), np.note].slice(-12); }
    }
    const present = [...new Set(t.present.map((n) => find(n)?.id).filter(Boolean))];
    s.scene = { text: t.narration, choices: t.choices.map((c) => ({ label: c, action: c })), location: heir.location, present };
    s.log.push({ t: from, kind: "system", text: `${dead.name} is dead. The story passes to ${heir.name}.` });
    s.log.push({ t: to, kind: "story", text: t.narration });
    const life = `The life of ${dead.name} (${dead.age}, ${dead.born}-born, ${dead.job?.label || "colonist"} of ${dead.homeColony}) ended on ${fmtDate(from)}: ${cause}.${brief.deeds.length ? " " + brief.deeds.slice(-4).join(" ") : ""} The story passed to ${heir.name}, ${CLASS_LABEL[klass].toLowerCase() === "sworn to you" ? "sworn to " + dead.name : "their " + CLASS_LABEL[klass].toLowerCase()}.`;
    s.chronicle.push({ from: startedAt || from, to: from, text: life.slice(0, 2000) });
    s.journal.push({ t: from, text: `${dead.name} died: ${cause}.`.slice(0, 240) });
    s.journal.push({ t: to, text: (t.journal || `${heir.name} takes up the story, generation ${heir.lineage.generation}.`).slice(0, 240) });
    const facts = [`${dead.name} died on ${fmtDate(from)}: ${cause}. ${heir.name} (${klass}) is the heir.`, ...heir.possessions.map((x) => `${heir.name} inherited: ${x}`),
      ...(Array.isArray(out?.grudges) ? out.grudges : []).slice(0, 6).map((g) => g && S(g.name, 80) ? `${S(g.name, 80)} holds a grudge against ${heir.name}: ${S(g.why, 160)}` : "").filter(Boolean), ...t.facts];
    for (const f of facts) s.facts.push({ id: uid("f"), text: f.slice(0, 300), t: to, secret: false });
    s.time = to;
    s.meta.lineage = [...(s.meta.lineage || []), { generation: dead.lineage?.generation || 1, id: dead.id, name: dead.name, age: dead.age, from: startedAt || from, to: from, cause }];
    s.meta.deathCause = ""; s.meta.turns = (s.meta.turns || 0) + 1;
    s.title = `${heir.name} of ${heir.homeColony}`.slice(0, 120);
  });
  const to = ctx.state.time;
  if (from !== to) await ctx.hooks.emit("time:advanced", { from, to, months: monthsCrossed(from, to), reason: "succession" });
  await ctx.hooks.emit("turn:after", { kind: "succession", action: "", reply: t, state: ctx.state });
  await ctx.hooks.emit("succession:done", { from: dead, to: ctx.state.player, state: ctx.state });
  return ctx.state.player;
}

// No family or sworn circle: ask the storyteller (through the forge) to propose people who could carry on.
export async function proposeHeirs(ctx) {
  const s = ctx.state; const p = s.player;
  const me = { name: p.name, age: p.age, faction: p.faction };
  const env = { people: [...(ctx.canon.people || []), ...Object.values(s.people), p], year: +s.time.slice(0, 4) };
  env._used = new Set(env.people.map((x) => x.name));
  const kinRel = p.age >= 36 ? "child" : p.age >= 20 ? "sibling" : "cousin";
  const kin = skeleton({ faction: p.faction, location: p.homeColony, tie: me, rel: kinRel, ageMin: 16, ring: "circle" }, env);
  const sworn = skeleton({ faction: p.faction, location: p.homeColony, tie: me, rel: "crewmate", ageMin: 16, ageMax: 40, ring: "circle" }, env);
  sworn.tie = { person: p.name, as: "sworn apprentice" };
  const idea = `Two people who could carry the story on after ${p.name} died (${s.meta?.deathCause || "unknown cause"}). ${kin.name} is ${p.name}'s ${kinRel}, who had stayed at the edge of their life until now. ${sworn.name} swore an oath to ${p.name} as an apprentice. Both existed all along; write them that way.`;
  const drafts = await tell(ctx, [kin, sworn], idea, { label: "Looking for an heir" });
  ctx.mutate((st) => {
    for (const d of drafts) {
      const rel = d.key === sworn.id ? "sworn apprentice" : kinRel;
      st.people[d.key] = { id: d.key, name: d.name, gender: d.gender, age: Math.max(16, d.age), born: d.born, faction: d.faction, role: d.role, location: d.location, traits: d.traits, skills: d.skills, blade: d.blade, bladeStyle: d.bladeStyle,
        relation: rel, apparentAttitude: "loyal", trueAttitude: "", agenda: d.goal || "", secrets: d.secret || "", knownFacts: [d.reputation || d.backstory].filter(Boolean).map((x) => x.slice(0, 300)), status: "alive", ring: "circle", notable: false,
        personality: d.personality || "", appearance: d.appearance || "", proposed: true, met: true };
      if (rel !== "sworn apprentice") st.player.dynasty.members = [...new Set([...(st.player.dynasty.members || []), d.key])];
    }
  });
  return heirCandidates(ctx.state);
}
