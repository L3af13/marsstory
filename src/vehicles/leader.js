// Vehicles in leader mode: the dashboard view (own colony only), the combined call's section and order
// context, the month's consequences (scheduled jobs, the leader's structured orders, the storyteller's
// optional "vehicles" field, other colonies' hidden changes, wear, effects on the colony), and the map
// markers for the leader's own road trains, crawlers and patrols. Pure functions over a state draft.
import * as V from "../rules/vehicles.js";
import { COLONIES } from "../leader/data.js";
import { monthEnd } from "../leader/state.js";
import { dealPowers, shiftAttitude, noteDealing } from "../leader/realm/relations.js";
import { convoys, stormSeason } from "../world/schedule.js";
import { distanceKm, moveToward, jitter } from "../world/geo.js";
import { uid } from "../core/ids.js";

const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const fmt = (n) => Math.round(N(n)).toLocaleString("en-US");
const pct = (r) => (r == null ? "n/a" : `${Math.round(r * 100)}%`);
const mainJob = (type) => Object.entries(O(V.classBy(type)?.seed)).sort((a, b) => b[1] - a[1])[0]?.[0] || "idle";

export const ownColony = (state) => (state?.leader ? state.world?.colonies?.[state.leader.colony] || null : null);

/** The order environment: everything checkOrder/orderText need, read from what the leader knows. */
export function orderEnv(state, { pending } = {}) {
  const L = state.leader, col = ownColony(state);
  const powers = L.relations ? dealPowers(state) : [];
  return {
    colony: col, colonyName: L.colony, month: L.month, pending: pending ?? L.orders, convoys: convoys(), powers,
    attitude: (pid) => { const r = L.relations?.[pid]; return r ? N(r.attitude?.level, 2) : null; },
  };
}

// ---------------- the view: ONLY the leader's own colony ----------------
export function fleetView(state) {
  const col = ownColony(state); if (!col || !Array.isArray(col.vehicles)) return null;
  const f = O(col.fleet), L = state.leader;
  const a = V.assess(col);
  const powers = L.relations ? dealPowers(state) : [];
  const pname = (id) => powers.find((p) => p.id === id)?.name || id;
  return {
    colony: L.colony, month: L.month, storm: stormSeason(monthEnd(L.month)),
    list: col.vehicles.map((e) => { const cl = V.classBy(e.type); return { type: e.type, name: cl.class, plural: cl.plural, role: cl.role, what: cl.what, crew: cl.crew, speed: cl.speedKmDay, count: e.count, condition: { ...e.condition }, assigned: { ...e.assigned }, factor: Math.round(V.factor(e) * 100), stormRated: !!e.stormRated }; }),
    assess: a, total: V.totalCount(col.vehicles), shop: { slots: V.shopSlots(col), used: A(f.repairs).reduce((s, j) => s + j.n, 0) },
    repairs: A(f.repairs).map((j) => ({ ...j })), deliveries: A(f.deliveries).map((j) => ({ ...j })), lent: A(f.lent).map((j) => ({ ...j, powerName: pname(j.power) })),
    builds: A(f.builds).map((b) => { const p = A(col.projects).find((x) => x.id === b.project); return { ...b, progress: p ? p.progress : 0, months: p ? p.months : 0, status: p ? p.status : "gone" }; }),
    log: A(f.log).slice(-6), hired: A(f.hired), yard: V.yardOf(L.colony), powers,
  };
}

