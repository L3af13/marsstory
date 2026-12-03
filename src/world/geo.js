// Geography helpers for the world: resolve place names to ground coordinates or system bodies,
// distances on Mars, and bounded movement. Pure functions (unit-tested in node).
import { REGIONS, BODIES } from "./data.js";

const R_MARS = 3389.5;
export const normLon = (lon) => ((Number(lon) % 360) + 360) % 360;
export const clampLat = (lat) => Math.max(-90, Math.min(90, Number(lat)));

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R_MARS * Math.asin(Math.min(1, Math.sqrt(s)));
}
// Move from a toward b by at most maxKm (linear in lon/lat, shortest way round in longitude).
export function moveToward(a, b, maxKm) {
  const d = distanceKm(a, b);
  if (d <= maxKm || d === 0) return { lon: normLon(b.lon), lat: clampLat(b.lat) };
  const f = maxKm / d;
  let dl = b.lon - a.lon; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
  return { lon: +normLon(a.lon + dl * f).toFixed(2), lat: +clampLat(a.lat + (b.lat - a.lat) * f).toFixed(2) };
}
// Offset a point by up to km in a seeded random direction (for fuzzy rumours).
export function jitter(p, km, rand) {
  if (!km) return { lon: p.lon, lat: p.lat };
  const ang = rand() * 2 * Math.PI, dist = rand() * km;
  const dLat = (dist / R_MARS) * (180 / Math.PI) * Math.cos(ang);
  const dLon = ((dist / R_MARS) * (180 / Math.PI) * Math.sin(ang)) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180));
  return { lon: +normLon(p.lon + dLon).toFixed(2), lat: +clampLat(p.lat + dLat).toFixed(2) };
}

// A geo index over canon places (data/places.json: {name, coords:{lon,lat}}) and atlas regions.
export function createGeo(places = []) {
  const named = [];
  for (const p of places) if (p && p.coords && Number.isFinite(p.coords.lon)) named.push({ name: p.name, short: p.name.split(" (")[0], lon: p.coords.lon, lat: p.coords.lat, place: true });
  for (const [n, [lon, lat]] of Object.entries(REGIONS)) named.push({ name: n, short: n, lon, lat, place: false });
  // longest names first so "Corvane prospect camp" beats "Corvane Arcadia"-style partial hits
  named.sort((a, b) => b.short.length - a.short.length);
  const ALIAS = [[/\bArcadia\b/i, "Corvane Arcadia"], [/\bUtopia\b/i, "Utopia settlements"], [/\bZhurong\b/i, "Zhurong Landing"], [/\bJezero\b|Federation colony/i, "Federation colony"], [/\bChryse\b|Accord (state )?colony/i, "Accord state colony"],
    [/Sol Nascente/i, "Sol Nascente colony"], [/\bHellas\b|Concord lease/i, "Concord lease"], [/Gaia'?s Gate|Arsia Mons/i, "Gaia's Gate"], [/Bountiful|Acidalia/i, "Bountiful"], [/Medusae/i, "Medusae haven"], [/\bNoctis\b/i, "Noctis squatters"],
    [/Bastion/i, "Bastion station"], [/Frontier (Lines )?(launch )?field/i, "Frontier Lines launch field"], [/Compact launch field/i, "Compact launch field"], [/\bHollow\b/i, "Hollow (lost in the Great Storm)"], [/\bHebes\b|Bustani/i, "Bustani"]];
  const byName = (n) => named.find((x) => x.name === n);
  function resolve(where) {
    const w = String(where || "").trim(); if (!w) return null;
    // system bodies first: Phobos, Luna, Earth, orbit
    if (/\bPhobos\b|Stickney/i.test(w)) return { body: "Phobos", name: "Phobos" };
    if (/\bDeimos\b/i.test(w)) return { body: "Deimos", name: "Deimos" };
    if (/\b(Luna|the Moon|lunar)\b/i.test(w)) return { body: "Luna", name: "Luna" };
    if (/\bScar\b/.test(w)) return { body: "Scar", name: "the Scar" };
    if (/\bCeres\b/i.test(w)) return { body: "Ceres", name: "Ceres" };
    if (/\bVesta\b|\bthe Belt\b/i.test(w)) return { body: /Vesta/i.test(w) ? "Vesta" : "Ceres", name: /Vesta/i.test(w) ? "Vesta" : "the Belt" };
    if (/\bEarth\b/i.test(w) && !/Earth-?born|Earther/i.test(w)) return { body: "Earth", name: "Earth" };
    if (/\b(Mars orbit|in orbit|orbit)\b/i.test(w)) return { body: "Mars", name: "Mars orbit" };
    const exact = named.find((x) => x.place && (w === x.name || w.includes(x.short)));
    if (exact) return { lon: exact.lon, lat: exact.lat, name: exact.name };
    for (const [re, n] of ALIAS) if (re.test(w)) { const p = byName(n); if (p) return { lon: p.lon, lat: p.lat, name: p.name }; }
    const reg = named.find((x) => !x.place && w.toLowerCase().includes(x.short.toLowerCase()));
    if (reg) return { lon: reg.lon, lat: reg.lat, name: reg.name };
    return null;
  }
  return { resolve, named, distanceKm };
}
export const isBody = (b) => BODIES.includes(b);
