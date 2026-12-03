// Phase 2 world data: the powers of Mars and Earth, their goals, the hidden clocks and the
// interest groups inside each colony. Every goal and grudge here is condensed from canon/bible.md
// (section names in comments). Nothing in this file is ever shown in the UI.

// ---- powers -------------------------------------------------------------------------------
// kind: colony | house | company | bloc-colony | free | faith | band | earth
// seat: where the power sits (a canon place, a region, or "Earth"/"Phobos"/"orbit").
export const POWERS = [
  // Compact ("Houses and people: Governors/Officeholders", "Power on Mars", "Dustriders")
  { id: "compact", name: "Continental Compact on Mars (Utopia ministry)", kind: "bloc-colony", bloc: "Compact", seat: "Utopia settlements", leaders: ["Zhao Ming"],
    goals: ["Fill the Compact's deuterium quotas", "Hold Utopia's ice and win the Phlegra glaciers from Corvane", "Keep the Compact quarter of Phobos", "See Lin's Crows (Compact deserters) dead, quietly", "Prove the Compact came first (Li An, the 2092 marker stones)"],
    resources: { garrison: 300, crawlers: 12, launchField: "Compact launch field", escorts: "Yutu" }, plan: "Meet quotas, hold Phlegra, hunt the Crows without embarrassing the bloc." },
  { id: "qilian", name: "Qilian Construction Corps", kind: "company", bloc: "Compact", seat: "Utopia settlements", leaders: ["Wei Lanfang", "Gao Shan"],
    goals: ["Keep real power in Utopia with the Corps rather than the ministry's governor", "Build and garrison the Compact's settlements", "Hold the Phlegra survey camp; win claim duels with Corps champions"],
    resources: { soldierBuilders: 300, champion: "Gao Shan" }, plan: "Build, garrison, and let the governor take the blame." },
  { id: "zhurong", name: "Zhurong Landing administration", kind: "bloc-colony", bloc: "Compact", seat: "Zhurong Landing", leaders: ["Sergei Volkov"],
    goals: ["Matter again: the most prestigious post on Mars with no real power", "Guard the 2092 marker stones, a target for anyone wanting to embarrass the Compact"],
    resources: { detachment: 60, roadTrains: "to Utopia" }, plan: "Petition, resent, guard the monument." },
  // Accord and House Corvane ("Dynasties", "Governors", "Power on Mars", "Rush: Phlegra standoff")
  { id: "corvane", name: "House Corvane at Arcadia", kind: "house", bloc: "Accord", seat: "Corvane Arcadia", leaders: ["Julian Corvane", "Tobias Rourke"],
    goals: ["Win the Phlegra glaciers", "Hold Arcadia as his own, free of the Accord's leash", "Win the succession over Cassia in Margaret's eyes", "Keep debt-bound workers on shift despite rising labour anger", "Stop Bustani luring workers away; dispute Li An's 'firstborn' claim with Eli Navarro"],
    resources: { crawlers: 18, bastionContract: 180, champion: "Tobias Rourke", pad: "private" }, plan: "Push at Phlegra with Rourke, squeeze output, look decisive for Margaret." },
  { id: "corvane-fleet", name: "Corvane tanker escort fleet", kind: "house", bloc: "Accord", seat: "Phobos", leaders: ["Cassia Corvane"],
    goals: ["Win the succession over her brother Julian", "Keep the fleet loyal to her and the tanker runs through Phobos in her hands", "Let Julian look reckless to Margaret"],
    resources: { escortShips: "several", tankers: "the Corvane tanker runs" }, plan: "Guard the tankers, court Margaret, wait for Julian to stumble." },
  { id: "corvane-earth", name: "Margaret Corvane (House Corvane, Earth)", kind: "earth", bloc: "Accord", seat: "Earth", leaders: ["Margaret Corvane"],
    goals: ["Decide between her two heirs", "Keep the family purse and the house's honour"],
    resources: { purse: "the family's money" }, plan: "Read the reports, months behind events, and weigh Julian against Cassia." },
  { id: "accord", name: "Accord state colony (Chryse)", kind: "bloc-colony", bloc: "Accord", seat: "Accord state colony", leaders: ["Helen Okafor-Price", "Daniel Reyes"],
    goals: ["Rein in Corvane without the force to do it", "Hold the claims registry and the naval depot", "Watch Bountiful next door", "Keep eyes inside Arcadia through Daniel Reyes"],
    resources: { marines: 120, registry: "claims registry", depot: "naval depot" }, plan: "Paper, registry rulings and Reyes's reports; ask Earth for leverage." },
  { id: "bastion", name: "Bastion Defense (Mars)", kind: "company", bloc: "Accord", seat: "Bastion station", leaders: ["Marcus Vell"],
    goals: ["Sell security to anyone who pays", "Hunt dustriders for bounty; the price on Mateo Varga", "Keep the Amazonis route profitable"],
    resources: { contractors: 120, arcadiaContract: 180, guns: "the largest stock outside bloc militaries" }, plan: "Patrol the Amazonis route, collect bounties, renew contracts." },
  { id: "frontier", name: "Frontier Lines", kind: "company", bloc: "Accord", seat: "Frontier Lines launch field", leaders: [],
    goals: ["Keep the convoy schedule ('Frontier day')", "Collect on thousands of passage debts", "Run most cargo handling on Phobos"],
    resources: { escortFleet: "the largest merchant fleet on the Mars run", launchField: "Frontier Lines launch field" }, plan: "Ready the field and Phobos for the next convoy." },
  // Federation ("Governors", "Houses Lisle and Vandermeer", "Phobos")
  { id: "federation", name: "Federation colony (Jezero)", kind: "bloc-colony", bloc: "Federation", seat: "Federation colony", leaders: ["Anouk Verhoeven"],
    goals: ["Guard neutrality, her only power", "Keep arbitration (Phobos neutral zone) trusted", "Keep the most trusted claims registry; certify deuterium reserves"],
    resources: { monitors: 50, arbiters: "Phobos neutral zone" }, plan: "Arbitrate what is brought; never take a side in public." },
  { id: "lisle-vandermeer", name: "Lisle & Vandermeer", kind: "house", bloc: "Federation", seat: "Federation colony", leaders: ["Theodore Lisle", "Pieter Vandermeer"],
    goals: ["Decide who gets credit; every house owes Lisle something", "Decide what counts as an accident (insurance)", "A long-term stake in Bustani's land (Pieter's risk)"],
    resources: { marks: "the most trusted marks on Mars" }, plan: "Lend carefully, call in favours, back Bustani quietly." },
  // League, Concord, Bustani ("Bustani", "Houses Khatri and Mansour", "Governors")
  { id: "league", name: "Sol Nascente colony (League)", kind: "bloc-colony", bloc: "League", seat: "Sol Nascente colony", leaders: ["Tomás Ribeiro-Okeke", "Ana Clara Ferreira", "Kwame Asante"],
    goals: ["A fair share for the latecomers: deals, buyouts, pressure on weak claims", "Drive Bustani as the homeland the Partition denied them", "Hold the equatorial launch corridor"],
    resources: { militia: 200, launch: "launch crews" }, plan: "Feed Bustani, drill the militia, look for weak claims." },
  { id: "concord", name: "Concord lease (Hellas)", kind: "bloc-colony", bloc: "Concord", seat: "Concord lease", leaders: ["Priya Raghunathan", "Leila Mansour"],
    goals: ["A real Concord colony, not a lease", "Pressure weak claims (Deuteronilus)", "Leila against Raghunathan; Leila against her cousin Arjun"],
    resources: { contractSecurity: 70, mercenaries: "well-equipped" }, plan: "Buy, build fast, push at Deuteronilus." },
  { id: "khatri-mansour", name: "Khatri-Mansour (Bustani works)", kind: "house", bloc: "Concord", seat: "Bustani", leaders: ["Arjun Khatri", "Rajan Khatri-Mansour"],
    goals: ["Finish Bustani's power plant: Arjun's reputation rides on it", "Poach workers from everyone", "The cousins' feud (Arjun against Leila)"],
    resources: { builders: "fast crews" }, plan: "Build fast, hire away good hands, outshine Leila." },
  { id: "bustani", name: "Bustani consortium", kind: "colony", bloc: "Bustani", seat: "Bustani", leaders: ["Ifeoma Adeyemi", "Pieter Vandermeer"],
    goals: ["Workers and money: costs keep rising", "Hold four partners and a thousand workers together", "Raise the next roof section; survive accidents and possible sabotage"],
    resources: { siteSecurity: 40, workers: 900 }, plan: "Keep the cranes moving and the partners paying." },
  // Independents ("Gaia's Gate", "Church of the New World Saints", "Noctis squatters")
  { id: "gaias-gate", name: "Gaia's Gate", kind: "free", bloc: "Independent", seat: "Gaia's Gate", leaders: ["Rook Hale"],
    goals: ["Survive", "Stay independent: never sign with a bloc or company", "Trade with the Kincaids and the Noctis squatters"],
    resources: { watch: "volunteer watch, everyone a blade", reserves: "deep" }, plan: "Keep the tubes sealed, the assembly open and the trade quiet." },
  { id: "saints", name: "Bountiful (Church of the New World Saints)", kind: "faith", bloc: "Saints", seat: "Bountiful", leaders: ["Nathaniel Brandt", "Samuel Ashby"],
    goals: ["Be left alone", "Keep their stores (largest reserves per person on Mars)", "Refuse duels without being shut out", "Keep their land and labour from the companies"],
    resources: { reserves: "largest per person on Mars", watch: "volunteer, declines duels" }, plan: "Work, tithe, keep the stores, keep their heads down." },
  { id: "noctis", name: "Noctis squatters", kind: "free", bloc: "Independent", seat: "Noctis squatters", leaders: [],
    goals: ["Defend their place as the lines close", "Trade quietly with dustriders and Gaia's Gate"], resources: { people: 120 }, plan: "Hide in the maze, trade, hold." },
  { id: "varuna", name: "Varuna relays", kind: "company", bloc: "Concord", seat: "Phobos", leaders: [],
    goals: ["Everyone's messages pass through Varuna: sell priority, keep secrets"], resources: { relays: "relay time" }, plan: "Meter bandwidth, sell priority." },
  // Dustriders ("Dustriders", "Houses and people: Dustrider bands")
  { id: "ash", name: "The Ash band", kind: "band", bloc: "Dust", seat: "Medusae haven", leaders: ["Mother Ash"],
    goals: ["Loot and survival", "Fence goods through the Undercurrent", "Keep the bands from feuding (Mother Ash is their elder)"], resources: { rovers: "converted crawlers", haven: "Medusae Fossae" }, plan: "Raid lightly, fence, keep the haven hidden." },
  { id: "kincaids", name: "The Kincaids", kind: "band", bloc: "Dust", seat: "Daedalia Planum", leaders: ["Ben Kincaid"],
    goals: ["Loot and survival for the clan", "Trade with Gaia's Gate and the squatters"], resources: { crawlers: 3 }, plan: "Roll slow, raid claim camps, trade." },
  { id: "crows", name: "Lin's Crows", kind: "band", bloc: "Dust", seat: "Cerberus Fossae", leaders: ["Lin Jun"],
    goals: ["Survive the Compact's quiet hunt", "Loot"], resources: { deserters: "trained" }, plan: "Move often, hit Compact road trains, never stay." },
  { id: "vargas", name: "The Varga brothers", kind: "band", bloc: "Dust", seat: "Amazonis", leaders: ["Mateo Varga", "Rafa Varga"],
    goals: ["Strike the Bastion route in stolen thrummers", "Get paid (rumour: a company pays them to hit its rivals)", "Stay ahead of Bastion's bounty"], resources: { thrummers: "stolen" }, plan: "Hit and run on the Amazonis route." },
  { id: "okoro", name: "The Okoro family", kind: "band", bloc: "Dust", seat: "Margaritifer", leaders: ["Grace Okoro"],
    goals: ["Smuggle more than raid", "Survive"], resources: {}, plan: "Run contraband between Margaritifer and Arabia Terra." },
  { id: "cap-wolves", name: "The Cap Wolves", kind: "band", bloc: "Dust", seat: "Planum Australe", leaders: [],
    goals: ["Stay hidden in the south polar ice", "Raid ice crews"], resources: {}, plan: "Stay a story." },
  // Earth blocs ("Earth and the blocs", "Why Mars matters"): want fuel; act only through orders months later.
  { id: "earth-accord", name: "Atlantic Accord (Earth)", kind: "earth", bloc: "Accord", seat: "Earth", leaders: [],
    goals: ["Fuel: Mars deuterium for the fleets", "Keep Corvane and the contractors on the leash", "Beat the Compact without open war"], resources: {}, plan: "Lean on Corvane through Okafor-Price." },
  { id: "earth-compact", name: "Continental Compact (Earth)", kind: "earth", bloc: "Compact", seat: "Earth", leaders: [],
    goals: ["Fuel quotas met", "Phobos held", "Deserters punished quietly"], resources: {}, plan: "Set quotas, send garrison rotations." },
  { id: "earth-federation", name: "European Federation (Earth)", kind: "earth", bloc: "Federation", seat: "Earth", leaders: [],
    goals: ["The armed referee: legitimacy through arbitration", "Fuel for its share"], resources: {}, plan: "Fund arbiters, keep monitors and escorts on the run." },
  { id: "earth-league", name: "Equatorial League (Earth)", kind: "earth", bloc: "League", seat: "Earth", leaders: [],
    goals: ["The next frontier will be different: a real share of Mars", "Bustani"], resources: {}, plan: "Keep paying for Sol Nascente and Bustani." },
  { id: "earth-concord", name: "Indian Ocean Concord (Earth)", kind: "earth", bloc: "Concord", seat: "Earth", leaders: [],
    goals: ["A real colony on Mars", "Fuel and fast money"], resources: {}, plan: "Buy and build; hold the Khatri-Mansour feud together." },
];
export const powerBy = (id) => POWERS.find((p) => p.id === id);
export const isEarthPower = (p) => p && (p.kind === "earth" || p.seat === "Earth");

