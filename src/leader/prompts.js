// Leader mode prompts (SPEC §14): the opening briefing and the ONE combined monthly call that resolves
// the leader's orders together with the world turn for every other power. Validation (one repair
// retry), normalisation and a rules-only briefing for when the storyteller is away.
// Pure functions (no DOM, no capabilities).
import { INTEL_KINDS } from "../world/data.js";
import { compactWorld, worldTurnProblems, WORLD_FORMAT } from "../world/turn.js";
import { doctrineBreaches, DOCTRINE_NOTE } from "../rules/ships.js";
import { fmtDate } from "../core/dates.js";
import { COLONIES, LEADER_LIMITS, STATUSES } from "./data.js";
import { councilList, colonyView, monthEnd, budget, chain } from "./state.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
export const RESOLVE_MARK = "YOU RESOLVE ONE MONTH OF A MARS LEADER GAME";
export const BRIEFING_MARK = "YOU WRITE THE FIRST COUNCIL BRIEFING OF A MARS LEADER GAME";
const AIR_RE = /\b(cut|cuts|cutting|sabotag\w*|vent\w*|poison\w*|attack\w*|wreck\w*|smash\w*|disabl\w*|shut\w*\s+off)\b[^.;]{0,40}\b(air|life[- ]support|scrubbers?|oxygen|air plant|atmosphere plant)\b/i;
const AIR_OK = /\b(refus|kept|keep|honou?r|never|nobody|no one|would not|won't|rumou?r of a threat|repair|fix|guard|protect)\w*/i;
const GUN_RE = /\b(gunfire|gunfight|shoot(?:s|ing)?|shot(?:s)? (?:rang|fired)|pistols?|rifles?|bullets?|opens? fire|opened fire)\b/gi;

// ---------------- sections ----------------
/** The leader's colony, true numbers (the leader sees these too: they are the dashboard). */
export function colonySection(state) {
  const v = colonyView(state); const L = state.leader; const col = state.world.colonies[L.colony];
  const b = budget(col);
  const grip = state.world.pressures?.earthGrip?.[L.colony];
  return `THE PLAYER'S COLONY: ${v.colony} (the player's own power, id "${L.power}")
- Leader: ${state.player.name}, ${L.title}, since ${L.since}${L.notable ? " (canon notable)" : " (a leader of the player's own making" + (L.displaced.length ? `; in this game ${L.displaced.join(", ")} no longer hold${L.displaced.length > 1 ? "" : "s"} that office: keep them alive and in canon, sidelined, recalled or serving elsewhere, and be consistent` : "") + ")"}. Answers to ${L.backer.name}${L.backer.earth ? " (on Earth: months away; letters arrive late)" : ""}.
- Legitimacy (0-100): with the people ${v.legitimacy.people}, with the backer ${v.legitimacy.backer}.${v.legitimacy.danger ? " DANGER: one side is near breaking; a leader can be removed." : ""}
- Population ${v.population} (Mars-born ${v.marsBorn}); stability ${v.stability.value}/100; Earth grip ${grip ?? "?"}/100. Mood: ${v.mood || "watchful"}.
- Life-support chain (power feeds air and water; water feeds food): ${v.chain.map((c) => `${c.label} ${c.value} ${c.unit} (${c.state}${c.dragged.length ? ", dragged by " + c.dragged.join(" and ") : ""})`).join("; ")}.
- Deuterium output ${v.deuterium.output} on the 0-5 registry scale; ${v.deuterium.quota > 0 ? `quota owed to the backer ${v.deuterium.quota} (${v.deuterium.pct}% met)` : "no Earth quota (fuel sold on contract)"}.
- Treasury ${v.treasury.marks} marks; debt ${v.treasury.debt}; monthly income ${b.income} (${b.lines.income.map((l) => `${l[0]} ${l[1]}`).join(", ")}); spending ${b.spending} (${b.lines.spending.filter((l) => l[1]).map((l) => `${l[0]} ${l[1]}`).join(", ")}). These run automatically each month; "colony.treasury" is only for one-off costs or gains of orders and events.
- Security: garrison ${v.garrison.men}. Forces answering to the colony or its backer: ${v.garrison.forces.map((f) => f.kind === "ship" ? `${f.label} (${f.cls}${f.dropships ? `, ${f.dropships} dropships` : ""}) at ${f.where}` : `${f.label} at ${f.where}`).join("; ") || "none beyond the garrison"}.
- Interest groups (id: label, mood 0 furious..100 content, demand): ${v.groups.map((g) => `${g.id}: ${g.label}, ${g.mood}, wants ${g.demand}`).join("; ")}.
- Projects: ${v.projects.filter((p) => p.status === "active" || p.status === "stalled").map((p) => `[${p.id}] ${p.name} ${p.progress}/${p.months} months, ${p.cost} marks a month, ${p.status}`).join("; ") || "none"}.
`;
}
/** The council with its HIDDEN court numbers (for the storyteller only). */
export function councilSection(state, extraSeats = []) {
  return "THE COUNCIL (HIDDEN numbers are for you only: competence 1-10, loyalty and ambition 0-100. Never state them; let them colour what each member says and does)\n" +
    councilList(state, extraSeats).map(({ seat, title, person: q }) => `- [${seat}] ${q.name}, ${title}${q.age ? ", " + q.age : ""}; seems ${q.apparentAttitude || "?"}; traits ${A(q.traits).join(", ")} | HIDDEN: competence ${q.court?.competence ?? "?"}, loyalty ${q.court?.loyalty ?? "?"}, ambition ${q.court?.ambition ?? "?"}; really ${q.trueAttitude || "?"}; agenda: ${q.agenda || "?"}; secret: ${q.secrets || "none"}`).join("\n") + "\n";
}
export function ordersSection(orders, context = []) {
  return "THE LEADER'S ORDERS THIS MONTH (numbered; resolve every one)\n" + (orders.length ? orders.map((o, i) => `${i + 1}. ${o.text}${o.from === "carried" ? " (carried over: still under way)" : ""}`).join("\n") : "(no orders: the colony runs on as it is)") +
    (context.length ? "\n\nORDER CONTEXT (added by the game)\n" + context.map((c) => "- " + c).join("\n") : "") + "\n";
}
function recentSection(state) {
  const L = state.leader;
  const hist = A(L.history).slice(-3).map((h) => `- ${h.month}: ${S(h.chronicle, 500)}${h.outcomes.length ? " | orders: " + h.outcomes.map((o) => `${o.status}: ${S(o.text, 80)}`).join("; ") : ""}`).join("\n");
  const scenes = A(L.scenes).filter((s) => !s.fed && s.status !== "playing");
  const sc = scenes.map((s) => `- ${s.title} (${s.kind}): ${s.status === "played" ? "PLAYED up close. What happened: " + S(s.outcome, 700) : s.status === "set aside" ? "the leader left it to others; decide what came of it" : "not played yet; resolve it off-stage"}`).join("\n");
  const letters = A(L.pendingLetters).map((l) => `- from ${l.from}, sent ${l.sent}, arrives ${l.deliverAt}: ${S(l.text, 200)}`).join("\n");
  const seeds = A(L.seeds).map((s) => "- " + s).join("\n");
  return `RECENT MONTHS (what the leader knows happened)
${hist || "- this is the first month in office"}
${sc ? `\nPERSONAL SCENES THIS MONTH\n${sc}\n` : ""}${letters ? `\nLETTERS IN TRANSIT TO THE LEADER (hidden until they arrive)\n${letters}\n` : ""}${seeds ? `\nYOUR NOTES FROM LAST MONTH (hidden threads to carry on)\n${seeds}\n` : ""}`;
}
// The other powers, trimmed (goals capped, plans cut) to keep the call near 50 KB.
function powersLines(world, own) {
  return Object.entries(world.powers).map(([id, p]) => id === own ? `- ${id} | ${p.name} | THE PLAYER'S POWER: never give it moves; its actions are the leader's orders`
    : `- ${id} | ${p.name} | ${p.kind} at ${p.seat}${p.leaders?.length ? " | " + p.leaders.join(", ") : ""} | goals: ${A(p.goals).slice(0, 3).map((g) => S(g, 90)).join("; ")} | plan: ${S(p.plan, 160)}${p.lastMoves?.length ? " | recent: " + p.lastMoves.slice(-2).map((m) => `${m.month} ${S(m.text, 110)}`).join("; ") : ""}`).join("\n");
}
export function worldSection(world, own, ownColony, calendarNote) {
  const c = compactWorld(world);
  const col = c.col.split("\n").filter((l) => !l.startsWith(`- ${ownColony} (`)).join("\n");
  return `THE POWERS (id | name | kind at seat | leaders | goals | plan | recent moves)
${powersLines(world, own)}

OTHER COLONIES (hidden numbers)
${col}

COLONY RELATIONS (0 hostile .. 100 close): ${c.rel}
Mars sentiment (shared Martian identity, independence feeling): ${world.pressures.marsSentiment}/100

CLOCKS (hidden countdowns)
${c.clocks}

ENTITIES (positions lon 0-360 E, lat)
${c.ents}

FLEET ROSTER (id | owner | name, class (variant), condition; small craft | where | status)
${c.fleet}

RECENT WORLD EVENTS
${c.ev}

EARTH ORDERS IN TRANSIT
${c.orders}

CALENDAR: ${calendarNote}
`;
}

// ---------------- the combined monthly call ----------------
export const RESOLVE_FORMAT = `{"chronicle": "120-300 words, second person, past tense: the month as the LEADER knows it (only what their office, council and eyes could tell them)",
 "orders": [{"n": 1, "status": "done|partial|failed|ongoing", "reason": "one short line the leader would hear"}],
 "colony": {"airReserveDays": 0, "waterReserveDays": 0, "foodLocalPct": 0, "powerPct": 0, "stability": 0, "deuterium": 0, "population": 0, "garrison": 0, "treasury": 0, "debt": 0, "mood": "one line", "groups": {"<group id>": {"mood": 0, "demand": "optional new demand"}}},
 "legitimacy": {"people": 0, "backer": 0, "why": "short"},
 "projects": [{"id": "existing id, or new-short-id", "name": "for a new project", "months": 6, "progress": 1, "cost": 2000, "status": "active|done|stalled|abandoned", "note": "short"}],
 "world": ${WORLD_FORMAT.replace(/\n/g, "\n  ")},
 "briefing": {"reports": [{"seat": "seat id from THE COUNCIL", "text": "40-120 words in the member's own voice, biased by their hidden loyalty, competence and agenda", "items": [{"about": "the subject, named the same way every time", "kind": "${INTEL_KINDS.join("|")}", "text": "the intel as the member put it", "where": "place it concerns", "figure": {"stat": "optional: a number the member quoted", "reported": 0}}]}],
   "letters": [{"from": "who wrote", "text": "the letter", "earth": true, "quotaChange": 0}],
   "envoys": [{"from": "power or person", "text": "what the envoy said or asked"}]},
 "seeds": ["hidden notes to yourself for next month: threads, schemes, consequences on the way"],
 "decrees": [{"label": "3-6 words, imperative", "text": "the order in the leader's own voice, 1-2 sentences"}],
 "scenes": [{"title": "short", "kind": "duel|riot|negotiation|audience|inspection|crisis|other", "setup": "the situation at the moment the leader steps in, 40-90 words, second person", "where": "place", "who": ["names present"]}]}`;

function leaderRules(state, month) {
  const L = state.leader; const own = L.power;
  return `${RESOLVE_MARK} set in the 2110s. You are two things at once: the WORLD ENGINE that moves every other power on Mars and Earth one month forward, and the CHRONICLER who resolves the player's orders as the leader of ${L.colony}. Nobody reads your reply as prose except "chronicle", the order reasons, the council reports, letters, envoys and scenes.

RESOLVE MONTH: ${month} (${month}-01 to ${monthEnd(month)}). Day numbers in "world" are days of this month.

THE LEADER'S ORDERS (Pax Historia style; there is no limit on how many)
- Resolve EVERY numbered order: "done", "partial", "failed" or "ongoing" (a multi-month effort: also add or advance a project). Ambition is checked by resources, labour, time and consequences, never by a rule of how many orders: an order beyond the colony's marks, people, machines, reach or the month's time fails or is partial; a costly order spends marks ("colony.treasury" negative) or labour (output, mood); every order has side effects on groups, legitimacy, rival powers and the backer.
- Orders act on the colony and through the leader's own people. They cannot dictate what other powers do, only pressure, pay, persuade or threaten them; other powers answer through their own moves in "world".
- Order reasons are what the leader is told: short and in-world, never game numbers.
- Changes are small and earned, at most per month: air or water reserve ±${LEADER_LIMITS.airReserveDays} days, food ±${LEADER_LIMITS.foodLocalPct} points, power ±${LEADER_LIMITS.powerPct}%, stability ±${LEADER_LIMITS.stability}, deuterium output ±${LEADER_LIMITS.deuterium}, population ±${LEADER_LIMITS.populationPct}%, group mood ±${LEADER_LIMITS.groupMood}, each legitimacy side ±${LEADER_LIMITS.legitimacy}. The game clamps anything larger. The life-support chain drags itself: power short drains air and water, water short starves the greenhouses.
- Legitimacy: "people" moves with food, air, fairness, safety, the groups' moods, and how the leader is seen; "backer" moves with the quota, order, obedience and what Earth hears (late). Either collapsing can bring the leader down.

THE WORLD (every other power)
- Canon first: powers act only on goals from the setting. Keep names, places and people canon. Never invent major powers or settlements.
- Most months are quiet: give 3-8 OTHER powers a move (at most 2 each, at most 12). Never a move for "${own}": the player's power acts only through the orders. Powers react to what the leader did; the leader is a known figure.
- Do NOT put ${L.colony} in "world.colonies": its changes go in the top-level "colony". Other colonies change in "world.colonies".
- The Air Rule holds: nobody attacks a colony's shared life support (a leader who orders it, or lets it happen, faces every power on Mars). Guns are rare and remarkable; fights use blades; no battles; keep things deniable. Honour: elite duels are declared before witnesses with terms; Saints refuse duels.
- Travel takes time: crawlers ~60 km a day, road trains and rovers a few hundred; Earth is months away. Earth powers never react to this month's Mars events: their moves are orders that reach Mars two to four months later. Earth letters to the leader react to news one to three months old.
- Ships: FLEET ROSTER ids only; only landers, dropships and drop pods go to the surface. Scar doctrine and the Torch Rule hold: no shattering ships near Phobos or Luna, no nukes near a moon, no fusion torch in low orbit or near the surface; a deliberate breach only as an event with "breach" {rule, cause}.
- Clocks tick 1 (rarely 2); a RIPE clock must be resolved this month. Pressures move a few points at most.
- Leaks (2-6) are what could be heard, with channels public|gossip|company|official|undercurrent|earth and honest reliability. The leader hears "official" and their own powers' "company" leaks as reports; the rest by the usual fog.

THE BRIEFING FOR NEXT MONTH (the leader's main intel)
- One report per council seat, in the member's own voice. Bias each report by that member's HIDDEN loyalty, competence and agenda: a disloyal security chief leaves things out, a frightened treasurer rounds the numbers up, an ambitious liaison flatters the backer. NEVER reveal the hidden numbers, true attitudes, agendas or secrets in any report, letter or chronicle: show them only through what the member chooses to say.
- 0-2 "items" per report: things beyond the colony's own numbers (rival moves, threats, rumours, prices, people), as the member understands them. They become the leader's intel with the member's name.
- Letters: 0-2. The backer's demands come from far away${state.leader.backer.earth ? " and are written on Earth (\"earth\": true; they arrive weeks late and wait out the Silence)" : ""}; "quotaChange" only for a backer raising or easing the deuterium quota (±${LEADER_LIMITS.quota}). Envoys: 0-2 from other powers, only if a power has reason to send one.
- Decrees: 4-6 fresh suggested orders for the COMING month, grounded in this month's reports, letters, envoys, events, open threads and the colony's numbers, as the leader knows them. Vary them month to month; do not repeat an order the leader already gave unless it still needs doing; reveal nothing hidden.
- Scenes: 0-${LEADER_LIMITS.scenes} personal moments the leader could play up close next (a duel challenge, a riot at the store, a tense negotiation, an audience), only when the month truly produced one.
- The chronicle tells the month only as the leader knows it: their orders' results, what their council told them, what was public. Never the hidden world (other powers' secret moves, plans, clocks, hidden numbers).`;
}

/** The ONE combined monthly prompt. */
export function resolvePrompt({ state, canon, month, orders, calendarNote, sections = [], orderContext = [], extraSeats = [] }) {
  const L = state.leader;
  return [
    leaderRules(state, month),
    "CANON DIGEST\n" + canon.digest + "\n",
    colonySection(state),
    councilSection(state, extraSeats),
    recentSection(state),
    worldSection(state.world, L.power, L.colony, calendarNote),
    sections.map((x) => `${String(x.title).toUpperCase()}\n${x.text}\n`).join("\n"),
    ordersSection(orders, orderContext),
    `Return ONLY one JSON object in this format (omit empty parts or use []/{}):\n${RESOLVE_FORMAT}`,
  ].filter(Boolean).join("\n");
}

/** Problems with a combined reply (for the one repair retry). */
export function resolveProblems(o, { state, orders, geo, extraSeats = [] }) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  const p = [], L = state.leader;
  if (typeof o.chronicle !== "string" || !o.chronicle.trim()) p.push('"chronicle" must be a non-empty string.');
  if (!Array.isArray(o.orders)) p.push('"orders" must be an array with one outcome per numbered order.');
  else {
    const got = new Set(o.orders.map((x) => Math.round(N(O(x).n))));
    const missing = orders.map((_, i) => i + 1).filter((n) => !got.has(n));
    if (missing.length) p.push(`Give an outcome for every order (missing: ${missing.slice(0, 8).join(", ")}).`);
    if (o.orders.some((x) => !STATUSES.includes(O(x).status))) p.push(`Each order "status" must be one of ${STATUSES.join(", ")}.`);
  }
  for (const k of ["colony", "legitimacy", "world", "briefing"]) if (o[k] != null && (typeof o[k] !== "object" || Array.isArray(o[k]))) p.push(`"${k}" must be an object.`);
  for (const k of ["projects", "seeds", "scenes", "nudges"]) if (o[k] != null && !Array.isArray(o[k])) p.push(`"${k}" must be an array.`);
  const w = O(o.world);
  if (Object.keys(w).length) {
    p.push(...worldTurnProblems(w, state.world, { geo }).map((x) => "world: " + x));
    if (A(w.moves).some((m) => O(m).power === L.power)) p.push(`world: never give moves to "${L.power}" (the player's power); its actions are the leader's orders.`);
  }
  const br = O(o.briefing);
  if (br.reports != null && !Array.isArray(br.reports)) p.push('"briefing.reports" must be an array.');
  const seats = new Set(councilList(state, extraSeats).map((c) => c.seat));
  const bad = A(br.reports).map((r) => S(O(r).seat, 30)).filter((s) => !seats.has(s));
  if (bad.length) p.push(`briefing.reports: unknown seats ${[...new Set(bad)].slice(0, 4).join(", ")}; use the seat ids in brackets under THE COUNCIL.`);
  if (A(br.reports).some((r) => !S(O(r).text))) p.push("Every report needs text.");
  const texts = [S(o.chronicle, 4000), ...A(br.reports).map((r) => S(O(r).text, 1500)), ...A(o.scenes).map((x) => S(O(x).setup, 800)), ...A(br.letters).map((x) => S(O(x).text, 1200))];
  if (texts.some((t) => AIR_RE.test(t) && !AIR_OK.test(t))) p.push("The Air Rule: nobody attacks a colony's shared life support. Change any attack on air, scrubbers or life support.");
  if ((texts.join(" ").match(GUN_RE) || []).length >= 3) p.push("Guns are rare on Mars and a shot fired is a major event; use blades, sabotage and pressure instead.");
  for (const b of doctrineBreaches(texts).slice(0, 2)) p.push(`${DOCTRINE_NOTE[b.rule]} Rewrite this: "${b.text}"`);
  if (A(o.scenes).length > LEADER_LIMITS.scenes) p.push(`At most ${LEADER_LIMITS.scenes} scenes.`);
  // never leak the court's hidden numbers into what the leader reads
  if (/\b(loyalty|competence|ambition)\b[^.]{0,20}\b\d{1,3}\b/i.test(texts.join(" "))) p.push("Never state the council's hidden loyalty, competence or ambition numbers; show them through what members say and do.");
  return p;
}