// ---------------- the combined call ----------------
/** The prompt section (true numbers: the leader sees these too). Kept near 1.2 KB. */
export function leaderSection(state) {
  const col = ownColony(state); if (!col) return "";
  const f = O(col.fleet), a = V.assess(col), L = state.leader;
  const rows = col.vehicles.map((e) => `- ${V.label(e.type, 2)} ${e.count} (${e.condition.new}/${e.condition.worn}/${e.condition.patched}/${e.condition.broken}): ${V.ASSIGN.filter((k) => e.assigned[k]).map((k) => `${k} ${e.assigned[k]}`).join(", ")}${e.stormRated ? "; storm-rated" : ""}`).join("\n");
  const jobs = [
    ...A(f.repairs).map((j) => `${j.n} ${V.label(j.type, j.n)} in the shop until ${j.done}`),
    ...A(f.deliveries).map((j) => `${j.n} ${V.label(j.type, j.n)} due ${j.arrive} from ${j.from}`),
    ...A(f.lent).map((j) => `${j.n} ${V.label(j.type, j.n)} ${j.kind === "rent" ? "rented" : "lent"} to ${j.power} until ${j.back}`),
  ];
  return `Fleet (count; new/worn/patched/broken; jobs):
${rows || "- none"}
Capacity vs need: ice ${pct(a.ratio.ice)}, hauling ${pct(a.ratio.hauling)}, patrol ${pct(a.ratio.patrol)}. ${a.lines[0].text}${jobs.length ? `\nUnder way: ${jobs.join("; ")}.` : ""}
Storm season: ${stormSeason(monthEnd(L.month)) ? "yes" : "no"}.
Optional top-level reply field "vehicles": {"losses": [{"type": "crawler", "n": 1, "cause": "breakdown|storm|raid|accident", "where": ""}], "damaged": [{"type", "n", "cause"}], "salvage": [{"type", "n", "condition": "patched|broken", "where": ""}]}. Only what the month earned: patched machines break down, storms damage machines in the field (storm season only), dustriders raid road trains with thin patrol cover; most months nothing. The game caps losses (about 1 in 8 of a type) and runs deliveries, repairs and builds on its own schedule; VEHICLE ORDERs are applied from their status.
Other colonies' fleets (hidden) change rarely: in "world" you may add "vehicles": [{"colony": "name", "type": "rover", "n": -1, "why": "short"}] (|n| <= 2).`;
}
/** Vehicle orders among the month's orders: [{n, orderId, spec, text}]. */
export function vehicleActions(orders) {
  return A(orders).map((o, i) => ({ n: i + 1, orderId: o.id, spec: V.parseOrder(o.decree), text: o.text })).filter((x) => x.spec);
}
export function contextLine(state, { n, spec }) {
  const env = orderEnv(state, { pending: [] });
  const why = V.checkOrder(spec, env);
  const x = spec, cl = V.classBy(x.type);
  const what = x.action === "move" ? `move ${x.n} ${cl.plural} from ${x.from} to ${x.to}` : x.action === "buy" ? `buy ${x.n} ${cl.plural} from ${V.YARDS[x.yard].name}` : ["lend", "rent", "sell"].includes(x.action) ? `${x.action} ${x.n} ${cl.plural} to ${x.power}` : `${x.action} ${x.n} ${cl.plural}`;
  return `VEHICLE ORDER ${n}: ${what}.${why ? ` NOT POSSIBLE (${why}): mark it failed.` : " The game applies it and its cost from the status (partial = half)."}`;
}

// ---------------- the month ----------------
const charge = (col, amt) => { const ec = col.economy = O(col.economy); ec.treasury = Math.round(N(ec.treasury) - amt); if (ec.treasury < 0) { ec.debt = Math.round(N(ec.debt) - ec.treasury); ec.treasury = 0; } };
const logLine = (col, month, text) => { const f = col.fleet; f.log = A(f.log); f.log.push({ month, text: String(text).slice(0, 200) }); if (f.log.length > 12) f.log.splice(0, f.log.length - 12); };
/** Scheduled jobs whose time has come (repairs, deliveries, builds, lent machines coming home, rent). Mutates. */
export function progressJobs(st, col, { key, own, world }) {
  const f = col.fleet, list = col.vehicles, notes = [];
  f.repairs = A(f.repairs).filter((j) => {
    if (j.done > key) return true;
    const e = V.entryOf(list, j.type); if (!e) return false;
    let n = 0; for (const [k, c] of Object.entries(O(j.conds))) { const d = Math.min(c, e.condition[k]); e.condition[k] -= d; e.condition.worn += d; n += d; }
    const back = Math.min(j.n, e.assigned.repair); e.assigned.repair -= back; e.assigned.idle += back; V.settle(e);
    const to = mainJob(e.type), free = Math.min(back, V.workable(e) - V.working(e), e.assigned.idle);
    if (free > 0 && to !== "idle") { e.assigned.idle -= free; e.assigned[to] += free; V.settle(e); }
    notes.push(`${back} ${V.label(j.type, back)} back from the shop, overhauled${free > 0 && to !== "idle" ? ` and ${V.assignBy(to).verb}` : ""}.`);
    return false;
  });
  f.deliveries = A(f.deliveries).filter((j) => {
    if (j.arrive > key) return true;
    V.addUnits(list, j.type, j.n, { new: j.n }, mainJob(j.type));
    notes.push(`${j.n} new ${V.label(j.type, j.n)} delivered from ${j.from === "Earth" ? "Earth" : j.from} and put to work.`);
    return false;
  });
  f.builds = A(f.builds).filter((b) => {
    const p = A(col.projects).find((x) => x.id === b.project);
    if (!p || p.status === "abandoned") { notes.push(`The build of ${b.n} ${V.label(b.type, b.n)} was given up.`); return false; }
    if (p.status !== "done") return true;
    V.addUnits(list, b.type, b.n, { new: b.n }, mainJob(b.type));
    notes.push(`Our yard rolled out ${b.n} new ${V.label(b.type, b.n)}.`);
    return false;
  });
  f.lent = A(f.lent).filter((j) => {
    if (j.kind === "rent" && j.rent > 0) { col.economy.treasury = Math.round(N(col.economy.treasury) + j.rent); notes.push(`Rent for ${j.n} ${V.label(j.type, j.n)}: ${fmt(j.rent)} marks.`); }
    if (j.back > key) return true;
    V.addUnits(list, j.type, j.n, O(j.conds), mainJob(j.type));
    notes.push(`${j.n} ${V.label(j.type, j.n)} came back from ${j.powerName || j.power}.`);
    return false;
  });
  return notes;
}
/**
 * The leader's vehicle orders, by each order's status (done/ongoing: in full; partial: half, rounded up;
 * failed: nothing). Every order is checked again against the state at the month's end. Mutates.
 */
