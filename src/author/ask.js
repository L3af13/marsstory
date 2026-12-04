// Ask: out-of-character questions about what the character knows (SPEC §15).
// The prompt is built ONLY from what the character could know: their own sheet (the numbers the
// Character tab shows), journal, chronicle, recent story log, people as they appear (visiblePerson),
// intel with source and age, where and when they are, and common knowledge (canon digest, public place
// data, public figures). NEVER state.world, state.facts, hidden person fields or nudges.
// Pure functions (no DOM, no capabilities).
import { fmtDate, fmtTime } from "../core/dates.js";
import { nextWindow, nextSilence, inSilence } from "../rules/calendar.js";
import { visiblePerson } from "../ui/people.js";
import { leaderKnowledge } from "../leader/knowledge.js";

export const ASK_MAX_LEN = 300;
export const ASKS_KEPT = 30;
export const ASK_MARK = "YOU ANSWER OUT-OF-CHARACTER QUESTIONS";

const S = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const one = (v, n) => S(v, n).replace(/\s+/g, " ");
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

export function ageLabel(asOf, now) {
  const d = Math.round((Date.parse(String(now).slice(0, 10)) - Date.parse(String(asOf).slice(0, 10))) / 864e5);
  if (!Number.isFinite(d)) return "date unknown";
  if (d <= 0) return "today";
  if (d === 1) return "1 day old";
  if (d < 60) return `${d} days old`;
  return `${Math.round(d / 30)} months old`;
}
const SOURCE_WORDS = { seen: "you saw it", told: "you were told", rumour: "rumour", news: "news", report: "a report", undercurrent: "Undercurrent chatter" };

function sheet(state) {
  const p = state.player, s = p.stats || {};
  const lab = (x) => (x ? x.label + (x.id === "custom" && x.text ? ": " + x.text : "") : "");
  const w = nextWindow(state.time), sil = nextSilence(state.time);
  return [
    `Name: ${p.name}; ${p.age}; ${p.gender}; ${p.born}-born; home colony ${p.homeColony}; faction ${p.faction}`,
    `Background: ${lab(p.background)}. Job: ${lab(p.job)}. Traits: ${A(p.traits).join(", ")}. Complication: ${lab(p.complication)}.`,
    p.appearance ? `Looks: ${p.appearance}` : "", p.personality ? `Manner: ${p.personality}` : "", p.history ? `History: ${p.history}` : "",
    Array.isArray(p.possessions) && p.possessions.length ? `Possessions: ${p.possessions.map(String).join(", ")}` : "",
    `Skills (0-20): ${Object.entries(p.skills || {}).map(([k, v]) => `${k} ${v}`).join(", ")}; blade ${p.blade} (${p.bladeStyle})`,
    `Marks ${s.marks}, debt ${s.debt}; health ${s.health}/100, wellbeing ${s.wellbeing}/100, standing in the colony ${s.standing}/100, renown across Mars ${s.renown}/100`,
    `Now: ${fmtDate(state.time)}, ${fmtTime(state.time)}. Where: ${p.location}.`,
    `Calendar (public): ${inSilence(state.time) ? "the Silence is on now: no contact with Earth." : `next transfer window ${w ? w.opens + " to " + w.closes : "unknown"}; next Silence ${sil ? sil.starts : "unknown"}.`}`,
  ].filter(Boolean).join("\n");
}
function peopleLines(state) {
  const all = Object.values(state.people || {}).map(visiblePerson).filter((q) => q.met !== false || !q.forged);
  return all.slice(-40).map((q) => `- ${[q.name, q.age ? String(q.age) : "", q.role, q.faction, q.location ? "at " + q.location : "", q.relation ? "relation: " + q.relation : "", q.apparentAttitude ? "seems " + q.apparentAttitude : "", q.status && q.status !== "alive" ? q.status.toUpperCase() : ""].filter(Boolean).join("; ")}${q.knownFacts.length ? ` | you know: ${q.knownFacts.slice(-5).join(" / ")}` : ""}`).join("\n") || "- nobody yet";
}
function intelLines(state) {
  return A(state.intel).slice(-30).map((i) => `- ${i.about}${i.kind && i.kind !== "note" ? ` (${i.kind})` : ""}: ${i.text} [${SOURCE_WORDS[i.source] || i.source || "heard"}, ${ageLabel(i.asOf, state.time)}${i.where ? ", about " + i.where : ""}${Number(i.reliability) < 0.5 ? ", shaky" : ""}]`).join("\n") || "- nothing yet";
}
function logLines(state, turns = 6) {
  const log = A(state.log); const idx = [];
  for (let i = log.length - 1; i >= 0 && idx.length < turns; i--) if (log[i].kind === "story") idx.push(i);
  const from = idx.length ? Math.max(0, idx[idx.length - 1] - 1) : 0;
  return log.slice(from).map((e) => (e.kind === "player" ? `YOU DID: ${e.text}` : e.kind === "system" ? `(${e.text})` : `SCENE (${String(e.t).slice(0, 10)}): ${e.text}`)).join("\n\n") || "(nothing yet)";
}
function placesLines(state, canon) {
  const home = (canon.places || []).find((p) => p.name === state.player.homeColony);
  const here = (canon.places || []).find((p) => p.name !== home?.name && String(state.player.location).includes(p.name));
  return [home, here].filter(Boolean).map((p) => `${p.name}: ${Object.entries(O(p.public)).map(([k, v]) => `${k}: ${v}`).join("; ")}`).join("\n");
}
function publicFigures(canon) {
  return (canon.people || []).filter((n) => n.known === "public").map((n) => `- ${n.name}, ${n.role}, ${n.faction}, based at ${n.location}`).join("\n");
}

