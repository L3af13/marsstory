// Leader mode L3: the realm's part of the monthly call (prompt sections, order context) and of its
// consequences (districts, roads, projects, treaties, envoys, letters, honour). Pure over a state draft.
import { POWERS } from "../../world/data.js";
import { distanceKm } from "../../world/geo.js";
import { addDays } from "../../world/schedule.js";
import { monthEnd } from "../state.js";
import { deliverLetters } from "../apply.js";
import { REGISTRIES, COSTS, FORCE_COST, TREATY_TYPES, STAGES } from "./data.js";
import { recOf, stageFor, validateChange, applyChange, applyWorldDistricts, roadCheck, centre, findDistrict, reachOf } from "./territory.js";
import { realmOrders, contextLine, checkOrder, termsOf, powerName, roadId } from "./orders.js";
import { trueAttitude, shiftAttitude, refreshReading, noteDealing, proposeTreaty, answerTreaty, breakTreaty, sendEarthLetter, lettersDue, markArrivals, cleanDiplomacy } from "./relations.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const DISTRICTS_FORMAT = `"districts": [{"district": "#id", "power": "id", "action": "survey|plan|claim|contest|hold|settle|win|withdraw", "registry": "accord|federation|", "secret": false, "justified": false}]`;
export const DIPLOMACY_FORMAT = `"diplomacy": [{"power": "id", "about": "treaty|renegotiate|envoy|gift|bribe|demand|threat|aid|quota", "answer": "accepted|countered|refused|noted|ignored", "treaty": "id", "letter": "id", "terms": "counter terms", "reason": "what the envoy hears (never hidden goals or numbers)", "text": "quota answer letter", "quotaChange": 0, "shift": 0}]`;
const DISTRICT_RULES = `survey and plan are secret; claim is filed at a registry (public); contest presses a claim; hold = an outpost on own claimed ground; settle after 6 months held; win = a claimant takes it (ruling, duel, buyout, force). Reach is checked (no teleporting), Earth powers never act on the ground, colony home ground and lawless ground take no claims. One change per district, most months 0-2; invalid ones are dropped.`;

/** Person mode: the world turn's territory section (hidden; the storyteller only). */
export function worldTerritorySection(world, idx) {
  const lines = Object.entries(O(world.districts)).map(([id, r]) => { const d = idx.byId.get(id); return d ? `- #${id} ${d.n} (${d.r}): ${r.lawless ? "lawless" : `holder ${r.holder || "none"}, ${r.stage || "unclaimed"}`}${A(r.claimants).length ? `; claimants ${r.claimants.join(", ")}` : ""}${r.camps ? "; rival prospectors' camps" : ""}${A(r.surveys).length ? `; surveyed by ${r.surveys.join(", ")}` : ""}${A(r.planned).length ? `; SECRET plans to claim: ${r.planned.join(", ")}` : ""}` : ""; }).filter(Boolean);
  return `Districts on record (the claims registries make holders and claims public; surveys and plans are secret):\n${lines.join("\n")}\nRoads: ${A(world.roads).map((r) => `${r.a}-${r.b} (${r.power})`).join("; ") || "none"}.\nOptionally add to your reply object: ${DISTRICTS_FORMAT}. ${DISTRICT_RULES}`;
}

