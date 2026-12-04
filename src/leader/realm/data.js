// Leader mode, stage L3 (territory and relations): game-rule constants. Canon facts used here come from
// canon/holdings.json and canon/source/atlas.json (who holds which district, contested Phlegra Montes and
// Deuteronilus Mensae, lawless Medusae Fossae), the bible ("Power on Mars": the Accord's claims registry on
// the Chryse plains, the Federation's at Jezero, the most trusted; "Mars culture: honor and duels"; the
// Phlegra standoff of 2106 between Compact and Corvane crews). Reach distances, costs and attitude numbers
// are game rules, not canon: see canon/OPEN_QUESTIONS.md "Leader mode L3".

// Atlas owner key -> the world power (world/data.js POWERS) that holds the ground.
export const OWNER_POWER = { Compact: "compact", "Accord/Corvane": "corvane", Federation: "federation", League: "league", Bustani: "bustani", Concord: "concord", Independent: "gaias-gate", Accord: "accord", Saints: "saints" };
// Exceptions by name (districts, settlements and outposts whose holder is a different power than the owner key says).
export const NAMED_POWER = { "Zhurong Landing": "zhurong", "Noctis squatters": "noctis", "Bastion station": "bastion", "Frontier Lines launch field": "frontier", "Medusae haven": "ash" };
// Places that belong to nobody's reach (a ruin; rival camps of unnamed prospectors).
export const NO_POWER = new Set(["Hollow (lost in the Great Storm)", "Deuteronilus claim camps"]);
// Powers without ground of their own reach from a related power's ground (they build, fly or bank for it).
export const ANCHOR_ALIAS = { qilian: ["compact"], "corvane-fleet": ["corvane"], "khatri-mansour": ["concord", "bustani"], "lisle-vandermeer": ["federation"], varuna: [] };
// Seeded contests (bible "Rush": 2106 Phlegra standoff, Compact and Corvane crews from opposite sides).
export const SEED_CLAIMANTS = { "Phlegra Montes": ["compact", "corvane"] };

// The claims registries (bible "Major settlements"): the Accord's on the Chryse plains, the Federation's at
// Jezero (the most trusted). fee: marks to file (game rule).
export const REGISTRIES = {
  accord: { id: "accord", name: "the Accord claims registry (Chryse)", short: "Chryse", power: "accord", fee: 800 },
  federation: { id: "federation", name: "the Federation claims registry (Jezero)", short: "Jezero", power: "federation", fee: 1200 },
};
export const registryName = (id) => REGISTRIES[id]?.name || "no registry (held by possession)";

export const STAGES = ["surveyed", "claimed", "held", "settled"];
export const STAGE_WORD = { surveyed: "Surveyed", claimed: "Claimed", held: "Held", settled: "Settled" };
// Actions a district change may carry (world turns and the leader's own orders).
export const ACTIONS = ["survey", "plan", "claim", "contest", "hold", "settle", "win", "withdraw"];
export const PUBLIC_ACTIONS = new Set(["claim", "contest", "hold", "settle", "win", "withdraw"]);

// Reach (km between district centres and a power's anchors). firm: held or settled ground, own settlements
// and outposts, road-linked districts; weak: claimed ground.
export const REACH = { survey: { firm: 1500, weak: 900 }, claim: { firm: 950, weak: 550 }, road: 800 };
export const SETTLE_MONTHS = 6;          // held this long before a district can be settled
export const WORLD_CHANGES = 6;          // district changes a world turn may make for other powers

// Costs of territory orders (marks; game rules).
export const COSTS = { survey: 1200, outpost: 6000, outpostMonthly: 1200, outpostMonths: 3, roadMonthly: 2000, roadKmPerMonth: 250, buyout: 12000, contestRegistry: 1500 };
export const CONTEST_METHODS = { registry: "a registry dispute", duel: "a champion duel", money: "a buyout", force: "force" };
// Force breaks the honour customs unless the cause is just (claim-jumpers, lawless ground, a broken oath).
export const FORCE_COST = { people: -2, backer: -4, holder: -20, others: -4 };

// Relations (game rules). True attitudes toward the leader (0 hostile .. 100 close) live HIDDEN in
// state.world.attitudes[from][to]; the leader sees only what envoys read (a word and a rough 5-step bar).
export const TREATY_TYPES = { trade: "Trade", "non-aggression": "Non-aggression", "mutual-aid": "Mutual aid", "quota-deal": "Quota deal", marriage: "Marriage" };
export const TREATY_STATUS = ["awaiting answer", "active", "countered", "refused", "broken", "ended"];
export const BREAK_COST = { people: -3, backer: -3, backerIfBacker: -8, renown: -5, with: -25, others: -3 };
export const ATTITUDE_LEVELS = [
  { max: 20, word: "hostile" }, { max: 40, word: "cold" }, { max: 60, word: "wary" }, { max: 80, word: "friendly" }, { max: 101, word: "warm" },
];
export const levelOf = (v) => { const i = ATTITUDE_LEVELS.findIndex((l) => v < l.max); return i < 0 ? 4 : i; }; // 0..4
export const DIPLO_ABOUT = ["treaty", "renegotiate", "envoy", "gift", "bribe", "demand", "threat", "aid", "quota"];
export const DIPLO_ANSWERS = ["accepted", "countered", "refused", "noted", "ignored"];
export const LIMITS = { dealings: 6, relationsShift: 6, diplomacy: 10, giftMax: 50000, outbox: 8 };
// Earth letters (the leader's own): the backer deliberates this long after a letter reaches Earth.
export const EARTH_DELIBERATION_DAYS = 45;