// ---- clocks: slow hidden countdowns. fill: what happens when full (the world turn resolves it). ----
export const CLOCKS = [
  { id: "corvane-succession", label: "Margaret Corvane chooses between Julian and Cassia", ticks: 1, max: 12, where: "Corvane Arcadia", fill: "Margaret names an heir; the other sibling reacts.", rumour: "Talk in Arcadia that word from the matriarch on Earth is coming about the succession." },
  { id: "arcadia-labour", label: "Debt-worker anger at Corvane Arcadia becomes a strike", ticks: 3, max: 10, where: "Corvane Arcadia", fill: "A strike or slowdown at Arcadia.", rumour: "Shifts at Arcadia are slowing; some crews are talking about stopping work." },
  { id: "accord-leash", label: "Okafor-Price moves to rein in Corvane", ticks: 2, max: 10, where: "Accord state colony", fill: "A registry ruling, audit or order aimed at Corvane.", rumour: "The Chryse registry is said to be looking hard at Corvane's claims." },
  { id: "phlegra", label: "The Phlegra glacier standoff comes to a claim fight", ticks: 4, max: 10, where: "Phlegra Montes", fill: "A claim duel or a clash at Phlegra.", rumour: "Blades were drawn on the Phlegra glacier line, they say." },
  { id: "crows-hunt", label: "The Compact closes in on Lin's Crows", ticks: 2, max: 8, where: "Cerberus Fossae", fill: "A Qilian strike on the Crows, won or botched.", rumour: "Corps rovers were seen out past Cerberus Fossae, running dark." },
  { id: "varga-bounty", label: "Bastion's hunt for Mateo Varga", ticks: 2, max: 8, where: "Amazonis", fill: "Bastion corners or loses the Vargas.", rumour: "Bastion raised the price on the Varga brothers again." },
  { id: "bustani-money", label: "Bustani's costs outrun its financing", ticks: 3, max: 10, where: "Bustani", fill: "A funding crisis, a new partner, or a stake sold.", rumour: "Pay at Bustani came late this month." },
  { id: "km-feud", label: "The Khatri-Mansour feud breaks into the open", ticks: 3, max: 10, where: "Bustani", fill: "Leila and Arjun clash publicly; Rajan must answer from Earth.", rumour: "Khatri crews and Mansour people had words, and more than words." },
  { id: "concord-colony", label: "The Concord moves for a colony of its own", ticks: 1, max: 10, where: "Concord lease", fill: "A Concord bid for new ground.", rumour: "Concord surveyors are said to be pricing ground outside Hellas." },
  { id: "deuteronilus", label: "Rival claim camps at Deuteronilus come to blades", ticks: 3, max: 8, where: "Deuteronilus claim camps", fill: "A claim fight at the Deuteronilus camps.", rumour: "A claim fight at the Deuteronilus camps left someone dead." },
  { id: "bountiful-pressure", label: "Pressure on Bountiful's stores and land", ticks: 1, max: 10, where: "Bountiful", fill: "A company or the Accord colony leans on Bountiful.", rumour: "Someone is leaning on Bountiful to sell from its stores." },
  { id: "phobos-tension", label: "An incident between the quarters on Phobos", ticks: 2, max: 12, where: "Phobos", fill: "A dockside fight or seizure in Stickney.", rumour: "A fight in the Stickney transfer zone; the arbiters are involved." },
  { id: "dust-season", label: "Dust storm season builds", ticks: 0, max: 6, fill: "A regional storm grounds flights and cuts solar power.", auto: true },
  { id: "convoy", label: "The next Frontier convoy arrives", ticks: 0, max: 6, fill: "Frontier day: a convoy lands people and cargo.", auto: true },
];