/** Leader mode: the realm and relations sections of the combined call, and the order context lines. */
export function leaderSections(state, idx, orders) {
  const L = state.leader, W = state.world, own = L.power;
  const mine = [], near = [];
  const named = new Set(realmOrders(orders).map((x) => String(x.spec.district)));
  for (const [id, r] of Object.entries(O(W.districts))) {
    const d = idx.byId.get(id); if (!d) continue;
    const st = stageFor(r, own);
    if (!st && !named.has(id) && !r.contested && !r.lawless && reachOf(W, idx, own, d).firm > 1500) continue; // far ground stays out of the call
    const line = `#${id} ${d.n}: ${r.lawless ? "lawless" : `holder ${r.holder || "none"} ${r.stage || ""}`}${A(r.claimants).length ? `, claimants ${r.claimants.join(", ")}` : ""}${r.contested ? ", contested" : ""}${r.registry ? `, filed at ${r.registry}` : ""}${A(r.surveys).filter((p) => p !== own).length ? ` | HIDDEN surveyed by ${r.surveys.filter((p) => p !== own).join(", ")}` : ""}${A(r.planned).filter((p) => p !== own).length ? ` | HIDDEN plans: ${r.planned.filter((p) => p !== own).join(", ")}` : ""}`;
    (st ? mine : near).push(`- ${line}${st ? ` (the leader: ${st})` : ""}`);
  }
  const duels = A(L.realm?.duels).map((x) => { const d = idx.byId.get(String(x.district)); const sc = L.scenes.find((y) => y.id === x.sceneId); return `- #${x.district} ${d?.n}: champion duel against ${x.against} (${sc ? sc.status : "scene gone"}); settle it now: "win" for the victor in world.districts (power "${own}" may win this one).`; });
  const realm = `Registries: accord (Chryse), federation (Jezero, most trusted). The leader's ground:
${mine.join("\n") || "- none"}
Nearby ground:
${near.join("\n") || "- none"}
Roads: ${A(W.roads).map((r) => `${r.a}-${r.b} (${r.power})`).join("; ") || "none"}.${duels.length ? `\nPending champion duels:\n${duels.join("\n")}` : ""}
Other powers may act on districts: in "world" add ${DISTRICTS_FORMAT}: ${DISTRICT_RULES} Never for "${own}" (REALM ORDERs move its ground) except a duel's "win".`;
  // relations: only the powers that matter this month, with HIDDEN true attitudes
  const addressed = new Set(realmOrders(orders).map((x) => x.spec.power).filter(Boolean));
  const rel = O(L.relations);
  const show = POWERS.filter((p) => p.id !== own && rel[p.id] && (addressed.has(p.id) || p.id === L.backer.id || rel[p.id].envoy || rel[p.id].treaties.some((t) => t.status === "active" || t.status === "awaiting answer" || t.status === "countered")));
  const due = lettersDue(L, monthEnd(L.month));
  const relText = `True attitudes toward the leader (0-100). Never state them or a power's goals; answers follow from them.
${show.map((p) => { const r = rel[p.id]; return `- ${p.id}: true ${trueAttitude(W, p.id, own)}; the leader reads them as "${r.attitude.word}"${r.envoy ? `; envoy ${state.people?.[r.envoy]?.name || "?"}` : ""}${r.treaties.filter((t) => !["refused", "ended"].includes(t.status)).map((t) => `; treaty ${t.id} ${t.type} ${t.status}: ${S(t.terms, 90)}`).join("")}`; }).join("\n") || "- no dealings yet"}
${due.length ? `Letters on Earth, answered now (on news months old):\n${due.map((l) => `- letter ${l.id} to ${l.to}, sent ${l.sent}: ${S(l.text, 160)}`).join("\n")}\n` : ""}Answer every REALM ORDER addressed to a power, every proposal awaiting an answer and every letter here: in "world" add ${DIPLOMACY_FORMAT}; shift -6..6 moves the attitude. Treaties are accepted, countered or refused from the power's own goals. A ruler who broke faith is answered coldly.`;
  const context = realmOrders(orders).map((x) => contextLine(state, idx, x));
  return { realm, relations: relText, context };
}

/**
 * The realm's consequences after the month (mutates the state draft). actions: [{n, orderId, spec, text}]
 * captured before the call. r: the normalised reply (r.world.districts, r.world.diplomacy, r.outcomes, r.envoys).
 * Returns {notes: [visible lines], intel: [items], rejected: [visible lines]}.
 */