/** Bounded, clean copy of a combined reply. Orders map back to their text. */
export function normalizeResolution(o, { orders, state, extraSeats = [] }) {
  const x = O(o);
  const byN = new Map(A(x.orders).map((r) => [Math.round(N(O(r).n)), O(r)]));
  const seats = new Map(councilList(state, extraSeats).map((c) => [c.seat, c]));
  const br = O(x.briefing);
  const world = { ...O(x.world) };
  const own = state.leader.colony;
  if (world.colonies && typeof world.colonies === "object") { world.colonies = { ...world.colonies }; delete world.colonies[own]; }
  world.moves = A(world.moves).filter((m) => O(m).power !== state.leader.power);
  return {
    chronicle: S(x.chronicle, 2400),
    outcomes: orders.map((ord, i) => { const r = byN.get(i + 1) || {}; return { n: i + 1, id: ord.id, text: ord.text, from: ord.from, status: STATUSES.includes(r.status) ? r.status : "failed", reason: S(r.reason, 300) || "No word came back on this order." }; }),
    colony: O(x.colony), legitimacy: O(x.legitimacy), projects: A(x.projects).slice(0, LEADER_LIMITS.projects), world,
    reports: A(br.reports).map((r) => O(r)).filter((r) => seats.has(S(r.seat, 30)) && S(r.text)).slice(0, LEADER_LIMITS.reports).map((r) => ({
      seat: S(r.seat, 30), text: S(r.text, 1500),
      items: A(r.items).slice(0, 2).map((it) => O(it)).filter((it) => S(it.text) && S(it.about)).map((it) => ({ about: S(it.about, 80), kind: S(it.kind, 30), text: S(it.text, 400), where: S(it.where, 80), ...(O(it.figure).stat ? { figure: { stat: S(it.figure.stat, 40), reported: N(it.figure.reported) } } : {}) })),
    })),
    letters: A(br.letters).slice(0, LEADER_LIMITS.letters).map((l) => O(l)).filter((l) => S(l.text)).map((l) => ({ from: S(l.from, 120) || state.leader.backer.name, text: S(l.text, 1200), earth: l.earth === true || l.earth === "true", quotaChange: Math.max(-LEADER_LIMITS.quota, Math.min(LEADER_LIMITS.quota, Math.round(N(l.quotaChange) * 10) / 10)) })),
    envoys: A(br.envoys).slice(0, LEADER_LIMITS.envoys).map((e) => O(e)).filter((e) => S(e.text)).map((e) => ({ from: S(e.from, 80) || "An envoy", text: S(e.text, 800) })),
    seeds: A(x.seeds).map((s) => S(s, 300)).filter(Boolean).slice(0, LEADER_LIMITS.seeds),
    decrees: A(x.decrees).map((d) => O(d)).filter((d) => S(d.label) && S(d.text)).slice(0, 6).map((d) => ({ label: S(d.label, 60), text: S(d.text, 400) })),
    scenes: A(x.scenes).slice(0, LEADER_LIMITS.scenes).map((s) => O(s)).filter((s) => S(s.title) && S(s.setup)).map((s) => ({ title: S(s.title, 120), kind: S(s.kind, 30) || "other", setup: S(s.setup, 800), where: S(s.where, 80), who: A(s.who).map((w) => S(w, 80)).filter(Boolean).slice(0, 4) })),
    nudges: A(x.nudges),
    raw: x, // the whole reply: later stages read their own fields (L2: raw.court) defensively
    removal: x.removal && typeof x.removal === "object" ? O(x.removal) : null, // L4: raw; judged in src/leader/life/rules.js storyRemoval
  };
}

