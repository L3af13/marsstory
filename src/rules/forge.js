// The forge: deterministic person skeletons, families and the player's circle.
// Ported from canon/source/forge_prototype.html (rules engine), DOM-free.
// env = { people: [{name, age, faction, role, location}], year }  (canon notables + everyone in the save)
import { rng } from "../core/rng.js";
import { uid } from "../core/ids.js";
import { FAC, BLOCS, WEIGHT, HOUSE_SUR, facBy } from "./factions.js";
import { PL, plBy, placesFor, maxMarsAge, START_YEAR } from "./places.js";
import { ROLES, roleBy, roleByLabel, roleFits } from "./roles.js";
import { pickTraits } from "./traits.js";
import { rollSkills, bladeStyle, SKILLS } from "./skills.js";
import { pickName, uniqueName, surnameOf, N } from "./names.js";

export const RELS = ["rival", "ally", "sworn enemy", "creditor", "debtor", "retainer", "patron", "lover", "friend", "former comrade", "sibling", "child", "cousin", "spouse", "parent", "crewmate", "boss"];
const usedNames = (env) => new Set((env.people || []).map((p) => p.name));
const yearOf = (env) => env.year || START_YEAR;
const weighted = (list) => rng.weighted(list, (f) => WEIGHT[f[0]] || 1);

function chooseFaction(o, env) {
  if (o.faction) { const f = facBy(o.faction); if (f) return f; }
  const tie = o.tie;
  if (tie && ["sibling", "child", "cousin", "spouse", "retainer", "parent"].includes(o.rel)) { const f = facBy(tie.faction); if (f) return f; }
  const role = o.role && roleBy(o.role);
  return weighted(FAC.filter((f) => !role || roleFits(role, f)));
}
function chooseRole(o, f) {
  if (o.role) { const r = roleBy(o.role) || roleByLabel(o.role); if (r && roleFits(r, f)) return r; }
  if (o.roles) { const ok = o.roles.map(roleBy).filter((r) => r && roleFits(r, f)); if (ok.length) return rng.pick(ok); }
  return rng.pick(ROLES.filter((r) => r[0] !== "child" && roleFits(r, f)));
}
function chooseLoc(o, f, role, born, env) {
  if (o.location && plBy(o.location)) return plBy(o.location);
  let ok = placesFor(f);
  if (role[0] === "dock") ok = ok.filter((p) => p[3] === "phobos");
  else ok = ok.filter((p) => p[3] !== "phobos" || rng.chance(0.15));
  if (born === "Mars") ok = ok.filter((p) => maxMarsAge(p, yearOf(env)) > 0);
  if (role[0] !== "official" && role[0] !== "house") ok = ok.filter((p) => p[3] !== "earth" || rng.chance(0.1));
  return rng.pick(ok.length ? ok : placesFor(f));
}
function ageRange(o, role, born, loc, env) {
  let lo = role[2], hi = role[3];
  if (o.ageMin != null) lo = Math.max(lo, o.ageMin);
  if (o.ageMax != null) hi = Math.min(hi, o.ageMax);
  const tie = o.tie, rel = o.rel;
  if (tie && tie.age) {
    if (rel === "child") { hi = Math.min(hi, tie.age - 17); lo = Math.min(lo, hi); }
    if (rel === "parent") { lo = Math.max(lo, tie.age + 17); hi = Math.max(lo, Math.min(hi + 15, tie.age + 45)); }
    if (rel === "sibling") { lo = Math.max(lo, tie.age - 12); hi = Math.min(hi, tie.age + 12); }
    if (rel === "spouse") { lo = Math.max(lo, tie.age - 10); hi = Math.min(hi, tie.age + 10); }
  }
  if (born === "Mars") hi = Math.min(hi, maxMarsAge(loc, yearOf(env)));
  if (hi < lo) { if (born === "Mars") lo = Math.max(0, Math.min(lo, hi)); else hi = lo; }
  return [Math.max(0, lo), Math.max(0, hi)];
}

