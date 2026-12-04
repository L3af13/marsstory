// Leader mode, stage L4: prompt sections and the fall's bridging call. Pure.
// The storyteller sees hidden state only as background marked HIDDEN (as every other prompt does); nothing here
// asks it to tell the player a hidden number.
import { COLONIES } from "../data.js";
import { voiceRules } from "../../life/prompts.js";
import { playerSheet, circleSection, factsSection, chronicleSection, logSection, notablesSection, homeSection, extraSections } from "../../story/prompts.js";
import { fmtDate } from "../../core/dates.js";
import { currentHolder, officeKind, KIND_WORD, END_WORD, REMOVAL_HOWS, REMOVAL } from "./rules.js";
import { councilList } from "../state.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

/** Person mode, turn:before: the optional "office" reply field. "" when the player isn't in a colony that can be led. */
export function officeSection(state) {
  const p = state.player; const colony = p.homeColony;
  if (!COLONIES[colony] || !p.alive) return "";
  const h = currentHolder(state, colony);
  const info = COLONIES[colony];
  return `Who leads ${colony} now (public knowledge): ${h.name || "no one named"}${h.title ? ", " + h.title : ""}. ${colony} answers to ${info.backer.name}.
Optional reply field "office": ONLY when this turn's events genuinely put ${p.name} in charge of ${colony} itself: elected by its assembly or council, appointed by its backer, seizing it in a coup, succeeding a leader who died or stepped down, or founding its government anew. Never for a lesser post (foreman, deputy, councillor, champion), never as a promise or a rumour, never for another colony. When it happens, add:
"office": {"colony": "${colony}", "title": "the office's title", "how": "election|appointment|coup|succession|founding", "event": "one sentence: what just happened", "previous": {"name": "who held it", "fate": "ousted|stepped down|dead|alive"}}
The game then moves the story to the scale of the colony (council, orders, the month's reckoning); do not run the colony in this reply.`;
}

/** Leader mode, leader:resolve:before: the optional "removal" field and the danger the rules see. */
export function removalSection(state) {
  const L = state.leader; const lg = L.legitimacy; const c = O(L.crisis);
  const kind = officeKind(L);
  const danger = lg.people < REMOVAL.storyLine || lg.backer < REMOVAL.storyLine;
  return `How this office ends (game rules): ${KIND_WORD[kind]} holds the office (${kind}). Legitimacy with the people ${lg.people}, with the backer ${lg.backer}.${c.people || c.backer ? ` Crisis months so far: people ${c.people || 0}, backer ${c.backer || 0} (removal after ${REMOVAL.months}${L.backer.earth ? `, or ${REMOVAL.earthMonths} for an Earth backer's recall` : ""}).` : ""}
${danger ? `Optional reply field "removal": only if THIS month's events, as you resolve them, actually remove the leader from office (not a threat, not a plot still brewing): {"removal": {"how": "${REMOVAL_HOWS.join("|")}", "by": "exact name of who did it, or empty", "why": "one sentence"}}. An assassination attempt here is one the leader survives but cannot stay after. The game writes the fall next; do not narrate the aftermath.` : "The leader is secure enough that no removal can happen this month: do not add a \"removal\" field."}`;
}

/** Leader mode, the Phase 4 bridging call (turn:before kind "succession"): what happens to the title. */
export function titleSection(state, { heirName, decision, successor }) {
  const L = state.leader;
  return decision.passes
    ? `${state.player.name} held ${L.colony} as ${L.title}. The TITLE PASSES to ${heirName}: ${decision.reason} Show the office being taken up in the scene (an oath, a seal, ${KIND_WORD[decision.kind]}'s word arriving or given), and the council watching the new leader. ${heirName} is now ${L.title}.`
    : `${state.player.name} held ${L.colony} as ${L.title}. The title does NOT pass to ${heirName}: ${decision.reason} ${successor.name} takes the office as ${successor.title} (${successor.how}). ${heirName} inherits the name, the debts and the grudges, but not the office: a private citizen now, a figure people watch. Show ${successor.name} taking the office, and the heir's place without it.`;
}

