# Open questions raised by the game build

Things the game needed that the bible doesn't settle. Phase 1 uses the placeholder noted; change it here first if canon decides otherwise.

- **Transfer windows.** Phase 1 dates windows from the real Earth-Mars synodic cycle: departures open ~100 days and close ~30 days before opposition (first in play: 9 Mar to 18 May 2110). The Silence is placed at conjunction ±7 days (first: 5 to 19 Jul 2111). Fusion drives might make windows wider; Phase 3 replaces this with orbital positions.
- **Starting date.** 1 March 2110 for every new game.
- **The sol count** shown in the header counts from 1 Jan 2097 (the First Convoys landing year). Flavour only.
- **Mars-born limit.** Oldest Mars-born = year − 2092 (so 18 in 2110), and never older than their home colony. Bustani (2109), Concord lease (2105), Bountiful (2103) and Sol Nascente (2102) therefore have no playable Mars-born at the start.
- **Player's faction** follows the home colony's holder (Utopia → Qilian Corps, Arcadia → House Corvane, Sol Nascente → Sol Nascente, Concord lease → Khatri-Mansour, Bustani → Bustani consortium, Bountiful → the Church, Gaia's Gate → Gaia's Gate, others → the bloc state).
- **Backgrounds** (debt-worker, Rush orphan, disgraced child of a house, Qilian soldier-builder, Phobos dockhand, runaway Saint, ex-dustrider, Steward pilgrim, failed claimant's child): their starting marks, debt and skills are game rules, not canon. A "disgraced child of a house" is told to be a cadet branch or lesser house, never a hidden child of a canon notable.

## Phase 2 (the living world) placeholders

Game rules in `src/world/`, not canon. Change them here first if canon decides otherwise.

- **Frontier convoys.** One per transfer window, leaving Luna three weeks after the window opens and reaching Phobos after the window's Hohmann transfer, about 259 days (the bible's "Spacecraft" section: convoys take 7 to 9 months). The first in play left on about 3 Feb 2110 and arrives about 20 Oct 2110. Couriers and warships burning hard take about 105 days (bible: 3 to 4 months).
- **Earth news delay.** Earth news reaches Mars colonists about 5 days after the event (relay plus bloc curation). Anything due during the Silence waits until the day after it ends. Earth powers act only through orders that reach Mars 2 to 4 months later.
- **Dust storm season.** Regional storms cluster at Ls 180–330. Ls is approximated as uniform from the start of Mars Year 37 (26 Dec 2022).
- **Hidden starting numbers.** Each settlement's Earth grip (for example Zhurong 84, Arcadia 45, Gaia's Gate 4), colony relations by bloc pair (Compact–Corvane 18, League–Bustani 85, and so on), interest groups and their moods, and the slow clocks (the Corvane succession, Arcadia labour, Phlegra, the hunt for the Crows, Bustani's money, and others) are derived from the bible's prose, not stated in it.
- **Ground speeds** used to check world moves: crawlers about 60 km a day; road trains about 450 km a day; rovers, bands and garrisons about 350 km a day.

## Phase 4 (life) placeholders

- **Death and inheritance (Phase 4 game rules, not canon).** The bible says nothing about how debts, money and name pass on. Phase 4 uses: funeral costs up to 20 marks; creditors seize up to half the remaining purse against the debt; then by kinship the heir takes estate/debt/renown/standing-weight of child 100%/100%/50%/0.5, spouse 100%/100%/40%/0.5, sibling 75%/50%/40%/0.4, other kin 75%/50%/30%/0.3, oath-bound non-kin 50%/25%/25%/0.3 (standing = 25 + (dead's standing − 25) × weight; renown at least 3), plus 10 marks of the heir's own. Whether passage debt legally follows children, and what Mars funerals look like (body and water reclamation?), are open: the bridging prompt tells the storyteller to follow the dead's faction and colony customs and invents nothing in code.
- **Heir age.** An heir must be at least 14 (the player minimum). Younger children are listed but cannot carry the story; a later version could skip ahead until they come of age.

## Spacecraft placeholders (`src/rules/ships.js`, `src/world/fleet.js`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **Who may own what.** Read from the "Typical owners" column: monitors, assault carriers and missile boats are bloc-only; Q-ships only Frontier Lines or independents; breachers Compact, Accord or Bastion; interdictors Compact or Accord; listeners Varuna, Compact or Accord; destroyers blocs, Corvane or Frontier Lines; cruisers and tenders blocs or Frontier Lines. Civilian hulls, couriers and tugs: anyone.
- **Small-craft drives.** Landers, dropships and drop pods are given "chemical rockets" (the bible says they land on chemical rockets); cutters and lancers get a standard torch.
- **Fit-out defaults.** Armour by class, default modules, small craft carried (an escort carries 1-2 cutters and one dropship; a cruiser 4-6 lancers and two dropships; a monitor 3-4 cutters, 4-6 lancers, 2-4 dropships; an assault carrier 6-12 dropships), and which condition each kind of owner tends to fly, are game rules.
- **The starting fleet at Mars (2110).** Around the famous ships: the Compact's Phobos squadron (Taishan with an escort, a breacher, an interdictor, a dropship, and a Yutu tanker), the Accord's under-strength squadron (Resolute, one more escort, a picket, a dropship), Cassia Corvane's squadron (Kestrel, two corvettes, an armoured tanker), Frontier Lines' convoy escort (Weather Gauge, an escort, a corvette) that rides with each convoy, a Frontier tender and lander at Phobos, two Bastion Greyhounds and a dropship for hire, Mitra, a Federation arbiters' picket, colony landers, salvage tugs at the Scar, an ore tug at Phobos. Two secret ships exist only in the hidden world: a Frontier Q-ship ("Frontier Lines denies having any") and an Undercurrent smuggler's courier. The Meridian Grace is never placed (lost); the Handcart is not a ship any more.
- **Doctrine checks** (Torch Rule, Scar doctrine) are text heuristics, like the Air Rule's. A world turn may break doctrine only as a declared, deliberate breach with a cause; it becomes a major public event.

## Leader mode placeholders (`src/leader/`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **Money.** Colony treasuries and debts (e.g. Utopia 240,000 marks, Gaia's Gate 9,000), the monthly budget (deuterium at the bloc price up to the quota and at market above it, 2.5 marks a head from stores and rents, upkeep 1.5 a head, imports by the share of food not grown locally, 25 marks per garrison member, 1% of debt a month) are invented to make the books move.
- **Deuterium quota.** The bible names no quota. The game uses the registry's 0-5 output index for both output and quota (quota = output × a share per backer; none for Bustani, Gaia's Gate and Bountiful). Real units (tonnes? tank-loads?) are open.
- **Water reserve and power.** Not in canon: water days start at 0.9 × air days + 10; power at 100% (fusion), 96% (fusion and solar), 88% (Gaia's salvaged cell).
- **Legitimacy.** Starting values (notables 55 people / 62 backer; custom leaders by background) and the danger line (either side under 20) are game rules.
- **Council seat fills.** Wei Lanfang as Zhao Ming's security chief, Zhao Ming as Wei's ministry liaison, Daniel Reyes as Julian Corvane's Accord liaison, Kwame Asante at Sol Nascente's security, Ana Clara Ferreira / Tomás Ribeiro-Okeke as each other's liaison, Priya Raghunathan / Leila Mansour at the Concord lease, Arjun Khatri on Bustani's life support: read from their canon roles, not stated as council seats. Every other member is generated.
- **Custom leaders displace the canon holder** of the same office for that game (the prompt keeps them alive and in canon, sidelined or serving elsewhere).

## The court placeholders (`src/leader/court/`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **Optional seats.** The bible names a spymaster and an Undercurrent contact as optional seats; their titles ("Spymaster", "Undercurrent contact") and focus lines are invented.
- **Court numbers.** How loyalty and ambition drift (legitimacy, rewards, oaths, dismissals), the odds that a rival power buys a discontented member, plot kinds (conspire, embezzle, leak, defect) and their clocks (2-4 months), embezzlement of 3-8% of the treasury a month, and the odds of an investigation finding something (leader's Intrigue, marks spent, the investigator's loyalty) are game rules.
- **Rewards and inquiries.** 500 / 2,000 / 5,000 marks; inquiries 1,000 (quiet) or 3,000 (thorough) marks.
- **Refusing a challenge.** The bible says refusing is social death for a house; the game costs the leader 4 legitimacy with the people and 2 with the backer. Saints decline at no cost among their own. A challenge left unanswered at the month's end is fought off-stage by the champion if the terms allow, else counts as refused.
- **A ripe conspiracy** surfaces as a challenge to yield, for the leadership. What losing it means (removal) is for stage L4.


## Leader mode, L4 placeholders (`src/leader/life/`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **How each office passes.** House Corvane (and any "house heir" leader): by blood, if the House on Earth still trusts the line (backer legitimacy ≥ 35, people ≥ 20). Sol Nascente and Bustani (and "company director" leaders): the board or partners appoint (backer ≥ 60, people ≥ 30). Bloc colonies, the Concord lease included: the bloc appoints from Earth (backer ≥ 70, people ≥ 40). Gaia's Gate: the open assembly may acclaim the heir (people ≥ 60). Bountiful: the Church calls the bishop; the Prophet may call a trusted bishop's own child (backer ≥ 75, people ≥ 50), never an oath-sworn companion. No heir under 21 takes an office. The bible says bloc governors are appointed from Earth and Rook Hale is elected by the open assembly; the rest is invented.
- **Removal.** Legitimacy under 20 for 2 months (3 for an Earth backer, for the light-lag and a courier), or 8 and under at once. The forms (recall, vote, coup, challenge, assassination attempt survived) are chosen by the office and the colony's stability; Saints never get a duel or a coup.
- **Who takes the office.** The author of a coup or a challenge; else the canon holder the player displaced; else the colony's canon leaders (and Cassia Corvane for Arcadia, from the bible's succession fight); else the strongest council member; else a new face. Generic titles for non-canon holders ("Holder of Corvane Arcadia for House Corvane", "Governor of …", "Director of …", "First Steward of …", "Bishop of …") are invented.
- **Rising.** Standing or renown thresholds per way to office (election 50/30, appointment 40/25, coup 30/20 plus Martial, Intrigue or blade 9, succession 35/20, founding 40/25; an explicit story event lowers it to 30/15). Founding a NEW colony is not supported yet ("New colonies come later").
- **After a fall.** Standing −15 (recall) to −28 (coup), renown +6, wellbeing −12; exile only when the storyteller names a known settlement.

## Leader mode L3 placeholders (`src/leader/realm/`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **Which district is "settled".** A colony's own district (the holder's district nearest the settlement) is settled; the rest of a holding is held. Who holds Zhurong Landing's district (the Zhurong administration) and the other Compact districts (the Compact ministry) is read from the holder, not stated.
- **Deuteronilus Mensae.** The bible says "rival claim camps" without naming claimants; the game seeds it contested with unnamed camps. Who stakes it is open.
- **Reach.** Survey within 1,500 km of held ground (900 from a mere claim); claim within 950 km (550); roads join districts up to 800 km apart. Earth powers never act on the ground. Colony home ground can't be claimed; lawless ground takes no registry claims and is taken only by force.
- **Costs.** Survey 1,200 marks; registry fees 800 (Chryse) and 1,200 (Jezero); outpost 6,000 then 3 months at 1,200; roads 2,000 a month (one month per 250 km); a buyout offer 12,000; a registry dispute 1,500.
- **Honour.** Breaking an active treaty: legitimacy people −3, backer −3 (−8 if it was the backer's), renown −5, that power's goodwill −25, everyone else's −3. Taking ground by force without a just cause: people −2, backer −4, the loser's goodwill −20, everyone else's −4.
- **Attitudes.** True attitudes toward the leader are seeded from colony relations or bloc ties (same bloc 68, bands 25, Earth 45, else 50, ±6); envoys read them within ±4-10 points, reputation within ±18.
- **Letters to Earth.** Leave on the 10th of the month (after the Silence if it falls inside it), reach Earth about 12 days later, the backer answers 45 days after that, and the answer takes another ~12 days back.

## Vehicles placeholders (`canon/vehicles.json`, `src/rules/vehicles.js`, `src/vehicles/`)

Game rules, not canon. Change them here first if canon decides otherwise.

- **Class numbers.** Crew per machine (crawler 12, borer 6, road train 4, rover 2, thrummer 2, tiltrotor 3, skyhook 4, hopper 2), speeds in km a day (crawler 60, borer 20, road train 450, rover 350 as in the world engine; thrummer 1,500, tiltrotor 1,200, skyhook 800, hopper 3,000), what each contributes (ice, hauling, patrol, construction, survey, lift, transport), prices (rover 6,000 marks … skyhook 80,000), build times and wear rates are invented.
- **Reading the canon "Vehicles" strings.** Counts are taken as written. Where canon gives none: "road trains" = 4 at Utopia, 6 at Zhurong (a logistics hub), 3 at the Accord colony; Concord's "storm-rated crawlers" = 4 (no storm wear); Gaia's Gate and Bountiful rovers = 4. Rovers are everywhere even when unlisted (about one per 400 people). Corvane Arcadia gets 2 road trains for its Amazonis route (the world seed's Corvane road train), Sol Nascente 1 for the Frontier run. "Lifters" at the launch fields are launch craft and "escort ships in orbit" are spacecraft, not vehicles; Sol Nascente's "plateau lift" is a fixed lift; Bustani's exoframes are not vehicles and its heavy lifters are hired, not owned. No colony lists tunnel borers or hoppers: none are seeded (they can be bought).
- **Condition at the start.** Rich colonies (Utopia, Arcadia, Accord, Federation) half new, half worn; middling ones mostly worn; Gaia's Gate and Bountiful worn and patched; "old" and "patched" in canon mean patched.
- **Fleets are kept for the ten major colonies only** (the world's colony records); outposts' machines are not tracked.
- **Yards.** Corvane Arcadia (crawler yards: crawlers, road trains, rovers) and Utopia (the foundry: also tunnel borers and tiltrotors). Thrummers, skyhooks and hoppers come from Earth on the next convoy (the order must reach Earth 60 days before it leaves; +50% freight; they land 14 days after the convoy reaches Phobos). Buying at a rival's yard costs 15% more and a hostile power won't sell.
- **Effects formula (the leader's colony).** Capacity = machines on a job × the class's capacity × condition (new 1, worn 0.9, patched 0.75, broken 0); the canon fleet is 100%. Deuterium is capped at base output × ice ratio × 1.1 (colonies without an ice fleet of their own: × hauling ratio × 1.2) and falls by half the gap above it, at most 0.3 a month; spare ice (110%+) lets it creep up 0.05 a month. Ice under 75% costs 2 water days a month (under 40%: 4); 110%+ adds 1 (to 120). Hauling under 80% costs hired haulage, (1 − ratio) × base × 1,500 marks (at most 12,000); under 50% stability −1.
- **Wear.** A step worse (new → worn → patched → broken) at 2% / 3.5% / 7% a month, times the class's fragility (thrummers 1.4), ×1.6 for ground machines and ×2.2 for flyers in storm season (Ls 180–330), ×0.3 when idle. Unplayed colonies patch some broken machines themselves each month.
- **Repairs** overhaul to "worn": broken 25% of the price and two months, patched 10% and one month, worn 5%. The shops take about one machine per 800 people at a time (at least 2).
- **Lending and renting** last three months (rent 3% of the price a month); a sale fetches 70/55/35/10% of the price by condition; lending warms the other power (+4), renting +1, selling +2.
- **The storyteller's losses** are capped at one in eight of a type and one in twelve of the fleet a month; storm losses only in storm season; raids only on ground machines out in the field; salvage at most two ground machines a month, patched or broken.
- **Person mode.** Crawler crew → a crawler, hauling → a road train, salvage and security → a rover (custom jobs by their words). A name the story already used ("Crawler Four", "a rover called Blue Hope") is kept; otherwise "Crawler Nine" style or a nickname. The crew is the circle's crewmates, boss and rival.
