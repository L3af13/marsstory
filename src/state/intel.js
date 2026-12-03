// Intel API (fog of war, SPEC §8). Everything the player knows about the wider world.
// intel.add({about, kind, text, source, reliability, asOf, where, marker})
// intel.query({about, kind, near, source, since, limit})
// intel.markers(view)  -> map markers drawn from intel only (Phase 3 renders them)
import { uid } from "../core/ids.js";
import { toDate } from "../core/dates.js";
export const SOURCES = ["seen", "told", "rumour", "news", "report", "undercurrent"];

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
    markers(view = "ground") {
      const now = store.get()?.time;
      return items().map((i) => {
        const pos = i.marker?.pos || (view === "ground" ? coordsFor(i.where) : null);
        if (!pos || (i.marker?.view && i.marker.view !== view)) return null;
        const style = i.source === "seen" ? "solid" : i.source === "report" || i.source === "news" ? "point" : "fuzzy";
        const ageDays = now ? Math.max(0, Math.round((toDate(now) - toDate(i.asOf)) / 864e5)) : 0;
        return { id: i.id, pos, style, ageDays, reliability: i.reliability, label: i.about, text: i.text, kind: i.marker?.kind || i.kind, asOf: i.asOf };
      }).filter(Boolean);
    },
  };
}
