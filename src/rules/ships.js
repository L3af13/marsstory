// Spacecraft: hull classes, fit-outs, naming and the doctrine checks (canon/ships.json, bible "Spacecraft").
// The catalog is loaded at boot (data/ships.json, generated from canon/ships.json) and handed to
// setCatalog(); node tests call setCatalog() with the parsed file. Exposed as ctx.rules.ships.
//
// makeShip({owner, cls, variant?, condition?, rng, taken?, state?, name?}) builds one named ship:
//   {id, name, class, tier, variant, owner, drive, armor, modules[], craft{}, condition, crew, size, note, cover?}
// - owner: a power id ("corvane-fleet", "compact") or a canon name ("House Corvane"); mapped to a
//   naming pool (Accord, Compact, House Corvane, Federation, League, Concord, Frontier Lines,
//   Bastion Defense, Varuna, Independent; unknown owners fall back to Independent).
// - Names come from the owner's pool, unique across `taken` and every ship in `state.world`;
//   famous ships' names are reserved unless passed explicitly as `name`.
// - Class rules follow the "Typical owners" column; makeShip throws on a class the owner can't own.

let CAT = null;
export function setCatalog(cat) {
  if (!cat || !Array.isArray(cat.classes)) throw new Error("ships: catalog needs a classes list");
  CAT = cat;
  return CAT;
}
export const catalog = () => CAT;
const need = () => { if (!CAT) throw new Error("ships: catalog not loaded (call setCatalog first)"); return CAT; };

export const BLOCS = ["Accord", "Compact", "Federation", "League", "Concord"];
export const COMPANIES = ["House Corvane", "Frontier Lines", "Bastion Defense", "Varuna"];

// owner (power id or name) -> naming pool / owner name. Order matters: Corvane before Accord, Varuna before Concord.
const OWNER_MAP = [
  [/corvane/i, "House Corvane"], [/frontier/i, "Frontier Lines"], [/bastion/i, "Bastion Defense"], [/varuna/i, "Varuna"],
  [/compact|qilian|yutu|zhurong/i, "Compact"], [/accord/i, "Accord"], [/federation|lisle|vandermeer|european|arbiter/i, "Federation"],
  [/league|sol nascente/i, "League"], [/concord|khatri|mansour/i, "Concord"],
];
export function ownerName(owner) {
  const o = String(owner || "");
  for (const [re, n] of OWNER_MAP) if (re.test(o)) return n;
  return "Independent";
}
export const isBloc = (owner) => BLOCS.includes(ownerName(owner));

// Who may own each class ("Typical owners", bible "Spacecraft"). Missing = anyone.
const ANY_BLOC = [...BLOCS];
export const CLASS_OWNERS = {
  "Monitor": ANY_BLOC, "Assault carrier": ANY_BLOC,
  "Q-ship": ["Frontier Lines", "Independent"],
  "Breacher": ["Compact", "Accord", "Bastion Defense"],
  "Interdictor": ["Compact", "Accord"],
  "Listener": ["Varuna", "Compact", "Accord"],
  "Gunship": [...ANY_BLOC, "Bastion Defense"],
  "Missile boat": ANY_BLOC,
  "Drop pod": [...ANY_BLOC, "Bastion Defense"],
  "Cruiser": [...ANY_BLOC, "Frontier Lines"],
  "Destroyer": [...ANY_BLOC, "House Corvane", "Frontier Lines"],
  "Tender": [...ANY_BLOC, "Frontier Lines"],
  "Escort": [...ANY_BLOC, ...COMPANIES],
  "Corvette": [...ANY_BLOC, "Bastion Defense", "Frontier Lines", "House Corvane"],
  "Picket": [...ANY_BLOC, "Bastion Defense", "Frontier Lines", "House Corvane"],
  "Dropship": [...ANY_BLOC, ...COMPANIES],
  "Cutter": [...ANY_BLOC, ...COMPANIES],
  "Lancer": [...ANY_BLOC, "Frontier Lines"],
};
export function canOwn(owner, cls) {
  const c = classBy(cls); if (!c) return false;
  const allowed = CLASS_OWNERS[c.class];
  return !allowed || allowed.includes(ownerName(owner));
}
export function classBy(cls) {
  const k = String(cls || "").trim().toLowerCase();
  return need().classes.find((c) => c.class.toLowerCase() === k) || null;
}
export const classNames = () => need().classes.map((c) => c.class);
export const variantsOf = (cls) => String(classBy(cls)?.variants || "").split(/,\s*/).map((v) => v.trim()).filter(Boolean);

