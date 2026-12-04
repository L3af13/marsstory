// Ground and air vehicles (bible "Industry and vehicles"; catalog in canon/vehicles.json, generated to
// data/vehicles.json and handed to setCatalog() at boot; node tests call setCatalog() with the parsed file).
// Exposed as ctx.rules.vehicles. Pure functions: no DOM, no capabilities.
//
// A colony's fleet lives in state.world.colonies[name].vehicles (HIDDEN for every colony but a leader's own):
//   [{type, count, condition: {new, worn, patched, broken}, assigned: {ice, hauling, patrol, construction,
//     survey, lift, transport, idle, repair}, stormRated?}]
// and its bookkeeping in state.world.colonies[name].fleet:
//   {v, base: {ice, hauling, patrol, deuterium}, hired: [type], unparsed: [text], repairs: [{id, type, n, conds, done, cost}],
//    deliveries: [{id, type, n, from, arrive, cost}], builds: [{id, type, n, project}], lent: [{id, kind: lend|rent, power, type, n, conds, back, rent}],
//    log: [{month, text}] (visible to that colony's leader)}
// Invariants (settle()): conditions sum to count; assignments sum to count; working units (every
// assignment but idle and repair) <= count - max(broken, repair): broken machines sit idle or in the shop.
//
// Landers and dropships are SPACECRAFT (rules/ships.js), never vehicles.

let CAT = null;
export function setCatalog(cat) {
  if (!cat || !Array.isArray(cat.classes)) throw new Error("vehicles: catalog needs a classes list");
  CAT = cat;
  return CAT;
}
export const catalog = () => CAT;
const need = () => { if (!CAT) throw new Error("vehicles: catalog not loaded (call setCatalog first)"); return CAT; };

const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const I = (v) => Math.max(0, Math.round(N(v)));
const S = (v, n = 200) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = (v) => Math.round(v * 100) / 100;

export const ASSIGN = ["ice", "hauling", "patrol", "construction", "survey", "lift", "transport", "idle", "repair"];
export const WORK = ["ice", "hauling", "patrol", "construction", "survey", "lift", "transport"];
export const CONDS = ["new", "worn", "patched", "broken"];
// Short codes for structured order ids (L1 keeps decree ids to 40 characters).
export const ACODE = { ice: "ice", hauling: "hau", patrol: "pat", construction: "con", survey: "sur", lift: "lif", transport: "tra", idle: "idl", repair: "rep" };
const AFROM = Object.fromEntries(Object.entries(ACODE).map(([k, v]) => [v, k]));
// Who gives up units first when there are too many at work (least important first).
const DROP_ORDER = ["survey", "construction", "transport", "patrol", "lift", "hauling", "ice"];

export const classes = () => need().classes;
export const classIds = () => need().classes.map((c) => c.id);
export function classBy(id) {
  const k = String(id || "").trim().toLowerCase().replace(/[^a-z]/g, "");
  return need().classes.find((c) => c.id === k || c.class.toLowerCase().replace(/[^a-z]/g, "") === k || c.plural.replace(/[^a-z]/g, "") === k) || null;
}
export const assignBy = (id) => A(need().assignments).find((a) => a.id === id) || null;
export const condBy = (id) => A(need().conditions).find((c) => c.id === id) || null;
export const label = (type, n = 1) => { const c = classBy(type); return c ? (n === 1 ? c.class.toLowerCase() : c.plural) : String(type || "vehicle"); };
export const Label = (type, n = 1) => { const s = label(type, n); return s.charAt(0).toUpperCase() + s.slice(1); };
export const canDo = (type, a) => a === "idle" || a === "repair" || N(O(classBy(type)?.cap)[a]) > 0;
export const rules = () => O(need().rules);

// ---------------- parsing the canon "Vehicles" strings ----------------
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const NOUNS = [[/tunnel borers?/, "borer"], [/road trains?/, "roadtrain"], [/crawlers?/, "crawler"], [/rovers?/, "rover"], [/thrummers?/, "thrummer"], [/tiltrotors?/, "tiltrotor"], [/skyhooks?/, "skyhook"], [/hoppers?/, "hopper"], [/heavy lifters?/, "skyhook"]];
const ADJ = ["old", "patched", "storm-rated", "construction", "armed", "raider", "stolen", "heavy", "new"];
/**
 * "18 crawlers, 3 tiltrotors, 3 thrummers, 1 skyhook, escort ships in orbit" -> {items: [{type, count, adj}], unparsed, hired}.
 * count is null when canon gives none ("road trains"). "heavy lifters on contract" are hired, not owned.
 * Plain "Lifters" (launch-field craft), exoframes, fixed lifts and ships are not vehicles: unparsed.
 */
export function parseVehicles(text) {
  const items = [], unparsed = [], hired = [];
  for (const raw of String(text || "").split(/,|;| and (?=\d|a |an |one )/i)) {
    const part = raw.trim().toLowerCase(); if (!part || part === "none") continue;
    const hit = NOUNS.find(([re]) => re.test(part));
    if (!hit) { unparsed.push(raw.trim()); continue; }
    const type = hit[1];
    if (/on contract|hired/.test(part)) { hired.push(type); continue; }
    const m = /^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/.exec(part);
    const count = m ? (/^\d+$/.test(m[1]) ? +m[1] : NUMW[m[1]]) : null;
    const adj = ADJ.filter((w) => new RegExp(`\\b${w}\\b`).test(part));
    const ex = items.find((x) => x.type === type);
    if (ex) { ex.count = ex.count == null && count == null ? null : N(ex.count) + N(count); ex.adj = [...new Set([...ex.adj, ...adj])]; }
    else items.push({ type, count, adj });
  }
  return { items, unparsed, hired };
}

