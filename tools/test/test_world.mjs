// Phase 2 unit tests: world seed, world-turn validation/apply, drift, leak filter (fog of war),
// Earth news delay and the Silence. Run: node tools/test/test_world.mjs (after node tools/gen-data.js).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld, monthRand } from "../../src/world/seed.js";
import { createGeo, distanceKm } from "../../src/world/geo.js";
import { worldTurnPrompt, worldTurnProblems, applyWorldTurn, driftTurn, calendarNote, scheduledLeaks } from "../../src/world/turn.js";
import { sourceProfile, routeLeak, duePending } from "../../src/world/leaks.js";
import { storytellerSection, notePlayerEffects, playerSummary } from "../../src/world/story.js";
import { earthArrival, convoyAt, prevMonth, solarLongitude } from "../../src/world/schedule.js";
import { nextSilence } from "../../src/rules/calendar.js";
import { POWERS, INTEL_KINDS, BODIES } from "../../src/world/data.js";
import { setCatalog } from "../../src/rules/ships.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const places = JSON.parse(fs.readFileSync(path.join(ROOT, "data/places.json"), "utf8"));
const canon = { places, digest: JSON.parse(fs.readFileSync(path.join(ROOT, "data/canon.json"), "utf8")).digest };
setCatalog(JSON.parse(fs.readFileSync(path.join(ROOT, "data/ships.json"), "utf8"))); // the page does this at boot
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const geo = createGeo(places);

const player = (o = {}) => ({
  name: "Test Hand", age: 30, born: "Earth", homeColony: "Corvane Arcadia", location: "Corvane Arcadia, crawler yard", faction: "House Corvane",
  job: { id: "crawler", label: "Crawler crew" }, background: { id: "debtworker", label: "Debt-worker" }, complication: { id: "witness", label: "You saw something" },
  stats: { marks: 40, debt: 4000, health: 80, wellbeing: 50, standing: 25, renown: 2 }, alive: true, ...o,
});
const state = (pl = {}, extra = {}) => ({ id: "gtest", time: "2110-03-01T08:00Z", player: player(pl), people: {}, intel: [], log: [], journal: [], ...extra });

console.log("== seed ==");
const w = seedWorld({ canon, time: "2110-03-01T08:00Z", seed: 42 });
const w2 = seedWorld({ canon, time: "2110-03-01T08:00Z", seed: 42 });
ok(JSON.stringify(w) === JSON.stringify(w2), "seed is deterministic for the same seed");
ok(Object.keys(w.colonies).length === 10, "10 major settlements seeded");
ok(Object.keys(w.powers).length === POWERS.length && w.powers.corvane.goals.some((g) => /Phlegra/.test(g)), "powers seeded with canon goals");
ok(Object.keys(w.pressures.colonyRelations).length === 45, "45 pairwise colony relations");
ok(w.colonies["Bountiful"].stats.airReserveDays === 240 && w.colonies["Bustani"].stats.airReserveDays === 45, "colony stats from canon");
ok(Object.values(w.colonies).every((c) => Object.keys(c.groups).length >= 3), "every colony has interest groups");
ok(Object.values(w.entities).filter((e) => e.kind !== "convoy").every((e) => e.pos || e.body || e.route), "every entity has a position, a body or a route (convoy escorts)");
ok(w.entities["band-crows"] && Math.abs(w.entities["band-crows"].pos.lon - 170.03) < 0.1, "band position from atlas region");
ok(w.clocks.length >= 12 && w.clocks.every((c) => c.hidden && c.ticks <= c.max), "hidden clocks seeded");
ok(JSON.stringify(w).length < 120000, `world fits a save doc (${JSON.stringify(w).length} chars)`);

