// The court (Leader mode stage L2, SPEC §14 "The court"): pure rules. No DOM, no capabilities;
// unit-tested in tools/test/test_court.mjs.
//
// STATE: state.leader.court (see makeCourt). Everything in it is VISIBLE to the leader except
// `court.hidden` (plots, subornations), which is never rendered. Each member's hidden numbers stay on the
// person record (`person.court {competence, loyalty, ambition}`, `trueAttitude`, `agenda`, `secrets`).
// The UI reads the court ONLY through visibleCourt(): seat, name, manner, tenure, the reliability the
// leader perceives (from revealed discrepancies only), what has been revealed, oaths, rewards paid.
//
// Court actions are orders: queueing one adds a normal order line (ctx.leader.addOrder, decree
// "court:<action id>") and keeps the structured action here; the month's combined call resolves the
// order, and resolveActions() applies the effect by the order's outcome.
import { COLONIES, SEATS, FAMILY_SEATS, OPTIONAL_SEATS, MANNERS } from "../data.js";
import { seatsFor, seatTitle, councilList, clamp, legitOverall, legitDanger } from "../state.js";
import { fmtDate } from "../../core/dates.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) && v !== null && v !== "" ? +v : d);
const day = (t) => String(t || "").slice(0, 10);
const D = (t) => (/^\d{4}-\d{2}-\d{2}/.test(String(t || "")) ? fmtDate(String(t).slice(0, 10), { short: true }) : "");
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

export const COURT_VERSION = 1;
export const ACTION_TYPES = ["appoint", "dismiss", "reward", "oath", "investigate", "marriage", "champion"];
export const REWARDS = [500, 2000, 5000];
export const INQUIRIES = [{ id: "quiet", label: "A quiet inquiry", marks: 1000 }, { id: "thorough", label: "A thorough investigation", marks: 3000 }];
export const DUEL_TERMS = ["first blood", "yield", "death"];
export const PLOT_KINDS = ["conspire", "embezzle", "leak", "defect"];
const PLOT_MAX = { conspire: 4, embezzle: 3, leak: 2, defect: 3 };
export const COURT_LIMITS = { actions: 16, events: 40, done: 30, marriages: 12, duels: 8, plots: 8, checked: 120, candidates: 8 };
// Words that must never reach what the leader reads about the court (the hidden numbers' names).
export const HIDDEN_WORDS = /\b(competence|loyalty|ambition)\b/i;

// ---------------- the record ----------------
export function makeCourt() {
  return {
    v: COURT_VERSION,
    tenure: {},          // personId -> "YYYY-MM-DD" they took their seat (visible)
    actions: [],         // this month's court business: [{id, type, seat, personId, name, target, marks, depth, a, b, orderId, month, status: "pending"}]
    done: [],            // resolved business (visible): [{id, type, month, status, line}]
    events: [],          // the court record (visible): [{id, month, t, kind, personId, title, text, brief}]
    perceived: {},       // personId -> {matched, wrong} (only from what the leader could see or was shown)
    checked: [],         // truth keys already compared (bookkeeping)
    champion: null,      // {personId, name, since}
    marriages: [],       // [{id, a: {personId, name}, b: {personId, name, house}, month, status: "arranged"}]
    oaths: {},           // personId -> "YYYY-MM-DD"
    rewards: {},         // personId -> total marks paid (the leader knows what they paid)
    duels: [],           // [{id, sceneId, by, byId, against, againstId, toward: "leader"|"other", terms {to, stakes, champions}, fighter, status, outcome, month}]
    candidates: [],      // person ids found by the forge for a seat or as a champion
    hidden: { plots: [], suborned: {} }, // NEVER rendered: [{id, personId, kind, clock, max, power, started, exposed}], personId -> power id
  };
}
const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "").slice(0, 10)) ? String(v).slice(0, 10) : "");
const idOk = (v) => S(v, 48);
/** Sanitise state.leader.court from a save (unknown shapes dropped, sizes capped). */
export function sanitizeCourt(v) {
  const x = O(v), c = makeCourt();
  for (const [k, d] of Object.entries(O(x.tenure))) if (isoDay(d)) c.tenure[idOk(k)] = isoDay(d);
  c.actions = A(x.actions).map(O).filter((a) => ACTION_TYPES.includes(a.type) && S(a.id, 40)).slice(0, COURT_LIMITS.actions).map((a) => ({
    id: S(a.id, 40), type: a.type, seat: S(a.seat, 30), personId: idOk(a.personId), name: S(a.name, 80), target: S(a.target, 120), marks: Math.max(0, Math.round(N(a.marks))), depth: S(a.depth, 20),
    a: a.a ? { personId: idOk(O(a.a).personId), name: S(O(a.a).name, 80) } : null, b: a.b ? { personId: idOk(O(a.b).personId), name: S(O(a.b).name, 80), house: S(O(a.b).house, 80) } : null,
    orderId: S(a.orderId, 40), month: S(a.month, 7), status: "pending" }));
  c.done = A(x.done).map(O).map((d) => ({ id: S(d.id, 40), type: S(d.type, 20), month: S(d.month, 7), status: S(d.status, 20), line: S(d.line, 400) })).slice(-COURT_LIMITS.done);
  c.events = A(x.events).map(O).filter((e) => S(e.text)).map((e) => ({ id: S(e.id, 40), month: S(e.month, 7), t: day(e.t), kind: S(e.kind, 20), personId: idOk(e.personId), title: S(e.title, 120), text: S(e.text, 600), brief: !!e.brief })).slice(-COURT_LIMITS.events);
  for (const [k, p] of Object.entries(O(x.perceived))) c.perceived[idOk(k)] = { matched: Math.max(0, Math.round(N(O(p).matched))), wrong: Math.max(0, Math.round(N(O(p).wrong))) };
  c.checked = A(x.checked).map((k) => S(k, 200)).slice(-COURT_LIMITS.checked);
  c.champion = x.champion && O(x.champion).personId ? { personId: idOk(x.champion.personId), name: S(x.champion.name, 80), since: isoDay(x.champion.since) } : null;
  c.marriages = A(x.marriages).map(O).map((m) => ({ id: S(m.id, 40), a: { personId: idOk(O(m.a).personId), name: S(O(m.a).name, 80) }, b: { personId: idOk(O(m.b).personId), name: S(O(m.b).name, 80), house: S(O(m.b).house, 80) }, month: S(m.month, 7), status: S(m.status, 20) || "arranged" })).slice(-COURT_LIMITS.marriages);
  for (const [k, d] of Object.entries(O(x.oaths))) if (isoDay(d)) c.oaths[idOk(k)] = isoDay(d);
  for (const [k, m] of Object.entries(O(x.rewards))) c.rewards[idOk(k)] = Math.max(0, Math.round(N(m)));
  c.duels = A(x.duels).map(O).map((d) => ({ id: S(d.id, 40), sceneId: S(d.sceneId, 40), by: S(d.by, 80), byId: idOk(d.byId), against: S(d.against, 80), againstId: idOk(d.againstId), toward: d.toward === "other" ? "other" : "leader",
    terms: { to: DUEL_TERMS.includes(O(d.terms).to) ? d.terms.to : "first blood", stakes: S(O(d.terms).stakes, 200), champions: O(d.terms).champions !== false },
    fighter: ["leader", "champion", ""].includes(d.fighter) ? d.fighter : "", status: ["pending", "fighting", "fought", "declined"].includes(d.status) ? d.status : "pending", outcome: S(d.outcome, 600), month: S(d.month, 7) })).slice(-COURT_LIMITS.duels);
  c.candidates = A(x.candidates).map(idOk).filter(Boolean).slice(-COURT_LIMITS.candidates);
  const hd = O(x.hidden);
  c.hidden.plots = A(hd.plots).map(O).filter((p) => PLOT_KINDS.includes(p.kind) && p.personId).map((p) => ({ id: S(p.id, 40), personId: idOk(p.personId), kind: p.kind, clock: Math.max(0, Math.round(N(p.clock))), max: clamp(Math.round(N(p.max, PLOT_MAX[p.kind])), 1, 8), power: S(p.power, 40), started: S(p.started, 7), exposed: !!p.exposed })).slice(-COURT_LIMITS.plots);
  for (const [k, pw] of Object.entries(O(hd.suborned))) if (S(pw, 40)) c.hidden.suborned[idOk(k)] = S(pw, 40);
  return c;
}
/** The court record on a leader (created when missing). Mutates L. */
export function ensureCourt(L) { if (!L.court || L.court.v !== COURT_VERSION) L.court = sanitizeCourt(L.court); return L.court; }