// One person. o: {faction, role (id or label), roles:[ids], location, gender, born, ageMin, ageMax, age,
//                 tie: {name, age, faction}, rel, surname, cult, family, name, ring, relation}
export function skeleton(o = {}, env = {}) {
  const issues = [];
  const year = yearOf(env);
  const used = env._used || usedNames(env);
  const f = chooseFaction(o, env);
  let role = chooseRole(o, f);
  let born = o.born || "";
  let loc = chooseLoc(o, f, role, born, env);
  if (!born) { const m = maxMarsAge(loc, year); born = m >= role[2] && rng.chance(role[0] === "child" ? 0.9 : 0.25) ? "Mars" : "Earth"; if (role[0] === "child" && m >= 2) born = "Mars"; }
  if (born === "Mars" && maxMarsAge(loc, year) < 0) { issues.push("Mars-born can't live on Earth or in orbit; placed on Mars instead"); loc = rng.pick(placesFor(f).filter((p) => maxMarsAge(p, year) > 0)) || plBy("Utopia settlements"); }
  let [lo, hi] = ageRange(o, role, born, loc, env);
  if (born === "Mars" && lo > maxMarsAge(loc, year)) { issues.push(`Mars-born at ${loc[0]} can be at most ${maxMarsAge(loc, year)}; made Earth-born instead`); born = "Earth"; [lo, hi] = ageRange(o, role, "Earth", loc, env); }
  const age = o.age != null ? o.age : rng.int(lo, Math.max(lo, hi));
  if (born === "Mars" && age >= 14 && role[0] === "child") role = roleBy("worker");
  if (age < 14 && role[0] !== "child") role = roleBy("child");
  const gender = o.gender || rng.pick(["Woman", "Man"]);
  const cult = o.cult || rng.pick(f[2]);
  const famSur = o.surname || (o.tie && ["sibling", "child", "cousin", "parent"].includes(o.rel) ? surnameOf(o.tie.name) : "") || (role[0] === "house" && HOUSE_SUR[f[0]] ? rng.pick(HOUSE_SUR[f[0]]) : "");
  const name = o.name || uniqueName(() => pickName(cult, gender, born, f, famSur), used);
  const sk = rollSkills(role, age);
  return {
    id: uid("p"), name, gender, age, born, faction: f[0], bloc: BLOCS[f[1]] || f[1], role: role[1], roleId: role[0], location: loc[0],
    traits: pickTraits(f, role), skills: sk.s, blade: sk.blade, bladeStyle: bladeStyle(role, f, loc, sk.blade),
    tie: o.tie ? { person: o.tie.name, as: o.rel } : null, relation: o.relation || o.rel || "", ring: o.ring || "colony",
    family: o.family || null, issues,
  };
}

