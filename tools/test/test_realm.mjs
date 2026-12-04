// Unit tests for Leader mode L3 (src/leader/realm/): districts (seeding, reach, validation, apply, fog),
// structured orders, relations and treaties, Earth letters and the Silence, the month's consequences.
// Run: node tools/test/test_realm.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld } from "../../src/world/seed.js";
import { setCatalog } from "../../src/rules/ships.js";
import { newGame } from "../../src/state/schema.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, notablePlayer, leaderOptions } from "../../src/leader/state.js";
import { mulberry32 } from "../../src/core/rng.js";
import { districtIndex, seedDistricts, sanitizeDistricts, findDistrict, reachOf, validateChange, applyChange, applyWorldDistricts, realmView, roadCheck, stageFor } from "../../src/leader/realm/territory.js";
import { parseRealm, decreeOf, checkOrder, orderText, contextLine, realmOrders } from "../../src/leader/realm/orders.js";
import { ensureRelations, trueAttitude, readAttitude, breakTreaty, answerTreaty, proposeTreaty, sendEarthLetter, cleanDiplomacy, sanitizeRelations } from "../../src/leader/realm/relations.js";
import { leaderSections, applyRealmMonth, finishProjects, worldTerritorySection } from "../../src/leader/realm/month.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const places = J("data/places.json"), people = J("data/people.json");
const canon = { places, people, digest: J("data/canon.json").digest };
setCatalog(J("data/ships.json"));
const idx = districtIndex(J("canon/source/atlas.json"));
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const D = (n) => findDistrict(idx, n);
const H = "HIDDEN-CANARY";

