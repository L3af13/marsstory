// Leader mode, stage L4: the state changes of moving between the two scales of one life. Pure functions over a
// state draft (call them inside ctx.mutate). No DOM, no capabilities: tools/test/test_transitions.mjs.
//
// rise:  person -> leader (applyRise)          fall: leader -> private citizen (applyFall)
// death in office: title passes (applyTitlePassed, leader mode continues with the heir) or not (applyTitleLost)
// Every way out of office archives it (archiveOffice): meta.offices (the visible history of offices),
// meta.leaderArchive (a compact record of the term: no hidden bookkeeping), journal memories of the last
// council, and the council members become ordinary people again. Intel stays as dated items.
import { COLONIES } from "../data.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, seatsFor, seatTitle, monthOf, factionFor } from "../state.js";
import { rulesBriefing } from "../prompts.js";
import { makeBriefing } from "../apply.js";
import { skeleton } from "../../rules/forge.js";
import { addElapsed } from "../../core/dates.js";
import { uid } from "../../core/ids.js";
import { firstName } from "../../rules/names.js";
import { normalizePerson } from "../../story/check.js";
import { currentHolder, riseLegitimacy, genericTitle, officeKind, END_WORD } from "./rules.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthWord = (m) => { const [y, mo] = String(m || "").split("-").map(Number); return y && mo ? `${MONTHS[mo - 1]} ${y}` : String(m || ""); };
const day = (iso) => String(iso || "").slice(0, 10);
const findByName = (st, name) => { const n = String(name || "").toLowerCase(); return n ? Object.values(st.people).find((q) => q.name.toLowerCase() === n) : null; };

// ---------------- the council from the circle (rise) ----------------
// Which circle members fit which seat, by their role. Canon seat fills (COLONIES[c].seats) come first.
const SEAT_ROLE = { lifeSupport: /engineer|tech|mechanic|fitter|medic|doctor|scrubber|life.?support|hydro|greenhouse/i, security: /guard|soldier|marine|security|enforcer|militia|champion|duel|blade|sword/i,
  treasury: /clerk|accountant|trader|merchant|store|ledger|officer|manager|broker|quartermaster/i, liaison: /official|aide|envoy|diplomat|liaison|registrar|governor|secretary/i, faith: /elder|steward|saint|priest|bishop|chaplain|preacher|faith/i };
/** Put fitting circle members on free seats (mutates state.people and state.leader.council). Returns the seated. */
export function seatFromCircle(st, { rand = Math.random, extraSeats = [] } = {}) {
  const L = st.leader, info = COLONIES[L.colony] || {};
  const canonSeats = new Set(Object.keys(info.seats || {}));
  const taken = new Set(Object.values(L.council));
  const pool = Object.values(st.people).filter((q) => q.ring === "circle" && (!q.status || q.status === "alive") && !q.wasPlayer && (q.age == null || N(q.age) >= 18) && !taken.has(q.id) && !/child|son|daughter/i.test(q.relation || ""));
  const seated = [];
  for (const seat of seatsFor(L, extraSeats)) {
    if (L.council[seat.id] || canonSeats.has(seat.id) || seat.family) continue;
    const re = SEAT_ROLE[seat.id]; if (!re) continue;
    const q = pool.find((x) => !taken.has(x.id) && re.test(`${x.role} ${x.relation}`));
    if (!q) continue;
    taken.add(q.id);
    const att = `${q.trueAttitude} ${q.apparentAttitude}`.toLowerCase();
    const loyal = /loyal|warm|fond|devoted|friend|trust/.test(att) ? 72 : /hostile|resent|contempt|cold|bitter/.test(att) ? 28 : 50;
    q.court = { competence: 3 + Math.floor(rand() * 6), loyalty: clamp(loyal + Math.round((rand() - 0.5) * 16)), ambition: 20 + Math.floor(rand() * 60) };
    q.seat = seat.id;
    q.knownFacts = [...A(q.knownFacts), `Sits on your council as ${seatTitle(seat, L.colony)}.`].slice(-12);
    L.council[seat.id] = q.id;
    seated.push({ seat: seat.id, name: q.name });
  }
  return seated;
}

