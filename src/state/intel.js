// Intel API (fog of war, SPEC §8). Everything the player knows about the wider world.
// intel.add({about, kind, text, source, reliability, asOf, where, marker, ship?: {name, class, owner}})
//   merges into the item about the same subject (normalised `about` + compatible kind) instead of
//   appending a duplicate: the newer report wins, `history` counts the reports merged.
// intel.query({about, kind, near, source, since, limit})
// intel.markers(view)  -> map markers drawn from intel only (Phase 3 renders them)
// intel.notes()        -> talk & notes items (people, colonies, news, rumours) in the same shape, pos-less
import { uid } from "../core/ids.js";
import { toDate } from "../core/dates.js";
export const SOURCES = ["seen", "told", "rumour", "news", "report", "undercurrent"];
// Kinds that belong on a map as a marker of their own. Everything else is talk & notes.
export const MAP_KINDS = ["fleet", "convoy", "garrison", "band", "crawlerFleet", "roadTrain", "storm", "incident", "station", "tanker", "ship"];
export const NOTE_KINDS = ["person", "colony", "news", "rumour", "note"];
export const isMapKind = (k) => MAP_KINDS.includes(k);
const GENERIC = new Set(["", "note", "news", "rumour", "general", "report"]);
const SYN = { crawlerfleet: "crawlerFleet", crawlers: "crawlerFleet", crawler: "crawlerFleet", roadtrain: "roadTrain", train: "roadTrain", dustriders: "band", dustrider: "band", raiders: "band", raid: "incident", troops: "garrison", army: "garrison", squadron: "fleet", warship: "ship", spacecraft: "ship", hauler: "convoy", settlement: "colony", place: "colony", people: "person", npc: "person", gossip: "rumour", rumor: "rumour" };
const ALL_KINDS = [...MAP_KINDS, ...NOTE_KINDS];
/** Canonical kind for whatever the storyteller wrote ("crawler fleet" -> crawlerFleet); unknown -> "note". */
export function normKind(k) {
  const raw = String(k ?? "").trim(); if (!raw) return "note";
  const exact = ALL_KINDS.find((x) => x === raw); if (exact) return exact;
  const flat = raw.toLowerCase().replace(/[^a-z]/g, "");
  return ALL_KINDS.find((x) => x.toLowerCase() === flat) || SYN[flat] || SYN[flat.replace(/s$/, "")] || "note";
}
/** Subject key for an `about`: case, accents, punctuation and a leading article do not matter. */
export const normAbout = (a) => String(a || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(the|a|an) /, "");
/** Two items are about the same thing: same subject, compatible kinds, and not two different named ships. */
export function sameSubject(a, b) {
  if (!a || !b || normAbout(a.about) !== normAbout(b.about)) return false;
  const ka = String(a.kind || ""), kb = String(b.kind || "");
  if (ka !== kb && !GENERIC.has(ka) && !GENERIC.has(kb)) return false;
  if (a.ship?.name && b.ship?.name && a.ship.name !== b.ship.name) return false;
  // Separate news, rumours and incidents about a broad subject ("Mars", a colony) are different events:
  // only merge them when the report itself is the same.
  const EVENTY = new Set(["news", "rumour", "incident"]);
  if ((EVENTY.has(ka) || EVENTY.has(kb)) && normAbout(a.text) !== normAbout(b.text)) return false;
  return true;
}
const day = (t) => String(t || "").slice(0, 10);
const newerOrSame = (a, b) => (day(a) !== day(b) ? day(a) > day(b) : String(a || "") >= String(b || ""));
/**
 * Merge `inc` into `ex` (both intel items). Returns {item, changed}. The newer report wins (text, source,
 * reliability, asOf, where, marker, ship); on the same day the more reliable one wins. An older report
 * only counts in `history`. A specific kind beats a generic one. `id` stays the same.
 */
