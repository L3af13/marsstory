// Orbital mechanics for the maps and the calendar (SPEC §5, §9). Pure functions, no DOM, no state.
// Planets: JPL "Keplerian elements for approximate positions of the major planets" (Standish),
// J2000 elements with per-century rates, mean anomaly propagated and Kepler's equation solved.
// Ceres and Vesta: osculating elements anchored on a perihelion date (good to a few degrees: flavour).
// Moons (Luna, Phobos, Deimos) are drawn in local diagrams; their phases are mean motion only.
// Every function takes a date as an ISO string ("2110-03-01" or "2110-03-01T08:00Z"), a Date or epoch ms.

const DEG = Math.PI / 180, DAY = 864e5, J2000 = Date.UTC(2000, 0, 1, 12);
export const AU_KM = 149597870.7;
export const C_KMS = 299792.458;
export const SILENCE_DEG = 2;          // the Sun within this many degrees of the Earth–Mars line
export const HOHMANN_PHASE = 44;        // Mars ahead of Earth (degrees) at the ideal Earth→Mars departure
export const RETURN_PHASE = -75;        // Earth ahead of Mars at the ideal Mars→Earth departure
export const WINDOW_HALF_DAYS = 30;     // a window is open this many days either side of the ideal date
export const HOHMANN_DAYS = Math.round(0.5 * Math.pow((1 + 1.5237) / 2, 1.5) * 365.25); // ≈ 259

// [a AU, e, I°, L°, ϖ°, Ω°] and rates per Julian century
const EL = {
  Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  Venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  Earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  Mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  Jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
};
// Minor bodies: [a, e, I, Ω, ω, perihelion ms]
const MINOR = {
  Ceres: [2.7675, 0.0785, 10.59, 80.27, 73.6, Date.UTC(2022, 11, 7)],
  Vesta: [2.3615, 0.0887, 7.14, 103.81, 151.2, Date.UTC(2021, 11, 26)],
};
export const BODIES = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Ceres", "Vesta"];
// Local systems (km, days). Phases are arbitrary but continuous: display only.
export const MOONS = {
  Luna: { parent: "Earth", aKm: 384400, periodD: 27.321661, l0: 218.3165 },
  Phobos: { parent: "Mars", aKm: 9376, periodD: 0.31891, l0: 0 },
  Deimos: { parent: "Mars", aKm: 23463, periodD: 1.26244, l0: 120 },
};
export const RADIUS_KM = { Earth: 6371, Luna: 1737, Mars: 3389.5, Phobos: 11, Deimos: 6 };

export function toMs(d) {
  if (d instanceof Date) return d.getTime();
  if (typeof d === "number") return d;
  const s = String(d || "");
  return Date.parse(/T/.test(s) ? s : s.slice(0, 10) + "T12:00:00Z");
}
export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const norm360 = (x) => ((x % 360) + 360) % 360;
const norm180 = (x) => { const y = norm360(x); return y > 180 ? y - 360 : y; };

function kepler(M, e) { // M, E in radians
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-10) break; }
  return E;
}
function toXYZ(a, e, I, Om, w, M) {
  const E = kepler(M, e);
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return { x, y, z, r: Math.hypot(x, y, z), lon: norm360(Math.atan2(y, x) / DEG) };
}
/** Heliocentric ecliptic position (AU) of one body at a date. */
export function bodyAt(name, date) {
  const t = toMs(date);
  if (EL[name]) {
    const T = (t - J2000) / (36525 * DAY);
    const [a, e, I, L, wb, Om] = EL[name][0].map((v, i) => v + EL[name][1][i] * T);
    return toXYZ(a, e, I * DEG, Om * DEG, (wb - Om) * DEG, norm180(L - wb) * DEG);
  }
  if (MINOR[name]) {
    const [a, e, I, Om, w, tp] = MINOR[name];
    const n = 0.9856076686 / Math.pow(a, 1.5); // deg/day
    return toXYZ(a, e, I * DEG, Om * DEG, w * DEG, norm180(n * (t - tp) / DAY) * DEG);
  }
  return null;
}
/** Angle (degrees, 0 = +x) of a moon around its parent: display only. */
export function moonAngle(name, date) { const m = MOONS[name]; return m ? norm360(m.l0 + 360 * ((toMs(date) - J2000) / DAY) / m.periodD) : 0; }

