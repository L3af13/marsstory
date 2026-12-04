// Leader mode L3: districts (SPEC §14 "Territory"). Pure functions over state.world (no DOM).
//
// state.world.districts: { "<atlas district id>": {
//   holder: powerId|null, stage: "claimed"|"held"|"settled"|null (the holder's stage), claimants: [powerId],
//   since: "YYYY-MM-DD"|"", contested: bool, camps?: bool (rival prospectors' camps, holder unknown),
//   lawless?: bool, registry: "accord"|"federation"|"", outpost?: bool,
//   log: [{month, power, action, registry}]          PUBLIC registry record (last 6)
//   surveys: [powerId], planned: [powerId] } }       HIDDEN (only the leader's own power is ever shown)
// Only districts with something on record are stored. state.world.roads: [{a, b, power, since}] (public).
// "surveyed" is a stage of the power that surveyed it, not of the district: a district a power surveyed
// but neither holds nor claims is "surveyed" for that power only.
import { distanceKm } from "../../world/geo.js";
import { REGIONS } from "../../world/data.js";
import { OWNER_POWER, NAMED_POWER, NO_POWER, ANCHOR_ALIAS, SEED_CLAIMANTS, REGISTRIES, REACH, ACTIONS, PUBLIC_ACTIONS, SETTLE_MONTHS, WORLD_CHANGES } from "./data.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const uniq = (a) => [...new Set(a)];