console.log("== schedule ==");
const conv = convoyAt("2110-05-01");
ok(conv && conv.status === "in transit" && conv.arrive > "2110-05-01", `convoy in transit in May 2110 (${conv && conv.depart} -> ${conv && conv.arrive})`);
const transit = conv ? (Date.parse(conv.arrive) - Date.parse(conv.depart)) / 864e5 : 0;
ok(transit >= 213 && transit <= 274, `convoy transit is a slow window transfer of 7-9 months (${transit} days)`);
ok(prevMonth("2110-01") === "2109-12", "prevMonth wraps the year");
ok(solarLongitude("2022-12-26") === 0, "Ls 0 at MY37 start");
const sil = nextSilence("2111-01-01");
ok(earthArrival(sil.starts) > sil.ends, `Earth news due in the Silence waits until after it (${earthArrival(sil.starts)} > ${sil.ends})`);
ok(earthArrival("2110-04-01") === "2110-04-06", "Earth news takes 5 days outside the Silence");

console.log("== world turn validation ==");
ok(worldTurnProblems([], w).length > 0, "array reply is a problem");
ok(worldTurnProblems({ moves: [{ power: "nobody", move: "x" }] }, w).some((p) => /Unknown power/.test(p)), "unknown power flagged");
ok(worldTurnProblems({ moves: [{ power: "vargas", move: "The Vargas cut the air supply of the Corvane prospect camp." }] }, w).some((p) => /Air Rule/.test(p)), "Air Rule break flagged");
ok(worldTurnProblems({ events: [{ text: "Gunfire and rifles, shots fired, a gunfight" }] }, w).some((p) => /Guns/.test(p)), "routine gunplay flagged");
ok(worldTurnProblems({ moves: [1, 2, 3].map(() => ({ power: "corvane", move: "x" })) }, w).some((p) => /per power/.test(p)), "too many moves for one power flagged");
ok(worldTurnProblems({ moves: [{ power: "earth-accord", move: "Accord reinforcements arrive this month at Chryse." }] }, w).some((p) => /Earth is months away/.test(p)), "instant Earth reaction flagged");
ok(worldTurnProblems({ moves: [{ power: "corvane", move: "Julian sends Rourke to Phlegra." }], leaks: [{ text: "x", channel: "gossip" }] }, w).length === 0, "a sane reply passes");

console.log("== apply ==");
const W = structuredClone(w); const rand = monthRand(W.seed, "2110-04");
const g0 = W.pressures.earthGrip["Corvane Arcadia"];
const res = applyWorldTurn(W, {
  summary: "s", moves: [{ power: "corvane", move: "Julian presses Phlegra." }, { power: "earth-accord", move: "Orders Okafor-Price to audit Corvane." }, { power: "saints", move: "The Saints vent the air of a rival camp." }],
  pressures: { earthGrip: { "Corvane Arcadia": 50 }, marsSentiment: 2, colonyRelations: { "Utopia settlements__Corvane Arcadia": -3 } },
  clocks: [{ id: "phlegra", ticks: 5 }, { id: "new-thing", label: "Something new", max: 6, ticks: 1 }],
  entities: [{ id: "crawl-corvane", to: "Hellas Planitia" }, { id: "storm-x", kind: "storm", label: "Storm", to: "Noachis Terra" }],
  events: [{ day: 3, where: "Phlegra", text: "A claim duel." }],
  leaks: [{ day: 10, text: "Talk of a duel at Phlegra.", channel: "gossip", where: "Phlegra Montes", kind: "incident", reliability: 0.5 }, { day: 11, text: "bad", channel: "carrier-pigeon" }],
  incoming: [{ where: "Corvane Arcadia", text: "A recruiter for Phlegra comes through the yards.", urgency: "medium" }],
}, { month: "2110-03", key: "2110-04", geo, rand });
ok(W.pressures.earthGrip["Corvane Arcadia"] === g0 + 6, "earth grip delta clamped to +6");
ok(W.orders.length === 1 && W.orders[0].arrives >= "2110-05-14", "Earth move became an order arriving months later");
ok(!W.powers.saints.lastMoves.length, "Air Rule break not applied");
ok(W.clocks.find((c) => c.id === "phlegra").ticks <= w.clocks.find((c) => c.id === "phlegra").ticks + 2, "clock tick clamped");
ok(W.clocks.some((c) => c.id === "new-thing"), "new clock opened");
const cr = W.entities["crawl-corvane"]; ok(distanceKm(w.entities["crawl-corvane"].pos, cr.pos) <= 60 * 31 + 1, "crawler moved no further than a month's crawl");
ok(W.entities["storm-x"] && W.entities["storm-x"].pos, "new storm entity placed");
ok(res.leaks.length === 1 && res.leaks[0].date === "2110-03-10", "leaks normalised, bad channel dropped");
ok(W.incoming.length === 1, "incoming stored");