/** All bodies at a date: {Mercury..Vesta: {x,y,z,r,lon}, Luna/Phobos/Deimos: {angle, parent}}. */
export function positions(date) {
  const out = {};
  for (const b of BODIES) out[b] = bodyAt(b, date);
  for (const m of Object.keys(MOONS)) out[m] = { parent: MOONS[m].parent, angle: moonAngle(m, date) };
  return out;
}
/** Heliocentric longitude of Mars minus Earth's, in (-180, 180]. 0 = opposition, ±180 = conjunction. */
export function phaseAngle(date) { return norm180(bodyAt("Mars", date).lon - bodyAt("Earth", date).lon); }
/** Angle Sun–Earth–Mars (degrees): how far Mars appears from the Sun in Earth's sky. */
export function elongation(date) {
  const E = bodyAt("Earth", date), M = bodyAt("Mars", date);
  const sx = -E.x, sy = -E.y, sz = -E.z, mx = M.x - E.x, my = M.y - E.y, mz = M.z - E.z;
  const c = (sx * mx + sy * my + sz * mz) / (Math.hypot(sx, sy, sz) * Math.hypot(mx, my, mz));
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
}
/** {au, km, lightMin, lightSec}: Earth–Mars distance and one-way light lag. */
export function earthMarsDistance(date) {
  const E = bodyAt("Earth", date), M = bodyAt("Mars", date);
  const au = Math.hypot(M.x - E.x, M.y - E.y, M.z - E.z), km = au * AU_KM;
  return { au, km, lightSec: km / C_KMS, lightMin: km / C_KMS / 60 };
}

// ---- events: found by daily stepping, refined by bisection to ~10 minutes; cached in blocks ----
const BLOCK = 2000; // days
const blocks = new Map();
function refine(f, a, b, target) { // f(a)-target and f(b)-target differ in sign
  let fa = f(a) - target;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2, fm = f(m) - target; if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; }
  return (a + b) / 2;
}
function scanBlock(k) {
  if (blocks.has(k)) return blocks.get(k);
  const t0 = J2000 + k * BLOCK * DAY, ev = [];
  let prevT = t0 - DAY, prevP = phaseAngle(prevT), prevE = elongation(prevT), inSil = prevE < SILENCE_DEG, silStart = null;
  if (inSil) { // walk back to the true start of a silence that began before this block
    let s = prevT; while (elongation(s - DAY) < SILENCE_DEG) s -= DAY;
    silStart = refine(elongation, s - DAY, s, SILENCE_DEG);
  }
  for (let i = 0; i <= BLOCK; i++) {
    const t = t0 + i * DAY, p = phaseAngle(t), e = elongation(t);
    const cross = (target) => prevP > target && p <= target && prevP - p < 90;
    if (cross(0)) ev.push({ type: "opposition", t: refine(phaseAngle, prevT, t, 0) });
    if (cross(HOHMANN_PHASE)) ev.push({ type: "window", t: refine(phaseAngle, prevT, t, HOHMANN_PHASE) });
    if (cross(RETURN_PHASE)) ev.push({ type: "return", t: refine(phaseAngle, prevT, t, RETURN_PHASE) });
    if (prevP < -90 && p > 90) ev.push({ type: "conjunction", t: refine((x) => norm360(phaseAngle(x)), prevT, t, 180) });
    if (!inSil && e < SILENCE_DEG) { inSil = true; silStart = refine(elongation, prevT, t, SILENCE_DEG); }
    else if (inSil && e >= SILENCE_DEG) { inSil = false; if (silStart != null && silStart < t0 + BLOCK * DAY) ev.push({ type: "silence", t: silStart, end: refine(elongation, prevT, t, SILENCE_DEG) }); silStart = null; }
    prevT = t; prevP = p; prevE = e;
  }
  if (inSil && silStart != null) { // finish a silence that runs past the block
    let t = prevT; while (elongation(t) < SILENCE_DEG) t += DAY;
    ev.push({ type: "silence", t: silStart, end: refine(elongation, t - DAY, t, SILENCE_DEG) });
  }
  blocks.set(k, ev);
  return ev;
}
/** Events of a type from `from` onward (ms), at most `n`. Silences include ones still in progress. */
export function eventsAfter(type, from, n = 1) {
  const out = [];
  let k = Math.floor((from - J2000) / DAY / BLOCK) - 1;
  for (let guard = 0, max = 4 + Math.ceil(n * 800 / BLOCK); out.length < n && guard < max; guard++, k++) {
    for (const e of scanBlock(k)) if (e.type === type && (e.end ?? e.t) >= from && !out.some((o) => Math.abs(o.t - e.t) < 5 * DAY)) out.push(e);
  }
  return out.sort((a, b) => a.t - b.t).slice(0, n);
}

