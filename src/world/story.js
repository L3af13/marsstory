// The world <-> storyteller bridge.
// - playerSummary(): what the world turn hears about the player (one person; indirect effect).
// - notePlayerEffects(): a light rule pass on each turn that nudges the world (tiny, capped).
// - storytellerSection(): what the storyteller gets on turn:before: incoming situations plus the
//   character-visible slice of world conditions, marked as background, never as known fact.
import { distanceKm } from "./geo.js";

const S = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const standingWords = (v) => (v < 20 ? "a nobody in the colony" : v < 45 ? "known on their shift" : v < 70 ? "respected; people bring them problems" : "a figure in the colony's councils");
const renownWords = (v) => (v < 10 ? "unknown beyond their colony" : v < 30 ? "a name in a few places" : v < 60 ? "known across Mars" : "famous on Mars");

export function playerSummary(state, world) {
  const p = state.player, st = p.stats || {};
  const since = world.lastRunTime || world.seededAt || "";
  const acts = (state.log || []).filter((e) => e.kind !== "story" && (!since || e.t >= since)).slice(-8).map((e) => `- ${String(e.t).slice(0, 10)} ${e.kind === "player" ? "did" : ""} ${S(e.text, 160)}`);
  const journal = (state.journal || []).filter((j) => !since || j.t >= since).slice(-5).map((j) => `- ${S(j.text, 160)}`);
  const fx = (world.playerEffects || []).filter((f) => !since || f.t >= since).slice(-8).map((f) => `- ${S(f.text, 200)}`);
  return [
    `${p.name}, ${p.age}, ${p.born}-born; ${p.job?.label || "worker"} at ${p.homeColony} (${p.faction}); background: ${p.background?.label || ""}; now at ${p.location}. ${p.alive === false ? "DEAD." : ""}`,
    `Standing: ${standingWords(st.standing ?? 25)}. Renown: ${renownWords(st.renown ?? 0)}.`,
    acts.length ? "Recent actions:\n" + acts.join("\n") : "Recent actions: nothing notable.",
    journal.length ? "Their journal:\n" + journal.join("\n") : "",
    fx.length ? "Effects on the world so far:\n" + fx.join("\n") : "",
  ].filter(Boolean).join("\n").slice(0, 2400);
}

// ---- rule pass on the player's consequential actions ----
const RULES = [
  { tag: "labour", re: /\b(strike|walk ?out|slow ?down|organi[sz]\w*|union|petition|down tools)\b/i, say: "stirred labour trouble" },
  { tag: "crime", re: /\b(sabotag\w*|smuggl\w*|contraband|steal\w*|stole|fence[ds]?)\b/i, say: "broke company rules" },
  { tag: "honour", re: /\b(duel\w*|challenge[sd]?)\b/i, say: "was part of an honour dispute" },
  { tag: "dissent", re: /\b(undercurrent|pamphlet\w*|broadcast\w*|leak\w*|free mars|independen\w*|martian)\b/i, say: "spread dissent or Undercurrent talk" },
  { tag: "solidarity", re: /\b(shar\w*|gave|give|donat\w*|help\w*)\b[^.]{0,30}\b(air|water|rations?|food|bread)\b|\b(repair\w*|fix\w*|patch\w*)\b[^.]{0,30}\b(scrubbers?|seals?|air|water loop|life support)\b/i, say: "helped neighbours with air, water or food" },
  { tag: "informer", re: /\b(inform\w*|denounc\w*|report\w*)\b[^.]{0,30}\b(on|to the|to security|to the company)\b/i, say: "informed to the authorities" },
  { tag: "violence", re: /\b(kill\w*|murder\w*|stab\w*)\b/i, say: "was involved in a killing or stabbing" },
];
const LABOUR_CLOCK = { "Corvane Arcadia": "arcadia-labour", Bustani: "bustani-money" };
const GROUP_FOR = (col) => Object.keys(col.groups || {}).find((g) => /debt-workers|contract-workers/.test(g)) || Object.keys(col.groups || {})[0];

