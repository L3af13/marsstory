// Leader mode (SPEC §14) data: the ten major colonies as a leader holds them, leader backgrounds,
// council seats and the limits on monthly changes. Game rules, not canon: the canon facts used here
// (who runs each colony, who backs it, which notables sit there) come from canon/colonies.json,
// canon/people.json and the bible ("Power on Mars", "Governors", "Officeholders", "Independents").
// The money and quota numbers are game abstractions (see canon/OPEN_QUESTIONS.md, "Leader mode").

// power: the world power (world/data.js POWERS) that IS the colony's government; the player's power.
// forces: other powers whose ships and garrisons answer to the colony or its backer (shown on the dashboard).
// backer: who the leader answers to. earth: their letters and demands arrive from Earth, late.
// leaders: canon notables who can be played as the colony's leader, with the title they hold.
// seats: canon notables who sit on that colony's council when someone else leads (seat -> name).
// economy: starting treasury and debt in marks, quota as a share of output (0 = no Earth quota).
export const COLONIES = {
  "Utopia settlements": { power: "compact", forces: ["qilian"], backer: { id: "earth-compact", name: "the Compact ministry on Earth", earth: true }, quotaShare: 1.1,
    leaders: [{ name: "Zhao Ming", title: "Governor of the Utopia settlements" }, { name: "Wei Lanfang", title: "Director of the Qilian Corps at Utopia" }],
    seats: { security: "Wei Lanfang", liaison: "Zhao Ming" }, treasury: 240000, debt: 60000, liaisonTitle: "Ministry liaison" },
  "Zhurong Landing": { power: "zhurong", forces: ["compact"], backer: { id: "earth-compact", name: "the Compact ministry on Earth", earth: true }, quotaShare: 1.1,
    leaders: [{ name: "Sergei Volkov", title: "Governor of Zhurong Landing" }], seats: {}, treasury: 70000, debt: 30000, liaisonTitle: "Ministry liaison" },
  "Corvane Arcadia": { power: "corvane", forces: ["corvane-fleet"], backer: { id: "corvane-earth", name: "Margaret Corvane and the House on Earth", earth: true }, quotaShare: 1.0,
    leaders: [{ name: "Julian Corvane", title: "Heir of House Corvane, master of Arcadia" }], seats: { liaison: "Daniel Reyes" }, treasury: 210000, debt: 90000, liaisonTitle: "Accord liaison" },
  "Accord state colony": { power: "accord", forces: ["bastion"], backer: { id: "earth-accord", name: "the Atlantic Accord on Earth", earth: true }, quotaShare: 1.0,
    leaders: [{ name: "Helen Okafor-Price", title: "Governor of the Accord state colony" }], seats: {}, treasury: 90000, debt: 20000, liaisonTitle: "Accord liaison" },
  "Federation colony": { power: "federation", forces: [], backer: { id: "earth-federation", name: "the European Federation on Earth", earth: true }, quotaShare: 0.9,
    leaders: [{ name: "Anouk Verhoeven", title: "Governor-commissioner and chief arbiter" }], seats: {}, treasury: 120000, debt: 10000, liaisonTitle: "Federation liaison" },
  "Sol Nascente colony": { power: "league", forces: [], backer: { id: "earth-league", name: "the Equatorial League and Sol Nascente's board on Earth", earth: true }, quotaShare: 1.0,
    leaders: [{ name: "Tomás Ribeiro-Okeke", title: "Governor of the Sol Nascente colony" }, { name: "Ana Clara Ferreira", title: "Director of Sol Nascente" }],
    seats: { security: "Kwame Asante", liaison: "Ana Clara Ferreira" }, treasury: 110000, debt: 70000, liaisonTitle: "Company liaison", altSeats: { "Ana Clara Ferreira": { liaison: "Tomás Ribeiro-Okeke" } } },
  "Bustani": { power: "bustani", forces: [], backer: { id: "league", name: "the consortium partners (Sol Nascente, Khatri-Mansour, Lisle & Vandermeer)", earth: false }, quotaShare: 0,
    leaders: [{ name: "Ifeoma Adeyemi", title: "Bustani site director" }], seats: { lifeSupport: "Arjun Khatri" }, treasury: 50000, debt: 160000, liaisonTitle: "Partners' liaison" },
  "Concord lease": { power: "concord", forces: ["khatri-mansour"], backer: { id: "earth-concord", name: "the Concord and Rajan Khatri-Mansour on Earth", earth: true }, quotaShare: 1.0,
    leaders: [{ name: "Leila Mansour", title: "Manager of the Hellas lease" }, { name: "Priya Raghunathan", title: "Governor-designate of the Concord lease" }],
    seats: { liaison: "Priya Raghunathan" }, treasury: 80000, debt: 50000, liaisonTitle: "Concord liaison", altSeats: { "Priya Raghunathan": { treasury: "Leila Mansour" } } },
  "Gaia's Gate": { power: "gaias-gate", forces: [], backer: { id: "assembly", name: "the open assembly of Gaia's Gate", earth: false }, quotaShare: 0,
    leaders: [{ name: "Rook Hale", title: "First Steward of Gaia's Gate" }], seats: {}, treasury: 9000, debt: 0, liaisonTitle: "Assembly speaker" },
  "Bountiful": { power: "saints", forces: [], backer: { id: "saints", name: "the Prophet and the Church", earth: false }, quotaShare: 0,
    leaders: [{ name: "Samuel Ashby", title: "Bishop of Bountiful" }], seats: {}, treasury: 30000, debt: 0, liaisonTitle: "Church liaison" },
};
export const COLONY_NAMES = Object.keys(COLONIES);
export const colonyInfo = (n) => COLONIES[n] || null;

