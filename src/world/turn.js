// The monthly world turn (SPEC §7, Phase 2): one storyteller call per game month, or a small
// deterministic drift when the storyteller is unavailable. Builds the hidden prompt, validates the
// reply against canon rules, and applies it to state.world. Pure functions (no DOM, no capabilities).
import { POWERS, CLOCKS, INTEL_KINDS, ENTITY_KINDS, CHANNELS, SPEED_KM_DAY, BODIES, relKey, isEarthPower } from "./data.js";
import { moveToward, distanceKm, jitter } from "./geo.js";
import { addDays, dayOf, monthDays, solarLongitude, stormSeason, convoyAt, silenceAt } from "./schedule.js";
import { nextWindow, nextSilence } from "../rules/calendar.js";
import * as ships from "../rules/ships.js";
import { fleetRoster } from "./fleet.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\u0000/g, "").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v) => (Number.isFinite(+v) ? +v : 0);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const lim = (v, m) => clamp(Math.round(N(v)), -m, m);
export const LIMITS = { earthGrip: 6, marsSentiment: 4, relation: 8, stability: 6, air: 15, food: 5, groupMood: 10, clock: 2, movesPerPower: 2, moves: 12, leaks: 10, incoming: 3, events: 8 };

// ---------------- prompt ----------------
const AIR_RE = /\b(cut|cuts|cutting|sabotag\w*|vent\w*|poison\w*|attack\w*|wreck\w*|smash\w*|disabl\w*|shut\w*\s+off)\b[^.;]{0,40}\b(air|life[- ]support|scrubbers?|oxygen|air plant|atmosphere plant)\b/i;
const GUN_RE = /\b(guns?|gunfire|gunfight|rifles?|pistols?|firearms?|shoot\w*|shots?\s+(?:fired|rang)|opened fire)\b/gi;

export function compactWorld(world) {
  const pw = Object.entries(world.powers).map(([id, p]) => `- ${id} | ${p.name} | ${p.kind} at ${p.seat}${p.leaders?.length ? " | leaders: " + p.leaders.join(", ") : ""} | goals: ${p.goals.join("; ")} | plan: ${p.plan}${p.lastMoves?.length ? " | recent moves: " + p.lastMoves.map((m) => `${m.month} ${m.text}`).join("; ") : ""}`).join("\n");
  const col = Object.entries(world.colonies).map(([n, c]) => `- ${n} (${c.holder}): pop ${c.stats.population}, Mars-born ${c.stats.marsBorn}, air reserve ${c.stats.airReserveDays} days, food grown ${c.stats.foodLocalPct}%, stability ${c.stats.stability}/100, deuterium ${c.stats.deuterium}/5, security ${c.stats.garrison}, Earth grip ${world.pressures.earthGrip[n] ?? "?"}/100. Mood: ${c.mood}. Groups: ${Object.entries(c.groups).map(([gid, g]) => `${gid} "${g.label}" mood ${g.mood} wants ${g.demand}`).join("; ")}`).join("\n");
  const rel = Object.entries(world.pressures.colonyRelations).map(([k, v]) => `${k.replace("__", " ~ ")} ${v}`).join("; ");
  const clocks = world.clocks.map((c) => `- ${c.id}: ${c.label} ${c.ticks}/${c.max}${c.ticks >= c.max ? " RIPE: resolve it this month" : ""}${c.auto ? " (driven by the calendar)" : ""}${c.where ? " at " + c.where : ""}${c.fill ? " | when full: " + c.fill : ""}`).join("\n");
  const ents = Object.entries(world.entities).filter(([, e]) => !e.ship).map(([id, e]) => `- ${id} | ${e.kind} | ${e.owner} | ${e.label} | ${e.body ? "at " + e.body : e.pos ? `at ${e.at || "?"} (${e.pos.lon.toFixed(1)}E, ${e.pos.lat.toFixed(1)})` : "position unknown"}${e.route ? ` | route ${e.route.from} -> ${e.route.to}${e.route.depart ? ` departs ${e.route.depart} arrives ${e.route.arrive}` : ""}` : ""}${e.dest ? " | heading for " + e.dest : ""}${e.eta ? " eta " + e.eta : ""} | ${e.status || ""}`).join("\n");
  const ev = A(world.events).slice(-10).map((e) => `- ${e.t} ${e.where}: ${e.text}`).join("\n") || "- none yet";
  const orders = A(world.orders).map((o) => `- from ${o.power} (sent ${o.sent}, reaches Mars ${o.arrives}): ${o.text}`).join("\n") || "- none";
  return { pw, col, rel, clocks, ents, ev, orders, fleet: fleetRoster(world) };
}

