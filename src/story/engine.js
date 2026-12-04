// The story engine: opening, turns, skip-ahead and memory. Emits the Phase 1 hooks.
import { addElapsed, normElapsed, monthsCrossed, fmtDate } from "../core/dates.js";
import { uid } from "../core/ids.js";
import { newGame } from "../state/schema.js";
import { circle, skeleton } from "../rules/forge.js";
import { backgroundBy } from "../rules/backgrounds.js";
import { facBy } from "../rules/factions.js";
import { turnPrompt, openingPrompt, openingProblems, condensePrompt } from "./prompts.js";
import { structureProblems, canonProblems, normalizeTurn, normalizePerson, normalizeIntel } from "./check.js";
import { StoryError } from "./sampler.js";
import { trimTurnIntel } from "../state/intel.js";
import { fixText } from "../core/text.js";

const ROLE_HINTS = [[/boss|foreman|shift lead|crew chief/i, "crew"], [/guard|soldier|marine|security|enforcer|militia/i, "soldier"], [/engineer|tech|mechanic|fitter/i, "engineer"], [/medic|doctor|nurse|surgeon/i, "medic"], [/pilot|driver/i, "pilot"], [/dock/i, "dock"], [/salvag|prospector/i, "salvager"], [/smuggl|fence|trader/i, "smuggler"], [/steward/i, "steward"], [/bishop|elder|council/i, "elder"], [/saint/i, "saint"], [/raider|dustrider/i, "raider"], [/duel|champion|swordmaster/i, "champion"], [/spy|agent|informant/i, "spy"], [/official|aide|governor|clerk|registrar/i, "official"], [/manager|officer|director|supervisor/i, "officer"], [/heir|house /i, "house"], [/child|kid|boy|girl/i, "child"]];
const roleHint = (t) => (ROLE_HINTS.find(([re]) => re.test(t || "")) || [null, "worker"])[1];

export function partialNarration(text) {
  const m = /"narration"\s*:\s*"/.exec(text || ""); if (!m) return "";
  let s = text.slice(m.index + m[0].length), out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { const n = s[i + 1]; if (n === undefined) break; out += n === "n" ? "\n" : n === "t" ? " " : n === "u" ? (s.length >= i + 6 ? String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16) || 32) : "") : n; i += n === "u" ? 5 : 1; continue; }
    if (c === '"') break;
    out += c;
  }
  return fixText(out);
}

