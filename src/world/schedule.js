// Deterministic parts of the world: month arithmetic, Mars season (Ls), the Frontier convoy
// schedule tied to transfer windows (rules/calendar.js), and Earth news transit with the Silence.
import { CALENDAR, inSilence, nextSilence } from "../rules/calendar.js";

const DAY = 864e5;
export const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
export const dayMs = (d) => Date.parse(String(d).slice(0, 10) + "T00:00:00Z");
export const addDays = (d, n) => isoDay(dayMs(d) + n * DAY);
export function prevMonth(key) { const [y, m] = key.split("-").map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); }
export function monthDays(key) { const [y, m] = key.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export const dayOf = (month, day) => `${month}-${String(Math.max(1, Math.min(monthDays(month), Math.round(Number(day) || 15)))).padStart(2, "0")}`;

// Solar longitude, approximated as uniform from the start of Mars Year 37 (2022-12-26, Ls 0).
// Good enough for "storm season or not"; Phase 3 may replace it with real orbital positions.
export function solarLongitude(date) {
  const yrs = (dayMs(date) - Date.UTC(2022, 11, 26)) / DAY / 686.98;
  return +(((yrs % 1) + 1) % 1 * 360).toFixed(1);
}
// Global and regional dust storms cluster in southern spring and summer (Ls ~180-330).
export const stormSeason = (date) => { const ls = solarLongitude(date); return ls >= 180 && ls <= 330; };
export const dustSeasonTicks = (date) => { const ls = solarLongitude(date); return ls >= 180 && ls <= 330 ? Math.min(6, 1 + Math.floor((ls - 180) / 30)) : 0; };

// Frontier Lines convoys: one per transfer window, leaving Luna three weeks after the window opens
// and flying the cheap, slow transfer (bible "Spacecraft": convoys take 7 to 9 months). The transit is
// the window's Hohmann time from rules/calendar.js (about 259 days, 8.5 months).
// Couriers and warships burn hard: 3 to 4 months (WARSHIP_TRANSIT_DAYS), at great cost.
export const CONVOY_TRANSIT_DAYS = (CALENDAR[0] && CALENDAR[0].window.transitDays) || 259;
export const WARSHIP_TRANSIT_DAYS = 105;
export function convoys() {
  return CALENDAR.map((r) => { const depart = addDays(r.window.opens, 21); return { id: "convoy-" + depart.slice(0, 7), depart, arrive: addDays(depart, r.window.transitDays || CONVOY_TRANSIT_DAYS) }; });
}
// The convoy relevant at a date: in transit, loading (departs within 90 days), or just arrived (30 days).
export function convoyAt(date) {
  const t = String(date).slice(0, 10);
  for (const c of convoys()) {
    if (t >= addDays(c.depart, -90) && t <= addDays(c.arrive, 30)) {
      const status = t < c.depart ? "loading at Luna" : t < c.arrive ? "in transit" : "arrived";
      const progress = status === "in transit" ? (dayMs(t) - dayMs(c.depart)) / (dayMs(c.arrive) - dayMs(c.depart)) : status === "arrived" ? 1 : 0;
      return { ...c, status, progress: +progress.toFixed(2) };
    }
  }
  return null;
}

// Earth news reaches Mars after relay and bloc curation (filtering runs both ways), and never
// during the Silence: anything due inside it waits until the day after it ends.
export const EARTH_NEWS_DELAY_DAYS = 5;
export function silenceAt(date) { const s = nextSilence(String(date).slice(0, 10)); return s && s.starts <= String(date).slice(0, 10) && String(date).slice(0, 10) <= s.ends ? s : null; }
export function earthArrival(eventDate, delayDays = EARTH_NEWS_DELAY_DAYS) {
  let d = addDays(eventDate, delayDays);
  const s = silenceAt(d);
  if (s) d = addDays(s.ends, 1);
  return d;
}
export { inSilence };
