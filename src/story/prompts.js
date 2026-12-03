// Storyteller prompts. Every call is memoryless and carries its own context (SPEC §7).
// Hidden fields (trueAttitude, agenda, secrets) go to the storyteller as background only,
// with an explicit instruction never to state them; the UI never shows them.
import { fmtDate, fmtTime, partOfDay, sol } from "../core/dates.js";
import { nextWindow, nextSilence, inSilence } from "../rules/calendar.js";
import { settlementBy } from "../rules/places.js";

export const TURN_FORMAT = `{"narration": "prose, second person, present tense, 120-350 words",
 "elapsed": {"hours": 3},
 "location": "where the player is now (a settlement name, optionally with a spot: 'Corvane Arcadia, crawler yard 3')",
 "present": ["names of people in the scene, excluding the player"],
 "choices": ["3-4 short suggested actions in the player's voice"],
 "statChanges": {"marks": -20, "wellbeing": -5},
 "skillChanges": {"Martial": 1},
 "people": [{"name": "...", "new": true, "role": "...", "faction": "...", "relation": "to the player", "location": "...",
             "apparentAttitude": "how they seem toward the player, one or two words", "trueAttitude": "hidden", "agenda": "hidden", "secret": "hidden or empty", "note": "what the player has just learned about them"}],
 "facts": ["new established facts, short"],
 "intel": [{"about": "the thing itself, named the same way every time (e.g. 'Frontier Lines convoy')", "kind": "convoy|roadTrain|crawlerFleet|fleet|garrison|band|storm|incident|station|tanker|ship|colony|person|news|rumour", "text": "...", "source": "seen|told|rumour|news|report|undercurrent", "reliability": 0.7, "where": "place it concerns"}],
 "journal": "one line for the player's journal, or empty",
 "death": null}`;

export function narrationRules() {
  return `YOU ARE THE STORYTELLER of a Mars story game set in the 2110s. One player plays one character. You narrate their life.

VOICE
- Second person, present tense. Grounded, sensory and specific: cold, thin air, dust, recycled water, the hum of scrubbers. Air is money. Blades matter. No purple prose, no lectures, no summaries of canon.
- 120-350 words of narration per turn. End at a moment where the player can act. Never decide the character's feelings, words or big choices for them beyond the action they took.

FOG OF WAR (strict)
- Narrate only what the character perceives: what they see, hear, are told, overhear as rumour, or read in the news. Nothing from rooms they are not in.
- Fields marked HIDDEN (true attitudes, agendas, secrets) are for you only. Never state them. Show them only through behaviour the character could notice, and let the character misread people.
- Never mention game numbers (standing, renown, skills, colony stats, sentiment). Show consequences in the fiction.
- People the character does not know appear as strangers until introduced. Canon notables are known by reputation (public figures) or rumour (dustrider leaders); they appear in person only where they plausibly are.
- News from Earth arrives late and filtered. During the Silence nothing comes from Earth at all.

RULES OF THE WORLD (must hold)
- The Air Rule: nobody sane attacks a colony's shared life support; breaking it turns every power against you.
- Firearms are rare and remarkable; fights use blades, fists, tools, doors and seals. A shot fired in a colony is a major event.
- Honour: elite duels are declared before witnesses with terms; workers settle things more roughly. Saints refuse duels.
- Travel takes time: rovers and road trains take days between settlements; tiltrotors and thrummers take hours; hoppers are fast but very costly. Phobos is reached by launch from a launch field.
- Spacecraft fit the SPACECRAFT classes and doctrine in the canon digest; name only ships the character could know of. Near Phobos or Luna nobody shatters ships: fights cripple drives and radiators and end in boarding actions, and boarding fights are blade fights. Nobody lights a fusion torch in low orbit or near the surface: landers and dropships aerobrake and land on chemical rockets.
- The player's own words about their past, job or complication are true for the story; fit them into canon. If something contradicts canon, keep its spirit and bend the details quietly.
- Outcomes follow the character's skills (0-20: 5 is an ordinary worker, 10 skilled, 15 expert, 20 among the best on Mars), traits, gear and circumstances. Failure is allowed and should be interesting. Actions have costs.

CHANGES (keep them small and earned)
- statChanges per turn: health -40..+30, wellbeing -20..+20, standing -8..+8, renown -5..+5; marks and debt by realistic amounts (a shift's wage is about 5-15 marks; a meal or a day's air ration costs 1-3 marks). Use {} when nothing changes.
- skillChanges: at most +1 to one skill, only after real practice or a hard test. Usually {}.
- people: list anyone who matters in this scene and is new, or whose relation or attitude to the player changed. Mark new people "new": true and give them a name that fits their culture and does not repeat an existing name.
- facts: concrete things now true in the story ("Owes Rosa Fischer 40 marks for the regulator"). Things about the scene itself (this place, its mood, the people here) are facts.
- intel is rare: only news of things BEYOND the current scene that the character has just learned for the first time, or that has changed (a convoy's position, a raid, a garrison on the move, a storm coming). Usually []. At most 2 items. Never intel about people in the scene (they go in "people") or about the place the character is in (that goes in "facts"). Do not repeat intel the player already has (listed above) unless it changed; then use the same "about" so it updates. Give each item a "kind".
- elapsed: the time this turn takes, realistic for the action.
- death: {"cause": "..."} only if the character dies; otherwise null.

Return ONLY one JSON object, no prose around it. Paragraph breaks in text are a normal JSON newline escape; never write a doubled backslash or put a backslash before a name. Format:
${TURN_FORMAT}`;
}

