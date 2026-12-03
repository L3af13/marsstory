// Unit tests for the author's tools (src/author/nudges.js, src/author/ask.js) and their schema support.
import { readFileSync } from "node:fs";
import { makeNudge, addNudge, cancelNudge, storySection, worldSection, normalizeUpdates, applyUpdates, sanitizeNudges, activeNudges, NUDGE_MAX_ACTIVE, NUDGE_MAX_LEN, STORY_TITLE, WORLD_NOTES } from "../../src/author/nudges.js";
import { askPrompt, askProblems, normalizeAnswer, sanitizeAsks, pinText, cleanQuestion, ageLabel } from "../../src/author/ask.js";
import { migrate } from "../../src/state/migrate.js";
import { newGame } from "../../src/state/schema.js";
import { normalizeTurn, structureProblems } from "../../src/story/check.js";
import { worldTurnPrompt, worldTurnProblems } from "../../src/world/turn.js";

let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("  FAIL  " + m); } };
const ROOT = new URL("../../", import.meta.url);
const canon = { ...JSON.parse(readFileSync(new URL("data/canon.json", ROOT))), places: JSON.parse(readFileSync(new URL("data/places.json", ROOT))), people: JSON.parse(readFileSync(new URL("data/people.json", ROOT))) };

const player = { id: "pc", name: "Ines Moreau", gender: "Woman", age: 33, born: "Earth", background: { id: "debtworker", label: "Debt-worker", text: "" }, homeColony: "Corvane Arcadia", location: "Corvane Arcadia, crawler yard",
  job: { id: "crawler", label: "Crawler crew", text: "" }, faction: "House Corvane", traits: ["Calm", "Brave", "Diligent"], skills: { Diplomacy: 5, Martial: 6, Stewardship: 5, Intrigue: 4, Learning: 5 }, blade: 4, bladeStyle: "knife",
  complication: { id: "witness", label: "You saw something", text: "" }, stats: { marks: 40, debt: 3000, health: 80, wellbeing: 50, standing: 25, renown: 3 }, alive: true, dynasty: { surname: "Moreau", members: [] } };

// ---------- nudges ----------
const s = migrate(newGame(player, { time: "2110-03-10T08:00Z" }));
ok(Array.isArray(s.nudges) && Array.isArray(s.asks), "new games and migrated saves have nudges and asks");
s.meta.turns = 4;
ok(makeNudge({ text: "   " }, s).error, "empty nudge rejected");
ok(makeNudge({ text: "x".repeat(NUDGE_MAX_LEN + 5) }, s).error, "over-long nudge rejected");
const r1 = makeNudge({ text: "  I want a dust   storm to hit the colony soon ", timing: "soon", strength: "firm", scope: "world" }, s, { id: "n1" });
ok(r1.nudge && r1.nudge.text === "I want a dust storm to hit the colony soon" && r1.nudge.turn === 4 && r1.nudge.status === "active", "nudge trimmed, whitespace collapsed, turn recorded");
addNudge(s, r1.nudge);
ok(makeNudge({ text: "i want a dust storm to hit the colony soon" }, s).error, "duplicate active nudge rejected");
const r2 = makeNudge({ text: "Lauren should turn out to be hiding something", timing: "bogus", strength: "bogus", scope: "bogus" }, s, { id: "n2" });
ok(r2.nudge.timing === "soon" && r2.nudge.strength === "hint" && r2.nudge.scope === "story", "bad options fall back to defaults");
addNudge(s, r2.nudge);
for (let i = 0; i < NUDGE_MAX_ACTIVE - 2; i++) addNudge(s, makeNudge({ text: "filler " + i }, s, { id: "f" + i }).nudge);
ok(activeNudges(s).length === NUDGE_MAX_ACTIVE && makeNudge({ text: "one too many" }, s).error, `at most ${NUDGE_MAX_ACTIVE} active`);
for (let i = 0; i < NUDGE_MAX_ACTIVE - 2; i++) cancelNudge(s, "f" + i);
ok(activeNudges(s).length === 2 && s.nudges.find((x) => x.id === "f0").status === "cancelled", "cancel works");

