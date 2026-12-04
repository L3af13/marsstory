// Leader mode, stage L4 (SPEC §14 "One continuous life"): the rules of rising to office, falling from it
// and passing (or not passing) the title at death. Pure: no DOM, no capabilities (tools/test/test_transitions.mjs).
// Game rules, not canon: thresholds and successions are listed in canon/OPEN_QUESTIONS.md ("Leader mode, L4").
import { COLONIES, LEADER_AGE_MIN } from "../data.js";
import { kinClass } from "../../life/rules.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const A = (v) => (Array.isArray(v) ? v : []);
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const year = (iso) => String(iso || "").slice(0, 4);

// ---------------- how a colony's office is held ----------------
// house: passes by blood (House Corvane: Margaret decides between heirs from Earth; bible "Houses").
// bloc: the governor is appointed from Earth (bible "Governors"). company: a board or the partners appoint.
// elected: Gaia's Gate's open assembly elects its First Steward. church: the Church calls Bountiful's bishop.
export const COLONY_KIND = {
  "Utopia settlements": "bloc", "Zhurong Landing": "bloc", "Corvane Arcadia": "house", "Accord state colony": "bloc", "Federation colony": "bloc",
  "Sol Nascente colony": "company", "Bustani": "company", "Concord lease": "bloc", "Gaia's Gate": "elected", "Bountiful": "church",
};
const BG_KIND = { heir: "house", director: "company", appointee: "bloc", steward: "elected", council: "elected", bishop: "church" };
/** How this leader's office passes: the background a leader came in with overrides the colony's default. */
export function officeKind(leader) {
  const L = O(leader);
  return BG_KIND[L.background] || COLONY_KIND[L.colony] || "bloc";
}
export const KIND_WORD = { house: "the House", bloc: "the bloc", company: "the directorate", elected: "the assembly", church: "the Church" };

// ---------------- removal (leader -> person) ----------------
// Legitimacy below LINE on either side counts a crisis month; MONTHS in a row (EARTH_MONTHS when the backer is
// on Earth and the backer is the side that broke: its recall takes the light-lag and a courier to arrive) remove
// the leader. At or below IMMEDIATE the end comes that month. A storyteller "removal" is honoured only when one
// side is under STORY_LINE (a coup against a popular, trusted leader needs more than one month's prose).
export const REMOVAL = { line: 20, months: 2, earthMonths: 3, immediate: 8, storyLine: 35 };
export const REMOVAL_HOWS = ["recall", "vote", "coup", "challenge", "assassination"];
export const END_WORD = { recall: "recalled", vote: "voted out", coup: "overthrown", challenge: "lost a challenge", assassination: "driven out after an attempt on their life", died: "died in office" };

/**
 * One month's check. Returns {crisis: {people, backer}, removal: {side, how, why}|null, warning: string}.
 * leader: state.leader (legitimacy, crisis, backer.earth, colony). opts: {stability, rand}.
 */