export function mergeIntel(ex, inc) {
  const out = { ...ex };
  const same = ex.text === inc.text && (!inc.where || inc.where === ex.where);
  out.history = (Number(ex.history) || 1) + (Number(inc.history) || 1);
  const firsts = [ex.firstAsOf || ex.asOf, inc.firstAsOf || inc.asOf].filter(Boolean).sort();
  if (firsts.length) out.firstAsOf = firsts[0];
  if (GENERIC.has(String(ex.kind || "")) && !GENERIC.has(String(inc.kind || ""))) out.kind = inc.kind;
  const wins = day(inc.asOf) !== day(ex.asOf) ? day(inc.asOf) > day(ex.asOf) : (Number(inc.reliability) || 0) >= (Number(ex.reliability) || 0);
  if (same) {
    if (wins && newerOrSame(inc.asOf, ex.asOf)) out.reliability = Math.max(Number(ex.reliability) || 0, Number(inc.reliability) || 0);
    return { item: out, changed: false };
  }
  if (wins) {
    out.text = inc.text; out.source = inc.source; out.reliability = inc.reliability; out.asOf = inc.asOf;
    if (inc.where && inc.where !== ex.where) { out.where = inc.where; if (!inc.marker) delete out.marker; }
    if (inc.marker) out.marker = inc.marker;
    if (inc.ship) out.ship = inc.ship;
    if (inc.by) out.by = inc.by; else delete out.by;
  }
  return { item: out, changed: wins };
}
/** Collapse duplicate subjects in a list of intel items (old saves). Keeps the first item's id and order. */
export function collapseIntel(list) {
  const out = [];
  const byKey = new Map();
  const order = list.map((it, i) => ({ it, i })).sort((a, b) => (day(a.it.asOf) === day(b.it.asOf) ? a.i - b.i : day(a.it.asOf) < day(b.it.asOf) ? -1 : 1));
  for (const { it } of order) {
    const k = normAbout(it.about);
    const bucket = byKey.get(k) || byKey.set(k, []).get(k);
    const hit = bucket.find((x) => sameSubject(out[x], it));
    if (hit === undefined) { bucket.push(out.length); out.push({ ...it }); }
    else out[hit] = mergeIntel(out[hit], it).item;
  }
  // back to the save's own order (by each survivor's first position)
  const pos = new Map(list.map((it, i) => [it.id, i]));
  return out.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
}
/**
 * The storyteller's intel for one turn, trimmed: no items about people in the scene or the scene's own
 * place (those belong in `people` and `facts`), no duplicates within the turn, nothing already known
 * word for word, at most `cap` items (map-worthy kinds first).
 */
export function trimTurnIntel(list, { present = [], people = [], location = "", playerName = "", known = [], cap = 2 } = {}) {
  const names = new Set([...present, ...people, playerName].map(normAbout).filter(Boolean));
  const firstNames = new Set([...names].map((n) => n.split(" ")[0]).filter((n) => n.length > 2));
  const loc = normAbout(location);
  const kept = [];
  for (const it of list || []) {
    if (!it) continue;
    const a = normAbout(it.about);
    if (!a) continue;
    if (names.has(a) || (it.kind === "person" && (firstNames.has(a.split(" ")[0]) || names.has(a)))) continue;
    if (!isMapKind(it.kind) && loc && (loc === a || loc.startsWith(a + " ") || a.startsWith(loc))) continue;
    if (kept.some((k) => sameSubject(k, it))) continue;
    if (known.some((k) => sameSubject(k, it) && k.text === it.text)) continue;
    kept.push(it);
  }
  return kept.sort((a, b) => (isMapKind(b.kind) ? 1 : 0) - (isMapKind(a.kind) ? 1 : 0)).slice(0, cap);
}
// Optional ship an item is about: the public face only ({name, class, owner}), plain strings.
export function cleanShip(sh) {
  if (!sh || typeof sh !== "object" || !sh.name) return null;
  const t = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n);
  const out = { name: t(sh.name, 60), class: t(sh.class, 40), owner: t(sh.owner, 60) };
  return out.name ? out : null;
}

