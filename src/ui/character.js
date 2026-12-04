// Character tab: only the numbers the character would know (SPEC §1).
import { h, mount } from "../core/esc.js";
import { fmtDate, fmtTime, sol } from "../core/dates.js";
import { meter, fmtMarks } from "./components.js";
import { officeLines } from "../leader/life/rules.js"; // leader mode L4: offices held in this story
import { vehicleCard } from "../vehicles/ui.js"; // vehicles: the machine the character crews

export function characterTab() {
  return {
    id: "character", label: "Character", order: 20,
    render(el, ctx) {
      const p = ctx.state.player; const s = p.stats;
      const row = (k, v) => (v ? [h("dt", null, k), h("dd", null, v)] : []);
      mount(el, h("div.sheet", null,
        h("section.card.sheet-id", null,
          h("div.dossier-head", null,
            h("div", null, h("div.kicker", null, `${p.homeColony} · ${p.faction}`), h("h2.dossier-name", null, p.name),
              h("div.sub-id", null, `${p.age} · ${p.gender} · ${p.born}-born`),
              p.lineage && p.lineage.predecessor ? h("div.lineage-line", null, h("b", null, `Generation ${Number(p.lineage.generation) || 2}`), ` · heir of ${p.lineage.predecessor.name}, ${String(p.lineage.predecessor.relation || "")}`) : null,
              officeLines(ctx.state).filter((o) => o.name === p.name).map((o) => h("div.offices-line", null, h("b", null, o.current ? "In office" : "Office"), ` · ${o.text}`))),
            h("div.stamp" + (p.alive ? "" : ".dead"), null, p.alive ? (p.born === "Mars" ? "Dustborn" : "Earthborn") : "Deceased")),
          h("dl.facts", null,
            ...row("Now", `${fmtDate(ctx.state.time)} · ${fmtTime(ctx.state.time)} · sol ${sol(ctx.state.time)}`),
            ...row("Location", p.location),
            ...row("Background", p.background.label + (p.background.id === "custom" && p.background.text ? ": " + p.background.text : "")),
            ...row("Job", p.job.label + (p.job.id === "custom" && p.job.text ? ": " + p.job.text : "")),
            ...row("Traits", p.traits.join(" · ")),
            ...row("Complication", p.complication.label + (p.complication.id === "custom" && p.complication.text ? ": " + p.complication.text : "")),
            ...row("Offices in the line", officeLines(ctx.state).filter((o) => o.name !== p.name).map((o) => `${o.name}: ${o.text}`).join(" · ")),
            ...row("Inherited", Array.isArray(p.possessions) ? p.possessions.map(String).join(" · ") : ""),
            ...row("Looks", p.appearance), ...row("Manner", p.personality), ...row("History", p.history))),
        vehicleCard(ctx),
        h("section.card", null,
          h("div.kicker", null, "Purse"),
          h("div.money", null, h("div", null, h("span.big", null, fmtMarks(s.marks)), h("span.cap", null, "marks")), h("div", null, h("span.big.warn", null, fmtMarks(s.debt)), h("span.cap", null, "debt owed"))),
          h("div.kicker.mt", null, "Condition"),
          meter("Health", s.health), meter("Wellbeing", s.wellbeing),
          h("div.kicker.mt", null, "Reputation"),
          meter("Standing in the colony", s.standing), meter("Renown across Mars", s.renown)),
        h("section.card", null,
          h("div.kicker", null, "Skills"),
          ...Object.entries(p.skills).map(([k, v]) => meter(k, v, 20, { cls: "skill" })),
          h("div.kicker.mt", null, "Blade"),
          meter("Blade skill", p.blade, 20, { cls: "skill", note: `Style: ${p.bladeStyle}` }))));
    },
  };
}
