// Premade backgrounds. Each sets starting skills, marks, debt, standing and contacts (who joins the circle).
// skills: added to a base of 5. bladeBonus adds to base blade 3. homes: allowed home colonies (absent = any).
export const BACKGROUNDS = [
  { id: "debtworker", ageMin: 16, label: "Debt-worker", blurb: "Signed a passage contract on Earth. Every shift pays down the debt; the company store takes it back.",
    skills: { Stewardship: 3, Martial: 1 }, blade: 2, marks: 40, debt: 4200, standing: 25, renown: 2, wellbeing: 45, born: "Earth",
    contacts: [{ rel: "creditor", roles: ["officer", "crew"], note: "holds the passage contract or runs the company store" }],
    notHomes: ["Gaia's Gate", "Bountiful"] },
  { id: "rushorphan", ageMax: 31, label: "Rush orphan", blurb: "Lost your people in the land grab of 2097–2108. Raised by whoever would feed you.",
    skills: { Intrigue: 3, Martial: 1, Stewardship: 1 }, blade: 3, marks: 15, debt: 0, standing: 20, renown: 3, wellbeing: 40,
    contacts: [{ rel: "guardian", roles: ["crew", "engineer", "medic", "salvager"], note: "took you in after your parents died" }],
    note: "Parents died during the Rush (2097-2108); the player was a child then." },
  { id: "disgraced", label: "Disgraced child of a house", blurb: "Born to a family that matters, cast out for something you did or refused to do. You still know the forms.",
    skills: { Diplomacy: 4, Intrigue: 1 }, blade: 6, marks: 300, debt: 1500, standing: 15, renown: 20, wellbeing: 45,
    contacts: [{ rel: "estranged sibling", roles: ["house", "officer", "official"], kin: true, note: "still inside the house" }],
    note: "A cadet branch or lesser house allied to the colony's holder; never a hidden child of a canon notable. Knows the honour code." },
  { id: "qilian", ageMin: 20, label: "Qilian soldier-builder, end of service", blurb: "Built the Compact's settlements with a trowel in one hand and a short sword in the other. Your term is up.",
    skills: { Martial: 3, Stewardship: 3 }, blade: 7, marks: 220, debt: 0, standing: 40, renown: 6, wellbeing: 50, born: "Earth",
    contacts: [{ rel: "former sergeant", faction: "Qilian Construction Corps", roles: ["soldier", "crew", "champion"], note: "commanded your section" }],
    homes: ["Utopia settlements", "Zhurong Landing"] },
  { id: "phobos", ageMin: 18, label: "Phobos dockhand, come down the well", blurb: "Years on tethers in Stickney crater. You fight like a Phobos hand: grapple, leverage, no footing.",
    skills: { Stewardship: 2, Martial: 2, Intrigue: 1 }, blade: 5, bladeStyle: "grappling (Phobos style)", marks: 90, debt: 900, standing: 25, renown: 4, wellbeing: 45, born: "Earth",
    contacts: [{ rel: "old dock partner", roles: ["dock"], location: "Phobos, neutral zone", note: "still working the transfer zone" }] },
  { id: "saint", label: "Runaway Saint", blurb: "Grew up in Bountiful's cooperative and walked out. The faith still has a hold on you, and so does your family.",
    skills: { Learning: 2, Stewardship: 3 }, blade: 0, marks: 10, debt: 0, standing: 20, renown: 3, wellbeing: 40,
    contacts: [{ rel: "family in Bountiful", faction: "Church of the New World Saints", roles: ["saint", "elder"], location: "Bountiful", kin: true, note: "wants you home" }],
    notHomes: ["Bountiful"], note: "Left the Church of the New World Saints; treat the faith respectfully." },
  { id: "dustrider", ageMin: 16, label: "Ex-dustrider", blurb: "Rode with a band in the wastes. You quit, or ran. Some of them remember your face.",
    skills: { Martial: 3, Intrigue: 2 }, blade: 7, marks: 60, debt: 0, standing: 10, renown: 8, wellbeing: 40,
    contacts: [{ rel: "old bandmate", faction: "The Ash band", roles: ["raider", "smuggler"], location: "Medusae haven", note: "still riding" }] },
  { id: "steward", label: "Steward pilgrim", blurb: "You came to Mars to keep it as it is. You walk the ice fields praying it stays frozen; most think you a fool.",
    skills: { Learning: 3, Diplomacy: 2 }, blade: 1, marks: 20, debt: 300, standing: 20, renown: 5, wellbeing: 60, born: "Earth",
    contacts: [{ rel: "fellow Steward", faction: "Unaligned", roles: ["steward"], note: "keeps the pilgrims' circle" }] },
  { id: "claimant", label: "Failed claimant's child", blurb: "Your family staked a claim in the Rush and lost it. The marker stones were moved. You know who moved them.",
    skills: { Intrigue: 2, Stewardship: 2, Learning: 1 }, blade: 4, marks: 35, debt: 2600, standing: 20, renown: 4, wellbeing: 40,
    contacts: [{ rel: "the one who took the claim", roles: ["officer", "crew", "champion"], note: "holds what was your family's" }] },
];
export const CUSTOM_BACKGROUND = { id: "custom", label: "Write my own", blurb: "Describe your past; the storyteller fits it into canon.", skills: { Stewardship: 1, Learning: 1, Diplomacy: 1 }, blade: 3, marks: 50, debt: 800, standing: 25, renown: 3, wellbeing: 50, contacts: [] };
export const backgroundBy = (id) => BACKGROUNDS.find((b) => b.id === id) || (id === "custom" ? CUSTOM_BACKGROUND : null);
export const backgroundFitsHome = (b, home) => !b || ((!b.homes || b.homes.includes(home)) && !(b.notHomes || []).includes(home));
