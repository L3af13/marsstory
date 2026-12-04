// What the leader legitimately knows about their office (for Ask, SPEC §15, and anything else that must
// stay inside the fog): their own colony's numbers (the dashboard), the council as it appears, the latest
// reports, letters and envoys, and how their orders went. Never other colonies, powers' plans, or the
// council's hidden fields. Pure.
import { colonyView, councilList } from "./state.js";

const S = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function visibleCouncil(state, extraSeats = []) {
  return councilList(state, extraSeats).map(({ seat, title, person }) => ({ seat, title, personId: person.id, name: person.name, manner: person.apparentAttitude || "", status: person.status }));
}

export function leaderKnowledge(state) {
  const v = colonyView(state); if (!v) return "";
  const L = state.leader;
  const lines = [
    `You are ${L.title}, leading ${v.colony} since ${v.since}; you answer to ${v.backer}.`,
    `Legitimacy: with the people ${v.legitimacy.people}/100 (${v.legitimacy.peopleWord}); with your backer ${v.legitimacy.backer}/100 (${v.legitimacy.backerWord}). Stability ${v.stability.value}/100 (${v.stability.word}).`,
    `Population ${v.population} (Mars-born ${v.marsBorn}). Life support: ${v.chain.map((c) => `${c.label} ${c.value} ${c.unit} (${c.state})`).join("; ")}.`,
    `Deuterium output ${v.deuterium.output}${v.deuterium.quota > 0 ? ` against a quota of ${v.deuterium.quota} (${v.deuterium.pct}%)` : " (no Earth quota)"}. Treasury ${v.treasury.marks} marks, debt ${v.treasury.debt}, income ${v.treasury.income} and spending ${v.treasury.spending} a month.`,
    `Garrison ${v.garrison.men}; forces: ${v.garrison.forces.map((f) => `${f.label}${f.cls ? " (" + f.cls + ")" : ""} at ${f.where}`).join("; ") || "none"}.`,
    `Groups: ${v.groups.map((g) => `${g.label} ${g.word}, want ${g.demand}`).join("; ")}.`,
    v.projects.length ? `Projects: ${v.projects.map((p) => `${p.name} ${p.progress}/${p.months} months (${p.status})`).join("; ")}.` : "",
    `Your council (as they seem to you): ${visibleCouncil(state).map((c) => `${c.name}, ${c.title}, seems ${c.manner}`).join("; ")}.`,
  ].filter(Boolean);
  const b = L.briefing;
  if (b && b.reports?.length) lines.push(`Council reports for ${b.month} (what each member told you; they may be biased or wrong):\n` + b.reports.map((r) => `- ${r.name} (${r.title}): ${S(r.text, 500)}`).join("\n"));
  if (b && b.envoys?.length) lines.push("Envoys:\n" + b.envoys.map((e) => `- ${e.from}: ${S(e.text, 300)}`).join("\n"));
  if (L.letters?.length) lines.push("Letters received:\n" + L.letters.slice(-5).map((l) => `- ${l.arrived} from ${l.from}: ${S(l.text, 300)}`).join("\n"));
  const h = (L.history || []).slice(-3);
  if (h.length) lines.push("Your recent months:\n" + h.map((x) => `- ${x.month}: ${S(x.chronicle, 400)} Orders: ${x.outcomes.map((o) => `${o.status}: ${S(o.text, 80)} (${S(o.reason, 100)})`).join("; ") || "none"}`).join("\n"));
  return lines.join("\n");
}
