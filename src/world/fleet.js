// Phase 2 spacecraft: the starting fleet at Mars (canon/ships.json "famous" plus a plausible order of
// battle around them), the compact fleet roster for the world-turn prompt, convoy escorts that follow
// the Frontier convoy, and the few ships everyone on Mars knows about on day one.
// Hidden state: the roster lives in state.world.entities and is never shown in the UI. Only
// publicIntel() items, built from public facts, reach the player.
import * as ships from "../rules/ships.js";

// owner = power id (world/data.js POWERS); where = a place geo.resolve() knows (bodies for ships in orbit).
// famous: true for canon famous ships; secret: true for ships nobody outside the owner knows about.
export const STARTING_FLEET = [
  // Compact Phobos squadron, around the Taishan (bible "Phobos", "Bloc militaries", famous ships)
  { owner: "compact", cls: "Monitor", name: "Taishan", variant: "Flag monitor", condition: "worn", where: "Phobos", group: "Compact Phobos squadron", status: "moored in the Compact quarter", famous: true },
  { owner: "compact", cls: "Escort", name: "QC-14 Kunlun", variant: "Patrol escort", where: "Phobos", group: "Compact Phobos squadron", status: "patrolling the Phobos approaches" },
  { owner: "qilian", cls: "Breacher", name: "QC-09 Tianshan", where: "Phobos", group: "Compact Phobos squadron", status: "Qilian marines aboard" },
  { owner: "compact", cls: "Interdictor", name: "QC-21 Hengshan", where: "Phobos", group: "Compact Phobos squadron", status: "on station" },
  { owner: "compact", cls: "Dropship", name: "QC-17 Huangshan", variant: "Troop drop", where: "Phobos", group: "Compact Phobos squadron", status: "based at Phobos" },
  { owner: "compact", cls: "Tanker", name: "YL-02 Changbai", variant: "Armored tanker", where: "Phobos", group: "Yutu tanker runs", status: "loading deuterium" },
  // The Accord's under-strength Phobos squadron, around the Resolute
  { owner: "accord", cls: "Escort", name: "Resolute", variant: "Patrol escort", condition: "worn", where: "Phobos", group: "Accord Phobos squadron", status: "under-strength and over-tasked", famous: true },
  { owner: "accord", cls: "Escort", name: "Steadfast", variant: "Boarding escort", where: "Phobos", group: "Accord Phobos squadron", status: "refitting in the Accord quarter" },
  { owner: "accord", cls: "Picket", name: "Laramie", variant: "Customs picket", where: "Phobos", group: "Accord Phobos squadron", status: "inspections on the Phobos approaches" },
  { owner: "accord", cls: "Dropship", name: "Abilene", variant: "Troop drop", where: "Phobos", group: "Accord Phobos squadron", status: "based at Phobos" },
  // Cassia Corvane's escort squadron and the Corvane tanker runs
  { owner: "corvane-fleet", cls: "Destroyer", name: "Kestrel", variant: "Command destroyer", where: "Phobos", group: "Cassia Corvane's escort squadron", status: "guarding tanker transfers", famous: true },
  { owner: "corvane-fleet", cls: "Corvette", name: "Goshawk", variant: "Outrider", where: "Phobos", group: "Cassia Corvane's escort squadron", status: "riding out with the tankers" },
  { owner: "corvane-fleet", cls: "Corvette", name: "Harrier", variant: "Hunter", where: "Phobos", group: "Cassia Corvane's escort squadron", status: "on station" },
  { owner: "corvane-fleet", cls: "Tanker", name: "Osprey", variant: "Armored tanker", where: "Phobos", group: "Corvane tanker runs", status: "loading deuterium" },
  { owner: "corvane", cls: "Lander", name: "Kite", variant: "Passenger lander", where: "Phobos", group: "Corvane landers", status: "on the Arcadia run" },
  // Frontier Lines: the convoy escort (follows the current convoy), a tender, a lander, and a ship it denies having
  { owner: "frontier", cls: "Cruiser", name: "Weather Gauge", variant: "Command cruiser", where: "Luna", group: "Frontier convoy escort", escort: true, famous: true },
  { owner: "frontier", cls: "Escort", name: "Close Haul", variant: "Convoy escort", where: "Luna", group: "Frontier convoy escort", escort: true },
  { owner: "frontier", cls: "Corvette", name: "Fair Wind", variant: "Outrider", where: "Luna", group: "Frontier convoy escort", escort: true },
  { owner: "frontier", cls: "Tender", name: "Sea Room", variant: "Repair tender", where: "Phobos", group: "Frontier Lines at Phobos", status: "dock work for the next convoy" },
  { owner: "frontier", cls: "Lander", name: "Mizzen", variant: "Cargo lander", where: "Phobos", group: "Frontier Lines at Phobos", status: "on the launch-field run" },
  { owner: "frontier", cls: "Q-ship", name: "Running Free", variant: "Q-hauler", where: "Phobos", group: "Frontier Lines at Phobos", status: "posing as a bulk hauler between runs", secret: true },
  // Bastion's Greyhounds, corvettes and a dropship for hire
  { owner: "bastion", cls: "Corvette", name: "Greyhound", variant: "Hunter", where: "Phobos", group: "Bastion's Greyhounds", status: "on contract", famous: true },
  { owner: "bastion", cls: "Corvette", name: "Lurcher", variant: "Raider", where: "Mars orbit", group: "Bastion's Greyhounds", status: "on contract" },
  { owner: "bastion", cls: "Dropship", name: "Borzoi", variant: "Troop drop", where: "Phobos", group: "Bastion's Greyhounds", status: "for hire at Phobos" },
  // Varuna's relay ship
  { owner: "varuna", cls: "Listener", name: "Mitra", variant: "Relay tap", where: "Mars orbit", group: "Varuna relays", status: "maintaining relays, quietly", famous: true },
  // Federation arbiters
  { owner: "federation", cls: "Picket", name: "Lise Meitner", variant: "Customs picket", where: "Phobos", group: "Federation arbiters", status: "inspections in the Stickney transfer zone" },
  { owner: "federation", cls: "Lander", name: "Huygens", variant: "Passenger lander", where: "Phobos", group: "Federation landers", status: "on the Jezero run" },
  // Independents: Scar salvage, Phobos tugs, a smuggler
  { owner: "independent", cls: "Tug", name: "Second Wind", variant: "Salvage tug", where: "the Scar", group: "Scar salvage crews", status: "cutting salvage in the Scar" },
  { owner: "independent", cls: "Tug", name: "Patchwork", variant: "Salvage tug", where: "the Scar", group: "Scar salvage crews", status: "towing a hull section" },
  { owner: "independent", cls: "Tug", name: "Odd Jobs", variant: "Ore tug", where: "Phobos", group: "Phobos tugs", status: "hauling ice to the tank farms" },
  { owner: "independent", cls: "Courier", name: "Dust Devil", variant: "Smuggler's courier", where: "Phobos", group: "Undercurrent runners", status: "running chips for the Undercurrent", secret: true },
];
// Canon ships that must never be seeded: the Meridian Grace is lost (a mystery); the Handcart is
// landed and stripped at Bountiful.
export const NEVER_SEEDED = ["Meridian Grace", "Handcart"];