// Craft that land: everything else stays in orbit (the Torch Rule).
export const GROUND_CLASSES = ["Lander", "Dropship", "Drop pod"];
// Slow transfers inside the windows; everything else burns hard (bible "Spacecraft", travel).
export const SLOW_CLASSES = ["Hauler", "Tanker", "Tug", "Lander", "Q-ship"];
export const WARSHIP_TIERS = ["Light", "Line", "Capital", "Specialist"];
// Intel/entity kind a ship shows as on the maps. A Q-ship shows as what it pretends to be.
export function kindForClass(cls) {
  const c = classBy(cls)?.class || String(cls || "");
  if (c === "Hauler" || c === "Q-ship") return "convoy";
  if (c === "Tanker") return "tanker";
  if (c === "Courier" || c === "Tug" || c === "Lander") return "ship";
  return "fleet";
}
// Entity kind in state.world for a ship: "convoy" stays reserved for the scheduled Frontier convoys.
export const entityKindForClass = (cls) => { const k = kindForClass(cls); return k === "convoy" ? "ship" : k; };
/** Earth-Mars transit in days: haulers and tankers fly the window transfer (7-9 months, ~259 days by
 * Hohmann); couriers and warships burn hard (3-4 months). `hohmannDays` comes from rules/calendar. */
export function transitDays(cls, hohmannDays = 259) {
  const c = classBy(cls)?.class || String(cls || "");
  return SLOW_CLASSES.includes(c) ? Math.max(213, Math.min(274, Math.round(hohmannDays))) : 105;
}

// ---------- fit-out defaults ----------
const ARMOR = { Hauler: "none", Tanker: "none", Courier: "none", Tug: "light", Lander: "light", Cutter: "light", Lancer: "light", "Drop pod": "light", Dropship: "medium",
  Picket: "light", Corvette: "light", "Missile boat": "none", Escort: "medium", Destroyer: "medium", Cruiser: "heavy", Monitor: "heavy", "Assault carrier": "heavy",
  Breacher: "medium", Interdictor: "medium", Listener: "none", Tender: "light", Gunship: "medium", "Q-ship": "light" };
const MODULES = { Hauler: ["spin ring", "cargo pods"], Tanker: ["extra tankage"], Courier: ["extra radiators"], Tug: ["machine shop"], Lander: [],
  Cutter: [], Lancer: [], "Drop pod": [], Dropship: ["troop deck"], Picket: ["sensor mast"], Corvette: ["cutter bay"], "Missile boat": [],
  Escort: ["cutter bay", "dropship bay"], Destroyer: ["cutter bay"], Cruiser: ["lancer bay", "dropship bay"], Monitor: ["cutter bay", "lancer bay", "dropship bay"],
  "Assault carrier": ["dropship bay", "troop deck", "medical bay"], Breacher: ["cutter bay", "troop deck"], Interdictor: ["sensor mast"], Listener: ["sensor mast"],
  Tender: ["machine shop"], Gunship: [], "Q-ship": ["spin ring", "cargo pods", "hidden weapons", "cutter bay"] };
// Small craft carried aboard (bible: escorts carry a cutter bay and one dropship, cruisers two dropships, ...).
const CRAFT = { Corvette: { Cutter: [1, 1] }, Escort: { Cutter: [1, 2], Dropship: [1, 1] }, Destroyer: { Cutter: [2, 2] }, Cruiser: { Lancer: [4, 6], Dropship: [2, 2] },
  Monitor: { Cutter: [3, 4], Lancer: [4, 6], Dropship: [2, 4] }, "Assault carrier": { Dropship: [6, 12], Cutter: [2, 4] }, Breacher: { Cutter: [3, 5] }, "Q-ship": { Cutter: [1, 2] } };