// Mutates world (call inside ctx.mutate). Returns the tags found.
export function notePlayerEffects(world, state, { action = "", reply = {}, geo }) {
  const text = [action, reply.journal || "", ...(reply.facts || [])].join(" . ");
  const tags = RULES.filter((r) => r.re.test(text));
  const ren = Number(reply.statChanges?.renown || 0);
  if (!tags.length && Math.abs(ren) < 3) return [];
  const p = state.player; const month = String(state.time).slice(0, 7);
  const place = geo.resolve(p.location); const colName = place?.name && world.colonies[place.name] ? place.name : world.colonies[p.homeColony] ? p.homeColony : null;
  const col = colName && world.colonies[colName];
  world.nudges = world.nudges && world.nudges.month === month ? world.nudges : { month, n: 0 };
  const weight = 1 + clamp(p.stats?.renown || 0) / 50 + clamp(p.stats?.standing || 0) / 100;
  const nudge = (fn) => { if (world.nudges.n >= 6) return; world.nudges.n++; fn(); };
  world.pressureFromPlayer = world.pressureFromPlayer || {};
  for (const r of tags) {
    if (r.tag === "labour" && col) {
      const g = GROUP_FOR(col); if (g) nudge(() => { col.groups[g].mood = clamp(col.groups[g].mood - Math.round(2 * weight)); });
      const ck = LABOUR_CLOCK[colName]; if (ck) { world.pressureFromPlayer[ck] = (world.pressureFromPlayer[ck] || 0) + weight; if (world.pressureFromPlayer[ck] >= 3) { const c = world.clocks.find((x) => x.id === ck); if (c && c.ticks < c.max) c.ticks++; world.pressureFromPlayer[ck] = 0; } }
    }
    if ((r.tag === "crime" || r.tag === "violence") && col) nudge(() => { col.stats.stability = clamp(col.stats.stability - 1); });
    if (r.tag === "dissent") nudge(() => { world.pressures.marsSentiment = clamp(world.pressures.marsSentiment + (weight > 1.6 ? 1 : 0.5)); if (colName in world.pressures.earthGrip) world.pressures.earthGrip[colName] = clamp(world.pressures.earthGrip[colName] - 0.5); });
    if (r.tag === "solidarity" && col) nudge(() => { col.stats.stability = clamp(col.stats.stability + 0.5); const g = GROUP_FOR(col); if (g) col.groups[g].mood = clamp(col.groups[g].mood + 1); });
    if (r.tag === "informer" && colName in world.pressures.earthGrip) nudge(() => { world.pressures.earthGrip[colName] = clamp(world.pressures.earthGrip[colName] + 0.5); });
    if (r.tag === "violence" && place?.body === "Phobos") { const c = world.clocks.find((x) => x.id === "phobos-tension"); if (c && c.ticks < c.max) c.ticks++; }
    if (r.tag === "honour" && /Phlegra/i.test(p.location)) { const c = world.clocks.find((x) => x.id === "phlegra"); if (c && c.ticks < c.max) c.ticks++; }
  }
  const says = tags.map((r) => r.say); if (Math.abs(ren) >= 3) says.push(ren > 0 ? "did something people talk about" : "lost face publicly");
  world.playerEffects = world.playerEffects || [];
  world.playerEffects.push({ t: state.time, text: `${String(state.time).slice(0, 10)} at ${p.location}: the player ${says.join("; ")} ("${S(action, 100)}")` });
  if (world.playerEffects.length > 20) world.playerEffects.splice(0, world.playerEffects.length - 20);
  return tags.map((r) => r.tag);
}