export function applyOrders(st, col, { actions, r, month, key }) {
  const notes = [], rejected = [], applied = [];
  const L = st.leader, own = L.power;
  const env = orderEnv(st, { pending: [] });
  const status = (a) => r.outcomes.find((o) => o.id === a.orderId)?.status || "failed";
  for (const a of actions) {
    const s = status(a); if (s === "failed") continue;
    const x = { ...a.spec, n: s === "partial" ? Math.max(1, Math.ceil(a.spec.n / 2)) : a.spec.n };
    const why = V.checkOrder(x, { ...env, treasury: N(col.economy?.treasury) });
    const cl = V.classBy(x.type);
    if (why) { rejected.push(`Vehicle order ${a.n} (${x.action} ${cl.plural}) could not be carried out: ${why}.`); continue; }
    const e = V.entryOf(col.vehicles, x.type);
    switch (x.action) {
      case "move": e.assigned[x.from] -= x.n; e.assigned[x.to] += x.n; V.settle(e); notes.push(`${x.n} ${V.label(x.type, x.n)} now ${V.assignBy(x.to).verb}.`); break;
      case "repair": {
        const plan = V.repairPlan(e, x.n);
        charge(col, plan.cost);
        let left = plan.n; for (const k of ["idle", "survey", "construction", "transport", "patrol", "lift", "hauling", "ice"]) { const d = Math.min(e.assigned[k], left); e.assigned[k] -= d; left -= d; if (!left) break; }
        e.assigned.repair += plan.n; V.settle(e);
        col.fleet.repairs.push({ id: uid("vr"), type: x.type, n: plan.n, conds: plan.conds, done: V.addMonths(key, plan.months), cost: plan.cost });
        notes.push(`${plan.n} ${V.label(x.type, plan.n)} went into the shop (${fmt(plan.cost)} marks; back about ${V.monthLabel(V.addMonths(key, plan.months))}).`);
        break;
      }
      case "buy": {
        const q = V.quote(x, { colony: L.colony, monthEnd: monthEnd(month), convoys: env.convoys, month });
        charge(col, q.cost);
        col.fleet.deliveries.push({ id: uid("vd"), type: x.type, n: x.n, from: V.YARDS[x.yard].name, arrive: q.arrive, cost: q.cost });
        notes.push(`Bought ${x.n} ${V.label(x.type, x.n)} from ${V.YARDS[x.yard].label} for ${fmt(q.cost)} marks; due about ${V.monthLabel(q.arrive)}.`);
        break;
      }
      case "build": {
        const q = V.quote(x, { colony: L.colony, month });
        let id = `veh-build-${x.type}`; while (A(col.projects).some((p) => p.id === id)) id += "-2";
        col.projects = A(col.projects); col.projects.push({ id, name: `Build ${x.n} ${V.label(x.type, x.n)}`, months: q.months, progress: 0, cost: q.monthly, status: "active", started: key, note: "our own yard" });
        col.fleet.builds.push({ id: uid("vb"), type: x.type, n: x.n, project: id });
        notes.push(`Our yard laid down ${x.n} ${V.label(x.type, x.n)} (${q.months} months).`);
        break;
      }
      case "lend": case "rent": case "sell": {
        const pw = env.powers.find((p) => p.id === x.power);
        if (x.action === "sell") {
          const value = V.saleValue(col, x); const t = V.takeUnits(e, x.n, { prefer: ["broken", "patched", "worn", "new"] });
          col.economy.treasury = Math.round(N(col.economy.treasury) + value);
          const theirs = pw?.colony && st.world.colonies[pw.colony];
          if (theirs && Array.isArray(theirs.vehicles)) V.addUnits(theirs.vehicles, x.type, t.n, t.conds, mainJob(x.type));
          if (st.world.attitudes) shiftAttitude(st.world, x.power, own, 2);
          notes.push(`Sold ${t.n} ${V.label(x.type, t.n)} to ${pw?.name || x.power} for ${fmt(value)} marks.`);
        } else {
          const q = V.quote(x, {});
          const t = V.takeUnits(e, x.n, { prefer: ["worn", "new", "patched"] });
          col.fleet.lent.push({ id: uid("vl"), kind: x.action, power: x.power, powerName: pw?.name || x.power, type: x.type, n: t.n, conds: t.conds, back: V.addMonths(key, q.months), rent: x.action === "rent" ? q.rent : 0 });
          if (st.world.attitudes) shiftAttitude(st.world, x.power, own, x.action === "lend" ? 4 : 1);
          notes.push(`${x.action === "lend" ? "Lent" : "Rented out"} ${t.n} ${V.label(x.type, t.n)} to ${pw?.name || x.power} until ${V.monthLabel(V.addMonths(key, q.months))}.`);
        }
        const rel = L.relations?.[x.power]; if (rel) noteDealing(rel, key, notes[notes.length - 1]);
        break;
      }
    }
    if (!e.count) col.vehicles.splice(col.vehicles.indexOf(e), 1);
    applied.push(a);
  }
  return { notes, rejected, applied };
}
/**
 * The whole vehicle month (leader mode), after applyResolution: jobs, orders, the storyteller's changes,
 * other colonies' hidden changes, wear on every fleet (other colonies also patch themselves up), then the
 * fleet's effect on the leader's colony. Returns {notes (visible), rejected, applied, hiddenChanges}.
 */
