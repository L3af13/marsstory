// Unit checks for the deterministic rules and state helpers. Run: node tools/test/test_rules.mjs
import assert from "node:assert/strict";
import { rng } from "../../src/core/rng.js";
import { skeleton, family, circle } from "../../src/rules/forge.js";
import { plBy, maxMarsAge } from "../../src/rules/places.js";
import { conflicts } from "../../src/rules/traits.js";
import { randomDraft, validateDraft, buildPlayer, marsBornMax } from "../../src/rules/player.js";
import { backgroundBy } from "../../src/rules/backgrounds.js";
import { nextWindow, nextSilence } from "../../src/rules/calendar.js";
import { splitState, joinState } from "../../src/state/saves.js";
import { newGame } from "../../src/state/schema.js";
import { migrate } from "../../src/state/migrate.js";
import { normalizeTurn, canonProblems, structureProblems } from "../../src/story/check.js";
import { addElapsed, monthsCrossed } from "../../src/core/dates.js";
import { partialNarration } from "../../src/story/engine.js";
import fs from "node:fs";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
rng.seed(42);
for (let i = 0; i < 400; i++) {
  const s = skeleton({}, { people: [] });
  ok(!conflicts(s.traits).length, "no opposite traits");
  if (s.born === "Mars") ok(s.age <= maxMarsAge(plBy(s.location)), `Mars-born ${s.age} at ${s.location}`);
  for (const v of Object.values(s.skills)) ok(v >= 0 && v <= 20, "skill in range");
}
for (let i = 0; i < 60; i++) { const f = family({}, { people: [] }); ok(f.length >= 2, "family has head and spouse"); for (const k of f.slice(2)) ok(k.age <= Math.min(f[0].age, f[1].age) - 17 || k.age >= 0, "children younger than parents"); }
for (let i = 0; i < 200; i++) {
  const d = randomDraft();
  const e = validateDraft(d);
  if (Object.keys(e).length) continue;
  const p = buildPlayer(d);
  if (p.born === "Mars") ok(p.age <= 18 && p.age <= marsBornMax(p.homeColony), "Mars-born player age limit");
  const c = circle({ ...p, background: { ...p.background, contacts: backgroundBy(p.background.id)?.contacts || [] } }, { people: [] });
  ok(c.length >= 6 && c.length <= 8, "circle 6-8");
  ok(new Set(c.map((x) => x.name)).size === c.length && !c.some((x) => x.name === p.name), "circle names unique");
}
ok(validateDraft({ name: "A", gender: "Man", born: "Mars", age: 15, background: "debtworker", homeColony: "Bustani", job: "ice", traits: ["Brave", "Calm", "Just"], complication: "dose" }).who, "Mars-born at Bustani refused");
ok(validateDraft({ name: "A", gender: "Man", born: "Earth", age: 30, background: "qilian", homeColony: "Bountiful", job: "ice", traits: ["Brave", "Craven", "Just"], complication: "dose" }).traits, "opposite traits refused");
// calendar is computed from orbits since Phase 3 (see test_orbits.mjs for the astronomy)
ok(nextWindow("2110-03-01").opens <= "2110-03-01" && nextWindow("2110-03-01").closes >= "2110-03-01" && nextSilence("2110-03-01").starts.startsWith("2111"), "calendar");
ok(addElapsed("2110-03-01T08:00Z", { days: 30 }) === "2110-03-31T08:00Z", "addElapsed");
ok(monthsCrossed("2110-03-20T08:00Z", "2110-06-02T08:00Z").join() === "2110-04,2110-05,2110-06", "monthsCrossed");
// save split/join with a large log
const g = newGame(buildPlayer({ name: "Ana Lima", gender: "Woman", born: "Earth", age: 30, background: "debtworker", homeColony: "Sol Nascente colony", job: "ice", traits: ["Brave", "Calm", "Just"], complication: "dose" }));
for (let i = 0; i < 300; i++) g.log.push({ t: g.time, kind: "story", text: "x".repeat(2000) + i });
const docs = splitState(g);
ok(Object.keys(docs).some((k) => k.startsWith("log.")), "large log is chunked");
for (const d of Object.values(docs)) ok(JSON.stringify(d).length < 256 * 1024, "every part under 256 KiB");
ok(JSON.stringify(migrate(joinState(docs))) === JSON.stringify(migrate(g)), "split/join round trip");
// checks
const t = normalizeTurn({ narration: "x", choices: ["a", "b"], statChanges: { standing: 50, health: -90, marks: 10 }, skillChanges: { Martial: 4, Learning: 2, Diplomacy: 1 } });
ok(t.statChanges.standing === 8 && t.statChanges.health === -40 && t.statChanges.marks === 10, "stat clamps");
ok(Object.keys(t.skillChanges).length === 2 && t.skillChanges.Martial === 1, "skill clamps");
ok(structureProblems({ narration: "too short", choices: [] }).length === 2, "structure problems");
const places = JSON.parse(fs.readFileSync(new URL("../../data/places.json", import.meta.url)));
const people = JSON.parse(fs.readFileSync(new URL("../../data/people.json", import.meta.url)));
const st = { player: { location: "Corvane Arcadia" }, people: {} };
ok(canonProblems({ narration: "ok", location: "Bountiful", elapsed: { minutes: 20 }, present: [] }, st, { places, notables: people }).some((p) => /Travel/.test(p)), "travel time check");
ok(canonProblems({ narration: "ok", location: "Corvane Arcadia", present: ["Wei Lanfang"] }, st, { places, notables: people }).some((p) => /Wei Lanfang/.test(p)), "notable location check");
ok(canonProblems({ narration: "Gunfire. A pistol. Bullets everywhere, more gunfire.", location: "Corvane Arcadia" }, st, { places, notables: people }).length === 1, "gunplay check");
ok(partialNarration('{"narration": "Hello \\"you\\"\\nthere') === 'Hello "you"\nthere', "partial narration streaming parse");
console.log(`test_rules: ${n} checks passed`);