// ---------------- the successor as a person ----------------
/** Make the successor concrete: an existing person, a canon notable (added to people), or a forged face. */
export function materializeSuccessor(st, succ, { canonPeople = [], colony }) {
  if (!succ.forge) return { ...succ };
  const sk = skeleton({ faction: factionFor(colony), role: "official", location: colony, ageMin: 32, ageMax: 64 }, { people: [...canonPeople, ...Object.values(st.people), st.player], year: +String(st.time).slice(0, 4) });
  return { name: sk.name, title: succ.title, canon: false, how: succ.how, forged: { id: sk.id, name: sk.name, gender: sk.gender, age: sk.age, born: sk.born, faction: sk.faction, role: succ.title, location: colony, traits: sk.traits, skills: sk.skills, blade: sk.blade, bladeStyle: sk.bladeStyle } };
}
/** Install an NPC as the colony's leader: people, world.offices, the power's leaders. */
export function installHolder(st, succ, { colony, power, canonPeople = [], since }) {
  let q = succ.personId ? st.people[succ.personId] : findByName(st, succ.name);
  if (!q && succ.forged) q = st.people[succ.forged.id] = { ...succ.forged, relation: "", apparentAttitude: "", trueAttitude: "", agenda: "hold the office", secrets: "", knownFacts: [], status: "alive", ring: "colony", notable: false, personality: "", appearance: "" };
  if (!q) {
    const np = canonPeople.find((x) => x.name === succ.name);
    q = { id: uid("n"), name: succ.name, gender: "", age: np?.age ?? null, born: np?.born || "", faction: np?.faction || factionFor(colony), role: succ.title, location: colony, traits: A(np?.traits).slice(0, 4), relation: "", apparentAttitude: "", trueAttitude: "", agenda: "", secrets: "", knownFacts: [], status: "alive", ring: "colony", notable: !!np };
    st.people[q.id] = q;
  }
  q.role = S(succ.title, 120); q.location = colony; q.status = "alive";
  if (q.ring === "earth") q.ring = "colony";
  delete q.seat;
  q.knownFacts = [...A(q.knownFacts), `Leads ${colony} as ${succ.title} since ${day(since)}.`].slice(-12);
  st.world.offices = O(st.world.offices);
  st.world.offices[colony] = { holder: q.name, title: S(succ.title, 120), since: day(since), how: S(succ.how, 80) };
  const pw = st.world.powers?.[power];
  if (pw) pw.leaders = [q.name, ...A(pw.leaders).filter((n) => n !== q.name && n !== st.player.name)].slice(0, 4);
  return q;
}

// ---------------- leaving office (every way) ----------------
/**
 * Archive the office the player held. end: a word for the record ("recalled", "died in office"...).
 * name: whose office it was (the dead, on a death). Mutates: meta.offices, meta.leaderArchive, journal,
 * chronicle, council members (seats dropped; they stay as people), and leaves state.leader for the caller.
 */
export function archiveOffice(st, { end, name, to, keepCouncil = false }) {
  const L = st.leader; const when = day(to || st.time);
  st.meta.offices = [...A(st.meta.offices), { name: S(name || st.player.name, 60), title: L.title, colony: L.colony, from: L.since, to: when, end: S(end, 80), how: S(L.rise?.how || (L.notable ? "canon" : "appointed at the start"), 40), months: L.turns }].slice(-20);
  // a compact record of the term: what the leader knew (no seeds, truth or pending letters: those were hidden)
  st.meta.leaderArchive = [...A(st.meta.leaderArchive), { name: S(name || st.player.name, 60), colony: L.colony, title: L.title, since: L.since, to: when, end: S(end, 80), legitimacy: { ...L.legitimacy },
    months: A(L.history).slice(-6).map((h) => ({ month: h.month, chronicle: S(h.chronicle, 600) })), council: Object.entries(L.council).map(([seat, id]) => ({ seat, name: st.people[id]?.name || "" })) }].slice(-6);
  // the council's last reports become memories; the dashboard and reports go with the office
  const b = L.briefing;
  if (b && A(b.reports).length) for (const r of b.reports.slice(0, 6)) st.journal.push({ t: st.time, text: `Remembered from the last council (${monthWord(b.month)}): ${r.name}, ${r.title}: ${S(r.text, 180)}` });
  st.chronicle.push({ from: L.since, to: when, text: `${name || st.player.name} held ${L.colony} as ${L.title} from ${L.since} to ${when} (${L.turns} month${L.turns === 1 ? "" : "s"} of council) and ${end}.${A(L.history).length ? " Last month in office: " + S(L.history[L.history.length - 1].chronicle, 600) : ""}` });
  if (!keepCouncil) for (const [seat, id] of Object.entries(L.council)) {
    const q = st.people[id]; if (!q) continue;
    delete q.seat;
    if (!["spouse", "heir"].includes(seat)) {
      if (/^council: /.test(q.relation || "")) q.relation = `served on the council (${q.relation.slice(9)})`;
      q.ring = q.ring === "circle" ? "colony" : q.ring;
    }
  }
}
function toPerson(st) { st.mode = "person"; st.leader = null; }