export function createIntel({ store, places = [] }) {
  const items = () => store.get()?.intel || [];
  const coordsFor = (where) => { const w = String(where || ""); const p = places.find((x) => x.coords && (w === x.name || w.includes(x.name))); return p ? p.coords : null; };
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  const styleOf = (i) => (i.source === "seen" ? "solid" : i.source === "report" || i.source === "news" ? "point" : "fuzzy");
  const describe = (i, now) => ({
    id: i.id, style: styleOf(i), ageDays: now ? Math.max(0, Math.round((toDate(now) - toDate(i.asOf)) / 864e5)) : 0, reliability: i.reliability,
    label: i.about, text: i.text, kind: i.kind, asOf: i.asOf, source: i.source, where: i.where, ...(i.by ? { by: i.by } : {}),
    ...(Number(i.history) > 1 ? { history: Number(i.history), firstAsOf: i.firstAsOf || i.asOf } : {}),
    ...(cleanShip(i.ship) ? { ship: cleanShip(i.ship) } : {}),
  });
  // one item per subject, the latest kept (saves are collapsed on load; this is a safety net)
  const unique = () => { const out = []; for (const i of items()) { const j = out.findIndex((x) => sameSubject(x, i)); if (j < 0) out.push(i); else if (newerOrSame(i.asOf, out[j].asOf)) out[j] = i; } return out; };
  return {
    add(raw) {
      const st = store.get(); if (!st) return null;
      const it = {
        id: uid("i"), about: String(raw.about || "general").slice(0, 80), kind: normKind(raw.kind), text: String(raw.text || "").slice(0, 500),
        source: SOURCES.includes(raw.source) ? raw.source : "told", reliability: Math.max(0, Math.min(1, Number(raw.reliability ?? 0.5))),
        asOf: raw.asOf || st.time, where: String(raw.where || "").slice(0, 80), ...(raw.marker ? { marker: raw.marker } : {}),
        ...(cleanShip(raw.ship) ? { ship: cleanShip(raw.ship) } : {}),
        ...(raw.by ? { by: String(raw.by).slice(0, 80) } : {}), // who reported it (leader mode: the council member's name)
      };
      if (!it.text) return null;
      const ex = items().find((x) => sameSubject(x, it));
      if (ex) {
        const { item, changed } = mergeIntel(ex, it);
        store.mutate((s) => { const k = s.intel.findIndex((x) => x.id === ex.id); if (k >= 0) s.intel[k] = item; });
        return changed ? item : null;
      }
      store.mutate((s) => { s.intel.push(it); if (s.intel.length > 400) s.intel.splice(0, s.intel.length - 400); });
      return it;
    },
    query({ about, kind, near, source, since, limit = 50 } = {}) {
      const lc = (x) => String(x || "").toLowerCase();
      return items().filter((i) =>
        (!about || lc(i.about).includes(lc(about)) || lc(i.text).includes(lc(about))) &&
        (!kind || i.kind === kind) && (!source || i.source === source) &&
        (!near || lc(i.where).includes(lc(near)) || lc(i.about).includes(lc(near))) &&
        (!since || i.asOf >= since)).slice(-limit);
    },
    // view: "ground" | "system". style: seen = solid marker, report/news = dated point, rumour/undercurrent/told = fuzzy area.
    // Marker formats (shared with Phase 2): ground {view:"ground", lon, lat, radiusKm?} (or legacy {pos:{lon,lat}});
    // system {view:"system", body?, route?:{from, to, depart, arrive}}. Extra fields are passed through:
    // source, where, radiusKm, body, route. `layer` is "map" for map-worthy kinds (MAP_KINDS) and "notes"
    // for people, colonies, news and rumours (only ever placed by an explicit marker; the ground map keeps
    // them on an optional layer). A `where` naming the player's own place only places a map-worthy item
    // the player saw there.
    markers(view = "ground") {
      const st = store.get(), now = st?.time;
      const here = coordsFor(st?.player?.location);
      return unique().map((i) => {
        const m = i.marker && typeof i.marker === "object" ? i.marker : null;
        if (m?.view && m.view !== view) return null;
        const kind = normKind(m?.kind || i.kind), mapKind = isMapKind(kind);
        let pos = m?.pos || (m && num(m.lon) && num(m.lat) ? { lon: m.lon, lat: m.lat } : null);
        if (!pos && view === "ground" && !m?.body && !m?.route && mapKind) {
          const c = coordsFor(i.where);
          if (c) pos = c; // clustering keeps several items at one place readable
        }
        const sys = view === "system" && m && (m.body || (m.route && m.route.from && m.route.to));
        if (!pos && !sys) return null;
        return {
          ...describe(i, now), pos, kind, layer: mapKind ? "map" : "notes",
          ...(m && num(m.radiusKm) ? { radiusKm: m.radiusKm } : {}),
          ...(m?.body ? { body: String(m.body) } : {}),
          ...(m?.route ? { route: { from: String(m.route.from || ""), to: String(m.route.to || ""), depart: String(m.route.depart || ""), arrive: String(m.route.arrive || "") } } : {}),
        };
      }).filter(Boolean);
    },
    // Talk & notes: everything that is not a map-worthy kind, newest first, for lists (no positions).
    notes() {
      const now = store.get()?.time;
      return unique().filter((i) => !isMapKind(normKind(i.marker?.kind || i.kind))).map((i) => ({ ...describe(i, now), kind: normKind(i.kind), layer: "notes" }));
    },
  };
}