console.log("== drift ==");
const D = structuredClone(w);
for (const key of ["2110-04", "2110-05", "2110-06"]) { const r = monthRand(D.seed, key); applyWorldTurn(D, driftTurn(D, prevMonth(key), r, { geo }), { month: prevMonth(key), key, geo, rand: r, source: "drift" }); }
ok(JSON.stringify(D.pressures) !== JSON.stringify(w.pressures), "drift changes pressures");
ok(D.history.length === 3, "drift recorded three months");
const D2 = structuredClone(w);
for (const key of ["2110-04", "2110-05", "2110-06"]) { const r = monthRand(D2.seed, key); applyWorldTurn(D2, driftTurn(D2, prevMonth(key), r, { geo }), { month: prevMonth(key), key, geo, rand: r, source: "drift" }); }
ok(JSON.stringify(D) === JSON.stringify(D2), "drift is deterministic");

console.log("== leak filter (fog of war) ==");
const hand = sourceProfile(state(), geo);
ok(hand.tier === "hand" && !hand.undercurrent, "a crew hand: hand tier, no Undercurrent");
const L = (o) => ({ date: "2110-03-10", about: "x", text: "something", kind: "incident", channel: "gossip", where: "Corvane Arcadia", reliability: 0.7, ...o });
const r = () => 0.1;
let x = routeLeak(L({ where: "Corvane prospect camp" }), hand, { geo, rand: r });
ok(x && x.item.source === "rumour" && x.item.reliability <= 0.6, "local gossip reaches a hand as rumour");
ok(x && x.item.marker && x.item.marker.view === "ground" && x.item.marker.lon >= 0 && x.item.marker.lon < 360 && x.item.marker.radiusKm > 0, "rumour has a fuzzy ground marker");
ok(!routeLeak(L({ where: "Concord lease" }), sourceProfile(state({ job: { id: "ice", label: "Ice works" } }), geo), { geo, rand: r }), "far gossip does not reach a stay-at-home hand");
ok(!routeLeak(L({ channel: "official" }), hand, { geo, rand: r }), "official dispatch does not reach a hand");
ok(!routeLeak(L({ channel: "undercurrent" }), hand, { geo, rand: r }), "Undercurrent chatter needs Undercurrent contacts");
const uc = sourceProfile(state({ complication: { id: "undercurrent", label: "Undercurrent ties" } }), geo);
x = routeLeak(L({ channel: "undercurrent", where: "Medusae haven" }), uc, { geo, rand: r });
ok(x && x.item.source === "undercurrent", "Undercurrent ties hear the network's chatter");
ok(!routeLeak(L({ channel: "company", where: "Corvane Arcadia" }), hand, { geo, rand: () => 0.9 }), "company report does not reach a hand (unlucky roll)");
const boss = sourceProfile(state({ stats: { standing: 55, renown: 10 } }), geo);
x = routeLeak(L({ channel: "company", power: "corvane", where: "Phlegra Montes" }), boss, { geo, rand: r });
ok(boss.tier === "boss" && x && x.item.source === "report" && x.item.marker.view === "ground", "a boss gets company reports as dated points");
const council = sourceProfile(state({ stats: { standing: 80, renown: 30 } }), geo);
x = routeLeak(L({ channel: "official", where: "Accord state colony" }), council, { geo, rand: r });
ok(council.tier === "council" && x && x.item.source === "report", "council level gets official dispatches");
const withClerk = sourceProfile(state({}, { people: { a: { name: "Ada Clerk", role: "Refinery clerk", ring: "circle", status: "alive" } } }), geo);
x = routeLeak(L({ channel: "official", where: "Corvane Arcadia" }), withClerk, { geo, rand: r });
ok(x && x.item.source === "told", "a clerk in the circle passes on local dispatches as told");
x = routeLeak(L({ kind: "band", channel: "gossip", where: "Corvane Arcadia" }), hand, { geo, rand: r });
ok(x && x.item.source === "seen" && x.item.marker.radiusKm <= 10, "something visible right where the player is: seen, solid");
x = routeLeak(L({ channel: "earth", origin: "earth", kind: "news", where: "", date: sil.starts }), hand, { geo, rand: r });
ok(x && x.item.source === "news" && x.deliverAt > sil.ends && x.earth, "Earth news is delayed past the Silence");
ok(x.item.marker && x.item.marker.view === "system" && x.item.marker.body === "Earth", "Earth news gets a system marker on Earth");
x = routeLeak(L({ channel: "public", kind: "convoy", where: "Phobos", route: { from: "Luna", to: "Mars", depart: "2110-03-29", arrive: "2110-09-05" } }), hand, { geo, rand: r });
ok(x && x.item.marker.view === "system" && x.item.marker.route.from === "Luna" && x.item.marker.body === "Phobos", "convoy news carries a system route marker");
const { due, keep } = duePending([{ deliverAt: "2110-03-05", earth: false }, { deliverAt: "2112-04-01", earth: false }, { deliverAt: sil.starts, earth: true }], sil.starts);
ok(due.length === 1 && keep.length === 2, "duePending holds Earth items during the Silence and future items");
for (const m of [x.item.marker]) ok(BODIES.includes(m.body) && INTEL_KINDS.includes(x.item.kind), "marker body and kind are from the shared lists");