// ---------------- rise: person -> leader ----------------
/**
 * The player takes their colony's office. office: normalizeOffice() output (already judged plausible).
 * opts: {canonPeople, places, rand, extraSeats}. Returns {previous, seated, title}.
 */
export function applyRise(st, office, { canonPeople = [], places = [], rand = Math.random, extraSeats = [] } = {}) {
  const colony = office.colony, info = COLONIES[colony];
  const prev = currentHolder(st, colony);
  const prevName = office.previous?.name || prev.name;
  const prevFate = office.previous?.fate || "ousted";
  const kindL = { colony, background: "risen" };
  const title = office.title || genericTitle(officeKind(kindL), colony);
  const alivePrev = prevName && prevFate !== "dead" && prevName !== st.player.name;
  st.leader = makeLeader({ colony, title, time: st.time, notable: "", background: "risen", displaced: alivePrev ? [prevName] : [] });
  const L = st.leader;
  L.legitimacy = riseLegitimacy(office.how, st.player.stats.standing, colony);
  L.rise = { how: office.how, event: office.event, from: S(st.player.job?.label, 80), month: monthOf(st.time) };
  L.crisis = { people: 0, backer: 0 };
  st.mode = "leader";
  const col = st.world.colonies[colony];
  if (col) ensureColonyEconomy(col, colony, places.find((p) => p.name === colony));
  // the previous holder stays in the world as a person
  if (prevName && prevName !== st.player.name) {
    let q = findByName(st, prevName);
    if (!q) {
      const np = canonPeople.find((x) => x.name === prevName);
      const id = uid("n");
      q = st.people[id] = { id, name: prevName, gender: "", age: np?.age ?? null, born: np?.born || "", faction: np?.faction || factionFor(colony), role: prev.title || `Former leader of ${colony}`, location: colony, traits: A(np?.traits).slice(0, 4), relation: "", apparentAttitude: "", trueAttitude: "", agenda: "", secrets: "", knownFacts: [], status: "alive", ring: "colony", notable: !!np };
    }
    q.status = prevFate === "dead" ? "dead" : "alive";
    q.role = `Former ${prev.title || "leader of " + colony}`.slice(0, 120);
    if (!q.relation || q.ring !== "circle") q.relation = prevFate === "dead" ? q.relation : "your predecessor";
    if (!q.apparentAttitude && prevFate !== "dead") q.apparentAttitude = prevFate === "ousted" ? "cold" : "guarded";
    q.knownFacts = [...A(q.knownFacts), prevFate === "dead" ? `Held ${colony} until their death; you succeeded them.` : `Held ${colony} until you took it (${prevFate}).`].slice(-12);
    if (prevFate === "dead") st.facts.push({ id: uid("f"), text: `${prevName}, who led ${colony}, is dead.`, t: st.time, secret: false });
  }
  const pw = st.world.powers?.[info.power];
  if (pw) pw.leaders = [st.player.name, ...A(pw.leaders).filter((n) => n !== prevName && n !== st.player.name)].slice(0, 4);
  st.world.offices = O(st.world.offices);
  st.world.offices[colony] = { holder: st.player.name, title, since: day(st.time), how: office.how };
  // the player as a ruler
  st.player.job = { id: "leader", label: title, text: `Leads ${colony}; answers to ${info.backer.name}. Came to office by ${office.how}.` };
  st.player.homeColony = colony;
  if (!String(st.player.location).includes(colony)) st.player.location = colony;
  // the council: the circle where it fits, canon fills and new faces for the rest
  const seated = seatFromCircle(st, { rand, extraSeats });
  seatCouncil(st, { canonPeople, rand, env: { people: [...canonPeople, ...Object.values(st.people)], year: +String(st.time).slice(0, 4) }, extraSeats });
  const rb = rulesBriefing(st, { rand, extraSeats });
  L.briefing = makeBriefing(st, { month: L.month, reports: rb.reports, source: "rules" });
  L.truth.push(...rb.truth.map((t) => ({ month: L.month, apparent: 1, reliability: 1, ...t })));
  L.seeded = true;
  st.title = `${st.player.name}, ${title}`.slice(0, 120);
  st.journal.push({ t: st.time, text: `Took office as ${title}: ${office.event || office.how}.`.slice(0, 240) });
  st.facts.push({ id: uid("f"), text: `${st.player.name} became ${title} (${office.how}) on ${day(st.time)}.`, t: st.time, secret: false });
  return { previous: prevName ? { name: prevName, fate: prevFate } : null, seated, title };
}