function game(colony = "Corvane Arcadia", leader = "Julian Corvane") {
  const np = leaderOptions(colony, people).find((x) => x.name === leader);
  const s = newGame(notablePlayer(np, colony, np.title), { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: np.title, time: s.time, notable: leader });
  s.world = seedWorld({ canon, time: s.time, seed: 7 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((p) => p.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(3), env: { people, year: 2110 } });
  seedDistricts(s.world, idx);
  ensureRelations(s, mulberry32(5));
  return s;
}

console.log("== seeding from the canon holdings ==");
const s = game();
const W = s.world, rec = (n) => W.districts[D(n).id];
ok(idx.list.length === 369 && D("Phlegra Montes") && D("#57")?.n === "Phlegra Montes" && D("[57]")?.n === "Phlegra Montes", "atlas index: 369 districts; found by name, #id and [id]");
ok(rec("Arcadia Planitia").holder === "corvane" && rec("Arcadia Planitia").stage === "settled" && rec("Erebus Montes").stage === "held", "Corvane: Arcadia Planitia settled (the colony's district), Erebus Montes held");
ok(rec("Zhurong Landing").holder === "zhurong" && rec("Utopia Planitia").holder === "compact" && rec("Bacolor").stage === "held", "Compact ground: Zhurong to its administration, Utopia settled, Bacolor held");
ok(rec("Arsia Mons").holder === "gaias-gate" && rec("Acidalia Mensa").holder === "saints" && rec("Jezero").holder === "federation", "independents and the Federation hold their canon districts");
ok(rec("Phlegra Montes").contested && rec("Phlegra Montes").claimants.join() === "compact,corvane" && !rec("Phlegra Montes").holder, "Phlegra Montes: contested between Compact and Corvane (the 2106 standoff)");
ok(rec("Deuteronilus Mensae").contested && rec("Deuteronilus Mensae").camps, "Deuteronilus Mensae: contested by rival camps");
ok(rec("Medusae Fossae").lawless && !rec("Medusae Fossae").holder, "Medusae Fossae: lawless");
ok(Object.keys(W.districts).length === 15, "only districts with something on record are stored");
const again = JSON.stringify(W.districts); seedDistricts(W, idx);
ok(JSON.stringify(W.districts) === again, "seeding is idempotent");
ok(JSON.stringify(sanitizeDistricts(JSON.parse(again), idx)) === again && Object.keys(sanitizeDistricts({ 9999: {}, 57: { holder: "<b>", stage: "bogus" } }, idx)).join() === "57", "sanitiser keeps good records, drops unknown districts and bad stages");

console.log("== reach and validation ==");
const near = idx.list.filter((d) => !W.districts[d.id]).map((d) => ({ d, km: reachOf(W, idx, "corvane", d).firm })).sort((a, b) => a.km - b.km);
const N1 = near[0].d, FAR = near[near.length - 1].d;
const CN = idx.list.filter((d) => !W.districts[d.id]).map((d) => ({ d, km: reachOf(W, idx, "compact", d).firm })).sort((a, b) => a.km - b.km)[0].d;
ok(near[0].km < 500 && near[near.length - 1].km > 5000, `nearest open district ${N1.n} (${Math.round(near[0].km)} km); farthest ${FAR.n} (${Math.round(near.at(-1).km)} km)`);
ok(reachOf(W, idx, "corvane", D("Phlegra Montes")).firm < 400, "Phlegra is in Corvane's reach from the prospect camp");
const far = validateChange(W, idx, { district: FAR.id, power: "corvane", action: "claim" });
ok(!far.ok && /out of reach/.test(far.reason) && /teleport/.test(far.reason), `a far-away claim is rejected (${far.reason})`);
ok(validateChange(W, idx, { district: N1.id, power: "corvane", action: "claim" }).ok, "a near claim is allowed");
ok(!validateChange(W, idx, { district: N1.id, power: "earth-accord", action: "claim" }).ok, "Earth powers never act on the ground");
ok(/home ground/.test(validateChange(W, idx, { district: "Utopia Planitia", power: "corvane", action: "contest" }).reason || "") || /reach/.test(validateChange(W, idx, { district: "Utopia Planitia", power: "corvane", action: "contest" }).reason), "a colony's home ground can't be contested");
ok(/lawless/.test(validateChange(W, idx, { district: "Medusae Fossae", power: "ash", action: "claim" }).reason), "no registry claims in lawless ground");
ok(/claimed stage|hold the claim/.test(validateChange(W, idx, { district: N1.id, power: "corvane", action: "hold" }).reason), "no outpost (hold) without a claim: one stage a step");
ok(!validateChange(W, idx, { district: N1.id, power: "nobody", action: "claim" }).ok && !validateChange(W, idx, { district: "Nowhere Planitia", power: "corvane", action: "claim" }).ok, "unknown powers and districts are rejected");

console.log("== applying changes ==");
const w2 = JSON.parse(JSON.stringify(W));
applyChange(w2, N1, { power: "compact", action: "survey" }, { date: "2110-03-31", month: "2110-04" });
applyChange(w2, N1, { power: "compact", action: "plan" }, { date: "2110-03-31", month: "2110-04" });
let v = realmView(w2, idx, "corvane");
ok(!v.districts.some((x) => x.id === N1.id), "another power's secret survey and plan are not in the leader's view");
applyChange(w2, N1, { power: "corvane", action: "survey" }, { date: "2110-03-31", month: "2110-04" });
v = realmView(w2, idx, "corvane");
ok(v.districts.find((x) => x.id === N1.id)?.mine === "surveyed" && !JSON.stringify(v.districts.find((x) => x.id === N1.id)).includes("compact"), "the leader sees their own survey; never the other power's");
applyChange(w2, N1, { power: "corvane", action: "claim", registry: "federation" }, { date: "2110-03-31", month: "2110-04" });
ok(w2.districts[N1.id].holder === "corvane" && w2.districts[N1.id].stage === "claimed" && w2.districts[N1.id].registry === "federation" && w2.districts[N1.id].log.at(-1).action === "claim", "a claim on open ground: holder, claimed, registry, public log");
applyChange(w2, N1, { power: "compact", action: "claim", registry: "accord" }, { date: "2110-04-30", month: "2110-05" });
ok(w2.districts[N1.id].holder === "corvane" && w2.districts[N1.id].claimants.includes("compact") && w2.districts[N1.id].contested && !w2.districts[N1.id].planned.length, "a rival claim on held ground: a claimant, contested; the plan is spent");
applyChange(w2, N1, { power: "compact", action: "win" }, { date: "2110-05-31", month: "2110-06" });
ok(w2.districts[N1.id].holder === "compact" && !w2.districts[N1.id].contested, "a win changes the holder");
const ph = JSON.parse(JSON.stringify(w2)); applyChange(ph, D("Phlegra Montes"), { power: "corvane", action: "withdraw" }, { date: "2110-05-31", month: "2110-06" });
ok(ph.districts["57"].holder === "compact" && !ph.districts["57"].contested, "Phlegra: when one side withdraws, the other's claim stands alone");
const wr = applyWorldDistricts(JSON.parse(JSON.stringify(W)), idx, [
  { district: `#${N1.id}`, power: "compact", action: "survey" }, { district: N1.id, power: "compact", action: "claim" },
  { district: FAR.id, power: "compact", action: "claim" }, { district: N1.id, power: "corvane", action: "claim" }, { district: "Arcadia Planitia", power: "earth-accord", action: "contest" },
], { month: "2110-04", date: "2110-04-01", own: "corvane" });
ok(wr.applied.length === 1 && wr.rejected.length === 4 && wr.rejected.some((r) => /one change per district/.test(r.reason)) && wr.rejected.some((r) => /player's power/.test(r.reason)), "world changes: one per district; far, Earth and the player's power rejected");
ok(roadCheck(W, idx, "corvane", D("Arcadia Planitia").id, D("Erebus Montes").id).ok && !roadCheck(W, idx, "corvane", D("Arcadia Planitia").id, N1.id).ok, "roads join two of your own districts, neighbours only");

console.log("== orders ==");
const spec = { action: "claim", district: "57", registry: "federation" };
ok(JSON.stringify(parseRealm(decreeOf(spec))) === JSON.stringify(spec) && parseRealm("realm:gift:accord:5000").amount === 5000 && parseRealm("power") === null, "decree ids round-trip");
ok(/survey it first/.test(checkOrder(s, idx, { action: "claim", district: N1.id, registry: "federation" })), "no claim on unsurveyed ground");
ok(/already filed/.test(checkOrder(s, idx, { action: "claim", district: "57", registry: "federation" })), "Corvane's Phlegra claim is already filed");
ok(/only force/.test(checkOrder(s, idx, { action: "contest", district: D("Medusae Fossae").id, method: "registry" })) && /reach/.test(checkOrder(s, idx, { action: "contest", district: D("Medusae Fossae").id, method: "force" })), "lawless ground: only force, and only within reach");
ok(checkOrder(s, idx, { action: "survey", district: N1.id }) === "" && /out of reach/.test(checkOrder(s, idx, { action: "survey", district: FAR.id })), "survey within reach only");
ok(/already ordered/.test(checkOrder(s, idx, { action: "survey", district: N1.id }, { pending: [{ decree: `realm:survey:${N1.id}` }] })), "no duplicate orders");
ok(/Survey .*map the ice/.test(orderText(s, idx, { action: "survey", district: N1.id })) && /Jezero/.test(orderText(s, idx, spec)), "order lines read as orders");

console.log("== relations ==");
ok(Object.keys(s.leader.relations).length >= 25 && !s.leader.relations.corvane, "a relation for every other power, none for the leader's own");
ok(Object.values(s.leader.relations).every((r) => typeof r.attitude.word === "string" && r.attitude.level >= 0 && r.attitude.level <= 4 && !("value" in r.attitude)), "the leader's relations hold only a read word and a rough level");
ok(Number.isFinite(trueAttitude(W, "compact", "corvane")) && trueAttitude(W, "compact", "corvane") < 40, "true attitudes are hidden in the world (Compact cold to Corvane)");
ok(readAttitude(90, { spread: 0 }).word === "warm" && readAttitude(10, { spread: 0 }).word === "hostile", "readings by level");
const s2 = JSON.parse(JSON.stringify(s));
const t = proposeTreaty(s2.leader.relations.accord, { type: "trade", terms: "ice for parts", month: "2110-04" }); t.with = "accord";
answerTreaty(t, { answer: "accepted", reason: "they want the ice", date: "2110-03-31" });
ok(t.status === "active" && t.since === "2110-03-31", "an accepted proposal becomes an active treaty");
const l0 = { ...s2.leader.legitimacy }, a0 = trueAttitude(s2.world, "accord", "corvane"), r0 = s2.player.stats.renown;
const br = breakTreaty(s2, "accord", t.id, { date: "2110-04-30" });
ok(t.status === "broken" && s2.leader.legitimacy.people === l0.people - 3 && s2.leader.legitimacy.backer === l0.backer - 3 && s2.player.stats.renown === r0 - 5 && trueAttitude(s2.world, "accord", "corvane") === Math.max(0, a0 - 25), `breaking a treaty costs legitimacy, renown and goodwill (${br.text.slice(0, 40)}…)`);
ok(JSON.stringify(sanitizeRelations(s2.leader.relations)).length > 100 && sanitizeRelations({ nobody: {}, accord: { attitude: { level: 9 } } }).accord.attitude.level === 4, "relations sanitiser");
const cd = cleanDiplomacy([{ power: "accord", about: "treaty", answer: "accepted" }, { power: "compact", about: "treaty", answer: "accepted" }, { power: "accord", about: "treaty", answer: "maybe" }], { addressed: new Set(["accord"]) });
ok(cd.out.length === 1 && cd.rejected.length === 2, "diplomacy answers only from powers the leader addressed, with known answers");

console.log("== letters to Earth and the Silence ==");
const L3 = { realm: { outbox: [] } };
const held = sendEarthLetter(L3, { to: "corvane-earth", toName: "Margaret", ask: "ease", text: "ease it", written: "2111-07-10" });
ok(held.sent === "2111-07-22" && /Silence/.test(held.held) && held.reachesEarth > held.sent && held.replyBy > held.answerDue, `a letter written in the Silence leaves after it (${held.sent}); reaches Earth ${held.reachesEarth}; answer about ${held.replyBy}`);
const plain = sendEarthLetter(L3, { to: "corvane-earth", toName: "Margaret", ask: "ease", text: "ease it", written: "2110-04-10" });
ok(plain.sent === "2110-04-10" && !plain.held && (Date.parse(plain.replyBy) - Date.parse(plain.sent)) / 864e5 >= 60, "an ordinary letter takes months for an answer");

console.log("== the month ==");
const s3 = JSON.parse(JSON.stringify(s));
s3.world.districts[N1.id] = { holder: null, stage: null, claimants: [], since: "", contested: false, registry: "", log: [], surveys: ["corvane"], planned: [] };
const orders = [
  { id: "o1", text: "Survey the ground", from: "decree", decree: `realm:survey:${near[1].d.id}` },
  { id: "o2", text: "Claim it", from: "decree", decree: `realm:claim:${N1.id}:federation` },
  { id: "o3", text: "Claim far", from: "decree", decree: `realm:claim:${FAR.id}:accord` },
  { id: "o4", text: "Propose a trade treaty to the Accord: ice for parts", from: "decree", decree: "realm:treaty:accord:trade" },
  { id: "o5", text: "Write to Earth", from: "decree", decree: "realm:quota:corvane-earth:ease" },
  { id: "o6", text: "Take Medusae", from: "decree", decree: `realm:contest:${D("Erebus Montes").id}:force` },
];
const sec = leaderSections(s3, idx, orders);
ok(sec.context.length === 6 && /REALM ORDER 3: claim/.test(sec.context[2]) && /NOT POSSIBLE/.test(sec.context[2]) && /out of reach/.test(sec.context[2]), "order context: far claim flagged NOT POSSIBLE for the storyteller");
ok(/True attitudes/.test(sec.relations) && /accord: true \d+/.test(sec.relations) && /#57 Phlegra Montes/.test(sec.realm), "the hidden sections carry districts and true attitudes for the storyteller only");
ok(realmOrders(orders).length === 6, "realm orders recognised");
const tre0 = s3.world.colonies["Corvane Arcadia"].economy.treasury;
const res = applyRealmMonth(s3, idx, {
  actions: realmOrders(orders).map((x) => ({ n: x.n, orderId: x.order.id, spec: x.spec, text: x.order.text })),
  r: { outcomes: orders.map((o) => ({ id: o.id, status: "done" })), envoys: [], world: {
    districts: [{ district: `#${near[2].d.id}`, power: "compact", action: "survey" }, { district: `#${CN.id}`, power: "compact", action: "claim", registry: "accord" }, { district: `#${N1.id}`, power: "corvane", action: "win" }],
    diplomacy: [{ power: "accord", about: "treaty", answer: "accepted", reason: "Okafor-Price wants the ice", shift: 3 }, { power: "compact", about: "treaty", answer: "accepted" }] } },
  month: "2110-03", key: "2110-04", rand: mulberry32(2),
});
ok(stageFor(s3.world.districts[near[1].d.id], "corvane") === "surveyed" && s3.world.districts[N1.id].holder === "corvane" && s3.world.districts[N1.id].registry === "federation", "survey and claim orders applied");
ok(!s3.world.districts[FAR.id] && res.rejected.some((x) => /out of reach/.test(x)), "the far-away claim was rejected and nothing changed");
ok(s3.world.districts[CN.id].holder === "compact" && res.intel.some((i) => /Registry notice \(Chryse\)/.test(i.text) && i.about === CN.n), "another power's public district change applied and noticed");
ok(!res.intel.some((i) => /survey/i.test(i.text)), "another power's secret survey makes no notice");
ok(s3.leader.relations.accord.treaties.at(-1).status === "active" && !s3.leader.relations.compact.treaties.length, "the treaty answer recorded; an unasked power's answer dropped");
ok(s3.leader.realm.outbox.length === 1 && s3.leader.realm.outbox[0].sent === "2110-03-10", "the quota letter left for Earth");
ok(s3.world.colonies["Corvane Arcadia"].economy.treasury < tre0, "territory costs were charged");
ok(res.rejected.some((x) => /Erebus/.test(x)), "contesting your own uncontested ground is refused");
// a month later the outpost project finishes the hold
const col = s3.world.colonies["Corvane Arcadia"];
col.projects.push({ id: `outpost-${N1.id}`, name: "Outpost", months: 3, progress: 3, cost: 1200, status: "done", started: "2110-04" });
finishProjects(s3, idx, { key: "2110-07" });
ok(s3.world.districts[N1.id].stage === "held" && s3.world.districts[N1.id].outpost, "a finished outpost holds the ground");
ok(/Districts on record/.test(worldTerritorySection(W, idx)) && /SECRET|surveyed by/.test(worldTerritorySection(w2, idx)), "person-mode world turn: territory section (hidden)");

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