export function createEngine({ store, hooks, sampler, canon, intel, ctx }) {
  let running = false;
  const st = () => store.get();
  const notables = canon.people || [];
  const env = () => ({ people: [...notables, ...Object.values(st()?.people || {}), st()?.player].filter(Boolean), year: +(st()?.time || "2110").slice(0, 4) });
  const findPerson = (s, name) => {
    const n = String(name || "").trim().toLowerCase(); if (!n) return null;
    const all = Object.values(s.people);
    return all.find((p) => p.name.toLowerCase() === n) || all.find((p) => p.name.toLowerCase().replace(/\s*"[^"]*"/, "") === n) || all.find((p) => p.name.toLowerCase().split(",")[0] === n) ||
      (n.split(" ").length === 1 ? all.filter((p) => p.name.toLowerCase().split(/[\s,]/).includes(n)).length === 1 ? all.find((p) => p.name.toLowerCase().split(/[\s,]/).includes(n)) : null : null);
  };
  const ringFor = (s, loc) => { const l = String(loc || ""); if (/earth|luna/i.test(l)) return "earth"; if (!l || l.includes(s.player.homeColony)) return "colony"; return "mars"; };

  function fromSkeleton(sk) {
    return { id: sk.id, name: sk.name, gender: sk.gender, age: sk.age, born: sk.born, faction: sk.faction, role: sk.role, location: sk.location, traits: sk.traits, skills: sk.skills, blade: sk.blade, bladeStyle: sk.bladeStyle,
      relation: sk.relation || "", apparentAttitude: "", trueAttitude: "", agenda: "", secrets: "", knownFacts: [], status: "alive", ring: sk.ring || "colony", notable: false, personality: "", appearance: "" };
  }
  function upsertPerson(s, np) {
    const ex = findPerson(s, np.name);
    if (ex) {
      for (const k of ["relation", "apparentAttitude", "trueAttitude", "agenda", "location", "role", "appearance", "personality"]) if (np[k]) ex[k] = np[k];
      if (np.secret) ex.secrets = np.secret;
      if (np.status) ex.status = np.status;
      if (np.ring) ex.ring = np.ring;
      if (np.note && !ex.knownFacts.includes(np.note)) ex.knownFacts.push(np.note), ex.knownFacts.splice(0, Math.max(0, ex.knownFacts.length - 12));
      return ex;
    }
    const nb = notables.find((n) => n.name === np.name || n.name.split(",")[0] === np.name || (np.name.length > 4 && n.name.startsWith(np.name + " ")));
    let p;
    if (nb) {
      p = { id: uid("n"), name: nb.name, gender: "", age: nb.age ?? null, born: nb.born || "", faction: nb.faction, role: nb.role, location: nb.location, traits: nb.traits || [], relation: np.relation || "", apparentAttitude: np.apparentAttitude || "", trueAttitude: np.trueAttitude || "", agenda: np.agenda || "", secrets: np.secret || "", knownFacts: np.note ? [np.note] : [], status: "alive", ring: ringFor(s, nb.location), notable: true };
    } else {
      const f = facBy(np.faction);
      const sk = skeleton({ name: np.name, faction: f ? f[0] : s.player.faction, role: roleHint(np.role), location: undefined, gender: np.gender || undefined, age: np.age ?? undefined, relation: np.relation }, { ...env(), _used: new Set(Object.values(s.people).map((x) => x.name)) });
      p = fromSkeleton(sk);
      Object.assign(p, { role: np.role || sk.role, location: np.location || s.player.location, relation: np.relation || "", apparentAttitude: np.apparentAttitude || "", trueAttitude: np.trueAttitude || "", agenda: np.agenda || "", secrets: np.secret || "", knownFacts: np.note ? [np.note] : [], personality: np.personality || "", appearance: np.appearance || "" });
      if (np.faction && !f) p.faction = np.faction;
      p.ring = np.ring || ringFor(s, p.location);
    }
    s.people[p.id] = p;
    return p;
  }

  // At most two intel items a turn, none about the people or place of the scene, none repeated (SPEC §8).
  // Trims t.intel in place so turn:after sees what was kept.
  function turnIntel(t) {
    const s = st();
    t.intel = trimTurnIntel(t.intel, { present: t.present, people: (t.people || []).map((p) => p.name), location: s.player.location, playerName: s.player.name, known: s.intel || [], cap: 2 });
    return t.intel;
  }
  function applyTurn(t, { action, kind, forcedElapsed }) {
    const from = st().time;
    store.mutate((s) => {
      const el = forcedElapsed || normElapsed(t.elapsed);
      s.time = addElapsed(s.time, el);
      if (t.location) s.player.location = t.location;
      for (const [k, v] of Object.entries(t.statChanges)) {
        const cur = s.player.stats[k] ?? 0; const nv = cur + v;
        s.player.stats[k] = k === "marks" || k === "debt" ? Math.max(0, Math.round(nv)) : Math.max(0, Math.min(100, Math.round(nv)));
      }
      for (const [k, v] of Object.entries(t.skillChanges)) if (k in s.player.skills) s.player.skills[k] = Math.max(0, Math.min(20, s.player.skills[k] + v));
      for (const np of t.people) upsertPerson(s, np);
      const present = [...new Set(t.present.map((n) => findPerson(s, n)?.id).filter(Boolean))];
      s.scene = { text: t.narration, choices: t.choices.map((c) => ({ label: c, action: c })), location: s.player.location, present };
      if (action && kind !== "skip") s.log.push({ t: from, kind: "player", text: action });
      if (kind === "skip") s.log.push({ t: from, kind: "system", text: `Time passes: ${action}` });
      s.log.push({ t: s.time, kind: "story", text: t.narration });
      if (s.log.length > 240) s.log.splice(0, s.log.length - 240);
      for (const f of t.facts) s.facts.push({ id: uid("f"), text: f, t: s.time, secret: false });
      if (t.journal) s.journal.push({ t: s.time, text: t.journal });
      s.meta.turns = (s.meta.turns || 0) + 1;
      if (t.death || s.player.stats.health <= 0) s.player.alive = false, s.meta.deathCause = t.death?.cause || "wounds";
    });
    for (const i of turnIntel(t)) intel.add({ ...i, asOf: st().time });
    return { from, to: st().time };
  }

  async function collectSections(payload) {
    const sections = [];
    const add = (title, text) => { if (title && text) sections.push({ title: String(title).slice(0, 80), text: String(text).slice(0, 6000) }); };
    ctx.addPromptSection = add;
    try { await hooks.emit("turn:before", { ...payload, state: st(), addPromptSection: add }); }
    finally { ctx.addPromptSection = noSection; }
    return sections;
  }
  const relevantIntel = () => { const s = st(); const loc = s.player.location; return [...new Set([...intel.query({ near: s.player.homeColony, limit: 6 }), ...intel.query({ near: loc, limit: 6 }), ...(s.intel || []).slice(-10)])].slice(-18); };

  async function afterTurn({ from, to, kind, action, reply }) {
    if (from !== to) await hooks.emit("time:advanced", { from, to, months: monthsCrossed(from, to), reason: kind });
    await hooks.emit("turn:after", { kind, action, reply, state: st() });
    if (!st().player.alive) await hooks.emit("character:died", { cause: st().meta.deathCause, player: st().player, state: st() });
  }

  async function guard(fn) {
    if (running) throw new StoryError("busy", "The storyteller is already writing.");
    running = true;
    try { return await fn(); } finally { running = false; }
  }

  return {
    get running() { return running; },
    partialNarration,
    // Create the game and the circle. The caller runs opening() next (when the storyteller is available).
    // opts.setup(state): adjust the fresh save before game:started (leader mode sets mode and state.leader);
    // opts.circle === false: no person-mode circle (leader mode seats a council instead).
    async startGame(player, opts = {}) {
      const g = newGame(player);
      store.replace(g);
      if (typeof opts.setup === "function") store.mutate((s) => opts.setup(s));
      if (opts.circle !== false) {
        const b = backgroundBy(player.background.id);
        const sks = circle({ ...player, background: { ...player.background, contacts: b?.contacts || [] } }, env());
        store.mutate((s) => { for (const sk of sks) s.people[sk.id] = fromSkeleton(sk); });
      }
      await hooks.emit("game:started", { state: st() });
      return st();
    },
    async opening({ onText } = {}) {
      return guard(async () => {
        const s = st();
        const sks = Object.values(s.people).filter((p) => p.ring === "circle");
        const sections = await collectSections({ kind: "opening", action: "" });
        const prompt = openingPrompt({ state: s, canon, skeletons: sks, sections });
        const { out } = await sampler.jsonChecked(prompt, { modelTier: s.settings.tier || "default", label: "Setting the scene", onText }, (o) => openingProblems(o, sks));
        if (!out || !out.opening || typeof out.opening.narration !== "string") throw new StoryError("malformed", "The opening came back garbled. Try again.");
        const op = normalizeTurn({ ...out.opening, elapsed: {} });
        const from = st().time;
        store.mutate((s2) => {
          const pl = out.player || {};
          const S = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
          s2.player.appearance = S(pl.appearance, 600); s2.player.personality = S(pl.personality, 600); s2.player.history = S(pl.history, 1500);
          for (const raw of Array.isArray(out.people) ? out.people : []) {
            const np = normalizePerson(raw); if (!np) continue;
            const p = (raw.key && s2.people[raw.key]) || findPerson(s2, np.name); if (!p || p.ring !== "circle") continue;
            Object.assign(p, { apparentAttitude: np.apparentAttitude, trueAttitude: np.trueAttitude, agenda: np.agenda, secrets: np.secret, personality: np.personality, appearance: np.appearance });
            if (np.note) p.knownFacts = [np.note];
          }
          const tm = /^(\d{1,2}):(\d{2})$/.exec(String(out.opening.time || "").trim());
          if (tm && +tm[1] < 24) s2.time = s2.time.slice(0, 11) + tm[1].padStart(2, "0") + ":" + tm[2] + "Z";
          if (op.location) s2.player.location = op.location;
          const present = [...new Set(op.present.map((n) => findPerson(s2, n)?.id).filter(Boolean))];
          s2.scene = { text: op.narration, choices: op.choices.map((c) => ({ label: c, action: c })), location: s2.player.location, present };
          s2.log.push({ t: s2.time, kind: "story", text: op.narration });
          for (const f of op.facts) s2.facts.push({ id: uid("f"), text: f, t: s2.time, secret: false });
          s2.journal.push({ t: s2.time, text: op.journal || `${fmtDate(s2.time)}: the story begins at ${s2.player.homeColony}.` });
          s2.meta.opened = true; s2.meta.turns = 1;
        });
        for (const i of turnIntel(op)) intel.add({ ...i, asOf: st().time });
        await afterTurn({ from, to: st().time, kind: "opening", action: "", reply: op });
        return st();
      });
    },
    async turn(action, { onText } = {}) {
      action = String(action || "").trim().slice(0, 1000);
      if (!action) throw new StoryError("empty", "Write what you do first.");
      return guard(async () => {
        const s = st();
        if (!s.player.alive) throw new StoryError("dead", "This character's story has ended.");
        const sections = await collectSections({ kind: "turn", action });
        const prompt = turnPrompt({ state: s, canon, action, sections, intel: relevantIntel() });
        const ctxCheck = { notables, places: canon.places };
        const { out } = await sampler.jsonChecked(prompt, { modelTier: s.settings.tier || "default", label: "The storyteller is writing", onText }, (o) => [...structureProblems(o), ...canonProblems(o, st(), ctxCheck)]);
        if (structureProblems(out, { minWords: 1 }).some((p) => /narration|JSON object/.test(p))) throw new StoryError("malformed", "The storyteller's reply came back garbled. Try again.");
        const t = normalizeTurn(out);
        const { from, to } = applyTurn(t, { action, kind: "turn" });
        await afterTurn({ from, to, kind: "turn", action, reply: t });
        await this.condense().catch((e) => console.info("condense skipped:", e.message));
        return t;
      });
    },
    // span: "week" | "month" | "season"
    async skip(span, intent = "", { onText } = {}) {
      const SPANS = { week: { days: 7, label: "a week" }, month: { days: 30, label: "a month" }, season: { days: 91, label: "a season (three months)" } };
      const sp = SPANS[span]; if (!sp) throw new StoryError("bad", "Unknown span.");
      return guard(async () => {
        const s = st();
        const to = addElapsed(s.time, { days: sp.days });
        const sections = await collectSections({ kind: "skip", action: intent, span });
        const prompt = turnPrompt({ state: s, canon, action: intent, sections, intel: relevantIntel(), mode: "skip", span: { ...sp, from: s.time, to } });
        const { out } = await sampler.jsonChecked(prompt, { modelTier: s.settings.tier || "default", label: `Skipping ahead ${sp.label}`, onText }, (o) => structureProblems(o));
        if (structureProblems(out, { minWords: 1 }).some((p) => /narration|JSON object/.test(p))) throw new StoryError("malformed", "The summary came back garbled. Try again.");
        const t = normalizeTurn(out);
        const r = applyTurn(t, { action: sp.label + (intent ? ` (${intent})` : ""), kind: "skip", forcedElapsed: { days: sp.days } });
        await afterTurn({ ...r, kind: "skip", action: intent, reply: t });
        await this.condense().catch((e) => console.info("condense skipped:", e.message));
        return t;
      });
    },
    // Memory: keep the last 8 turns in full; every 6 turns condense older ones (quick tier).
    async condense({ force = false } = {}) {
      const s = st(); if (!s || !sampler.available) return false;
      const storyIdx = s.log.map((e, i) => (e.kind === "story" ? i : -1)).filter((i) => i >= 0);
      if (storyIdx.length <= 8 || (!force && (s.meta.turns || 0) - (s.meta.lastCondense || 0) < 6)) return false;
      let cut = storyIdx[storyIdx.length - 8];
      while (cut > 0 && s.log[cut - 1].kind !== "story") cut--;
      const entries = s.log.slice(0, cut); if (!entries.length) return false;
      const oldFacts = s.facts.length > 60 ? s.facts.slice(0, 20) : [];
      const { out } = await sampler.jsonChecked(condensePrompt({ state: s, entries, oldFacts }), { modelTier: "quick", label: "Filing the chronicle" }, (o) => (o && typeof o.summary === "string" && o.summary.trim() ? [] : ['"summary" must be a non-empty string.']));
      if (!out || typeof out.summary !== "string") return false;
      store.mutate((s2) => {
        s2.chronicle.push({ from: entries[0].t, to: entries[entries.length - 1].t, text: out.summary.slice(0, 2000) });
        s2.log.splice(0, cut);
        if (oldFacts.length && Array.isArray(out.mergedFacts) && out.mergedFacts.length) {
          const merged = out.mergedFacts.filter((x) => typeof x === "string" && x.trim()).slice(0, 12).map((x) => ({ id: uid("f"), text: x.slice(0, 300), t: oldFacts[oldFacts.length - 1].t, secret: false }));
          s2.facts.splice(0, oldFacts.length, ...merged);
        }
        s2.meta.lastCondense = s2.meta.turns;
      });
      return true;
    },
  };
}
export function noSection() { console.warn("addPromptSection is only available inside a turn:before handler"); }
