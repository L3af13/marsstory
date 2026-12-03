// Spacecraft unit tests: the ships catalog and makeShip (naming, owner rules, class constraints, fit-outs),
// the doctrine validators (Torch Rule, Scar doctrine), the starting fleet, world-turn validation and
// apply (repair problems, drops, deliberate breaches, dropship landings), ship leaks, day-one public
// ship intel, convoy transit times, and the spacecraft block of the canon digest.
// Run: node tools/test/test_ships.mjs (after node tools/gen-data.js).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mulberry32 } from "../../src/core/rng.js";
import * as S from "../../src/rules/ships.js";
import { seedWorld, monthRand, syncScheduled } from "../../src/world/seed.js";
import { createGeo } from "../../src/world/geo.js";
import { worldTurnProblems, applyWorldTurn, worldTurnPrompt, calendarNote, scheduledLeaks } from "../../src/world/turn.js";
import { sourceProfile, routeLeak } from "../../src/world/leaks.js";
import { STARTING_FLEET, NEVER_SEEDED, publicShipIntel, fleetRoster } from "../../src/world/fleet.js";
import { convoys, CONVOY_TRANSIT_DAYS, WARSHIP_TRANSIT_DAYS } from "../../src/world/schedule.js";
import { nextWindow } from "../../src/rules/calendar.js";
import { canonProblems } from "../../src/story/check.js";
import { narrationRules } from "../../src/story/prompts.js";
import { createIntel } from "../../src/state/intel.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { console.log("  FAIL  " + m); fails++; } else if (process.env.VERBOSE) console.log("  ok    " + m); };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

console.log("== catalog ==");
const canonShips = J("canon/ships.json"), dataShips = J("data/ships.json");
ok(JSON.stringify(canonShips) === JSON.stringify(dataShips), "gen-data copies canon/ships.json to data/ships.json");
ok(fs.existsSync(path.join(ROOT, "dist/data/ships.json")), "the build ships dist/data/ships.json");
ok(throws(() => S.makeShip({ owner: "accord", cls: "Escort" })), "makeShip refuses to work before the catalog is loaded");
S.setCatalog(dataShips);
ok(S.classNames().length === canonShips.classes.length && S.classBy("dropship")?.class === "Dropship", "class lookup is case-insensitive");
ok(S.variantsOf("Lander").length === 3, "variants split from the catalog");

console.log("== owners and naming pools ==");
const OWN = { "corvane-fleet": "House Corvane", corvane: "House Corvane", "House Corvane": "House Corvane", frontier: "Frontier Lines", bastion: "Bastion Defense", "Bastion Defense": "Bastion Defense",
  varuna: "Varuna", compact: "Compact", qilian: "Compact", yutu: "Compact", accord: "Accord", "Atlantic Accord": "Accord", federation: "Federation", "lisle-vandermeer": "Federation",
  league: "League", "Sol Nascente": "League", concord: "Concord", "khatri-mansour": "Concord", independent: "Independent", ash: "Independent", "": "Independent", "nobody at all": "Independent" };
for (const [o, want] of Object.entries(OWN)) ok(S.ownerName(o) === want, `owner "${o}" -> ${want} (got ${S.ownerName(o)})`);
const rand = mulberry32(7);
for (const [o, pool] of [["accord", "Accord"], ["compact", "Compact"], ["corvane-fleet", "House Corvane"], ["federation", "Federation"], ["league", "League"], ["concord", "Concord"], ["frontier", "Frontier Lines"], ["bastion", "Bastion Defense"], ["varuna", "Varuna"], ["dustriders", "Independent"]]) {
  const sh = S.makeShip({ owner: o, cls: "Courier", rng: rand });
  ok(dataShips.names[pool].pool.some((p) => sh.name === p || sh.name.startsWith(p + " ")), `${o}'s courier is named from the ${pool} pool (${sh.name})`);
  ok(sh.owner === pool, `${o}'s ship owner is ${pool}`);
}

