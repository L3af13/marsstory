// World seed: builds the hidden state.world from canon at game start (or for an old save).
// Deterministic for a given seed. Nothing here is ever shown in the UI.
import { mulberry32 } from "../core/rng.js";
import { POWERS, CLOCKS, groupsFor, EARTH_GRIP, baseRelation, relKey } from "./data.js";
import { createGeo, jitter } from "./geo.js";
import { convoyAt, dustSeasonTicks } from "./schedule.js";

export const WORLD_VERSION = 1;
export function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export const monthRand = (seed, key) => mulberry32(hashStr(`${seed}:${key}`));

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const garrisonOf = (sec) => { const m = /about (\d+)/.exec(String(sec || "")); return m ? +m[1] : 0; };

export function majorSettlements(places) { return (places || []).filter((p) => p.type === "Major settlement" && p.coords); }

export function seedWorld({ canon, time, seed }) {
  const rand = mulberry32(hashStr("seed:" + seed));
  const wob = (v, n = 3) => Math.round(v + (rand() * 2 - 1) * n);
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const geo = createGeo(canon.places);
  const majors = majorSettlements(canon.places);

  const colonies = {};
  for (const p of majors) {
    const h = p.hidden || {}, pub = p.public || {};
    colonies[p.name] = {
      holder: p.holder,
      stats: {
        population: num(p.population), marsBorn: num(h["Mars-born"]), airReserveDays: num(h["Life-support reserve (days)"], 60), foodLocalPct: num(h["Food grown locally (%)"], 30),
        stability: clamp(num(h["Stability (1-5)"], 3) * 20 + wob(0, 4)), deuterium: num(h["Deuterium output (0-5)"]), garrison: garrisonOf(pub.Security),
      },
      mood: String(h.Tensions || "watchful").slice(0, 200),
      groups: Object.fromEntries(groupsFor(p.name, p.holder).map((g) => [g.id, { label: g.label, mood: clamp(wob(g.mood, 5)), demand: g.demand }])),
    };
  }
  const earthGrip = {}; for (const n of Object.keys(colonies)) earthGrip[n] = clamp(wob(EARTH_GRIP[n] ?? 50, 3));
  const colonyRelations = {};
  for (let i = 0; i < majors.length; i++) for (let j = i + 1; j < majors.length; j++) colonyRelations[relKey(majors[i].name, majors[j].name)] = clamp(wob(baseRelation(majors[i].holder, majors[j].holder), 4));

  const powers = {};
  for (const p of POWERS) powers[p.id] = { name: p.name, kind: p.kind, bloc: p.bloc, seat: p.seat, leaders: [...p.leaders], goals: [...p.goals], resources: { ...p.resources }, plan: p.plan, lastMoves: [] };

  const clocks = CLOCKS.map((c) => ({ id: c.id, label: c.label, ticks: c.auto ? 0 : Math.max(0, Math.min(c.max - 2, c.ticks + Math.round(rand() * 2 - 0.6))), max: c.max, hidden: true, fill: c.fill, ...(c.where ? { where: c.where } : {}), ...(c.auto ? { auto: true } : {}) }));

  // ---- entities with positions ----
  const entities = {};
  const at = (where) => { const r = geo.resolve(where); return r && r.lon != null ? { lon: r.lon, lat: r.lat } : null; };
  const add = (id, kind, owner, label, where, extra = {}) => {
    const r = geo.resolve(where);
    entities[id] = { kind, owner, label, at: where, pos: r && r.lon != null ? { lon: r.lon, lat: r.lat } : null, ...(r && r.body ? { body: r.body } : {}), route: null, dest: null, eta: null, status: "holding", ...extra };
  };
  // garrisons and security ("Bloc militaries", colonies.json Security)
  add("gar-qilian-utopia", "garrison", "qilian", "Qilian garrison (~300 soldier-builders)", "Utopia settlements", { size: 300 });
  add("gar-zhurong", "garrison", "zhurong", "Compact detachment (~60)", "Zhurong Landing", { size: 60 });
  add("gar-phlegra", "garrison", "qilian", "Qilian post at the Phlegra survey camp (~15)", "Phlegra survey camp", { size: 15 });
  add("gar-compact-field", "garrison", "compact", "Compact launch field garrison (~30)", "Compact launch field", { size: 30 });
  add("gar-accord-marines", "garrison", "accord", "Accord marine detachment (~120)", "Accord state colony", { size: 120 });
  add("gar-bastion-arcadia", "garrison", "bastion", "Bastion contract force at Arcadia (~180)", "Corvane Arcadia", { size: 180 });
  add("gar-bastion-prospect", "garrison", "bastion", "Bastion team at the Corvane prospect camp (~12)", "Corvane prospect camp", { size: 12 });
  add("gar-bastion-station", "garrison", "bastion", "Bastion station contractors (~120)", "Bastion station", { size: 120 });
  add("gar-sn-militia", "garrison", "league", "Sol Nascente colonial militia (~200)", "Sol Nascente colony", { size: 200 });
  add("gar-concord", "garrison", "concord", "Concord contract security (~70)", "Concord lease", { size: 70 });
  add("gar-fed-monitors", "garrison", "federation", "Federation monitors (~50)", "Federation colony", { size: 50 });
  // crawler fleets and road trains ("Industry and vehicles", colonies.json Vehicles)
  const off = (where, km) => { const p = at(where); return p ? jitter(p, km, rand) : null; };
  add("crawl-corvane", "crawlerFleet", "corvane", "Corvane crawler fleet (18 crawlers)", "Arcadia", { pos: off("Corvane Arcadia", 120), status: "harvesting shallow ice" });
  add("crawl-utopia", "crawlerFleet", "qilian", "Utopia crawler fleet (12 crawlers)", "Utopia", { pos: off("Utopia settlements", 120), status: "harvesting" });
  add("rt-utopia-zhurong", "roadTrain", "compact", "Road train, Utopia-Zhurong", "Utopia settlements", { route: { from: "Utopia settlements", to: "Zhurong Landing" }, dest: "Zhurong Landing", status: "on the run" });
  add("rt-utopia-field", "roadTrain", "compact", "Deuterium road train to the Compact launch field", "Utopia settlements", { route: { from: "Utopia settlements", to: "Compact launch field" }, dest: "Compact launch field", status: "on the run" });
  add("rt-amazonis", "roadTrain", "corvane", "Corvane road train on the Amazonis route (Bastion escort)", "Corvane Arcadia", { route: { from: "Corvane Arcadia", to: "Bastion station" }, dest: "Bastion station", status: "on the run" });
  add("rt-frontier", "roadTrain", "frontier", "Frontier Lines road train, launch field-Bustani-Sol Nascente", "Frontier Lines launch field", { route: { from: "Frontier Lines launch field", to: "Sol Nascente colony" }, dest: "Sol Nascente colony", status: "on the run" });
  // dustrider bands ("Dustrider bands")
  add("band-ash", "band", "ash", "The Ash band", "Medusae haven");
  add("band-kincaids", "band", "kincaids", "The Kincaids (three old crawlers)", "Daedalia Planum");
  add("band-crows", "band", "crows", "Lin's Crows", "Cerberus Fossae");
  add("band-vargas", "band", "vargas", "The Varga brothers (stolen thrummers)", "Amazonis");
  add("band-okoro", "band", "okoro", "The Okoro family", "Margaritifer");
  add("band-capwolves", "band", "cap-wolves", "The Cap Wolves (if they exist)", "Planum Australe");
  // fleets in orbit ("Merchant defense fleets", "Phobos")
  add("fleet-corvane", "fleet", "corvane-fleet", "Corvane tanker escort fleet (Cassia Corvane)", "Phobos", { status: "guarding tanker transfers" });
  add("fleet-yutu", "fleet", "compact", "Yutu escort ships, Compact quarter", "Phobos", { status: "on station" });
  const world = {
    v: WORLD_VERSION, seed, seededAt: time, lastTurn: String(time).slice(0, 7), turns: 0,
    pressures: { earthGrip, marsSentiment: clamp(wob(18, 3)), colonyRelations },
    colonies, powers, clocks, entities, events: [], pending: [], incoming: [], playerEffects: [], orders: [], history: [],
  };
  syncScheduled(world, time, geo);
  return world;
}

// Deterministic entities and clocks: the convoy of the current transfer window and the dust season.
export function syncScheduled(world, date, geo) {
  const c = convoyAt(date);
  for (const [id, e] of Object.entries(world.entities)) if (e.kind === "convoy" && (!c || id !== c.id) && e.status === "arrived") delete world.entities[id];
  if (c) {
    const e = world.entities[c.id] || (world.entities[c.id] = { kind: "convoy", owner: "frontier", label: "Frontier Lines convoy " + c.depart.slice(0, 7), pos: null, route: null, dest: "Phobos", eta: c.arrive, status: "" });
    e.status = c.status; e.eta = c.arrive; e.route = { from: "Luna", to: "Mars", depart: c.depart, arrive: c.arrive };
    e.body = c.status === "arrived" ? "Phobos" : c.status === "loading at Luna" ? "Luna" : null;
  }
  const clk = (id) => world.clocks.find((x) => x.id === id);
  const conv = clk("convoy"); if (conv) conv.ticks = c && c.status === "in transit" ? Math.round(c.progress * conv.max) : c && c.status === "arrived" ? conv.max : 0;
  const dust = clk("dust-season"); if (dust) dust.ticks = dustSeasonTicks(date);
  return world;
}