export function removalCheck(leader, { stability = 50, rand = Math.random } = {}) {
  const L = O(leader), lg = O(L.legitimacy), prev = O(L.crisis);
  const people = clamp(N(lg.people, 50)), backer = clamp(N(lg.backer, 50));
  const crisis = { people: people < REMOVAL.line ? N(prev.people) + 1 : 0, backer: backer < REMOVAL.line ? N(prev.backer) + 1 : 0 };
  const needB = L.backer?.earth ? REMOVAL.earthMonths : REMOVAL.months;
  const byPeople = people <= REMOVAL.immediate || crisis.people >= REMOVAL.months;
  const byBacker = backer <= REMOVAL.immediate || crisis.backer >= needB;
  let removal = null;
  if (byPeople || byBacker) {
    // when both broke, the side that fell further acts first
    const side = byPeople && byBacker ? (people <= backer ? "people" : "backer") : byPeople ? "people" : "backer";
    const how = removalHow(L, side, { stability, people, rand });
    removal = { side, how, why: removalWhy(L, side, how, side === "people" ? crisis.people : crisis.backer, side === "people" ? people : backer) };
  }
  const warning = removal ? "" : crisis.people || crisis.backer
    ? `${crisis.people ? `The people's acceptance has been under ${REMOVAL.line} for ${crisis.people} month${crisis.people > 1 ? "s" : ""}` : `Your backer's confidence has been under ${REMOVAL.line} for ${crisis.backer} month${crisis.backer > 1 ? "s" : ""}`}. Another month like this and you may not hold the office.`
    : "";
  return { crisis, removal, warning };
}
/** The form the end takes, by the office and the side that broke. Deterministic for a given rand. */
export function removalHow(leader, side, { stability = 50, people = 50, rand = Math.random } = {}) {
  const kind = officeKind(leader);
  if (kind === "elected") return "vote"; // the assembly unchooses its steward either way
  if (side === "backer") return "recall"; // the bloc, the board, the House or the Church calls you home
  if (kind === "church") return "vote"; // the bishop's council petitions the Prophet; Saints refuse duels
  if (people <= REMOVAL.immediate && stability < 20) return "assassination";
  if (stability < 30) return "coup";
  return rand() < 0.5 ? "challenge" : "vote";
}
function removalWhy(L, side, how, months, value) {
  const who = side === "backer" ? (L.backer?.name || "your backer") : `the people of ${L.colony}`;
  const span = value <= REMOVAL.immediate ? "collapsed" : `stayed under ${REMOVAL.line} for ${months} months`;
  const what = { recall: `${who} recalled you`, vote: officeKind(L) === "elected" ? "the open assembly voted you out" : "the council voted no confidence", coup: "your own guards turned the colony against you", challenge: "a rival called you out before witnesses, and won", assassination: "someone tried to kill you, and the colony let you go" }[how];
  return `${side === "backer" ? "Your backer's confidence" : "The people's acceptance"} ${span}: ${what}.`;
}
/** A removal the storyteller wrote into the month (reply field "removal"), if plausible. */
export function storyRemoval(raw, leader) {
  const r = O(raw); const L = O(leader); const lg = O(L.legitimacy);
  const how = S(r.how, 20).toLowerCase();
  if (!REMOVAL_HOWS.includes(how)) return null;
  if (!(N(lg.people, 50) < REMOVAL.storyLine || N(lg.backer, 50) < REMOVAL.storyLine)) return null;
  const side = how === "recall" ? "backer" : "people";
  return { side, how, by: S(r.by, 80), why: S(r.why, 240) || removalWhy(L, side, how, 1, Math.min(N(lg.people), N(lg.backer))), source: "story" };
}

// ---------------- the successor (an NPC takes the office) ----------------
// Canon figures who can hold each colony's office in a game where the player doesn't (COLONIES leaders, plus
// House Corvane's other heir from the bible's succession fight).
export const CANON_SUCCESSORS = { "Corvane Arcadia": ["Cassia Corvane"], "Bountiful": [] };
const KIND_TITLE = { house: "Holder of {c} for the House", bloc: "Governor of {c}", company: "Director of {c}", elected: "First Steward of {c}", church: "Bishop of {c}" };
export const genericTitle = (kind, colony) => (KIND_TITLE[kind] || "Leader of {c}").replace("{c}", colony).replace("the House", colony === "Corvane Arcadia" ? "House Corvane" : "the House");
const deadByName = (state, name) => Object.values(state.people || {}).some((q) => q.name === name && q.status === "dead");
/**
 * Who takes the office now. Returns {name, title, canon, personId?, how} or {forge: true, title, how} when nobody
 * fits (the caller forges someone through rules/forge.js). exclude: names that can't take it (the player, the dead).
 * Order: the removal's author (coup, challenge) if known; the canon holder the player displaced; the colony's
 * canon leaders and successors; the strongest council member (hidden numbers decide; never shown); a new face.
 */
export function chooseSuccessor(state, { by = "", exclude = [], kind } = {}) {
  const L = state.leader; const colony = L.colony; kind = kind || officeKind(L);
  const no = new Set([state.player?.name, ...exclude].filter(Boolean));
  const ok = (n) => n && !no.has(n) && !deadByName(state, n);
  const people = Object.values(state.people || {});
  const info = COLONIES[colony] || { leaders: [] };
  const canonTitle = (n) => info.leaders.find((l) => l.name === n)?.title || "";
  if (by && ok(by)) {
    const q = people.find((x) => x.name === by && (!x.status || x.status === "alive"));
    if (q) return { name: q.name, title: canonTitle(q.name) || genericTitle(kind, colony), canon: !!q.notable, personId: q.id, how: "took the office" };
  }
  for (const n of [...A(L.displaced), ...info.leaders.map((l) => l.name), ...(CANON_SUCCESSORS[colony] || [])]) {
    if (!ok(n)) continue;
    const q = people.find((x) => x.name === n);
    return { name: n, title: canonTitle(n) || genericTitle(kind, colony), canon: true, personId: q?.id, how: kind === "elected" ? "elected by the assembly" : kind === "house" ? "named by the House" : kind === "church" ? "called by the Church" : "appointed by " + KIND_WORD[kind] };
  }
  const council = Object.entries(L.council || {}).map(([seat, id]) => ({ seat, q: state.people[id] })).filter((c) => c.q && c.q.status !== "dead" && !["spouse", "heir"].includes(c.seat) && ok(c.q.name));
  if (council.length) {
    const best = council.sort((a, b) => (N(b.q.court?.ambition) + N(b.q.court?.competence) * 6) - (N(a.q.court?.ambition) + N(a.q.court?.competence) * 6))[0];
    return { name: best.q.name, title: genericTitle(kind, colony), canon: !!best.q.notable, personId: best.q.id, how: "raised from the council" };
  }
  return { forge: true, title: genericTitle(kind, colony), how: kind === "elected" ? "elected by the assembly" : "appointed by " + KIND_WORD[kind] };
}
/** The removal's author: for a coup the security chief (or the most ambitious), for a challenge the most ambitious. */
export function removalAuthor(state, how) {
  const L = state.leader; if (!["coup", "challenge"].includes(how)) return "";
  const c = Object.entries(L.council || {}).map(([seat, id]) => ({ seat, q: state.people[id] })).filter((x) => x.q && x.q.status !== "dead" && !["spouse", "heir"].includes(x.seat));
  if (!c.length) return "";
  if (how === "coup") { const sec = c.find((x) => x.seat === "security"); if (sec && N(sec.q.court?.loyalty, 50) < 55) return sec.q.name; }
  return c.sort((a, b) => N(b.q.court?.ambition) - N(a.q.court?.ambition))[0].q.name;
}

