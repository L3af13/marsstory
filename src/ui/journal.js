// Journal tab: the player's journal lines and the condensed chronicle.
import { h, mount } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { officeLines } from "../leader/life/rules.js"; // leader mode L4

export function journalTab() {
  return {
    id: "journal", label: "Journal", order: 40,
    render(el, ctx) {
      const s = ctx.state;
      const j = [...s.journal].reverse();
      const c = [...s.chronicle].reverse();
      const offices = officeLines(s);
      mount(el, h("div.journal", null,
        offices.length ? h("section.card.offices-card", null, h("div.kicker", null, "Offices held"), h("ul.offices-list", null, offices.map((o) => h("li", null, `${o.name}: ${o.text}`)))) : null,
        h("section.card", null, h("div.kicker", null, "Journal"),
          j.length ? h("ol.jlist", null, j.map((e) => h("li", null, h("time", null, fmtDate(e.t, { short: true })), h("span", null, e.text)))) : h("p.muted", null, "Nothing written yet.")),
        h("section.card", null, h("div.kicker", null, "Chronicle"),
          c.length ? c.map((e) => h("div.chron", null, h("div.chron-span", null, `${fmtDate(e.from, { short: true })} – ${fmtDate(e.to, { short: true })}`), h("p", null, e.text))) : h("p.muted", null, "Older turns are condensed here as the story grows."))));
    },
  };
}
