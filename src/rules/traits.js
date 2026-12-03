import { rng } from "../core/rng.js";
// Traits with opposites (forge). A person never holds both halves of a pair.
export const TRAITS = [["Brave", "Craven"], ["Calm", "Wrathful"], ["Content", "Ambitious"], ["Diligent", "Lazy"], ["Generous", "Greedy"], ["Gregarious", "Shy"], ["Honest", "Deceitful"], ["Humble", "Arrogant"], ["Just", "Arbitrary"], ["Patient", "Impatient"], ["Trusting", "Paranoid"], ["Zealous", "Cynical"], ["Compassionate", "Callous"], ["Forgiving", "Vengeful"], ["Cautious", "Reckless"], ["Stubborn", "Fickle"]];
export const SOLO = ["Cunning", "Honorable", "Disciplined", "Charming", "Shrewd", "Scarred", "Gifted", "Restless", "Proud", "Loyal"];
export const ALL_TRAITS = [...TRAITS.flat(), ...SOLO];
export const opposite = (t) => { const p = TRAITS.find((x) => x.includes(t)); return p ? p.find((x) => x !== t) : null; };
export const conflicts = (list) => list.filter((t) => list.includes(opposite(t)));
export function validTraits(list) { const l = [...new Set(list)]; return l.length === list.length && !conflicts(l).length; }

export function pickTraits(f, role, n = 3, fixed = []) {
  const out = [...fixed];
  const pairs = rng.shuffle(TRAITS);
  if (f && f[3] === "saints" && out.length < n && !out.includes("Cynical")) out.push(rng.chance(0.6) ? "Zealous" : "Compassionate");
  if (role && role[0] === "champion" && out.length < n) out.push(rng.pick(["Brave", "Honorable", "Disciplined"]));
  if (role && role[0] === "spy" && out.length < n) out.push(rng.pick(["Cunning", "Deceitful", "Paranoid"]));
  for (const p of pairs) {
    if (out.length >= n) break;
    const t = rng.pick(p);
    if (out.some((o) => p.includes(o))) continue;
    if (f && f[3] === "saints" && t === "Cynical") continue;
    out.push(t);
  }
  if (out.length > fixed.length && out.length >= n && rng.chance(0.35)) out[n - 1] = rng.pick(SOLO.filter((s) => !out.includes(s)));
  return [...new Set(out)].slice(0, n);
}