export const WORLD_FORMAT = `{"summary": "2-4 sentences: what happened on Mars this month (hidden log)",
 "moves": [{"power": "power id", "move": "what they did, one sentence", "plan": "optional updated plan", "visibility": "secret|quiet|public"}],
 "pressures": {"earthGrip": {"<settlement>": 2}, "marsSentiment": 1, "colonyRelations": {"<settlement A>__<settlement B>": -3}},
 "colonies": {"<settlement>": {"stability": -2, "airReserveDays": -5, "foodLocalPct": 0, "mood": "one line", "groups": {"<group id>": {"mood": -4, "demand": "optional new demand"}}}},
 "clocks": [{"id": "clock id", "ticks": 1}, {"id": "ripe clock id", "resolved": true}, {"id": "new-clock-id", "label": "new slow countdown", "max": 8, "ticks": 1, "where": "place"}],
 "entities": [{"id": "entity id or new id", "kind": "fleet|convoy|garrison|band|crawlerFleet|roadTrain|storm|tanker|ship", "owner": "power id", "label": "for new entities", "to": "place it moved to or is now at", "dest": "where it is heading", "eta": "YYYY-MM-DD", "status": "short", "remove": false, "ship": {"class": "only for a NEW ship: a class from the canon list", "variant": "optional"}}],
 "events": [{"day": 12, "where": "place", "text": "what happened", "public": false, "breach": {"rule": "torch|scar", "cause": "ONLY for a deliberate, infamous breach of doctrine: who did it and why"}}],
 "leaks": [{"day": 14, "about": "subject (place, power or person)", "text": "the item as someone would hear or read it", "kind": "${INTEL_KINDS.join("|")}", "channel": "${CHANNELS.join("|")}", "where": "place it concerns", "reliability": 0.6, "power": "power id it concerns", "entity": "entity id if about one", "origin": "mars|earth"}],
 "incoming": [{"where": "settlement or place", "text": "a situation that could walk into the player's life in the next weeks", "urgency": "low|medium|high", "expires": "YYYY-MM-DD"}]}`;

export function worldTurnPrompt({ world, canonDigest, month, player, calendarNote, sections = [] }) {
  const c = compactWorld(world);
  const from = `${month}-01`, to = `${month}-${String(monthDays(month)).padStart(2, "0")}`;
  return `YOU ARE THE WORLD ENGINE of a Mars story game set in the 2110s. You are not the narrator and nobody reads your reply as prose. You move the hidden world one month forward: every power acts on its own goals, pressures shift, slow countdowns tick, vehicles and bands move, and a few things leak out as news and rumour.

SIMULATE MONTH: ${month} (${from} to ${to}). Day numbers in your reply are days of this month.

RULES (must hold)
- Canon first: powers act only on goals that come from the setting below. Keep names, places and people canon. Never invent new major powers or settlements.
- Most months are quiet. Give 3-8 powers a move (at most 2 each, at most 12 in all); only plausible, incremental moves: deals, pressure, lawfare, poaching workers, sabotage disguised as accident, convoy delays, claim duels, raids on road trains or claim camps, patrols, bounties, repairs, rationing. Big shifts need several months of build-up (clocks).
- The Air Rule holds: nobody attacks a colony's shared life support. Almost never break it; if a desperate band does, every power turns on them.
- Guns are rare and remarkable; fights use blades. No open shooting, no battles. Keep things deniable; don't embarrass the blocs.
- Travel takes time: crawlers about 60 km a day, road trains and rovers a few hundred km a day, storms spread over weeks. Moves must fit within one month.
- Ships: use the FLEET ROSTER (move a ship by its id; refer to ships by name and class). Fitting moves: patrols and customs inspections on the Phobos approaches, escorting tankers and convoys, an interdictor netting an orbit, cutters boarding a crippled ship (boarding fights are blade fights), a courier run, tugs salvaging the Scar, landers on their runs, a dropship landing troops, vehicles or cargo at a surface place ("to" a place on Mars; everyone sees the burning streak). Only landers, dropships and drop pods go to the surface; every other ship stays in orbit. Scar doctrine and the Torch Rule hold: nobody shatters ships near Phobos or Luna, no nukes near a moon, no fusion torch in low orbit or near the surface. A deliberate breach is almost unthinkable and infamous: only with an event carrying "breach" {rule, cause}, and every power reacts. Ships secret to their owner (SECRET) never appear in public or gossip leaks as what they really are. New ships at Mars come only from the roster's carriers (dropships, cutters) or arrive from Earth: haulers and tankers with the convoys (7-9 months), couriers and warships burning hard (3-4 months, ruinously expensive, a political event).
- Earth is months away. Earth powers (kind "earth") never react to this month's Mars events: their moves are orders that reach Mars two to four months later. Margaret Corvane decides from Earth, months behind events. A warship or reinforcement arrives with a convoy, or burns hard from Earth for 3-4 months at ruinous cost. ${calendarNote}
- The player is one person. Their effect on the world is indirect but real: let the powers react to the situations the player has changed (a slowdown, a rumour spread, a debt paid, a fight won), never to the player as a hero unless they are already known.
- Clocks: tick clocks whose pressure grew (1, rarely 2). A clock marked RIPE must be resolved this month (an event, a leak, maybe an incoming situation) and reported with "resolved": true. You may open a new clock for a new slow threat.
- Pressures move slowly: Earth grip and Mars sentiment by a few points at most, colony relations by a few points.
- Leaks are what could be heard: "public" (colony feeds, announcements), "gossip" (talk on shift, in mess halls and corridors near where it happened), "company" (internal company reports: managers hear these), "official" (governors' and councils' dispatches), "undercurrent" (the hidden network's chatter: smuggling, leaks, independence talk), "earth" (news from Earth; origin "earth"). Give 2-6 leaks a month, written as someone would hear them, with honest reliability (rumours 0.3-0.6, reports 0.7-0.9). Secret moves leak rarely and only as rumour or undercurrent chatter.
- Incoming: 0-2 situations the storyteller could bring into the player's life next month (in the player's colony or where they are, or something travelling toward them), each grounded in this month's moves. Never hand the player a solution.

CANON DIGEST
${canonDigest}

THE POWERS (id | name | kind at seat | goals | plan | recent moves)
${c.pw}

COLONIES (hidden numbers)
${c.col}

COLONY RELATIONS (0 hostile .. 100 close)
${c.rel}
Mars sentiment (shared Martian identity, independence feeling): ${world.pressures.marsSentiment}/100

CLOCKS (hidden countdowns)
${c.clocks}

ENTITIES (vehicles, garrisons, bands, storms; positions as lon 0-360 E, lat)
${c.ents}

FLEET ROSTER (by group: id | owner power | name, class (variant), condition; small craft carried | where | status)
${c.fleet}

RECENT WORLD EVENTS
${c.ev}

EARTH ORDERS IN TRANSIT (act on any that reach Mars this month)
${c.orders}

${sections.map((x) => `${String(x.title).toUpperCase()}\n${x.text}\n\n`).join("")}THE PLAYER (one person; their effect is indirect)
${player}

Return ONLY one JSON object in this format (omit empty parts or use []/{}):
${WORLD_FORMAT}`;
}