// A family: head, spouse and children (forge Family mode).
export function family(o = {}, env = {}) {
  env = { ...env, _used: env._used || usedNames(env) };
  const year = yearOf(env);
  let head = skeleton(o, env);
  for (let t = 0; t < 8 && (head.location.startsWith("Orbit") || head.roleId === "dock"); t++) head = skeleton(o, env);
  const f = facBy(head.faction); const loc = plBy(head.location); const famId = uid("f");
  head.family = { id: famId, rel: "head" };
  if (head.age < 24) head.age = rng.int(28, 46);
  const sur = surnameOf(head.name); const out = [head];
  const sg = head.gender === "Woman" ? "Man" : "Woman"; const sAge = Math.max(20, head.age + rng.int(-8, 8));
  const sCult = rng.chance(0.75) && !(N[f[2][0]] && N[f[2][0]].east) ? null : rng.pick(f[2]);
  const sRole = head.roleId === "house" ? roleBy("house") : rng.pick(ROLES.filter((r) => r[0] !== "child" && r[0] !== "house" && r[2] <= sAge && roleFits(r, f))) || roleBy("worker");
  out.push(skeleton({ faction: f[0], role: sRole[0], location: loc[0], born: "Earth", age: sAge, gender: sg, cult: sCult || undefined, surname: sCult ? undefined : sur, family: { id: famId, rel: "spouse" } }, env));
  const n = o.kids == null ? rng.int(1, 3) : o.kids;
  const arrive = loc[3] === "mars" || loc[3] === "phobos" ? Math.max(loc[1] || 2097, year - rng.int(3, 16)) : null;
  const minP = Math.min(head.age, sAge); const kLo = Math.max(0, minP - 44), kHi = Math.min(minP - 18, 30);
  for (let i = 0; i < n; i++) {
    if (kHi < kLo) break;
    const age = rng.int(kLo, kHi); const mars = arrive && age <= year - arrive;
    const isHouse = head.roleId === "house";
    const cand = ROLES.filter((r) => r[0] !== "child" && r[2] <= age && roleFits(r, f) && (isHouse || r[0] !== "house"));
    const role = age < 14 ? roleBy("child") : isHouse && rng.chance(0.6) ? roleBy("house") : cand.length ? rng.pick(cand) : roleBy("worker");
    out.push(skeleton({ faction: f[0], role: role[0], location: loc[0], born: mars ? "Mars" : "Earth", age, surname: sur, family: { id: famId, rel: age < 18 ? "child" : "adult child" } }, env));
  }
  return out;
}

// Which roles a crewmate of each job tends to have.
const JOB_ROLES = { crawler: ["worker", "pilot", "engineer"], ice: ["worker", "engineer"], greenhouse: ["worker", "engineer", "saint"], lifesupport: ["engineer", "medic"], security: ["soldier", "champion"], salvage: ["salvager", "engineer", "pilot"], hauling: ["pilot", "worker"], custom: ["worker", "engineer", "pilot"] };
const BOSS_ROLES = ["crew", "officer", "elder"];

// The player's circle: 6-8 skeletons tied to the player. Details come from the storyteller.
// player: {name, age, born, gender, homeColony, faction, job:{id}, background:{id, contacts:[{rel, role, faction?, location?, note}]}}
export function circle(player, env = {}) {
  env = { ...env, _used: env._used || usedNames(env) };
  env._used.add(player.name);
  const year = yearOf(env);
  const home = player.homeColony; const f = facBy(player.faction) || facBy("Unaligned");
  const me = { name: player.name, age: player.age, faction: f[0] };
  const jobRoles = JOB_ROLES[player.job?.id] || JOB_ROLES.custom;
  const saint = f[3] === "saints";
  const out = [];
  const add = (o, relation) => { const s = skeleton({ ring: "circle", relation, ...o }, env); s.relation = relation; out.push(s); return s; };
  // boss
  add({ faction: f[0], roles: saint ? ["elder", "crew"] : BOSS_ROLES, location: home, born: "Earth", tie: me, rel: "boss" }, "boss");
  // crewmates
  const nCrew = rng.int(2, 3);
  for (let i = 0; i < nCrew; i++) add({ faction: f[0], roles: saint ? ["saint", "engineer"] : jobRoles, location: home, tie: me, rel: "crewmate", ageMin: 16 }, "crewmate");
  // family
  if (player.born === "Mars" || player.age < 22) {
    add({ faction: f[0], location: home, born: "Earth", roles: saint ? ["saint", "elder"] : jobRoles.concat(["worker", "engineer", "medic"]), tie: me, rel: "parent", surname: surnameOf(player.name), ageMin: player.age + 17 }, "parent");
  } else {
    const r = rng.pick(["sibling", "sibling", "spouse", "cousin"]);
    add({ faction: f[0], location: home, roles: saint ? ["saint"] : jobRoles.concat(["worker", "engineer", "medic"]), tie: me, rel: r, born: "Earth" }, r);
  }
  // rival
  add({ faction: f[0], roles: jobRoles.concat(["crew", "soldier"]), location: home, tie: me, rel: "rival", ageMin: Math.max(16, player.age - 10), ageMax: player.age + 12 }, "rival");
  // background contacts (debt holder, old comrade, estranged kin...)
  for (const c of player.background?.contacts || []) {
    if (out.length >= 8) break;
    add({ faction: c.faction || f[0], roles: c.roles, role: c.role, location: c.location || home, tie: me, rel: c.rel, born: c.born, surname: c.kin ? surnameOf(player.name) : undefined }, c.rel);
  }
  // a friend if the circle is small
  while (out.length < 6) add({ faction: f[0], location: home, tie: me, rel: "friend", roles: jobRoles.concat(["medic", "engineer", "pilot"]) }, "friend");
  return out.slice(0, 8);
}

