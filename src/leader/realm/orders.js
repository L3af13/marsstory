// Leader mode L3: structured territory and relations orders. An order is an ordinary L1 order
// ({id, text, from: "decree", decree}) whose decree id carries the structure:
//   realm:survey:<d>  realm:claim:<d>:<accord|federation>  realm:outpost:<d>  realm:road:<d>:<to>
//   realm:contest:<d>:<registry|duel|money|force>
//   realm:envoy:<power>:<personId>  realm:treaty:<power>:<type>  realm:renegotiate:<power>:<treatyId>
//   realm:accept:<power>:<treatyId>  realm:break:<power>:<treatyId>  realm:gift:<power>:<marks>
//   realm:bribe:<power>:<marks>  realm:demand:<power>  realm:threaten:<power>  realm:aid:<power>
//   realm:quota:<power>:<ease|hold>
// The player may reword the text; the structure stays in the decree id. Pure functions.
import { POWERS } from "../../world/data.js";
import { distanceKm } from "../../world/geo.js";
import { REGISTRIES, COSTS, CONTEST_METHODS, TREATY_TYPES, LIMITS } from "./data.js";
import { findDistrict, recOf, stageFor, validateChange, roadCheck, centre } from "./territory.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
export const TERRITORY = ["survey", "claim", "outpost", "road", "contest"];
export const RELATIONS = ["envoy", "treaty", "renegotiate", "accept", "break", "gift", "bribe", "demand", "threaten", "aid", "quota"];
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
export const powerName = (id) => POWERS.find((p) => p.id === id)?.name || id || "nobody";

/** "realm:claim:57:federation" -> {action, district, registry, ...} or null. */
export function parseRealm(decree) {
  const m = /^realm:([a-z]+):([\w-]+)(?::([\w-]+))?$/.exec(String(decree || ""));
  if (!m) return null;
  const [, action, a, b] = m;
  if (TERRITORY.includes(action)) return { action, district: a, ...(action === "claim" ? { registry: b } : action === "road" ? { to: b } : action === "contest" ? { method: b } : {}) };
  if (RELATIONS.includes(action)) return { action, power: a, ...(action === "envoy" ? { person: b } : action === "treaty" ? { type: b } : ["renegotiate", "accept", "break"].includes(action) ? { treaty: b } : ["gift", "bribe"].includes(action) ? { amount: Math.max(0, Math.round(N(b))) } : action === "quota" ? { ask: b } : {}) };
  return null;
}
export function decreeOf(spec) {
  const x = spec;
  const tail = { claim: x.registry, road: x.to, contest: x.method, envoy: x.person, treaty: x.type, renegotiate: x.treaty, accept: x.treaty, break: x.treaty, gift: x.amount, bribe: x.amount, quota: x.ask }[x.action];
  return `realm:${x.action}:${TERRITORY.includes(x.action) ? x.district : x.power}${tail != null && tail !== "" ? ":" + tail : ""}`;
}
/** Realm orders among the month's orders: [{n, order, spec}]. */
export function realmOrders(orders) {
  return A(orders).map((o, i) => ({ n: i + 1, order: o, spec: parseRealm(o.decree) })).filter((x) => x.spec);
}

