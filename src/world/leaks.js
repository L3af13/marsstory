// Leaks -> intel, with fog of war (SPEC §1, §8). A leak is something that happened in the world
// that *could* be heard about. Whether, when and how the player hears it depends on where they
// are, their job and standing, the people they know, and their sources. Pure functions, unit-tested.
import { INTEL_KINDS, CHANNELS, BODIES } from "./data.js";
import { distanceKm, jitter } from "./geo.js";
import { addDays, earthArrival, silenceAt } from "./schedule.js";

const FACTION_POWERS = [
  [/House Corvane/i, ["corvane", "corvane-fleet"]], [/Qilian/i, ["qilian", "compact"]], [/Continental Compact|Yutu/i, ["compact", "zhurong", "qilian"]], [/Atlantic Accord/i, ["accord"]],
  [/Bastion/i, ["bastion"]], [/Frontier Lines/i, ["frontier"]], [/European Federation|Aster/i, ["federation"]], [/Lisle|Vandermeer/i, ["lisle-vandermeer", "federation"]],
  [/Equatorial League|Sol Nascente/i, ["league"]], [/Indian Ocean Concord/i, ["concord"]], [/Khatri|Mansour/i, ["khatri-mansour", "concord"]], [/Varuna/i, ["varuna"]], [/Bustani/i, ["bustani"]],
  [/Gaia/i, ["gaias-gate"]], [/Noctis/i, ["noctis"]], [/Saints|Bountiful/i, ["saints"]], [/Ash band/i, ["ash"]], [/Kincaid/i, ["kincaids"]], [/Crows/i, ["crows"]], [/Varga/i, ["vargas"]], [/Okoro/i, ["okoro"]],
];
const INSIDER = /officer|manager|director|official|clerk|aide|boss|foreman|registrar|supervisor|crew chief|shift lead|governor|steward|bishop|captain|councillor|council/i;
const OFFICIAL = /official|aide|governor|registrar|clerk|council|bishop|steward|director/i;
const UNDER = /undercurrent|smuggl|fence|courier|relay tech/i;
const VISIBLE = ["storm", "convoy", "roadTrain", "crawlerFleet", "garrison", "incident", "band", "fleet", "tanker", "ship"];
const r2 = (x) => Math.round(x * 100) / 100;
// The public face of a ship a leak is about ({name, class, owner}); built by turn.js from publicShip().
const shipOf = (sh) => (sh && typeof sh === "object" && sh.name ? { name: String(sh.name).slice(0, 60), class: String(sh.class || "").slice(0, 40), owner: String(sh.owner || "").slice(0, 60) } : null);

// What the character can hear, derived from the save (never shown in the UI).
export function sourceProfile(state, geo) {
  const p = state.player || {}, st = p.stats || {};
  const jobTxt = `${p.job?.label || ""} ${p.job?.text || ""}`;
  const people = Object.values(state.people || {}).filter((q) => q && q.status !== "dead");
  const circle = people.filter((q) => q.ring === "circle");
  const tier = st.standing >= 70 || st.renown >= 50 || /council|governor|director|first steward|bishop/i.test(jobTxt) ? "council"
    : st.standing >= 45 || st.renown >= 25 || /boss|foreman|chief|manager|officer|captain|supervisor/i.test(jobTxt) ? "boss" : "hand";
  const allied = new Set();
  for (const [re, ids] of FACTION_POWERS) if (re.test(p.faction || "")) ids.forEach((i) => allied.add(i));
  const undercurrent = p.complication?.id === "undercurrent" || p.background?.id === "dustrider" ||
    people.some((q) => UNDER.test(`${q.role} ${q.relation} ${(q.knownFacts || []).join(" ")}`) || /Ash band|Kincaid|Crows|Varga|Okoro/.test(q.faction || "")) ||
    (state.intel || []).some((i) => i.source === "undercurrent");
  const home = geo.resolve(p.homeColony), here = geo.resolve(p.location);
  const mobile = ["hauling", "salvage", "crawler"].includes(p.job?.id) || p.background?.id === "dustrider";
  return {
    tier, allied: [...allied], undercurrent, mobile,
    homeName: home?.name || p.homeColony || "", hereName: here?.name || p.location || "",
    homePos: home && home.lon != null ? { lon: home.lon, lat: home.lat } : null,
    herePos: here && here.lon != null ? { lon: here.lon, lat: here.lat } : null,
    hereBody: here?.body || null,
    gossipKm: mobile ? 1200 : 400,
    insiders: circle.filter((q) => INSIDER.test(q.role || "") && !/^dead|gone$/.test(q.status || "")).map((q) => ({ name: q.name, official: OFFICIAL.test(q.role || ""), location: q.location || "" })),
    knows: people.map((q) => String(q.name || "").toLowerCase()).filter(Boolean),
    dustrider: p.background?.id === "dustrider",
  };
}
const RADIUS = { seen: 5, report: 25, news: 40, told: 80, undercurrent: 150, rumour: 300 };