// ---------------- the first briefing (one call at the start) ----------------
export const BRIEFING_FORMAT = `{"chronicle": "80-200 words, second person: the state of the colony as the leader takes up this month in office",
 "reports": [{"seat": "seat id", "text": "40-120 words in the member's own voice, biased by hidden loyalty, competence and agenda", "items": [{"about": "...", "kind": "...", "text": "...", "where": "...", "figure": {"stat": "optional", "reported": 0}}]}],
 "letters": [{"from": "...", "text": "...", "earth": true, "quotaChange": 0}],
 "envoys": [{"from": "...", "text": "..."}],
 "seeds": ["hidden notes to carry into the first resolution"],
 "decrees": [{"label": "3-6 words, imperative", "text": "the order in the leader's own voice, 1-2 sentences"}],
 "scenes": []}`;
export function briefingPrompt({ state, canon, extraSeats = [] }) {
  const L = state.leader; const w = state.world;
  const pw = [L.power, ...(COLONIES[L.colony]?.forces || []), L.backer.id].map((id) => w.powers?.[id] ? `- ${id}: ${w.powers[id].name}; plan: ${S(w.powers[id].plan, 160)}` : "").filter(Boolean).join("\n");
  return `${BRIEFING_MARK} set in the 2110s. ${state.player.name} has just taken up the month as ${L.title} (${L.colony}). Write the council's first briefing. You are not narrating a scene.

RULES
- One report per council seat, in each member's own voice, biased by their HIDDEN loyalty, competence and agenda. Never reveal the hidden numbers, true attitudes, agendas or secrets: show them only through what each member chooses to say or leave out.
- Report "items" (0-2 each) are things beyond the colony's own numbers: rivals, threats, rumours, people, prices. Keep them canon and plausible for ${fmtDate(state.time)}.
- Canon holds: the Air Rule, rare guns, blades, honour customs, travel times, Earth months away (letters late; nothing during the Silence).
- Decrees: 4-6 fresh suggested orders for the COMING month, grounded in this month's reports, letters, envoys, events, open threads and the colony's numbers, as the leader knows them. Vary them month to month; do not repeat an order the leader already gave unless it still needs doing; reveal nothing hidden.
- 0-1 letters from the backer${L.backer.earth ? " (from Earth, about matters months old)" : ""}; 0-1 envoys.

CANON DIGEST
${canon.digest}

${colonySection(state)}
${councilSection(state, extraSeats)}
POWERS CLOSEST TO THE COLONY (hidden)
${pw}

Return ONLY JSON:
${BRIEFING_FORMAT}`;
}
export function briefingProblems(o, { state, extraSeats = [] }) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  const p = [];
  if (!Array.isArray(o.reports) || !o.reports.length) p.push('"reports" must be a non-empty array, one per seat.');
  const seats = new Set(councilList(state, extraSeats).map((c) => c.seat));
  const bad = A(o.reports).map((r) => S(O(r).seat, 30)).filter((s) => !seats.has(s));
  if (bad.length) p.push(`Unknown seats ${[...new Set(bad)].join(", ")}; use the seat ids in brackets under THE COUNCIL.`);
  if (/\b(loyalty|competence|ambition)\b[^.]{0,20}\b\d{1,3}\b/i.test(A(o.reports).map((r) => S(O(r).text, 1500)).join(" "))) p.push("Never state the council's hidden numbers.");
  return p;
}

