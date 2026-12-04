// Generates data/*.json from canon/. Run: node tools/gen-data.js
// - data/canon.json   : compact canon digest for prompts + bible sections by heading
// - data/places.json  : settlements and outposts (public facts, map coords; hidden stats kept apart)
// - data/people.json  : canon notables
// - data/factions.json: factions from src/rules/factions.js with bloc and kind
// - data/ships.json   : canon/ships.json (ship classes, fits, naming pools, famous ships, doctrine)
// - data/vehicles.json: canon/vehicles.json (ground and air vehicle classes, assignments, colony fleet defaults)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FAC, BLOCS } from "../src/rules/factions.js";
import { PL } from "../src/rules/places.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const bible = read("canon/bible.md");
const colonies = JSON.parse(read("canon/colonies.json"));
const holdings = JSON.parse(read("canon/holdings.json"));
const people = JSON.parse(read("canon/people.json"));
const ships = JSON.parse(read("canon/ships.json"));
const vehicles = JSON.parse(read("canon/vehicles.json"));

// ---- bible sections by "## " heading, blank lines squeezed ----
const sections = {};
let cur = null;
for (const line of bible.split("\n")) {
  const m = /^## (.+)$/.exec(line);
  if (m) { cur = m[1].trim(); sections[cur] = []; continue; }
  if (cur && line.trim() && line.trim() !== "·") sections[cur].push(line.replace(/^- /, "- ").trimEnd());
}
for (const k in sections) sections[k] = sections[k].join("\n");

// ---- places ----
const coords = {};
for (const [n, , lon, lat] of holdings.settlements) coords[n] = { lon, lat };
for (const [n, , lon, lat, kind] of holdings.outposts) coords[n] = { lon, lat, kind };
const HIDDEN = ["Deuterium output (0-5)", "Life-support reserve (days)", "Food grown locally (%)", "Stability (1-5)", "Tensions", "Mars-born"];
const places = Object.entries(colonies).map(([name, c]) => {
  const pub = {}, hidden = {};
  for (const [k, v] of Object.entries(c)) (HIDDEN.includes(k) ? hidden : pub)[k] = v;
  return { name, type: c.Type, holder: c.Holder, founded: c.Founded, population: c.Population, public: pub, hidden, coords: coords[name] || null };
});
for (const p of PL) if (!places.find((x) => x.name === p[0] || x.name.startsWith(p[0]))) places.push({ name: p[0], type: p[3] === "wild" ? "Wild ground" : p[3] === "phobos" ? "Phobos" : p[3] === "orbit" ? "Orbit" : p[3] === "earth" ? "Earth" : "Place", founded: p[1] || null, public: {}, hidden: {}, coords: null });

// ---- people: notables; `known` says how an ordinary colonist would know of them ----
const FAME = { Dynasties: "public", Governors: "public", Officeholders: "public", Independents: "public", Duelists: "public", "Mars-born": "public", Dustriders: "rumour" };
const notables = people.map((p) => ({ ...p, traits: String(p.traits || "").split(/,\s*/).filter(Boolean), known: FAME[p.group] || "rumour" }));

// ---- factions ----
const factions = FAC.map((f) => ({ name: f[0], group: f[1], bloc: BLOCS[f[1]] || f[1], cultures: f[2], kind: f[3] }));

// ---- spacecraft block (canon/ships.json doctrine + one short line per class; kept <= 1.2 KB) ----
// Short role words per class, condensed from each class's "role" in canon/ships.json.
const SHORT = { Hauler: "convoy backbone", Tanker: "fuel runs", Courier: "fast", Tug: "salvage", Lander: "Phobos-surface",
  Cutter: "boarding", Lancer: "strike craft", "Drop pod": "one-use raid", Dropship: "orbit-surface assault",
  Picket: "customs", Corvette: "light hunter", "Missile boat": "one strike", Escort: "workhorse, 1 dropship",
  Destroyer: "hunter", Cruiser: "flagship", Monitor: "bloc capital", "Assault carrier": "invasion; none at Mars",
  Breacher: "mass boarding", Interdictor: "nets an orbit", Listener: "signals spy", Tender: "supply", Gunship: "drop-zone fire support", "Q-ship": "disguised hauler, denied" };
const tiers = [];
for (const c of ships.classes) { let t = tiers.find((x) => x.tier === c.tier); if (!t) tiers.push(t = { tier: c.tier, list: [] }); t.list.push(`${c.class} (${SHORT[c.class] || c.role.split(/[:;,]/)[0].toLowerCase()})`); }
const spacecraft = `SPACECRAFT
Scar doctrine: nobody shatters ships near Phobos or Luna; railguns and missiles cripple drives and radiators; fights end in boarding actions with blades; nukes near a moon are unthinkable.
Torch Rule: no fusion torch in low orbit or near the surface; landers and dropships aerobrake and land on chemical rockets (a burning streak across the pink sky; staged from Phobos, ~6 h out). Breaking either is infamous.
Travel: convoys 7-9 months in the windows; couriers and warships 3-4 months, at great cost.
Classes: ${tiers.map((t) => `${t.tier}: ${t.list.join(", ")}`).join(". ")}.`;
if (spacecraft.length > 1200) throw new Error(`gen-data: the spacecraft block is ${spacecraft.length} chars (max 1200)`);

