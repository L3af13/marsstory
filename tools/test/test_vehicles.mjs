// Unit tests for vehicles (src/rules/vehicles.js, src/vehicles/leader.js, src/vehicles/person.js): parsing the
// canon "Vehicles" strings, seeding every colony, invariants, monthly wear, the storyteller's clamps, the
// fleet's effect on the leader's colony, structured orders (validation, apply, schedules), the prompt
// sections, fog (own colony only) and the person-mode vehicle. Run: node tools/test/test_vehicles.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld } from "../../src/world/seed.js";
import { setCatalog as setShips } from "../../src/rules/ships.js";
import * as V from "../../src/rules/vehicles.js";
import { newGame } from "../../src/state/schema.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, notablePlayer, leaderOptions } from "../../src/leader/state.js";
import { ensureRelations } from "../../src/leader/realm/relations.js";
import { mulberry32 } from "../../src/core/rng.js";
import { convoys } from "../../src/world/schedule.js";
import { fleetView, leaderSection, contextLine, vehicleActions, applyVehicleMonth, orderEnv, vehicleDecrees, ownMarkers, worldWear } from "../../src/vehicles/leader.js";
import { jobVehicle, storyName, makeVehicle, applyTurnVehicle, personSection, visibleVehicle, sanitizeVehicle, storyMentions } from "../../src/vehicles/person.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const places = J("data/places.json"), people = J("data/people.json");
const canon = { places, people, digest: J("data/canon.json").digest };
setShips(J("data/ships.json"));
V.setCatalog(J("data/vehicles.json"));
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const E = (col, t) => V.entryOf(col.vehicles, t);
const inv = (e) => e.count === V.CONDS.reduce((s, k) => s + e.condition[k], 0) && e.count === V.ASSIGN.reduce((s, k) => s + e.assigned[k], 0) && V.working(e) <= V.workable(e) && V.ASSIGN.every((k) => e.assigned[k] >= 0);

