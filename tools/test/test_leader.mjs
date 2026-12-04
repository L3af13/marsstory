// Unit tests for leader mode (src/leader/): state, economy, chain, clamps, council, the dashboard's fog,
// the combined monthly prompt and its validation/apply, saves. Run: node tools/test/test_leader.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld } from "../../src/world/seed.js";
import { createGeo } from "../../src/world/geo.js";
import { calendarNote } from "../../src/world/turn.js";
import { setCatalog } from "../../src/rules/ships.js";
import { newGame } from "../../src/state/schema.js";
import { migrate } from "../../src/state/migrate.js";
import { COLONIES, LEADER_LIMITS } from "../../src/leader/data.js";
import { makeLeader, ensureColonyEconomy, budget, chain, chainStep, clampColonyDeltas, clampLegit, applyColonyDeltas, closeBooks, updateProjects, seatCouncil, councilList, colonyView, sanitizeLeader, notablePlayer, leaderOptions, reportReliability, legitOverall, legitDanger, nextMonth, monthEnd } from "../../src/leader/state.js";
import { resolvePrompt, resolveProblems, normalizeResolution, briefingPrompt, rulesBriefing } from "../../src/leader/prompts.js";
import { applyResolution, deliverLetters } from "../../src/leader/apply.js";
import { suggestDecrees } from "../../src/leader/decrees.js";
import { leaderKnowledge, visibleCouncil } from "../../src/leader/knowledge.js";
import { askPrompt } from "../../src/author/ask.js";
import { mulberry32 } from "../../src/core/rng.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const places = J("data/places.json"), people = J("data/people.json");
const canon = { places, people, digest: J("data/canon.json").digest };
setCatalog(J("data/ships.json"));
const geo = createGeo(places);
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const H = "HIDDEN-CANARY";

