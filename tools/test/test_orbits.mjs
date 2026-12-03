// Unit checks for src/maps/orbits.js and the computed calendar. Run: node tools/test/test_orbits.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import * as o from "../../src/maps/orbits.js";
import * as cal from "../../src/rules/calendar.js";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const near = (got, want, tol, what) => ok(days(got, want) <= tol, `${what}: got ${got}, want ${want} ±${tol}d`);

// Known Mars oppositions (heliocentric longitudes equal) and solar conjunctions.
const opp = o.oppositions("2018-01-01", 7);
["2018-07-27", "2020-10-13", "2022-12-08", "2025-01-16", "2027-02-19", "2029-03-25", "2031-05-04"].forEach((d, i) => near(opp[i], d, 3, "opposition"));
const con = o.conjunctions("2019-01-01", 4);
["2019-09-02", "2021-10-08", "2023-11-18", "2026-01-09"].forEach((d, i) => near(con[i], d, 4, "conjunction"));
// The next conjunction after 2026 falls in March 2028 (about 780 days on), not January.
near(o.nextConjunction("2026-06-01"), "2028-03-20", 7, "2028 conjunction");
// Synodic period ~779.9 days, averaged over many cycles.
const many = o.oppositions("2000-01-01", 61);
const syn = (Date.parse(many.at(-1)) - Date.parse(many[0])) / 864e5 / 60;
ok(Math.abs(syn - 779.94) < 2, `mean synodic period ${syn.toFixed(2)}`);
for (let i = 1; i < many.length; i++) { const g = days(many[i], many[i - 1]); ok(g > 760 && g < 812, `synodic gap ${g}`); }
// Distances: closest approach Feb 2027 ≈ 0.678 AU; 2003 record approach ≈ 0.3727 AU; conjunction ≈ 2.5 AU.
ok(Math.abs(o.earthMarsDistance("2027-02-20").au - 0.678) < 0.01, "2027 close approach");
ok(Math.abs(o.earthMarsDistance("2003-08-27").au - 0.3727) < 0.01, "2003 close approach");
ok(o.earthMarsDistance("2026-01-09").au > 2.3, "far at conjunction");
const lag = o.earthMarsDistance("2026-01-09").lightMin; ok(lag > 18 && lag < 23, `conjunction light lag ${lag.toFixed(1)} min`);
ok(o.earthMarsDistance("2027-02-20").lightMin > 5 && o.earthMarsDistance("2027-02-20").lightMin < 6, "opposition light lag ~5.6 min");
// Planet sanity: radii within orbital bounds, Earth ~1 AU.
for (const d of ["2026-01-01", "2110-03-01", "2125-07-01"]) {
  const p = o.positions(d);
  ok(Math.abs(p.Earth.r - 1) < 0.02 && p.Mars.r > 1.38 && p.Mars.r < 1.67 && p.Ceres.r > 2.5 && p.Ceres.r < 3.0 && p.Vesta.r > 2.1 && p.Vesta.r < 2.6, "radii " + d);
  ok(p.Venus.r > 0.71 && p.Venus.r < 0.73 && p.Mercury.r > 0.3 && p.Mercury.r < 0.47 && p.Jupiter.r > 4.9 && p.Jupiter.r < 5.5, "inner/outer radii " + d);
  ok(p.Luna.angle >= 0 && p.Luna.angle < 360 && p.Phobos.parent === "Mars", "moons " + d);
}
// Earth's heliocentric longitude at the March equinox is ~180°.
ok(Math.abs(o.bodyAt("Earth", "2026-03-20T15:00Z").lon - 180) < 1, "Earth at equinox");
// Transfer windows: real Hohmann departures Nov–Dec 2026 and Dec 2028 – Jan 2029; ~260-day flights.
const w26 = o.nextTransferWindow("2026-06-01");
ok(w26.optimum >= "2026-10-15" && w26.optimum <= "2026-12-31", "2026 window " + w26.optimum);
ok(w26.transitDays > 250 && w26.transitDays < 265, "Hohmann transit days");
ok(Math.abs(o.phaseAngle(w26.optimum) - o.HOHMANN_PHASE) < 1, "window phase ~44°");
const w2 = o.nextTransferWindow(w26.closes + "T23:59Z"), gap = days(w2.optimum, w26.optimum);
ok(gap > 740 && gap < 830, "windows ~26 months apart " + gap);
ok(o.nextTransferWindow(w26.optimum).open && !o.nextTransferWindow("2026-06-01").open, "window open flag");
// The Silence: ~2 weeks around each conjunction, Sun within 2° of the line.
const s = o.nextSilence("2025-12-01");
ok(s.starts <= "2026-01-09" && s.ends >= "2026-01-09" && s.days >= 8 && s.days <= 20, `2026 silence ${s.starts}..${s.ends}`);
ok(o.isSilence("2026-01-09") && !o.isSilence("2026-03-01") && !o.isSilence("2027-02-19"), "isSilence");
ok(o.nextSilence("2026-01-10").starts === s.starts && o.nextSilence("2026-01-10").now, "current silence is returned while in it");
// The silence is offset from the window by roughly half a synodic cycle.
ok(days(o.nextSilence(w26.optimum).conjunction, w26.optimum) > 300, "silence offset from window");
// Extrapolation into the game's era: every cycle 2105–2140 has a window, an opposition and a Silence.
let t = "2105-01-01", prev = null;
for (let i = 0; i < 16; i++) {
  const sil = o.nextSilence(t);
  ok(sil && sil.days >= 7 && sil.days <= 22, `silence ${sil.starts} lasts ${sil.days}d`);
  ok(o.elongation(sil.conjunction) < 2, "elongation small at conjunction " + sil.conjunction);
  if (prev) { const g = days(sil.starts, prev.starts); ok(g > 740 && g < 830, "silences ~26 months apart " + g); }
  prev = sil; t = sil.ends + "T23:59Z";
}
// Calendar (rules) keeps the Phase 1 API and returns computed values.
ok(Array.isArray(cal.CALENDAR) && cal.CALENDAR.length >= 18 && cal.CALENDAR.every((r) => r.opposition && r.window.opens < r.window.closes && r.silence.starts <= r.silence.ends), "CALENDAR rows");
ok(cal.CALENDAR.every((r) => r.window.closes < r.opposition && r.silence.starts > r.opposition), "window before, silence after each opposition");
const w = cal.nextWindow("2110-03-01");
ok(w.opens === "2110-01-13" || days(w.optimum, "2110-02-12") < 4, "2110 window " + JSON.stringify(w));
ok(cal.inWindow("2110-03-01") && !cal.inWindow("2110-06-01"), "inWindow");
const sil = cal.nextSilence("2110-03-01");
ok(sil.starts.startsWith("2111-07") && cal.inSilence(sil.conjunction) && !cal.inSilence("2110-03-01"), "2111 silence " + sil.starts);
ok(cal.lightLagMinutes("2110-03-01") > 3 && cal.lightLagMinutes("2110-03-01") < 23, "light lag in range");
// Performance: header calls inSilence on every draw.
let t0 = performance.now(); for (let i = 0; i < 300; i++) cal.inSilence(`2${110 + (i % 30)}-0${1 + (i % 9)}-15`); ok(performance.now() - t0 < 1500, "inSilence is fast");
// Fog of war: map code never reads hidden world state.
for (const f of fs.readdirSync(new URL("../../src/maps/", import.meta.url))) {
  const src = fs.readFileSync(new URL("../../src/maps/" + f, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1"); // code only
  ok(!/\.world\b|\bhidden\b\s*[\[.]|trueAttitude|agenda|secrets/.test(src), `src/maps/${f} reads no hidden state`);
}
console.log(`test_orbits: ${n} checks passed`);