/** The ask prompt. Reads only character-known parts of state (see the header). */
export function askPrompt({ state, canon, question }) {
  const prior = A(state.asks).slice(-3).map((a) => `Q: ${a.q}\nA: ${a.answer}`).join("\n");
  return `${ASK_MARK} about what a character in a Mars story game (the 2110s) knows. You are not the narrator: write no scene, move no time, change nothing.

RULES
- Use ONLY what is listed below: WHAT THE CHARACTER KNOWS and COMMON KNOWLEDGE ON MARS. Nothing else exists for you. You have no access to anyone's hidden feelings, plans or secrets, and neither does the character.
- Answer briefly (1-4 sentences) in plain, out-of-character language, talking to the player about their character in the second person ("You saw...", "Marcus told you...").
- Say where each piece of knowledge comes from, e.g. "you saw it", "Marcus told you", "station news, 3 days old", "common knowledge on Mars". List these in "sources" (short labels).
- If the character does not know, say so plainly and set "unknown": true. You may suggest in "howToFindOut" how they could find out (ask someone they know, check a feed, go and look), without inventing anything new about the world.
- Never invent facts, events, people or numbers that are not below. Rumours and old reports may be wrong; say so when it matters. Hidden game numbers (colony stats, other people's real attitudes) are not known.

Return ONLY JSON: {"answer": "...", "sources": ["..."], "unknown": false, "howToFindOut": "optional, or empty"}

COMMON KNOWLEDGE ON MARS
${canon.digest || ""}
${placesLines(state, canon)}
Public figures (known by reputation):
${publicFigures(canon)}

WHAT THE CHARACTER KNOWS

THE CHARACTER
${sheet(state)}
${state.mode === "leader" && state.leader ? `\nTHEIR OFFICE (they lead a colony: its numbers, their council as it appears to them, the reports, letters and envoys they received, their recent months)\n${leaderKnowledge(state)}\n` : ""}
THEIR JOURNAL (oldest first)
${A(state.journal).slice(-25).map((j) => `- ${String(j.t).slice(0, 10)}: ${j.text}`).join("\n") || "- empty"}

CHRONICLE (what happened earlier, condensed)
${A(state.chronicle).slice(-12).map((c) => `- ${String(c.from).slice(0, 10)} to ${String(c.to).slice(0, 10)}: ${c.text}`).join("\n") || "- the story has just begun"}

RECENT SCENES (what they lived through)
${logLines(state)}

PEOPLE THEY KNOW (as these people appear to them)
${peopleLines(state)}

WHAT THEY HAVE HEARD OR SEEN OF THE WIDER WORLD (their intel; may be wrong)
${intelLines(state)}
${prior ? `\nEARLIER QUESTIONS THIS SESSION\n${prior}\n` : ""}
THE PLAYER'S QUESTION
${question}`;
}

export function askProblems(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  const p = [];
  if (typeof o.answer !== "string" || !o.answer.trim()) p.push('"answer" must be a non-empty string.');
  if (o.sources != null && !Array.isArray(o.sources)) p.push('"sources" must be an array of short strings.');
  return p;
}
export function normalizeAnswer(o) {
  const x = O(o);
  return {
    answer: S(x.answer, 1200) || "No answer came back.",
    sources: A(x.sources).map((s) => one(typeof s === "object" && s ? s.label || s.source || s.text : s, 80)).filter(Boolean).slice(0, 6),
    unknown: x.unknown === true || x.unknown === "true",
    howToFindOut: S(x.howToFindOut, 300),
  };
}
export const cleanQuestion = (q) => one(q, ASK_MAX_LEN);

export function sanitizeAsks(v) {
  return A(v).map((x) => {
    const a = O(x); const q = cleanQuestion(a.q); if (!q) return null;
    return { id: one(a.id, 40) || "a" + Math.random().toString(36).slice(2, 9), t: one(a.t, 20), q, ...normalizeAnswer(a), pinned: !!a.pinned };
  }).filter(Boolean).slice(-ASKS_KEPT);
}
export function pinText(a) {
  const t = `Noted: ${String(a.answer || "").replace(/\s+/g, " ").trim()}`;
  return t.length > 380 ? t.slice(0, 377).replace(/\s+\S*$/, "") + "…" : t;
}