// ---------- forge storyteller prompt and checks (Forge tab, Phase 4; also used for new people) ----------
export function forgePrompt(sk, idea, { canonDigest = "", peopleDigest = "" } = {}) {
  return `You are the storyteller for a hard sci-fi Mars story game. Write the people below so they fit this canon exactly.

CANON
${canonDigest}

EXISTING PEOPLE (the only names you may use for ties outside this batch)
${peopleDigest}

SKELETONS (fixed by the rules; do not change name, gender, age, born, faction, role, location or traits)
${JSON.stringify(sk.map((s) => ({ key: s.id, name: s.name, gender: s.gender, age: s.age, born: s.born, faction: s.faction, role: s.role, location: s.location, traits: s.traits, blade_skill_0_20: s.blade, blade_style: s.bladeStyle, tie: s.tie, family: s.family })), null, 1)}
${sk.some((s) => s.family) ? "\nThese skeletons are one family (same family id). Make their histories agree with each other." : ""}
${idea ? `\nTHE PLAYER'S IDEA: ${idea}` : ""}

RULES
- Age, place and origin must make sense: a Mars-born person was born on Mars in or after their settlement's founding; an Earth-born adult came to Mars at some point.
- Saints do not duel. Dustriders hold no bloc posts. Firearms are rare and remarkable.
- Each person gets one or two hooks to people in EXISTING PEOPLE or in this batch, using exact names. If a skeleton has a tie, its first hook must be that tie.
- Concise and concrete. No purple prose. Each text field 1-3 sentences.

Return ONLY a JSON array, one object per skeleton, in order:
[{"key":"...","personality":"...","appearance":"...","backstory":"...","family_history":"...","reputation":"what people say of them in public","allegiances":{"public":"who they openly serve","hidden":"a secret loyalty or empty string"},"goal":"...","secret":"...","hooks":[{"person":"exact name","tie":"short description"}]}]`;
}
export function forgeCheck(sk, out, knownNames = []) {
  const errs = []; if (!Array.isArray(out)) return ["not an array"];
  const names = new Set([...knownNames, ...sk.map((s) => s.name)]);
  sk.forEach((s, i) => {
    const o = out.find((x) => x && x.key === s.id) || out[i]; if (!o) { errs.push(`missing ${s.name}`); return; }
    for (const k of ["personality", "appearance", "backstory", "family_history", "reputation", "goal", "secret"]) if (!o[k] || typeof o[k] !== "string") errs.push(`${s.name}: missing ${k}`);
    if (!o.allegiances || typeof o.allegiances.public !== "string") errs.push(`${s.name}: missing allegiances`);
    if (!Array.isArray(o.hooks) || !o.hooks.length) errs.push(`${s.name}: no hooks`); else for (const h of o.hooks) if (!names.has(h.person)) errs.push(`${s.name}: hook to unknown person "${h.person}"`);
    if (s.tie && o.hooks && o.hooks[0] && o.hooks[0].person !== s.tie.person) errs.push(`${s.name}: first hook must be ${s.tie.person}`);
    if (/\b(Saint|New World)/.test(s.faction) && /\bduel(l)?ed\b|\bchampion\b/i.test((o.backstory || "") + (o.reputation || ""))) errs.push(`${s.name}: Saints decline duels`);
  });
  return errs;
}
export { SKILLS };
