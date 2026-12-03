// Starting jobs. skills: bonuses on top of the background.
export const JOBS = [
  { id: "crawler", label: "Crawler crew", blurb: "Live aboard a tracked ice harvester for weeks at a time.", skills: { Stewardship: 1, Martial: 1 } },
  { id: "ice", label: "Ice works", blurb: "Melt, purify and split. The refinery floor.", skills: { Stewardship: 2 } },
  { id: "greenhouse", label: "Greenhouse", blurb: "Grow the colony's food under lamps and thin light.", skills: { Learning: 1, Stewardship: 1 } },
  { id: "lifesupport", label: "Life support", blurb: "Scrubbers, seals and water loops. The reason everyone breathes.", skills: { Learning: 2 } },
  { id: "security", label: "Security", blurb: "Corridor patrols, gate watches, the colony's blades.", skills: { Martial: 2 }, blade: 2 },
  { id: "salvage", label: "Salvage", blurb: "Strip ghost sites and failed claims for parts.", skills: { Intrigue: 1, Learning: 1 } },
  { id: "hauling", label: "Hauling", blurb: "Road trains and rovers between colonies, launch fields and mines.", skills: { Stewardship: 1, Diplomacy: 1 } },
];
export const jobBy = (id) => JOBS.find((j) => j.id === id) || (id === "custom" ? { id: "custom", label: "Write my own", skills: { Learning: 1 } } : null);