// ---------------- entries ----------------
export function emptyEntry(type) {
  return { type, count: 0, condition: { new: 0, worn: 0, patched: 0, broken: 0 }, assigned: Object.fromEntries(ASSIGN.map((a) => [a, 0])) };
}
const sum = (o, keys) => keys.reduce((s, k) => s + N(O(o)[k]), 0);
export const working = (e) => sum(e.assigned, WORK);
/** Units that could work: not broken and not in the shop (the shop takes broken units first). */
export const workable = (e) => Math.max(0, e.count - Math.max(N(e.condition.broken), N(e.assigned.repair)));
/** Split n into parts by weights (largest remainder), deterministic. */
export function split(n, weights) {
  const ks = Object.keys(weights).filter((k) => weights[k] > 0); const tot = ks.reduce((s, k) => s + weights[k], 0) || 1;
  const raw = ks.map((k) => ({ k, v: (n * weights[k]) / tot })); const out = {};
  let left = n; for (const r of raw) { out[r.k] = Math.floor(r.v); left -= out[r.k]; }
  raw.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)) || ks.indexOf(a.k) - ks.indexOf(b.k));
  for (let i = 0; left > 0 && raw.length; i++, left--) out[raw[i % raw.length].k]++;
  return out;
}
/** Restore the invariants (mutates; returns the entry). */
export function settle(e) {
  e.count = I(e.count);
  const c = e.condition = O(e.condition), a = e.assigned = O(e.assigned);
  for (const k of CONDS) c[k] = I(c[k]);
  for (const k of ASSIGN) a[k] = canDo(e.type, k) ? I(a[k]) : 0;
  // conditions sum to count (trim the best first when over, add worn when under)
  let cs = sum(c, CONDS);
  for (const k of ["new", "worn", "patched", "broken"]) { if (cs <= e.count) break; const d = Math.min(c[k], cs - e.count); c[k] -= d; cs -= d; }
  if (cs < e.count) c.worn += e.count - cs;
  a.repair = Math.min(a.repair, e.count);
  // too many at work: the least important give up units to idle
  let over = working(e) - workable(e);
  for (const k of DROP_ORDER) { if (over <= 0) break; const d = Math.min(a[k], over); a[k] -= d; over -= d; }
  // assignments sum to count
  const tot = sum(a, ASSIGN);
  if (tot > e.count) { let x = tot - e.count; for (const k of ["idle", ...DROP_ORDER, "repair"]) { const d = Math.min(a[k], x); a[k] -= d; x -= d; if (!x) break; } }
  a.idle += e.count - sum(a, ASSIGN);
  if (!e.stormRated) delete e.stormRated;
  return e;
}
/** Average output factor of the units that can work (new 1, worn 0.9, patched 0.75). */
export function factor(e) {
  const c = e.condition; const n = c.new + c.worn + c.patched;
  return n ? (c.new * (condBy("new")?.factor ?? 1) + c.worn * (condBy("worn")?.factor ?? 0.9) + c.patched * (condBy("patched")?.factor ?? 0.75)) / n : 0;
}
/** Effective capacity of a fleet per assignment (units of work). */
export function capacities(list) {
  const out = Object.fromEntries(WORK.map((k) => [k, 0]));
  for (const e of A(list)) { const cl = classBy(e.type); if (!cl) continue; const f = factor(e); for (const k of WORK) out[k] += N(e.assigned[k]) * N(cl.cap[k]) * f; }
  for (const k of WORK) out[k] = r2(out[k]);
  return out;
}
export const totalCount = (list) => A(list).reduce((s, e) => s + N(e.count), 0);
export const entryOf = (list, type) => A(list).find((e) => e.type === type) || null;