// ---- interest groups inside colonies. mood: 0 furious .. 100 content. ----
const G = (id, label, mood, demand) => ({ id, label, mood, demand });
export function groupsFor(name, holder) {
  const out = [G("earthers", "Earth-born who still talk of going home", 50, "passage home, news from Earth"), G("marsborn", "Mars-born (Dustborn)", 55, "a say; loyalty to colony and crew over bloc")];
  if (/Corvane/.test(holder)) out.push(G("debt-workers", "Debt-bound workers", 32, "lower store prices, shorter contracts"), G("company-men", "Corvane managers and enforcers", 60, "output and order"));
  else if (/Compact/.test(holder)) out.push(G("contract-workers", "Contract workers", 45, "less planned order, better rations"), G("corps", "Qilian soldier-builders", 65, "respect, their term honoured"), G("company-men", "Ministry men", 60, "quotas met"));
  else if (/^Accord$/.test(holder)) out.push(G("company-men", "Officials and clerks", 60, "orders from Earth followed"), G("marines", "The marine detachment", 60, "a clear mission"));
  else if (/Federation/.test(holder)) out.push(G("arbiters", "Arbiters and scientists", 65, "neutrality kept"), G("stewards", "Stewards", 50, "leave Mars untouched"));
  else if (/League/.test(holder)) out.push(G("militia", "Citizen-soldiers", 60, "a fair share for the latecomers"), G("debt-workers", "Poor colonists", 45, "work at Bustani"));
  else if (/Bustani/.test(holder)) out.push(G("debt-workers", "Construction crews", 45, "pay on time, safer scaffolds"), G("dreamers", "Those who came for a real home", 70, "the roof finished"));
  else if (/Concord/.test(holder)) out.push(G("debt-workers", "Contract labour", 40, "fair pay, less dust"), G("company-men", "Khatri-Mansour managers", 55, "a real colony"));
  else if (/Saints/.test(holder)) out.push(G("faithful", "The faithful", 70, "to be left alone"), G("doubters", "Doubters and the young", 45, "a look at the rest of Mars"));
  else if (/Independent/.test(holder)) out.push(G("assembly", "The open assembly", 65, "independence, no bloc flag"));
  return out;
}

