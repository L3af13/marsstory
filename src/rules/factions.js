// Factions, ported from canon/source/forge_prototype.html.
export const BLOCS = { Accord: "Atlantic Accord", Compact: "Continental Compact", Federation: "European Federation", League: "Equatorial League", Concord: "Indian Ocean Concord" };
// [label, bloc/group, cultures, kind]   kind: state|company|house|consortium|free|saints|dust|none
export const FAC = [
  ["Atlantic Accord (state)", "Accord", ["us"], "state"], ["House Corvane", "Accord", ["us"], "house"], ["Bastion Defense", "Accord", ["us"], "company"], ["Frontier Lines", "Accord", ["us"], "company"],
  ["Continental Compact (state)", "Compact", ["cn", "cn", "cn", "ru"], "state"], ["Qilian Construction Corps", "Compact", ["cn"], "company"], ["Yutu Lunar Combine", "Compact", ["cn"], "company"],
  ["European Federation (state)", "Federation", ["eu"], "state"], ["Lisle & Vandermeer", "Federation", ["eu"], "house"], ["Aster", "Federation", ["eu"], "company"],
  ["Equatorial League (state)", "League", ["br", "id", "ke"], "state"], ["Sol Nascente", "League", ["br", "br", "id", "ke"], "company"],
  ["Indian Ocean Concord (state)", "Concord", ["in", "in", "gu", "ea"], "state"], ["Khatri-Mansour", "Concord", ["in", "gu"], "house"], ["Varuna", "Concord", ["in", "in", "ea"], "company"],
  ["Bustani consortium", "Bustani", ["br", "in", "eu", "ke", "id"], "consortium"],
  ["Gaia's Gate", "Free", ["us", "eu", "br", "ru", "in", "ke", "cn", "id"], "free"], ["Noctis squatters", "Free", ["us", "br", "ru", "ke", "eu"], "free"],
  ["Church of the New World Saints", "Saints", ["sa"], "saints"],
  ["The Ash band", "Dust", ["us", "br", "ru", "ke", "eu"], "dust"], ["The Kincaids", "Dust", ["us"], "dust"], ["Lin's Crows", "Dust", ["cn", "ru"], "dust"], ["The Varga brothers", "Dust", ["br", "us"], "dust"], ["The Okoro family", "Dust", ["ke", "ea"], "dust"], ["The Cap Wolves", "Dust", ["ru", "us", "eu"], "dust"],
  ["Unaligned", "None", ["us", "eu", "br", "ru", "in", "ke", "cn", "id", "gu", "ea"], "none"],
];
export const WEIGHT = { "Continental Compact (state)": 8, "Qilian Construction Corps": 14, "Yutu Lunar Combine": 2, "House Corvane": 14, "Atlantic Accord (state)": 6, "Bastion Defense": 4, "Frontier Lines": 4, "European Federation (state)": 4, "Lisle & Vandermeer": 2, Aster: 3, "Equatorial League (state)": 4, "Sol Nascente": 8, "Indian Ocean Concord (state)": 3, "Khatri-Mansour": 5, Varuna: 2, "Bustani consortium": 4, "Gaia's Gate": 4, "Noctis squatters": 2, "Church of the New World Saints": 4, Unaligned: 5 };
export const HOUSE_SUR = { "House Corvane": ["Corvane"], "Khatri-Mansour": ["Khatri", "Mansour", "Khatri-Mansour"], "Lisle & Vandermeer": ["Lisle", "Vandermeer"] };
export function facBy(n) {
  if (!n) return null;
  const s = String(n), l = s.toLowerCase();
  return FAC.find((f) => f[0] === s) || FAC.find((f) => l.includes(f[0].split(" (")[0].toLowerCase())) ||
    (l.length >= 4 ? FAC.find((f) => f[0].toLowerCase().includes(l)) : null) ||
    (/qilian/.test(l) ? FAC[5] : /saint|bountiful/.test(l) ? FAC.find((f) => f[3] === "saints") : /compact/.test(l) ? FAC[4] : /accord/.test(l) ? FAC[0] : /federation/.test(l) ? FAC[7] : /league/.test(l) ? FAC[10] : /concord/.test(l) ? FAC[12] : null) || null;
}
export const factionObj = (f) => f && { name: f[0], group: f[1], bloc: BLOCS[f[1]] || f[1], cultures: f[2], kind: f[3] };