/** Seed one colony's fleet from its canon "Vehicles" string, its defaults and its people. Deterministic for a rand. */
export function seedColony(name, { vehicles: text = "", population = 0, deuterium = 0, rand = Math.random } = {}) {
  const C = need(), def = O(O(C.colonyDefaults)[name]), R = O(C.rules);
  const parsed = parseVehicles(text);
  const counts = {}, adjOf = {};
  for (const it of parsed.items) { counts[it.type] = it.count != null ? it.count : N(O(def.add)[it.type], N(O(R.unlistedCount)[it.type], 3)); adjOf[it.type] = it.adj; }
  for (const [t, n] of Object.entries(O(def.add))) if (counts[t] == null) counts[t] = N(n);
  if (counts.rover == null && population > 0) counts.rover = Math.max(2, Math.round(population / N(R.roverPerPeople, 400)));
  const wealth = O(O(C.wealth)[def.wealth || "middling"]);
  const list = [];
  for (const cl of C.classes) {
    const n = I(counts[cl.id]); if (!n) continue;
    const e = emptyEntry(cl.id); e.count = n;
    const adj = adjOf[cl.id] || [];
    let mix = { new: N(wealth.new), worn: N(wealth.worn), patched: N(wealth.patched) };
    if (adj.includes("old")) mix = { new: 0, worn: 0.4, patched: 0.6 };
    if (adj.includes("patched") || adj.includes("raider") || adj.includes("stolen")) mix = { new: 0, worn: 0.2, patched: 0.8 };
    if (adj.includes("storm-rated") || adj.includes("new")) mix = { new: 0.5, worn: 0.5, patched: 0 };
    // a little seeded variety: one unit may shift a step either way
    const c = split(n, mix);
    if (n >= 3 && rand() < 0.5) { const from = c.new > 0 ? "new" : "worn", to = from === "new" ? "worn" : "patched"; if (c[from] > 0) { c[from]--; c[to] = (c[to] || 0) + 1; } }
    e.condition = { new: c.new || 0, worn: c.worn || 0, patched: c.patched || 0, broken: 0 };
    const w = O(O(def.assign)[cl.id]); const weights = Object.keys(w).length ? w : O(cl.seed);
    const sp = split(n, weights);
    for (const [k, v] of Object.entries(sp)) e.assigned[k] = v;
    if (A(def.stormRated).includes(cl.id) || adj.includes("storm-rated")) e.stormRated = true;
    list.push(settle(e));
  }
  const cap = capacities(list);
  const fleet = {
    v: 1, base: { ice: cap.ice, hauling: cap.hauling, patrol: cap.patrol, deuterium: r2(N(deuterium)) },
    hired: [...new Set([...parsed.hired, ...A(def.hired)])], unparsed: parsed.unparsed.slice(0, 6),
    repairs: [], deliveries: [], builds: [], lent: [], log: [],
  };
  return { vehicles: list, fleet };
}
/** Seed every colony in world.colonies that has no fleet yet (old saves too). places: canon places. Returns names seeded. */
export function ensureFleets(world, places = [], seed = 1) {
  const done = [];
  for (const [name, col] of Object.entries(O(world?.colonies))) {
    if (Array.isArray(col.vehicles) && col.fleet && col.fleet.base) continue;
    const p = A(places).find((x) => x.name === name);
    const rand = mulberry(hash(`veh:${seed}:${name}`));
    const st = O(col.stats);
    const out = seedColony(name, { vehicles: S(p?.public?.Vehicles, 300), population: N(st.population, N(p?.population)), deuterium: N(st.deuterium), rand });
    col.vehicles = out.vehicles; col.fleet = out.fleet;
    done.push(name);
  }
  return done;
}
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Clean a fleet from a save (unknown types dropped, invariants restored). */
export function sanitizeFleet(col) {
  const seen = new Set();
  col.vehicles = A(col.vehicles).map(O).filter((e) => { const cl = classBy(e.type); if (!cl || seen.has(cl.id)) return false; seen.add(cl.id); e.type = cl.id; return true; })
    .map((e) => settle({ type: e.type, count: Math.min(500, I(e.count)), condition: { ...O(e.condition) }, assigned: { ...O(e.assigned) }, ...(e.stormRated ? { stormRated: true } : {}) }));
  const f = col.fleet = O(col.fleet);
  f.v = 1; f.base = O(f.base); for (const k of ["ice", "hauling", "patrol", "deuterium"]) f.base[k] = r2(Math.max(0, N(f.base[k])));
  f.hired = A(f.hired).map((t) => classBy(t)?.id).filter(Boolean);
  f.unparsed = A(f.unparsed).map((x) => S(x, 80)).slice(0, 6);
  const job = (x, keys) => { x = O(x); const t = classBy(x.type)?.id; if (!t) return null; const out = { id: S(x.id, 40) || "j" + Math.random().toString(36).slice(2, 8), type: t, n: clamp(I(x.n), 1, 100) }; for (const k of keys) out[k] = typeof x[k] === "number" ? x[k] : typeof x[k] === "object" && x[k] ? { ...x[k] } : S(x[k], 80); return out; };
  f.repairs = A(f.repairs).map((x) => job(x, ["conds", "done", "cost"])).filter(Boolean).slice(-20);
  f.deliveries = A(f.deliveries).map((x) => job(x, ["from", "arrive", "cost"])).filter(Boolean).slice(-20);
  f.builds = A(f.builds).map((x) => job(x, ["project"])).filter(Boolean).slice(-10);
  f.lent = A(f.lent).map((x) => job(x, ["kind", "power", "powerName", "conds", "back", "rent"])).filter(Boolean).slice(-10);
  f.log = A(f.log).map((l) => ({ month: S(O(l).month, 7), text: S(O(l).text, 200) })).filter((l) => l.text).slice(-12);
  return col;
}

// ---------------- moving units in and out ----------------
/** Take n units out of an entry (lending, selling, losses). prefer: condition order to take from;
 *  from: assignment order to take from. Returns {n, conds}. Mutates. */
export function takeUnits(e, n, { prefer = ["worn", "new", "patched", "broken"], from = ["idle", ...DROP_ORDER] } = {}) {
  n = Math.min(I(n), e.count); if (!n) return { n: 0, conds: {} };
  const conds = {}; let left = n;
  for (const k of prefer) { const d = Math.min(e.condition[k], left); if (d) { e.condition[k] -= d; conds[k] = d; left -= d; } }
  left = n;
  for (const k of from) { const d = Math.min(e.assigned[k], left); e.assigned[k] -= d; left -= d; if (!left) break; }
  if (left) { const d = Math.min(e.assigned.repair, left); e.assigned.repair -= d; }
  e.count -= n;
  settle(e);
  return { n, conds };
}
/** Add units (deliveries, salvage, returns). Mutates the list; returns the entry. */
export function addUnits(list, type, n, conds = { worn: n }, to = "idle") {
  const cl = classBy(type); if (!cl || !(n > 0)) return null;
  let e = entryOf(list, cl.id); if (!e) { e = emptyEntry(cl.id); list.push(e); list.sort((a, b) => classIds().indexOf(a.type) - classIds().indexOf(b.type)); }
  e.count += I(n);
  for (const k of CONDS) e.condition[k] += I(O(conds)[k]);
  e.assigned[canDo(cl.id, to) ? to : "idle"] += I(n);
  return settle(e);
}
/** One condition step worse for n working units (damage). Returns how many changed. */
export function damage(e, n, rand = Math.random) {
  let done = 0;
  for (let i = 0; i < n; i++) {
    const pool = ["new", "worn", "patched"].filter((k) => e.condition[k] > 0); if (!pool.length) break;
    const k = pool[Math.floor(rand() * pool.length)]; const to = CONDS[CONDS.indexOf(k) + 1];
    e.condition[k]--; e.condition[to]++; done++;
  }
  settle(e);
  return done;
}