// ---------------- who is who ----------------
export const pron = (q) => (/^wom|^f/i.test(q?.gender || "") ? { pos: "her", sub: "she", obj: "her" } : /^man|^m/i.test(q?.gender || "") ? { pos: "his", sub: "he", obj: "him" } : { pos: "their", sub: "they", obj: "them" });
export const isSaint = (q) => /Saints/i.test(String(q?.faction || "")) || /none \(Saints/i.test(String(q?.bladeStyle || ""));
export const leaderIsSaint = (state) => isSaint(state.player) || state.leader?.colony === "Bountiful";
/** Every seat a leader can fill: the standing seats (with family seats for family backgrounds), then the optional ones. */
export function allSeats(L, extra = []) {
  const base = seatsFor(L, extra);
  return [...base, ...OPTIONAL_SEATS.filter((o) => !base.some((b) => b.id === o.id))].map((s) => ({ ...s, title: seatTitle(s, L.colony) }));
}
export const seatById = (L, id, extra = []) => allSeats(L, extra).find((s) => s.id === id) || null;
export const seatOf = (L, personId) => Object.entries(L.council || {}).find(([, id]) => id === personId)?.[0] || "";

const FAMILY_REL = /^(spouse|wife|husband|heir|child|son|daughter|adult child|betrothed)/i;
/** The leader's household: spouse, heir and children (family seats, kin relations, the dynasty). */
export function household(state) {
  const L = state.leader, out = [], seen = new Set();
  const add = (q, rel) => { if (!q || seen.has(q.id) || q.status === "dead") return; seen.add(q.id); out.push({ personId: q.id, name: q.name, rel, age: q.age ?? null, manner: q.apparentAttitude || "", status: q.status || "alive" }); };
  for (const sid of ["spouse", "heir"]) if (L.council?.[sid]) add(state.people[L.council[sid]], sid === "spouse" ? "Spouse" : "Heir");
  for (const q of Object.values(state.people || {})) {
    const r = String(q.relation || "");
    if (FAMILY_REL.test(r) && !/ of /i.test(r)) add(q, r.replace(/^./, (c) => c.toUpperCase()));
    else if ((state.player?.dynasty?.members || []).includes(q.id)) add(q, r ? r.replace(/^./, (c) => c.toUpperCase()) : "Kin");
  }
  return out;
}
/** People the leader knows who could take a seat (alive, met, not the player, not seated). */
export function knownPeople(state, { exclude = [] } = {}) {
  const seated = new Set(Object.values(state.leader?.council || {}));
  const ring = { circle: 0, colony: 1, mars: 2, earth: 3 };
  return Object.values(state.people || {}).filter((q) => q.status !== "dead" && q.status !== "gone" && q.met !== false && !seated.has(q.id) && !exclude.includes(q.id) && q.name !== state.player?.name)
    .sort((a, b) => (ring[a.ring] ?? 4) - (ring[b.ring] ?? 4) || a.name.localeCompare(b.name))
    .map((q) => ({ personId: q.id, name: q.name, role: q.role || "", relation: q.relation || "", manner: q.apparentAttitude || "", location: q.location || "", saint: isSaint(q) }));
}
/** Canon duelists who would serve this colony's leader as champion (by faction). */
export function canonChampions(state, canonPeople = []) {
  const root = (f) => String(f || "").toLowerCase().replace(/\(.*?\)/g, "").trim();
  const fac = root(state.player?.faction);
  return canonPeople.filter((p) => (p.group === "Duelists" || /champion|swordmaster|duelist/i.test(String(p.role || ""))) && fac && root(p.faction) === fac && p.name !== state.player?.name)
    .map((p) => ({ key: p.name, name: String(p.name).split(",")[0].trim(), role: p.role, notes: p.notes || "", age: p.age ?? null, faction: p.faction, location: p.location || "" }));
}
export const bladeWord = (b) => (N(b) >= 15 ? "a famous blade" : N(b) >= 11 ? "a fine blade" : N(b) >= 7 ? "a fair blade" : N(b) >= 3 ? "an ordinary blade" : "no blade to speak of");

// ---------------- what the leader sees ----------------
export function monthsBetween(from, to) {
  const a = String(from || ""), b = String(to || "");
  if (!/^\d{4}-\d{2}/.test(a) || !/^\d{4}-\d{2}/.test(b)) return 0;
  return Math.max(0, (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)));
}
const NUMW = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
/** How reliable a member's reports seem, from revealed discrepancies and checked figures only. */
export function reliabilityLine(per, q) {
  const p = O(per), { pos } = pron(q), Pos = pos[0].toUpperCase() + pos.slice(1);
  const wrong = Math.round(N(p.wrong)), matched = Math.round(N(p.matched));
  if (!wrong && !matched) return { text: `Too early to judge ${pos} reports.`, tone: "mute" };
  if (!wrong) return { text: `${Pos} reports have matched what you saw.`, tone: "good" };
  const n = wrong < NUMW.length ? NUMW[wrong] : String(wrong);
  return { text: `${n} of ${pos} figures ${wrong === 1 ? "was" : "were"} later wrong${matched ? `; ${matched === 1 ? "one" : matched} matched` : ""}.`, tone: wrong >= 2 ? "bad" : "mid" };
}
const tenureWord = (m) => (m <= 0 ? "New this month" : m === 1 ? "In office 1 month" : m < 24 ? `In office ${m} months` : `In office ${Math.floor(m / 12)} years`);
/**
 * Everything the Court screen may show. Built from public person fields and the visible court record:
 * NEVER court numbers, trueAttitude, agenda, secrets, personality or court.hidden.
 */
export function visibleCourt(state, extra = []) {
  const L = state.leader; if (!L) return null;
  const c = L.court || makeCourt();
  const today = day(state.time);
  const facts = (q) => A(q.knownFacts).filter((f) => !/^Sits on your council/.test(f)).slice(-3);
  const pending = (pid) => A(c.actions).filter((a) => a.personId === pid || a.a?.personId === pid).map((a) => a.type);
  const seats = allSeats(L, extra).map((seat) => {
    const pid = L.council?.[seat.id]; const q = pid ? state.people[pid] : null;
    if (!q) return { seat: seat.id, title: seat.title, optional: !!seat.optional, family: !!seat.family, vacant: true, pending: A(c.actions).filter((a) => a.type === "appoint" && a.seat === seat.id).map((a) => a.name) };
    const since = c.tenure[pid] || L.since;
    return {
      seat: seat.id, title: seat.title, optional: !!seat.optional, family: !!seat.family, vacant: false, personId: pid, name: q.name, age: q.age ?? null, manner: q.apparentAttitude || "",
      since, tenure: tenureWord(monthsBetween(since, today)), reliability: reliabilityLine(c.perceived[pid], q), facts: facts(q),
      oath: c.oaths[pid] || "", rewarded: c.rewards[pid] || 0, champion: c.champion?.personId === pid, pending: pending(pid), saint: isSaint(q),
    };
  });
  const champ = c.champion && state.people[c.champion.personId] ? (() => { const q = state.people[c.champion.personId]; return { personId: q.id, name: q.name, since: c.champion.since, blade: bladeWord(q.blade), style: S(q.bladeStyle, 60), status: q.status || "alive" }; })() : null;
  return {
    seats, household: household(state), champion: champ,
    marriages: A(c.marriages).map((m) => ({ ...m })), events: A(c.events).slice(-10).reverse().map((e) => ({ month: e.month, t: e.t, kind: e.kind, title: e.title, text: e.text })),
    business: A(c.actions).filter((a) => A(L.orders).some((o) => o.id === a.orderId)).map((a) => ({ id: a.id, type: a.type, text: actionText(a, state, extra), marks: a.marks || 0, orderId: a.orderId })),
    duels: A(c.duels).filter((d) => d.status === "pending" || d.status === "fighting").map((d) => ({ id: d.id, sceneId: d.sceneId, by: d.by, against: d.against, toward: d.toward, terms: { ...d.terms }, fighter: d.fighter, status: d.status })),
    done: A(c.done).slice(-6).reverse(), saint: leaderIsSaint(state),
  };
}