// ---------------- the rules-only briefing (no storyteller) ----------------
const fuzz = (v, comp, rand) => { const err = (10 - comp) * 0.04; return Math.round(v * (1 + (rand() * 2 - 1) * err)); };
/** A plain briefing from the numbers, each member rounding by their competence (true vs reported kept). */
export function rulesBriefing(state, { rand = Math.random, extraSeats = [] } = {}) {
  const v = colonyView(state); const ch = Object.fromEntries(chain(state.world.colonies[state.leader.colony].stats).map((c) => [c.id, c]));
  const truth = [];
  const reports = councilList(state, extraSeats).map(({ seat, title, person: q }) => {
    const comp = Math.max(1, Math.min(10, N(q.court?.competence, 5)));
    const say = (stat, val) => { const r = fuzz(val, comp, rand); truth.push({ by: q.name, about: stat, figure: { stat, reported: r, true: val } }); return r; };
    const text = {
      lifeSupport: `Air reserve at about ${say("air reserve days", ch.air.value)} days, water about ${say("water reserve days", ch.water.value)}. Power holds at ${ch.power.value}% of demand. ${ch.power.state === "ok" ? "The chain is sound for now." : "The chain is strained; power first."}`,
      security: `The garrison stands at ${v.garrison.men}. ${v.stability.value < 45 ? "The corridors are tense; I want more patrols." : "Nothing in the corridors I can't handle."}`,
      treasury: `The treasury holds roughly ${say("treasury marks", v.treasury.marks).toLocaleString("en-US")} marks against ${v.treasury.debt.toLocaleString("en-US")} of debt. We take in about ${v.treasury.income.toLocaleString("en-US")} a month and spend ${v.treasury.spending.toLocaleString("en-US")}.`,
      liaison: v.deuterium.quota > 0 ? `${v.backer} expects ${v.deuterium.quota} on the quota; we are at ${v.deuterium.pct}%. ${v.deuterium.pct < 100 ? "They will notice." : "They are content."}` : `${v.backer} watches us. No quota is owed, but they expect to be heard.`,
      faith: `The people are ${v.legitimacy.peopleWord === "accepted" ? "patient with you" : v.legitimacy.peopleWord}. ${v.groups.filter((g) => g.mood < 40).map((g) => `${g.label} want ${g.demand}.`).join(" ") || "No group is near breaking."}`,
    }[seat] || `${q.name} has nothing to add this month.`;
    return { seat, personId: q.id, name: q.name, title, text, items: 0 };
  });
  return { reports, truth };
}
