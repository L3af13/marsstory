// Unit tests for leader mode stage L4 (src/leader/life/): removal thresholds, title rules, rising to office,
// the fall, death in office, office history and saves. Run: node tools/test/test_transitions.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld } from "../../src/world/seed.js";
import { setCatalog } from "../../src/rules/ships.js";
import { newGame } from "../../src/state/schema.js";
import { migrate } from "../../src/state/migrate.js";
import { buildPlayer } from "../../src/rules/player.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, leaderOptions, notablePlayer, buildLeaderPlayer, colonyView } from "../../src/leader/state.js";
import { mulberry32 } from "../../src/core/rng.js";
import { normalizeTurn } from "../../src/story/check.js";
import { normalizeResolution } from "../../src/leader/prompts.js";
import { REMOVAL, removalCheck, removalHow, storyRemoval, titleDecision, normalizeOffice, risePlausible, riseLegitimacy, chooseSuccessor, removalAuthor, officeKind, officeLines, currentHolder, RISE_MIN } from "../../src/leader/life/rules.js";
import { applyRise, applyFall, applyTitlePassed, applyTitleLost, materializeSuccessor } from "../../src/leader/life/transitions.js";
import { officeSection, removalSection, titleSection, fallPrompt, fallProblems, normalizeFall } from "../../src/leader/life/prompts.js";
import { sanitizeL4 } from "../../src/leader/life/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const places = J("data/places.json"), people = J("data/people.json");
const canon = { places, people, digest: J("data/canon.json").digest };
setCatalog(J("data/ships.json"));
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const clone = (x) => JSON.parse(JSON.stringify(x));