// ---------------- actions ----------------
/** The order line a court action becomes (what the leader reads in the Orders list and the storyteller resolves). */
export function actionText(a, state, extra = []) {
  const L = state.leader; const seat = seatById(L, a.seat || (a.type === "dismiss" ? seatOf(L, a.personId) : ""), extra); const st = seat ? seat.title : "the council";
  switch (a.type) {
    case "appoint": return `Court: appoint ${a.name} as ${st}.`;
    case "dismiss": return seat ? `Court: dismiss ${a.name} from the ${st} seat.` : `Court: dismiss ${a.name} from the council.`;
    case "reward": return `Court: reward ${a.name} with ${fmt(a.marks)} marks from the treasury.`;
    case "oath": return `Court: ${a.name} to swear an oath of loyalty to you before witnesses.`;
    case "investigate": return `Court: ${a.depth === "thorough" ? "a thorough investigation" : "a quiet inquiry"} into ${a.name}'s dealings (${fmt(a.marks)} marks).`;
    case "marriage": return `Court: arrange a marriage between ${a.a?.personId === "player" ? "yourself" : a.a?.name || "your house"} and ${a.b?.name || "?"}${a.b?.house ? ` of ${a.b.house}` : ""}.`;
    case "champion": return `Court: name ${a.name} your champion.`;
    default: return "Court business.";
  }
}
/** Problems with a court action before it is queued (for the UI). */
export function actionProblems(a, state, { treasury = 0 } = {}) {
  const L = state.leader, c = L.court || makeCourt();
  if (!ACTION_TYPES.includes(a.type)) return ["Unknown court business."];
  const p = [];
  if (A(c.actions).length >= COURT_LIMITS.actions) p.push("That's enough court business for one month.");
  const q = a.personId && a.personId !== "player" ? state.people[a.personId] : null;
  if (["appoint", "dismiss", "reward", "oath", "investigate", "champion"].includes(a.type) && !q) p.push("Choose someone.");
  if (q && (q.status === "dead" || q.status === "gone")) p.push(`${q.name} is beyond your reach.`);
  if (a.type === "appoint" && !a.seat) p.push("Choose a seat.");
  if (a.type === "appoint" && q && Object.values(L.council || {}).includes(q.id)) p.push(`${q.name} already sits on your council.`);
  if (a.type === "dismiss" && q && !seatOf(L, q.id)) p.push(`${q.name} holds no seat.`);
  if (["reward", "investigate"].includes(a.type)) {
    const spent = A(c.actions).filter((x) => x.marks).reduce((s, x) => s + x.marks, 0);
    if (!(a.marks > 0)) p.push("Choose an amount.");
    else if (a.marks + spent > Math.max(0, treasury)) p.push(`The treasury can't cover ${fmt(a.marks)} more marks this month.`);
  }
  if (a.type === "champion" && leaderIsSaint(state)) p.push("Saints refuse duels, and keep no champions.");
  if (a.type === "champion" && q && isSaint(q)) p.push(`${q.name} is a Saint and will not fight.`);
  if (a.type === "marriage" && (!a.a || !a.b || !S(a.b.name))) p.push("Choose who marries whom.");
  if (a.type === "marriage" && a.a && a.b && a.a.personId && a.a.personId === a.b.personId) p.push("Choose two different people.");
  const dup = A(c.actions).find((x) => x.type === a.type && x.personId === a.personId && (a.type !== "appoint" || x.seat === a.seat) && a.type !== "marriage");
  if (dup) p.push("That is already on this month's business.");
  return p;
}

// ---------------- hidden numbers ----------------
const attitudeFor = (c) => (c.loyalty >= 70 ? "loyal" : c.loyalty >= 45 ? "dutiful, for now" : c.ambition >= 60 ? "contemptuous, ambitious" : "resentful");
/** Hidden court numbers for a new appointee or candidate. fresh: just raised up (grateful). */
export function rollCourtNumbers(rand, q = {}, { fresh = true } = {}) {
  const sk = O(q.skills);
  const best = Math.max(N(sk.Stewardship, 8), N(sk.Learning, 8), N(sk.Intrigue, 8), N(sk.Martial, 8), N(sk.Diplomacy, 8));
  return {
    competence: clamp(Math.round(best / 2.2 + rand() * 3), 1, 10),
    loyalty: clamp(Math.round((fresh ? 50 : 35) + rand() * 30)),
    ambition: clamp(Math.round(15 + rand() * 70)),
  };
}
export const MANNER = (rand) => MANNERS[Math.floor(rand() * MANNERS.length)];

// ---------------- the resolver's view (HIDDEN: for the storyteller only) ----------------
/** One line per member: how their hidden loyalty, competence, agenda and plots bend their reports. */
export function biasLine(member, c, state) {
  const { seat, title, person: q } = member; const k = O(q.court);
  const comp = N(k.competence, 5), loy = N(k.loyalty, 50), amb = N(k.ambition, 40);
  const bits = [];
  bits.push(comp <= 3 ? "muddles figures (off by 15-30%) and misses threats" : comp <= 5 ? "rounds figures loosely (off by up to 15%)" : comp >= 8 ? "precise with figures" : "mostly accurate");
  if (loy < 35) bits.push("shades the truth in their own favour: leaves out bad news that touches them or their secret");
  else if (loy < 50 && amb >= 60) bits.push("flatters the leader while keeping the useful details back");
  else if (loy < 50 && comp <= 5) bits.push("frightened: rounds good news up, hides shortfalls");
  else if (loy >= 70) bits.push("loyal: tells hard truths plainly");
  const sub = c.hidden.suborned[q.id];
  if (sub) bits.push(`secretly serves "${sub}": plays down its moves and steers the leader toward its interests`);
  for (const p of c.hidden.plots.filter((x) => x.personId === q.id && !x.exposed)) {
    bits.push({ conspire: "hides that they are sounding out who would follow them if the leader fell", embezzle: "inflates the treasury figure to cover what they skim", leak: "is passing council business out; reports stay vague about who knows what", defect: "is negotiating to change sides; reports grow thin" }[p.kind] + ` (plot ${p.clock}/${p.max})`);
  }
  if (c.oaths[q.id]) bits.push(`swore an oath to the leader on ${c.oaths[q.id]}`);
  return `- ${q.name} (seat ${seat}, ${title}): ${bits.join("; ")}. Agenda: ${q.agenda || "?"}.`;
}
export const COURT_FORMAT = `"court": {"actions": [{"id": "court action id", "result": "one short in-world line the leader hears", "found": "investigations only: secret|plot|discrepancy|nothing"}],
  "members": [{"seat": "seat id", "loyalty": 0, "ambition": 0, "why": "hidden note"}],
  "bent": [{"seat": "seat id", "about": "what a report bent or left out", "reported": "what they said", "true": "what was so", "omitted": false}],
  "betrayals": [{"seat": "seat id", "kind": "leak|embezzle|defect|conspire", "text": "how it surfaced, as the leader hears it (only if it surfaced)"}],
  "challenges": [{"by": "exact name of someone in the court or colony", "to": "first blood|yield|death", "stakes": "what is at stake", "champions": true, "why": "short"}],
  "suborned": [{"seat": "seat id", "by": "power id"}],
  "duels": [{"id": "duel id", "outcome": "won|lost|drawn|declined", "dead": ["names killed, if the terms were to the death"]}]}`;