// ---- storyteller section ----
export function storytellerSection(state, world, geo, { mode = "turn", prof = null } = {}) {
  const p = state.player;
  const here = geo.resolve(p.location), home = geo.resolve(p.homeColony);
  const colName = here?.name && world.colonies[here.name] ? here.name : null;
  const colonyName = colName || (here && here.body ? null : world.colonies[p.homeColony] ? p.homeColony : null);
  const pos = here && here.lon != null ? here : home && home.lon != null ? home : null;
  const cond = [];
  const col = colonyName && world.colonies[colonyName];
  if (col) {
    const s = col.stats;
    if (s.stability < 35) cond.push("Tempers are short; security walks the corridors in pairs and people watch what they say.");
    else if (s.stability < 50) cond.push("A quiet unease: people keep their voices down and their doors sealed.");
    if (s.airReserveDays < 45) cond.push("Air is tight: rations trimmed, the air price posted higher at the store, scrubber crews on double shifts.");
    if (s.foodLocalPct < 25) cond.push("Fresh food is scarce; the mess runs on paste and printed protein.");
    for (const g of Object.values(col.groups)) {
      if (g.mood < 30) cond.push(`${g.label} are angry; you hear it in the mess and on shift (they want ${g.demand}).`);
      else if (g.mood > 78) cond.push(`${g.label} are in good spirits.`);
    }
    const grip = world.pressures.earthGrip[colonyName];
    if (grip > 78) cond.push("The bloc's officials are everywhere: inspections, sworn signatures, checks on who goes where.");
    else if (grip < 20) cond.push("Nobody here takes orders from Earth.");
  }
  if (world.pressures.marsSentiment > 45) cond.push("Talk of Mars for the Martians is heard openly in some places now.");
  if (pos) {
    for (const e of Object.values(world.entities)) {
      if (!e.pos) continue;
      const d = distanceKm(pos, e.pos);
      if (e.kind === "storm" && d < 1500) cond.push(`A dust storm is ${d < 400 ? "on top of the area" : "building on the horizon"}: power rationing, flights grounded, visibility poor outside.`);
      if (e.kind === "band" && d < 350) cond.push("Dustrider sign near the routes; haulers travel in company and the gate watch is sharper.");
    }
  }
  const today = String(state.time).slice(0, 10);
  const nearMe = (where) => {
    if (!where || /anywhere|everywhere|across mars/i.test(where)) return true;
    const r = geo.resolve(where); if (!r) return false;
    if (r.body) return r.body === here?.body;
    const km = prof?.gossipKm ? prof.gossipKm * 1.5 : 600;
    return (here && here.lon != null && distanceKm(here, r) <= km) || (home && home.lon != null && distanceKm(home, r) <= km);
  };
  const inc = (world.incoming || []).filter((i) => i.expires >= today && (i.offered || 0) < 6 && nearMe(i.where)).slice(-3);
  if (!cond.length && !inc.length) return null;
  let text = "BACKGROUND THE CHARACTER DOES NOT KNOW. Use it only through effects the character could perceive (prices, rations, patrols, moods, arrivals, what people say). Never state it as known fact, never give numbers, never reveal any power's hidden plans or agendas. If none of it fits the scene, ignore it.";
  if (cond.length) text += `\n\nCONDITIONS AROUND ${String(colonyName || p.location).toUpperCase()}:\n` + [...new Set(cond)].slice(0, 8).map((c) => "- " + c).join("\n");
  if (inc.length) text += `\n\nSITUATIONS THAT MAY REACH THE CHARACTER (weave in over the next scenes only if the character could plausibly run into them; let them arrive through people, rumours or events on the ground; never force them and never resolve them for the player${mode === "skip" ? "; in this time skip you may fold one into the summary or the closing scene" : ""}):\n` + inc.map((i) => `- [${i.where || "nearby"}, ${i.urgency}] ${i.text}`).join("\n");
  return { title: "The wider world (background, not known to the character)", text: text.slice(0, 5800), offered: inc.map((i) => i.id) };
}