// ---- compact digest (every line is condensed from canon/bible.md) ----
const settleLines = places.filter((p) => p.type === "Major settlement").map((p) => `- ${p.name}: ${p.holder}, founded ${p.founded}, ~${p.population} people. ${p.public["Run by"] || ""}. ${p.public["Main industry"] || ""}.`).join("\n");
const outpostLines = places.filter((p) => p.type && p.type !== "Major settlement" && p.public["Run by"]).map((p) => `- ${p.name}: ${p.public["Run by"]}; ${p.public["Main industry"] || ""}`).join("\n");
const digest = `SETTING
Mars, about 2110: "the Settling", 15-20 years after the first landings. The Rush (2097-2108) land grab is over; the lines are hardening. About 22,000 people on Mars. Tone: Expanse grit with Red Rising's houses, oaths and blades. Hard science with some leniency: bend the technology, keep the consequences. Scarcity, distance, fragile bodies and fragile habitats stay hard.
Earth is run by five blocs in a cold war fought through companies, proxies and grey-zone pressure (never open war; fuel must keep flowing): Atlantic Accord (America-centred, companies first, contractors), Continental Compact (China, Russia junior partner; planned; Qilian Corps soldier-builders), European Federation (technocratic; banks, insurers, arbiters), Equatorial League (Brazil, Indonesia, Kenya; latecomers, proud, poor; citizen militias), Indian Ocean Concord (India, Gulf money, East Africa; builds fast, mercenaries). Reinforcements are months away; whoever holds orbit holds a colony; Phobos is the chokepoint.
Mars is the fuel station: deuterium from ice is lifted from equatorial launch fields to Phobos, which has an Accord quarter, a Compact quarter and a neutral transfer zone in Stickney crater with Federation arbiters. Earth to Mars takes months; light delay 3-22 minutes; the Silence (solar conjunction, about every 26 months) cuts Earth contact for about two weeks. Bandwidth is rationed; personal messages go last. The Undercurrent is an unowned hidden network (data in official traffic, couriers' chips, dead drops) that every bloc hunts publicly and uses privately.
Physical Mars: 38% gravity, thin CO2 air, no magnetic field, radiation (each worker's lifetime dose is rationed), toxic perchlorate dust, planet-wide storms. Day 24h39m. Scarce: air (nitrogen), water-ice rights, shielded living space, power in storms. Most colonists owe years of passage debt. Vehicles: crawlers (huge tracked ice harvesters with crews aboard), tunnel borers, road trains, rovers, thrummers (flapping-wing flyers), tiltrotors, skyhooks, hoppers (short rocket hops, costly). Rich kit is clean and matching; poor kit is patched and salvaged.
Money: marks, backed by deuterium in Phobos tank farms ("heavies" in slang). Lisle & Vandermeer marks are most trusted; bloc marks vary; company scrip is only good at the company store and keeps workers in debt; the poor trade water and air; Undercurrent tokens for grey markets.
Law and custom: no charter; a claim counts if you hold it. The Air Rule (from the Breath Killing, ~2101): never attack a colony's shared life support. No open shooting: gunfire moves grey to black. Keep it deniable. Guns are rare (ammunition counted, months from resupply; firearms held by bloc garrisons and licensed contractors like Bastion); a shot fired in a colony is a major event. Everyone carries a blade: short sword, sickle, knife; Phobos fighters grapple in near-zero gravity. Outside, a single cut through a suit kills. The deadliest weapons are environmental (door overrides, tampered seals) and murder can pass as accident.
Honour (elites): keep your word, pay your debts, answer a challenge. Duels are declared before witnesses; the challenger sets terms (to the death, first blood or yield; the stake; whether champions are allowed); blades only; a gun voids a duel and makes the offender an outcast. Workers and dustriders settle things with rougher fights; a formal duel is a right of rank. Oaths matter (post-Drift humanism: a named human answers for every decision). Unlicensed AI hardware is serious contraband.
People: Mars-born are at most about 18, tall and light-boned, mostly cannot go to Earth, loyal to colony and crew over bloc; they call Earth-born "Earthers", Earth-born call them "Dustborn". The Church of the New World Saints (a Latter-day Saint offshoot that sees Mars as the new Zion; treat respectfully) runs Bountiful cooperatively and refuses duels. Stewards want Mars left untouched. Dustriders are raider bands (deserters, debt runaways, failed claimants), most keep the Air Rule, and fence goods over the Undercurrent; Bastion hunts them for bounty. Bustani is the first domed valley, under construction in Hebes Chasma, a symbol of a real home on Mars.
Companies act as governments off-world: Corvane (Accord family house; deuterium), Bastion Defense (security for hire, largest private army), Frontier Lines (convoys; owns thousands of passage debts), Yutu Lunar Combine (Compact He3), Qilian Construction Corps, Lisle & Vandermeer (Federation bank; decides what counts as an accident), Aster (life support, everywhere), Sol Nascente (League colonisation), Varuna (Concord relays), Khatri-Mansour (Concord builders; a succession feud).
Hot spots: Phlegra Montes and Deuteronilus Mensae (contested), Medusae Fossae (lawless). Hollow died in the Great Storm of 2100. The Seventh Convoy vanished ~2103.

MAJOR SETTLEMENTS
${settleLines}

OUTPOSTS
${outpostLines}

${spacecraft}`;

const out = { generated: new Date().toISOString().slice(0, 10), startYear: 2110, digest, sections };
fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
const w = (n, v) => fs.writeFileSync(path.join(ROOT, "data", n), JSON.stringify(v));
w("canon.json", out); w("places.json", places); w("people.json", notables); w("factions.json", factions); w("ships.json", ships); w("vehicles.json", vehicles);
console.log(`gen-data: digest ${digest.length} chars (spacecraft ${spacecraft.length}), ${ships.classes.length} ship classes, ${vehicles.classes.length} vehicle classes, ${Object.keys(sections).length} sections, ${places.length} places, ${notables.length} people, ${factions.length} factions`);