/**
 * The court's hidden prompt section for the combined monthly call, and one order-context line per court
 * action (with the hidden facts the resolver needs and the rules' pre-rolled findings).
 * Returns {section, contexts: [text], rolls: {actionId: finding}}.
 */
export function courtPrompt(state, orders, { rand = Math.random, extra = [] } = {}) {
  const L = state.leader, c = L.court || makeCourt();
  const members = councilList(state, extra);
  const lines = members.map((m) => biasLine(m, c, state));
  const vac = allSeats(L, extra).filter((s) => !L.council?.[s.id] && !s.optional).map((s) => s.title);
  const champ = c.champion && state.people[c.champion.personId];
  const duels = A(c.duels).filter((d) => d.status !== "declined" && d.month >= monthBack(L.month, 1));
  const section = `HOW EACH MEMBER BENDS THEIR REPORT (hidden: write next month's reports this way; never name these traits)
${lines.join("\n")}
${vac.length ? `Vacant seats: ${vac.join(", ")} (nobody reports for them).\n` : ""}${champ ? `The leader's champion: ${champ.name} (blade ${N(champ.blade)}/20, ${champ.bladeStyle || "short sword"}).\n` : ""}${A(c.marriages).length ? `Marriages arranged: ${c.marriages.slice(-4).map((m) => `${m.a.name} and ${m.b.name}${m.b.house ? " of " + m.b.house : ""} (${m.month})`).join("; ")}.\n` : ""}${duels.length ? `Duels: ${duels.map((d) => `[${d.id}] ${d.by} vs ${d.against}, to ${d.terms.to}, stakes: ${d.terms.stakes || "honour"}; ${d.status}${d.outcome ? ": " + S(d.outcome, 240) : ""}`).join("; ")}.\n` : ""}
COURT RULES
- Loyalty and ambition move with how the leader treats people: rewards, oaths, dismissals of peers, legitimacy, fear. Report changes in "court.members" (each at most ±10).
- When a report bends a figure or leaves something out, record it in "court.bent" (this is how an investigation can later expose it). Report items that quote a number should carry "figure" {stat, reported}.
- A disloyal, ambitious member may plot, leak, skim or defect; let it show only as faint signs until it surfaces. Other powers may try to buy a member ("court.suborned"). Betrayals that surface go in "court.betrayals".
- A challenge to a duel is declared before witnesses with terms (to first blood, to yield, to the death; stakes; champions allowed or not). Saints refuse duels. Put new challenges in "court.challenges".
- Add to your reply (omit if nothing happened): ${COURT_FORMAT}`;
  const contexts = [], rolls = {};
  const idx = new Map(orders.map((o, i) => [o.id, i + 1]));
  for (const a of A(c.actions)) {
    const n = idx.get(a.orderId); if (!n) continue;
    const q = state.people[a.personId];
    let line = `court action [${a.id}] ${a.type} (order ${n}): `;
    if (a.type === "investigate" && q) {
      const r = investigationRoll(state, a, { rand, extra });
      rolls[a.id] = r.found;
      line += `investigator: ${r.investigator || "outside auditors"}. What is really there about ${q.name}: ${r.facts.join("; ") || "nothing of note"}. The rules' finding: ${r.found.toUpperCase()}${r.found !== "nothing" ? ` (${S(r.text, 200)})` : ""}. Write court.actions[{id, result, found}]; return found "nothing" only if the story gives a strong reason (the investigator was bought, the trail went cold).`;
    } else if (q) {
      const k = O(q.court);
      line += `${q.name}${q.court ? ` (HIDDEN: competence ${N(k.competence, 5)}, loyalty ${N(k.loyalty, 50)}, ambition ${N(k.ambition, 40)}; really ${q.trueAttitude || "?"}; secret: ${q.secrets || "none"})` : ""}. ${a.type === "reward" ? `Paid ${fmt(a.marks)} marks if done.` : a.type === "appoint" ? "If they refuse or someone blocks it, fail the order." : ""}`;
    } else if (a.type === "marriage") {
      line += `between ${a.a?.name || "?"} and ${a.b?.name || "?"}${a.b?.house ? " of " + a.b.house : ""}: the other house must agree; it binds the houses.`;
    }
    contexts.push(line.slice(0, 600));
  }
  return { section: section.slice(0, 6000), contexts, rolls };
}
const monthBack = (m, n) => { let [y, mo] = String(m).split("-").map(Number); mo -= n; while (mo < 1) { mo += 12; y -= 1; } return `${y}-${String(mo).padStart(2, "0")}`; };

// ---------------- investigations ----------------
const TRIVIAL_SECRET = /nothing worse than pride/i;
export function discrepancies(state, personId) {
  const q = state.people[personId]; if (!q) return [];
  return A(state.leader.truth).filter((t) => t.by === q.name && t.figure && Number.isFinite(+t.figure.true) && t.figure.true !== null && Math.abs(N(t.figure.reported) - N(t.figure.true)) > Math.max(1, Math.abs(N(t.figure.true)) * 0.1))
    .map((t) => ({ month: t.month, about: t.figure.stat || t.about, reported: N(t.figure.reported), true: N(t.figure.true) }))
    .concat(A(state.leader.truth).filter((t) => t.by === q.name && t.bent).map((t) => ({ month: t.month, about: t.about, reported: t.bent.reported, true: t.bent.true, omitted: !!t.bent.omitted })));
}
/** The investigator: the spymaster, else the security chief, else outside auditors (never the target). */
export function investigatorFor(state, targetId) {
  const L = state.leader;
  for (const sid of ["spymaster", "security"]) { const id = L.council?.[sid]; if (id && id !== targetId && state.people[id]) return state.people[id]; }
  return null;
}
const PLOT_TEXT = { conspire: (q) => `has been sounding out the garrison and the council about who would follow ${pron(q).obj} if you fell`, embezzle: () => "has been skimming the store accounts", leak: (q, pw) => `has been passing council business to ${pw || "another power"}`, defect: (q, pw) => `is in secret talks to go over to ${pw || "another power"}` };
/** Pre-roll an investigation: what is there, and what the rules say is found. */
export function investigationRoll(state, a, { rand = Math.random, powerName = (id) => id } = {}) {
  const L = state.leader, c = L.court || makeCourt(), q = state.people[a.personId];
  const inv = investigatorFor(state, a.personId);
  const plot = A(c.hidden.plots).find((p) => p.personId === q.id && !p.exposed);
  const secret = q.secrets && !TRIVIAL_SECRET.test(q.secrets) && !q.secretRevealed ? q.secrets : "";
  const disc = discrepancies(state, q.id).filter((d) => !A(c.checked).includes(`inv|${q.id}|${d.month}|${d.about}`));
  const facts = [plot ? `a plot (${plot.kind}${plot.power ? " for " + plot.power : ""}, ${plot.clock}/${plot.max})` : "", secret ? `secret: ${secret}` : "", disc.length ? `${disc.length} bent figure(s): ${disc.slice(0, 2).map((d) => `${d.about} said ${d.reported}, really ${d.true}`).join("; ")}` : "", c.hidden.suborned[q.id] ? `bought by ${c.hidden.suborned[q.id]}` : ""].filter(Boolean);
  const intrigue = N(state.player?.skills?.Intrigue, 8);
  let chance = 0.3 + intrigue * 0.015 + (a.marks >= 3000 ? 0.25 : 0.05);
  if (inv) { const il = N(inv.court?.loyalty, 50); chance += il >= 60 ? 0.1 : il < 40 ? -0.25 : 0; if (c.hidden.suborned[inv.id] && c.hidden.suborned[inv.id] === c.hidden.suborned[q.id]) chance = 0.02; if (A(c.hidden.plots).some((p) => p.personId === inv.id && !p.exposed)) chance -= 0.2; }
  chance = clamp(chance, 0.02, 0.95);
  const hit = rand() < chance;
  let found = "nothing", text = "";
  if (hit && plot) { found = "plot"; text = `${q.name} ${PLOT_TEXT[plot.kind](q, powerName(plot.power))}`; }
  else if (hit && secret) { found = "secret"; text = `${q.name} ${secret}`; }
  else if (hit && disc.length) { const d = disc[0]; found = "discrepancy"; text = `${q.name}'s figure for ${d.about} was wrong: ${d.omitted ? "it was left out" : `${fmtFig(d.reported)} reported, ${fmtFig(d.true)} in truth`}`; }
  return { found, text, chance, investigator: inv ? inv.name : "", facts, plot, secret, disc };
}
const fmtFig = (v) => (typeof v === "number" ? fmt(Math.round(v * 10) / 10) : S(v, 60));