const VARIANT_FIT = [
  [/armou?red/i, { armor: "light", add: [] }], [/colonist/i, { add: ["medical bay"] }], [/boarding/i, { add: ["troop deck"] }], [/stealth|smuggler/i, { add: ["stealth plating"] }],
  [/command|flag/i, { add: ["sensor mast"] }], [/medevac|rescue/i, { add: ["medical bay"] }], [/munitions|repair/i, { add: ["machine shop"] }], [/prospector|\bore\b/i, { add: ["cargo pods"] }],
  [/vehicle drop|cargo drop/i, { add: ["cargo pods"] }], [/drive tracker|relay tap/i, { add: ["extra radiators"] }],
];
const EXTRA = { Civilian: ["extra tankage", "extra radiators", "cargo pods", "machine shop"], Light: ["extra radiators", "sensor mast", "extra tankage"], Line: ["extra radiators", "sensor mast", "medical bay", "extra tankage"],
  Capital: ["medical bay", "machine shop"], Specialist: ["extra radiators", "extra tankage"], "Small craft": [] };

function driveFor(c, ownerN, condition, R) {
  if (["Lander", "Dropship", "Drop pod"].includes(c.class)) return "chemical rockets"; // they land: never a torch near the surface
  const war = WARSHIP_TIERS.includes(c.tier) && !["Listener", "Tender", "Q-ship"].includes(c.class) || c.class === "Lancer";
  let d = c.class === "Courier" ? "fast torch" : war ? (BLOCS.includes(ownerN) ? "military torch" : "fast torch") : "standard torch";
  if (c.class === "Q-ship") d = "standard torch"; // it has to look like a hauler
  if ((condition === "salvaged" || condition === "patched") && d !== "military torch" && R() < 0.6) d = "worn torch";
  return d;
}
function conditionFor(ownerN, R) {
  const t = BLOCS.includes(ownerN) ? [["new", 4], ["worn", 5], ["patched", 1]] : ownerN === "Independent" ? [["worn", 2], ["patched", 4], ["salvaged", 3]] : [["new", 2], ["worn", 5], ["patched", 2]];
  const tot = t.reduce((s, x) => s + x[1], 0); let r = R() * tot;
  for (const [k, w] of t) { r -= w; if (r <= 0) return k; }
  return t[t.length - 1][0];
}
const rangeOf = (txt) => { const m = /([\d,]+)\s*[–-]\s*([\d,]+)/.exec(String(txt)); if (m) return [+m[1].replace(/,/g, ""), +m[2].replace(/,/g, "")]; const p = /([\d,]+)\+/.exec(String(txt)); if (p) { const v = +p[1].replace(/,/g, ""); return [v, Math.round(v * 1.2)]; } const n = /([\d,]+)/.exec(String(txt)); return n ? [+n[1].replace(/,/g, ""), +n[1].replace(/,/g, "")] : null; };
const between = ([a, b], R) => a + Math.floor(R() * (b - a + 1));
const asRand = (rng) => (typeof rng === "function" ? rng : rng && typeof rng.next === "function" ? () => rng.next() : Math.random);
export const shipSlug = (name) => "ship-" + String(name).toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");

/** Every ship name already used in a save's world (entities with a ship record, convoy escorts). */
export function namesInState(state) {
  const out = new Set();
  const ents = (state && (state.world ? state.world.entities : state.entities)) || {};
  for (const e of Object.values(ents)) {
    if (e && e.ship && e.ship.name) out.add(e.ship.name);
    for (const n of (e && e.escorts) || []) out.add(n);
  }
  return out;
}
export const famousNames = () => (need().famous || []).map((f) => f.name);
export const famousBy = (name) => (need().famous || []).find((f) => f.name === name) || null;