function leaderGame(colony = "Corvane Arcadia", leader = "Julian Corvane") {
  const np = leaderOptions(colony, people).find((x) => x.name === leader);
  const s = newGame(notablePlayer(np, colony, np.title), { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: np.title, time: s.time, notable: leader });
  s.world = seedWorld({ canon, time: s.time, seed: 7 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((p) => p.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(3), env: { people, year: 2110 } });
  return s;
}
function customLeader(colony, background, legit) {
  const draft = { name: "Mara Lindqvist", gender: "Woman", born: "Earth", age: 44, background, traits: ["Brave", "Calm", "Just"], complication: "witness" };
  const p = buildLeaderPlayer(draft, colony);
  const s = newGame(p, { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: "Governor of " + colony, time: s.time, background, displaced: [] });
  s.world = seedWorld({ canon, time: s.time, seed: 9 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((x) => x.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(5), env: { people, year: 2110 } });
  if (legit) s.leader.legitimacy = { ...legit };
  return s;
}
function personGame(home = "Corvane Arcadia") {
  const p = buildPlayer({ name: "Ada Brandt", gender: "Woman", born: "Earth", age: 38, background: "debtworker", homeColony: home, job: "crawler", traits: ["Brave", "Calm", "Diligent"], complication: "witness" });
  const s = newGame(p, { time: "2110-05-14T09:00Z" });
  s.world = seedWorld({ canon, time: s.time, seed: 11 });
  const add = (id, name, role, relation, att) => (s.people[id] = { id, name, gender: "Man", age: 40, born: "Earth", faction: "House Corvane", role, location: home, traits: [], relation, apparentAttitude: att, trueAttitude: att, agenda: "", secrets: "", knownFacts: [], status: "alive", ring: "circle", notable: false });
  add("c1", "Tomas Reyes-Vidal", "Security guard", "old friend", "loyal");
  add("c2", "Ines Kowal", "Refinery clerk", "shift ledger keeper", "warm");
  add("c3", "Bo Lindgren", "Crawler driver", "crewmate", "wary");
  return s;
}

console.log("== removal thresholds ==");
{
  const L = { colony: "Federation colony", background: "", legitimacy: { people: 18, backer: 60 }, crisis: {}, backer: { earth: true } };
  const a = removalCheck(L, { stability: 50, rand: () => 0.1 });
  ok(a.crisis.people === 1 && !a.removal && /another month/i.test(a.warning), "one month under the line: a crisis month and a warning, no removal");
  const b = removalCheck({ ...L, crisis: a.crisis }, { stability: 50, rand: () => 0.1 });
  ok(b.removal && b.removal.side === "people" && b.crisis.people === REMOVAL.months, `${REMOVAL.months} months under the line: removed by the people`);
  ok(removalCheck({ ...L, legitimacy: { people: 30, backer: 60 }, crisis: a.crisis }).crisis.people === 0, "recovering resets the count");
  const imm = removalCheck({ ...L, legitimacy: { people: REMOVAL.immediate, backer: 60 } }, { stability: 50 });
  ok(imm.removal, `at or under ${REMOVAL.immediate} the end comes the same month`);
  let LB = { ...L, legitimacy: { people: 60, backer: 15 }, crisis: {} };
  const seq = [];
  for (let i = 0; i < 3; i++) { const r = removalCheck(LB); seq.push(!!r.removal); LB = { ...LB, crisis: r.crisis }; }
  ok(seq.join() === "false,false,true", `an Earth backer's recall takes ${REMOVAL.earthMonths} months (${seq})`);
  const local = { ...L, colony: "Bustani", backer: { earth: false }, legitimacy: { people: 60, backer: 15 }, crisis: { backer: 1 } };
  ok(removalCheck(local).removal?.how === "recall", `a local backer recalls after ${REMOVAL.months} months`);
  ok(removalHow({ colony: "Gaia's Gate" }, "people") === "vote" && removalHow({ colony: "Gaia's Gate" }, "backer") === "vote", "Gaia's Gate: the assembly votes the steward out");
  ok(removalHow({ colony: "Bountiful" }, "people", { stability: 10 }) === "vote", "Bountiful: no duels, no coup (Saints)");
  ok(removalHow({ colony: "Utopia settlements" }, "people", { stability: 25, people: 15 }) === "coup", "unstable colony: a coup");
  ok(removalHow({ colony: "Utopia settlements" }, "people", { stability: 10, people: 5 }) === "assassination", "collapse and chaos: an attempt on the leader's life");
  ok(["challenge", "vote"].includes(removalHow({ colony: "Utopia settlements" }, "people", { stability: 60, people: 15, rand: () => 0.2 })), "a steady colony: a challenge or a vote");
  ok(removalHow({ colony: "Corvane Arcadia" }, "backer") === "recall", "the backer recalls");
  ok(storyRemoval({ how: "coup", by: "X" }, { legitimacy: { people: 70, backer: 70 } }) === null, "the storyteller can't depose a secure leader");
  const sr = storyRemoval({ how: "coup", by: "X", why: "the guards turned" }, { legitimacy: { people: 30, backer: 70 } });
  ok(sr && sr.how === "coup" && sr.by === "X" && sr.side === "people", "the storyteller's removal of an insecure leader is honoured");
  ok(storyRemoval({ how: "exile" }, { legitimacy: { people: 5, backer: 5 } }) === null, "unknown removal kinds are dropped");
}

console.log("== title rules at death ==");
{
  const s = customLeader("Corvane Arcadia", "heir", { people: 40, backer: 66 });
  const heirId = s.leader.council.heir; const heir = s.people[heirId]; heir.age = 24;
  ok(officeKind(s.leader) === "house", "a house heir's office passes as a house");
  ok(titleDecision(s, { person: heir, klass: "child" }).passes, "house: the heir of the blood inherits the title");
  ok(!titleDecision(s, { person: { ...heir, age: 17 }, klass: "child" }).passes, "too young to lead: the title doesn't pass");
  ok(!titleDecision(s, { person: heir, klass: "bonded" }).passes, "house: an oath-sworn companion isn't of the blood");
  s.leader.legitimacy.backer = 20;
  const d = titleDecision(s, { person: heir, klass: "child" });
  ok(!d.passes && /no longer trusted/.test(d.reason), "house: a backer who lost trust stops the title");
  const b = customLeader("Accord state colony", "appointee", { people: 60, backer: 30 });
  const kin = { name: "Kit Lindqvist", age: 30 };
  ok(officeKind(b.leader) === "bloc" && !titleDecision(b, { person: kin, klass: "child" }).passes, "bloc appointee with low backer legitimacy: name only");
  b.leader.legitimacy.backer = 80;
  ok(titleDecision(b, { person: kin, klass: "child" }).passes, "bloc appointee the backer trusts: the bloc confirms the heir");
  const g = leaderGame("Gaia's Gate", "Rook Hale"); g.leader.legitimacy = { people: 65, backer: 40 };
  ok(officeKind(g.leader) === "elected" && titleDecision(g, { person: kin, klass: "bonded" }).passes, "Gaia's Gate: the assembly acclaims a loved steward's heir");
  g.leader.legitimacy.people = 50;
  ok(!titleDecision(g, { person: kin, klass: "child" }).passes, "Gaia's Gate: a doubted steward's heir must stand for election");
  const ch = leaderGame("Bountiful", "Samuel Ashby"); ch.leader.legitimacy = { people: 60, backer: 80 };
  ok(officeKind(ch.leader) === "church" && titleDecision(ch, { person: kin, klass: "child" }).passes && !titleDecision(ch, { person: kin, klass: "bonded" }).passes, "Bountiful: the Church may call the bishop's child, not a sworn companion");
  const so = leaderGame("Sol Nascente colony", "Ana Clara Ferreira"); so.leader.legitimacy = { people: 50, backer: 55 };
  ok(officeKind(so.leader) === "company" && !titleDecision(so, { person: kin, klass: "child" }).passes, "company: the directorate appoints someone else when trust is thin");
}

console.log("== successors ==");
{
  const s = leaderGame();
  const succ = chooseSuccessor(s);
  ok(succ.name === "Cassia Corvane" && succ.canon, `Julian Corvane falls: House Corvane's other heir takes Arcadia (${succ.name})`);
  const u = leaderGame("Utopia settlements", "Zhao Ming");
  ok(chooseSuccessor(u).name === "Wei Lanfang", "Zhao Ming falls: Wei Lanfang");
  const sec = s.people[s.leader.council.security]; sec.court.loyalty = 20;
  ok(removalAuthor(s, "coup") === sec.name && chooseSuccessor(s, { by: sec.name }).name === sec.name, "a disloyal security chief leads the coup and takes the office");
  const c = customLeader("Gaia's Gate", "steward");
  ok(chooseSuccessor(c).name === "Rook Hale", "a custom steward's fall brings back the displaced canon holder");
  const z = leaderGame("Zhurong Landing", "Sergei Volkov");
  const zs = chooseSuccessor(z);
  ok(!zs.forge && zs.name && zs.name !== "Sergei Volkov", `no other canon holder: the strongest council member (${zs.name})`);
  delete z.leader.council.lifeSupport; for (const k of Object.keys(z.leader.council)) delete z.leader.council[k];
  const f = materializeSuccessor(z, chooseSuccessor(z), { canonPeople: people, colony: "Zhurong Landing" });
  ok(f.forged && f.name && f.title === "Governor of Zhurong Landing", `nobody at all: a forged governor (${f.name})`);
}

console.log("== rising to office ==");
{
  const s = personGame();
  const raw = { colony: "Corvane Arcadia", title: "Master of Arcadia", how: "elected", event: "The crews carry you into the hall.", previous: { name: "Julian Corvane", fate: "ousted" } };
  const o = normalizeOffice(raw);
  ok(o.how === "election" && o.previous.fate === "ousted", "office field normalised (synonyms, fate)");
  ok(!risePlausible(s, o, {}).ok, `a debt-worker with standing ${s.player.stats.standing} isn't elected out of nowhere`);
  ok(risePlausible(s, o, { narration: "The hall at Corvane Arcadia roars your name." }).ok === false, "an explicit event still needs some standing");
  s.player.stats.standing = 34;
  ok(risePlausible(s, o, { narration: "The hall at Corvane Arcadia roars your name." }).ok, "an explicit story event naming the colony lowers the bar");
  ok(!risePlausible(s, { ...o, colony: "Bustani" }, {}).ok && !risePlausible(s, { ...o, how: "lottery" }, {}).ok, "only the player's colony; only known ways to office");
  s.player.stats.standing = RISE_MIN.election.standing;
  ok(risePlausible(s, o, {}).ok, "standing enough for an election");
  const coup = { ...o, how: "coup" };
  s.player.skills.Martial = 4; s.player.skills.Intrigue = 4; s.player.blade = 3;
  ok(!risePlausible(s, coup, {}).ok, "a coup needs a hard hand (Martial, Intrigue or blade 9+)");
  ok(normalizeTurn({ narration: "x", office: raw }).office === raw && normalizeTurn({ narration: "x" }).office === null, "turn replies carry the optional office field");
  ok(officeSection(s).includes('"office"') && officeSection(s).includes("Julian Corvane"), "person-mode prompt section names the current holder and the field");
  const before = clone(s);
  const res = applyRise(s, o, { canonPeople: people, places, rand: mulberry32(1) });
  const L = s.leader;
  ok(s.mode === "leader" && L.colony === "Corvane Arcadia" && L.title === "Master of Arcadia" && L.seeded && L.rise.how === "election", "rise: leader mode, title, how");
  ok(s.time === before.time && s.journal.length > before.journal.length && s.intel.length === before.intel.length, "continuity: same date, journal kept and added to, intel kept");
  const leg = riseLegitimacy("election", 50, "Corvane Arcadia");
  ok(L.legitimacy.people === leg.people && L.legitimacy.backer === leg.backer, "legitimacy from the way to office");
  ok(Object.keys(L.council).length === 5 && L.council.security === "c1" && L.council.treasury === "c2", "the circle fills seats where it fits (guard -> security, clerk -> treasury)");
  ok(s.people.c1.court && s.people.c1.seat === "security" && s.people.c3.seat === undefined, "seated circle members get hidden court numbers; others stay as they were");
  ok(Object.values(s.people).some((q) => q.name === "Daniel Reyes" && q.seat === "liaison"), "canon seat fills still apply");
  const jul = Object.values(s.people).find((q) => q.name === "Julian Corvane");
  ok(jul && jul.status === "alive" && /Former/.test(jul.role) && L.displaced.includes("Julian Corvane"), "the previous leader becomes a person, alive and ousted");
  ok(s.world.offices["Corvane Arcadia"].holder === "Ada Brandt" && s.world.powers.corvane.leaders[0] === "Ada Brandt" && !s.world.powers.corvane.leaders.includes("Julian Corvane"), "world offices and the power's leaders updated");
  ok(s.player.job.id === "leader" && L.briefing && L.briefing.reports.length === 5 && colonyView(s).colony === "Corvane Arcadia", "player sheet and a rules briefing; the dashboard works");
  ok(res.previous.name === "Julian Corvane" && res.seated.length === 2, "rise result reports the predecessor and the seated");
  const dead = applyRise(personGame(), { ...o, previous: { name: "Julian Corvane", fate: "dead" } }, { canonPeople: people, places, rand: mulberry32(1) });
  ok(dead.previous.fate === "dead", "a dead predecessor is recorded as dead");
  ok(officeLines(s).some((x) => x.current && /Master of Arcadia.*2110–, in office/.test(x.text)), "office line while in office");
}

console.log("== the fall ==");
{
  const s = leaderGame("Utopia settlements", "Zhao Ming");
  s.leader.history.push({ month: "2110-03", chronicle: "A hard month.", outcomes: [], legitimacy: { people: 10, backer: 10 }, deltas: {}, notes: [] });
  s.leader.briefing = { month: "2110-04", reports: Object.entries(s.leader.council).map(([seat, id]) => ({ seat, personId: id, name: s.people[id].name, title: seat, text: "REPORT " + seat, items: 0 })), envoys: [], extra: [] };
  s.leader.legitimacy = { people: 12, backer: 50 }; s.leader.crisis = { people: 1, backer: 0 };
  ok(removalSection(s).includes('"removal"'), "an insecure leader's monthly call may return a removal");
  ok(!removalSection(leaderGame()).includes('{"removal"'), "a secure leader's call is told no removal can happen");
  const succ = materializeSuccessor(s, chooseSuccessor(s), { canonPeople: people, colony: s.leader.colony });
  const removal = { how: "vote", side: "people", why: "The council voted no confidence.", by: "", successor: succ };
  const fp = fallPrompt({ state: s, canon, removal });
  ok(fp.includes("THE FALL FROM OFFICE") && fp.includes("Wei Lanfang") && fp.includes("voted out"), "fall prompt: how it ends and who takes the office");
  ok(fallProblems({ narration: "short", choices: [] }).length === 2 && fallProblems({ narration: "w ".repeat(80), choices: ["a", "b"], people: [] }).length === 0, "fall reply validation");
  const r = normalizeFall({ narration: "N ".repeat(80), elapsed: { days: 90 }, exiled: "Gaia's Gate", choices: ["Go", "Stay"], people: [{ name: "Wei Lanfang", apparentAttitude: "contemptuous", relation: "the one who replaced you", note: "Took your seat." }] });
  ok(r.elapsedDays === 30, "the fall takes at most 30 days");
  const time0 = s.time, standing0 = s.player.stats.standing, intel0 = s.intel.length;
  const res = applyFall(s, { removal, reply: r, canonPeople: people, knownPlace: (n) => places.some((p) => p.name === n) });
  ok(s.mode === "person" && s.leader === null, "fall: person mode, no leader record");
  ok(s.player.job.id === "former-leader" && s.player.stats.standing < standing0 && s.player.location === "Gaia's Gate" && s.player.homeColony === "Gaia's Gate", "private citizen: job, standing, exile");
  ok(s.meta.offices.length === 1 && s.meta.offices[0].end === "voted out" && s.meta.leaderArchive[0].colony === "Utopia settlements", "the office archived to meta");
  ok(!JSON.stringify(s.meta.leaderArchive).includes("truth") && !JSON.stringify(s.meta.leaderArchive).includes("seeds"), "the archive keeps no hidden bookkeeping");
  ok(s.journal.filter((j) => j.text.startsWith("Remembered from the last council")).length === 5, "council reports become journal memories");
  ok(s.intel.length === intel0, "intel stays");
  ok(Object.values(s.people).every((q) => !q.seat || q.name === "Wei Lanfang") && !Object.values(s.people).some((q) => /^council: /.test(q.relation)), "former council members are people again");
  ok(s.world.offices["Utopia settlements"].holder === "Wei Lanfang" && s.world.powers.compact.leaders[0] === "Wei Lanfang" && !s.world.powers.compact.leaders.includes("Zhao Ming"), "the new NPC leader recorded in the world");
  const wei = Object.values(s.people).find((q) => q.name === "Wei Lanfang");
  ok(wei.apparentAttitude === "contemptuous" && wei.knownFacts.includes("Took your seat."), "enemies remembered from the bridging scene");
  ok(s.time > time0 && s.scene.text.startsWith("N") && s.log.at(-1).kind === "story", "the fall is the current scene; time moved");
  const lines = officeLines(s);
  ok(lines.length === 1 && lines[0].text === "Governor of the Utopia settlements 2110, voted out", `office history line (${lines[0]?.text})`);
  ok(currentHolder(s, "Utopia settlements").name === "Wei Lanfang", "the colony's current holder is the new leader");
  ok(res.holder === "Wei Lanfang", "fall result names the holder");
  // the fallen leader can rise again
  s.player.stats.standing = 60; s.player.homeColony = "Utopia settlements";
  ok(risePlausible(s, normalizeOffice({ colony: "Utopia settlements", how: "election", title: "Governor" }), {}).ok, "a fallen leader can rise again");
}

console.log("== death in office ==");
{
  const s = customLeader("Corvane Arcadia", "heir", { people: 45, backer: 66 });
  const heirP = s.people[s.leader.council.heir]; heirP.age = 25;
  const dead = clone(s.player);
  const dec = titleDecision(s, { person: heirP, klass: "child" });
  ok(titleSection(s, { heirName: heirP.name, decision: dec }).includes("TITLE PASSES"), "bridging section: the title passes");
  // what Phase 4 does: the heir becomes the player (same id), the dead a person
  s.people[dead.id] = { id: dead.id, name: dead.name, status: "dead", wasPlayer: true, relation: "late mother", ring: "circle", knownFacts: [] };
  delete s.people[heirP.id];
  s.player = { ...clone(dead), id: heirP.id, name: heirP.name, age: 25, job: { id: "custom", label: "Heir", text: "" } };
  s.log.push({ t: s.time, kind: "system", text: "dead" }, { t: s.time, kind: "story", text: "The funeral." });
  applyTitlePassed(s, { dead, decision: dec, canonPeople: people, rand: mulberry32(2), died: s.time });
  ok(s.mode === "leader" && s.player.job.id === "leader" && s.leader.rise.how === "inherited" && s.world.offices["Corvane Arcadia"].holder === heirP.name, "title passed: leader mode continues with the heir");
  ok(s.meta.offices[0].name === dead.name && s.meta.offices[0].end === "died in office", "the dead's office archived");
  ok(!Object.values(s.leader.council).includes(heirP.id) && s.leader.council.heir && s.people[s.leader.council.heir], "the heir left their seat; a new heir seat is filled");
  ok(s.leader.scene && s.leader.scenes.at(-1).kind === "succession" && s.log[s.leader.scene.logStart].kind === "system", "the funeral is a scene to read in the Story tab");
  ok(officeLines(s).length === 2, "office lines: the dead's and the heir's");

  const b = customLeader("Accord state colony", "appointee", { people: 60, backer: 25 });
  const dead2 = clone(b.player);
  const kin = { id: "k1", name: "Kit Lindqvist", age: 30, relation: "son", status: "alive", ring: "circle", knownFacts: [] };
  const d2 = titleDecision(b, { person: kin, klass: "child" });
  const succ2 = materializeSuccessor(b, chooseSuccessor(b, { exclude: [kin.name] }), { canonPeople: people, colony: "Accord state colony" });
  ok(!d2.passes && titleSection(b, { heirName: kin.name, decision: d2, successor: succ2 }).includes("does NOT pass"), "bridging section: name only, and who takes the office");
  b.player = { ...clone(dead2), id: "k1", name: kin.name, job: { id: "custom", label: "Clerk", text: "" } };
  const res = applyTitleLost(b, { dead: dead2, decision: d2, successor: succ2, canonPeople: people, died: b.time });
  ok(b.mode === "person" && b.leader === null && b.player.job.label === "Clerk", "title lost: the heir is a private citizen with the name only");
  ok(res.holder === "Helen Okafor-Price" && b.world.offices["Accord state colony"].holder === "Helen Okafor-Price", "the office goes to the canon governor");
}

console.log("== saves ==");
{
  const s = leaderGame();
  s.leader.crisis = { people: 1, backer: 0 };
  s.leader.removal = { how: "recall", side: "backer", why: "<b>gone</b>", by: "", month: "2110-03", successor: { name: "Cassia Corvane", title: "x", canon: true, how: "named" } };
  const m = migrate(JSON.stringify(s));
  sanitizeL4(m.leader);
  ok(m.mode === "leader" && m.leader.removal.successor.name === "Cassia Corvane" && m.leader.crisis.people === 1, "a pending removal and crisis survive save and load");
  const bad = clone(s); bad.leader.removal = { how: "exile", successor: {} };
  const mb = migrate(JSON.stringify(bad)); sanitizeL4(mb.leader);
  ok(mb.leader.removal === null, "a malformed removal is dropped on load");
  const pg = personGame(); pg.meta.offices = [{ name: "Ada", title: "Governor", colony: "Bustani", from: "2110-03-01", to: "2112-01-01", end: "recalled" }];
  ok(migrate(JSON.stringify(pg)).meta.offices.length === 1, "office history survives save and load");
  ok(normalizeResolution({ orders: [], removal: { how: "coup" } }, { orders: [], state: s }).removal.how === "coup", "the monthly reply keeps the optional removal field");
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