/** Add the starting fleet to world.entities (needs the ships catalog; skipped without it). */
export function seedFleet(entities, { geo, rand }) {
  if (!ships.catalog()) return 0;
  const taken = new Set(Object.values(entities).map((e) => e.ship?.name).filter(Boolean));
  let n = 0;
  for (const f of STARTING_FLEET) {
    if (NEVER_SEEDED.includes(f.name)) continue;
    const ship = ships.makeShip({ owner: f.owner, cls: f.cls, variant: f.variant, condition: f.condition, rng: rand, taken, name: f.name });
    taken.add(ship.name);
    const r = geo.resolve(f.where);
    entities[ship.id] = {
      kind: ships.entityKindForClass(ship.class), owner: f.owner, label: `${ship.name} (${ship.owner} ${ship.class.toLowerCase()})`, at: r?.name || f.where,
      pos: r && r.lon != null ? { lon: r.lon, lat: r.lat } : null, ...(r && r.body ? { body: r.body } : {}), route: null, dest: null, eta: null,
      status: f.status || (f.escort ? "escorting the Frontier convoy" : "holding"), group: f.group, ship,
      ...(f.escort ? { escort: "convoy" } : {}), ...(f.famous ? { famous: true } : {}), ...(f.secret ? { secret: true } : {}),
    };
    n++;
  }
  return n;
}

