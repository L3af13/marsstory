// People tab: who the player knows, with apparent attitude only. Never shows trueAttitude, agenda or secrets.
import { h, mount } from "../core/esc.js";
import { attClass } from "./story.js";

const RINGS = [["circle", "Your circle"], ["colony", "Your colony"], ["mars", "Across Mars"], ["earth", "Earth and beyond"]];
// The only person fields the UI reads:
export const visiblePerson = (q) => ({ name: q.name, age: q.age, gender: q.gender, born: q.born, role: q.role, faction: q.faction, location: q.location, relation: q.relation, apparentAttitude: q.apparentAttitude, knownFacts: q.knownFacts || [], status: q.status, notable: q.notable, ring: q.ring, traitsSeen: q.notable ? q.traits || [] : [], forged: !!q.forged, met: q.met !== false });

export function peopleTab() {
  let filter = "";
  return {
    id: "people", label: "People", order: 30,
    render(el, ctx) {
      const all = Object.values(ctx.state.people).map((q) => ({ id: q.id, ...visiblePerson(q) }));
      const f = filter.toLowerCase();
      const list = all.filter((q) => !f || [q.name, q.role, q.faction, q.relation, q.location].join(" ").toLowerCase().includes(f));
      const card = (q) => h("article.person" + (q.status !== "alive" ? ".gone" : ""), null,
        h("div.person-top", null, h("h3.person-name", null, q.name), h("span.att." + attClass(q.apparentAttitude), { title: "How they seem toward you" }, q.apparentAttitude || "unknown")),
        h("div.person-meta", null, [q.relation, q.role, q.age ? `${q.age}` : "", q.faction, q.location, q.status !== "alive" ? q.status : ""].filter(Boolean).join(" · ")),
        q.knownFacts.length ? h("ul.known", null, q.knownFacts.slice(-4).map((t) => h("li", null, t))) : h("p.muted.small", null, "You know little about them yet."),
        q.notable ? h("div.tag", null, "Known figure") : null, q.forged && !q.met ? h("div.tag.forged", null, "Forged · not yet met") : null);
      const sections = RINGS.map(([ring, label]) => {
        const qs = list.filter((q) => q.ring === ring);
        return qs.length ? h("section.ring", null, h("h2.ring-title", null, label, h("span.count", null, String(qs.length))), h("div.people-grid", null, qs.map(card))) : null;
      });
      mount(el, h("div.people", null,
        h("div.toolbar", null, h("input", { type: "search", placeholder: "Find someone…", value: filter, "aria-label": "Filter people", on: { input: (e) => { filter = e.target.value; const pos = e.target.selectionStart; this.render(el, ctx); const i = el.querySelector("input[type=search]"); i.focus(); i.setSelectionRange(pos, pos); } } }),
          h("p.muted.small", null, "Attitudes are how people seem to you. People can hide what they feel.")),
        list.length ? sections : h("p.empty", null, "No one matches.")));
    },
  };
}
