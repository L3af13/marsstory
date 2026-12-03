// Shared marker vocabulary for both maps: SVG helper, kind glyphs and colours, age and source wording.
// Glyphs are drawn in a 24-unit box centred on 0,0 and scaled to screen pixels by the map.
export const NS = "http://www.w3.org/2000/svg";
export function s(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
export function stext(parent, x, y, str, attrs = {}) { const t = s("text", { x, y, ...attrs }, parent); t.textContent = String(str ?? ""); return t; }

// kind → [label, colour, glyph path(s) in the 24-box, filled?]
const MOVE = "#ffc35a", MIL = "#ff5a4a", WILD = "#e47bff", WEATHER = "#7fd3e6", PLACE = "#71e0b5", WORD = "#d8c8bd", HOT = "#ff8a4c";
export const KINDS = {
  convoy: ["Convoy", MOVE, "M-9 -3.5h5v7h-5zM-2.5 -3.5h5v7h-5zM4 -3.5h5v7h-5z", true],
  roadTrain: ["Road train", MOVE, "M-10 -3h6v6h-6zM-2 -3h6v6h-6zM6 -1h4v4h-4zM-4 0h2M4 0h2", true],
  crawlerFleet: ["Crawler fleet", MOVE, "M-9 -6h18v7h-18zM-8 4a2.5 2.5 0 1 0 0.1 0M0 4a2.5 2.5 0 1 0 0.1 0M8 4a2.5 2.5 0 1 0 0.1 0", true],
  ship: ["Ship", MOVE, "M-10 1L-6 -5H6L10 1L6 6H-6z", true],
  tanker: ["Tanker", MOVE, "M0 -9C4 -3 7 0 7 3.5a7 7 0 0 1 -14 0C-7 0 -4 -3 0 -9z", true],
  fleet: ["Fleet", MIL, "M0 -9L8 7L0 3L-8 7z", true],
  garrison: ["Garrison", MIL, "M0 -9L8 -6V1C8 5 4 8 0 9C-4 8 -8 5 -8 1V-6z", true],
  band: ["Dustrider band", WILD, "M-8 -8L8 8M8 -8L-8 8M-8 -3L-3 -8M3 8L8 3", false],
  storm: ["Storm", WEATHER, "M-8 -2A8 8 0 0 1 8 -2M8 2A8 8 0 0 1 -8 2M-5 -6A5 5 0 0 1 5 -6M5 6A5 5 0 0 1 -5 6", false],
  incident: ["Incident", HOT, "M0 -9L9 8H-9zM0 -3V3M0 5.5V6.5", false],
  station: ["Station", PLACE, "M0 -8L8 0L0 8L-8 0zM0 -3L3 0L0 3L-3 0z", false],
  colony: ["Colony", PLACE, "M-9 5A9 9 0 0 1 9 5zM-10 5H10", false],
  person: ["Person", WORD, "M0 -9a4 4 0 1 0 0.1 0M-7 8C-7 2 -4 0 0 0C4 0 7 2 7 8z", true],
  news: ["News", WORD, "M-7 -8H7V8H-7zM-4 -4H4M-4 0H4M-4 4H1", false],
  rumour: ["Rumour", WORD, "M-4 -4C-4 -9 4 -9 4 -4C4 -1 0 -1 0 2M0 5.5V7", false],
};
const DEFAULT = ["Report", WORD, "M0 -5a5 5 0 1 0 0.1 0", true];
export const kindOf = (k) => KINDS[k] || DEFAULT;
export const kindLabel = (k) => (KINDS[k] ? KINDS[k][0] : String(k || "Report").replace(/^./, (c) => c.toUpperCase()));
// Ship intel (marker.ship = {name, class, owner}, from intel fields only): card rows and a short tag.
// The "Ship" row is left out when the card's title already is the ship's name.
export const shipRows = (m) => (m && m.ship && m.ship.name ? [String(m.label || "").includes(m.ship.name) ? null : ["Ship", m.ship.name], m.ship.class ? ["Class", m.ship.class] : null, m.ship.owner ? ["Owner", m.ship.owner] : null] : []);

export function glyph(g, kind, px, color) {
  const [, col, d, filled] = kindOf(kind);
  const c = color || col;
  s("path", { d, transform: `scale(${px / 24})`, fill: filled ? c : "none", stroke: filled ? "none" : c, "stroke-width": filled ? null : 2.2, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
}

export const SOURCE = {
  seen: "Seen with your own eyes", told: "Told to you", rumour: "Rumour", news: "News", report: "Report", undercurrent: "Undercurrent chatter",
};
export const STYLE_WORD = { solid: "Seen", point: "Reported", fuzzy: "Rumoured" };
export function ageText(days) {
  if (days == null) return "";
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30.4)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}
export function reliabilityWord(r) { return r >= 0.85 ? "Solid" : r >= 0.6 ? "Likely" : r >= 0.35 ? "Doubtful" : "Unconfirmed"; }
/** Opacity for a marker of this age: fresh 1, fades to 0.38 over about six months. */
export const ageFade = (days) => Math.max(0.38, 1 - (days || 0) / 300);
