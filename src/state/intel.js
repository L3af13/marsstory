// Intel API (fog of war, SPEC §8). Everything the player knows about the wider world.
// intel.add({about, kind, text, source, reliability, asOf, where, marker, ship?: {name, class, owner}})
// intel.query({about, kind, near, source, since, limit})
// intel.markers(view)  -> map markers drawn from intel only (Phase 3 renders them)
import { uid } from "../core/ids.js";
import { toDate } from "../core/dates.js";
export const SOURCES = ["seen", "told", "rumour", "news", "report", "undercurrent"];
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
  return {
    add(raw) {
      const st = store.get(); if (!st) return null;
      const it = {
        id: uid("i"), about: String(raw.about || "general").slice(0, 80), kind: String(raw.kind || "note").slice(0, 40), text: String(raw.text || "").slice(0, 500),
        source: SOURCES.includes(raw.source) ? raw.source : "told", reliability: Math.max(0, Math.min(1, Number(raw.reliability ?? 0.5))),
        asOf: raw.asOf || st.time, where: String(raw.where || "").slice(0, 80), ...(raw.marker ? { marker: raw.marker } : {}),
        ...(cleanShip(raw.ship) ? { ship: cleanShip(raw.ship) } : {}),
      };
      if (!it.text) return null;
      if (items().some((x) => x.about === it.about && x.text === it.text)) return null;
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
    // source, where, radiusKm, body, route.
    markers(view = "ground") {
      const now = store.get()?.time;
      const num = (x) => typeof x === "number" && Number.isFinite(x);
      return items().map((i) => {
        const m = i.marker && typeof i.marker === "object" ? i.marker : null;
        if (m?.view && m.view !== view) return null;
        let pos = m?.pos || (m && num(m.lon) && num(m.lat) ? { lon: m.lon, lat: m.lat } : null);
        if (!pos && view === "ground" && !m?.body && !m?.route) pos = coordsFor(i.where);
        const sys = view === "system" && m && (m.body || (m.route && m.route.from && m.route.to));
        if (!pos && !sys) return null;
        const style = i.source === "seen" ? "solid" : i.source === "report" || i.source === "news" ? "point" : "fuzzy";
        const ageDays = now ? Math.max(0, Math.round((toDate(now) - toDate(i.asOf)) / 864e5)) : 0;
        return {
          id: i.id, pos, style, ageDays, reliability: i.reliability, label: i.about, text: i.text, kind: m?.kind || i.kind, asOf: i.asOf,
          source: i.source, where: i.where, ...(cleanShip(i.ship) ? { ship: cleanShip(i.ship) } : {}),
          ...(m && num(m.radiusKm) ? { radiusKm: m.radiusKm } : {}),
          ...(m?.body ? { body: String(m.body) } : {}),
          ...(m?.route ? { route: { from: String(m.route.from || ""), to: String(m.route.to || ""), depart: String(m.route.depart || ""), arrive: String(m.route.arrive || "") } } : {}),
        };
      }).filter(Boolean);
    },
  };
}
