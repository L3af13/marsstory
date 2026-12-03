// Storyteller prompts for Phase 4: the bridging scene after a death, and prompt sections
// for forged people and the lineage. Hidden fields go to the storyteller as background only.
import { fmtDate } from "../core/dates.js";
import { narrationRules, playerSheet, circleSection, factsSection, chronicleSection, logSection, notablesSection, homeSection, extraSections } from "../story/prompts.js";

// The voice, fog and world rules without the per-turn CHANGES/format block (the bridging call has its own format).
export const voiceRules = () => { const r = narrationRules(); const i = r.indexOf("\nCHANGES"); return i > 0 ? r.slice(0, i) : r; };

export const BRIDGE_MARK = "THE BRIDGING SCENE";
export function bridgingPrompt({ state, temp, canon, dead, brief, klass, inheritance, sections = [] }) {
  return `${voiceRules()}

CANON DIGEST
${canon.digest}

THE LATE CHARACTER (the player's previous character, now dead)
Name: ${dead.name}; ${dead.age}; ${dead.gender}; ${dead.born}-born; ${dead.faction}; ${dead.job?.label || ""} at ${dead.homeColony}.
Died: ${fmtDate(state.time)} at ${dead.location}. Cause: ${brief.cause}.
History: ${dead.history || "(none written)"}
What they did (their journal): ${brief.deeds.join(" / ") || "little written down"}

THE HEIR, NOW THE PLAYER CHARACTER (numbers fixed by the rules; do not change them)
Relationship to the dead: ${klass} (${dead.name} is the heir's ${temp.player.lineage.predecessor.relation.replace(/^late /, "")}).
${playerSheet(temp)}
INHERITANCE (decided by the rules; show it in the fiction, never as numbers on a sheet)
${inheritance.lines.map((l) => "- " + l).join("\n")}

${circleSection(temp)}
${factsSection(state)}
${chronicleSection(state)}
${logSection(state, 3)}
${homeSection(temp, canon.places)}
${notablesSection(canon.people)}
${extraSections(sections)}
${BRIDGE_MARK}
${dead.name} is dead. The story now follows ${temp.player.name}. Write the scene that bridges the two lives:
- the funeral or its local equivalent (follow the customs of the dead's faction and colony; Saints have their own rites), who comes and who stays away;
- the reckoning of what passes to the heir: debts, any possessions (tools, a blade, a bunk, a contract, a ledger), obligations and oaths;
- who now holds a grudge against the heir or the family, and who offers help (and may want something for it);
- end at a concrete moment where ${temp.player.name} can act.
Narrate in second person, present tense, addressed to ${temp.player.name}, 150-350 words. Time passes: set "elapsed" to the days or weeks the mourning and settling take (at most 3 months).
Relations in the circle above are already given as they stand to the heir. Return an entry in "people" for every living person in the circle, with their relation and apparent attitude toward the heir now. Keep exact names. New people only if the scene needs them.
The heir knows their own family and anyone they share a crew with; they do not inherit the dead's private knowledge of others.

Return ONLY this JSON:
{"narration": "...", "elapsed": {"days": 6}, "location": "...", "present": ["names"], "choices": ["3-4 short actions in the heir's voice"],
 "heir": {"appearance": "1-2 sentences", "personality": "1-2 sentences", "history": "2-4 sentences: who the heir was before this", "complication": "1 sentence: the burden they start with"},
 "possessions": ["what passes to the heir, short items"],
 "grudges": [{"name": "exact name", "why": "short"}],
 "people": [{"name": "exact name", "relation": "to the heir", "apparentAttitude": "one or two words", "trueAttitude": "hidden", "agenda": "hidden", "secret": "hidden or empty", "note": "what the heir knows of them now", "ring": "circle|colony|mars|earth", "status": "alive|dead|gone"}],
 "facts": ["new established facts, short"],
 "journal": "one line for the journal"}`;
}

export function bridgingProblems(o, temp) {
  const p = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  if (typeof o.narration !== "string" || o.narration.trim().split(/\s+/).length < 60) p.push('"narration" must be 150-350 words.');
  if (!Array.isArray(o.choices) || o.choices.filter((c) => typeof c === "string" && c.trim()).length < 2) p.push('"choices" must list 3-4 actions.');
  if (!o.heir || typeof o.heir !== "object") p.push('Missing "heir" object.');
  if (!Array.isArray(o.people)) p.push('"people" must be an array.');
  else {
    const circle = Object.values(temp.people).filter((q) => q.ring === "circle" && (!q.status || q.status === "alive"));
    const named = new Set(o.people.map((x) => x && x.name));
    const missing = circle.filter((q) => !named.has(q.name)).map((q) => q.name);
    if (missing.length) p.push(`"people" is missing circle members: ${missing.join(", ")}.`);
  }
  if (o.grudges != null && !Array.isArray(o.grudges)) p.push('"grudges" must be an array.');
  return p;
}

// turn:before section: forged people the storyteller may introduce.
export function forgedSection(state, limit = 8) {
  const list = Object.values(state.people || {}).filter((q) => q.forged && !q.introduced && (!q.status || q.status === "alive")).slice(-limit);
  if (!list.length) return "";
  return "These people were added to the world by the player through the Forge. Bring one in when it fits the story naturally; never force it, never all at once. Keep their names and details exactly. HIDDEN parts are for you only.\n" +
    list.map((q) => {
      const f = q.forge || {};
      const bits = [q.name, q.age, q.gender, q.born ? q.born + "-born" : "", q.role, q.faction, q.location ? "at " + q.location : "", q.relation ? "relation: " + q.relation : "", "ring: " + q.ring].filter(Boolean).join("; ");
      return `- ${bits} | ${[q.personality, f.reputation && "reputation: " + f.reputation, f.backstory && "backstory: " + f.backstory].filter(Boolean).join(" | ")}${f.goal || f.secret ? ` | HIDDEN: goal: ${f.goal || "?"}${f.secret ? "; secret: " + f.secret : ""}` : ""}`;
    }).join("\n");
}

export function lineageSection(state) {
  const lin = state.meta?.lineage || [];
  const p = state.player;
  if (!lin.length || !p.lineage) return "";
  return `${p.name} is generation ${p.lineage.generation} of this story. Earlier lives: ${lin.map((l) => `${l.name} (generation ${l.generation}, died ${String(l.to).slice(0, 10)}: ${l.cause})`).join("; ")}. ${p.name}'s ${p.lineage.predecessor.relation} was ${p.lineage.predecessor.name}. Debts, oaths and grudges of the dead may still come due.`;
}