// ---------------- checks (the UI disables what fails; the month re-checks) ----------------
/** Why the leader can't give this order now ("" when they can). idx: the atlas index. */
export function checkOrder(state, idx, spec, { pending = [] } = {}) {
  const L = state.leader, W = state.world, own = L.power, x = spec || {};
  const dup = A(pending).some((o) => o.decree && (o.decree === decreeOf(x) || (TERRITORY.includes(x.action) && parseRealm(o.decree)?.district === String(x.district) && parseRealm(o.decree)?.action === x.action)));
  if (dup) return "already ordered this month";
  if (TERRITORY.includes(x.action)) {
    const d = idx.byId.get(String(x.district)); if (!d) return "unknown district";
    const rec = recOf(W, d.id), mine = stageFor(rec, own);
    const v = (action) => validateChange(W, idx, { district: d.id, power: own, action }, { month: L.month });
    switch (x.action) {
      case "survey": { if (mine && mine !== "claimant") return mine === "surveyed" ? "your surveyors have already mapped it" : "it is already yours"; const r = v("survey"); return r.ok ? "" : r.reason; }
      case "claim": {
        if (!REGISTRIES[x.registry]) return "pick a registry";
        if (rec?.holder && rec.holder !== own) return `${powerName(rec.holder)} holds it: contest the claim instead`;
        if (mine === "claimant") return "your claim is already filed";
        if (mine && mine !== "surveyed") return "it is already yours";
        if (!A(rec?.surveys).includes(own)) return "survey it first: no registry files a claim on unmapped ground";
        const r = v("claim"); return r.ok ? "" : r.reason;
      }
      case "outpost": return rec?.holder !== own ? "claim it first" : rec.stage !== "claimed" ? (rec.stage === "held" || rec.stage === "settled" ? "already held" : "claim it first") : pendingProject(W, L, `outpost-${d.id}`) ? "an outpost is already being built" : "";
      case "road": { const r = roadCheck(W, idx, own, d.id, x.to); return r.ok ? (pendingProject(W, L, roadId(d.id, x.to)) ? "that road is already being built" : "") : r.reason; }
      case "contest": {
        if (!CONTEST_METHODS[x.method]) return "pick how to contest it";
        if (!rec || (!rec.holder && !A(rec.claimants).filter((c) => c !== own).length && !rec.camps && !rec.lawless)) return "nobody else claims it";
        if (rec.holder === own && !A(rec.claimants).length && !rec.camps) return "it is yours and nobody contests it";
        if (rec.lawless && x.method !== "force") return "lawless ground answers to no registry, purse or duel: only force";
        if (x.method === "duel" && rec.lawless) return "dustriders don't keep the duelling code";
        if (rec.holder === own) return ""; // defending: push the claimants out
        const r = v("contest"); return r.ok ? "" : r.reason;
      }
    }
    return "not allowed";
  }
  if (!RELATIONS.includes(x.action)) return "not allowed";
  const rel = L.relations?.[x.power]; if (!rel) return "you have no dealings with them";
  const p = POWERS.find((q) => q.id === x.power);
  switch (x.action) {
    case "envoy": { const q = state.people?.[x.person]; if (!q || q.status !== "alive") return "pick someone to send"; if (rel.envoy === x.person) return `${q.name} is already your envoy there`; return ""; }
    case "treaty": if (!TREATY_TYPES[x.type]) return "pick a kind of treaty"; if (rel.treaties.some((t) => t.type === x.type && ["active", "awaiting answer", "countered"].includes(t.status))) return `a ${TREATY_TYPES[x.type].toLowerCase()} treaty is already in hand`; if (p?.kind === "earth" && x.type !== "quota-deal" && x.type !== "trade") return "Earth's blocs only deal on trade and quotas"; return "";
    case "renegotiate": case "break": { const t = rel.treaties.find((y) => y.id === x.treaty); return !t ? "no such treaty" : x.action === "renegotiate" && t.status !== "active" ? "only an active treaty can be renegotiated" : x.action === "break" && !["active", "awaiting answer", "countered"].includes(t.status) ? "nothing to break" : ""; }
    case "accept": { const t = rel.treaties.find((y) => y.id === x.treaty); return t && t.status === "countered" ? "" : "no counter-offer to accept"; }
    case "gift": case "bribe": { const tre = N(state.world.colonies?.[L.colony]?.economy?.treasury); return !(x.amount > 0) ? "name an amount" : x.amount > LIMITS.giftMax ? `at most ${fmt(LIMITS.giftMax)} marks` : x.amount > tre ? "the treasury can't cover it" : ""; }
    case "quota": return x.power !== L.backer.id || !L.backer.earth ? "only your backer on Earth sets your quota" : ["ease", "hold"].includes(x.ask) ? "" : "ask to ease or to hold the quota";
    default: return p?.kind === "earth" && x.action !== "aid" ? "Earth is months away: write to your backer instead" : "";
  }
}
export const roadId = (a, b) => `road-${[String(a), String(b)].sort((p, q) => +p - +q).join("-")}`;
function pendingProject(W, L, id) { return A(W.colonies?.[L.colony]?.projects).some((p) => p.id === id && p.status === "active"); }