// ---------------- monthly wear (deterministic with rng) ----------------
/**
 * One month of wear on an entry: every unit not in the shop may slip one condition step (new -> worn ->
 * patched -> broken). Base chance by condition (catalog), times the class's fragility, times storm
 * season (ground 1.6, flyers 2.2; storm-rated machines take no storm penalty), times 0.3 for idle units.
 * Returns [{from, to, n}].
 */
export function wear(e, { storm = false, rand = Math.random } = {}) {
  const cl = classBy(e.type); if (!cl || !e.count) return [];
  const R = rules(), sw = O(R.stormWear);
  const st = storm && !e.stormRated ? N(cl.flyer ? sw.flyer : sw.ground, 1.5) : 1;
  const busy = e.count - e.assigned.repair; if (busy <= 0) return [];
  const workShare = working(e) / busy, idleW = N(R.idleWear, 0.3);
  const reserved = { broken: Math.min(e.condition.broken, e.assigned.repair), patched: Math.max(0, e.assigned.repair - e.condition.broken) };
  const events = [];
  for (const k of ["patched", "worn", "new"]) {
    const units = Math.max(0, e.condition[k] - N(reserved[k]));
    const p = clamp(N(condBy(k)?.wear, 0.05) * N(cl.fragility, 1) * st * (workShare + (1 - workShare) * idleW), 0, 0.6);
    let n = 0; for (let i = 0; i < units; i++) if (rand() < p) n++;
    if (n) { const to = CONDS[CONDS.indexOf(k) + 1]; e.condition[k] -= n; e.condition[to] += n; events.push({ from: k, to, n }); }
  }
  settle(e);
  return events;
}
/** Colonies nobody plays keep their own shops going: some broken units are patched up and every idle
 *  working unit goes back to the class's main job. Hidden. Mutates. */
export function selfMaintain(e, rand = Math.random) {
  const cl = classBy(e.type); if (!cl) return;
  const fix = Math.min(e.condition.broken, Math.max(1, Math.ceil(e.condition.broken * 0.4)));
  for (let i = 0; i < fix; i++) if (rand() < 0.7) { e.condition.broken--; e.condition.patched++; }
  if (e.condition.patched > 0 && rand() < 0.3) { e.condition.patched--; e.condition.worn++; }
  e.assigned.repair = 0; settle(e);
  const main = Object.entries(O(cl.seed)).sort((a, b) => b[1] - a[1])[0]?.[0];
  const free = workable(e) - working(e);
  if (main && free > 0 && canDo(e.type, main)) { const mv = Math.min(free, e.assigned.idle); e.assigned.idle -= mv; e.assigned[main] += mv; }
  settle(e);
}

// ---------------- what the fleet means for the colony (the leader's own colony) ----------------
/**
 * Capacity against the colony's needs. base: the fleet's capacity at seeding (canon = 100%).
 * Returns {cap, base, ratio: {ice, hauling, patrol}, lines: [summary lines, most urgent first]}.
 */
export function assess(col) {
  const list = A(col?.vehicles), f = O(col?.fleet), base = O(f.base);
  const cap = capacities(list);
  const ratio = { ice: base.ice > 0 ? r2(cap.ice / base.ice) : null, hauling: base.hauling > 0 ? r2(cap.hauling / base.hauling) : null, patrol: base.patrol > 0 ? r2(cap.patrol / base.patrol) : null };
  const lines = [];
  const crawlersNeeded = base.ice > 0 ? Math.ceil(base.ice) : 0;
  if (ratio.ice != null && ratio.ice < 0.9) lines.push({ k: "ice", sev: 3, text: `Ice output is limited by crawlers: the ice crews work at ${Math.round(ratio.ice * 100)}% of what the refineries were built for (about ${crawlersNeeded} sound crawlers needed on the ice).` });
  if (ratio.hauling != null && ratio.hauling < 0.8) lines.push({ k: "hauling", sev: 2, text: `Hauling is short (${Math.round(ratio.hauling * 100)}%): freight waits, and haulage has to be hired.` });
  const broken = list.reduce((s, e) => s + e.condition.broken - Math.min(e.condition.broken, e.assigned.repair), 0);
  if (broken) lines.push({ k: "broken", sev: 2, text: `${broken} broken machine${broken > 1 ? "s" : ""} waiting for the shop.` });
  if (!entryOf(list, "skyhook")?.count) lines.push({ k: "lift", sev: 1, text: A(f.hired).includes("skyhook") ? "No skyhook of our own: heavy lifts are hired on contract." : "No skyhook: heavy lifts must be hired." });
  const trains = N(entryOf(list, "roadtrain")?.assigned.hauling);
  if (trains && ratio.patrol != null && ratio.patrol < 0.7) lines.push({ k: "patrol", sev: 1, text: "Road trains run with thin patrol cover." });
  const idleOk = list.reduce((s, e) => s + Math.max(0, workable(e) - working(e)), 0);
  if (idleOk >= 3) lines.push({ k: "idle", sev: 0, text: `${idleOk} sound machines stand idle in the yards.` });
  lines.sort((a, b) => b.sev - a.sev);
  if (!lines.length || lines[0].sev === 0) lines.unshift({ k: "ok", sev: 0, text: "The fleet covers the colony's needs." });
  return { cap, base, ratio, lines };
}
/**
 * The monthly effect of the fleet on the leader's colony (after the storyteller's deltas). Gentle, clamped.
 * - Deuterium is capped by ice: cap = base deuterium x ice ratio x 1.1 (colonies with no ice fleet of
 *   their own get ice by road train: cap = base x hauling ratio x 1.2). Above the cap output falls by half
 *   the gap, at most 0.3 a month; with spare ice (ratio >= 1.1) it creeps up 0.05 a month toward the cap.
 * - Water: ice ratio under 0.75 costs 2 reserve days a month (under 0.4: 4); at 1.1 or more, +1 (up to 120).
 * - Hauling under 0.8 of need: hired haulage costs (1 - ratio) x base hauling x 1,500 marks (at most 12,000);
 *   under 0.5 the stores run thin (stability -1).
 * Mutates col.stats / col.economy; returns {notes, deltas}.
 */