export function applyVehicleMonth(st, { actions = [], r, month, key, rand = Math.random }) {
  const L = st.leader, W = st.world, col = W.colonies[L.colony];
  if (!col || !Array.isArray(col.vehicles)) return { notes: [], rejected: [], applied: [] };
  const storm = stormSeason(monthEnd(month));
  const notes = [...progressJobs(st, col, { key, own: L.power, world: W })];
  const ord = applyOrders(st, col, { actions, r, month, key });
  notes.push(...ord.notes);
  const raw = O(r.raw).vehicles;
  const clean = V.cleanReply(raw, col, { storm });
  notes.push(...V.applyReply(col, clean, rand));
  const hidden = V.applyWorld(W, O(r.world).vehicles, { own: L.colony });
  // wear: the leader's fleet in the open; every other colony also patches itself up (hidden)
  const worn = [];
  for (const [name, c] of Object.entries(W.colonies)) {
    if (!Array.isArray(c.vehicles)) continue;
    for (const e of c.vehicles) {
      const ev = V.wear(e, { storm, rand });
      if (name === L.colony) for (const x of ev) if (x.to === "broken") worn.push(`${x.n} ${V.label(e.type, x.n)} broke down${storm ? " in the storm season" : ""}.`);
      if (name !== L.colony) V.selfMaintain(e, rand);
    }
  }
  notes.push(...worn);
  const fx = V.applyEffects(col);
  notes.push(...fx.notes);
  for (const n of notes) logLine(col, key, n);
  return { notes, rejected: [...ord.rejected, ...clean.dropped.map((d) => `The storyteller's word on the fleet was trimmed: ${d}.`).slice(0, 2)], applied: ord.applied, hidden, effects: fx };
}
/** Person mode (and any month without a leader): wear and self-maintenance for every fleet, hidden. */
export function worldWear(world, { month, rand = Math.random }) {
  const storm = stormSeason(monthEnd(month));
  for (const c of Object.values(O(world?.colonies))) for (const e of A(c.vehicles)) { V.wear(e, { storm, rand }); V.selfMaintain(e, rand); }
}