// ---------------- fall: leader -> private citizen ----------------
export const STANDING_HIT = { recall: -15, vote: -18, coup: -28, challenge: -22, assassination: -20 };
/**
 * The fall, after the bridging call. removal: L.removal ({how, side, why, by, successor}); reply: the cleaned fall
 * reply (narration, elapsed, location, present, choices, exiled, people, facts, journal) or null (rules only).
 * Returns {from, to, office} for the hooks.
 */
export function applyFall(st, { removal, reply, canonPeople = [], knownPlace = () => true }) {
  const L = st.leader, colony = L.colony, power = L.power, title = L.title;
  const from = st.time;
  const end = END_WORD[removal.how] || "removed";
  const r = reply || {};
  const to = addElapsed(st.time, { days: clamp(Math.round(N(r.elapsedDays, 3)), 1, 30) });
  archiveOffice(st, { end, to: from });
  const holder = installHolder(st, removal.successor, { colony, power, canonPeople, since: from });
  st.time = to;
  if (removal.by && removal.by !== holder.name) { const q = findByName(st, removal.by); if (q) q.knownFacts = [...A(q.knownFacts), `Had a hand in your fall (${end}).`].slice(-12); }
  toPerson(st);
  const p = st.player;
  p.job = { id: "former-leader", label: `Former ${title}`.slice(0, 80), text: `Was ${title} until ${day(from)}, ${end}.` };
  p.stats.standing = clamp(N(p.stats.standing) + (STANDING_HIT[removal.how] || -18));
  p.stats.renown = clamp(N(p.stats.renown) + 6);
  p.stats.wellbeing = clamp(N(p.stats.wellbeing) - 12);
  const exile = S(r.exiled, 80);
  if (exile && exile !== colony && knownPlace(exile)) { p.location = exile; p.homeColony = exile; }
  else p.location = S(r.location, 120) || colony;
  // the bridging scene's people: allies and enemies remembered
  for (const raw of A(r.people)) {
    const np = normalizePerson(raw); if (!np || np.name === p.name) continue;
    const q = findByName(st, np.name); if (!q || q.wasPlayer) continue;
    for (const k of ["relation", "apparentAttitude", "trueAttitude", "agenda"]) if (np[k]) q[k] = np[k];
    if (np.secret) q.secrets = np.secret;
    if (np.note) q.knownFacts = [...A(q.knownFacts), np.note].slice(-12);
  }
  const narration = S(r.narration, 6000) || `The seals come off your door before noon. By evening ${holder.name} sits where you sat, and the corridors of ${colony} that cheered or cursed you go quiet when you pass. You are a private citizen now: no council, no ledgers, no orders. What you know, you carry in your head.`;
  const choices = A(r.choices).map((c) => S(c, 140)).filter(Boolean).slice(0, 4);
  const present = A(r.present).map((n) => findByName(st, n)?.id).filter(Boolean);
  st.scene = { text: narration, choices: (choices.length ? choices : ["Find out who still stands with you", "Lie low for a while", "Settle your own debts", "Watch the new regime"]).map((c) => ({ label: c, action: c })), location: p.location, present: [...new Set(present)] };
  st.log.push({ t: from, kind: "system", text: `${p.name} is no longer ${title}: ${end}.` });
  st.log.push({ t: to, kind: "story", text: narration });
  st.journal.push({ t: from, text: `Removed from office as ${title}: ${end}. ${holder.name} holds ${colony} now.`.slice(0, 240) });
  if (S(r.journal, 240)) st.journal.push({ t: to, text: S(r.journal, 240) });
  for (const f of [`${p.name} was ${end} as ${title} on ${day(from)}; ${holder.name} took the office.`, ...A(r.facts).map((x) => S(x, 240)).filter(Boolean).slice(0, 5)]) st.facts.push({ id: uid("f"), text: f, t: to, secret: false });
  st.meta.opened = true;
  st.title = `${p.name} of ${p.homeColony}`.slice(0, 120);
  return { from, to, office: st.meta.offices[st.meta.offices.length - 1], holder: holder.name };
}