export function applyEffects(col) {
  const a = assess(col), st = col.stats = O(col.stats), ec = col.economy = O(col.economy), base = a.base;
  const notes = [], d = { deuterium: 0, waterReserveDays: 0, treasury: 0, stability: 0 };
  const dBase = N(base.deuterium);
  let cap = null;
  if (base.ice > 0) cap = dBase * a.ratio.ice * 1.1;
  else if (base.hauling > 0 && dBase > 0) cap = dBase * a.ratio.hauling * 1.2;
  const out = N(st.deuterium);
  if (cap != null) {
    if (out > cap + 0.05) d.deuterium = -Math.min(0.3, r2((out - cap) * 0.5));
    else if ((a.ratio.ice ?? a.ratio.hauling ?? 0) >= 1.1 && out < cap - 0.2) d.deuterium = Math.min(0.05, r2(cap - out));
  }
  if (d.deuterium) { st.deuterium = clamp(Math.round((out + d.deuterium) * 10) / 10, 0, 6); d.deuterium = r2(st.deuterium - out); if (d.deuterium < 0) notes.push(`Too few machines on the ice: deuterium output fell to ${st.deuterium}.`); else if (d.deuterium > 0) notes.push(`Spare crawlers on the ice: output crept up to ${st.deuterium}.`); }
  if (a.ratio.ice != null) {
    if (a.ratio.ice < 0.75) d.waterReserveDays = a.ratio.ice < 0.4 ? -4 : -2;
    else if (a.ratio.ice >= 1.1 && N(st.waterReserveDays) < 120) d.waterReserveDays = 1;
    if (d.waterReserveDays) { st.waterReserveDays = clamp(N(st.waterReserveDays) + d.waterReserveDays, 0, 400); if (d.waterReserveDays < 0) notes.push(`The melt plant is short of ice: water reserve ${d.waterReserveDays} days.`); }
  }
  if (a.ratio.hauling != null && a.ratio.hauling < 0.8) {
    const cost = Math.min(12000, Math.round((1 - a.ratio.hauling) * base.hauling * 1500));
    if (cost > 0) { d.treasury = -cost; ec.treasury = Math.round(N(ec.treasury) - cost); if (ec.treasury < 0) { ec.debt = Math.round(N(ec.debt) - ec.treasury); ec.treasury = 0; } notes.push(`Hired haulage to cover our road trains: ${cost.toLocaleString("en-US")} marks.`); }
    if (a.ratio.hauling < 0.5) { d.stability = -1; st.stability = clamp(N(st.stability) - 1, 0, 100); notes.push("Freight backs up: the store shelves run thin."); }
  }
  return { notes, deltas: d, assess: a };
}