// ---------------- death in office: does the TITLE pass? ----------------
// The heir always inherits the name (Phase 4). The title passes only when the office's rules and legitimacy allow:
export const TITLE_RULES = {
  house: { family: true, bonded: false, backer: 35, people: 20, text: "House Corvane passes by blood, if the House on Earth still trusts the line" },
  company: { family: true, bonded: true, backer: 60, people: 30, text: "the directorate appoints; it names the heir only if it still trusts the household" },
  bloc: { family: true, bonded: true, backer: 70, people: 40, text: "the bloc appoints from Earth; it confirms the heir only for a leader it trusted" },
  elected: { family: true, bonded: true, backer: 0, people: 60, text: "the open assembly elects; it may acclaim the heir of a steward it loved" },
  church: { family: true, bonded: false, backer: 75, people: 50, text: "the Church calls the bishop; the Prophet may call the heir of a trusted bishop" },
};
/**
 * cand: {person, klass} (Phase 4 heir candidate). Returns {passes, kind, reason, rule}. Pure.
 */
export function titleDecision(state, cand) {
  const L = state.leader; const kind = officeKind(L); const rule = TITLE_RULES[kind];
  const klass = cand?.klass || kinClass(cand?.person, state.player) || "bonded";
  const age = Number.isFinite(+cand?.person?.age) && cand.person.age !== null && cand.person.age !== "" ? +cand.person.age : 30;
  const lp = clamp(N(L.legitimacy?.people, 50)), lb = clamp(N(L.legitimacy?.backer, 50));
  const family = klass !== "bonded";
  const who = KIND_WORD[kind];
  let passes = true, reason = "";
  if (age < LEADER_AGE_MIN) { passes = false; reason = `${cand.person.name} is too young to hold the office (a leader is at least ${LEADER_AGE_MIN}).`; }
  else if (family ? !rule.family : !rule.bonded) { passes = false; reason = kind === "house" ? "The House passes its seat by blood, and the heir is not of it." : `${who.replace(/^./, (c) => c.toUpperCase())} does not hand the office to an oath-sworn companion.`; }
  else if (lb < rule.backer) { passes = false; reason = `${L.backer?.name || "The backer"} no longer trusted the line (confidence ${lb}, needs ${rule.backer}).`; }
  else if (lp < rule.people) { passes = false; reason = `The people of ${L.colony} would not have the heir (acceptance ${lp}, needs ${rule.people}).`; }
  else reason = `${rule.text}.`;
  reason = reason.replace(/^./, (c) => c.toUpperCase());
  return { passes, kind, klass, reason, rule: rule.text };
}

// ---------------- rising (person -> leader) ----------------
export const RISE_HOWS = ["election", "appointment", "coup", "succession", "founding"];
const HOW_ALIAS = { elected: "election", vote: "election", acclaimed: "election", acclamation: "election", appointed: "appointment", named: "appointment", seized: "coup", "took power": "coup", overthrow: "coup", inherited: "succession", succeeded: "succession", founded: "founding" };
// standing OR renown at least these (a coup also needs a hard hand: Martial, Intrigue or blade 9+)
export const RISE_MIN = { election: { standing: 50, renown: 30 }, appointment: { standing: 40, renown: 25 }, coup: { standing: 30, renown: 20, hand: 9 }, succession: { standing: 35, renown: 20 }, founding: { standing: 40, renown: 25 } };
// an explicit story event (the reply's "event" sentence and its narration naming the colony or the title)
// lowers the bar to this: the storyteller can raise an unlikely person, but not a nobody.
export const RISE_EVENT_MIN = { standing: 30, renown: 15 };
export const RISE_LEGIT = { election: { people: 62, backer: 48 }, appointment: { people: 42, backer: 68 }, coup: { people: 44, backer: 28 }, succession: { people: 52, backer: 55 }, founding: { people: 60, backer: 50 } };