export function makeMarker(leak, source, reliability, place, rand) {
  if (leak.route && BODIES.includes(leak.route.from) && BODIES.includes(leak.route.to))
    return { view: "system", ...(place?.body ? { body: place.body } : {}), route: { from: leak.route.from, to: leak.route.to, depart: leak.route.depart, arrive: leak.route.arrive } };
  if (place?.body) return { view: "system", body: place.body };
  if (leak.body && BODIES.includes(leak.body)) return { view: "system", body: leak.body };
  if (leak.origin === "earth" && !place) return { view: "system", body: "Earth" };
  if (place && Number.isFinite(place.lon)) {
    const radiusKm = Math.round((RADIUS[source] || 100) * (1.5 - Math.min(1, reliability)));
    const p = source === "seen" || source === "report" ? { lon: place.lon, lat: place.lat } : jitter(place, radiusKm * 0.4, rand);
    return { view: "ground", lon: +(+p.lon).toFixed(2), lat: +(+p.lat).toFixed(2), radiusKm };
  }
  return null;
}

// Decide whether a leak reaches the character. Returns null, or {item, deliverAt}.
// leak: {date:"YYYY-MM-DD", about, text, kind, channel, where, reliability, power?, origin?, pos?, route?}
export function routeLeak(leak, prof, { geo, rand = Math.random } = {}) {
  if (!leak || !leak.text || !CHANNELS.includes(leak.channel)) return null;
  const place = leak.pos && Number.isFinite(leak.pos.lon) ? { lon: leak.pos.lon, lat: leak.pos.lat, name: leak.where || "" }
    : leak.body && BODIES.includes(leak.body) && !geo.resolve(leak.where)?.body ? { body: leak.body, name: leak.body === "Mars" ? "Mars orbit" : leak.body } : geo.resolve(leak.where);
  const ground = place && Number.isFinite(place.lon);
  const dHome = ground && prof.homePos ? distanceKm(prof.homePos, place) : Infinity;
  const dHere = ground && prof.herePos ? distanceKm(prof.herePos, place) : (place?.body && place.body === prof.hereBody ? 0 : Infinity);
  const near = Math.min(dHome, dHere);
  const local = near <= prof.gossipKm || (place?.body && place.body === prof.hereBody);
  const lc = `${leak.about} ${leak.text}`.toLowerCase();
  const aboutKnown = prof.knows.some((n) => n.length > 3 && lc.includes(n));
  const allied = leak.power && prof.allied.includes(leak.power);
  const r = Math.max(0, Math.min(1, Number(leak.reliability ?? 0.6)));
  let source = null, rel = r, delay = 2;

  const openly = VISIBLE.includes(leak.kind) && (leak.kind !== "incident" || leak.channel === "public" || leak.channel === "gossip");
  if (leak.channel !== "earth" && leak.origin !== "earth" && openly && dHere <= 60) { source = "seen"; rel = 0.95; delay = 0; }
  else switch (leak.channel) {
    case "earth": source = "news"; rel = Math.min(r, 0.8); break;
    case "public": source = "news"; rel = Math.min(r, 0.85); delay = 1 + (near > 1500 ? 2 : 0); break;
    case "gossip":
      if (local || aboutKnown || (prof.dustrider && leak.kind === "band")) { source = "rumour"; rel = Math.min(0.6, r * 0.8); delay = 2 + Math.floor((Number.isFinite(near) ? near : 1200) / 400); }
      break;
    case "company":
      if (prof.tier !== "hand" && (allied || local)) { source = "report"; rel = r2(Math.min(0.95, r)); delay = 2; }
      else if (prof.insiders.length && local) { source = "told"; rel = r * 0.85; delay = 3; }
      else if (local && rand() < 0.35) { source = "rumour"; rel = Math.min(0.5, r * 0.6); delay = 6; }
      break;
    case "official":
      if (prof.tier === "council") { source = "report"; rel = Math.min(0.95, r); delay = 1; }
      else if (prof.insiders.some((q) => q.official) && local) { source = "told"; rel = r * 0.8; delay = 4; }
      break;
    case "undercurrent":
      if (prof.undercurrent) { source = "undercurrent"; rel = Math.min(0.75, r * 0.85); delay = 4; }
      break;
  }
  if (!source) return null;
  const isEarth = leak.channel === "earth" || leak.origin === "earth";
  const deliverAt = isEarth ? earthArrival(leak.date, 5) : addDays(leak.date, delay);
  const kind = INTEL_KINDS.includes(leak.kind) ? leak.kind : source === "rumour" || source === "undercurrent" ? "rumour" : "news";
  const marker = makeMarker(leak, source, rel, place, rand);
  const item = { about: String(leak.about || place?.name || "Mars").slice(0, 80), kind, text: String(leak.text).slice(0, 400), source, reliability: r2(rel), asOf: leak.date, where: String(place?.name || leak.where || "").slice(0, 80), ...(marker ? { marker } : {}), ...(shipOf(leak.ship) ? { ship: shipOf(leak.ship) } : {}) };
  return { item, deliverAt, earth: isEarth };
}

// Pending items whose time has come. Earth items never arrive during the Silence.
export function duePending(pending, now) {
  const t = String(now).slice(0, 10), due = [], keep = [];
  const silent = !!silenceAt(t);
  for (const p of pending || []) ((p.deliverAt <= t && !(p.earth && silent)) ? due : keep).push(p);
  return { due, keep };
}