// Starting Earth grip per settlement (0-100), from who holds it and how ("Power on Mars", "Governors").
export const EARTH_GRIP = { "Utopia settlements": 78, "Zhurong Landing": 84, "Corvane Arcadia": 45, "Accord state colony": 76, "Federation colony": 60, "Sol Nascente colony": 58, "Bustani": 25, "Concord lease": 70, "Gaia's Gate": 4, "Bountiful": 10 };
// Pairwise starting relations (0 hostile .. 100 close) by holder bloc, with canon exceptions.
const BLOC_OF = (holder) => (/Compact/.test(holder) ? "Compact" : /Corvane/.test(holder) ? "Corvane" : /^Accord$/.test(holder) ? "Accord" : /Federation/.test(holder) ? "Federation" : /League/.test(holder) ? "League" : /Concord/.test(holder) ? "Concord" : /Bustani/.test(holder) ? "Bustani" : /Saints/.test(holder) ? "Saints" : "Free");
const REL = { "Compact|Corvane": 18, "Accord|Compact": 25, "Accord|Corvane": 45, "Corvane|Bustani": 35, "League|Bustani": 85, "Concord|Bustani": 62, "Federation|Bustani": 62, "Accord|Saints": 40, "Corvane|Saints": 40, "Concord|League": 50, "Federation|Free": 55, "Free|Free": 60, "Compact|Free": 30, "Corvane|Free": 35 };
export function baseRelation(holderA, holderB) {
  const a = BLOC_OF(holderA), b = BLOC_OF(holderB);
  if (a === b) return 78;
  return REL[`${a}|${b}`] ?? REL[`${b}|${a}`] ?? 50;
}
export const relKey = (a, b) => [a, b].sort().join("__");