// ---------------- the model's court reply ----------------
const clampD = (v, m = 10) => clamp(Math.round(N(v)), -m, m);
/** A bounded, clean copy of the reply's optional "court" field. */
export function normalizeCourt(raw, state, extra = []) {
  const x = O(raw);
  const seats = new Set(councilList(state, extra).map((c) => c.seat));
  const clean = (t, n = 300) => { const s = S(t, n); return HIDDEN_WORDS.test(s) && /\d/.test(s) ? "" : s; };
  return {
    actions: A(x.actions).map(O).filter((a) => S(a.id, 40)).slice(0, 16).map((a) => ({ id: S(a.id, 40), result: clean(a.result), found: ["secret", "plot", "discrepancy", "nothing"].includes(a.found) ? a.found : "" })),
    members: A(x.members).map(O).filter((m) => seats.has(S(m.seat, 30))).slice(0, 10).map((m) => ({ seat: S(m.seat, 30), loyalty: clampD(m.loyalty), ambition: clampD(m.ambition) })),
    bent: A(x.bent).map(O).filter((b) => seats.has(S(b.seat, 30)) && S(b.about)).slice(0, 8).map((b) => ({ seat: S(b.seat, 30), about: S(b.about, 80), reported: S(b.reported, 80), true: S(b.true, 80), omitted: b.omitted === true })),
    betrayals: A(x.betrayals).map(O).filter((b) => seats.has(S(b.seat, 30)) && PLOT_KINDS.includes(b.kind)).slice(0, 3).map((b) => ({ seat: S(b.seat, 30), kind: b.kind, text: clean(b.text, 500) })),
    challenges: A(x.challenges).map(O).filter((c) => S(c.by)).slice(0, 2).map((c) => ({ by: S(c.by, 80), to: DUEL_TERMS.includes(c.to) ? c.to : "first blood", stakes: S(c.stakes, 200), champions: c.champions !== false, why: clean(c.why, 300) })),
    suborned: A(x.suborned).map(O).filter((s) => seats.has(S(s.seat, 30)) && S(s.by)).slice(0, 3).map((s) => ({ seat: S(s.seat, 30), by: S(s.by, 40) })),
    duels: A(x.duels).map(O).filter((d) => S(d.id, 40)).slice(0, 4).map((d) => ({ id: S(d.id, 40), outcome: ["won", "lost", "drawn", "declined"].includes(d.outcome) ? d.outcome : "", dead: A(d.dead).map((n) => S(n, 80)).filter(Boolean).slice(0, 2) })),
  };
}

// ---------------- applying a month ----------------
const ev = (c, e, uidFn) => { c.events.push({ id: uidFn("ce"), brief: false, personId: "", ...e }); if (c.events.length > COURT_LIMITS.events) c.events.splice(0, c.events.length - COURT_LIMITS.events); return e; };
const fact = (q, t) => { if (!q) return; q.knownFacts = A(q.knownFacts); if (!q.knownFacts.includes(t)) q.knownFacts.push(t); if (q.knownFacts.length > 20) q.knownFacts.splice(0, q.knownFacts.length - 20); };
const setAttitude = (q) => { if (q?.court) q.trueAttitude = attitudeFor(q.court); };
const bump = (q, k, d) => { if (!q) return; q.court = q.court || { competence: 5, loyalty: 50, ambition: 40 }; q.court[k] = clamp(Math.round(N(q.court[k], 50) + d)); setAttitude(q); };
/** Vacate a seat (mutates). */
export function vacate(state, seatId) {
  const L = state.leader, pid = L.council?.[seatId]; if (!pid) return null;
  delete L.council[seatId];
  const q = state.people[pid]; const c = ensureCourt(L);
  if (q) { const seat = seatById(L, seatId) || { title: seatId, short: seatId }; delete q.seat; q.relation = `former council: ${seat.short || seat.title}`; if (q.ring === "circle") q.ring = "colony"; }
  delete c.tenure[pid];
  return q;
}
/** Seat someone (mutates). The previous holder is unseated. */
export function seat(state, seatId, personId, { rand = Math.random, today } = {}) {
  const L = state.leader, c = ensureCourt(L), q = state.people[personId]; if (!q) return null;
  const s = seatById(L, seatId) || { id: seatId, title: seatId, short: seatId };
  const prev = L.council?.[seatId] && L.council[seatId] !== personId ? vacate(state, seatId) : null;
  const old = seatOf(L, personId); if (old) vacate(state, old);
  L.council[seatId] = personId;
  q.seat = seatId; q.ring = "circle"; q.relation = s.family ? seatId : `council: ${s.short || s.title}`; q.role = s.title; q.location = L.colony;
  if (!q.court) q.court = rollCourtNumbers(rand, q, { fresh: true });
  else bump(q, "loyalty", 8);
  if (!q.apparentAttitude) q.apparentAttitude = MANNER(rand);
  if (!q.trueAttitude) setAttitude(q);
  if (!q.agenda) q.agenda = "make the most of the seat";
  if (!q.secrets) q.secrets = "nothing worse than pride";
  q.met = true;
  c.tenure[personId] = today; c.candidates = c.candidates.filter((x) => x !== personId);
  fact(q, `Sits on your council as ${s.title}.`);
  return { person: q, prev };
}

/**
 * Apply the court's business by each order's outcome, then the model's court reply. Mutates state.
 * outcomes: L1 result.outcomes [{id, status, reason}]; reply: normalizeCourt(); rolls: from courtPrompt.
 * Returns {intel: [...], journal: [...], spent}.
 */