console.log("== unique names ==");
for (const seed of [1, 2, 3]) {
  const r = mulberry32(seed), taken = new Set();
  const names = [];
  for (let i = 0; i < 30; i++) { const sh = S.makeShip({ owner: "corvane-fleet", cls: "Corvette", rng: r, taken }); names.push(sh.name); taken.add(sh.name); }
  ok(new Set(names).size === 30, `30 Corvane ships, 30 unique names (seed ${seed}; pool of 8 rolls over to II, III...)`);
  ok(!names.includes("Kestrel"), "the famous Kestrel's name is reserved");
  ok(names.some((x) => / II$/.test(x)), "names roll over to 'II' when the pool is spent");
}
{
  const world = { entities: { a: { ship: { name: "Goshawk" } }, b: { ship: { name: "Harrier" } }, c: { escorts: ["Merlin"] } } };
  const got = new Set(); for (let i = 0; i < 40; i++) got.add(S.makeShip({ owner: "corvane", cls: "Tug", rng: mulberry32(i), state: { world } }).name);
  ok(![...got].some((x) => ["Goshawk", "Harrier", "Merlin", "Kestrel"].includes(x)), "names already in state.world (ships and convoy escorts) are never reused");
  ok(throws(() => S.makeShip({ owner: "corvane", cls: "Tug", name: "Goshawk", state: { world } })), "an explicit name that is taken throws");
  ok(S.makeShip({ owner: "compact", cls: "Monitor", name: "Taishan", rng: rand }).name === "Taishan", "an explicit famous name is allowed");
  ok(S.shipSlug("QC-14 Kunlun") === "ship-qc-14-kunlun" && S.shipSlug("Paraná").startsWith("ship-paran"), "ship ids are slugs of the name");
}

console.log("== class constraints ==");
for (const o of ["accord", "compact", "federation", "league", "concord"]) { ok(S.canOwn(o, "Monitor") && S.canOwn(o, "Assault carrier"), `${o} (a bloc) may own monitors and assault carriers`); }
for (const o of ["corvane", "frontier", "bastion", "varuna", "independent"]) {
  ok(!S.canOwn(o, "Monitor") && throws(() => S.makeShip({ owner: o, cls: "Monitor", rng: rand })), `${o} may not own a monitor`);
  ok(!S.canOwn(o, "Assault carrier"), `${o} may not own an assault carrier`);
}
ok(S.canOwn("frontier", "Q-ship") && S.canOwn("independent", "Q-ship"), "Q-ships: Frontier Lines or independents");
for (const o of ["accord", "compact", "corvane", "bastion", "varuna"]) ok(!S.canOwn(o, "Q-ship"), `${o} may not own a Q-ship`);
ok(!S.canOwn("corvane", "Interdictor") && S.canOwn("compact", "Interdictor"), "interdictors: Compact and Accord only");
ok(S.canOwn("bastion", "Breacher") && !S.canOwn("frontier", "Breacher"), "breachers: Compact, Accord, rumoured at Bastion");
ok(S.canOwn("varuna", "Listener") && !S.canOwn("bastion", "Listener"), "listeners: Varuna, Compact, Accord");
ok(S.canOwn("corvane", "Destroyer") && !S.canOwn("bastion", "Destroyer"), "destroyers: blocs, Corvane, Frontier Lines");
ok(S.canOwn("independent", "Tug") && S.canOwn("independent", "Courier") && S.canOwn("independent", "Hauler"), "anyone may own civilian hulls");
ok(!S.canOwn("accord", "Warbird"), "an unknown class can't be owned");
ok(throws(() => S.makeShip({ owner: "accord", cls: "Warbird", rng: rand })), "makeShip throws on an unknown class");