export function applyRealmMonth(st, idx, { actions, r, month, key, rand = Math.random }) {
  const L = st.leader, W = st.world, own = L.power;
  const col = W.colonies[L.colony];
  const date = monthEnd(month), notes = [], rejected = [], intel = [];
  const status = (a) => r.outcomes.find((o) => o.id === a.orderId)?.status || "failed";
  const charge = (amount, why) => {
    const amt = Math.max(0, Math.round(amount)); if (!amt || !col?.economy) return;
    col.economy.treasury = Math.round(N(col.economy.treasury) - amt);
    if (col.economy.treasury < 0) { col.economy.debt = Math.round(N(col.economy.debt) - col.economy.treasury); col.economy.treasury = 0; }
    notes.push(`${why}: ${amt.toLocaleString("en-US")} marks.`);
  };
  const act = (d, action, extra = {}) => { const ch = { district: d.id, power: own, action, ...extra }; const v = validateChange(W, idx, ch, { month: key }); if (!v.ok) { rejected.push(`${d.n}: ${v.reason}.`); return false; } applyChange(W, v.d, ch, { date, month: key }); return true; };
  const wdist = A(O(r.world).districts);
  const justified = (d) => wdist.some((x) => findDistrict(idx, O(x).district)?.id === d.id && O(x).justified === true);
  const duelDistricts = new Set(A(L.realm.duels).map((x) => String(x.district)));
  // ---- other powers' district changes (and a pending duel's verdict), validated ----
  const wd = applyWorldDistricts(W, idx, wdist, { month: key, date, own, allowOwn: (ch) => ch.action === "win" && duelDistricts.has(String(findDistrict(idx, ch.district)?.id)) });
  for (const a of wd.applied) {
    const who = powerName(a.ch.power);
    if (a.ch.power === own) notes.push(`The duel over ${a.d.n} went your way: the ground is yours.`);
    else if (a.public) intel.push(registryNotice(a, who, date));
    if (a.ch.power !== own && a.ch.action === "win" && recOf(W, a.d.id)?.holder === a.ch.power && (duelDistricts.has(a.d.id))) notes.push(`The duel over ${a.d.n} went against you.`);
  }
  if (duelDistricts.size) L.realm.duels = L.realm.duels.filter((x) => x.month === key); // a duel is settled the month after it is fought
  // ---- the leader's realm orders ----
  const addressed = new Set(), proposals = new Map();
  for (const a of actions) {
    const s = status(a), x = a.spec;
    const ok = s === "done" || s === "partial";
    const d = x.district != null ? idx.byId.get(String(x.district)) : null;
    if (s === "failed" && x.action !== "break") continue;
    const why = checkOrder(st, idx, x);
    if (why && x.action !== "break") { rejected.push(`Order ${a.n} (${x.action}${d ? " " + d.n : x.power ? " " + powerName(x.power) : ""}) could not be carried out: ${why}.`); continue; }
    switch (x.action) {
      case "survey": if (ok && act(d, "survey")) { charge(COSTS.survey, `Survey of ${d.n}`); notes.push(`Your surveyors mapped ${d.n}.`); } break;
      case "claim": if (ok && act(d, "claim", { registry: x.registry })) { charge(REGISTRIES[x.registry].fee, `Claim filed at ${REGISTRIES[x.registry].short}`); notes.push(`Your claim on ${d.n} is on record at ${REGISTRIES[x.registry].name}.`); } break;
      case "outpost": {
        if (s === "failed") break;
        charge(COSTS.outpost, `Outpost on ${d.n}: shelter and beacon`);
        addProject(col, { id: `outpost-${d.id}`, name: `Outpost on ${d.n}`, months: COSTS.outpostMonths, cost: COSTS.outpostMonthly, key });
        notes.push(`An outpost on ${d.n} is under way (${COSTS.outpostMonths} months).`); break;
      }
      case "road": {
        if (s === "failed") break;
        const rc = roadCheck(W, idx, own, d.id, x.to); if (!rc.ok) { rejected.push(`Road: ${rc.reason}.`); break; }
        const months = Math.max(2, Math.min(6, Math.ceil(rc.km / COSTS.roadKmPerMonth)));
        addProject(col, { id: roadId(d.id, x.to), name: `Road ${rc.a.n} to ${rc.b.n}`, months, cost: COSTS.roadMonthly, key });
        notes.push(`Road crews set out from ${rc.a.n} toward ${rc.b.n} (${months} months).`); break;
      }
      case "contest": contest(a, d, s); break;
      case "envoy": if (ok || s === "ongoing") { const rel = L.relations[x.power]; rel.envoy = x.person; rel.lastContact = date; refreshReading(st, x.power, { source: "envoy", rand }); noteDealing(rel, key, `${st.people[x.person]?.name || "Your envoy"} took up the post.`); addressed.add(x.power); } break;
      case "treaty": { const rel = L.relations[x.power]; const t = proposeTreaty(rel, { type: x.type, terms: termsOf(a.text), month: key }); t.with = x.power; proposals.set(x.power, t); noteDealing(rel, key, `Proposed a ${TREATY_TYPES[x.type].toLowerCase()} treaty.`); addressed.add(x.power); break; }
      case "renegotiate": { const rel = L.relations[x.power]; const t = rel.treaties.find((y) => y.id === x.treaty); if (t) { t.pending = termsOf(a.text); proposals.set(x.power, t); } addressed.add(x.power); break; }
      case "accept": { const rel = L.relations[x.power]; const t = rel.treaties.find((y) => y.id === x.treaty); if (t) { t.status = "active"; t.since = date; noteDealing(rel, key, `Accepted their counter-offer: the ${TREATY_TYPES[t.type].toLowerCase()} treaty is sealed.`); } break; }
      case "break": { const res = breakTreaty(st, x.power, x.treaty, { date }); if (res) { notes.push(res.text); noteDealing(L.relations[x.power], key, res.text); } break; }
      case "gift": case "bribe": {
        if (!ok) break;
        const amt = Math.min(x.amount, N(col?.economy?.treasury));
        charge(amt, x.action === "gift" ? `Gift to ${powerName(x.power)}` : "A quiet payment");
        shiftAttitude(W, x.power, own, Math.min(10, Math.round(amt / 1500)));
        noteDealing(L.relations[x.power], key, x.action === "gift" ? `Sent a gift of ${amt.toLocaleString("en-US")} marks.` : `Paid ${amt.toLocaleString("en-US")} marks, quietly.`);
        addressed.add(x.power); break;
      }
      case "demand": case "threaten": case "aid": {
        if (x.action !== "aid") shiftAttitude(W, x.power, own, x.action === "threaten" ? -6 : -3);
        noteDealing(L.relations[x.power], key, x.action === "aid" ? "Asked for aid." : x.action === "demand" ? "Made a demand." : "Sent a warning.");
        addressed.add(x.power); break;
      }
      case "quota": {
        const letter = sendEarthLetter(L, { to: x.power, toName: powerName(x.power), ask: x.ask, text: a.text, written: `${month}-10` });
        notes.push(`Your letter to ${powerName(x.power)} ${letter.held ? `waited out the Silence and left on ${letter.sent}` : `left on ${letter.sent}`}; it reaches Earth about ${letter.reachesEarth}.`);
        break;
      }
    }
  }
  // powers with proposals still awaiting an answer from earlier months are asked again
  for (const [pid, rel] of Object.entries(O(L.relations))) for (const t of rel.treaties) if (t.status === "awaiting answer" && !proposals.has(pid)) { proposals.set(pid, t); addressed.add(pid); }
  // ---- the answers (model), validated ----
  const today = String(st.time).slice(0, 10);
  markArrivals(L, today);
  const due = lettersDue(L, date);
  const dip = cleanDiplomacy(A(O(r.world).diplomacy), { addressed, letters: new Set(due.map((l) => l.id)) });
  for (const x of dip.out) {
    if (x.about === "quota") {
      const l = due.find((y) => y.id === x.letter); if (!l) continue;
      l.status = "answered"; l.answer = x.answer;
      L.pendingLetters.push({ id: "lr" + l.id, from: l.toName, text: x.text || x.reason || `${l.toName} answers your letter of ${l.sent}.`, sent: l.answerDue, deliverAt: l.replyBy, earth: true, quotaChange: x.answer === "accepted" || x.answer === "countered" ? x.quotaChange : 0 });
      continue;
    }
    const rel = L.relations[x.power]; if (!rel) continue;
    if (x.shift) shiftAttitude(W, x.power, own, x.shift);
    rel.lastContact = date;
    refreshReading(st, x.power, { source: "answer", note: x.reason, rand });
    const t = (x.about === "treaty" || x.about === "renegotiate") ? (rel.treaties.find((y) => y.id === x.treaty) || proposals.get(x.power)) : null;
    if (t) {
      if (x.about === "renegotiate" || t.pending) { if (x.answer === "accepted") { t.terms = S(x.terms || t.pending, 400); t.note = x.reason; } else t.note = x.reason; delete t.pending; }
      else answerTreaty(t, { answer: x.answer, terms: x.terms, reason: x.reason, date });
      notes.push(`${powerName(x.power)} ${x.answer === "accepted" ? "accepted" : x.answer === "countered" ? "countered" : x.answer === "refused" ? "refused" : "answered"} your ${TREATY_TYPES[t.type].toLowerCase()} ${x.about === "renegotiate" ? "terms" : "treaty"}${x.reason ? `: ${x.reason}` : "."}`);
    }
    noteDealing(rel, key, `${x.about}: ${x.answer}${x.reason ? ` (${x.reason})` : ""}`);
  }
  if (dip.out.some((x) => x.about === "quota")) deliverLetters(st); // an answer already due arrives with this month's post
  // envoys the storyteller sent (L1 briefing) count as contact
  for (const e of A(r.envoys)) { const p = POWERS.find((q) => q.id !== own && (e.from.includes(q.name) || q.leaders.some((n) => e.from.includes(n)) || e.from.toLowerCase().includes((q.bloc || "~").toLowerCase()))); if (p && L.relations[p.id]) L.relations[p.id].lastContact = date; }
  if (rejected.length) { L.realm.rejected.push(...rejected.map((text) => ({ month: key, text }))); if (L.realm.rejected.length > 12) L.realm.rejected.splice(0, L.realm.rejected.length - 12); }
  return { notes, rejected, intel, worldRejected: wd.rejected };

  function contest(a, d, s) {
    const x = a.spec, rec = recOf(W, d.id) || {}, holder = rec.holder && rec.holder !== own ? rec.holder : null;
    const loser = holder || A(rec.claimants).find((c) => c !== own) || null;
    if (x.method === "duel") {
      if (!act(d, "contest")) return;
      const sc = { id: "s" + Math.random().toString(36).slice(2, 9), month: key, title: `Champion duel for ${d.n}`, kind: "duel", setup: `Before witnesses, ${loser ? powerName(loser) : "your rivals"} accept${loser ? "s" : ""} the challenge over ${d.n}. The terms are read out; the champions step onto the ice. You are there to see it settled.`, where: d.n, who: [], status: "offered", outcome: "", fed: false };
      L.scenes.push(sc);
      L.realm.duels.push({ district: d.id, sceneId: sc.id, month: key, against: loser || "rivals" });
      notes.push(`The challenge over ${d.n} was accepted: the duel waits for you.`);
      return;
    }
    if (rec.holder === own) { // defending our own ground: push the rival claimants out
      if (s !== "done") return;
      for (const c of A(rec.claimants)) applyChange(W, d, { power: c, action: "withdraw" }, { date, month: key });
      notes.push(`The rival claims on ${d.n} were struck off.`);
    } else {
      if (!act(d, "contest")) return;
      if (x.method === "registry") charge(COSTS.contestRegistry, `Registry dispute over ${d.n}`);
      if (x.method === "money" && (s === "done" || s === "partial")) charge(s === "done" ? COSTS.buyout : COSTS.buyout / 4, `Buyout offer for ${d.n}`);
      if (s === "done") { act(d, "win", { registry: x.method === "registry" ? (rec.registry || "federation") : "" }); notes.push(`${d.n} is yours.`); }
    }
    if (loser && s === "done") shiftAttitude(W, loser, own, x.method === "force" ? FORCE_COST.holder : -10);
    if (x.method === "force" && (s === "done" || s === "partial") && !rec.lawless && !justified(d)) {
      L.legitimacy.people = clamp(L.legitimacy.people + FORCE_COST.people); L.legitimacy.backer = clamp(L.legitimacy.backer + FORCE_COST.backer);
      for (const p of POWERS) if (p.id !== own && p.id !== loser) shiftAttitude(W, p.id, own, FORCE_COST.others);
      notes.push(`Taking ${d.n} by force broke the customs of the claim: every house on Mars took note.`);
    }
  }
}
function registryNotice(a, who, date) {
  const reg = REGISTRIES[a.ch.registry];
  const verb = { claim: "filed a claim on", contest: "contests the claim on", hold: "planted an outpost on", settle: "settled", win: "now holds", withdraw: "gave up its claim on" }[a.ch.action] || "acted on";
  return { about: a.d.n, kind: "news", source: "news", reliability: 0.9, asOf: date, where: a.d.n, text: `${reg ? `Registry notice (${reg.short})` : "Registry talk"}: ${who} ${verb} ${a.d.n}.` };
}
function addProject(col, { id, name, months, cost, key }) {
  if (!col) return;
  col.projects = A(col.projects);
  if (col.projects.some((p) => p.id === id && p.status === "active")) return;
  col.projects = col.projects.filter((p) => p.id !== id);
  col.projects.push({ id, name, months, progress: 0, cost, status: "active", started: key, note: "" });
}
/** Finished outposts and roads change the ground (idempotent). Returns notes. */
export function finishProjects(st, idx, { key }) {
  const L = st.leader, W = st.world, own = L.power, col = W.colonies[L.colony], notes = [];
  const date = `${key}-01`;
  for (const p of A(col?.projects)) {
    if (p.status !== "done") continue;
    let m = /^outpost-(\d+)$/.exec(p.id);
    if (m) {
      const d = idx.byId.get(m[1]); const rec = recOf(W, m[1]);
      if (d && rec && rec.holder === own && rec.stage === "claimed") { applyChange(W, d, { power: own, action: "hold" }, { date, month: key }); notes.push(`The outpost on ${d.n} is manned: the ground is held.`); }
      continue;
    }
    m = /^road-(\d+)-(\d+)$/.exec(p.id);
    if (m && !A(W.roads).some((r) => (r.a === m[1] && r.b === m[2]) || (r.a === m[2] && r.b === m[1]))) {
      W.roads = A(W.roads); W.roads.push({ a: m[1], b: m[2], power: own, since: date });
      notes.push(`The road ${idx.byId.get(m[1])?.n} to ${idx.byId.get(m[2])?.n} is open.`);
    }
  }
  return notes;
}
export { STAGES, distanceKm, centre, addDays };