export function resolveActions(state, outcomes, reply, { rolls = {}, rand = Math.random, uid, month, today, powerName = (id) => id, carried = [] } = {}) {
  const L = state.leader, c = ensureCourt(L), col = state.world?.colonies?.[L.colony];
  const intel = [], journal = [], keep = [];
  let spent = 0;
  const byId = new Map(A(outcomes).map((o) => [o.id, o]));
  const said = new Map(A(reply?.actions).map((a) => [a.id, a]));
  const pay = (marks) => { if (!col?.economy || !marks) return 0; const ec = col.economy; const m = Math.round(marks); ec.treasury = Math.round(N(ec.treasury) - m); if (ec.treasury < 0) { ec.debt = Math.round(N(ec.debt) - ec.treasury); ec.treasury = 0; } spent += m; return m; };
  for (const a of A(c.actions)) {
    const o = byId.get(a.orderId);
    if (!o) continue; // the order was removed: the business lapses
    if (o.status === "ongoing") { const nx = carried.find((x) => x.text === o.text); if (nx) keep.push({ ...a, orderId: nx.id }); continue; }
    const ok = o.status === "done" || o.status === "partial";
    const q = state.people[a.personId];
    const m = said.get(a.id) || {};
    let line = m.result || o.reason || "";
    if (ok) {
      if (a.type === "appoint" && q) {
        const r = seat(state, a.seat, q.id, { rand, today });
        const s = seatById(L, a.seat);
        if (r?.prev) bump(r.prev, "loyalty", -15);
        ev(c, { month, t: today, kind: "appointment", personId: q.id, title: `${q.name} takes the ${s ? s.title : a.seat} seat`, text: line || `${q.name} now sits on your council as ${s ? s.title : a.seat}.` }, uid);
        journal.push(`Appointed ${q.name} as ${s ? s.title : a.seat}.`);
      } else if (a.type === "dismiss" && q) {
        const sid = seatOf(L, q.id); const s = seatById(L, sid);
        vacate(state, sid); bump(q, "loyalty", -20); bump(q, "ambition", 10);
        if (c.champion?.personId === q.id) c.champion = null;
        for (const p of c.hidden.plots) if (p.personId === q.id && !p.exposed && c.hidden.suborned[q.id]) { p.kind = "defect"; p.max = Math.max(p.clock + 1, 2); }
        for (const x of councilList(state)) bump(x.person, "loyalty", N(x.person.court?.loyalty, 50) >= 60 ? 1 : -2); // the others take note
        fact(q, `You dismissed ${pron(q).obj} from the ${s ? s.title : "council"} seat (${D(today)}).`);
        ev(c, { month, t: today, kind: "dismissal", personId: q.id, title: `${q.name} dismissed`, text: line || `${q.name} no longer sits on your council.` }, uid);
        journal.push(`Dismissed ${q.name} from the council.`);
      } else if (a.type === "reward" && q) {
        const paid = pay(a.marks);
        const amb = N(q.court?.ambition, 40);
        let gain = Math.min(12, Math.round(paid / (amb > 60 ? 650 : 380)));
        if (c.hidden.suborned[q.id]) gain = Math.round(gain / 2);
        if (o.status === "partial") gain = Math.round(gain / 2);
        bump(q, "loyalty", gain); if (paid >= 2000) bump(q, "ambition", -2);
        c.rewards[q.id] = (c.rewards[q.id] || 0) + paid;
        fact(q, `You rewarded ${pron(q).obj} with ${fmt(paid)} marks (${D(today)}).`);
        line = line || `${q.name} took the ${fmt(paid)} marks with thanks.`;
        journal.push(`Rewarded ${q.name} with ${fmt(paid)} marks.`);
      } else if (a.type === "oath" && q) {
        c.oaths[q.id] = today;
        const loy = N(q.court?.loyalty, 50), amb = N(q.court?.ambition, 40);
        bump(q, "loyalty", loy >= 45 ? 5 : amb > 65 ? -3 : 1);
        for (const p of c.hidden.plots) if (p.personId === q.id && !p.exposed) p.clock = Math.max(0, p.clock - 1); // an oath before witnesses binds, for a while
        fact(q, `Swore an oath of loyalty to you before witnesses (${D(today)}).`);
        line = line || `${q.name} swore before witnesses.`;
        journal.push(`${q.name} swore an oath of loyalty.`);
      } else if (a.type === "investigate" && q) {
        const paid = pay(a.marks);
        const r = investigationRoll(state, a, { rand: () => 0, powerName }); // what is there, in the best case
        const want = m.found || rolls[a.id] || "nothing";
        const inv = investigatorFor(state, q.id);
        const by = inv ? inv.name : "outside auditors";
        let found = "nothing", text = "";
        if (want === "plot" && r.plot) { found = "plot"; text = `${q.name} ${PLOT_TEXT[r.plot.kind](q, powerName(r.plot.power))}`; r.plot.exposed = true; bump(q, "loyalty", -10); }
        else if (want === "secret" && r.secret) { found = "secret"; text = `${q.name} ${r.secret}`; q.secretRevealed = true; bump(q, "loyalty", -8); }
        else if (want === "discrepancy" && r.disc.length) { const d = r.disc[0]; found = "discrepancy"; text = `${q.name}'s figure for ${d.about} was wrong: ${d.omitted ? "it was left out" : `${fmtFig(d.reported)} reported, ${fmtFig(d.true)} in truth`}`; c.checked.push(`inv|${q.id}|${d.month}|${d.about}`); const p = c.perceived[q.id] = c.perceived[q.id] || { matched: 0, wrong: 0 }; p.wrong += 1; }
        else if (want !== "nothing") { found = "nothing"; } // the model asked for something that isn't there
        if (found === "nothing") { if (N(q.court?.loyalty, 50) >= 55 && (!q.secrets || TRIVIAL_SECRET.test(q.secrets))) bump(q, "loyalty", -4); text = `${by === "outside auditors" ? "The auditors" : by} found nothing against ${q.name}.`; }
        const shown = found === "nothing" ? text : `Investigation (${by}): ${text}.`;
        fact(q, found === "nothing" ? `An inquiry into ${pron(q).pos} dealings found nothing (${D(today)}).` : `Revealed by investigation: ${text} (${D(today)}).`);
        ev(c, { month, t: today, kind: found === "nothing" ? "inquiry" : "revelation", personId: q.id, title: found === "nothing" ? `Inquiry into ${q.name}` : `What the inquiry found about ${q.name}`, text: shown, brief: found !== "nothing" }, uid);
        if (found !== "nothing") intel.push({ about: q.name, kind: "person", text: shown.slice(0, 400), source: "report", reliability: 0.8, asOf: today, where: L.colony, by: inv ? inv.name : "" });
        journal.push(found === "nothing" ? `The inquiry into ${q.name} found nothing.` : `Investigation: ${text}.`);
        line = line ? `${line} ${shown}` : shown;
        a.found = found;
      } else if (a.type === "marriage") {
        const mar = { id: uid("m"), a: { ...a.a }, b: { ...a.b }, month, status: "arranged" };
        c.marriages.push(mar); if (c.marriages.length > COURT_LIMITS.marriages) c.marriages.shift();
        const pa = a.a?.personId && a.a.personId !== "player" ? state.people[a.a.personId] : null, pb = a.b?.personId ? state.people[a.b.personId] : null;
        const who = `${a.a?.personId === "player" ? "you" : a.a?.name} and ${a.b?.name}${a.b?.house ? " of " + a.b.house : ""}`;
        fact(pa, `Betrothed to ${a.b?.name}${a.b?.house ? " of " + a.b.house : ""} by your arrangement (${D(today)}).`);
        fact(pb, `Betrothed to ${a.a?.personId === "player" ? "you" : a.a?.name} by your arrangement (${D(today)}).`);
        ev(c, { month, t: today, kind: "marriage", title: "A marriage arranged", text: line || `A marriage is arranged between ${who}.` }, uid);
        journal.push(`Arranged a marriage between ${who}.`);
      } else if (a.type === "champion" && q) {
        c.champion = { personId: q.id, name: q.name, since: today };
        q.met = true; if (!q.court) q.court = rollCourtNumbers(rand, q, { fresh: true });
        fact(q, `Your named champion since ${D(today)}.`);
        ev(c, { month, t: today, kind: "champion", personId: q.id, title: `${q.name} named your champion`, text: line || `${q.name} will fight in your name.` }, uid);
        journal.push(`Named ${q.name} as champion.`);
      }
    } else if (a.type === "investigate") {
      // a failed investigation still costs some effort, and may be noticed
      pay(Math.round(a.marks / 2));
      if (q && rand() < 0.5) bump(q, "loyalty", -3);
    }
    c.done.push({ id: a.id, type: a.type, month, status: o.status, line: S(`${actionText(a, state)} ${line ? "— " + line : ""}`, 400) });
  }
  if (c.done.length > COURT_LIMITS.done) c.done.splice(0, c.done.length - COURT_LIMITS.done);
  c.actions = keep;
  return { intel, journal, spent };
}