// ---------------- the order line the player sees (and may reword) ----------------
export function orderText(state, idx, spec, { terms = "" } = {}) {
  const x = spec, d = x.district != null ? idx.byId.get(String(x.district)) : null;
  const rec = d ? recOf(state.world, d.id) : null;
  switch (x.action) {
    case "survey": return `Survey ${d.n} (${d.r}): send a crew to map the ice, the ground and the old markers.`;
    case "claim": return `File our claim on ${d.n} at ${REGISTRIES[x.registry].name}, with the survey and the markers.`;
    case "outpost": return `Plant an outpost on ${d.n}: a pressurised shelter, a beacon and a crew to hold the claim.`;
    case "road": { const b = idx.byId.get(String(x.to)); return `Grade and mark a road from ${d.n} to ${b.n} (about ${Math.round(distanceKm(centre(d), centre(b)))} km).`; }
    case "contest": {
      const who = rec?.lawless ? "the dustriders" : rec?.holder && rec.holder !== state.leader.power ? powerName(rec.holder) : A(rec?.claimants).filter((c) => c !== state.leader.power).map(powerName).join(" and ") || "the rival camps";
      return x.method === "duel" ? `Challenge ${who} over ${d.n}: a champion duel, declared before witnesses, terms stated.`
        : x.method === "money" ? `Buy out ${who}'s claim on ${d.n} (offer up to ${fmt(COSTS.buyout)} marks).`
        : x.method === "force" ? `Take ${d.n} from ${who} by force, and keep it.`
        : `Contest ${who}'s claim on ${d.n} before the registry, with our survey as evidence.`;
    }
    case "envoy": return `Send ${state.people?.[x.person]?.name || "an envoy"} as our envoy to ${powerName(x.power)}.`;
    case "treaty": return `Propose a ${TREATY_TYPES[x.type].toLowerCase()} treaty to ${powerName(x.power)}: ${S(terms, 300) || "terms to be settled by our envoys"}`;
    case "renegotiate": return `Renegotiate our treaty with ${powerName(x.power)}: ${S(terms, 300) || "better terms for us"}`;
    case "accept": return `Accept ${powerName(x.power)}'s counter-offer and seal the treaty.`;
    case "break": return `Break our treaty with ${powerName(x.power)}.`;
    case "gift": return `Send ${powerName(x.power)} a gift of ${fmt(x.amount)} marks, openly, as a mark of friendship.`;
    case "bribe": return `Quietly pay ${fmt(x.amount)} marks to people close to ${powerName(x.power)}${S(terms) ? ": " + S(terms, 200) : ""}.`;
    case "demand": return `Demand of ${powerName(x.power)}: ${S(terms, 300) || "satisfaction for their recent conduct"}`;
    case "threaten": return `Warn ${powerName(x.power)}, plainly: ${S(terms, 300) || "cross us and pay for it"}`;
    case "aid": return `Ask ${powerName(x.power)} for aid: ${S(terms, 300) || "whatever they can spare"}`;
    case "quota": return `Write to ${powerName(x.power)} asking them to ${x.ask === "ease" ? "ease" : "hold"} our deuterium quota, with the figures.`;
  }
  return "";
}
/** The terms written in an order line ("... : terms"). */
export const termsOf = (text) => { const i = String(text || "").indexOf(": "); return i >= 0 ? S(String(text).slice(i + 2), 400) : ""; };

/** One ORDER CONTEXT line per realm order: the structure the storyteller must respect. */
export function contextLine(state, idx, { n, spec }) {
  const own = state.leader.power, x = spec;
  const d = x.district != null ? idx.byId.get(String(x.district)) : null;
  const rec = d ? recOf(state.world, d.id) : null;
  const pub = rec ? `holder ${rec.holder || "none"}${A(rec.claimants).length ? `, claimants ${rec.claimants.join(", ")}` : ""}${rec.contested ? ", contested" : ""}${rec.lawless ? ", lawless" : ""}` : "nobody's ground";
  const bad = checkOrder(state, idx, x);
  const head = `REALM ORDER ${n}: ${x.action}`;
  if (TERRITORY.includes(x.action)) {
    const tail = x.action === "claim" ? ` at the ${x.registry} registry` : x.action === "road" ? ` to #${x.to} ${idx.byId.get(String(x.to))?.n || "?"}` : x.action === "contest" ? ` by ${x.method}` : "";
    return `${head} #${d?.id} ${d?.n || "?"}${tail} (${pub}).${bad ? ` NOT POSSIBLE (${bad}): mark it failed.` : " The game applies it and its costs from the status."}`;
  }
  const t = x.treaty ? state.leader.relations?.[x.power]?.treaties.find((y) => y.id === x.treaty) : null;
  return `${head} to ${x.power}${x.type ? ` (${x.type})` : ""}${t ? ` (treaty ${t.id}: ${t.type}, ${t.status}, terms: ${S(t.terms, 120)})` : ""}${x.amount ? ` ${x.amount} marks` : ""}.${bad ? ` NOT POSSIBLE (${bad}): mark it failed.` : ["treaty", "renegotiate", "demand", "threaten", "aid", "envoy", "gift", "bribe"].includes(x.action) ? ` Answer it in world.diplomacy (power "${x.power}").` : ""}`;
}