const line = (k, v) => (v || v === 0 ? `${k}: ${v}\n` : "");
export function playerSheet(state) {
  const p = state.player; const s = p.stats;
  const w = nextWindow(state.time), sil = nextSilence(state.time);
  return `THE PLAYER CHARACTER
${line("Name", p.name)}${line("Age", p.age)}${line("Gender", p.gender)}${line("Born", p.born + (p.born === "Mars" ? " (Dustborn)" : ""))}${line("Home colony", p.homeColony)}${line("Faction", p.faction)}${line("Background", p.background.label + (p.background.text ? ": " + p.background.text : ""))}${line("Background note", p.background.note)}${line("Job", p.job.label + (p.job.text ? ": " + p.job.text : ""))}${line("Traits", p.traits.join(", ") + (p.traitNote ? ` (player's note: ${p.traitNote})` : ""))}${line("Complication", p.complication.label + (p.complication.text ? ": " + p.complication.text : ""))}${line("Appearance", p.appearance)}${line("Personality", p.personality)}${line("History", p.history)}Skills (0-20): ${Object.entries(p.skills).map(([k, v]) => `${k} ${v}`).join(", ")}; blade ${p.blade} (${p.bladeStyle})
Marks ${s.marks}, debt ${s.debt}; health ${s.health}/100, wellbeing ${s.wellbeing}/100, standing in the colony ${s.standing}/100, renown across Mars ${s.renown}/100
Now: ${fmtDate(state.time)}, ${fmtTime(state.time)} (${partOfDay(state.time)}), sol ${sol(state.time)} since the First Convoys. Location: ${p.location}.
Calendar (public knowledge): ${inSilence(state.time) ? "THE SILENCE is on now: no contact with Earth." : `next transfer window ${w ? w.opens + " to " + w.closes : "unknown"}; next Silence ${sil ? sil.starts : "unknown"}.`}
`;
}

function personLine(q, withHidden) {
  const bits = [`${q.name}`, q.age ? `${q.age}` : "", q.gender, q.born ? `${q.born}-born` : "", q.role, q.faction, q.location ? `at ${q.location}` : "", q.relation ? `relation: ${q.relation}` : "", q.apparentAttitude ? `seems ${q.apparentAttitude}` : "", q.status && q.status !== "alive" ? q.status.toUpperCase() : ""].filter(Boolean).join("; ");
  let out = "- " + bits;
  if (q.traits?.length) out += ` | traits ${q.traits.join(", ")}`;
  if (q.personality) out += ` | ${q.personality}`;
  if (q.knownFacts?.length) out += ` | player knows: ${q.knownFacts.slice(-4).join(" / ")}`;
  if (withHidden && (q.trueAttitude || q.agenda || q.secrets)) out += ` | HIDDEN: really ${q.trueAttitude || "?"}; agenda: ${q.agenda || "?"}${q.secrets ? "; secret: " + q.secrets : ""}`;
  return out;
}
export function circleSection(state) {
  const people = Object.values(state.people || {});
  const present = new Set(state.scene?.present || []);
  const circle = people.filter((q) => q.ring === "circle" || present.has(q.id));
  const others = people.filter((q) => !(q.ring === "circle" || present.has(q.id)));
  let s = "THE CIRCLE AND PEOPLE IN THE SCENE (HIDDEN parts are for you only)\n" + (circle.map((q) => (present.has(q.id) ? "[present] " : "") + personLine(q, true).slice(2)).map((x) => "- " + x).join("\n") || "- none yet");
  if (others.length) s += "\n\nOTHER PEOPLE THE PLAYER HAS MET\n" + others.slice(-25).map((q) => personLine(q, true)).join("\n");
  return s + "\n";
}
export function notablesSection(notables) {
  return "CANON NOTABLES (real people of the setting; known to the player only by reputation or rumour unless met)\n" +
    notables.map((n) => `- ${n.name} (${n.age ?? "?"}), ${n.role}, ${n.faction}, at ${n.location} [${n.known === "public" ? "public figure" : "known by rumour"}]. ${n.notes || ""}`).join("\n") + "\n";
}
export function homeSection(state, places) {
  const home = places.find((p) => p.name === state.player.homeColony);
  const here = places.find((p) => p.name !== home?.name && String(state.player.location).includes(p.name));
  const fmt = (p) => `${p.name}: ${Object.entries(p.public).filter(([k]) => k !== "Type").map(([k, v]) => `${k}: ${v}`).join("; ")}`;
  return "PLACES\n" + [home, here].filter(Boolean).map(fmt).join("\n") + "\n";
}
export const factsSection = (state, n = 30) => "ESTABLISHED FACTS (most recent last)\n" + ((state.facts || []).slice(-n).map((f) => "- " + f.text).join("\n") || "- none yet") + "\n";
export const chronicleSection = (state) => "CHRONICLE (earlier events, condensed)\n" + ((state.chronicle || []).map((c) => `- ${c.from.slice(0, 10)} to ${c.to.slice(0, 10)}: ${c.text}`).join("\n") || "- the story has just begun") + "\n";
export function logSection(state, turns = 8) {
  const log = state.log || [];
  const idx = []; for (let i = log.length - 1; i >= 0 && idx.length < turns; i--) if (log[i].kind === "story") idx.push(i);
  const from = idx.length ? Math.max(0, idx[idx.length - 1] - 1) : 0;
  return "RECENT TURNS\n" + log.slice(from).map((e) => (e.kind === "player" ? `PLAYER: ${e.text}` : e.kind === "system" ? `(${e.text})` : `STORY: ${e.text}`)).join("\n\n") + "\n";
}
export function intelSection(items) {
  return "WHAT THE PLAYER HAS HEARD OR SEEN OF THE WIDER WORLD (their intel; may be wrong; already known, do not send again unless it changed)\n" + (items.map((i) => `- [${i.source}, ${i.asOf?.slice(0, 10)}, reliability ${i.reliability}] ${i.about}${i.kind && i.kind !== "note" ? ` (${i.kind})` : ""}: ${i.text}`).join("\n") || "- nothing yet") + "\n";
}
export function extraSections(sections) {
  return sections.map((s) => `${String(s.title).toUpperCase()}\n${s.text}\n`).join("\n");
}

export function turnPrompt({ state, canon, action, sections = [], intel = [], mode = "turn", span = null }) {
  const parts = [
    narrationRules(),
    "CANON DIGEST\n" + canon.digest + "\n",
    playerSheet(state),
    circleSection(state),
    factsSection(state),
    chronicleSection(state),
    logSection(state),
    intelSection(intel),
    homeSection(state, canon.places),
    notablesSection(canon.people),
    extraSections(sections),
  ];
  if (mode === "skip") {
    parts.push(`TIME SKIP\nThe player skips ahead ${span.label} (from ${fmtDate(span.from)} to ${fmtDate(span.to)}). Their intent for this stretch: ${action || "get on with work and life"}.
Write "narration" as a summary of that stretch in second person (what routine looked like, what changed, one or two moments that stood out), 150-350 words, then end in a concrete new scene at the end of the stretch with choices. Set "elapsed" to {"days": ${span.days}}. Include routine wages, store charges and debt payments for the period in statChanges. Do not resolve the player's complication off-screen.`);
  } else {
    parts.push(`THE PLAYER'S ACTION\n${action}\n\nResolve this action now. Return only the JSON object.`);
  }
  return parts.filter(Boolean).join("\n");
}

