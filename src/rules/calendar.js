// Calendar: Earth–Mars transfer windows and the Silence (solar conjunction), SPEC §5.
// Phase 3: computed from orbital positions in maps/orbits.js (JPL mean elements, J2000).
// The Phase 1 API is unchanged: nextWindow, nextSilence, inSilence, inWindow and CALENDAR,
// with the same field names ({opens, closes}, {starts, ends}, rows {opposition, window, silence}).
// New fields are additive: windows carry {optimum, arrive, transitDays}, silences {conjunction, days}.
import * as orbits from "../maps/orbits.js";

const DAY = 864e5;
const day = (iso) => String(iso).slice(0, 10);

function buildRows(fromIso, n) {
  return orbits.oppositions(fromIso, n).map((opp) => {
    const before = orbits.toMs(opp) - 200 * DAY;
    const w = orbits.nextTransferWindow(before);
    const s = orbits.nextSilence(orbits.toMs(opp) + 30 * DAY);
    return {
      opposition: opp,
      window: { opens: w.opens, closes: w.closes, optimum: w.optimum, arrive: w.arrive, transitDays: w.transitDays },
      silence: { starts: s.starts, ends: s.ends, conjunction: s.conjunction, days: s.days },
    };
  });
}
/** Oppositions from 2097 to about 2140, each with its window (before) and Silence (after). */
export const CALENDAR = buildRows("2097-01-01", 21);

/** Next or current Earth→Mars window: {opens, closes, optimum, arrive, transitDays, open}. */
export function nextWindow(isoNow) { return orbits.nextTransferWindow(day(isoNow)); }
/** Next or current Mars→Earth window, same shape. */
export function nextReturnWindow(isoNow) { return orbits.nextReturnWindow(day(isoNow)); }
/** Next or current Silence: {starts, ends, conjunction, days, now}. */
export function nextSilence(isoNow) { return orbits.nextSilence(day(isoNow)); }
export function inSilence(isoNow) { const s = nextSilence(isoNow); const t = day(isoNow); return !!s && s.starts <= t && t <= s.ends; }
export function inWindow(isoNow) { const w = nextWindow(isoNow); const t = day(isoNow); return !!w && w.opens <= t && t <= w.closes; }
/** {au, km, lightMin, lightSec} between Earth and Mars at a date. */
export function earthMarsDistance(isoNow) { return orbits.earthMarsDistance(isoNow); }
/** One-way Earth–Mars light delay in minutes (rounded to 0.1). */
export function lightLagMinutes(isoNow) { return Math.round(orbits.earthMarsDistance(isoNow).lightMin * 10) / 10; }
export function nextOpposition(isoNow) { return orbits.nextOpposition(day(isoNow)); }