console.log("== fit-outs ==");
const keys = ["id", "name", "class", "tier", "variant", "owner", "drive", "armor", "modules", "condition", "crew", "size", "note"];
for (const c of S.classNames()) {
  const o = c === "Q-ship" ? "frontier" : "accord";
  if (!S.canOwn(o, c)) continue;
  for (let i = 0; i < 4; i++) {
    const sh = S.makeShip({ owner: o, cls: c, rng: mulberry32(100 + i) });
    ok(keys.every((k) => k in sh), `${c}: all fields present`);
    ok(dataShips.fits.drive.includes(sh.drive) || (S.GROUND_CLASSES.includes(c) && sh.drive === "chemical rockets"), `${c}: drive from the fits (${sh.drive})`);
    ok(dataShips.fits.armor.includes(sh.armor) && dataShips.fits.condition.includes(sh.condition), `${c}: armor and condition from the fits`);
    ok(sh.modules.every((m) => dataShips.fits.modules.includes(m)) && new Set(sh.modules).size === sh.modules.length, `${c}: modules from the fits, no repeats`);
    ok(S.variantsOf(c).includes(sh.variant), `${c}: variant from the class (${sh.variant})`);
    ok(Number.isInteger(sh.crew) && sh.crew > 0 && /^\d+ m$/.test(sh.size), `${c}: crew ${sh.crew}, size ${sh.size}`);
  }
}
const esc = S.makeShip({ owner: "accord", cls: "Escort", rng: rand });
ok(esc.modules.includes("dropship bay") && esc.craft.Dropship === 1 && esc.craft.Cutter >= 1, "escorts carry a cutter bay and one dropship");
ok(S.makeShip({ owner: "compact", cls: "Monitor", rng: rand }).craft.Dropship >= 2, "monitors carry dropships");
const ac = S.makeShip({ owner: "compact", cls: "Assault carrier", rng: rand });
ok(ac.craft.Dropship >= 6 && ac.craft.Dropship <= 12, `assault carriers carry 6-12 dropships (${ac.craft.Dropship})`);
ok(!Object.keys(S.makeShip({ owner: "accord", cls: "Picket", rng: rand }).craft).length, "pickets carry no small craft");
const ds = S.makeShip({ owner: "bastion", cls: "Dropship", variant: "troop", rng: rand });
ok(ds.drive === "chemical rockets" && ds.variant === "Troop drop", "a dropship lands on chemical rockets; partial variant names match");
ok(S.makeShip({ owner: "corvane", cls: "Lander", variant: "Passenger lander", rng: rand }).variant === "Passenger", "'Passenger lander' matches the Passenger variant");
ok(S.makeShip({ owner: "yutu", cls: "Tanker", variant: "Armored tanker", rng: rand }).armor === "light", "armored tankers get armor");
ok(S.makeShip({ owner: "compact", cls: "Destroyer", rng: rand }).drive === "military torch", "bloc warships have military torches");
ok(S.makeShip({ owner: "independent", cls: "Courier", rng: rand }).drive !== "military torch", "independents never get military torches");
const q = S.makeShip({ owner: "frontier", cls: "Q-ship", rng: rand });
ok(q.cover === "Hauler" && q.modules.includes("hidden weapons") && S.kindForClass(q.class) === "convoy" && S.entityKindForClass(q.class) === "ship", "a Q-ship hides as a hauler (cover, hidden weapons, shows as a convoy)");
ok(S.publicShip(q).class === "Hauler" && !JSON.stringify(S.publicShip(q)).includes("Q-ship"), "the public face of a Q-ship says Hauler");
ok(S.makeShip({ owner: "accord", cls: "Escort", condition: "salvaged", rng: rand }).condition === "salvaged", "condition can be set");
ok(["Hauler", "Tanker", "Courier", "Tug", "Lander", "Escort"].map(S.kindForClass).join() === "convoy,tanker,ship,ship,ship,fleet", "classes map to map kinds");
ok(S.transitDays("Hauler", 259) === 259 && S.transitDays("Courier") >= 90 && S.transitDays("Courier") <= 120 && S.transitDays("Destroyer") === S.transitDays("Courier"), "haulers fly the window transfer; couriers and warships burn hard (3-4 months)");
const sameA = S.makeShip({ owner: "frontier", cls: "Cruiser", rng: mulberry32(9) }), sameB = S.makeShip({ owner: "frontier", cls: "Cruiser", rng: mulberry32(9) });
ok(JSON.stringify(sameA) === JSON.stringify(sameB), "makeShip is deterministic for a seeded rng");
ok(S.makeShip({ owner: "accord", cls: "Escort", rng: { next: mulberry32(3) } }).name, "rng may be an object with next() (ctx.rng)");