export function calendarNote(month, world) {
  const a = `${month}-01`, b = `${month}-${String(monthDays(month)).padStart(2, "0")}`;
  const s = nextSilence(a); const silent = s && s.starts <= b && s.ends >= a;
  const w = nextWindow(a); const win = w && w.opens <= b && w.closes >= a;
  const conv = convoyAt(b);
  const ls = solarLongitude(a);
  return [
    silent ? `THE SILENCE runs ${s.starts} to ${s.ends}: no Earth contact at all in those days; Earth news and orders wait; the Undercurrent is strongest.` : `Next Silence: ${s ? s.starts : "unknown"}.`,
    win ? `An Earth-Mars transfer window is open (${w.opens} to ${w.closes}): ships leave Luna for Mars.` : "",
    conv ? `Frontier convoy ${conv.id}: ${conv.status} (departs Luna ${conv.depart}, reaches Phobos ${conv.arrive}).` : "",
    `Mars season: Ls ${ls}; ${stormSeason(a) ? "dust storm season (regional storms likely, a global one possible)" : "outside the main dust storm season"}.`,
  ].filter(Boolean).join(" ");
}

// ---------------- spacecraft: doctrine and the Torch Rule ----------------
const BODY_RE = /\b(Phobos|Stickney|Deimos|Luna|lunar|the Moon|Scar|Ceres|Vesta|the Belt|Earth|orbit|in transit)\b/i;
const isSurface = (to, geo) => { const w = S(to, 80); if (!w) return false; if (geo) { const r = geo.resolve(w); if (r) return r.lon != null; } return !BODY_RE.test(w); };
// Rules a reply owns up to breaking (a move or event with "breach": {rule, cause}).
const allowedBreaches = (o) => new Set([...A(o.moves), ...A(o.events)].map((x) => ships.deliberateBreach(O(x))?.rule).filter(Boolean));
// Undeclared doctrine breaches in one text: leaks may report a breach the reply declared elsewhere.
function undeclared(text, item, allowed, isLeak = false) {
  const own = ships.deliberateBreach(O(item));
  return ships.doctrineBreaches([text]).filter((b) => !(own && own.rule === b.rule) && !(isLeak && allowed.has(b.rule)));
}
export function doctrineIssues(o, world, geo) {
  const out = [], allowed = allowedBreaches(o);
  const add = (list, kind) => { for (const b of list) out.push({ ...b, kind }); };
  for (const m of A(o.moves)) add(undeclared(S(O(m).move, 400), m, allowed), "move");
  for (const e of A(o.events)) add(undeclared(S(O(e).text, 400), e, allowed), "event");
  for (const l of A(o.leaks)) add(undeclared(S(O(l).text, 400), l, allowed, true), "leak");
  for (const e of A(o.entities)) {
    const ee = O(e); add(undeclared(S(ee.status, 200), e, allowed), "entity");
    const ent = world && world.entities ? world.entities[S(ee.id, 60)] : null;
    const cls = ent?.ship?.class || (ee.ship && S(O(ee.ship).class, 40));
    if (cls && !ships.GROUND_CLASSES.includes(classOf(cls)) && ee.to && isSurface(ee.to, geo)) out.push({ rule: "torch", kind: "ground", text: `${S(ee.id, 60)} (${cls}) sent to ${S(ee.to, 80)}` });
  }
  return out;
}
const classOf = (c) => (ships.catalog() ? ships.classBy(c)?.class || S(c, 40) : S(c, 40));