// ---------------- the leader's structured vehicle orders ----------------
// Decree ids (each <= 40 chars): veh:move:<type>:<n>:<from code>:<to code>  veh:repair:<type>:<n>
//   veh:buy:<type>:<n>:<arcadia|utopia|earth>  veh:build:<type>:<n>  veh:<lend|rent|sell>:<type>:<n>:<power>
export const ACTIONS = ["move", "repair", "buy", "build", "lend", "rent", "sell"];
export const YARDS = { arcadia: { name: "Corvane Arcadia", power: "corvane", label: "the Corvane Arcadia crawler yards" }, utopia: { name: "Utopia settlements", power: "compact", label: "the Utopia foundry" }, earth: { name: "Earth", power: "", label: "Earth, on the next convoy" } };
export const yardOf = (colony) => Object.keys(YARDS).find((k) => YARDS[k].name === colony) || null;
export function parseOrder(decree) {
  const p = String(decree || "").split(":"); if (p[0] !== "veh" || !ACTIONS.includes(p[1])) return null;
  const type = classBy(p[2])?.id, n = Math.round(N(p[3])); if (!type || !(n >= 1)) return null;
  const x = { action: p[1], type, n };
  if (x.action === "move") { x.from = AFROM[p[4]]; x.to = AFROM[p[5]]; if (!x.from || !x.to) return null; }
  if (x.action === "buy") { x.yard = YARDS[p[4]] ? p[4] : null; if (!x.yard) return null; }
  if (["lend", "rent", "sell"].includes(x.action)) { x.power = S(p[4], 30); if (!x.power) return null; }
  return x;
}
export function decreeOf(x) {
  const tail = x.action === "move" ? `:${ACODE[x.from]}:${ACODE[x.to]}` : x.action === "buy" ? `:${x.yard}` : ["lend", "rent", "sell"].includes(x.action) ? `:${x.power}` : "";
  return `veh:${x.action}:${x.type}:${x.n}${tail}`;
}
const fmt = (n) => Math.round(N(n)).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (m) => { const [y, mo] = String(m || "").split("-").map(Number); return y && mo ? `${MONTHS[mo - 1]} ${y}` : String(m || ""); };
export function addMonths(m, k) { const [y, mo] = String(m).split("-").map(Number); const t = y * 12 + (mo - 1) + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; }
/** Shop capacity: machines a colony's engineers can overhaul at once. */
export const shopSlots = (col) => Math.max(2, Math.ceil(N(col?.stats?.population) / 800));
/** Repair sources for n units: broken first, then patched, then worn (never those already in the shop). */
export function repairPlan(e, n) {
  const R = O(rules().repair), cl = classBy(e.type);
  const reserved = { broken: Math.min(e.condition.broken, e.assigned.repair), patched: Math.max(0, e.assigned.repair - e.condition.broken) };
  const conds = {}; let left = n, cost = 0, months = 1;
  for (const k of ["broken", "patched", "worn"]) { const d = Math.min(left, Math.max(0, e.condition[k] - N(reserved[k]))); if (d) { conds[k] = d; left -= d; cost += d * N(cl.price) * N(O(R[k]).share, 0.1); months = Math.max(months, N(O(R[k]).months, 1)); } }
  return { conds, n: n - left, cost: Math.round(cost), months };
}
/** Delivery from Earth: the order must reach Earth and be loaded before the convoy leaves (60 days),
 *  then flies the convoy's transfer and comes down from Phobos (+14 days). convoys: world/schedule.js convoys(). */
export function earthDelivery(orderDate, convoys = []) {
  const t = String(orderDate).slice(0, 10);
  const plus = (d, k) => new Date(Date.parse(d + "T00:00:00Z") + k * 864e5).toISOString().slice(0, 10);
  const c = A(convoys).find((x) => x.depart >= plus(t, 60));
  return c ? { depart: c.depart, arrive: plus(c.arrive, 14) } : null;
}
/** Price of an order (marks) and when it lands. ctx: {colony, monthEnd, convoys}. */
export function quote(x, { colony, monthEnd: end, convoys = [], month } = {}) {
  const cl = classBy(x.type); if (!cl) return null;
  const R = rules();
  if (x.action === "buy") {
    if (x.yard === "earth") { const dv = earthDelivery(end, convoys); return { cost: Math.round(cl.price * x.n * (1 + N(R.earthFreight, 0.5))), arrive: dv ? dv.arrive.slice(0, 7) : null, depart: dv?.depart || null }; }
    const own = YARDS[x.yard].name === colony;
    return { cost: Math.round(cl.price * x.n * (1 + N(O(R.yardMarkup)[own ? "own" : "other"]))), arrive: addMonths(month, own ? 2 : 3) };
  }
  if (x.action === "build") { const total = Math.round(cl.price * x.n * N(R.buildShare, 0.8)); return { cost: total, months: cl.buildMonths, monthly: Math.round(total / cl.buildMonths), arrive: addMonths(month, cl.buildMonths + 1) }; }
  if (x.action === "rent") return { rent: Math.round(cl.price * x.n * N(R.rentShare, 0.03)), months: N(R.lendMonths, 3) };
  if (x.action === "lend") return { months: N(R.lendMonths, 3) };
  return null;
}
/**
 * Why the leader can't give this vehicle order now ("" when they can).
 * env: {state, colony (the leader's colony record), pending (orders), convoys, powers: [{id, name, group}], attitude(powerId) -> level 0-4|null}
 */
