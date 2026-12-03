import { rng } from "../core/rng.js";
// Five skills on a 0-20 scale plus blade skill and style (forge rules).
export const SKILLS = ["Diplomacy", "Martial", "Stewardship", "Intrigue", "Learning"];
export const FOCUS = { dip: "Diplomacy", mar: "Martial", ste: "Stewardship", int: "Intrigue", lea: "Learning" };
export const BLADES = ["short sword", "sickle", "knife", "short sword and knife", "grappling (Phobos style)"];
export const SKILL_MAX = 20;
export const skillCap = (age) => (age < 14 ? 4 : age < 18 ? 9 : age < 24 ? 14 : 20);

export function rollSkills(role, age) {
  const focus = role ? role[5] : rng.pick(Object.keys(FOCUS));
  const cap = skillCap(age);
  const s = {};
  for (const k of SKILLS) s[k] = rng.int(2, 9);
  s[FOCUS[focus]] += rng.int(5, 10);
  for (const k in s) s[k] = Math.max(0, Math.min(cap, s[k]));
  let blade = rng.int(1, 8);
  if (role && ["champion", "soldier", "raider"].includes(role[0])) blade += rng.int(6, 11);
  else if (role && role[0] === "house") blade += rng.int(2, 7);
  blade = Math.max(0, Math.min(cap, blade));
  return { s, blade };
}
export function bladeStyle(role, f, loc, blade) {
  if (f && f[3] === "saints") return blade > 6 ? "knife (for work; Saints decline duels)" : "none";
  if (blade < 4) return "none to speak of";
  if (loc && loc[3] === "phobos") return "grappling (Phobos style)";
  if (role && role[0] === "raider") return rng.pick(["sickle", "knife", "short sword and knife"]);
  return rng.pick(BLADES.slice(0, 4));
}