console.log("== doctrine validators ==");
const TORCH_BAD = ["The dropship lit its torch over the Arcadia yards.", "Rourke's courier burned its fusion drive in low orbit to beat the storm.", "The Kestrel torched down onto the launch field.", "A tanker fired its main drive just above the colony domes."];
const TORCH_OK = ["Nobody lights a torch near the surface.", "The dropship aerobraked and landed on chemical rockets, its torch cold.", "Kestrel lit its torch at Phobos and burned for Luna.", "A burning streak crossed the pink sky: a dropship coming down.", "The courier burned hard for Earth, three months out.", "She lights the cutting torch and kneels on the ground by the crawler.", "His suit torch burns over the landing pad."];
for (const t of TORCH_BAD) ok(S.torchBreach(t), `Torch Rule breach caught: ${t}`);
for (const t of TORCH_OK) ok(!S.torchBreach(t), `no Torch Rule breach: ${t}`);
const SCAR_BAD = ["The Kestrel shattered the raider in Phobos orbit.", "A Compact destroyer was blown apart near Luna.", "Someone launched a nuclear warhead at the Accord squadron.", "The Greyhounds destroyed a smuggler's courier off Deimos."];
const SCAR_OK = ["The Battle of the Peaks left the Scar.", "Kestrel crippled the raider's radiators and Cassia's cutters boarded with blades.", "Nobody would shatter a ship near Phobos.", "Nuclear warheads near a moon are unthinkable.", "Tugs cut salvage from the Scar."];
for (const t of SCAR_BAD) ok(S.scarBreach(t), `Scar doctrine breach caught: ${t}`);
for (const t of SCAR_OK) ok(!S.scarBreach(t), `no Scar doctrine breach: ${t}`);
ok(S.doctrineBreaches(["fine.", TORCH_BAD[0], SCAR_BAD[0]]).map((b) => b.rule).join() === "torch,scar", "doctrineBreaches lists each rule broken");
ok(S.deliberateBreach({ breach: { rule: "torch", cause: "Julian ordered it to beat Cassia's tankers" } })?.rule === "torch", "a deliberate breach needs a rule and a cause");
ok(!S.deliberateBreach({ breach: { rule: "torch", cause: "" } }) && !S.deliberateBreach({ breach: { rule: "air", cause: "because they could" } }), "no cause or an unknown rule is not a deliberate breach");

console.log("== storyteller ==");
ok(canonProblems({ narration: "The Kestrel shattered the raider in Phobos orbit." }, {}).some((p) => /Scar doctrine/.test(p)), "the turn check flags a Scar doctrine breach in narration");
ok(canonProblems({ narration: TORCH_BAD[0] }, {}).some((p) => /Torch Rule/.test(p)), "the turn check flags a Torch Rule breach in narration");
ok(!canonProblems({ narration: TORCH_OK[3] + " " + SCAR_OK[1] }, {}).length, "doctrine-abiding narration passes");
ok(/boarding fights are blade fights/.test(narrationRules()) && /fusion torch in low orbit/.test(narrationRules()), "narration rules carry the spacecraft rules");
const digest = J("data/canon.json").digest, block = digest.slice(digest.indexOf("SPACECRAFT"));
ok(digest.includes("SPACECRAFT") && block.length <= 1200, `the digest carries a spacecraft block of at most 1.2 KB (${block.length})`);
ok(/Scar doctrine/.test(block) && /Torch Rule/.test(block) && /7-9 months/.test(block) && /3-4 months/.test(block) && /burning streak/.test(block), "spacecraft block: doctrine, Torch Rule, travel, dropships");
ok(S.classNames().every((c) => block.includes(c + " (")), "spacecraft block: one entry per class");