// Council seats (SPEC §14 "The court"). L1 seats; L2 adds spymaster and an Undercurrent contact through
// registerSeat(). role: forge role for a generated member; manner: apparent manners to pick from.
export const SEATS = [
  { id: "lifeSupport", title: "Life-support chief", short: "Life support", role: "engineer", focus: "air, water, food and power: the chain" },
  { id: "security", title: "Security chief", short: "Security", role: "soldier", focus: "garrison, gates, threats, dustriders, rival powers' men" },
  { id: "treasury", title: "Treasurer", short: "Treasury", role: "officer", focus: "marks, debt, the store, the deuterium quota" },
  { id: "liaison", title: "Bloc liaison", short: "Liaison", role: "official", focus: "the backer, Earth's demands, the other powers' envoys" },
  { id: "faith", title: "Faith and Stewards", short: "Faith", role: "elder", focus: "the faithful, Stewards, the mood of the corridors" },
];
export const FAMILY_SEATS = [
  { id: "spouse", title: "Spouse", short: "Spouse", family: true, focus: "the household, the leader's name, marriages and alliances" },
  { id: "heir", title: "Heir", short: "Heir", family: true, focus: "the succession, the young, what comes after" },
];
// Optional seats (SPEC §14 "The court"): never seated at the start; the court (L2) appoints them.
// councilList() reads their titles from here when a save holds one.
export const OPTIONAL_SEATS = [
  { id: "spymaster", title: "Spymaster", short: "Spymaster", role: "official", optional: true, focus: "informers, rivals' agents, who is lying to the leader" },
  { id: "undercurrent", title: "Undercurrent contact", short: "Undercurrent", role: "worker", optional: true, focus: "the Undercurrent's chatter, the corridors' anger, independence talk" },
];
export const MANNERS = ["steady", "brisk", "deferential", "guarded", "eager", "dry", "warm", "formal", "blunt", "careful"];