// ---------------- death in office ----------------
/** The title passes: the heir (already the player, Phase 4) takes the office; leader mode continues. */
export function applyTitlePassed(st, { dead, decision, canonPeople = [], rand = Math.random, extraSeats = [], died }) {
  const L = st.leader, colony = L.colony;
  archiveOffice(st, { end: END_WORD.died, name: dead.name, to: died, keepCouncil: true });
  const N2 = L; // the same record goes on (briefing, letters, history); the term starts again
  const seats = new Map(seatsFor(N2, extraSeats).map((x) => [x.id, x]));
  for (const [seat, id] of Object.entries(N2.council)) {
    const q = st.people[id];
    if (!q || q.status === "dead" || id === st.player.id || q.wasPlayer) { delete N2.council[seat]; continue; }
    // family seats follow the new leader's own family (the dead's spouse is now the heir's parent, say)
    if ((seat === "spouse" && !/\b(spouse|wife|husband|consort)\b/i.test(q.relation || "")) || (seat === "heir" && !/\b(heir|child|son|daughter)\b/i.test(q.relation || ""))) { delete q.seat; delete N2.council[seat]; continue; }
    q.seat = seat;
    if (!["spouse", "heir"].includes(seat)) { q.relation = `council: ${seats.get(seat)?.short || seat}`; q.ring = "circle"; }
  }
  N2.since = day(st.time);
  N2.rise = { how: "inherited", from: dead.name, month: monthOf(st.time) };
  N2.legitimacy = { people: clamp(N(N2.legitimacy.people) - (decision.kind === "elected" ? 0 : 5)), backer: clamp(N(N2.legitimacy.backer) - 5) };
  N2.crisis = { people: 0, backer: 0 };
  N2.removal = null;
  seatCouncil(st, { canonPeople, rand, env: { people: [...canonPeople, ...Object.values(st.people)], year: +String(st.time).slice(0, 4) }, extraSeats });
  const p = st.player;
  p.job = { id: "leader", label: N2.title, text: `Leads ${colony} after ${dead.name}; answers to ${N2.backer.name}.` };
  p.homeColony = colony;
  st.world.offices = O(st.world.offices);
  st.world.offices[colony] = { holder: p.name, title: N2.title, since: N2.since, how: "inherited" };
  const pw = st.world.powers?.[N2.power];
  if (pw) pw.leaders = [p.name, ...A(pw.leaders).filter((n) => n !== dead.name && n !== p.name)].slice(0, 4);
  // the funeral was written into the log: let the heir read it in the Story tab as a scene, then return to the council
  const storyAt = st.log.map((e) => e.kind).lastIndexOf("story");
  const sc = { id: uid("s"), month: N2.month, title: `The funeral of ${dead.name}`, kind: "succession", setup: `${p.name} buries ${dead.name} and takes up the office.`, where: colony, who: [], status: "playing", outcome: "", fed: false };
  N2.scenes = [...A(N2.scenes).filter((x) => x.status !== "playing"), sc].slice(-12);
  N2.scene = { id: sc.id, logStart: Math.max(0, storyAt - 1), startedAt: st.time };
  st.journal.push({ t: st.time, text: `Took up the office of ${N2.title} after ${dead.name}: ${decision.reason}`.slice(0, 240) });
  st.title = `${p.name}, ${N2.title}`.slice(0, 120);
}
/** The title does not pass: the heir carries only the name; the office goes to an NPC; person mode. */
export function applyTitleLost(st, { dead, decision, successor, canonPeople = [], died }) {
  const L = st.leader, colony = L.colony, power = L.power;
  archiveOffice(st, { end: END_WORD.died, name: dead.name, to: died });
  const holder = installHolder(st, successor, { colony, power, canonPeople, since: died || st.time });
  toPerson(st);
  st.journal.push({ t: st.time, text: `The office of ${L.title} did not pass to ${st.player.name}: ${decision.reason} ${holder.name} holds ${colony} now.`.slice(0, 240) });
  st.facts.push({ id: uid("f"), text: `${holder.name} became ${successor.title} after ${dead.name} died; ${st.player.name} inherited the name, not the office.`, t: st.time, secret: false });
  return { holder: holder.name };
}
/** A first name for prose. */
export const callName = (n) => firstName(n || "");