console.log("== starting fleet ==");
const places = J("data/places.json"), geo = createGeo(places);
const canon = { places, digest };
const w = seedWorld({ canon, time: "2110-03-01T08:00Z", seed: 42 });
const fleet = Object.entries(w.entities).filter(([, e]) => e.ship);
const names = fleet.map(([, e]) => e.ship.name);
ok(fleet.length === STARTING_FLEET.length - STARTING_FLEET.filter((f) => NEVER_SEEDED.includes(f.name)).length, `${fleet.length} ships seeded`);
ok(new Set(names).size === names.length, "seeded ship names are unique");
ok(fleet.every(([id, e]) => id === e.ship.id && e.label.includes(e.ship.name)), "ship entities keyed by ship id, labelled with the name");
for (const f of canonShips.famous) {
  const e = fleet.find(([, x]) => x.ship.name === f.name);
  if (NEVER_SEEDED.includes(f.name)) ok(!e, `${f.name} is not seeded`);
  else ok(e && e[1].ship.class === f.class && S.ownerName(e[1].owner) === S.ownerName(f.owner) && e[1].famous, `famous ship ${f.name} seeded as a ${f.class} of ${f.owner}`);
}
ok(!JSON.stringify(w).includes("Meridian Grace"), "the Meridian Grace is nowhere in the world (lost: a mystery)");
const at = (name) => fleet.find(([, e]) => e.ship.name === name)?.[1];
ok(at("Taishan").body === "Phobos" && at("Resolute").body === "Phobos" && at("Kestrel").body === "Phobos", "Taishan, Resolute and Kestrel at Phobos");
ok(at("Mitra").body === "Mars" && at("Second Wind").body === "Scar", "Mitra in Mars orbit, salvage tugs at the Scar");
ok(fleet.filter(([, e]) => e.ship.class === "Dropship").every(([, e]) => e.body === "Phobos") && fleet.filter(([, e]) => e.ship.class === "Dropship").length >= 2, "dropships based at Phobos");
ok(fleet.filter(([, e]) => e.ship.class === "Lander").length >= 2, "landers at Phobos");
ok(fleet.filter(([, e]) => S.ownerName(e.owner) === "Bastion Defense" && e.ship.class === "Corvette").length >= 2, "Bastion's Greyhounds");
ok(fleet.every(([, e]) => S.canOwn(e.owner, e.ship.class)), "every seeded ship is one its owner may own");
ok(!fleet.some(([, e]) => ["Monitor", "Assault carrier"].includes(e.ship.class) && !S.isBloc(e.owner)), "capital ships belong to blocs");
ok(fleet.filter(([, e]) => e.ship.class === "Monitor").length === 1 && !fleet.some(([, e]) => e.ship.class === "Assault carrier"), "one monitor at Mars (Taishan) and no assault carrier");
const wg = at("Weather Gauge"), cv = Object.values(w.entities).find((e) => e.kind === "convoy");
ok(wg.escort === "convoy" && wg.route && cv && wg.route.depart === cv.route.depart && wg.route.arrive === cv.route.arrive && cv.escorts.includes("Weather Gauge"), "the Frontier escort rides with the convoy");
ok(at("Running Free").secret && at("Dust Devil").secret, "the Q-ship and the smuggler's courier are secret");
const roster = fleetRoster(w);
ok(roster.includes("ship-taishan") && roster.includes("Taishan, Monitor") && roster.length < 4500, `compact fleet roster (${roster.length} chars)`);
const prompt = worldTurnPrompt({ world: w, canonDigest: digest, month: "2110-03", player: "P", calendarNote: calendarNote("2110-03", w) });
ok(prompt.includes("FLEET ROSTER") && prompt.includes("boarding fights are blade fights") && /dropship landing/.test(prompt), "the world-turn prompt carries the roster and the ship rules");
ok(!/\| ship-taishan \| fleet/.test(prompt.split("FLEET ROSTER")[0]), "ships are listed once, in the roster");
// escorts follow the convoy through its life
{
  const W2 = structuredClone(w);
  syncScheduled(W2, "2110-11-01", geo); ok(Object.values(W2.entities).find((e) => e.ship?.name === "Weather Gauge").body === "Phobos", "after Frontier day the escort is at Phobos");
  syncScheduled(W2, "2111-06-01", geo); const e2 = Object.values(W2.entities).find((e) => e.ship?.name === "Weather Gauge");
  ok(e2.body === "Phobos" && !e2.route, "between convoys the escort waits at Phobos");
  syncScheduled(W2, "2112-02-01", geo); const e3 = Object.values(W2.entities).find((e) => e.ship?.name === "Weather Gauge");
  ok(e3.body === "Luna" && e3.route && e3.route.depart > "2112-02-01", "with the next convoy loading, the escort is at Luna");
}