export function checkOrder(x, { colony: col, colonyName, month, pending = [], convoys = [], powers = [], attitude = () => null, treasury = null } = {}) {
  if (!x) return "unknown order";
  const cl = classBy(x.type); if (!cl) return "unknown vehicle";
  const e = entryOf(col?.vehicles, x.type);
  const dup = A(pending).some((o) => o.decree === decreeOf(x));
  if (dup) return "already ordered this month";
  const tre = treasury == null ? N(col?.economy?.treasury) : treasury;
  const inShop = A(col?.fleet?.repairs).reduce((s, j) => s + N(j.n), 0);
  const pendingRepairs = A(pending).map((o) => parseOrder(o.decree)).filter((y) => y && y.action === "repair").reduce((s, y) => s + y.n, 0);
  switch (x.action) {
    case "move": {
      if (!e || !e.count) return `you have no ${cl.plural}`;
      if (x.from === x.to) return "pick two different jobs";
      if (x.to === "repair") return "use a repair order to send machines to the shop";
      if (x.from === "repair") return "machines in the shop come back when the overhaul is done";
      if (!canDo(x.type, x.to)) return `${cl.plural} can't do that work`;
      if (N(e.assigned[x.from]) < x.n) return `only ${N(e.assigned[x.from])} ${cl.plural} are ${assignBy(x.from)?.verb || x.from}`;
      if (x.from === "idle" && WORK.includes(x.to)) { const free = workable(e) - working(e); if (free < x.n) return free > 0 ? `only ${free} idle ${free === 1 ? cl.class.toLowerCase() : cl.plural} can run: the rest are broken` : `the idle ${cl.plural} are broken: repair them first`; }
      return "";
    }
    case "repair": {
      if (!e || !e.count) return `you have no ${cl.plural}`;
      const plan = repairPlan(e, x.n);
      if (plan.n < x.n) return plan.n ? `only ${plan.n} can go to the shop` : "nothing to repair";
      if (inShop + pendingRepairs + x.n > shopSlots(col)) return `the shops can take ${Math.max(0, shopSlots(col) - inShop - pendingRepairs)} more machines this month`;
      if (plan.cost > tre) return "the treasury can't cover it";
      return "";
    }
    case "buy": {
      const y = YARDS[x.yard]; if (!y) return "pick where to buy";
      if (x.yard !== "earth" && !A(cl.yards).includes(y.name)) return `${y.label} don't build ${cl.plural}`;
      const q = quote(x, { colony: colonyName, monthEnd: `${month}-28`, convoys, month });
      if (x.yard === "earth" && !q?.arrive) return "no convoy is scheduled";
      if (q.cost > tre) return "the treasury can't cover it";
      if (x.yard !== "earth" && y.name !== colonyName && attitude(y.power) === 0) return `${y.name} won't sell to you`;
      if (x.n > 12) return "at most 12 at a time";
      return "";
    }
    case "build": {
      const y = yardOf(colonyName); if (!y) return "you have no yard: buy instead";
      if (!A(cl.yards).includes(colonyName)) return `your yard doesn't build ${cl.plural}`;
      if (x.n > 6) return "at most 6 at a time";
      if (A(col?.fleet?.builds).filter((b) => b.type === x.type).length >= 2) return `two ${cl.plural} builds are already under way`;
      const q = quote(x, { colony: colonyName, month });
      if (q.monthly > Math.max(tre, 0)) return "the treasury can't carry the monthly cost";
      return "";
    }
    case "lend": case "rent": case "sell": {
      const p = A(powers).find((q) => q.id === x.power);
      if (!p) return "pick who gets them";
      if (p.earth) return "Earth is months away";
      if (p.group === "bands") return "the registries would call that arming raiders";
      if (!e || !e.count) return `you have no ${cl.plural}`;
      const free = e.count - e.assigned.repair - (x.action === "sell" ? 0 : e.condition.broken);
      if (free < x.n) return `only ${Math.max(0, free)} ${cl.plural} can go`;
      if (x.action !== "sell" && attitude(x.power) === 0) return "they'd keep them";
      return "";
    }
  }
  return "not allowed";
}
/** The order line the leader sees (may be reworded; the decree id keeps the structure). */
export function orderText(x, env = {}) {
  const cl = classBy(x.type), w = (n) => (n === 1 ? cl.class.toLowerCase() : cl.plural);
  const q = quote(x, { colony: env.colonyName, monthEnd: `${env.month}-28`, convoys: env.convoys, month: env.month }) || {};
  const pw = A(env.powers).find((p) => p.id === x.power)?.name || x.power;
  switch (x.action) {
    case "move": return `Move ${x.n} ${w(x.n)} from ${assignBy(x.from)?.label.toLowerCase()} to ${assignBy(x.to)?.label.toLowerCase()}${x.to === "idle" ? " (park them in the yard)" : ""}.`;
    case "repair": { const e = entryOf(env.colony?.vehicles, x.type); const p = e ? repairPlan(e, x.n) : { cost: 0, months: 1 }; return `Send ${x.n} ${w(x.n)} to the shop for an overhaul (about ${p.months} month${p.months > 1 ? "s" : ""}, ${fmt(p.cost)} marks).`; }
    case "buy": return x.yard === "earth" ? `Order ${x.n} ${w(x.n)} from Earth on the next convoy (${fmt(q.cost)} marks with freight; landing about ${monthLabel(q.arrive)}).` : `Buy ${x.n} ${w(x.n)} from ${YARDS[x.yard].label} (${fmt(q.cost)} marks; delivered about ${monthLabel(q.arrive)}).`;
    case "build": return `Build ${x.n} ${w(x.n)} in our own yard (${q.months} months, ${fmt(q.monthly)} marks a month).`;
    case "lend": return `Lend ${x.n} ${w(x.n)} to ${pw} for ${q.months} months, as a mark of goodwill.`;
    case "rent": return `Rent ${x.n} ${w(x.n)} to ${pw} for ${q.months} months at ${fmt(q.rent)} marks a month.`;
    case "sell": return `Sell ${x.n} ${w(x.n)} to ${pw} for about ${fmt(saleValue(env.colony, x))} marks.`;
  }
  return "";
}
/** What n units would fetch (the ones that would go: idle first, worn first). */
export function saleValue(col, x) {
  const e = entryOf(col?.vehicles, x.type), cl = classBy(x.type); if (!e || !cl) return 0;
  const tmp = JSON.parse(JSON.stringify(e)); const t = takeUnits(tmp, x.n);
  const sh = O(rules().sellShare);
  return Math.round(Object.entries(t.conds).reduce((s, [k, n]) => s + n * cl.price * N(sh[k], 0.4), 0));
}

// ---------------- the storyteller's optional "vehicles" field ----------------
export const CAUSES = ["breakdown", "storm", "raid", "accident"];
/**
 * Clean the combined call's "vehicles" field for the leader's colony: at most one in eight of a type lost
 * in a month (at least 1), at most a twelfth of the whole fleet (at least 1); storm losses only in storm
 * season; raids only on ground machines out in the field; salvage at most 2 ground units, patched or broken.
 * Returns {losses, damaged, salvage, dropped: [why]}.
 */