console.log("== storyteller bridge ==");
const SW = structuredClone(w); SW.colonies["Corvane Arcadia"].stats.stability = 30; SW.colonies["Corvane Arcadia"].groups["debt-workers"].mood = 20;
SW.incoming.push({ id: "i1", where: "Corvane Arcadia", text: "A recruiter arrives.", urgency: "low", expires: "2110-12-01", offered: 0 }, { id: "i2", where: "Concord lease", text: "FAR AWAY", urgency: "low", expires: "2110-12-01", offered: 0 });
const sec = storytellerSection(state(), SW, geo, { prof: hand });
ok(sec && /BACKGROUND THE CHARACTER DOES NOT KNOW/.test(sec.text) && /recruiter/.test(sec.text) && !/FAR AWAY/.test(sec.text), "section marks background and only offers nearby situations");
ok(!/\d{2,}\/100|stability|earthGrip|grip \d/i.test(sec.text), "section carries no hidden numbers");
const PW = structuredClone(w); const st = state();
const tags = notePlayerEffects(PW, st, { action: "I talk the crew into a slowdown and organise a petition", reply: { statChanges: {} }, geo });
ok(tags.includes("labour") && PW.colonies["Corvane Arcadia"].groups["debt-workers"].mood < w.colonies["Corvane Arcadia"].groups["debt-workers"].mood, "player labour action nudges the debt-workers' mood");
ok(/slowdown/.test(playerSummary({ ...st, log: [{ t: "2110-03-02", kind: "player", text: "organise a slowdown" }] }, PW)), "player summary carries recent actions");
const prompt = worldTurnPrompt({ world: w, canonDigest: canon.digest, month: "2110-03", player: "P", calendarNote: calendarNote("2110-03", w) });
ok(/SIMULATE MONTH: 2110-03/.test(prompt) && /Air Rule/.test(prompt) && prompt.length < 44000, `world prompt built (${prompt.length} chars; the fleet roster adds ~3.6 KB)`);
ok(scheduledLeaks({ entities: { c: { kind: "convoy", route: { from: "Luna", to: "Mars", depart: "2110-03-29", arrive: "2110-09-05" } } } }, "2110-03").length === 1, "convoy departure leak scheduled");

console.log(fails ? `\nFAILED: ${fails}` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
