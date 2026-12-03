// Phase 1 calendar: next Earth-Mars transfer window and next Silence (solar conjunction).
// Phase 3 replaces this with orbital positions. Dates derive from the real synodic cycle
// (opposition 2025-01-16, period 779.94 days), rounded to the day.
const DAY = 864e5;
const OPP0 = Date.UTC(2025, 0, 16), SYN = 779.94;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
function build() {
  const rows = [];
  for (let k = 39; k <= 52; k++) {
    const opp = OPP0 + k * SYN * DAY;
    rows.push({
      opposition: iso(opp),
      window: { opens: iso(opp - 100 * DAY), closes: iso(opp - 30 * DAY) },   // departures from Earth/Luna
      silence: { starts: iso(opp + (SYN / 2 - 7) * DAY), ends: iso(opp + (SYN / 2 + 7) * DAY) }, // conjunction, ~2 weeks
    });
  }
  return rows;
}
export const CALENDAR = build();
export function nextWindow(isoNow) { const t = isoNow.slice(0, 10); return CALENDAR.map((r) => r.window).find((w) => w.closes >= t) || null; }
export function nextSilence(isoNow) { const t = isoNow.slice(0, 10); return CALENDAR.map((r) => r.silence).find((s) => s.ends >= t) || null; }
export function inSilence(isoNow) { const s = nextSilence(isoNow); const t = isoNow.slice(0, 10); return !!s && s.starts <= t && t <= s.ends; }
export function inWindow(isoNow) { const w = nextWindow(isoNow); const t = isoNow.slice(0, 10); return !!w && w.opens <= t && t <= w.closes; }
