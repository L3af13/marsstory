// Unit checks for Phase 4 life rules (kinship, inheritance, the heir's sheet, forged people). Run: node tools/test/test_life.mjs
import assert from "node:assert/strict";
import { rng } from "../../src/core/rng.js";
import { kinClass, heirCandidates, inherit, buildHeir, deadAsPerson, translateRelation, lifeInBrief } from "../../src/life/rules.js";
import { toPerson, toCSV, markIntroduced, defaultRing } from "../../src/life/forged.js";
import { forgedSection, lineageSection, bridgingProblems } from "../../src/life/prompts.js";
import { skeleton } from "../../src/rules/forge.js";
import { conflicts } from "../../src/rules/traits.js";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
rng.seed(7);
const P = (o) => ({ id: "p" + Math.random().toString(36).slice(2, 8), name: "X", age: 30, status: "alive", ring: "circle", knownFacts: [], ...o });

// kinship
const player = { id: "pc1", name: "Ines Moreau", dynasty: { surname: "Moreau", members: ["pdyn"] } };
ok(kinClass(P({ relation: "daughter" }), player) === "child", "daughter is child");
ok(kinClass(P({ relation: "estranged sibling" }), player) === "sibling", "estranged sibling");
ok(kinClass(P({ relation: "wife" }), player) === "spouse", "wife");
ok(kinClass(P({ relation: "cousin" }), player) === "kin", "cousin");
ok(kinClass(P({ relation: "grandchild" }), player) === "kin", "grandchild is kin, not child");
ok(kinClass(P({ relation: "child of Lars Haas" }), player) === null, "someone else's child is not kin");
ok(kinClass(P({ relation: "crewmate" }), player) === null, "plain crewmate is not an heir");
ok(kinClass(P({ relation: "crewmate", knownFacts: ["Swore an oath to you at the pit"] }), player) === "bonded", "oath-sworn crewmate is bonded");
ok(kinClass(P({ relation: "apprentice" }), player) === "bonded", "apprentice is bonded");
ok(kinClass(P({ id: "pdyn", relation: "" }), player) === "kin", "dynasty member is kin");

const state = { player, people: {} };
for (const q of [P({ name: "Kid", relation: "son", age: 9 }), P({ name: "Adult kid", relation: "daughter", age: 19 }), P({ name: "Sis", relation: "sister", age: 40 }), P({ name: "Wife", relation: "spouse", age: 38 }), P({ name: "Coz", relation: "cousin", age: 22 }), P({ name: "Dead bro", relation: "brother", status: "dead" }), P({ name: "Pal", relation: "crewmate" })]) state.people[q.id] = q;
const c = heirCandidates(state);
ok(c.map((x) => x.person.name).join(",") === "Adult kid,Kid,Sis,Wife,Coz", "order: children (eligible first), siblings, spouse, kin; dead and non-kin excluded: " + c.map((x) => x.person.name));
ok(!c.find((x) => x.person.name === "Kid").eligible, "a 9-year-old cannot carry the story");

// inheritance math
let r = inherit({ marks: 120, debt: 4000, standing: 41, renown: 12, wellbeing: 40 }, "child", { age: 19 });
ok(r.parts.rites === 20 && r.parts.seized === 50 && r.parts.purse === 50, "funeral 20, creditors take half of 100");
ok(r.stats.marks === 60 && r.stats.debt === 3950, "child: estate 50 + 10 own, all 3950 debt " + JSON.stringify(r.stats));
ok(r.stats.renown === 6 && r.stats.standing === 33, "renown half, standing halfway to 25: " + JSON.stringify(r.stats));
r = inherit({ marks: 120, debt: 4000, standing: 41, renown: 12, wellbeing: 40 }, "bonded", { age: 30 });
ok(r.stats.debt === 988 && r.stats.marks === 35, "bonded: quarter of debt, half the purse: " + JSON.stringify(r.stats));
r = inherit({ marks: 10, debt: 0, standing: 10, renown: 0, wellbeing: 90 }, "sibling", { age: 30 });
ok(r.stats.marks === 10 && r.stats.debt === 0 && r.stats.renown === 3, "poor and debt-free: funeral eats the purse");
for (let i = 0; i < 300; i++) {
  const st = { marks: rng.int(0, 5000), debt: rng.int(0, 9000), standing: rng.int(0, 100), renown: rng.int(0, 100), wellbeing: rng.int(0, 100) };
  for (const k of ["child", "spouse", "sibling", "kin", "bonded"]) {
    const x = inherit(st, k, { age: rng.int(14, 70) }).stats;
    ok(x.marks >= 0 && x.debt >= 0 && x.debt <= st.debt && x.marks <= st.marks + 10, "bounded money");
    for (const s of ["standing", "renown", "wellbeing", "health"]) ok(x[s] >= 0 && x[s] <= 100, s + " in range");
  }
}