// ---------------- the atlas index ----------------
/** Index over the public atlas (dist/data/atlas.json or canon/source/atlas.json). */
export function districtIndex(atlas) {
  const list = A(atlas?.districts).map((d) => ({ id: String(d.id), n: d.n, r: d.r, x: +d.x, y: +d.y, o: d.o || null, c: +d.c || 0 }));
  const byId = new Map(list.map((d) => [d.id, d]));
  const byName = new Map(list.map((d) => [d.n.toLowerCase(), d]));
  const places = [...A(atlas?.settlements).map((p) => ({ ...p, k: "settlement" })), ...A(atlas?.outposts)].map((p) => ({ n: p.n, o: p.o || null, x: +p.x, y: +p.y, k: p.k || "outpost" }));
  return { list, byId, byName, places };
}
export const centre = (d) => ({ lon: d.x, lat: d.y });
export const placePower = (p) => (NO_POWER.has(p.n) ? null : NAMED_POWER[p.n] || (p.o ? OWNER_POWER[p.o] || null : null));
export const districtPower = (d) => NAMED_POWER[d.n] || (d.o ? OWNER_POWER[d.o] || null : null);
/** "57", 57, "[57] Phlegra Montes", "Phlegra Montes" -> the atlas district, or null. */
export function findDistrict(idx, ref) {
  if (ref == null) return null;
  const s = S(String(ref), 120);
  const m = /^[\[#]?(\d{1,4})\]?/.exec(s);
  if (m && idx.byId.has(m[1])) return idx.byId.get(m[1]);
  const name = s.replace(/^(\[\d+\]|#\d+)\s*/, "").toLowerCase();
  if (idx.byName.has(name)) return idx.byName.get(name);
  const hits = idx.list.filter((d) => name.length >= 5 && (d.n.toLowerCase().includes(name) || name.includes(d.n.toLowerCase())));
  return hits.length === 1 ? hits[0] : null;
}

// ---------------- seeding (canon holdings) ----------------
const blank = () => ({ holder: null, stage: null, claimants: [], since: "", contested: false, registry: "", log: [], surveys: [], planned: [] });
/** state.world.districts from the canon holdings (idempotent: existing records are kept). */
export function seedDistricts(world, idx) {
  const out = world.districts = O(world.districts);
  world.roads = A(world.roads);
  // a settlement's own district (the owner's district nearest to it) is settled; the rest of the holding held
  const settledIds = new Set();
  for (const p of idx.places.filter((x) => x.k === "settlement")) {
    let best = null, bd = Infinity;
    for (const d of idx.list) if (d.o && d.o === p.o) { const k = distanceKm(centre(d), { lon: p.x, lat: p.y }); if (k < bd) { bd = k; best = d; } }
    if (best && bd < 600) settledIds.add(best.id);
  }
  for (const d of idx.list) {
    if (out[d.id]) continue;
    const pw = districtPower(d);
    if (pw) out[d.id] = { ...blank(), holder: pw, stage: settledIds.has(d.id) ? "settled" : "held", surveys: [pw] };
    else if (d.c === 1) { const cl = SEED_CLAIMANTS[d.n] || []; out[d.id] = { ...blank(), stage: "claimed", claimants: cl.slice(), contested: true, ...(cl.length ? {} : { camps: true }), surveys: cl.slice() }; }
    else if (d.c === 2) out[d.id] = { ...blank(), lawless: true };
  }
  return out;
}
/** A clean copy of world.districts from a save. */
export function sanitizeDistricts(v, idx) {
  const out = {};
  for (const [id, r0] of Object.entries(O(v))) {
    if (idx && !idx.byId.has(id)) continue;
    const r = O(r0);
    out[id] = { holder: S(r.holder, 40) || null, stage: ["claimed", "held", "settled"].includes(r.stage) ? r.stage : null, claimants: uniq(A(r.claimants).map((x) => S(x, 40)).filter(Boolean)).slice(0, 6),
      since: /^\d{4}-\d{2}-\d{2}$/.test(r.since) ? r.since : "", contested: !!r.contested, registry: REGISTRIES[r.registry] ? r.registry : "",
      log: A(r.log).slice(-6).map((e) => ({ month: S(O(e).month, 7), power: S(O(e).power, 40), action: S(O(e).action, 12), registry: S(O(e).registry, 12) })),
      surveys: uniq(A(r.surveys).map((x) => S(x, 40)).filter(Boolean)).slice(0, 12), planned: uniq(A(r.planned).map((x) => S(x, 40)).filter(Boolean)).slice(0, 6),
      ...(r.camps ? { camps: true } : {}), ...(r.lawless ? { lawless: true } : {}), ...(r.outpost ? { outpost: true } : {}) };
  }
  return out;
}
export const recOf = (world, id) => O(world?.districts)[id] || null;

// ---------------- reach ----------------
/** Where a power reaches from: [{lon, lat, firm, why}]. */
export function anchorsFor(world, idx, power) {
  const powers = [power, ...(ANCHOR_ALIAS[power] || [])];
  const out = [];
  for (const [id, r] of Object.entries(O(world.districts))) {
    if (!powers.includes(r.holder)) continue;
    const d = idx.byId.get(id); if (!d) continue;
    out.push({ ...centre(d), firm: r.stage === "held" || r.stage === "settled", why: d.n, id });
  }
  for (const p of idx.places) if (powers.includes(placePower(p))) out.push({ lon: p.x, lat: p.y, firm: true, why: p.n });
  // a road makes both ends firm ground for its builder
  for (const rd of A(world.roads)) if (powers.includes(rd.power)) for (const end of [rd.a, rd.b]) { const d = idx.byId.get(String(end)); if (d) out.push({ ...centre(d), firm: true, why: `road to ${d.n}`, id: d.id }); }
  if (!out.length) {
    // a power with no ground of its own (a band) reaches from its seat
    const seat = S(world.powers?.[power]?.seat, 80);
    const p = idx.places.find((x) => x.n === seat); const rg = REGIONS[seat];
    if (p) out.push({ lon: p.x, lat: p.y, firm: true, why: p.n });
    else if (rg) out.push({ lon: rg[0], lat: rg[1], firm: true, why: seat });
  }
  return out;
}
/** Distance from a power's nearest firm and weak anchors to a district: {firm, weak, from}. */
export function reachOf(world, idx, power, d) {
  let firm = Infinity, weak = Infinity, from = "";
  for (const a of anchorsFor(world, idx, power)) {
    const k = distanceKm(a, centre(d));
    if (a.firm && k < firm) { firm = k; from = a.why; }
    if (k < weak) weak = k;
  }
  return { firm, weak, from };
}
export const inReach = (rc, kind) => rc.firm <= REACH[kind].firm || rc.weak <= REACH[kind].weak;
const isEarth = (world, power) => { const p = world.powers?.[power]; return !p || p.kind === "earth" || p.seat === "Earth"; };

// ---------------- the stage a power sees for itself ----------------
/** A power's own stage in a district: "settled"|"held"|"claimed"|"claimant"|"surveyed"|null. */
export function stageFor(rec, power) {
  if (!rec) return null;
  if (rec.holder === power) return rec.stage || "claimed";
  if (A(rec.claimants).includes(power)) return "claimant";
  if (A(rec.surveys).includes(power)) return "surveyed";
  return null;
}

// ---------------- validation (world turns and the leader's orders alike) ----------------
/**
 * Is a district change allowed? ch: {district, power, action}. opts: {month}.
 * Returns {ok, reason, d, rec}. Canon rules: no teleporting (reach), no Earth hands on Mars ground, a
 * colony's home ground can't be claimed, no registry records claims in lawless ground, one stage a step.
 */
export function validateChange(world, idx, ch, { month = "" } = {}) {
  const c = O(ch), power = S(c.power, 40), action = S(c.action, 12);
  const d = findDistrict(idx, c.district);
  const no = (reason) => ({ ok: false, reason, d, rec: d ? recOf(world, d.id) : null });
  if (!d) return no(`unknown district "${S(c.district, 60)}"`);
  if (!world.powers?.[power]) return no(`unknown power "${power}"`);
  if (!ACTIONS.includes(action)) return no(`unknown action "${action}"`);
  if (isEarth(world, power)) return no("Earth is months away: Earth powers act through their people on Mars");
  const rec = recOf(world, d.id) || blank();
  const rc = () => reachOf(world, idx, power, d);
  const far = (kind) => { const r = rc(); return inReach(r, kind) ? "" : `${d.n} is out of reach (${Math.round(Math.min(r.firm, r.weak))} km from the nearest ground they hold; no teleporting)`; };
  switch (action) {
    case "survey": case "plan": { const f = far(action === "plan" ? "claim" : "survey"); return f ? no(f) : { ok: true, d, rec }; }
    case "claim": case "contest": {
      if (rec.holder === power) return no(`${d.n} is already theirs`);
      if (rec.stage === "settled") return no(`${d.n} is a colony's home ground; no registry will record a claim on it`);
      if (rec.lawless && action === "claim") return no(`${d.n} is lawless dustrider ground: no registry records claims there; it must be taken and held first`);
      if (action === "contest" && !rec.holder && !A(rec.claimants).length && !rec.camps && !rec.lawless) return no(`nobody holds ${d.n}: file a claim instead`);
      const f = far("claim"); return f ? no(f) : { ok: true, d, rec };
    }
    case "hold": return rec.holder !== power ? no(`they don't hold the claim on ${d.n}`) : rec.stage !== "claimed" ? no(`${d.n} is not at the claimed stage (one stage a step)`) : { ok: true, d, rec };
    case "settle": {
      if (rec.holder !== power || rec.stage !== "held") return no(`${d.n} must be held before it is settled`);
      if (rec.since && month && monthsBetween(rec.since.slice(0, 7), month) < SETTLE_MONTHS) return no(`${d.n} was held only since ${rec.since}; settling takes ${SETTLE_MONTHS} months`);
      return { ok: true, d, rec };
    }
    case "win": {
      if (rec.holder === power) return no(`${d.n} is already theirs`);
      if (rec.stage === "settled") return no(`${d.n} is a colony's home ground`);
      if (!A(rec.claimants).includes(power)) return no(`they have no claim on ${d.n} to win`);
      return { ok: true, d, rec };
    }
    case "withdraw": return rec.holder === power || A(rec.claimants).includes(power) || A(rec.planned).includes(power) ? { ok: true, d, rec } : no(`they have no claim on ${d.n}`);
  }
  return no("not allowed");
}
export function monthsBetween(a, b) { const [y1, m1] = String(a).split("-").map(Number), [y2, m2] = String(b).split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1); }

/** Apply a validated change (mutates world). Returns {public: bool, text} for a registry notice. */
export function applyChange(world, d, ch, { date, month }) {
  const recs = world.districts = O(world.districts);
  const rec = recs[d.id] = recs[d.id] || blank();
  for (const k of ["claimants", "surveys", "planned", "log"]) rec[k] = A(rec[k]);
  const power = S(ch.power, 40), action = S(ch.action, 12), reg = REGISTRIES[ch.registry] ? ch.registry : "";
  const without = (list, p) => list.filter((x) => x !== p);
  switch (action) {
    case "survey": rec.surveys = uniq([...rec.surveys, power]); break;
    case "plan": rec.planned = uniq([...rec.planned, power]); rec.surveys = uniq([...rec.surveys, power]); break;
    case "claim":
      rec.planned = without(rec.planned, power); rec.surveys = uniq([...rec.surveys, power]);
      if (!rec.holder && !rec.claimants.length && !rec.camps && !rec.lawless) { rec.holder = power; rec.stage = "claimed"; rec.since = date; rec.registry = reg; }
      else rec.claimants = uniq([...rec.claimants, power]);
      break;
    case "contest": rec.planned = without(rec.planned, power); rec.claimants = uniq([...rec.claimants, power]); break;
    case "hold": rec.stage = "held"; rec.outpost = true; rec.since = date; break;
    case "settle": rec.stage = "settled"; rec.since = date; break;
    case "win":
      rec.claimants = without(rec.claimants, power);
      rec.stage = rec.holder && (rec.stage === "held") ? "held" : "claimed";
      rec.holder = power; rec.since = date; rec.lawless = false; delete rec.lawless; delete rec.camps;
      if (reg) rec.registry = reg;
      break;
    case "withdraw":
      rec.planned = without(rec.planned, power); rec.claimants = without(rec.claimants, power);
      if (rec.holder === power) { rec.holder = null; rec.stage = rec.claimants.length ? "claimed" : null; rec.since = date; rec.registry = ""; delete rec.outpost; }
      break;
  }
  if (!rec.holder && rec.claimants.length === 1 && !rec.camps && action === "withdraw") { rec.holder = rec.claimants[0]; rec.claimants = []; rec.stage = "claimed"; }
  rec.contested = !!(rec.camps || (rec.holder && rec.claimants.length) || (!rec.holder && rec.claimants.length > 1));
  const pub = PUBLIC_ACTIONS.has(action) && !ch.secret;
  if (pub) { rec.log.push({ month, power, action, registry: reg }); if (rec.log.length > 6) rec.log.splice(0, rec.log.length - 6); }
  return { public: pub, rec };
}

/** Validate and apply a world turn's district changes for OTHER powers (never `own`). */
export function applyWorldDistricts(world, idx, list, { month, date, own = "", allowOwn = () => false, max = WORLD_CHANGES } = {}) {
  const applied = [], rejected = [], touched = new Set();
  for (const raw of A(list).slice(0, 16)) {
    const ch = { ...O(raw), district: O(raw).district ?? O(raw).id };
    if (applied.length >= max) { rejected.push({ ch, reason: "too many district changes this month" }); continue; }
    if (own && ch.power === own && !allowOwn(ch)) { rejected.push({ ch, reason: "the player's power changes only through the leader's orders" }); continue; }
    const v = validateChange(world, idx, ch, { month });
    if (!v.ok) { rejected.push({ ch, reason: v.reason }); continue; }
    if (touched.has(v.d.id)) { rejected.push({ ch, reason: "one change per district a month" }); continue; }
    touched.add(v.d.id);
    const r = applyChange(world, v.d, ch, { date, month });
    applied.push({ ch: { ...ch, district: v.d.id }, d: v.d, public: r.public });
  }
  return { applied, rejected };
}

// ---------------- roads ----------------
export function roadCheck(world, idx, power, aId, bId) {
  const a = idx.byId.get(String(aId)), b = idx.byId.get(String(bId));
  if (!a || !b || a.id === b.id) return { ok: false, reason: "pick two different districts" };
  const ra = recOf(world, a.id), rb = recOf(world, b.id);
  const mine = (r) => r && r.holder === power;
  if (!mine(ra) || !mine(rb)) return { ok: false, reason: "both ends must be your own ground" };
  if (!["held", "settled"].includes(ra.stage) && !["held", "settled"].includes(rb.stage)) return { ok: false, reason: "one end must be held or settled" };
  const km = distanceKm(centre(a), centre(b));
  if (km > REACH.road) return { ok: false, reason: `${Math.round(km)} km apart: too far for one road (neighbouring districts only)`, km };
  if (A(world.roads).some((r) => (r.a === a.id && r.b === b.id) || (r.a === b.id && r.b === a.id))) return { ok: false, reason: "a road already joins them", km };
  return { ok: true, km, a, b };
}

// ---------------- the leader's view (fog) ----------------
/**
 * What the Realm map and cards may show. Other powers: only the public record (holder, stage, claimants,
 * contested, lawless, registry, log). The leader's own power: also its own surveys and plans.
 */
export function publicRecord(rec) {
  if (!rec) return null;
  return { holder: rec.holder || null, stage: rec.stage || null, claimants: A(rec.claimants).slice(), contested: !!rec.contested, camps: !!rec.camps, lawless: !!rec.lawless, registry: rec.registry || "", since: rec.since || "", outpost: !!rec.outpost, log: A(rec.log).slice() };
}
export function realmView(world, idx, own) {
  const districts = [];
  for (const [id, rec] of Object.entries(O(world?.districts))) {
    const d = idx.byId.get(id); if (!d) continue;
    const pub = publicRecord(rec);
    const mine = own ? stageFor(rec, own) : null;
    if (!pub.holder && !pub.claimants.length && !pub.contested && !pub.lawless && !mine) continue; // nothing public
    districts.push({ id, n: d.n, r: d.r, ...pub, mine, ownSurvey: own ? A(rec.surveys).includes(own) : false, ownPlan: own ? A(rec.planned).includes(own) : false });
  }
  const roads = A(world?.roads).map((r) => ({ a: r.a, b: r.b, power: r.power, since: r.since }));
  return { districts, roads };
}