// ---- geography: atlas region centres (canon/source/atlas.json, lon 0-360 E) ----
export const REGIONS = {
  "Utopia": [115.36, 38.17], "Valles Marineris": [290.05, -6.64], "Nili Fossae": [78.18, 22.62], "Terra Cimmeria": [142.91, -30.11], "Noachis Terra": [359.65, -35.51], "Arabia Terra": [17.2, 17.38],
  "Terra Sabaea": [42.6, -11.6], "Aonia Terra": [270.8, -52.75], "Terra Sirenum": [194.89, -34.97], "Acidalia": [328.8, 45.4], "Promethei Terra": [94.18, -57.6], "Elysium Planitia": [146.74, 0.21],
  "Cerberus Fossae": [170.03, 10.12], "Amazonis": [196.3, 20.98], "Margaritifer": [334.1, -9.41], "Tyrrhena Terra": [83.22, -17.12], "Vastitas Borealis": [322.13, 60.21], "Hellas Planitia": [71.68, -40.13],
  "Tempe Terra": [284.91, 35.65], "Pavonis": [242.42, 4.56], "Syria Planum": [253.98, -20.13], "Planum Boreum": [238.83, 78.33], "Daedalia Planum": [231.27, -26.72], "Olympus Mons": [226.8, 17.55],
  "Arcadia": [207.07, 38.21], "Xanthe Terra": [311.66, 1.83], "Lunae Planum": [291.54, 15.51], "Solis Planum": [270.21, -30.9], "Chryse": [323.58, 21.46], "Isidis": [97.25, 9.71],
  "Hesperia Planum": [108.16, -12.87], "Planum Australe": [162.28, -73.1], "Phlegra": [163.16, 38.9], "Syrtis Major": [61.86, 9.15], "Noctis Labyrinthus": [261.41, -0.36], "Alba Mons": [248.36, 34.7],
  "Argyre Planitia": [319.09, -45.81], "Meridiani": [357.74, -1.58], "Reull Vallis": [115.29, -41.28], "Elysium Mons": [142.11, 19.93], "Protonilus": [46.68, 40.58], "Deuteronilus": [20.86, 41.77],
  "Medusae Fossae": [202.26, -2.89], "Thaumasia": [298.86, -23.08], "Cydonia": [351.6, 32.83], "Hellespontus": [39.36, -46.0], "Nilosyrtis": [68.22, 35.76], "Arsia": [233.21, -3.04], "Ascraeus": [254.69, 15.06],
  // common spellings used in canon text
  "Phlegra Montes": [163.16, 38.9], "Deuteronilus Mensae": [20.86, 41.77], "Hebes Chasma": [283.9, -1.1], "Arsia Mons": [239.9, -8.3], "Acidalia Planitia": [328.8, 45.4], "Hellas": [71.68, -40.13], "Elysium": [146.74, 0.21],
};
export const BODIES = ["Earth", "Luna", "Mars", "Phobos", "Deimos", "Ceres", "Vesta", "Scar"];
export const INTEL_KINDS = ["fleet", "convoy", "garrison", "band", "crawlerFleet", "roadTrain", "storm", "incident", "station", "tanker", "ship", "news", "rumour", "person", "colony"];
export const ENTITY_KINDS = ["fleet", "convoy", "garrison", "band", "crawlerFleet", "roadTrain", "storm", "tanker", "station", "ship"];
// Ground speeds in km per day, from the vehicles table ("Industry and vehicles"): crawlers crawl,
// road trains run graded routes, bands use rovers and stolen thrummers, storms spread fast.
export const SPEED_KM_DAY = { crawlerFleet: 60, roadTrain: 450, band: 350, garrison: 350, storm: 1500, fleet: Infinity, convoy: Infinity, tanker: Infinity, ship: Infinity, station: 0 };
// Leak channels: who could hear it.
export const CHANNELS = ["public", "gossip", "company", "official", "undercurrent", "earth"];