// ---------------- validation ----------------
export function worldTurnProblems(o, world, { geo } = {}) {
  const p = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return ["Reply must be one JSON object."];
  if (o.moves != null && !Array.isArray(o.moves)) p.push('"moves" must be an array.');
  for (const k of ["clocks", "entities", "events", "leaks", "incoming", "nudges"]) if (o[k] != null && !Array.isArray(o[k])) p.push(`"${k}" must be an array.`);
  const moves = A(o.moves);
  const unknown = [...new Set(moves.map((m) => O(m).power).filter((id) => !world.powers[id]))];
  if (unknown.length) p.push(`Unknown power ids: ${unknown.slice(0, 5).join(", ")}. Use only the ids listed under THE POWERS.`);
  const per = {}; for (const m of moves) per[O(m).power] = (per[O(m).power] || 0) + 1;
  const busy = Object.entries(per).filter(([, n]) => n > LIMITS.movesPerPower).map(([k]) => k);
  if (busy.length) p.push(`At most ${LIMITS.movesPerPower} moves per power (too many for ${busy.join(", ")}).`);
  if (moves.length > LIMITS.moves) p.push(`Too many moves (${moves.length}); most months are quiet: at most ${LIMITS.moves}.`);
  const texts = [...moves.map((m) => S(O(m).move, 400)), ...A(o.events).map((e) => S(O(e).text, 400)), ...A(o.leaks).map((l) => S(O(l).text, 400))];
  if (texts.some((t) => AIR_RE.test(t) && !/\b(refus|kept|keep|honou?r|never|nobody|no one|would not|won't|rumou?r of a threat)\w*/i.test(t))) p.push("The Air Rule: nobody attacks a colony's shared life support. Remove or change any attack on air, scrubbers or life support.");
  const guns = texts.join(" ").match(GUN_RE) || [];
  if (guns.length > 2) p.push("Guns are rare on Mars and a shot fired is a major event; use blades, sabotage and pressure instead.");
  for (const e of A(o.entities)) {
    const ex = world.entities[O(e).id];
    if (!ex && O(e).id && !ENTITY_KINDS.includes(O(e).kind)) p.push(`New entity ${O(e).id} needs a kind (${ENTITY_KINDS.join(", ")}).`);
  }
  for (const l of A(o.leaks)) {
    if (!S(O(l).text)) { p.push("Every leak needs text."); break; }
    if (!CHANNELS.includes(O(l).channel)) { p.push(`Leak channel must be one of ${CHANNELS.join(", ")}.`); break; }
  }
  if (A(o.leaks).length > LIMITS.leaks) p.push(`At most ${LIMITS.leaks} leaks.`);
  const earthNow = moves.filter((m) => { const pw = POWERS.find((x) => x.id === O(m).power); return isEarthPower(pw) && /\b(arriv\w*|land\w*|reinforc\w*)\b[^.]{0,30}\b(this month|now|today|immediately)\b/i.test(S(O(m).move)); });
  if (earthNow.length) p.push("Earth is months away: Earth powers' moves are orders that reach Mars two to four months later, not this month.");
  // spacecraft
  for (const d of doctrineIssues(o, world, geo).slice(0, 4)) {
    if (d.kind === "ground") p.push(`The Torch Rule: ${d.text}, but only landers, dropships and drop pods go to the surface; keep that ship in orbit or at Phobos.`);
    else p.push(`${ships.DOCTRINE_NOTE[d.rule]} This ${d.kind} breaks it: "${d.text}". Rewrite it (cripple drives and radiators, board with blades; aerobrake and land on chemical rockets), or, only if it is a deliberate and infamous breach, put it in an event with "breach": {"rule": "${d.rule}", "cause": "who and why"}.`);
  }
  if (ships.catalog()) for (const e of A(o.entities)) {
    const ee = O(e); if (!ee.ship || (world.entities || {})[S(ee.id, 60)]) continue;
    const cls = S(O(ee.ship).class, 40);
    if (!ships.classBy(cls)) p.push(`New ship ${S(ee.id, 60) || "(no id)"}: "${cls}" is not a ship class. Use one of: ${ships.classNames().join(", ")}.`);
    else if (!ships.canOwn(ee.owner, cls)) p.push(`New ship ${S(ee.id, 60)}: ${ships.ownerName(ee.owner)} can't own a ${ships.classBy(cls).class}.`);
  }
  return p;
}

// ---------------- apply ----------------
// Returns {leaks: [normalised leaks], applied: {...counts}}. Mutates world.
export function applyWorldTurn(world, o, { month, key, geo, rand, source = "model" }) {
  const res = { leaks: [], moves: 0, entityMoves: 0, clockTicks: 0, events: 0, breaches: 0, dropped: 0 };
  const date = (d) => dayOf(month, d);
  const allowed = allowedBreaches(o);
  const bad = (text, item, isLeak) => { const u = undeclared(text, item, allowed, isLeak); if (u.length) res.dropped++; return u.length > 0; };
  // moves
  const per = {};
  for (const m of A(o.moves).slice(0, LIMITS.moves)) {
    const id = O(m).power, pw = world.powers[id]; const text = S(m.move, 300);
    if (!pw || !text) continue;
    per[id] = (per[id] || 0) + 1; if (per[id] > LIMITS.movesPerPower) continue;
    if (AIR_RE.test(text) && !/\b(refus|kept|never|nobody|no one)\w*/i.test(text)) continue; // never apply an Air Rule break the checks didn't fix
    if (bad(text, m)) continue; // nor a doctrine breach the model didn't own up to
    const def = POWERS.find((x) => x.id === id);
    if (isEarthPower(def)) {
      const sent = date(m.day || 15);
      world.orders.push({ power: id, text, sent, arrives: addDays(sent, 60 + Math.round(rand() * 60)) });
      pw.lastMoves.push({ month, text: "sent orders: " + text });
    } else pw.lastMoves.push({ month, text });
    if (pw.lastMoves.length > 3) pw.lastMoves.splice(0, pw.lastMoves.length - 3);
    if (S(m.plan)) pw.plan = S(m.plan, 240);
    res.moves++;
  }
  if (world.orders.length > 20) world.orders.splice(0, world.orders.length - 20);
  // pressures
  const pr = O(o.pressures);
  for (const [n, d] of Object.entries(O(pr.earthGrip))) if (n in world.pressures.earthGrip) world.pressures.earthGrip[n] = clamp(world.pressures.earthGrip[n] + lim(d, LIMITS.earthGrip));
  world.pressures.marsSentiment = clamp(world.pressures.marsSentiment + lim(pr.marsSentiment, LIMITS.marsSentiment));
  for (const [k, d] of Object.entries(O(pr.colonyRelations))) {
    const parts = k.split(/__|\||~/).map((x) => x.trim()); if (parts.length !== 2) continue;
    const rk = relKey(parts[0], parts[1]); if (rk in world.pressures.colonyRelations) world.pressures.colonyRelations[rk] = clamp(world.pressures.colonyRelations[rk] + lim(d, LIMITS.relation));
  }
  // colonies
  for (const [n, c] of Object.entries(O(o.colonies))) {
    const col = world.colonies[n]; if (!col) continue; const cc = O(c);
    col.stats.stability = clamp(col.stats.stability + lim(cc.stability, LIMITS.stability));
    col.stats.airReserveDays = clamp(col.stats.airReserveDays + lim(cc.airReserveDays, LIMITS.air), 0, 400);
    col.stats.foodLocalPct = clamp(col.stats.foodLocalPct + lim(cc.foodLocalPct, LIMITS.food));
    if (S(cc.mood)) col.mood = S(cc.mood, 200);
    for (const [gid, g] of Object.entries(O(cc.groups))) { const gr = col.groups[gid]; if (!gr) continue; gr.mood = clamp(gr.mood + lim(O(g).mood, LIMITS.groupMood)); if (S(O(g).demand)) gr.demand = S(g.demand, 120); }
  }
  // clocks
  for (const c of A(o.clocks)) {
    const cc = O(c); const id = S(cc.id, 40); if (!id) continue;
    let clk = world.clocks.find((x) => x.id === id);
    if (!clk) {
      if (!S(cc.label) || world.clocks.length >= 24) continue;
      clk = { id, label: S(cc.label, 120), ticks: 0, max: clamp(Math.round(N(cc.max) || 8), 3, 16), hidden: true, ...(S(cc.where) ? { where: S(cc.where, 80) } : {}), fill: S(cc.fill, 160) };
      world.clocks.push(clk);
    }
    if (clk.auto) continue;
    if (cc.resolved && clk.ticks >= clk.max - 1) { clk.ticks = 0; clk.resolvedAt = month; res.clockTicks++; continue; }
    const t = lim(cc.ticks, LIMITS.clock); if (t) { clk.ticks = clamp(clk.ticks + t, 0, clk.max); res.clockTicks++; }
  }
  // entities
  const days = monthDays(month);
  for (const e of A(o.entities).slice(0, 16)) {
    const ee = O(e); const id = S(ee.id, 60); if (!id) continue;
    let ent = world.entities[id];
    if (ee.remove) { if (ent && ent.kind !== "convoy") delete world.entities[id]; continue; }
    if (S(ee.status) && bad(S(ee.status, 200), e)) delete ee.status;
    const cls = ent?.ship?.class || (ee.ship && ships.catalog() ? ships.classBy(S(O(ee.ship).class, 40))?.class : null);
    if (cls && !ships.GROUND_CLASSES.includes(cls) && ee.to && isSurface(ee.to, geo)) { res.dropped++; continue; } // the Torch Rule: warships never land
    if (!ent && ee.ship && ships.catalog()) {
      if (!cls || Object.keys(world.entities).length >= 90) continue;
      const sh = O(ee.ship); let ship;
      const want = S(sh.name, 60), famous = ships.famousNames().map((n) => n.toLowerCase());
      const taken = ships.namesInState({ world });
      const nameOk = want && !famous.includes(want.toLowerCase()) && ![...taken].some((n) => n.toLowerCase() === want.toLowerCase());
      try { ship = ships.makeShip({ owner: ee.owner, cls, variant: S(sh.variant, 40), condition: S(sh.condition, 20), rng: rand, state: { world }, ...(nameOk ? { name: want } : {}) }); } catch { continue; }
      const r = geo.resolve(ee.to || ee.at);
      const nid = id && !world.entities[id] ? id : ship.id;
      ent = world.entities[nid] = { kind: ships.entityKindForClass(ship.class), owner: S(ee.owner, 40), label: `${ship.name} (${ship.owner} ${ship.class.toLowerCase()})`, at: r?.name || S(ee.to, 80) || "Mars orbit",
        pos: r && r.lon != null ? { lon: r.lon, lat: r.lat } : null, ...(r?.body ? { body: r.body } : !r ? { body: "Mars" } : {}), route: null, dest: null, eta: null, status: S(ee.status, 120) || "", group: S(ee.group || ee.label, 80) || ship.owner, ship };
      res.entityMoves++;
    } else if (!ent) {
      if (!ENTITY_KINDS.includes(ee.kind) || Object.keys(world.entities).length >= 90) continue;
      const r = geo.resolve(ee.to || ee.at);
      ent = world.entities[id] = { kind: ee.kind, owner: S(ee.owner, 40), label: S(ee.label || id, 120), at: r?.name || S(ee.to, 80), pos: r && r.lon != null ? { lon: r.lon, lat: r.lat } : null, ...(r?.body ? { body: r.body } : {}), route: null, dest: null, eta: null, status: S(ee.status, 120) || "" };
      res.entityMoves++;
    } else if (ent.kind !== "convoy" && (ee.to || ee.pos)) {
      const r = ee.pos && Number.isFinite(+ee.pos.lon) ? { lon: +ee.pos.lon, lat: +ee.pos.lat, name: S(ee.to, 80) } : geo.resolve(ee.to);
      if (r && r.body) { ent.body = r.body; ent.pos = null; ent.at = r.name; }
      else if (r && r.lon != null) {
        const maxKm = (SPEED_KM_DAY[ent.kind] ?? 300) * days;
        if (ent.pos && Number.isFinite(maxKm)) { ent.pos = moveToward(ent.pos, r, maxKm); if (r.name) ent.at = distanceKm(ent.pos, r) < 5 ? r.name : `en route to ${r.name}`; }
        else { ent.pos = { lon: r.lon, lat: r.lat }; if (r.name) ent.at = r.name; }
        delete ent.body;
      }
      res.entityMoves++;
    }
    if (S(ee.dest)) ent.dest = S(ee.dest, 80);
    if (/^\d{4}-\d{2}-\d{2}$/.test(S(ee.eta))) ent.eta = S(ee.eta);
    if (S(ee.status)) ent.status = S(ee.status, 120);
    // a ship leaving for Earth or Luna: haulers and tankers fly the slow transfer, couriers and warships burn hard
    if (ent.ship && S(ee.dest) && !ent.escort && /\b(Earth|Luna|lunar)\b/i.test(ee.dest) && !(ent.route && ent.route.to !== "Mars")) {
      const depart = date(ee.day || 15), to = /Earth/i.test(ee.dest) ? "Earth" : "Luna";
      const arrive = /^\d{4}-\d{2}-\d{2}$/.test(S(ee.eta)) ? S(ee.eta) : addDays(depart, ships.transitDays(ent.ship.class, nextWindow(depart)?.transitDays || 259));
      ent.route = { from: "Mars", to, depart, arrive }; ent.eta = arrive; delete ent.body; ent.pos = null; ent.at = `in transit to ${to}`;
    }
  }
  // events
  for (const ev of A(o.events).slice(0, LIMITS.events)) {
    const text = S(O(ev).text, 300); if (!text) continue;
    if (bad(text, ev)) continue;
    const br = ships.deliberateBreach(O(ev));
    if (br && ships.doctrineBreaches([text]).some((b) => b.rule === br.rule)) {
      // an infamous, deliberate breach: a major event that all of Mars hears about
      world.events.push({ t: date(ev.day), where: S(ev.where, 80), text, public: true, major: true, breach: { rule: br.rule, cause: br.cause } });
      res.leaks.push({ date: date(ev.day), about: br.rule === "torch" ? "A torch lit near the ground" : "Scar doctrine broken", text: `Word is all over Mars: ${text}`.slice(0, 400), kind: "incident", channel: "public", where: S(ev.where, 80), reliability: 0.85, power: "", origin: "mars" });
      res.breaches++; res.events++;
      continue;
    }
    world.events.push({ t: date(ev.day), where: S(ev.where, 80), text, public: !!ev.public });
    res.events++;
  }
  if (world.events.length > 60) world.events.splice(0, world.events.length - 60);
  // incoming situations for the storyteller
  for (const inc of A(o.incoming).slice(0, LIMITS.incoming)) {
    const text = S(O(inc).text, 400); if (!text) continue;
    const exp = /^\d{4}-\d{2}-\d{2}$/.test(S(inc.expires)) ? S(inc.expires) : addDays(date(monthDays(month)), 45);
    world.incoming.push({ id: `inc-${key}-${world.incoming.length}`, t: date(monthDays(month)), where: S(inc.where, 80), text, urgency: ["low", "medium", "high"].includes(inc.urgency) ? inc.urgency : "low", expires: exp, offered: 0 });
  }
  if (world.incoming.length > 8) world.incoming.splice(0, world.incoming.length - 8);
  // leaks: normalised; routing happens in index.js with the player's source profile
  for (const l of A(o.leaks).slice(0, LIMITS.leaks)) {
    const ll = O(l); let text = S(ll.text, 400); if (!text || !CHANNELS.includes(ll.channel)) continue;
    if (AIR_RE.test(text) && !/\b(refus|kept|never|nobody|no one|rumou?r)\w*/i.test(text)) continue;
    if (bad(text, l, true)) continue;
    const ent = world.entities[S(ll.entity, 60)];
    const r = Number(ll.reliability);
    let kind = INTEL_KINDS.includes(ll.kind) ? ll.kind : ll.channel === "gossip" || ll.channel === "undercurrent" ? "rumour" : "news";
    // a leak about a ship names it and its class (the public face: a Q-ship passes as a hauler)
    const ps = ent && ent.ship ? ships.publicShip(ent.ship) : null;
    if (ps) {
      if (!text.toLowerCase().includes(ps.name.toLowerCase())) text = `${text} (${ps.name}, ${ps.owner} ${ps.class.toLowerCase()})`.slice(0, 400);
      else if (!text.toLowerCase().includes(ps.class.toLowerCase())) text = `${text} (${ps.owner} ${ps.class.toLowerCase()})`.slice(0, 400);
      if (["news", "rumour"].includes(kind) || !INTEL_KINDS.includes(ll.kind)) kind = ships.kindForClass(ps.class);
    }
    const routed = ent && ent.route && BODIES.includes(ent.route.from) && BODIES.includes(ent.route.to) && (ent.kind === "convoy" || ent.ship);
    res.leaks.push({
      date: date(ll.day), about: S(ll.about, 80) || S(ll.where, 80), text, kind,
      channel: ll.channel, where: S(ll.where, 80) || ent?.at || "", reliability: Number.isFinite(r) ? clamp(r, 0, 1) : 0.5, power: S(ll.power, 40), origin: ll.origin === "earth" || ll.channel === "earth" ? "earth" : "mars",
      ...(ent && ent.pos ? { pos: { ...ent.pos } } : {}), ...(routed ? { route: { ...ent.route } } : {}),
      ...(ent && ent.body && !ent.pos ? { body: ent.body } : {}), ...(ps ? { ship: ps } : {}),
    });
  }
  world.history.push({ month, key, source, summary: S(o.summary, 600) });
  if (world.history.length > 24) world.history.splice(0, world.history.length - 24);
  return res;
}

// Orders from Earth that reach Mars this month become world events (and are dropped from transit).
export function arriveOrders(world, month) {
  const end = `${month}-${String(monthDays(month)).padStart(2, "0")}`, arrived = [];
  world.orders = A(world.orders).filter((o) => { if (o.arrives <= end && !silenceAt(o.arrives)) { arrived.push(o); return false; } return true; });
  for (const o of arrived) world.events.push({ t: o.arrives, where: "Mars", text: `Orders from ${world.powers[o.power]?.name || o.power} reached Mars: ${o.text}`, public: false });
  return arrived;
}

// Scheduled leaks that don't depend on the model: convoy departures and arrivals.
export function scheduledLeaks(world, month) {
  const out = [], a = `${month}-01`, b = `${month}-${String(monthDays(month)).padStart(2, "0")}`;
  for (const [id, e] of Object.entries(world.entities)) {
    if (e.kind !== "convoy" || !e.route) continue;
    if (e.route.depart >= a && e.route.depart <= b)
      out.push({ date: e.route.depart, about: "Frontier Lines convoy", text: `A Frontier Lines convoy left lunar orbit for Mars${e.escorts?.length ? `, escorted by ${e.escorts.join(", ")}` : ""}; Frontier day is set for about ${e.route.arrive}.`, kind: "convoy", channel: "earth", where: "Luna", reliability: 0.85, power: "frontier", origin: "earth", route: { ...e.route } });
    if (e.route.arrive >= a && e.route.arrive <= b)
      out.push({ date: e.route.arrive, about: "Frontier Lines convoy", text: "Frontier day: the convoy reached Phobos; landers are bringing new workers and cargo down to the launch fields.", kind: "convoy", channel: "public", where: "Phobos", reliability: 0.9, power: "frontier", origin: "mars", route: { ...e.route } });
  }
  return out;
}

// ---------------- drift: the world without a storyteller ----------------
// Small seeded changes so the world never freezes. Returns a reply-shaped object for applyWorldTurn.
export function driftTurn(world, month, rand, { geo } = {}) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const out = { summary: "A quiet month.", moves: [], pressures: { earthGrip: {}, marsSentiment: rand() < 0.3 ? 1 : 0, colonyRelations: {} }, colonies: {}, clocks: [], entities: [], events: [], leaks: [], incoming: [] };
  for (const n of Object.keys(world.pressures.earthGrip)) if (rand() < 0.4) out.pressures.earthGrip[n] = rand() < 0.5 ? -1 : 1;
  const rks = Object.keys(world.pressures.colonyRelations);
  for (let i = 0; i < 3 && rks.length; i++) out.pressures.colonyRelations[pick(rks)] = rand() < 0.5 ? -2 : 1;
  // clocks creep; a full clock resolves into a rumour where it happened
  for (const c of world.clocks) {
    if (c.auto) continue;
    if (c.ticks >= c.max) {
      out.clocks.push({ id: c.id, resolved: true });
      out.events.push({ day: 10 + Math.floor(rand() * 15), where: c.where || "Mars", text: c.fill || c.label });
      const def = CLOCKS.find((x) => x.id === c.id);
      if (def?.rumour) out.leaks.push({ day: 20, about: c.where || "Mars", text: def.rumour, kind: "rumour", channel: "gossip", where: c.where || "", reliability: 0.5 });
    } else if (rand() < 0.25) out.clocks.push({ id: c.id, ticks: 1 });
  }
  // one or two powers make small moves from their plans
  const movers = Object.keys(world.powers).filter((id) => !/^earth-|corvane-earth/.test(id));
  for (let i = 0; i < 2; i++) { const id = pick(movers); out.moves.push({ power: id, move: "Kept to its plan: " + world.powers[id].plan }); }
  // vehicles and bands
  for (const [id, e] of Object.entries(world.entities)) {
    if (e.kind === "roadTrain" && e.route) {
      const to = e.dest === e.route.to ? e.route.from : e.route.to;
      out.entities.push({ id, to: e.dest || e.route.to, dest: to, status: "on the run" });
      if (rand() < 0.3) out.leaks.push({ day: 5 + Math.floor(rand() * 20), about: e.label, text: `The ${e.label.toLowerCase().replace(/^road train,?\s*/, "road train ")} came in on schedule.`, kind: "roadTrain", channel: "gossip", where: e.dest || e.route.to, reliability: 0.6, entity: id });
    } else if (e.kind === "band" && e.pos && geo) {
      const np = jitter(e.pos, 180, rand);
      out.entities.push({ id, pos: np });
      if (rand() < 0.3) out.leaks.push({ day: 8 + Math.floor(rand() * 18), about: e.label, text: `Dust trails and a strange rover were sighted out toward ${e.at || "the wastes"}; people say it was ${e.label}.`, kind: "band", channel: "gossip", where: e.at || "", reliability: 0.35, entity: id });
    } else if (e.kind === "crawlerFleet" && e.pos) out.entities.push({ id, pos: jitter(e.pos, 40, rand) });
    else if (e.kind === "storm") out.entities.push({ id, remove: rand() < 0.6 });
  }
  // storms in season
  if (stormSeason(`${month}-15`) && rand() < 0.45) {
    const regions = ["Hellas Planitia", "Noachis Terra", "Terra Sirenum", "Aonia Terra", "Argyre Planitia", "Solis Planum", "Daedalia Planum", "Terra Cimmeria", "Syrtis Major", "Chryse"];
    const where = pick(regions), id = `storm-${month}`;
    out.entities.push({ id, kind: "storm", owner: "", label: `Regional dust storm over ${where}`, to: where, status: "spreading" });
    out.leaks.push({ day: 6 + Math.floor(rand() * 18), about: "Dust storm", text: `A regional dust storm is building over ${where}; flights grounded and solar output down across the region.`, kind: "storm", channel: "public", where, reliability: 0.8 });
  }
  return out;
}