s.meta.turns = 10;
const sec = storySection(s);
ok(sec && sec.title === STORY_TITLE, "story section has the out-of-character title");
ok(sec.text.includes("[n1]") && sec.text.includes("[n2]") && sec.text.includes("dust storm") && !sec.text.includes("filler"), "section lists active nudges only");
ok(/never what the character KNOWS/.test(sec.text) && /Fog of war still holds/.test(sec.text) && /Canon always wins/.test(sec.text) && /Air Rule/.test(sec.text) && /Torch Rule/.test(sec.text) && /Scar doctrine/.test(sec.text), "section carries the fog-of-war and canon wording");
ok(/OVERDUE/.test(sec.text), "a firm 'soon' nudge 6 scenes old is marked overdue");
ok(sec.text.indexOf('"nudges"') < sec.text.indexOf("ACTIVE NUDGES"), "reply format comes before the (possibly long) list");
const w = worldSection(s);
ok(w && w.text.includes("[n1]") && !w.text.includes("[n2]") && /powers' own motives/.test(w.text), "world section lists world-scope nudges only");
ok(storySection({ ...s, nudges: [] }) === null && worldSection({ ...s, nudges: [r2.nudge] }) === null, "no section without active nudges");

{ // a full list of long nudges is split over sections that each fit addPromptSection's 6000 characters
  const big = { time: "2110-03-10T08:00Z", meta: { turns: 9 }, nudges: [] };
  for (let i = 0; i < NUDGE_MAX_ACTIVE; i++) addNudge(big, { ...makeNudge({ text: (i + " ").padEnd(NUDGE_MAX_LEN, "x y "), timing: "soon", strength: "firm", scope: "world" }, big, { id: "big" + i }).nudge, turn: 0, note: "z".repeat(240), noteFrom: "story", bent: true, progress: 3 });
  for (const sec of [storySection(big), worldSection(big)]) {
    const parts = sec.parts;
    ok(parts.length >= 2 && parts.every((p) => p.text.length <= 6000 && p.title.length <= 80), `long list split into ${parts.length} sections under the caps`);
    ok(Array.from({ length: NUDGE_MAX_ACTIVE }, (_, i) => `[big${i}]`).every((id) => parts.some((p) => p.text.includes(id))), "every nudge survives the split");
    ok(parts[0].text.includes('"nudges"'), "the first section keeps the rules and reply format");
  }
}
const ups = normalizeUpdates([{ id: "n1", status: "progress", note: "a sign" }, { id: "n1", status: "fulfilled" }, { id: "zz", status: "fulfilled" }, { id: "n2", status: "weird" }, "junk", { id: "[n2]", status: "bent", note: "x".repeat(500) }], ["n1", "n2"]);
ok(ups.length === 2 && ups[0].status === "progress" && ups[1].id === "n2" && ups[1].note.length === 200, "updates: known ids, one each, bad statuses dropped, notes clamped");
applyUpdates(s, ups, { from: "story" });
ok(s.nudges.find((x) => x.id === "n1").progress === 1 && s.nudges.find((x) => x.id === "n2").bent && s.nudges.find((x) => x.id === "n2").status === "active", "progress counts; bent stays active");
applyUpdates(s, [{ id: "n1", status: "fulfilled", note: "It came." }], { from: "story" });
ok(s.nudges.find((x) => x.id === "n1").status === "fulfilled" && s.nudges.find((x) => x.id === "n1").note === "It came.", "fulfilled closes the nudge with its note");
applyUpdates(s, [{ id: "n2", status: "progress", note: "SECRET world detail" }], { from: "world" });
ok(s.nudges.find((x) => x.id === "n2").note === WORLD_NOTES.progress, "world notes are replaced with a generic line (no hidden detail)");
ok(applyUpdates(s, [{ id: "f0", status: "fulfilled" }]) === 0, "cancelled nudges ignore updates");
const san = sanitizeNudges([{ id: "x", text: "ok", status: "nope", timing: "later" }, { text: "" }, null, 5]);
ok(san.length === 1 && san[0].status === "active" && san[0].timing === "soon", "sanitize: drops junk, fixes enums");

// turn reply: nudges optional
ok(normalizeTurn({ narration: "x", choices: ["a", "b"] }).nudges.length === 0, "turn without nudges -> []");
ok(normalizeTurn({ narration: "x", choices: ["a", "b"], nudges: [{ id: "n2", status: "bent", note: "n" }] }).nudges[0].status === "bent", "turn nudges normalised");
ok(structureProblems({ narration: "x ".repeat(80), choices: ["a", "b"], nudges: "no" }).some((p) => /nudges/.test(p)), "non-array nudges flagged for repair");

// world prompt sections and validation
const world = { powers: {}, colonies: {}, pressures: { earthGrip: {}, colonyRelations: {}, marsSentiment: 30 }, clocks: [], entities: {}, events: [], orders: [] };
const wp = worldTurnPrompt({ world, canonDigest: "DIGEST", month: "2110-03", player: "PLAYER", calendarNote: "", sections: [w] });
ok(wp.includes("AUTHOR'S NUDGES (OUT OF CHARACTER)") && wp.indexOf("AUTHOR'S NUDGES") < wp.indexOf("THE PLAYER (one person"), "world prompt carries the section before THE PLAYER");
ok(worldTurnProblems({ nudges: "x" }, world).some((p) => /nudges/.test(p)) && !worldTurnProblems({ nudges: [] }, world).some((p) => /nudges/.test(p)), "world reply nudges must be an array if present");

// ---------- ask ----------
const H = "HIDDEN-CANARY";
const g = migrate({
  ...newGame(player, { time: "2110-03-10T08:00Z" }),
  people: { p1: { id: "p1", name: "Marcus Hale", role: "Shift boss", faction: "House Corvane", relation: "boss", apparentAttitude: "gruff", trueAttitude: H + "-true", agenda: H + "-agenda", secrets: H + "-secret", personality: H + "-personality", knownFacts: ["Runs the night shift."], status: "alive", ring: "circle" } },
  facts: [{ id: "f1", text: H + "-fact", t: "2110-03-09" }],
  world: { powers: { corvane: { plan: H + "-world" } }, incoming: [{ text: H + "-incoming" }] },
  nudges: [{ id: "n9", text: H + "-nudge", status: "active" }],
  journal: [{ t: "2110-03-09T10:00Z", text: "Signed the crawler contract." }],
  intel: [{ id: "i1", about: "Frontier Lines convoy", kind: "convoy", text: "Due in December.", source: "news", reliability: 0.8, asOf: "2110-03-07", where: "Phobos" }],
  log: [{ t: "2110-03-10T08:00Z", kind: "story", text: "The yard is cold." }],
  asks: [{ id: "a1", q: "Who is my boss?", answer: "Marcus Hale.", sources: ["you saw it"] }],
});
const ap = askPrompt({ state: g, canon, question: "When is the convoy due?" });
ok(!ap.includes(H), "ask prompt contains no hidden canaries (trueAttitude, agenda, secrets, personality, facts, world, nudges)");
ok(ap.includes("Marcus Hale") && ap.includes("Runs the night shift.") && ap.includes("seems gruff"), "ask prompt has people as they appear");
ok(ap.includes("Due in December.") && ap.includes("news, 3 days old"), "ask prompt has intel with source and age");
ok(ap.includes("Signed the crawler contract.") && ap.includes("The yard is cold.") && ap.includes("When is the convoy due?"), "ask prompt has journal, recent scenes and the question");
ok(/doesn't know|does not know/.test(ap) && /howToFindOut/.test(ap) && /Never invent/.test(ap), "ask prompt says to admit not knowing without inventing");
ok(ap.includes("Who is my boss?"), "earlier questions included for continuity");
ok(askProblems({ answer: "" }).length && !askProblems({ answer: "Yes.", sources: [] }).length && askProblems([]).length, "ask validation");
const na = normalizeAnswer({ answer: " A. ", sources: ["you saw it", { label: "Marcus told you" }, "", 3], unknown: "true", howToFindOut: "Ask." });
ok(na.answer === "A." && na.sources.length === 3 && na.sources[1] === "Marcus told you" && na.unknown === true, "answer normalised");
ok(sanitizeAsks(Array.from({ length: 40 }, (_, i) => ({ q: "q" + i, answer: "a" }))).length === 30, "asks capped at 30");
ok(pinText({ answer: "x ".repeat(400) }).length <= 381 && pinText({ answer: "Two shifts." }) === "Noted: Two shifts.", "pin text");
ok(cleanQuestion("  a\n b  ") === "a b" && ageLabel("2110-03-07", "2110-03-10T08:00Z") === "3 days old" && ageLabel("2110-03-10", "2110-03-10T08:00Z") === "today", "question cleaning and ages");

console.log(bad ? `FAILED: ${bad} of ${n}` : `test_author: ${n} checks passed`); process.exit(bad ? 1 : 0);