export const FALL_MARK = "THE FALL FROM OFFICE";
/** The one bridging call when a leader is removed. */
export function fallPrompt({ state, canon, removal, sections = [] }) {
  const L = state.leader, p = state.player, succ = removal.successor;
  const council = councilList(state).map(({ title, person: q }) => `- ${q.name}, ${title}`).join("\n");
  const end = END_WORD[removal.how] || "removed";
  return `${voiceRules()}

CANON DIGEST
${canon.digest}

${playerSheet(state)}
THE OFFICE THEY ARE LOSING
${p.name} has been ${L.title} of ${L.colony} since ${L.since}, answering to ${L.backer.name}. Months in office: ${L.turns}.
How it ends (decided by the game; write it, do not change it): ${removal.how} (${end}). ${removal.why}${removal.by ? ` Who did it: ${removal.by}.` : ""}
Who takes the office: ${succ.name}, as ${succ.title} (${succ.how}).
The council as it stood:
${council || "- (none)"}
Recent months: ${A(L.history).slice(-3).map((h) => `${h.month}: ${S(h.chronicle, 300)}`).join(" / ") || "the first month"}

${circleSection(state)}
${factsSection(state)}
${chronicleSection(state)}
${logSection(state, 3)}
${homeSection(state, canon.places)}
${notablesSection(canon.people)}
${extraSections(sections)}
${FALL_MARK}
Write the scene of ${p.name}'s fall and the first hours after it, on ${fmtDate(state.time)}:
- the ${removal.how === "recall" ? "recall: the backer's order arriving, read out, the seals taken" : removal.how === "vote" ? "vote: the count, who voted against, the room afterwards" : removal.how === "coup" ? "coup: the guards, the doors, who stood aside" : removal.how === "challenge" ? "challenge: the duel before witnesses (blades, first blood or yield; no guns), and the loss" : "attempt on their life: they survive it, and the colony makes it clear they cannot stay"};
- ${succ.name} taking the office;
- who stands by ${p.name} now, who turns away, who will want revenge (enemies and allies are remembered);
- whether ${p.name} must leave ${L.colony} (exile to another settlement) or stays as a private citizen; a coup or a lost challenge often means exile, a recall or a vote rarely does;
- end at a concrete moment where ${p.name}, a private citizen with no council and no ledgers, can act.
Narrate in second person, present tense, addressed to ${p.name}, 150-350 words. The player never sees hidden numbers; nothing here changes them.
Return an entry in "people" for every council member and anyone in the circle whose stance changed. Keep exact names.

Return ONLY this JSON:
{"narration": "...", "elapsed": {"days": 3}, "location": "where ${p.name} is at the end", "present": ["names"], "choices": ["3-4 short actions in ${p.name}'s voice"],
 "exiled": "the settlement they must go to, or empty",
 "people": [{"name": "exact name", "relation": "to ${p.name} now", "apparentAttitude": "one or two words", "trueAttitude": "hidden", "agenda": "hidden", "secret": "hidden or empty", "note": "what ${p.name} knows of them now"}],
 "facts": ["new established facts, short"],
 "journal": "one line for the journal"}`;
}
export function fallProblems(o) {
  const p = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  if (typeof o.narration !== "string" || o.narration.trim().split(/\s+/).length < 60) p.push('"narration" must be 150-350 words.');
  if (!Array.isArray(o.choices) || o.choices.filter((c) => typeof c === "string" && c.trim()).length < 2) p.push('"choices" must list 3-4 actions.');
  if (o.people != null && !Array.isArray(o.people)) p.push('"people" must be an array.');
  return p;
}
/** Clean the fall reply for applyFall. */
export function normalizeFall(o) {
  const x = O(o); const el = O(x.elapsed);
  const days = Number(el.days) || (Number(el.weeks) || 0) * 7 || (Number(el.hours) ? 1 : 0) || 3;
  return { narration: S(x.narration, 6000), elapsedDays: Math.max(1, Math.min(30, Math.round(days))), location: S(x.location, 120), present: A(x.present).map((n) => S(n, 80)).filter(Boolean).slice(0, 8),
    choices: A(x.choices).map((c) => S(typeof c === "object" && c ? c.label || c.action : c, 140)).filter(Boolean).slice(0, 4),
    exiled: typeof x.exiled === "string" ? S(x.exiled, 80) : "", people: A(x.people).slice(0, 12), facts: A(x.facts).map((f) => S(f, 240)).filter(Boolean).slice(0, 5), journal: S(x.journal, 240) };
}