/** The model's hidden court changes: members' numbers, bent figures (truth), subornations. Mutates. */
export function applyCourtReply(state, reply, { month, extra = [] } = {}) {
  const L = state.leader, c = ensureCourt(L);
  const bySeat = new Map(councilList(state, extra).map((m) => [m.seat, m.person]));
  for (const m of A(reply?.members)) { const q = bySeat.get(m.seat); if (!q) continue; bump(q, "loyalty", m.loyalty); bump(q, "ambition", m.ambition); }
  for (const s of A(reply?.suborned)) { const q = bySeat.get(s.seat); if (q && state.world?.powers?.[s.by] && s.by !== L.power) c.hidden.suborned[q.id] = s.by; }
  for (const b of A(reply?.bent)) { const q = bySeat.get(b.seat); if (!q) continue; L.truth.push({ month, by: q.name, about: b.about, apparent: 0.7, reliability: 0.4, bent: { reported: b.reported, true: b.true, omitted: b.omitted } }); }
  if (L.truth.length > 60) L.truth.splice(0, L.truth.length - 60);
}

// ---------------- the court's own month (rules) ----------------
function rivalPowers(state) {
  const L = state.leader, info = COLONIES[L.colony] || {};
  const own = new Set([L.power, ...(info.forces || []), L.backer?.id]);
  return Object.entries(state.world?.powers || {}).filter(([id, p]) => !own.has(id) && !/earth/i.test(String(p.kind || ""))).map(([id]) => id);
}
/**
 * One month of hidden court life after the resolution: loyalty and ambition drift, rival powers buy
 * members, plots start and tick, ripe plots betray. Mutates state. Returns
 * {betrayals: [{kind, personId, name, seat, power}], notes: [hidden strings]} (callers surface betrayals).
 */
export function driftMonth(state, { rand = Math.random, extra = [], month } = {}) {
  const L = state.leader, c = ensureCourt(L);
  const legit = legitOverall(L.legitimacy), danger = legitDanger(L.legitimacy);
  const notes = [], betrayals = [];
  const rivals = rivalPowers(state);
  for (const { seat: sid, person: q } of councilList(state, extra)) {
    if (!q.court) q.court = rollCourtNumbers(rand, q, { fresh: false });
    const k = q.court;
    let d = Math.round((rand() - 0.5) * 4);
    if (legit < 40) d -= k.ambition > 60 ? 3 : 1; else if (legit >= 65) d += 1;
    if (c.hidden.suborned[q.id]) d -= 2;
    if (k.ambition > 70 && !c.rewards[q.id] && monthsBetween(c.tenure[q.id] || L.since, `${month}-01`) >= 4) d -= 1; // passed over
    k.loyalty = clamp(k.loyalty + d);
    k.ambition = clamp(k.ambition + (legit < 40 ? 2 : 0) + Math.round((rand() - 0.5) * 2));
    setAttitude(q);
    // rival powers buy the discontented
    if (!c.hidden.suborned[q.id] && k.loyalty < 45 && rivals.length && rand() < 0.1 + (45 - k.loyalty) / 220) {
      c.hidden.suborned[q.id] = rivals[Math.floor(rand() * rivals.length)]; k.loyalty = clamp(k.loyalty - 5); setAttitude(q);
      notes.push(`${q.name} was bought by ${c.hidden.suborned[q.id]}`);
    }
    // plots begin
    const plot = c.hidden.plots.find((p) => p.personId === q.id && !p.exposed);
    if (!plot && k.loyalty < 35 && k.ambition >= 55 && rand() < 0.35 && c.hidden.plots.length < COURT_LIMITS.plots) {
      const sub = c.hidden.suborned[q.id];
      const kind = sub ? (k.loyalty < 20 ? "defect" : "leak") : sid === "treasury" || /skims|bribe/i.test(q.secrets || "") ? "embezzle" : "conspire";
      c.hidden.plots.push({ id: `pl-${q.id}-${month}`, personId: q.id, kind, clock: 0, max: PLOT_MAX[kind], power: sub || "", started: month, exposed: false });
      notes.push(`${q.name} began to ${kind}`);
    }
  }
  // plots tick; won-back members abandon them; ripe plots betray
  const seated = new Set(Object.values(L.council || {}));
  for (const p of c.hidden.plots.slice()) {
    const q = state.people[p.personId];
    if (!q || q.status === "dead" || p.exposed && p.kind !== "embezzle") continue;
    if (N(q.court?.loyalty, 50) >= 55) { c.hidden.plots = c.hidden.plots.filter((x) => x !== p); notes.push(`${q.name} gave up the plot`); continue; }
    if (!seated.has(q.id) && p.kind !== "defect" && p.kind !== "conspire") continue;
    if (c.oaths[q.id] && c.oaths[q.id] >= `${month}-01`) continue; // freshly sworn
    p.clock += danger ? 2 : 1;
    if (p.clock >= p.max) betrayals.push(betray(state, p, { rand }));
  }
  return { betrayals: betrayals.filter(Boolean), notes };
}
/** A ripe plot acts (mutates). Returns {kind, personId, name, seat, power, amount?, surfaced}. */
function betray(state, p, { rand }) {
  const L = state.leader, c = L.court, q = state.people[p.personId], sid = seatOf(L, q.id);
  const col = state.world?.colonies?.[L.colony];
  const out = { kind: p.kind, personId: q.id, name: q.name, seat: sid, power: p.power, surfaced: true };
  if (p.kind === "embezzle") {
    const tre = N(col?.economy?.treasury);
    const amount = Math.max(300, Math.round(tre * (0.03 + rand() * 0.05)));
    if (col?.economy) col.economy.treasury = Math.max(0, Math.round(tre - amount));
    L.truth.push({ month: L.month, by: q.name, about: "treasury marks", apparent: 0.7, reliability: 0.3, figure: { stat: "treasury marks", reported: Math.round(tre), true: Math.round(tre - amount) } });
    out.amount = amount; out.surfaced = p.exposed || rand() < 0.35;
    p.clock = p.max - 1; // it goes on, month after month
    if (out.surfaced) { p.exposed = true; bump(q, "loyalty", -10); c.hidden.plots = c.hidden.plots.filter((x) => x !== p); }
  } else if (p.kind === "leak") {
    out.surfaced = rand() < 0.6; p.clock = 0;
  } else if (p.kind === "defect") {
    if (sid) vacate(state, sid);
    q.relation = "fled your council"; q.ring = "mars"; q.apparentAttitude = "hostile"; q.location = state.world?.powers?.[p.power]?.seat || q.location;
    if (c.champion?.personId === q.id) c.champion = null;
    c.hidden.plots = c.hidden.plots.filter((x) => x !== p);
  } else if (p.kind === "conspire") {
    q.apparentAttitude = "hostile"; bump(q, "loyalty", -30);
    c.hidden.plots = c.hidden.plots.filter((x) => x !== p);
  }
  return out;
}

/** The visible text of a betrayal that surfaced. powerName: id -> display name. */
export function betrayalText(b, { powerName = (id) => id, colony = "" } = {}) {
  const pw = b.power ? powerName(b.power) : "";
  switch (b.kind) {
    case "embezzle": return { title: "The store accounts don't add up", text: `${fmt(b.amount)} marks are missing from the treasury, and the trail runs through ${b.name}'s office.` };
    case "leak": return { title: "Someone on your council talks", text: `Word of your council's private business has reached ${pw || "another power"}. Someone at your table is talking.` };
    case "defect": return { title: `${b.name} has gone over`, text: `${b.name} left ${colony || "the colony"} in the night and turned up under ${pw || "another power"}'s protection. The seat is empty.` };
    case "conspire": return { title: `${b.name} challenges you`, text: `${b.name} rose in council before witnesses and challenged your right to lead.` };
    default: return { title: "Betrayal", text: `${b.name} has betrayed you.` };
  }
}