/** Next (or current) Earth→Mars transfer window: {opens, optimum, closes, arrive, transitDays, open}. */
export function nextTransferWindow(date) {
  const t = toMs(date);
  const e = eventsAfter("window", t - WINDOW_HALF_DAYS * DAY, 1)[0];
  if (!e) return null;
  const opens = e.t - WINDOW_HALF_DAYS * DAY, closes = e.t + WINDOW_HALF_DAYS * DAY;
  return { opens: isoDay(opens), optimum: isoDay(e.t), closes: isoDay(closes), arrive: isoDay(e.t + HOHMANN_DAYS * DAY), transitDays: HOHMANN_DAYS, open: t >= opens && t <= closes };
}
/** Next (or current) Mars→Earth window, same shape. */
export function nextReturnWindow(date) {
  const t = toMs(date);
  const e = eventsAfter("return", t - WINDOW_HALF_DAYS * DAY, 1)[0];
  if (!e) return null;
  const opens = e.t - WINDOW_HALF_DAYS * DAY, closes = e.t + WINDOW_HALF_DAYS * DAY;
  return { opens: isoDay(opens), optimum: isoDay(e.t), closes: isoDay(closes), arrive: isoDay(e.t + HOHMANN_DAYS * DAY), transitDays: HOHMANN_DAYS, open: t >= opens && t <= closes };
}
/** Is the Sun within SILENCE_DEG of the Earth–Mars line (solar conjunction blackout)? */
export function isSilence(date) { return elongation(date) < SILENCE_DEG; }
/** Next (or current) Silence: {starts, ends, conjunction, days, now}. */
export function nextSilence(date) {
  const t = toMs(date);
  const e = eventsAfter("silence", t, 1)[0];
  if (!e) return null;
  const c = eventsAfter("conjunction", e.t - 20 * DAY, 1)[0];
  return { starts: isoDay(e.t), ends: isoDay(e.end), conjunction: c ? isoDay(c.t) : isoDay((e.t + e.end) / 2), days: Math.round((e.end - e.t) / DAY), now: t >= e.t && t <= e.end };
}
export function nextOpposition(date) { const e = eventsAfter("opposition", toMs(date), 1)[0]; return e ? isoDay(e.t) : null; }
export function nextConjunction(date) { const e = eventsAfter("conjunction", toMs(date), 1)[0]; return e ? isoDay(e.t) : null; }
export function oppositions(from, n) { return eventsAfter("opposition", toMs(from), n).map((e) => isoDay(e.t)); }
export function conjunctions(from, n) { return eventsAfter("conjunction", toMs(from), n).map((e) => isoDay(e.t)); }
/** Points [[x, y], ...] (AU, ecliptic plane) tracing a body's orbit at a date, for drawing. */
export function orbitPath(name, date, n = 160) {
  const t = toMs(date), p = [];
  let period;
  if (EL[name]) { const a = EL[name][0][0]; period = 365.25 * Math.pow(a, 1.5); }
  else if (MINOR[name]) period = 365.25 * Math.pow(MINOR[name][0], 1.5);
  else return p;
  // sample by time over one period with the elements frozen at `date` (fine for drawing)
  for (let i = 0; i < n; i++) { const b = bodyAt(name, t + (i / n) * period * DAY); p.push([b.x, b.y]); }
  return p;
}