// Custom leaders (the wizard's leader variant). fits: colonies this background fits (absent = all).
// legit: starting legitimacy {people, backer}. family: gets spouse/heir seats.
export const LEADER_BACKGROUNDS = [
  { id: "appointee", label: "Bloc appointee", blurb: "Sent from Earth with a seal and a mandate. The bloc trusts you; the colony doesn't know you yet.", title: "Governor of {c}",
    skills: { Diplomacy: 3, Stewardship: 2 }, blade: 1, marks: 900, legit: { people: 42, backer: 70 }, renown: 30,
    fits: ["Utopia settlements", "Zhurong Landing", "Accord state colony", "Federation colony", "Sol Nascente colony", "Concord lease"] },
  { id: "director", label: "Company director", blurb: "You run the works that keep the colony alive. Output is your argument, and your board is far away.", title: "Director of {c}",
    skills: { Stewardship: 4, Intrigue: 1 }, blade: 2, marks: 1200, legit: { people: 45, backer: 62 }, renown: 25,
    fits: ["Utopia settlements", "Corvane Arcadia", "Sol Nascente colony", "Bustani", "Concord lease"] },
  { id: "heir", label: "House heir", blurb: "Born to a family company that holds this ground. The name opens doors and makes enemies.", title: "Heir and master of {c}",
    skills: { Diplomacy: 3, Martial: 2 }, blade: 6, marks: 2500, legit: { people: 38, backer: 66 }, renown: 40, family: true,
    fits: ["Corvane Arcadia", "Concord lease", "Federation colony"] },
  { id: "steward", label: "Elected steward", blurb: "The assembly chose you, and it can unchoose you. Nobody on Earth signed your appointment.", title: "First Steward of {c}",
    skills: { Diplomacy: 2, Stewardship: 2, Martial: 1 }, blade: 4, marks: 120, legit: { people: 68, backer: 60 }, renown: 18,
    fits: ["Gaia's Gate", "Sol Nascente colony", "Bustani"] },
  { id: "council", label: "Council choice", blurb: "A compromise the council could live with. Everyone thinks you owe them.", title: "Chair of the {c} council",
    skills: { Diplomacy: 2, Intrigue: 2, Learning: 1 }, blade: 2, marks: 400, legit: { people: 52, backer: 52 }, renown: 15,
    fits: ["Sol Nascente colony", "Bountiful", "Gaia's Gate", "Federation colony", "Bustani"] },
  { id: "bishop", label: "Bishop", blurb: "Called by the Prophet to keep the stores and the souls of Bountiful. Saints refuse duels; you refuse more than that.", title: "Bishop of {c}",
    skills: { Diplomacy: 2, Stewardship: 3, Learning: 1 }, blade: 0, marks: 60, legit: { people: 64, backer: 70 }, renown: 20, family: true, fits: ["Bountiful"] },
];
export const CUSTOM_LEADER = { id: "custom", label: "Write my own", blurb: "Describe how you came to lead; the storyteller fits it into canon.", title: "Leader of {c}",
  skills: { Diplomacy: 2, Stewardship: 2 }, blade: 3, marks: 500, legit: { people: 50, backer: 50 }, renown: 15 };
export const leaderBackgroundBy = (id) => LEADER_BACKGROUNDS.find((b) => b.id === id) || (id === "custom" ? CUSTOM_LEADER : null);
export const leaderBackgroundFits = (b, colony) => !b || !b.fits || b.fits.includes(colony);
export const LEADER_AGE_MIN = 21;

// Limits on what one month's resolution may change (clamps). Deltas beyond these are cut.
export const LEADER_LIMITS = {
  airReserveDays: 25, waterReserveDays: 25, foodLocalPct: 8, powerPct: 20, stability: 10, deuterium: 0.6, populationPct: 4, garrisonPct: 25,
  groupMood: 12, legitimacy: 10, treasuryPct: 35, treasuryMin: 15000, debtPct: 35, debtMin: 15000, quota: 0.5,
  projects: 6, projectMonths: 36, orders: 40, orderLen: 600, scenes: 2, reports: 8, letters: 3, envoys: 3, seeds: 6,
};
// A month without these is not a leader reply.
export const STATUSES = ["done", "partial", "failed", "ongoing"];