// ---------------- what the leader could see: figures against the dashboard ----------------
const STAT_PATHS = [[/treasur|marks|purse/i, (c) => c.economy?.treasury], [/debt/i, (c) => c.economy?.debt], [/air/i, (c) => c.stats?.airReserveDays], [/water/i, (c) => c.stats?.waterReserveDays],
  [/power/i, (c) => c.stats?.powerPct], [/food|greenhouse|grown/i, (c) => c.stats?.foodLocalPct], [/garrison|guards|men at arms/i, (c) => c.stats?.garrison], [/population|people|heads/i, (c) => c.stats?.population], [/deuterium|fuel|output/i, (c) => c.stats?.deuterium], [/stabil/i, (c) => c.stats?.stability]];
/** The true value of a dashboard stat named in a report figure, or null (not a number the leader can see). */
export function dashboardValue(stat, col) { for (const [re, f] of STAT_PATHS) if (re.test(String(stat || ""))) { const v = f(col || {}); return Number.isFinite(+v) ? +v : null; } return null; }
/**
 * Fill the true value of this month's report figures from the leader's own colony and compare them with
 * what was reported: the dashboard shows the truth, so a mismatch is something the leader could see.
 * Mutates (truth entries, court.perceived, court.checked). Returns [{name, personId, stat, reported, true, wrong}].
 */
export function checkFigures(state, month, { reportsOnly = false } = {}) {
  const L = state.leader, c = ensureCourt(L), col = state.world?.colonies?.[L.colony];
  const byName = new Map(councilList(state).map((m) => [m.person.name, m.person]));
  const out = [];
  for (const t of A(L.truth)) {
    if (t.month !== month || !t.figure || !t.by) continue;
    const key = `fig|${t.month}|${t.by}|${t.figure.stat}|${t.figure.reported}`;
    if (c.checked.includes(key)) continue;
    if (reportsOnly && t.figure.true != null && Number.isFinite(+t.figure.true)) continue; // reports are filled here; the rest are the rules' own records
    const tv = dashboardValue(t.figure.stat, col);
    if (tv == null) continue;
    if (t.figure.true == null || !Number.isFinite(+t.figure.true)) t.figure.true = tv;
    const q = byName.get(t.by); if (!q) continue;
    c.checked.push(key);
    const wrong = Math.abs(N(t.figure.reported) - N(t.figure.true)) > Math.max(1, Math.abs(N(t.figure.true)) * 0.1);
    const p = c.perceived[q.id] = c.perceived[q.id] || { matched: 0, wrong: 0 };
    if (wrong) p.wrong += 1; else p.matched += 1;
    out.push({ name: q.name, personId: q.id, stat: t.figure.stat, reported: N(t.figure.reported), true: N(t.figure.true), wrong });
  }
  if (c.checked.length > COURT_LIMITS.checked) c.checked.splice(0, c.checked.length - COURT_LIMITS.checked);
  return out;
}

// ---------------- duels ----------------
/** A duel challenge (mutates): a scene offered now, unless a Saint is involved (then declined). Returns the duel. */
export function challenge(state, { by, byId = "", against, againstId = "", toward = "leader", terms = {}, why = "" }, { uid, month, today }) {
  const L = state.leader, c = ensureCourt(L);
  const t = { to: DUEL_TERMS.includes(terms.to) ? terms.to : "first blood", stakes: S(terms.stakes, 200) || (toward === "leader" ? "the leader's honour" : "a grievance"), champions: terms.champions !== false };
  const d = { id: uid("du"), sceneId: "", by: S(by, 80), byId, against: S(against, 80), againstId, toward, terms: t, fighter: "", status: "pending", outcome: "", month };
  const saintSide = leaderIsSaint(state) || (byId && isSaint(state.people[byId])) || (againstId && isSaint(state.people[againstId]));
  if (saintSide) {
    d.status = "declined"; d.outcome = "Saints refuse duels.";
    ev(c, { month, t: today, kind: "duel", personId: byId, title: toward === "leader" ? `${d.by} challenged you` : `You challenged ${d.against}`, text: toward === "leader" ? `${d.by} challenged you before witnesses (${t.stakes}). As a Saint you declined; among the Saints it costs you nothing, though other powers sneer.` : `${d.against} is a Saint and refused the challenge.`, brief: toward === "leader" }, uid);
  } else {
    const sc = { id: uid("s"), month: L.month, title: toward === "leader" ? `${d.by} challenges you` : `Your challenge to ${d.against}`, kind: "duel",
      setup: `${toward === "leader" ? `${d.by} has challenged you before witnesses` : `You have challenged ${d.against} before witnesses`}: to ${t.to}, for ${t.stakes}; champions ${t.champions ? "allowed" : "not allowed"}.${why ? " " + S(why, 200) : ""} Custom binds everyone to the result.`.slice(0, 800),
      where: L.colony, who: [toward === "leader" ? d.by : d.against].filter(Boolean), status: "offered", outcome: "", fed: false };
    L.scenes.push(sc); if (L.scenes.length > 12) L.scenes.splice(0, L.scenes.length - 12);
    d.sceneId = sc.id;
    ev(c, { month, t: today, kind: "duel", personId: byId || againstId, title: sc.title, text: sc.setup, brief: toward === "leader" }, uid);
  }
  c.duels.push(d); if (c.duels.length > COURT_LIMITS.duels) c.duels.shift();
  return d;
}
/** Refuse a challenge (mutates): honour costs legitimacy unless the leader is a Saint. */
export function decline(state, duelId, { uid, month, today }) {
  const L = state.leader, c = ensureCourt(L), d = c.duels.find((x) => x.id === duelId); if (!d || d.status !== "pending") return null;
  d.status = "declined";
  const sc = L.scenes.find((x) => x.id === d.sceneId); if (sc && sc.status === "offered") sc.status = "set aside";
  const saint = leaderIsSaint(state);
  if (d.toward === "leader" && !saint) { L.legitimacy.people = clamp(L.legitimacy.people - 4); L.legitimacy.backer = clamp(L.legitimacy.backer - 2); }
  d.outcome = d.toward === "leader" ? (saint ? "Declined, as Saints do." : "You refused the challenge. Refusing is a kind of dishonour, and the corridors noticed.") : "You withdrew your challenge.";
  ev(c, { month, t: today, kind: "duel", personId: d.byId, title: d.toward === "leader" ? `You refused ${d.by}'s challenge` : `You withdrew your challenge to ${d.against}`, text: d.outcome }, uid);
  return d;
}
/** The storyteller's section for a duel scene: terms and who fights (champion's blade matters). */
export function duelSection(state, d) {
  const L = state.leader, c = L.court || makeCourt(), p = state.player;
  const champ = d.fighter === "champion" && c.champion ? state.people[c.champion.personId] : null;
  const foeId = d.toward === "leader" ? d.byId : d.againstId; const foe = foeId ? state.people[foeId] : null;
  const fighter = champ ? `the leader's champion ${champ.name} (blade ${N(champ.blade)}/20, ${champ.bladeStyle || "short sword"}) fights; ${p.name} watches and is bound by the result` : `${p.name} fights in person (blade ${N(p.blade)}/20, ${p.bladeStyle || "short sword"})`;
  const opp = foe ? `${foe.name} (blade ${N(foe.blade, 6)}/20, ${foe.bladeStyle || "short sword"}${d.terms.champions ? "; may send a champion" : ""})` : (d.toward === "leader" ? d.by : d.against);
  return `A formal duel declared before witnesses. Terms: to ${d.terms.to}; at stake: ${d.terms.stakes}; champions ${d.terms.champions ? "allowed" : "not allowed"}. ${fighter}. The other side: ${opp}. Blades only (a gun voids the duel and makes the offender an outcast); low gravity, wide stances, close quarters. Skill decides most fights, but not all. Play it blow by blow with the player's choices; end it by the terms.`;
}