// ---------- opening ----------
export function openingPrompt({ state, canon, skeletons, sections = [] }) {
  const p = state.player; const home = settlementBy(p.homeColony);
  return `${narrationRules()}

CANON DIGEST
${canon.digest}

${playerSheet(state)}
${homeSection(state, canon.places)}
${notablesSection(canon.people)}
THE PLAYER'S CIRCLE (skeletons fixed by the rules: keep each name, gender, age, born, faction, role and location; write the rest)
${JSON.stringify(skeletons.map((s) => ({ key: s.id, name: s.name, gender: s.gender, age: s.age, born: s.born, faction: s.faction, role: s.role, location: s.location, relation_to_player: s.relation, traits: s.traits })), null, 1)}
${extraSections(sections)}
TASK
This is the opening of the story, on ${fmtDate(state.time)} at ${home ? home.name : p.homeColony}. Do two things:
1. Bring the circle to life: for each skeleton write what the player knows of them (note), how they seem toward the player (apparentAttitude) and, HIDDEN, how they really feel (trueAttitude), what they want (agenda) and a secret (may be empty). Their ties to the player must agree with the background, job and complication. Hooks to canon notables must respect where those notables are.
2. Write the player's appearance, personality and a short history consistent with everything above (fit any custom text into canon), then the opening scene: an ordinary working moment in which the complication starts to bite. Introduce 2-4 of the circle on stage. 150-350 words, second person, present tense, ending at a choice.

Return ONLY this JSON:
{"player": {"appearance": "1-2 sentences", "personality": "1-2 sentences", "history": "2-4 sentences"},
 "people": [{"key": "skeleton key", "name": "same name", "personality": "1 sentence", "appearance": "1 sentence", "note": "what the player knows of them, 1-2 sentences", "apparentAttitude": "one or two words", "trueAttitude": "hidden", "agenda": "hidden, 1 sentence", "secret": "hidden, 1 sentence or empty"}],
 "opening": {"narration": "...", "time": "HH:MM the scene starts", "location": "...", "present": ["names"], "choices": ["3-4 short actions in the player's voice"], "facts": ["..."], "intel": [], "journal": "one line"}}`;
}
export function openingProblems(o, skeletons) {
  const p = [];
  if (!o || typeof o !== "object") return ["Reply must be one JSON object."];
  if (!o.opening || typeof o.opening !== "object") p.push('Missing "opening" object.');
  else {
    if (typeof o.opening.narration !== "string" || o.opening.narration.trim().split(/\s+/).length < 60) p.push('"opening.narration" must be 150-350 words.');
    if (!Array.isArray(o.opening.choices) || o.opening.choices.length < 2) p.push('"opening.choices" must list 3-4 actions.');
  }
  if (!Array.isArray(o.people)) p.push('"people" must be an array with one entry per skeleton.');
  else for (const s of skeletons) if (!o.people.find((x) => x && (x.key === s.id || x.name === s.name))) p.push(`Missing person ${s.name} (key ${s.id}).`);
  return p;
}

// ---------- memory condensing (quick tier) ----------
export function condensePrompt({ state, entries, oldFacts }) {
  return `You keep the memory of a Mars story game. Condense the turns below into a short chronicle entry: 60-140 words, past tense, third person about ${state.player.name}, keeping names, debts, promises, injuries, enemies made and anything that should matter later. Drop scenery.
${oldFacts?.length ? `\nAlso merge these older established facts into at most ${Math.max(4, Math.ceil(oldFacts.length / 3))} short lines, keeping every fact that still matters:\n${oldFacts.map((f) => "- " + f.text).join("\n")}\n` : ""}
TURNS
${entries.map((e) => (e.kind === "player" ? `PLAYER: ${e.text}` : e.kind === "system" ? `(${e.text})` : `STORY: ${e.text}`)).join("\n\n")}

Return ONLY JSON: {"summary": "...", "mergedFacts": [${oldFacts?.length ? '"..."' : ""}]}`;
}