function game(colony = "Corvane Arcadia", leader = "Julian Corvane") {
  const np = leaderOptions(colony, people).find((x) => x.name === leader);
  const s = newGame(notablePlayer(np, colony, np.title), { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: np.title, time: s.time, notable: leader });
  s.world = seedWorld({ canon, time: s.time, seed: 7 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((p) => p.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(3), env: { people, year: 2110 } });
  ensureRelations(s, mulberry32(5));
  V.ensureFleets(s.world, places, s.world.seed);
  return s;
}
const result = (orders, statuses = {}, extra = {}) => ({ outcomes: orders.map((o, i) => ({ n: i + 1, id: o.id, text: o.text, status: statuses[i + 1] || "done" })), raw: extra.raw || {}, world: extra.world || {} });
const addOrder = (s, x) => { const env = orderEnv(s); const o = { id: "o" + Math.random().toString(36).slice(2, 7), text: V.orderText(x, env), from: "decree", decree: V.decreeOf(x) }; s.leader.orders.push(o); return o; };

console.log("== parsing the canon strings ==");
const p1 = V.parseVehicles("18 crawlers, 3 tiltrotors, 3 thrummers, 1 skyhook, escort ships in orbit");
ok(JSON.stringify(p1.items.map((x) => [x.type, x.count])) === JSON.stringify([["crawler", 18], ["tiltrotor", 3], ["thrummer", 3], ["skyhook", 1]]) && p1.unparsed[0] === "escort ships in orbit", "Corvane Arcadia: counts parsed; ships left out");
const p2 = V.parseVehicles("Patched rovers, 1 old thrummer");
ok(p2.items[0].type === "rover" && p2.items[0].count === null && p2.items[0].adj.includes("patched") && p2.items[1].count === 1 && p2.items[1].adj.includes("old"), "Gaia's Gate: 'Patched rovers' (no count), '1 old thrummer'");
const p3 = V.parseVehicles("Exoframes, construction rovers, heavy lifters on contract");
ok(p3.hired.includes("skyhook") && p3.unparsed.includes("Exoframes") && p3.items.length === 1 && p3.items[0].type === "rover", "Bustani: heavy lifters on contract are hired, exoframes are not vehicles");
ok(V.parseVehicles("Lifters, road trains").items.map((x) => x.type).join() === "roadtrain" && V.parseVehicles("None").items.length === 0, "launch-field Lifters are not vehicles; 'None' is nothing");
ok(V.parseVehicles("Rovers, 2 tiltrotors, storm-rated crawlers").items.find((x) => x.type === "crawler").adj.includes("storm-rated"), "storm-rated crawlers keep their tag");

console.log("== seeding every colony ==");
const s = game();
const W = s.world, own = W.colonies["Corvane Arcadia"];
ok(Object.values(W.colonies).every((c) => Array.isArray(c.vehicles) && c.fleet?.base), `every colony has a fleet (${Object.keys(W.colonies).length})`);
ok(E(own, "crawler").count === 18 && E(own, "tiltrotor").count === 3 && E(own, "thrummer").count === 3 && E(own, "skyhook").count === 1, "Arcadia: 18 crawlers, 3 tiltrotors, 3 thrummers, 1 skyhook (canon)");
ok(E(own, "crawler").assigned.ice === 18 && E(own, "roadtrain").assigned.hauling === 2, "crawlers seeded on the ice, road trains hauling");
const gg = W.colonies["Gaia's Gate"];
ok(E(gg, "rover").condition.patched >= 3 && E(gg, "thrummer").count === 1 && E(gg, "rover").condition.new === 0, "Gaia's Gate: mostly patched rovers, one old thrummer");
ok(E(W.colonies["Concord lease"], "crawler").stormRated && E(W.colonies["Utopia settlements"], "crawler").count === 12 && E(W.colonies["Utopia settlements"], "roadtrain").count === 4, "Concord's storm-rated crawlers; Utopia 12 crawlers and its road trains");
ok(W.colonies.Bustani.fleet.hired.includes("skyhook") && !E(W.colonies.Bustani, "skyhook"), "Bustani hires its heavy lifters");
ok(Object.values(W.colonies).every((c) => c.vehicles.every(inv)), "invariants hold everywhere");
ok(V.assess(own).lines[0].k === "ok" && V.assess(own).ratio.ice === 1, "canon start: the fleet covers the colony's needs (ice 100%)");
const before = JSON.stringify(W.colonies);
V.ensureFleets(W, places, W.seed);
ok(JSON.stringify(W.colonies) === before, "ensureFleets is idempotent");
const old = JSON.parse(before); for (const c of Object.values(old)) { delete c.vehicles; delete c.fleet; }
V.ensureFleets({ colonies: old }, places, W.seed);
ok(JSON.stringify(old) === before, "an old save without fleets gets the same fleets on load");
const dirty = { vehicles: [{ type: "crawler", count: 5, condition: { new: 9 }, assigned: { ice: 7, repair: -2 } }, { type: "zeppelin", count: 2 }, { type: "crawler", count: 1 }], fleet: { base: { ice: "x" }, repairs: [{ type: "rover", n: 1 }, { type: "nope" }] } };
V.sanitizeFleet(dirty);
ok(dirty.vehicles.length === 1 && inv(dirty.vehicles[0]) && dirty.vehicles[0].assigned.ice === 5 && dirty.fleet.repairs.length === 1 && dirty.fleet.base.ice === 0, "sanitizer: unknown types and duplicates dropped, invariants restored");

console.log("== invariants and wear ==");
const e = V.emptyEntry("crawler"); e.count = 10; e.condition = { new: 2, worn: 2, patched: 2, broken: 4 }; e.assigned.ice = 10; V.settle(e);
ok(e.assigned.ice === 6 && e.assigned.idle === 4 && inv(e), "broken machines can't work: they drop to idle");
const wearRun = (seed, storm, rated = false) => { const x = JSON.parse(JSON.stringify(E(own, "crawler"))); if (rated) x.stormRated = true; const r = mulberry32(seed); let broke = 0, steps = 0; for (let m = 0; m < 24; m++) for (const ev of V.wear(x, { storm, rand: r })) { steps += ev.n; if (ev.to === "broken") broke += ev.n; } const score = x.condition.worn + 2 * x.condition.patched + 3 * x.condition.broken; return { steps, broke, score, x }; };
const w1 = wearRun(11, false), w1b = wearRun(11, false);
const avg = (storm, rated) => { let t = 0; for (let k = 1; k <= 30; k++) t += wearRun(k, storm, rated).score; return Math.round(t / 30); };
const w0 = { score: avg(false, false) }, w2 = { score: avg(true, false) }, w3 = { score: avg(true, true) };
ok(JSON.stringify(w1) === JSON.stringify(w1b), "wear is deterministic for a seed");
ok(w1.steps > 5 && w1.steps < 40 && inv(w1.x), `two years of wear on 18 crawlers: ${w1.steps} condition steps, ${w1.broke} broke down`);
ok(w2.score > w0.score && w3.score < w2.score, `storm season wears harder (damage ${w0.score} -> ${w2.score}); storm-rated machines don't feel it (${w3.score})`);
const patched = V.emptyEntry("rover"); patched.count = 40; patched.condition.patched = 40; patched.assigned.patrol = 40; V.settle(patched);
const fresh = V.emptyEntry("rover"); fresh.count = 40; fresh.condition.new = 40; fresh.assigned.patrol = 40; V.settle(fresh);
const r9 = mulberry32(9), r10 = mulberry32(9);
const bp = V.wear(patched, { rand: r9 }).reduce((s, x) => s + x.n, 0), bf = V.wear(fresh, { rand: r10 }).reduce((s, x) => s + x.n, 0);
ok(bp > bf, `patched machines break down more (${bp} vs ${bf} of 40)`);
const npc = JSON.parse(JSON.stringify(W.colonies["Utopia settlements"]));
for (let m = 0; m < 36; m++) worldWear({ colonies: { U: npc } }, { month: "2110-0" + ((m % 9) + 1), rand: mulberry32(m) });
ok(npc.vehicles.every(inv) && E(npc, "crawler").assigned.ice >= 8, `colonies nobody plays patch themselves up (after 3 years: ${E(npc, "crawler").assigned.ice} crawlers still on the ice)`);

console.log("== the storyteller's clamps ==");
const c1 = V.cleanReply({ losses: [{ type: "crawler", n: 9, cause: "breakdown" }, { type: "thrummer", n: 1, cause: "raid" }, { type: "rover", n: 1, cause: "storm" }, { type: "zeppelin", n: 3 }], salvage: [{ type: "rover", n: 5, condition: "new" }, { type: "skyhook", n: 1 }] }, own, { storm: false });
ok(c1.losses.length === 1 && c1.losses[0].n === 2, `9 crawlers lost in a month cut to ${c1.losses[0]?.n} (1 in 8)`);
ok(c1.dropped.some((d) => /raid on thrummers/.test(d)) && c1.dropped.some((d) => /storm loss/.test(d)), "no raids on flyers; no storm losses outside storm season");
ok(c1.salvage.length === 1 && c1.salvage[0].n === 2 && c1.salvage[0].condition === "broken", "salvage: at most 2 ground units, never new");
const c2 = V.cleanReply({ losses: [{ type: "rover", n: 1, cause: "storm" }] }, own, { storm: true });
ok(c2.losses.length === 1, "storm losses are allowed in storm season");
const tmp = JSON.parse(JSON.stringify(own));
const notes = V.applyReply(tmp, V.cleanReply({ losses: [{ type: "roadtrain", n: 1, cause: "raid", where: "Amazonis" }], damaged: [{ type: "crawler", n: 2 }] }, tmp, {}), mulberry32(1));
ok(E(tmp, "roadtrain").count === 1 && notes.some((n) => /dustrider raiders \(Amazonis\)/.test(n)) && tmp.vehicles.every(inv), "a raid takes a road train off the run");

console.log("== effects on the leader's colony ==");
const fx = JSON.parse(JSON.stringify(own));
fx.stats.deuterium = 5; fx.stats.waterReserveDays = 80;
const cr = E(fx, "crawler"); cr.assigned.ice = 9; cr.assigned.idle = 9; V.settle(cr);
const ef = V.applyEffects(fx);
ok(ef.deltas.deuterium < 0 && ef.deltas.deuterium >= -0.3 && ef.notes.some((n) => /deuterium output fell/.test(n)), `half the crawlers off the ice: deuterium ${ef.deltas.deuterium} (at most -0.3 a month)`);
ok(ef.deltas.waterReserveDays === -2, "and the melt plant is short: water -2 days");
ok(V.assess(fx).lines[0].text.startsWith("Ice output is limited by crawlers"), "summary: 'Ice output is limited by crawlers'");
let d = 5; for (let m = 0; m < 12; m++) { fx.stats.deuterium = d; V.applyEffects(fx); d = fx.stats.deuterium; }
ok(d >= 2.6 && d <= 2.9, `a year at half the ice settles near half output plus slack (${d})`);
const fx2 = JSON.parse(JSON.stringify(own)); E(fx2, "roadtrain").assigned.hauling = 0; E(fx2, "roadtrain").assigned.idle = 2; E(fx2, "rover").assigned.hauling = 0; V.settle(E(fx2, "rover")); V.settle(E(fx2, "roadtrain"));
const t0 = fx2.economy.treasury, ef2 = V.applyEffects(fx2);
ok(ef2.deltas.treasury < 0 && ef2.deltas.treasury >= -12000 && fx2.economy.treasury === t0 + ef2.deltas.treasury && ef2.deltas.stability === -1, `no hauling: hired haulage ${ef2.deltas.treasury} marks, store shelves thin`);
const fx3 = JSON.parse(JSON.stringify(own)); const fx3b = JSON.parse(JSON.stringify(fx3.stats)); const ef3 = V.applyEffects(fx3);
ok(JSON.stringify(fx3.stats) === JSON.stringify(fx3b) && !ef3.notes.length, "the canon fleet changes nothing (equilibrium)");
ok(!V.assess({ vehicles: [], fleet: { base: {} } }).lines.some((l) => l.k === "ice"), "no ice fleet, no ice line");

console.log("== orders: validation ==");
const env = orderEnv(s);
const chk = (x) => V.checkOrder(x, env);
ok(V.parseOrder("veh:move:crawler:3:idl:ice")?.to === "ice" && V.parseOrder("veh:fly:crawler:1") === null && V.parseOrder("veh:buy:crawler:2:mars") === null, "decree ids parse; bad ones don't");
const all = [{ action: "move", type: "tiltrotor", n: 12, from: "construction", to: "survey" }, { action: "lend", type: "roadtrain", n: 12, power: "khatri-mansour" }, { action: "buy", type: "tiltrotor", n: 12, yard: "utopia" }, { action: "repair", type: "crawler", n: 12 }];
ok(all.every((x) => V.decreeOf(x).length <= 40 && JSON.stringify(V.parseOrder(V.decreeOf(x))) === JSON.stringify(x)), "decree ids round-trip and stay within 40 chars");
ok(/only 0 crawlers are idle/.test(chk({ action: "move", type: "crawler", n: 2, from: "idle", to: "ice" })), "can't move idle crawlers that aren't there");
ok(/can't do that work/.test(chk({ action: "move", type: "crawler", n: 2, from: "ice", to: "patrol" })), "crawlers don't patrol");
ok(chk({ action: "move", type: "crawler", n: 2, from: "ice", to: "idle" }) === "", "parking crawlers is allowed");
ok(/nothing to repair/.test(chk({ action: "repair", type: "skyhook", n: 1 })) && chk({ action: "repair", type: "crawler", n: 2 }) === "", "repairs: a new skyhook needs none; worn crawlers can be overhauled");
ok(/shops can take 6 more/.test(chk({ action: "repair", type: "crawler", n: 8 })), `repairs: the shops have ${V.shopSlots(own)} bays`);
ok(/don't build thrummers/.test(chk({ action: "buy", type: "thrummer", n: 1, yard: "arcadia" })) && chk({ action: "buy", type: "thrummer", n: 1, yard: "earth" }) === "", "thrummers come from Earth, not the crawler yards");
ok(chk({ action: "build", type: "crawler", n: 1 }) === "" && /yard doesn't build/.test(chk({ action: "build", type: "tiltrotor", n: 1 })), "Arcadia's yard builds crawlers, not tiltrotors");
ok(/Earth is months away/.test(chk({ action: "lend", type: "rover", n: 1, power: "earth-accord" })) && /arming raiders/.test(chk({ action: "sell", type: "rover", n: 1, power: "ash" })), "no lending to Earth or to dustriders");
ok(chk({ action: "lend", type: "rover", n: 2, power: "gaias-gate" }) === "", "lend rovers to Gaia's Gate");
const s2 = game("Gaia's Gate", "Rook Hale");
ok(/you have no yard/.test(V.checkOrder({ action: "build", type: "rover", n: 1 }, orderEnv(s2))) && /treasury can't cover/.test(V.checkOrder({ action: "buy", type: "crawler", n: 1, yard: "earth" }, orderEnv(s2))), "Gaia's Gate: no yard; a crawler from Earth is beyond its treasury");
const dv = V.earthDelivery("2110-03-31", convoys());
ok(dv && dv.depart > "2110-05-30" && dv.arrive > dv.depart && dv.arrive >= "2112-01-01", `from Earth: misses the convoy that just left, rides the next (${dv?.depart} -> lands ${dv?.arrive})`);

console.log("== orders: the month ==");
const sm = game();
const om = E(sm.world.colonies["Corvane Arcadia"], "crawler");
om.condition = { new: 6, worn: 8, patched: 2, broken: 2 }; V.settle(om);
const o1 = addOrder(sm, { action: "move", type: "crawler", n: 2, from: "ice", to: "idle" });
const o2 = addOrder(sm, { action: "repair", type: "crawler", n: 2 });
const o3 = addOrder(sm, { action: "buy", type: "rover", n: 4, yard: "arcadia" });
const o4 = addOrder(sm, { action: "buy", type: "skyhook", n: 1, yard: "earth" });
const o5 = addOrder(sm, { action: "lend", type: "rover", n: 2, power: "gaias-gate" });
const o6 = addOrder(sm, { action: "build", type: "crawler", n: 1 });
const o7 = addOrder(sm, { action: "sell", type: "thrummer", n: 1, power: "gaias-gate" });
ok(sm.leader.orders.every((o) => o.text && o.decree.startsWith("veh:")), "order texts written from the structure");
const acts = vehicleActions(sm.leader.orders);
const lines = acts.map((a) => contextLine(sm, a));
ok(acts.length === 7 && lines.every((l) => /^VEHICLE ORDER \d: /.test(l)) && !lines.some((l) => /NOT POSSIBLE/.test(l)), "one VEHICLE ORDER context line each");
const sec = leaderSection(sm);
ok(sec.length <= 1500, `leader section ${sec.length} chars (<= 1.5 KB)`);
ok(!/Utopia|Gaia's Gate|Bountiful|Zhurong/.test(sec), "the section carries only the leader's own fleet");
const tre0 = sm.world.colonies["Corvane Arcadia"].economy.treasury, gg0 = E(sm.world.colonies["Gaia's Gate"], "thrummer").count;
const res = applyVehicleMonth(sm, { actions: acts, r: result(sm.leader.orders, { 6: "failed" }), month: "2110-03", key: "2110-04", rand: mulberry32(2) });
const oc = sm.world.colonies["Corvane Arcadia"];
ok(res.applied.length === 6 && !res.rejected.length, `six orders applied, the failed build is not (${res.rejected.join(" | ")})`);
ok(E(oc, "crawler").assigned.repair === 2 && oc.fleet.repairs[0].done === "2110-06" && oc.fleet.repairs[0].conds.broken === 2, "two broken crawlers in the shop until June (broken: two months)");
ok(oc.fleet.deliveries.length === 2 && oc.fleet.deliveries.find((d) => d.type === "rover").arrive === "2110-05" && oc.fleet.deliveries.find((d) => d.type === "skyhook").arrive >= "2112-01", "rovers due from the yard next month; the skyhook rides the next convoy");
ok(oc.fleet.lent[0].power === "gaias-gate" && oc.fleet.lent[0].back === "2110-07" && E(oc, "rover").count === 9, "two rovers lent to Gaia's Gate until July");
ok(E(oc, "thrummer").count === 2 && E(sm.world.colonies["Gaia's Gate"], "thrummer").count === gg0 + 1, "a thrummer sold: Gaia's Gate's (hidden) fleet has it");
ok(oc.economy.treasury < tre0 && res.notes.some((n) => /Bought 4 rovers/.test(n)), `costs charged (${tre0} -> ${oc.economy.treasury})`);
ok(!oc.projects.some((p) => /Build/.test(p.name)), "the failed build laid nothing down");
ok(oc.vehicles.every(inv), "invariants after the month");
// next month: the repairs aren't due yet, the rovers arrive; then the repairs come back
const r2 = applyVehicleMonth(sm, { actions: [], r: result([]), month: "2110-04", key: "2110-05", rand: mulberry32(3) });
ok(E(oc, "crawler").assigned.repair === 2 && !r2.notes.some((n) => /back from the shop/.test(n)), "after one month the broken crawlers are still in the shop");
ok(r2.notes.some((n) => /4 new rovers delivered/.test(n)), "the rovers arrived");
const r3 = applyVehicleMonth(sm, { actions: [], r: result([]), month: "2110-05", key: "2110-06", rand: mulberry32(4) });
ok(E(oc, "crawler").assigned.repair === 0 && r3.notes.some((n) => /2 crawlers back from the shop, overhauled and on the ice/.test(n)), "two months in the shop: the crawlers come back overhauled, onto the ice");
// a partial order moves half
const sp = game(); const op = addOrder(sp, { action: "move", type: "crawler", n: 4, from: "ice", to: "idle" });
applyVehicleMonth(sp, { actions: vehicleActions(sp.leader.orders), r: result(sp.leader.orders, { 1: "partial" }), month: "2110-03", key: "2110-04", rand: mulberry32(4) });
ok(E(sp.world.colonies["Corvane Arcadia"], "crawler").assigned.idle >= 2 && E(sp.world.colonies["Corvane Arcadia"], "crawler").assigned.ice <= 16, "a partial order moves half");
// impossible at the month's end (the treasury emptied): rejected with the reason
const sx = game(); addOrder(sx, { action: "buy", type: "crawler", n: 2, yard: "arcadia" }); sx.world.colonies["Corvane Arcadia"].economy.treasury = 100;
const rx = applyVehicleMonth(sx, { actions: vehicleActions(sx.leader.orders), r: result(sx.leader.orders), month: "2110-03", key: "2110-04", rand: mulberry32(4) });
ok(rx.rejected.some((x) => /treasury can't cover/.test(x)) && !sx.world.colonies["Corvane Arcadia"].fleet.deliveries.length, "re-checked at the month's end: no marks, no crawlers");
// the storyteller's losses, and other colonies' hidden changes
const sl = game(); const ut0 = E(sl.world.colonies["Utopia settlements"], "crawler").count;
const rl = applyVehicleMonth(sl, { actions: [], r: result([], {}, { raw: { vehicles: { losses: [{ type: "roadtrain", n: 5, cause: "raid", where: "Amazonis" }] } }, world: { vehicles: [{ colony: "Utopia settlements", type: "crawler", n: -9, why: "x" }, { colony: "Corvane Arcadia", type: "crawler", n: -2 }] } }), month: "2110-03", key: "2110-04", rand: mulberry32(5) });
ok(E(sl.world.colonies["Corvane Arcadia"], "roadtrain").count === 1 && rl.notes.some((n) => /raiders/.test(n)), "a raid costs one road train (5 claimed, clamped to 1)");
ok(E(sl.world.colonies["Utopia settlements"], "crawler").count === ut0 - 2 && E(sl.world.colonies["Corvane Arcadia"], "crawler").count === 18, "other colonies change by at most 2; the leader's own colony never through world.vehicles");

console.log("== fog, decrees and markers ==");
for (const [n, c] of Object.entries(sm.world.colonies)) if (n !== "Corvane Arcadia") for (const x of c.vehicles) { x.count = 987; x.condition.worn = 987; }
const fv = fleetView(sm);
ok(fv.colony === "Corvane Arcadia" && fv.list.length === oc.vehicles.length && fv.total === V.totalCount(oc.vehicles), "fleetView is the leader's colony");
ok(!JSON.stringify(fv).includes("987"), "fleetView holds nothing of other colonies' fleets");
ok(fleetView({ ...sm, leader: null }) === null, "no leader, no view");
const sd = game(); const cd = E(sd.world.colonies["Corvane Arcadia"], "crawler"); cd.condition.broken = 3; cd.condition.worn -= 3; V.settle(cd);
const decs = vehicleDecrees(sd);
ok(decs.some((x) => x.id === "veh:repair:crawler:3") && decs.every((x) => V.parseOrder(x.id)), `decrees: repair the broken crawlers (${decs.map((x) => x.label).join("; ")})`);
const mk = ownMarkers(sd, places);
ok(mk.length === 3 && mk.some((m) => m.kind === "roadTrain" && /Bastion station/.test(m.about)) && mk.every((m) => m.source === "seen" && m.marker.view === "ground"), "map: own road train (Amazonis run), crawlers and patrol as seen markers");
ok(JSON.stringify(ownMarkers(sd, places)) === JSON.stringify(mk), "markers are stable within a month");

console.log("== person mode: your vehicle ==");
const pl = { id: "pc1", name: "Ines Varga", job: { id: "crawler", label: "Crawler crew" }, homeColony: "Corvane Arcadia", background: { id: "debt" }, alive: true };
const ps = newGame(pl, { time: "2110-03-01T08:00Z" });
ps.people = { a: { id: "a", name: "Tomas Reyes", relation: "crewmate", ring: "circle", status: "alive", apparentAttitude: "warm" }, b: { id: "b", name: "Mara Kell", relation: "boss", ring: "circle", status: "alive" }, c: { id: "c", name: "Ada Fox", relation: "sibling", ring: "circle", status: "alive" }, d: { id: "d", name: "Old Pike", relation: "acquaintance", ring: "colony", status: "alive" } };
ok(jobVehicle(pl) === "crawler" && jobVehicle({ job: { id: "hauling" } }) === "roadtrain" && jobVehicle({ job: { id: "security" } }) === "rover" && jobVehicle({ job: { id: "greenhouse" } }) === null && jobVehicle({ job: { id: "custom", label: "Thrummer pilot" } }) === "thrummer", "jobs that crew a machine (and custom jobs by their words)");
ok(storyName(ps, "crawler") === "" && !storyMentions(ps, "crawler"), "nothing named yet");
ps.log.push({ t: ps.time, kind: "story", text: "The shift boss waves you up the ladder of Crawler Four, its treads caked with frost." });
ok(storyName(ps, "crawler") === "Crawler Four" && storyMentions(ps, "crawler"), "the story's own name is found: Crawler Four");
const veh = makeVehicle(ps, { rand: mulberry32(1) });
ok(veh.name === "Crawler Four" && veh.source === "story" && veh.crew.includes("a") && veh.crew.includes("b") && !veh.crew.includes("d"), "the vehicle takes the story's name; crew from the circle");
ps.player.vehicle = veh;
const vs = personSection(ps);
ok(vs.length <= 600 && vs.includes("Crawler Four") && vs.includes("Tomas Reyes"), `person section ${vs.length} chars (<= 0.6 KB)`);
const before2 = veh.condition;
let ap = applyTurnVehicle(ps, { condition: "broken" });
ok(ps.player.vehicle.condition === "broken", `worse at once (${before2} -> broken)`);
ap = applyTurnVehicle(ps, { condition: "new" });
ok(ps.player.vehicle.condition === "patched", "better only one step a turn (broken -> patched)");
ap = applyTurnVehicle(ps, { crewAdd: ["Ada Fox", "Nobody Here"], crewRemove: ["Mara Kell"], name: "<b>x</b>", note: "Left tread squeals." });
ok(ps.player.vehicle.crew.includes("c") && !ps.player.vehicle.crew.includes("b") && ps.player.vehicle.name === "Crawler Four" && ps.player.vehicle.notes === "Left tread squeals.", "crew changes by real names only; markup names refused");
ap = applyTurnVehicle(ps, { lost: true, replacement: { type: "rover", name: "Blue Hope" } });
ok(ps.player.vehicle.name === "Blue Hope" && ps.player.vehicle.type === "rover" && ps.player.vehicle.crew.includes("c") && ap.notes.some((n) => /was lost/.test(n)), "lost, and a new posting on a rover");
const vv = visibleVehicle(ps);
ok(vv.crew.every((c) => !("trueAttitude" in c) && !("agenda" in c)), "the visible vehicle carries no hidden person fields");
ok(sanitizeVehicle({ type: "zeppelin", name: "X" }) === null && sanitizeVehicle({ ...ps.player.vehicle, crew: ["c", "zz"] }, ps.people).crew.join() === "c", "sanitizer: unknown types dropped, crew must exist");

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