function game(colony = "Corvane Arcadia", leader = "Julian Corvane") {
  const np = leaderOptions(colony, people).find((x) => x.name === leader);
  const s = newGame(notablePlayer(np, colony, np.title), { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: np.title, time: s.time, notable: leader });
  s.world = seedWorld({ canon, time: s.time, seed: 7 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((p) => p.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(3), env: { people, year: 2110 } });
  return s;
}

console.log("== data and setup ==");
ok(Object.keys(COLONIES).length === 10 && Object.keys(COLONIES).every((n) => places.some((p) => p.name === n && p.type === "Major settlement")), "ten major colonies, all canon");
ok(Object.values(COLONIES).every((c) => c.leaders.every((l) => people.some((p) => p.name === l.name))), "every leader option is a canon notable");
const s = game();
ok(s.leader.colony === "Corvane Arcadia" && s.leader.power === "corvane" && s.leader.backer.earth, "leader record: colony, power, Earth backer");
ok(s.player.name === "Julian Corvane" && s.player.job.id === "leader" && s.player.stats.standing >= 70, "notable player sheet");
const council = councilList(s);
ok(council.length === 5 && council.some((c) => c.person.name === "Daniel Reyes" && c.seat === "liaison"), "five seats; Daniel Reyes is the Accord liaison");
ok(council.every((c) => c.person.court && c.person.court.competence >= 1 && c.person.court.competence <= 10 && c.person.secrets), "hidden court numbers and secrets");
const col = s.world.colonies["Corvane Arcadia"];
ok(col.economy.treasury === COLONIES["Corvane Arcadia"].treasury && col.economy.quota === 5 && col.stats.waterReserveDays > 0 && col.stats.powerPct === 100, "colony economy seeded");
ok(ensureColonyEconomy(JSON.parse(JSON.stringify(col)), "Corvane Arcadia").economy.treasury === col.economy.treasury, "ensureColonyEconomy is idempotent");

console.log("== economy, chain, clamps ==");
const b = budget(col);
ok(b.income > 0 && b.spending > 0 && b.net === b.income - b.spending && b.lines.income.length === 2, "budget lines add up");
ok(chain({ powerPct: 100, airReserveDays: 80, waterReserveDays: 80, foodLocalPct: 50 }).every((c) => c.state === "ok"), "healthy chain is sound");
const weak = chain({ powerPct: 70, airReserveDays: 80, waterReserveDays: 20, foodLocalPct: 50 });
ok(weak[0].state === "failing" && weak[1].dragged.includes("power") && weak[3].dragged.includes("water"), "a failing link drags the others");
const st = { powerPct: 60, airReserveDays: 50, waterReserveDays: 40, foodLocalPct: 40, stability: 50 };
chainStep(st);
ok(st.airReserveDays === 35 && st.waterReserveDays === 25 && st.foodLocalPct === 38, "chainStep: short power drains air and water; short water starves food");
const d = clampColonyDeltas({ airReserveDays: 999, foodLocalPct: -99, stability: 50, deuterium: 9, population: 99999, treasury: 1e9, groups: { "debt-workers": { mood: 99 }, nope: { mood: 5 } } }, col);
ok(d.airReserveDays === LEADER_LIMITS.airReserveDays && d.foodLocalPct === -LEADER_LIMITS.foodLocalPct && d.stability === LEADER_LIMITS.stability && d.deuterium === LEADER_LIMITS.deuterium, "colony deltas clamped");
ok(d.population <= Math.ceil(col.stats.population * 0.04) && d.treasury <= Math.max(15000, col.economy.treasury * 0.35), "population and treasury deltas proportional");
ok(d.groups["debt-workers"].mood === LEADER_LIMITS.groupMood && !d.groups.nope, "group deltas clamped; unknown groups dropped");
const lg = clampLegit({ people: 50, backer: -50 });
ok(lg.people === 10 && lg.backer === -10, "legitimacy deltas clamped to ±10");
ok(legitOverall({ people: 40, backer: 80 }) === 60 && legitDanger({ people: 15, backer: 90 }) && !legitDanger({ people: 30, backer: 30 }), "legitimacy overall and danger");
const c2 = JSON.parse(JSON.stringify(col)); c2.economy.treasury = 100; c2.stats.deuterium = 0;
applyColonyDeltas(c2, clampColonyDeltas({ treasury: -15000 }, c2)); closeBooks(c2);
ok(c2.economy.treasury >= 0 && c2.economy.debt > col.economy.debt, "an overdraft becomes debt");
const c3 = { projects: [] };
updateProjects(c3, [{ name: "Greenhouse bay", months: 2, progress: 1, cost: 1000 }], "2110-03");
updateProjects(c3, [], "2110-04");
ok(c3.projects[0].status === "done" && c3.projects[0].progress === 2, "projects advance and finish");
ok(nextMonth("2110-12") === "2111-01" && monthEnd("2110-02") === "2110-02-28", "month arithmetic");

console.log("== fog: the dashboard and what the leader knows ==");
for (const [n, c] of Object.entries(s.world.colonies)) if (n !== "Corvane Arcadia") { c.mood = H + "-mood"; c.stats.population = 987654; }
for (const p of Object.values(s.world.powers)) p.plan += " " + H + "-plan";
for (const c of council) { c.person.secrets = H + "-secret"; c.person.agenda = H + "-agenda"; c.person.trueAttitude = H + "-true"; }
const v = colonyView(s);
const vj = JSON.stringify(v);
ok(v.colony === "Corvane Arcadia" && !vj.includes(H) && !vj.includes("987654"), "colonyView: own colony only, no hidden canaries");
ok(v.garrison.forces.every((f) => !/Running Free|Dust Devil/.test(f.label)), "no secret ships among the leader's forces");
const vc = JSON.stringify(visibleCouncil(s));
ok(!vc.includes(H) && !vc.includes("competence") && !vc.includes("loyalty"), "visibleCouncil: seat, name, manner only");
const k = leaderKnowledge(s);
ok(k.includes("Corvane Arcadia") && !k.includes(H) && !k.includes("987654"), "leaderKnowledge holds no hidden state");
const ap = askPrompt({ state: s, canon, question: "How is the air?" });
ok(ap.includes("THEIR OFFICE") && !ap.includes(H), "Ask prompt in leader mode: the office, nothing hidden");
const rel = reportReliability({ court: { competence: 8, loyalty: 20 } });
ok(rel.apparent === 0.8 && rel.truth < rel.apparent, "report reliability: apparent from competence, truth lowered by disloyalty");
const rb = rulesBriefing(s, { rand: mulberry32(1) });
ok(rb.reports.length === 5 && rb.truth.length >= 2 && rb.reports.every((r) => !r.text.includes(H)), "rules briefing: one report per seat, truth kept apart");
const decrees = suggestDecrees(v, s);
ok(decrees.length >= 4 && decrees.length <= 6, `4-6 decrees (${decrees.length})`);

console.log("== the combined monthly call ==");
const orders = [{ id: "o1", text: "Double the gate watch", from: "player" }, { id: "o2", text: "Build a greenhouse bay", from: "decree" }];
const prompt = resolvePrompt({ state: s, canon, month: "2110-03", orders, calendarNote: calendarNote("2110-03", s.world) });
ok(prompt.length < 52000, `prompt size ${prompt.length} chars (≤ ~50 KB)`);
ok(prompt.includes("1. Double the gate watch") && prompt.includes("THE PLAYER'S POWER: never give it moves") && prompt.includes("Air Rule") && prompt.includes("Torch Rule"), "prompt: orders, the player's power excluded, canon rules");
ok(!prompt.split("OTHER COLONIES")[1].split("COLONY RELATIONS")[0].includes("- Corvane Arcadia ("), "own colony not among OTHER COLONIES");
ok(briefingPrompt({ state: s, canon }).length < 30000, "first-briefing prompt is small");
const good = { chronicle: "A quiet month.", orders: [{ n: 1, status: "done", reason: "x" }, { n: 2, status: "ongoing", reason: "y" }],
  colony: { airReserveDays: -3, treasury: -2000 }, legitimacy: { people: 2, backer: -1 }, projects: [{ name: "Greenhouse bay", months: 3, progress: 1, cost: 1000 }],
  world: { moves: [{ power: "compact", move: "Pressed at Phlegra." }], colonies: { "Corvane Arcadia": { stability: -6 }, "Utopia settlements": { stability: -1 } }, leaks: [{ day: 5, about: "Phlegra Montes", text: "Blades drawn.", kind: "incident", channel: "official", where: "Phlegra Montes", reliability: 0.8 }] },
  briefing: { reports: council.map((c) => ({ seat: c.seat, text: "All well.", items: c.seat === "security" ? [{ about: "Lin's Crows", kind: "band", text: "Seen north.", where: "Cerberus Fossae" }] : [] })), letters: [{ from: "Margaret Corvane", text: "More fuel.", earth: true, quotaChange: 0.3 }, { from: "A friend", text: "Hello." }] },
  seeds: ["secret thread"], scenes: [{ title: "Riot at the store", kind: "riot", setup: "The store shutters rattle.", where: "Corvane Arcadia" }] };
ok(resolveProblems(good, { state: s, orders, geo }).length === 0, "a good reply passes");
ok(resolveProblems({ ...good, orders: [good.orders[0]] }, { state: s, orders, geo }).some((p) => /missing: 2/.test(p)), "missing order outcome flagged");
ok(resolveProblems({ ...good, world: { moves: [{ power: "corvane", move: "x" }] } }, { state: s, orders, geo }).some((p) => /player's power/.test(p)), "a move for the player's power flagged");
ok(resolveProblems({ ...good, briefing: { reports: [{ seat: "spymaster", text: "x" }] } }, { state: s, orders, geo }).some((p) => /unknown seats/.test(p)), "unknown seat flagged");
ok(resolveProblems({ ...good, chronicle: "His loyalty 23 is low." }, { state: s, orders, geo }).some((p) => /hidden/.test(p)), "hidden numbers in text flagged");
ok(resolveProblems({ ...good, chronicle: "Raiders sabotaged the scrubbers at Bustani." }, { state: s, orders, geo }).some((p) => /Air Rule/.test(p)), "Air Rule flagged");
const r = normalizeResolution(good, { orders, state: s });
ok(!r.world.colonies["Corvane Arcadia"] && r.world.colonies["Utopia settlements"] && r.outcomes[1].status === "ongoing", "normalised: own colony out of world.colonies; outcomes mapped");
const before = { stab: s.world.colonies["Corvane Arcadia"].stats.stability, utopia: s.world.colonies["Utopia settlements"].stats.stability, people: s.leader.legitimacy.people };
const out = applyResolution(s, r, { month: "2110-03", key: "2110-04", geo, rand: mulberry32(9) });
ok(s.time === "2110-04-01T08:00Z" && s.leader.month === "2110-04" && s.world.lastTurn === "2110-04", "time +1 month; world.lastTurn set");
ok(s.world.colonies["Corvane Arcadia"].stats.stability === before.stab && s.world.colonies["Utopia settlements"].stats.stability === before.utopia - 1, "the world turn did not move the player's colony; other colonies moved");
ok(s.leader.legitimacy.people === before.people + 2, "legitimacy applied");
ok(s.leader.orders.length === 1 && s.leader.orders[0].from === "carried", "ongoing order carried");
ok(s.leader.history.length === 1 && s.chronicle.length === 1 && s.leader.scenes.length === 1, "history, chronicle, scene offered");
ok(out.intel.some((i) => i.source === "report" && i.by && i.about === "Lin's Crows"), "report items become intel with the member's name");
ok(s.leader.pendingLetters.length === 1 && s.leader.letters.some((l) => l.text === "Hello."), "Earth letter waits; local letter delivered");
ok(s.world.pending.some((p) => p.source === "report" && /Blades drawn/.test(p.text)), "official leaks reach the leader as reports");
const quota0 = s.world.colonies["Corvane Arcadia"].economy.quota;
s.time = "2110-06-01T08:00Z"; deliverLetters(s);
ok(s.leader.pendingLetters.length === 0 && Math.abs(s.world.colonies["Corvane Arcadia"].economy.quota - quota0 - 0.3) < 1e-9, "the Earth letter arrives later and moves the quota");

console.log("== saves ==");
const m = migrate(JSON.parse(JSON.stringify(s)));
ok(m.mode === "leader" && m.leader.colony === "Corvane Arcadia" && m.leader.turns === 1 && Object.keys(m.leader.council).length === 5 && m.leader.truth.length === s.leader.truth.length, "leader save round-trips through migrate");
const old = migrate({ v: 1, player: { name: "X" } });
ok(old.mode === "person" && old.leader === null, "old saves default to person mode");
ok(sanitizeLeader({ colony: "Nowhere" }) === null && migrate({ ...JSON.parse(JSON.stringify(s)), leader: { colony: "Nowhere" } }).mode === "person", "a broken leader record falls back to person mode");
ok(sanitizeLeader({ ...s.leader, court2: { x: 1 } }).court2.x === 1, "fields later stages add survive a load");

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