/** Escorts follow the convoy of the current window: at Luna while it loads, on its route in transit, at Phobos after. */
export function syncEscorts(world, convoy) {
  const esc = Object.values(world.entities).filter((e) => e.escort === "convoy" && e.ship);
  if (!convoy) { // between convoys the escort waits at Phobos for the next window
    for (const e of esc) if (e.route) { e.route = null; e.eta = null; e.dest = null; e.body = "Phobos"; e.at = "Phobos"; e.status = "at Phobos between convoys"; }
    return;
  }
  const ce = world.entities[convoy.id];
  if (ce) ce.escorts = esc.map((e) => e.ship.name);
  for (const e of esc) {
    e.route = { from: "Luna", to: "Mars", depart: convoy.depart, arrive: convoy.arrive };
    e.eta = convoy.arrive; e.dest = "Phobos"; e.pos = null;
    if (convoy.status === "arrived") { e.body = "Phobos"; e.at = "Phobos"; e.status = "escorting the convoy; arrived at Phobos"; }
    else if (convoy.status === "loading at Luna") { e.body = "Luna"; e.at = "Luna"; e.status = "with the convoy loading at Luna"; }
    else { delete e.body; e.at = "in transit to Mars"; e.status = "escorting the convoy in transit"; }
  }
}

/** The fleet roster for the world-turn prompt: one compact line per ship, grouped
 * (id | owner power | name, class (variant), condition; small craft carried | where | status). */
export function fleetRoster(world) {
  const groups = new Map();
  for (const [id, e] of Object.entries(world.entities || {})) {
    if (!e || !e.ship) continue;
    const g = e.group || e.ship.owner;
    if (!groups.has(g)) groups.set(g, []);
    const where = e.body ? e.body : e.route ? `${e.route.from}->${e.route.to}, arrives ${e.route.arrive}` : e.pos ? `${e.at || "surface"} (${e.pos.lon.toFixed(1)}E, ${e.pos.lat.toFixed(1)})` : e.at || "?";
    groups.get(g).push(`  - ${id} | ${e.owner} | ${ships.rosterLine(e.ship)} | ${where} | ${e.status || ""}${e.secret ? " | SECRET" : ""}`);
  }
  return [...groups.entries()].map(([g, lines]) => `- ${g}\n${lines.join("\n")}`).join("\n") || "- none";
}

/** Public, day-one knowledge about ships at Mars (bible famous ships): never anything secret. */
export function publicShipIntel(world, today) {
  const ents = Object.values(world.entities || {});
  const by = (name) => ents.find((e) => e.ship && e.ship.name === name && !e.secret);
  const out = [];
  const t = by("Taishan");
  if (t) out.push({ about: "Taishan", kind: "fleet", source: "news", reliability: 0.9, asOf: today, where: "Phobos",
    text: "The Compact monitor Taishan, the only capital ship at Mars, lies moored in the Compact quarter of Phobos. Its spinal gun has never fired at Mars.",
    ship: ships.publicShip(t.ship), marker: { view: "system", body: "Phobos" } });
  const r = by("Resolute");
  if (r) out.push({ about: "Accord squadron", kind: "fleet", source: "news", reliability: 0.8, asOf: today, where: "Phobos",
    text: "The Accord's small Phobos squadron, led by the escort Resolute, works out of the Accord quarter: under-strength and over-tasked.",
    ship: ships.publicShip(r.ship), marker: { view: "system", body: "Phobos" } });
  const w = by("Weather Gauge");
  if (w && w.route && w.route.arrive >= today) {
    const moving = w.route.depart <= today;
    out.push({ about: "Weather Gauge", kind: "fleet", source: "news", reliability: 0.85, asOf: moving ? w.route.depart : today, where: moving ? "In transit to Mars" : "Luna",
      text: `Frontier Lines' flagship, the cruiser Weather Gauge, ${moving ? "escorts the convoy on its way to Mars" : "will escort the next convoy from Luna"}; due at Phobos about ${w.route.arrive}.`,
      ship: ships.publicShip(w.ship), marker: { view: "system", route: { from: "Luna", to: "Phobos", depart: w.route.depart, arrive: w.route.arrive } } });
  }
  return out;
}