/** Clean the reply's "office" field. Returns null if it isn't one. */
export function normalizeOffice(raw) {
  const o = O(raw); if (!Object.keys(o).length) return null;
  let how = S(o.how, 30).toLowerCase(); how = HOW_ALIAS[how] || how;
  const prev = O(o.previous);
  const fate = S(prev.fate, 20).toLowerCase();
  return { colony: S(o.colony, 80), title: S(o.title, 120), how, event: S(o.event, 300),
    previous: S(prev.name, 80) ? { name: S(prev.name, 80), fate: ["ousted", "stepped down", "dead", "alive"].includes(fate) ? fate : "ousted" } : null };
}
/** Is this rise plausible for this player now? Returns {ok, why}. reply: the normalised turn (narration). */
export function risePlausible(state, office, reply = {}) {
  if (!office) return { ok: false, why: "no office" };
  if (state.mode === "leader") return { ok: false, why: "already leading" };
  const p = state.player || {};
  if (!p.alive) return { ok: false, why: "dead" };
  if (!COLONIES[office.colony]) return { ok: false, why: `not a colony that can be led: ${office.colony}` };
  const mine = p.homeColony === office.colony || String(p.location || "").includes(office.colony);
  if (!mine) return { ok: false, why: "not the player's colony" };
  if (!RISE_HOWS.includes(office.how)) return { ok: false, why: `unknown way to office: ${office.how}` };
  if (N(p.age) < LEADER_AGE_MIN) return { ok: false, why: "too young" };
  const st = O(p.stats), sk = O(p.skills);
  const min = RISE_MIN[office.how];
  const hand = Math.max(N(sk.Martial), N(sk.Intrigue), N(p.blade));
  const handOk = !min.hand || hand >= min.hand;
  if (handOk && (N(st.standing) >= min.standing || N(st.renown) >= min.renown)) return { ok: true, why: "standing" };
  const text = `${reply.narration || ""} ${reply.journal || ""}`.toLowerCase();
  const named = text.includes(office.colony.toLowerCase()) || (office.title && text.includes(office.title.toLowerCase().split(" ")[0]));
  if (office.event && named && (N(st.standing) >= RISE_EVENT_MIN.standing || N(st.renown) >= RISE_EVENT_MIN.renown)) return { ok: true, why: "story event" };
  return { ok: false, why: `standing ${N(st.standing)} / renown ${N(st.renown)} too low for ${office.how}` };
}
/** Starting legitimacy for a risen leader: by the way they came to office, nudged by their standing. */
export function riseLegitimacy(how, standing = 50, colony = "") {
  const b = RISE_LEGIT[how] || { people: 50, backer: 50 };
  const adj = Math.round((N(standing, 50) - 50) / 5);
  const out = { people: clamp(b.people + adj, 5, 95), backer: clamp(b.backer, 5, 95) };
  if (COLONY_KIND[colony] === "elected") out.backer = out.people; // the assembly is both the people and the backer
  return out;
}
/** Who holds a colony's office now (world.offices first, else the canon holder). */
export function currentHolder(state, colony) {
  const o = O(state.world?.offices?.[colony]);
  if (o.holder) return { name: o.holder, title: o.title || "", since: o.since || "" };
  const l = (COLONIES[colony]?.leaders || [])[0];
  return l ? { name: l.name, title: l.title, since: "" } : { name: "", title: "", since: "" };
}

// ---------------- office history (Character, Journal) ----------------
/** Lines like "Leader of Gaia's Gate 2110–2114, deposed" for every office in this story (oldest first). */
export function officeLines(state) {
  const recs = A(state.meta?.offices).map((r) => ({ ...r }));
  if (state.mode === "leader" && state.leader) recs.push({ name: state.player?.name, title: state.leader.title, colony: state.leader.colony, from: state.leader.since, to: "", end: "in office" });
  return recs.map((r) => {
    const span = r.to ? (year(r.from) === year(r.to) ? year(r.from) : `${year(r.from)}–${year(r.to)}`) : `${year(r.from)}–`;
    const title = S(r.title, 120) || `Leader of ${r.colony}`;
    return { name: S(r.name, 60), text: `${title}${title.includes(r.colony) ? "" : ` (${r.colony})`} ${span}, ${S(r.end, 80) || "in office"}`, current: !r.to };
  });
}
