// Game time: ISO date-time strings in Earth time (UTC). Mars sol shown as flavour.
const MS = { minutes: 6e4, hours: 36e5, days: 864e5, weeks: 6048e5 };
export const toDate = (iso) => new Date(/T/.test(iso) ? iso : iso + "T08:00:00Z");
export const toISO = (d) => d.toISOString().slice(0, 16) + "Z";

export function addElapsed(iso, el = {}) {
  const d = toDate(iso);
  let ms = 0;
  for (const [k, n] of Object.entries(el || {})) {
    const v = Number(n);
    if (!Number.isFinite(v) || v <= 0) continue;
    if (MS[k]) ms += v * MS[k];
    else if (k === "months") d.setUTCMonth(d.getUTCMonth() + Math.floor(v)), ms += (v % 1) * 30 * MS.days;
    else if (k === "years") d.setUTCFullYear(d.getUTCFullYear() + Math.floor(v));
  }
  return toISO(new Date(d.getTime() + ms));
}
// Clamp an elapsed object to sane bounds (a turn spans minutes to a few months).
export function normElapsed(el) {
  const out = {};
  if (!el || typeof el !== "object") return { minutes: 30 };
  const lim = { minutes: 600, hours: 72, days: 60, weeks: 12, months: 3 };
  for (const k of Object.keys(lim)) {
    const v = Number(el[k]);
    if (Number.isFinite(v) && v > 0) out[k] = Math.min(v, lim[k]);
  }
  return Object.keys(out).length ? out : { minutes: 30 };
}
export const elapsedMs = (from, to) => toDate(to) - toDate(from);
// Month boundaries crossed between two times, as ["2110-04", ...].
export function monthsCrossed(from, to) {
  const a = toDate(from), b = toDate(to), out = [];
  const d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1));
  while (d <= b) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export function fmtDate(iso, opts = {}) {
  const d = toDate(iso);
  const s = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return opts.short ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}` : s;
}
export function fmtTime(iso) { const d = toDate(iso); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; }
export function partOfDay(iso) { const h = toDate(iso).getUTCHours(); return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night"; }
// Sol count since the First Convoys landed (2097-01-01), flavour only.
export function sol(iso) { return Math.floor((toDate(iso) - Date.UTC(2097, 0, 1)) / 88775244) + 1; }
export const yearOf = (iso) => toDate(iso).getUTCFullYear();
export function describeElapsed(el) {
  return Object.entries(el || {}).map(([k, v]) => `${v} ${v == 1 ? k.replace(/s$/, "") : k}`).join(", ");
}