console.log("== convoy transit ==");
for (const c of convoys().slice(0, 8)) { const d = (Date.parse(c.arrive) - Date.parse(c.depart)) / 864e5; ok(d >= 213 && d <= 274, `convoy ${c.id}: ${d} days (7-9 months)`); }
ok(CONVOY_TRANSIT_DAYS === nextWindow("2110-01-01").transitDays, "convoy transit is the window's Hohmann time");
ok(WARSHIP_TRANSIT_DAYS >= 90 && WARSHIP_TRANSIT_DAYS <= 122, "warships and couriers: 3-4 months");

console.log("== world turn: validation ==");
ok(!worldTurnProblems({ moves: [{ power: "corvane-fleet", move: "Cassia's Kestrel escorts the Osprey to Luna." }] }, w, { geo }).length, "a sane ship move passes");
ok(worldTurnProblems({ events: [{ day: 3, where: "Corvane Arcadia", text: "A Bastion dropship lit its torch over the Arcadia yards." }] }, w, { geo }).some((p) => /Torch Rule/.test(p)), "Torch Rule breach flagged for repair");
ok(worldTurnProblems({ moves: [{ power: "corvane-fleet", move: "The Kestrel shattered a raider in Phobos orbit." }] }, w, { geo }).some((p) => /Scar doctrine/.test(p)), "Scar doctrine breach flagged for repair");
ok(!worldTurnProblems({ events: [{ day: 3, where: "Corvane Arcadia", text: "Julian's courier lit its torch over the Arcadia yards.", breach: { rule: "torch", cause: "Julian wanted to be seen arriving first" } }] }, w, { geo }).length, "a declared, deliberate breach passes validation");
ok(worldTurnProblems({ entities: [{ id: "ship-kestrel", to: "Corvane Arcadia" }] }, w, { geo }).some((p) => /only landers, dropships and drop pods/.test(p)), "a destroyer sent to the surface is flagged");
ok(!worldTurnProblems({ entities: [{ id: "ship-borzoi", to: "Corvane Arcadia" }] }, w, { geo }).length, "a dropship landing at a settlement passes");
ok(worldTurnProblems({ entities: [{ id: "ship-new", kind: "fleet", owner: "bastion", ship: { class: "Monitor" } }] }, w, { geo }).some((p) => /can't own/.test(p)), "Bastion can't commission a monitor");
ok(worldTurnProblems({ entities: [{ id: "ship-new", kind: "fleet", owner: "bastion", ship: { class: "Star Destroyer" } }] }, w, { geo }).some((p) => /not a ship class/.test(p)), "an unknown class is flagged");

console.log("== world turn: apply ==");
const W = structuredClone(w); const r = monthRand(W.seed, "2110-04");
const res = applyWorldTurn(W, {
  moves: [{ power: "corvane-fleet", move: "The Kestrel shattered a raider in Phobos orbit." }, { power: "accord", move: "Resolute's cutters board a smuggler near Phobos; the fight goes in with blades." }],
  events: [{ day: 3, where: "Corvane Arcadia", text: "A courier lit its torch over the Arcadia yards." },
    { day: 6, where: "Corvane Arcadia", text: "Julian Corvane's courier lit its torch over the Arcadia yards to land first.", breach: { rule: "torch", cause: "Julian wanted to be seen arriving before Cassia" } }],
  entities: [{ id: "ship-borzoi", to: "Corvane Arcadia", status: "landed Bastion contractors at Arcadia" }, { id: "ship-kestrel", to: "Corvane Arcadia" },
    { id: "ship-goshawk", to: "Mars orbit", status: "interdicting the Arcadia approach" },
    { id: "ship-qc-14-kunlun", dest: "Earth", status: "burning for Earth with dispatches" },
    { id: "ship-new-1", kind: "ship", owner: "independent", ship: { class: "Courier", variant: "Smuggler's courier", name: "Meridian Grace" }, to: "Phobos", status: "newly arrived" },
    { id: "ship-new-2", kind: "fleet", owner: "bastion", ship: { class: "Monitor" }, to: "Phobos" }],
  leaks: [{ day: 7, about: "Arcadia", text: "A burning streak across the pink sky: Borzoi came down at Arcadia with Bastion contractors.", kind: "fleet", channel: "public", where: "Corvane Arcadia", reliability: 0.9, entity: "ship-borzoi" },
    { day: 8, about: "Phobos", text: "Talk on the docks of a new hauler in the Frontier berths.", kind: "rumour", channel: "gossip", where: "Phobos", reliability: 0.4, entity: "ship-running-free" },
    { day: 9, about: "Phobos", text: "The Kestrel blew apart a raider near Phobos.", kind: "news", channel: "public", where: "Phobos", reliability: 0.6 },
    { day: 10, about: "Arcadia", text: "A courier torched down over the Arcadia yards, they say.", kind: "rumour", channel: "gossip", where: "Corvane Arcadia", reliability: 0.6 }],
}, { month: "2110-03", key: "2110-04", geo, rand: r });
ok(!W.powers["corvane-fleet"].lastMoves.some((m) => /shattered/.test(m.text)) && W.powers.accord.lastMoves.some((m) => /board/.test(m.text)), "an undeclared Scar breach is dropped; a boarding with blades applies");
ok(!W.events.some((e) => e.text === "A courier lit its torch over the Arcadia yards."), "an undeclared Torch Rule breach is dropped");
const major = W.events.find((e) => e.major);
ok(major && major.breach.rule === "torch" && /Julian/.test(major.breach.cause) && major.public && res.breaches === 1, "a declared breach becomes a major public event");
ok(res.leaks.some((l) => /^Word is all over Mars/.test(l.text) && l.channel === "public" && l.kind === "incident"), "...and all of Mars hears of it");
ok(res.leaks.some((l) => /torched down/.test(l.text)), "a rumour of the declared breach may spread");
ok(!res.leaks.some((l) => /blew apart/.test(l.text)), "a leak of an undeclared Scar breach is dropped");
const bz = W.entities["ship-borzoi"];
ok(bz.pos && !bz.body && /Arcadia/.test(bz.at) && /landed/.test(bz.status), "the dropship landed at Corvane Arcadia");
ok(W.entities["ship-kestrel"].body === "Phobos" && !W.entities["ship-kestrel"].pos, "the destroyer stayed in orbit (the Torch Rule)");
ok(W.entities["ship-goshawk"].body === "Mars" && /interdicting/.test(W.entities["ship-goshawk"].status), "a corvette moved to Mars orbit to interdict");
const kun = W.entities["ship-qc-14-kunlun"];
ok(kun.route && kun.route.to === "Earth" && (Date.parse(kun.route.arrive) - Date.parse(kun.route.depart)) / 864e5 === S.transitDays("Escort"), `a warship burns for Earth in 3-4 months (${kun.route && kun.route.arrive})`);
const nu = Object.values(W.entities).find((e) => e.ship && e.ship.class === "Courier" && e.owner === "independent" && /newly/.test(e.status));
ok(nu && nu.ship.name !== "Meridian Grace" && !JSON.stringify(W).includes("Meridian Grace"), `a new ship can't take a famous name (got ${nu && nu.ship.name})`);
ok(nu && nu.body === "Phobos" && nu.kind === "ship", "the new courier is at Phobos");
ok(!Object.values(W.entities).some((e) => e.ship && e.kind === "convoy"), "no ship entity takes the convoy kind (reserved for the scheduled convoys)");
ok(!W.entities["ship-new-2"] && !Object.values(W.entities).some((e) => e.ship?.class === "Monitor" && e.owner === "bastion"), "a ship its owner can't own is never created");
const bl = res.leaks.find((l) => /Borzoi came down/.test(l.text));
ok(bl && bl.ship && bl.ship.name === "Borzoi" && bl.ship.class === "Dropship" && /dropship/i.test(bl.text) && bl.pos, "a ship leak carries name and class (text and fields) and the landing spot");
const ql = res.leaks.find((l) => /new hauler/.test(l.text));
ok(ql && ql.ship.class === "Hauler" && !/Q-ship/i.test(JSON.stringify(ql)) && ql.kind === "convoy" && ql.body === "Phobos", "a leak about the Q-ship shows only its cover");

console.log("== ship leaks reach the player ==");
const pl = { name: "Test Hand", homeColony: "Corvane Arcadia", location: "Corvane Arcadia, crawler yard", faction: "House Corvane", job: { id: "crawler", label: "Crawler crew" }, background: { id: "debtworker" }, complication: { id: "witness" }, stats: { standing: 25, renown: 2 } };
const prof = sourceProfile({ player: pl, people: {}, intel: [] }, geo);
const seen = routeLeak(bl, prof, { geo, rand: () => 0.1 });
ok(seen && seen.item.source === "seen" && seen.item.ship.name === "Borzoi" && seen.item.ship.class === "Dropship" && seen.item.marker.view === "ground", "a dropship landing next to the player is seen, on the ground map, with name and class");
const dock = routeLeak({ ...ql }, { ...prof, hereBody: "Phobos", herePos: null }, { geo, rand: () => 0.1 });
ok(dock && dock.item.marker.view === "system" && dock.item.marker.body === "Phobos" && dock.item.ship.class === "Hauler", "Phobos gossip about a ship gets a system marker at Phobos");

console.log("== day-one public ship intel ==");
const pub = publicShipIntel(w, "2110-03-01");
ok(pub.length === 3 && ["Taishan", "Resolute", "Weather Gauge"].every((x) => pub.some((i) => i.ship.name === x)), "day one: Taishan, the Accord squadron (Resolute), the convoy escort (Weather Gauge)");
ok(pub.every((i) => i.ship.class && i.text.includes(i.ship.name) && ["news", "report"].includes(i.source) && i.marker.view === "system"), "public ship intel: news with name, class and a system marker");
ok(pub.find((i) => i.ship.name === "Weather Gauge").marker.route.from === "Luna", "the escort is drawn on the convoy route");
ok(!/Running Free|Dust Devil|Q-ship|Meridian Grace|Hengshan|Tianshan/.test(JSON.stringify(pub)), "no secret or world-only ship in day-one intel");
{
  const st = { time: "2110-03-01T08:00Z", intel: [] };
  const store = { get: () => st, mutate: (fn) => fn(st) };
  const intel = createIntel({ store, places });
  for (const i of pub) intel.add(i);
  intel.add({ about: "x", text: "y", ship: { name: "<b>Bad</b>".repeat(20), class: 7, owner: null, extra: "drop me" } });
  const m = intel.markers("system");
  ok(m.length === 3 && m.every((x) => x.ship && x.ship.name && x.ship.class), "intel markers pass the ship's name and class to the maps");
  const bad = st.intel.find((i) => i.about === "x");
  ok(bad.ship.name.length <= 60 && !("extra" in bad.ship) && bad.ship.class === "7", "intel.add keeps only a clean {name, class, owner}");
}
ok(scheduledLeaks({ entities: { c: { kind: "convoy", escorts: ["Weather Gauge", "Close Haul"], route: { from: "Luna", to: "Mars", depart: "2110-03-29", arrive: "2110-12-05" } } } }, "2110-03")[0].text.includes("Weather Gauge"), "the convoy departure news names its escorts");

console.log(fails ? `\nFAILED: ${fails} of ${n}` : `test_ships: ${n} checks passed\nALL PASSED`);
process.exit(fails ? 1 : 0);