// heir sheet
const dead = { id: "pc1", name: "Ines Moreau", gender: "Woman", age: 44, born: "Earth", faction: "European Federation (state)", homeColony: "Federation colony", location: "Federation colony, ice works", job: { label: "Ice works" }, traits: ["Calm"], skills: {}, blade: 3, bladeStyle: "knife", stats: { marks: 100, debt: 3000, standing: 30, renown: 8, wellbeing: 50, health: 0 }, dynasty: { surname: "Moreau", members: ["pdyn"] } };
for (let i = 0; i < 100; i++) {
  const sk = skeleton({ faction: "European Federation (state)", location: "Federation colony", ageMin: 14, ageMax: 17, born: "Mars" }, { people: [], year: 2111 });
  const { heir } = buildHeir({ ...sk, relation: "daughter", status: "alive" }, dead, "child", { time: "2111-02-03T10:00Z", cause: "a seal failure" });
  ok(heir.alive && heir.age >= 14 && heir.lineage.generation === 2 && heir.lineage.predecessor.name === "Ines Moreau", "lineage");
  ok(Object.values(heir.skills).every((v) => v >= 0 && v <= 12), "teen skill cap 12");
  ok(!conflicts(heir.traits).length && heir.traits.length >= 1, "valid traits");
  ok(heir.born !== "Mars" || heir.age <= 2111 - 2092, "Mars-born age rule");
  ok(heir.dynasty.surname === "Moreau" && heir.dynasty.members.includes("pc1"), "dynasty continues");
  ok(heir.lineage.predecessor.relation === "late mother", "relation to the dead");
}
const { heir: nb } = buildHeir({ id: "n1", name: "Notable Person", age: null, faction: "House Corvane (Accord)", relation: "sworn retainer" }, dead, "bonded", { time: "2111-01-01T00:00Z" });
ok(Object.keys(nb.skills).length === 5 && nb.faction === "House Corvane" && nb.age === 25, "missing skills/age filled by the forge rules");
ok(deadAsPerson(dead, "child", { time: "2111-02-03T10:00Z", cause: "x" }).status === "dead", "the dead are kept as dead");
ok(translateRelation("sibling", "child", "Ines Moreau", "Man") === "uncle", "dead's brother is the child's uncle");
ok(translateRelation("boss", "child", "Ines Moreau", "Man") === "Ines's boss", "non-kin become the dead's");
ok(translateRelation("crewmate", "bonded", "Ines Moreau", "Man") === "crewmate", "sworn heir keeps the crew");
ok(lifeInBrief({ player: { ...dead, lineage: null }, people: {}, journal: [{ t: "2110-03-01T08:00Z", text: "Began." }], log: [], time: "2111-03-01T08:00Z", meta: {} }, "x").days === 365, "life span in days");

// bridging check
const temp = { people: { a: { name: "Lars Haas", ring: "circle", status: "alive" } } };
ok(bridgingProblems({ narration: "w ".repeat(80), choices: ["a", "b"], heir: {}, people: [] }, temp).some((p) => p.includes("Lars Haas")), "bridging must cover the circle");
ok(!bridgingProblems({ narration: "w ".repeat(80), choices: ["a", "b"], heir: {}, people: [{ name: "Lars Haas" }] }, temp).length, "bridging ok");

// forged people
const st2 = { time: "2110-04-01T08:00Z", player: { name: "Ines Moreau", homeColony: "Federation colony" }, people: {} };
const sk = skeleton({ tie: { name: "Ines Moreau", age: 44, faction: "European Federation (state)" }, rel: "child", ageMin: 16 }, { people: [] });
const d = { ...sk, key: sk.id, personality: "p", appearance: "a", backstory: "b <img src=x onerror=1>", family_history: "f", reputation: "r", allegiances: { public: "x", hidden: "y" }, goal: "g", secret: "s", hooks: [{ person: "Ines Moreau", tie: "parent" }] };
ok(defaultRing(d, st2.player) === "circle", "tied to the player: circle");
const pp = toPerson(d, st2, {});
ok(pp.forged && !pp.introduced && pp.met && pp.relation === "child" && pp.agenda === "g" && pp.secrets === "s / y", "toPerson");
st2.people[pp.id] = pp;
ok(forgedSection(st2).includes(pp.name) && forgedSection(st2).includes("HIDDEN"), "forged section lists them");
ok(markIntroduced(st2, [pp.name.toUpperCase()]).length === 1 && pp.introduced && forgedSection(st2) === "", "introduced once named");
const csv = toCSV([pp, { ...pp, name: "=HYPERLINK(1)" }]);
ok(csv.split("\r\n").length === 3 && csv.includes('"b <img src=x onerror=1>"') && csv.includes(`"'=HYPERLINK(1)"`), "CSV quoting and formula guard");
ok(lineageSection({ player: { name: "A", lineage: { generation: 2, predecessor: { name: "B", relation: "late mother" } } }, meta: { lineage: [{ name: "B", generation: 1, to: "2111-01-01", cause: "x" }] } }).includes("generation 2"), "lineage section");
console.log(`test_life: ${n} checks passed`);