export function cleanReply(raw, col, { storm = false } = {}) {
  const x = O(raw), list = A(col?.vehicles), out = { losses: [], damaged: [], salvage: [], dropped: [] };
  const total = totalCount(list);
  let lostAll = 0; const lostBy = {};
  for (const l of A(x.losses).slice(0, 6).map(O)) {
    const e = entryOf(list, classBy(l.type)?.id); let n = I(l.n || 1);
    if (!e || !e.count || !n) { out.dropped.push(`loss of ${S(l.type, 30) || "?"}: not in the fleet`); continue; }
    const cause = CAUSES.includes(l.cause) ? l.cause : "accident";
    const cl = classBy(e.type);
    if (cause === "storm" && !storm) { out.dropped.push(`storm loss of ${cl.plural} outside storm season`); continue; }
    if (cause === "raid" && (cl.flyer || working(e) === 0)) { out.dropped.push(`raid on ${cl.plural} that weren't out in the field`); continue; }
    const capT = Math.max(1, Math.floor(e.count / 8)) - N(lostBy[e.type]);
    const capAll = Math.max(1, Math.floor(total / 12)) - lostAll;
    const m = Math.min(n, capT, capAll); if (m <= 0) { out.dropped.push(`more ${cl.plural} lost than plausible`); continue; }
    if (m < n) out.dropped.push(`${cl.plural} losses cut from ${n} to ${m}`);
    lostBy[e.type] = N(lostBy[e.type]) + m; lostAll += m;
    out.losses.push({ type: e.type, n: m, cause, where: S(l.where, 60) });
  }
  for (const l of A(x.damaged).slice(0, 6).map(O)) {
    const e = entryOf(list, classBy(l.type)?.id); const n = I(l.n || 1);
    if (!e || !n) continue;
    const m = Math.min(n, Math.max(1, Math.floor(e.count / 4)));
    out.damaged.push({ type: e.type, n: m, cause: CAUSES.includes(l.cause) ? l.cause : "accident" });
  }
  let salv = 0;
  for (const l of A(x.salvage).slice(0, 3).map(O)) {
    const cl = classBy(l.type); const n = I(l.n || 1);
    if (!cl || cl.flyer && cl.id !== "thrummer" || !n) continue;
    const m = Math.min(n, 2 - salv); if (m <= 0) break;
    salv += m; out.salvage.push({ type: cl.id, n: m, condition: l.condition === "patched" ? "patched" : "broken", where: S(l.where, 60) });
  }
  return out;
}
/** Apply a cleaned reply (mutates the colony). Returns visible notes. */
export function applyReply(col, c, rand = Math.random) {
  const notes = [], list = col.vehicles;
  const WHY = { breakdown: "broke down past saving", storm: "lost to storm damage", raid: "lost to dustrider raiders", accident: "lost in an accident" };
  for (const l of c.losses) {
    const e = entryOf(list, l.type); if (!e) continue;
    const from = l.cause === "raid" ? ["hauling", "patrol", "survey", "ice", "transport", "construction", "lift", "idle"] : l.cause === "breakdown" ? ["idle", ...DROP_ORDER] : ["ice", "hauling", "patrol", "survey", "transport", "construction", "lift", "idle"];
    const prefer = l.cause === "breakdown" ? ["broken", "patched", "worn", "new"] : ["worn", "patched", "new", "broken"];
    const t = takeUnits(e, l.n, { prefer, from });
    if (t.n) notes.push(`${t.n} ${label(l.type, t.n)} ${WHY[l.cause]}${l.where ? ` (${l.where})` : ""}.`);
  }
  for (const d of c.damaged) { const e = entryOf(list, d.type); if (!e) continue; const k = damage(e, d.n, rand); if (k) notes.push(`${k} ${label(d.type, k)} damaged${d.cause === "storm" ? " by the storm" : ""}.`); }
  for (const s of c.salvage) { addUnits(list, s.type, s.n, { [s.condition]: s.n }, "idle"); notes.push(`Salvage: ${s.n} ${s.condition} ${label(s.type, s.n)} recovered${s.where ? ` near ${s.where}` : ""}.`); }
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].count) list.splice(i, 1);
  return notes;
}
/** Other colonies' fleets (hidden) from a world reply's optional "vehicles": [{colony, type, n, why}]. */
export function applyWorld(world, raw, { own = "" } = {}) {
  let done = 0; const applied = [];
  for (const v of A(raw).slice(0, 8).map(O)) {
    if (done >= 6) break;
    const name = S(v.colony, 80), col = O(world?.colonies)[name];
    const cl = classBy(v.type); const n = clamp(Math.round(N(v.n)), -2, 2);
    if (!col || name === own || !cl || !n || !Array.isArray(col.vehicles)) continue;
    if (n > 0) addUnits(col.vehicles, cl.id, n, { worn: n }, Object.entries(O(cl.seed)).sort((a, b) => b[1] - a[1])[0]?.[0] || "idle");
    else { const e = entryOf(col.vehicles, cl.id); if (!e) continue; takeUnits(e, -n, { prefer: ["broken", "patched", "worn", "new"] }); if (!e.count) col.vehicles.splice(col.vehicles.indexOf(e), 1); }
    done++; applied.push({ colony: name, type: cl.id, n });
  }
  return applied;
}
