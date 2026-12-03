// Places, ported from the forge. [name, founded (0 = n/a), allowed groups, kind]  kind: mars|earth|phobos|orbit|wild
import { rng } from "../core/rng.js";
export const START_YEAR = 2110;
export const PL = [
  ["Zhurong Landing", 2092, ["Compact"], "mars"], ["Utopia settlements", 2093, ["Compact"], "mars"], ["Compact launch field", 2101, ["Compact"], "mars"], ["Mie watch post", 2104, ["Compact"], "mars"], ["Phlegra survey camp", 2106, ["Compact"], "mars"],
  ["Corvane Arcadia", 2093, ["Accord"], "mars"], ["Corvane prospect camp", 2106, ["Accord"], "mars"], ["Accord state colony", 2097, ["Accord"], "mars"], ["Bastion station", 2103, ["Accord", "None"], "mars"], ["Frontier Lines launch field", 2100, ["Accord", "None", "League", "Concord", "Federation"], "mars"],
  ["Federation colony", 2093, ["Federation", "None", "League", "Concord", "Bustani"], "mars"],
  ["Sol Nascente colony", 2102, ["League", "Bustani"], "mars"], ["Bustani", 2109, ["Bustani", "League", "Concord", "Federation"], "mars"], ["Concord lease", 2105, ["Concord"], "mars"],
  ["Gaia's Gate", 2099, ["Free"], "mars"], ["Noctis squatters", 2101, ["Free", "Dust"], "mars"], ["Bountiful", 2103, ["Saints"], "mars"],
  ["Deuteronilus claim camps", 2105, ["None", "Accord", "Compact", "Concord", "League"], "mars"], ["Medusae haven", 2102, ["Dust"], "mars"],
  ["Daedalia Planum", 0, ["Dust"], "wild"], ["Elysium and Cerberus Fossae", 0, ["Dust"], "wild"], ["Amazonis", 0, ["Dust"], "wild"], ["Margaritifer and Arabia Terra", 0, ["Dust"], "wild"], ["Planum Australe", 0, ["Dust"], "wild"],
  ["Phobos, Accord quarter", 2096, ["Accord"], "phobos"], ["Phobos, Compact quarter", 2096, ["Compact"], "phobos"], ["Phobos, neutral zone", 2096, ["Accord", "Compact", "Federation", "League", "Concord", "None", "Bustani"], "phobos"],
  ["Orbit (escort fleets)", 0, ["Accord", "Compact", "None"], "orbit"], ["Earth", 0, ["Accord", "Compact", "Federation", "League", "Concord", "Saints", "None", "Bustani"], "earth"],
];
export const DUST_HOME = { "The Ash band": "Medusae haven", "The Kincaids": "Daedalia Planum", "Lin's Crows": "Elysium and Cerberus Fossae", "The Varga brothers": "Amazonis", "The Okoro family": "Margaritifer and Arabia Terra", "The Cap Wolves": "Planum Australe" };
export const plBy = (n) => PL.find((p) => p[0] === n);

// The ten major settlements (canon/bible.md, "Major settlements"); the player's home is one of these.
// faction: who a resident of the colony serves by default (follows the holder).
export const SETTLEMENTS = [
  { name: "Utopia settlements", holder: "Compact (Qilian Corps)", faction: "Qilian Construction Corps", founded: 2093, pop: 6500 },
  { name: "Corvane Arcadia", holder: "Accord / Corvane", faction: "House Corvane", founded: 2093, pop: 4200 },
  { name: "Sol Nascente colony", holder: "League", faction: "Sol Nascente", founded: 2102, pop: 2400 },
  { name: "Zhurong Landing", holder: "Compact", faction: "Continental Compact (state)", founded: 2092, pop: 1800 },
  { name: "Accord state colony", holder: "Accord", faction: "Atlantic Accord (state)", founded: 2097, pop: 1500 },
  { name: "Concord lease", holder: "Concord (Khatri-Mansour)", faction: "Khatri-Mansour", founded: 2105, pop: 1200 },
  { name: "Federation colony", holder: "Federation", faction: "European Federation (state)", founded: 2093, pop: 1100 },
  { name: "Bustani", holder: "Consortium", faction: "Bustani consortium", founded: 2109, pop: 900 },
  { name: "Bountiful", holder: "Church of the New World Saints", faction: "Church of the New World Saints", founded: 2103, pop: 800 },
  { name: "Gaia's Gate", holder: "Independent", faction: "Gaia's Gate", founded: 2099, pop: 650 },
];
export const settlementBy = (n) => SETTLEMENTS.find((s) => s.name === n);

export function placesFor(f) {
  if (!f) return PL;
  if (f[1] === "Dust") return PL.filter((p) => p[0] === DUST_HOME[f[0]] || p[0] === "Medusae haven" || (f[0] === "The Okoro family" && p[0] === "Noctis squatters"));
  if (f[0] === "Bastion Defense") return PL.filter((p) => p[2].includes("Accord") && p[0] !== "Accord state colony");
  return PL.filter((p) => p[2].includes(f[1]));
}
// Oldest a Mars-born person can be at a place in a given year (-1: nobody Mars-born lives there).
export function maxMarsAge(loc, year = START_YEAR) {
  if (!loc || loc[3] === "earth" || loc[3] === "orbit") return -1;
  const yr = loc[1] || 2097;
  return Math.max(0, Math.min(year - 2092, 18 + (year - START_YEAR), year - yr));
}
export const randomPlace = (f) => rng.pick(placesFor(f));