/** Next free name from the owner's pool; when the pool runs out, "Name II", "Name III", ... */
export function nextName(owner, taken = new Set(), R = Math.random) {
  const pool = (need().names[ownerName(owner)] || need().names.Independent).pool;
  const used = new Set([...taken].map((n) => String(n).toLowerCase()));
  for (const f of famousNames()) used.add(f.toLowerCase());
  const free = pool.filter((n) => !used.has(n.toLowerCase()));
  if (free.length) return free[Math.floor(R() * free.length)];
  const ROMAN = ["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  for (const r of ROMAN) for (const n of pool) if (!used.has(`${n} ${r}`.toLowerCase())) return `${n} ${r}`;
  return `${pool[0]} ${Math.floor(R() * 900 + 100)}`;
}

export function makeShip({ owner, cls, variant, condition, rng, taken, state, name } = {}) {
  const cat = need();
  const c = classBy(cls);
  if (!c) throw new Error(`ships: unknown class "${cls}"`);
  if (!canOwn(owner, c.class)) throw new Error(`ships: ${ownerName(owner)} can't own a ${c.class} (owners: ${(CLASS_OWNERS[c.class] || []).join(", ")})`);
  const R = asRand(rng);
  const ownerN = ownerName(owner);
  const used = new Set([...(taken || []), ...namesInState(state)]);
  let nm = name ? String(name).slice(0, 60) : nextName(ownerN, used, R);
  if (name && [...used].some((n) => n.toLowerCase() === nm.toLowerCase())) throw new Error(`ships: the name "${nm}" is already in use`);
  const vars = variantsOf(c.class);
  const want = String(variant || "").trim().toLowerCase();
  const v = (want && (vars.find((x) => x.toLowerCase() === want) || vars.find((x) => x.toLowerCase().includes(want)) || vars.find((x) => want.includes(x.toLowerCase())))) || vars[Math.floor(R() * vars.length)] || "";
  const cond = cat.fits.condition.includes(condition) ? condition : conditionFor(ownerN, R);
  let armor = ARMOR[c.class] || "light";
  const modules = [...(MODULES[c.class] || [])];
  for (const [re, fit] of VARIANT_FIT) if (re.test(v)) { if (fit.armor && cat.fits.armor.indexOf(fit.armor) > cat.fits.armor.indexOf(armor)) armor = fit.armor; for (const m of fit.add) if (!modules.includes(m)) modules.push(m); }
  const extras = (EXTRA[c.tier] || []).filter((m) => !modules.includes(m));
  if (extras.length && R() < 0.35) modules.push(extras[Math.floor(R() * extras.length)]);
  const craft = {};
  for (const [k, r] of Object.entries(CRAFT[c.class] || {})) craft[k] = between(r, R);
  const sizeTxt = c.class === "Q-ship" ? classBy("Hauler").size : c.size;
  const sr = rangeOf(sizeTxt), cr = rangeOf(c.crew);
  const ship = {
    id: shipSlug(nm), name: nm, class: c.class, tier: c.tier, variant: v, owner: ownerN,
    drive: driveFor(c, ownerN, cond, R), armor, modules: modules.filter((m) => cat.fits.modules.includes(m)), craft, condition: cond,
    crew: cr ? between(cr, R) : 0, size: sr ? `${Math.round(between(sr, R) / 5) * 5} m` : String(sizeTxt || ""), note: famousBy(nm)?.note || c.role,
  };
  if (c.class === "Q-ship") ship.cover = "Hauler";
  return ship;
}

/** What anyone outside the owner's confidence sees: a Q-ship passes as a hauler. */
export function publicShip(ship) {
  if (!ship) return null;
  return { name: String(ship.name || "").slice(0, 60), class: String(ship.cover || ship.class || "").slice(0, 40), owner: String(ship.owner || "").slice(0, 60) };
}
/** One compact roster line for the world-turn prompt. */
export function rosterLine(ship) {
  const craft = Object.entries(ship.craft || {}).map(([k, n]) => `${n} ${k}`).join(", ");
  return `${ship.name}, ${ship.class}${ship.variant ? " (" + ship.variant.toLowerCase() + ")" : ""}, ${ship.condition}${craft ? "; carries " + craft : ""}${ship.cover ? "; poses as a hauler" : ""}`;
}

// ---------- doctrine checks (the Torch Rule and Scar doctrine) ----------
// Each returns the rule broken by a piece of text, or null. Heuristic, sentence by sentence; a sentence
// that negates the act ("nobody lights a torch...") or tells history (the Battle of the Peaks) passes.
const NEG = /\b(never|nobody|no one|refus\w*|without|instead of|didn'?t|did not|won'?t|would not|wouldn'?t|not|cold|dark|safed|kept|keep|keeps|honou?r\w*|forbid\w*|unthinkable|rumou?r\w* of a threat|chemical|aerobrak\w*)\b/i;
const TORCH = /\b(torch(?:es|ed|ing)?|fusion (?:drive|torch|exhaust|engine|flame|plume)s?|main drives?|drive plume)\b/i;
const LIT = /\b(lit|light(?:s|ed|ing)?|fir(?:e|es|ed|ing)|burn(?:s|ed|ing|t)?|ignit\w*|kick\w* in|land\w*|descend\w*|brak\w*|torched|torch-?landed|hover\w*)\b/i;
const NEAR = /\b(low orbit|surface|ground|atmosphere|air|habitats?|domes?|settlements?|colon(?:y|ies)|launch fields?|landing|landed|lands|touch\w* down|descent|descend\w*|pads?|over (?:the )?(?:yards?|town|camp|valley|crater|plain)|Arcadia|Utopia|Chryse|Jezero|Hellas|Bustani|Bountiful|Zhurong|Gaia'?s Gate|Sol Nascente|Bastion station)\b/i;
const NUKE = /\b(nuclear|nukes?|nuked|warheads?|atomic)\b/i;
const NUKE_USE = /\b(fir\w*|launch\w*|detonat\w*|us(?:e|ed|ing)|struck|strike|hit|nuked|blast\w*|lobbed)\b/i;
const SHATTER = /\b(shatter\w*|blew (?:it |her |the \w+ )?apart|blown apart|blew up|blown up|broke apart|broken apart|obliterat\w*|vapori[sz]\w*|destroy\w*|explod\w*|torn apart|into debris|scattered debris)\b/i;
const HULL = /\b(ships?|hulls?|vessels?|escorts?|destroyers?|cruisers?|monitors?|tankers?|haulers?|corvettes?|frigates?|pickets?|breachers?|interdictors?|listeners?|tenders?|gunships?|couriers?|carriers?|squadrons?|fleets?|Taishan|Kestrel|Resolute|Weather Gauge|Greyhound|Mitra)\b/i;
const MOONS = /\b(Phobos|Deimos|Luna|lunar|moons?|Stickney|the Scar|cislunar|Mars orbit|orbit of Mars|high orbit|low orbit)\b/i;
const HISTORY = /Battle of the Peaks|the Peaks left|in 20[0-9]{2}|years ago|history/i;
const sentences = (t) => String(t || "").split(/(?<=[.!?;])\s+|\n+/).filter(Boolean);

// Hand tools and lamps are torches too: they never count.
const TOOL_TORCH = /\b(welding|cutting|plasma|hand|blow|acetylene|hand-?held|suit|head|pocket|electric|helmet|wrist|lamp)[- ]torch(es)?\b/gi;
export function torchBreach(text) {
  for (const s0 of sentences(text)) { const s = s0.replace(TOOL_TORCH, "tool"); if (TORCH.test(s) && LIT.test(s) && NEAR.test(s) && !NEG.test(s) && !HISTORY.test(s)) return s0.trim().slice(0, 200); }
  return null;
}
export function scarBreach(text) {
  for (const s of sentences(text)) {
    if (HISTORY.test(s) || NEG.test(s)) continue;
    if (NUKE.test(s) && NUKE_USE.test(s)) return s.trim().slice(0, 200);
    if (SHATTER.test(s) && HULL.test(s) && MOONS.test(s)) return s.trim().slice(0, 200);
  }
  return null;
}
/** [{rule: "torch"|"scar", text}] for every breach in a list of texts. */
export function doctrineBreaches(texts) {
  const out = [];
  for (const t of [].concat(texts || [])) {
    const a = torchBreach(t); if (a) out.push({ rule: "torch", text: a });
    const b = scarBreach(t); if (b) out.push({ rule: "scar", text: b });
  }
  return out;
}
export const DOCTRINE_NOTE = {
  torch: "The Torch Rule: nobody lights a fusion torch in low orbit or near the surface; landers and dropships aerobrake and land on chemical rockets.",
  scar: "Scar doctrine: nobody shatters ships near Phobos or Luna and nuclear warheads near a moon are unthinkable; fights cripple drives and radiators and end in boarding actions fought with blades.",
};
/** A deliberate, infamous breach the model owns up to: {rule, cause}. */
export function deliberateBreach(item) {
  const b = item && typeof item === "object" ? item.breach : null;
  if (!b || typeof b !== "object") return null;
  const rule = /torch/i.test(b.rule) ? "torch" : /scar|doctrine|nuke|nuclear/i.test(b.rule) ? "scar" : null;
  const cause = String(b.cause || "").trim();
  return rule && cause.length >= 8 ? { rule, cause: cause.slice(0, 200) } : null;
}