// ---------------- the leader's decrees ----------------
export function vehicleDecrees(state) {
  const v = fleetView(state); if (!v) return [];
  const env = orderEnv(state);
  const out = [];
  const offer = (x, label, weight) => { if (!V.checkOrder(x, env)) out.push({ id: V.decreeOf(x), label, text: V.orderText(x, env), weight }); };
  for (const e of v.list) {
    const free = Math.min(e.assigned.idle, Math.max(0, e.count - Math.max(e.condition.broken, e.assigned.repair) - V.WORK.reduce((s, k) => s + e.assigned[k], 0)));
    const job = mainJob(e.type);
    if (free > 0 && job !== "idle") offer({ action: "move", type: e.type, n: free, from: "idle", to: job }, `Put idle ${e.plural} to work`, 5.5);
    const broken = e.condition.broken - Math.min(e.condition.broken, e.assigned.repair);
    if (broken > 0) { const room = Math.max(0, v.shop.slots - v.shop.used); const n = Math.min(broken, room); if (n) offer({ action: "repair", type: e.type, n }, `Repair broken ${n === 1 ? e.name.toLowerCase() : e.plural}`, 6); }
  }
  if (v.assess.ratio.ice != null && v.assess.ratio.ice < 0.9) {
    const y = v.yard || "arcadia"; offer({ action: "buy", type: "crawler", n: 1, yard: v.yard && V.classBy("crawler").yards.includes(state.leader.colony) ? v.yard : y }, "Buy a crawler", 4.5);
  }
  if (!v.list.some((e) => e.type === "skyhook") && !v.hired.includes("skyhook")) offer({ action: "buy", type: "skyhook", n: 1, yard: "earth" }, "Order a skyhook from Earth", 2.5);
  const rv = v.list.find((e) => e.type === "rover");
  if (v.assess.lines.some((l) => l.k === "patrol") && rv && rv.assigned.transport >= 2) offer({ action: "move", type: "rover", n: 2, from: "transport", to: "patrol" }, "Rovers to guard the road trains", 4);
  return out;
}

// ---------------- the map: the leader's own machines, as seen ----------------
const hashStr = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const frac = (s) => (hashStr(s) % 1000) / 1000;
/** Up to three "seen" intel items: a road train on its run, the crawlers on the ice, a patrol. places: canon places. */
export function ownMarkers(state, places = []) {
  const L = state.leader, col = ownColony(state); if (!col || !Array.isArray(col.vehicles)) return [];
  const here = A(places).find((p) => p.name === L.colony)?.coords; if (!here) return [];
  const key = L.month, asOf = `${key}-01`, out = [];
  const rnd = (() => { let a = hashStr(`${L.colony}:${key}`); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const pos = (p) => ({ view: "ground", lon: +(+p.lon).toFixed(2), lat: +(+p.lat).toFixed(2) });
  const ownPowers = new Set([L.power, ...(COLONIES[L.colony]?.forces || [])]);
  const trains = N(V.entryOf(col.vehicles, "roadtrain")?.assigned.hauling);
  if (trains > 0) {
    const ent = Object.values(O(state.world.entities)).find((e) => e.kind === "roadTrain" && ownPowers.has(e.owner) && e.route?.to);
    const destName = ent ? (ent.route.from === L.colony || !ent.route.from ? ent.route.to : ent.route.from) : null;
    let dest = destName && A(places).find((p) => p.name === destName && p.coords)?.coords;
    let dn = destName;
    if (!dest) { const near = A(places).filter((p) => p.coords && p.name !== L.colony && p.type !== "Ruin").map((p) => ({ p, km: distanceKm(here, p.coords) })).filter((x) => x.km > 150).sort((a, b) => a.km - b.km)[0]; dest = near?.p.coords; dn = near?.p.name; }
    if (dest) {
      const km = distanceKm(here, dest), f = 0.2 + frac(`rt:${key}`) * 0.6;
      out.push({ about: `Your road train (${L.colony} to ${dn})`, kind: "roadTrain", source: "seen", reliability: 1, asOf, where: L.colony, text: `${trains} of your road train${trains > 1 ? "s run" : " runs"} between ${L.colony} and ${dn} (about ${Math.round(km)} km); one is about ${Math.round(km * f)} km out.`, marker: pos(moveToward(here, dest, km * f)) });
    }
  }
  const ice = A(col.vehicles).filter((e) => e.type === "crawler" || e.type === "borer").reduce((s, e) => s + e.assigned.ice, 0);
  if (ice > 0) out.push({ about: "Your crawlers on the ice", kind: "crawlerFleet", source: "seen", reliability: 1, asOf, where: L.colony, text: `${ice} of your machine${ice > 1 ? "s are" : " is"} working the ice fields outside ${L.colony}.`, marker: pos(jitter(here, 140, rnd)) });
  const pat = A(col.vehicles).reduce((s, e) => s + N(e.assigned.patrol), 0);
  if (pat > 0) out.push({ about: "Your patrol", kind: "garrison", source: "seen", reliability: 1, asOf, where: L.colony, text: `${pat} of your rovers and flyers ride patrol around ${L.colony}.`, marker: pos(jitter(here, 220, rnd)) });
  return out;
}
export const MARKER_ABOUT = /^(Your road train \(|Your crawlers on the ice$|Your patrol$)/;
