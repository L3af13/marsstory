// Solar-system map ("System" tab). Heliocentric plot from orbits.js at the game date, with two local
// views (Mars and its moons; Earth, Luna and the Scar). Ships, convoys, tankers and stations come only
// from ctx.intel.markers("system"). The time scrubber is display-only: it never touches ctx.state.
import { h, mount } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import * as O from "./orbits.js";
import { s, stext, glyph, kindOf, kindLabel, shipRows, SOURCE, STYLE_WORD, ageText, reliabilityWord, ageFade } from "./marks.js";

const DAY = 864e5;
const PLANET = {
  Mercury: { col: "#9c8f86", px: 3, faint: true }, Venus: { col: "#d9c39a", px: 4.5, faint: true },
  Earth: { col: "#5aa7ff", px: 7 }, Mars: { col: "#ff6a3d", px: 6.5 }, Jupiter: { col: "#d8b48a", px: 7, faint: true },
  Ceres: { col: "#c9c2bb", px: 4 }, Vesta: { col: "#c9c2bb", px: 3.5 },
};
const GROUP = { Earth: "Earth", Luna: "Earth", Scar: "Earth", Mars: "Mars", Phobos: "Mars", Deimos: "Mars", Ceres: "Ceres", Vesta: "Vesta", Mercury: "Mercury", Venus: "Venus", Jupiter: "Jupiter" };
const MODES = [["system", "Inner system"], ["mars", "Mars & moons"], ["earth", "Earth & Luna"]];
const normBody = (b) => { const k = Object.keys(GROUP).find((x) => x.toLowerCase() === String(b || "").trim().toLowerCase()); return k || null; };

export function createSystemMap() {
  let mode = "system", offset = 0, ctxRef = null, markers = [], sel = null, sig = "";
  const svg = s("svg", { class: "sys-svg", role: "img", "aria-label": "Plot of the inner solar system" });
  const banner = h("div.sys-banner", { hidden: true, role: "status" });
  const scrubNote = h("div.sys-scrubnote", { hidden: true });
  const dateBig = h("span.sys-date");
  const card = h("div.map-card", { hidden: true, role: "region", "aria-label": "Selected", "aria-live": "polite" });
  const modeBox = h("div.seg.sys-modes", { role: "group", "aria-label": "View" });
  const stage = h("div.map-stage.sys-stage", null, svg, h("div.map-hud", null, h("span.kicker", null, "Plot · ecliptic, top down"), dateBig), modeBox, banner, scrubNote, card);
  const nowBox = h("div.sys-now");
  const range = h("input.sys-range", { type: "range", min: -365, max: 365, step: 1, value: 0, "aria-label": "Scrub the plot in time (display only)" });
  const rangeLab = h("span.sys-range-lab");
  const backBtn = h("button.btn.ghost.sys-back", { type: "button", disabled: true, on: { click: () => { offset = 0; range.value = 0; redraw(); } } }, "Back to now");
  const stepBtn = (label, d) => h("button.btn.icon.sys-step", { type: "button", "aria-label": `${d > 0 ? "Forward" : "Back"} ${Math.abs(d)} days`, on: { click: () => { offset = Math.max(-365, Math.min(365, offset + d)); range.value = offset; redraw(); } } }, label);
  range.addEventListener("input", () => { offset = Number(range.value) || 0; redraw(); });
  const listBox = h("div.map-intel");
  const side = h("aside.map-side", null,
    h("section.map-sec", null, h("h3.map-h", null, "Time"), h("div.sys-scrub", null, stepBtn("«", -30), range, stepBtn("»", 30)), h("div.sys-scrub-foot", null, rangeLab, backBtn),
      h("p.map-fine", null, "Scrubbing moves the plot only. The game's date does not change.")),
    h("section.map-sec", null, h("h3.map-h", null, "Earth–Mars"), nowBox),
    h("section.map-sec", null, h("h3.map-h", null, "Ships & stations you know of"), listBox));
  const root = h("div.map-shell.sys-shell", null, stage, side);

  const now = () => (ctxRef?.state?.time ? O.toMs(ctxRef.state.time) : Date.UTC(2110, 2, 1));
  const shown = () => now() + offset * DAY;
  const W = () => stage.clientWidth || 1, H = () => stage.clientHeight || 1;

  function drawModes() {
    mount(modeBox, MODES.map(([id, label]) => h("button", { type: "button", "aria-pressed": String(mode === id), on: { click: () => { mode = id; sel = null; card.hidden = true; drawModes(); redraw(); } } }, label)));
  }

  // ---------- body positions in the current view's units ----------
  function helio(body, t) {
    const g = GROUP[normBody(body)];
    if (!g) return null;
    const b = O.bodyAt(g, t);
    return b ? { x: b.x, y: -b.y, r: b.r, lon: b.lon } : null;
  }
  // A route marker: Hohmann-ish arc in polar coordinates, prograde from origin to destination.
  function routeState(m, t) {
    const r = m.route, d0 = O.toMs(r.depart), d1 = O.toMs(r.arrive);
    if (!Number.isFinite(d0) || !Number.isFinite(d1) || d1 <= d0) return null;
    const a = helio(r.from, d0), b = helio(r.to, d1);
    if (!a || !b) return null;
    const f = Math.max(0, Math.min(1, (t - d0) / (d1 - d0)));
    const th0 = Math.atan2(-a.y, a.x), th1 = Math.atan2(-b.y, b.x);
    let dth = th1 - th0; while (dth < 0) dth += 2 * Math.PI; while (dth >= 2 * Math.PI) dth -= 2 * Math.PI;
    const local = GROUP[normBody(r.from)] === GROUP[normBody(r.to)];
    const at = (u) => { const rr = a.r + (b.r - a.r) * (1 - Math.cos(Math.PI * u)) / 2, th = th0 + dth * u; return { x: rr * Math.cos(th), y: -rr * Math.sin(th) }; };
    const phase = t < d0 ? "waiting" : t > d1 ? "arrived" : "transit";
    const pos = local ? (f < 0.5 ? helio(r.from, t) : helio(r.to, t)) : phase === "waiting" ? helio(r.from, t) : phase === "arrived" ? helio(r.to, t) : at(f);
    const path = local ? [] : Array.from({ length: 49 }, (_, i) => at(i / 48));
    return { f, phase, pos, path, d0, d1, local };
  }

  // ---------- drawing ----------
  let K = 1;
  function setView(cx, cy, span) { // span = units across the smaller side
    const ar = W() / H(); const w = ar >= 1 ? span * ar : span, hh = ar >= 1 ? span : span / ar;
    svg.setAttribute("viewBox", `${cx - w / 2} ${cy - hh / 2} ${w} ${hh}`); K = w / W();
  }
  function stars(g, cx, cy, w) {
    let x = 12345; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 140; i++) s("circle", { cx: cx + (rnd() - 0.5) * w * 1.6, cy: cy + (rnd() - 0.5) * w * 1.6, r: (0.4 + rnd() * 0.9) * K, fill: "#f3e9e2", opacity: 0.15 + rnd() * 0.35 }, g);
  }
  // Text is set in screen pixels inside a scale(K) group: browsers cap very large font sizes,
  // which the Earth–Moon view (K ≈ 2,400 km per px) would otherwise hit.
  const label = (g, x, y, str, opt = {}) => stext(s("g", { transform: `scale(${K})` }, g), x / K, y / K, str, { "font-size": opt.size || 12, "font-weight": opt.weight || 600, "text-anchor": opt.anchor || "middle", "dominant-baseline": "middle", fill: opt.fill || "#f3e9e2", "fill-opacity": opt.op ?? 1, stroke: "#0c0806", "stroke-width": 3, "paint-order": "stroke", "font-family": "Barlow Condensed, Barlow, sans-serif", "letter-spacing": ".06em", "pointer-events": "none" });
  function asButton(g, aria, fn) {
    g.setAttribute("tabindex", "0"); g.setAttribute("role", "button"); g.setAttribute("aria-label", aria);
    g.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
  }
  function markerAt(g, m, x, y, extra = "", left = false) {
    const [, col] = kindOf(m.kind), on = sel === m.id, solid = m.style === "solid";
    const mg = s("g", { class: "sys-mk" + (on ? " on" : ""), opacity: ageFade(m.ageDays), "data-id": m.id }, g);
    s("circle", { cx: x, cy: y, r: 22 * K, fill: "transparent" }, mg);
    if (on) s("circle", { cx: x, cy: y, r: 16 * K, fill: "none", stroke: "#ff8a4c", "stroke-width": 2.5 * K }, mg);
    if (m.style === "fuzzy") s("circle", { cx: x, cy: y, r: 20 * K, fill: col, "fill-opacity": 0.12, stroke: col, "stroke-opacity": 0.6, "stroke-dasharray": `${4 * K} ${3 * K}`, "stroke-width": 1.2 * K }, mg);
    s("circle", { cx: x, cy: y, r: 10.5 * K, fill: solid ? col : "#120c0ae6", stroke: solid ? "#120c0a" : col, "stroke-width": 2 * K, "stroke-dasharray": m.style === "fuzzy" ? `${3 * K} ${2.4 * K}` : null }, mg);
    const gg = s("g", { transform: `translate(${x} ${y})` }, mg); glyph(gg, m.kind, 14 * K, solid ? "#120c0a" : col);
    const name = W() < 520 && m.label.length > 20 ? m.label.slice(0, 18).trimEnd() + "…" : m.label;
    label(mg, x + (left ? -14 : 14) * K, y, `${name}${extra}`, { anchor: left ? "end" : "start", size: 11.5, op: 0.95 });
    asButton(mg, `${m.ship?.class ? m.ship.class + " " + m.ship.name : kindLabel(m.kind)}: ${m.label}, ${STYLE_WORD[m.style] || ""} ${ageText(m.ageDays)}`, () => { sel = m.id; showCard(); redraw(); });
  }
  function fan(items) { // spread markers that share a spot (ships at Phobos, a convoy and its escort)
    const groups = new Map();
    for (const it of items) { const key = Math.round(it.x / (16 * K)) + ":" + Math.round(it.y / (16 * K)); (groups.get(key) || groups.set(key, []).get(key)).push(it); }
    // stack them in a column below the spot, so labels (which sit beside each marker) never cross
    // each other or the body's own name above it
    for (const g of groups.values()) if (g.length > 1) g.forEach((it, i) => { it.y += (14 + i * 26) * K; });
    return items;
  }

  function drawSystem(t) {
    const span = 7.6;
    setView(0, 0, span);
    const bg = s("g", {}, svg); stars(bg, 0, 0, span * 2);
    // belt band
    s("circle", { r: 2.7, fill: "none", stroke: "#c9b8a8", "stroke-opacity": 0.09, "stroke-width": 1.1 }, svg);
    let x = 777; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const belt = s("g", { opacity: 0.5 }, svg);
    for (let i = 0; i < 420; i++) { const a = rnd() * Math.PI * 2, r = 2.15 + rnd() * 1.15; s("circle", { cx: r * Math.cos(a), cy: r * Math.sin(a), r: 0.7 * K, fill: "#cdbfb3", opacity: 0.25 + rnd() * 0.4 }, belt); }
    label(svg, 0, -3.42, "THE BELT", { size: 11, op: 0.55, fill: "#cdbfb3" });
    // orbits
    for (const b of ["Mercury", "Venus", "Earth", "Mars", "Ceres", "Vesta"]) {
      const pts = O.orbitPath(b, t, b === "Ceres" || b === "Vesta" ? 120 : 160).map(([px, py]) => `${px.toFixed(4)},${(-py).toFixed(4)}`).join(" ");
      s("polygon", { points: pts, fill: "none", stroke: PLANET[b].col, "stroke-opacity": PLANET[b].faint ? 0.18 : b === "Ceres" || b === "Vesta" ? 0.16 : 0.38, "stroke-width": (PLANET[b].faint ? 0.8 : 1.1) * K, "stroke-dasharray": b === "Ceres" || b === "Vesta" ? `${3 * K} ${3 * K}` : null }, svg);
    }
    // sun
    const glow = s("radialGradient", { id: "sys-sun" }, s("defs", {}, svg));
    s("stop", { offset: "0", "stop-color": "#fff4d6" }, glow); s("stop", { offset: ".35", "stop-color": "#ffc35a", "stop-opacity": ".9" }, glow); s("stop", { offset: "1", "stop-color": "#ff8a4c", "stop-opacity": "0" }, glow);
    s("circle", { r: 30 * K, fill: "url(#sys-sun)" }, svg); s("circle", { r: 6 * K, fill: "#fff4d6" }, svg);
    const E = helio("Earth", t), M = helio("Mars", t);
    // Earth–Mars line; red in the Silence
    const silent = O.isSilence(t);
    s("line", { x1: E.x, y1: E.y, x2: M.x, y2: M.y, stroke: silent ? "#ff5a4a" : "#f3e9e2", "stroke-opacity": silent ? 0.9 : 0.35, "stroke-width": (silent ? 2 : 1) * K, "stroke-dasharray": `${5 * K} ${4 * K}` }, svg);
    const dist = O.earthMarsDistance(t);
    if (Math.hypot(E.x - M.x, E.y - M.y) / K > 140) label(svg, (E.x + M.x) / 2, (E.y + M.y) / 2 - 10 * K, `${dist.lightMin.toFixed(1)} light-min`, { size: 11, op: 0.8, fill: silent ? "#ff7a66" : "#e0d2c8" });
    // transfer arc preview while a window is open
    const w = O.nextTransferWindow(t);
    if (w && w.open) {
      const arr = O.toMs(w.optimum) + O.HOHMANN_DAYS * DAY, Ma = helio("Mars", arr);
      const pts = []; const th0 = Math.atan2(-E.y, E.x), th1 = Math.atan2(-Ma.y, Ma.x); let d = th1 - th0; while (d < 0) d += 2 * Math.PI;
      for (let i = 0; i <= 48; i++) { const u = i / 48, rr = E.r + (Ma.r - E.r) * (1 - Math.cos(Math.PI * u)) / 2, th = th0 + d * u; pts.push(`${rr * Math.cos(th)},${-rr * Math.sin(th)}`); }
      s("polyline", { points: pts.join(" "), fill: "none", stroke: "#71e0b5", "stroke-opacity": 0.55, "stroke-width": 1.4 * K, "stroke-dasharray": `${2 * K} ${4 * K}` }, svg);
      label(svg, Ma.x, Ma.y + 16 * K, "window: arrival", { size: 10.5, fill: "#71e0b5", op: 0.8 });
    }
    // Jupiter as an edge pointer
    const J = O.bodyAt("Jupiter", t), ja = Math.atan2(-J.y, J.x), jr = 3.62;
    const jx = jr * Math.cos(ja), jy = jr * Math.sin(ja);
    s("circle", { cx: jx, cy: jy, r: PLANET.Jupiter.px * K, fill: PLANET.Jupiter.col, opacity: 0.6 }, svg);
    label(svg, jx, jy + 14 * K, `Jupiter (${J.r.toFixed(1)} AU) →`, { size: 10.5, op: 0.6 });
    // bodies
    for (const b of ["Mercury", "Venus", "Ceres", "Vesta", "Earth", "Mars"]) {
      const p = helio(b, t), P = PLANET[b];
      const g = s("g", { class: "sys-body" }, svg);
      if (b === "Earth" || b === "Mars") {
        s("circle", { cx: p.x, cy: p.y, r: 22 * K, fill: "transparent" }, g);
        asButton(g, b === "Earth" ? "Zoom to Earth and Luna" : "Zoom to Mars and its moons", () => { mode = b === "Earth" ? "earth" : "mars"; drawModes(); redraw(); });
      }
      s("circle", { cx: p.x, cy: p.y, r: P.px * K, fill: P.col, opacity: P.faint ? 0.55 : 1, stroke: "#0c0806", "stroke-width": K }, g);
      label(g, p.x, p.y - (P.px + 9) * K, b === "Earth" ? "EARTH · LUNA" : b.toUpperCase(), { size: P.faint ? 10.5 : 12.5, op: P.faint ? 0.55 : 1, fill: P.faint ? "#cdbfb3" : P.col });
    }
    // intel: ships in transit are drawn on their arcs; anything at Earth or Mars (or their moons, the Scar)
    // is counted on a chip beside the planet that opens the local view; Belt bodies get their own markers.
    const items = [], chips = { Earth: [], Mars: [] };
    for (const m of markers) {
      let anchor = null, extra = "";
      if (m.route) {
        const r = routeState(m, t); if (!r) continue;
        if (r.path.length) {
          const pts = r.path.map((p) => `${p.x},${p.y}`);
          const cut = Math.round(r.f * 48);
          const col = kindOf(m.kind)[1];
          s("polyline", { points: pts.join(" "), fill: "none", stroke: col, "stroke-opacity": 0.35 * ageFade(m.ageDays), "stroke-width": 1.2 * K, "stroke-dasharray": `${4 * K} ${3 * K}` }, svg);
          if (cut > 0 && r.phase === "transit") s("polyline", { points: pts.slice(0, cut + 1).join(" "), fill: "none", stroke: col, "stroke-opacity": 0.8 * ageFade(m.ageDays), "stroke-width": 1.8 * K }, svg);
        }
        if (r.phase === "transit" && !r.local) { items.push({ m, x: r.pos.x, y: r.pos.y, extra: ` · ${Math.round(r.f * 100)}%` }); continue; }
        anchor = normBody(r.phase === "arrived" ? m.route.to : m.route.from);
      } else if (m.body) anchor = normBody(m.body);
      else if (m.pos && Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y)) { items.push({ m, x: m.pos.x, y: -m.pos.y, extra }); continue; }
      if (!anchor) continue;
      const g = GROUP[anchor];
      if (chips[g]) { chips[g].push(m); continue; }
      const p = helio(anchor, t); if (p) items.push({ m, x: p.x, y: p.y + 16 * K, extra });
    }
    const ig = s("g", {}, svg);
    for (const it of fan(items)) markerAt(ig, it.m, it.x, it.y, it.extra);
    for (const [planet, list] of Object.entries(chips)) {
      if (!list.length) continue;
      const p = helio(planet, t), col = PLANET[planet].col, side = planet === "Earth" ? 1 : -1;
      const x = p.x + side * 30 * K, y = p.y + 14 * K;
      const g = s("g", { class: "sys-chip" }, ig);
      s("circle", { cx: x, cy: y, r: 22 * K, fill: "transparent" }, g);
      s("rect", { x: x - 15 * K, y: y - 10 * K, width: 30 * K, height: 20 * K, rx: 3 * K, fill: "#120c0ae6", stroke: col, "stroke-width": 1.5 * K }, g);
      stext(g, x, y + 0.5 * K, `${list.length} ›`, { "font-size": 12 * K, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "middle", fill: col, "font-family": "Barlow Condensed, sans-serif", "pointer-events": "none" });
      asButton(g, `${list.length} known at ${planet === "Earth" ? "Earth and Luna" : "Mars and its moons"}: open the close-up`, () => { mode = planet === "Earth" ? "earth" : "mars"; drawModes(); redraw(); });
    }
  }

  function drawLocal(t, planet) {
    const isMars = planet === "Mars";
    const R = O.RADIUS_KM[planet];
    const span = isMars ? 62000 : 900000;
    setView(0, 0, span);
    stars(s("g", {}, svg), 0, 0, span * 2);
    const E = O.bodyAt("Earth", t), M = O.bodyAt("Mars", t), self = isMars ? M : E, other = isMars ? E : M;
    // direction arrows: to the Sun and to the other planet (screen frame = ecliptic, y up)
    const arrow = (dx, dy, text, col, flip = 1) => {
      const a = Math.atan2(-dy, dx), rr = span * 0.4, x = rr * Math.cos(a), y = rr * Math.sin(a);
      s("line", { x1: x * 0.82, y1: y * 0.82, x2: x, y2: y, stroke: col, "stroke-width": 1.5 * K, "stroke-opacity": 0.7 }, svg);
      s("circle", { cx: x, cy: y, r: 3 * K, fill: col }, svg);
      label(svg, x, y + flip * (y > 0 ? 14 : -14) * K, text, { size: 11, fill: col, op: 0.85, anchor: x > span * 0.15 ? "end" : x < -span * 0.15 ? "start" : "middle" });
    };
    arrow(-self.x, -self.y, "TO THE SUN", "#ffc35a", -1);
    const d = O.earthMarsDistance(t);
    arrow(other.x - self.x, other.y - self.y, isMars ? `TO EARTH · ${d.lightMin.toFixed(1)} light-min` : `TO MARS · ${d.lightMin.toFixed(1)} light-min`, isMars ? "#5aa7ff" : "#ff6a3d");
    // planet to scale (min size)
    const pr = Math.max(R, 9 * K);
    s("circle", { r: pr, fill: isMars ? "#8a3a22" : "#1d4f8f", stroke: isMars ? "#ff6a3d" : "#5aa7ff", "stroke-width": 1.5 * K }, svg);
    // terminator: shade the half facing away from the Sun
    const ul = Math.hypot(self.x, self.y) || 1, ux = -self.x / ul, uy = self.y / ul, base = Math.atan2(ux, -uy);
    const night = Array.from({ length: 33 }, (_, i) => { const a = base + (Math.PI * i) / 32; return `${pr * Math.cos(a)},${pr * Math.sin(a)}`; });
    s("polygon", { points: night.join(" "), fill: "#000", "fill-opacity": 0.5 }, svg);
    label(svg, 0, pr + 17 * K, planet.toUpperCase(), { size: 13, fill: isMars ? "#ff6a3d" : "#5aa7ff" });
    const moons = isMars ? ["Phobos", "Deimos"] : ["Luna"];
    const where = {};
    for (const mn of moons) {
      const mm = O.MOONS[mn], a = (O.moonAngle(mn, t) * Math.PI) / 180;
      s("circle", { r: mm.aKm, fill: "none", stroke: "#cdbfb3", "stroke-opacity": 0.3, "stroke-width": K, "stroke-dasharray": `${3 * K} ${4 * K}` }, svg);
      const x = mm.aKm * Math.cos(a), y = -mm.aKm * Math.sin(a);
      where[mn] = { x, y: y + 22 * K };
      s("circle", { cx: x, cy: y, r: Math.max(O.RADIUS_KM[mn], (mn === "Luna" ? 5 : 3.5) * K), fill: "#c9c2bb", stroke: "#0c0806", "stroke-width": K }, svg);
      label(svg, x, y - 13 * K, mn.toUpperCase(), { size: 11.5 });
      if (mn === "Luna") { // the Scar: debris spread through lunar orbit (not to scale)
        let z = 99; const rnd = () => ((z = (z * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 70; i++) { const aa = rnd() * Math.PI * 2, rr = (14 + rnd() * 10) * K; s("circle", { cx: x + rr * Math.cos(aa), cy: y + rr * Math.sin(aa), r: 0.9 * K, fill: "#ffb07f", opacity: 0.35 + rnd() * 0.4 }, svg); }
        label(svg, x, y + 34 * K, "THE SCAR · debris field", { size: 10.5, fill: "#ffb07f", op: 0.8 });
        where.Scar = { x: x + 30 * K, y: y - 26 * K };
      }
    }
    if (isMars) label(svg, 0, -O.MOONS.Deimos.aKm - 10 * K, "orbits to scale · moon phases indicative", { size: 10, op: 0.5 });
    else label(svg, 0, -O.MOONS.Luna.aKm - 12 * K, "Luna's orbit to scale · bodies enlarged", { size: 10, op: 0.5 });
    const items = [], atPlanet = [];
    let transit = 0;
    for (const m of markers) {
      const b = normBody(m.body);
      if (b && GROUP[b] === planet) { if (where[b]) items.push({ m, x: where[b].x, y: where[b].y }); else atPlanet.push(m); continue; }
      if (m.route) {
        const r = routeState(m, t); if (!r) continue;
        const at = r.phase === "waiting" ? normBody(m.route.from) : r.phase === "arrived" ? normBody(m.route.to) : null;
        if (at && GROUP[at] === planet) { if (where[at]) items.push({ m, x: where[at].x, y: where[at].y }); else atPlanet.push(m); }
        else if (r.phase === "transit" && (GROUP[normBody(m.route.to)] === planet || GROUP[normBody(m.route.from)] === planet)) transit++;
      }
    }
    for (const it of fan(items)) markerAt(svg, it.m, it.x, it.y, "", it.x < 0);
    // things at the planet itself stack in a column beside it, labels outward
    // (on the side away from the moons that carry markers, so the two groups don't collide)
    const lean = items.reduce((a, it) => a + Math.sign(it.x), 0), sideL = lean >= 0;
    atPlanet.forEach((m, i) => markerAt(svg, m, (sideL ? -1 : 1) * (pr + 30 * K), (i - (atPlanet.length - 1) / 2) * 30 * K, "", sideL));
    if (transit) label(svg, 0, span * 0.47 * (H() > W() ? H() / W() : 1) - 10 * K, `${transit} known in transit: see the inner-system view`, { size: 11, fill: "#ffc35a" });
  }

  function redraw() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const t = shown();
    if (mode === "system") drawSystem(t); else drawLocal(t, mode === "mars" ? "Mars" : "Earth");
    // readouts
    const iso = new Date(t).toISOString();
    dateBig.textContent = fmtDate(iso);
    const sil = O.nextSilence(t), inSil = O.isSilence(t);
    banner.hidden = !inSil;
    if (inSil) banner.textContent = `The Silence · the Sun stands between Earth and Mars · no signal until ${fmtDate(sil.ends, { short: true })}`;
    scrubNote.hidden = offset === 0;
    scrubNote.textContent = offset ? `Projection: ${offset > 0 ? "+" : ""}${offset} days. The game is still at ${fmtDate(ctxRef.state.time, { short: true })}.` : "";
    backBtn.disabled = offset === 0;
    rangeLab.textContent = offset ? `${offset > 0 ? "+" : "−"}${Math.abs(offset)} days` : "Now";
    drawNow(t, sil, inSil);
    stage.classList.toggle("silent", inSil);
  }
  const inDays = (from, iso) => { const d = Math.round((O.toMs(iso) - from) / DAY); return d === 0 ? "today" : d > 0 ? `in ${d} days` : `${-d} days ago`; };
  function drawNow(t, sil, inSil) {
    const d = O.earthMarsDistance(t), w = O.nextTransferWindow(t), rw = O.nextReturnWindow(t), opp = O.nextOpposition(t);
    const row = (k, v, sub, cls) => h("div.sys-row" + (cls ? "." + cls : ""), null, h("span.sys-k", null, k), h("span.sys-v", null, v), sub ? h("span.sys-sub", null, sub) : null);
    const f = (iso) => fmtDate(iso, { short: true });
    mount(nowBox,
      row("Distance", `${d.au.toFixed(2)} AU`, `${Math.round(d.km / 1e6)} million km`),
      row("Light lag", `${d.lightMin.toFixed(1)} min`, `one way · ${(d.lightMin * 2).toFixed(0)} min to ask and hear back`),
      row("Earth → Mars window", w.open ? "Open now" : f(w.opens), w.open ? `best ${f(w.optimum)} · closes ${f(w.closes)} · ~${w.transitDays}-day Hohmann run` : `${inDays(t, w.opens)} · best ${f(w.optimum)}, closes ${f(w.closes)}`, w.open ? "good" : ""),
      row("Mars → Earth window", rw.open ? "Open now" : f(rw.opens), rw.open ? `closes ${f(rw.closes)}` : inDays(t, rw.opens), rw.open ? "good" : ""),
      row("The Silence", inSil ? "Now" : f(sil.starts), inSil ? `until ${f(sil.ends)}` : `${inDays(t, sil.starts)} · about ${sil.days} days, to ${f(sil.ends)}`, inSil ? "bad" : ""),
      row("Closest approach", f(opp), inDays(t, opp)));
  }
  const dl = (rows) => h("dl.map-dl", null, rows.filter(Boolean).map(([k, v]) => [h("dt", null, k), h("dd", null, String(v))]));
  function showCard() {
    const m = markers.find((x) => x.id === sel);
    if (!m) { card.hidden = true; return; }
    const [, col] = kindOf(m.kind);
    const ico = s("svg", { viewBox: "-12 -12 24 24", width: 28, height: 28, "aria-hidden": "true" }); glyph(ico, m.kind, 20, col);
    const r = m.route ? routeState(m, shown()) : null;
    mount(card, h("button.map-close", { type: "button", "aria-label": "Close", on: { click: () => { sel = null; card.hidden = true; redraw(); } } }, "×"),
      h("div.map-card-body", null,
        h("div.map-card-kind", null, ico, h("span", null, m.ship?.class || kindLabel(m.kind)), h("span.map-stamp." + m.style, null, STYLE_WORD[m.style] || m.style)),
        h("h2.map-card-title", null, m.label),
        h("p.map-card-text", null, m.text),
        dl([...shipRows(m), ["Source", SOURCE[m.source] || m.source || "—"], ["As of", `${fmtDate(m.asOf, { short: true })} (${ageText(m.ageDays)})`],
          m.body ? ["At", m.body] : null,
          m.route ? ["Route", `${m.route.from} → ${m.route.to}`] : null,
          m.route ? ["Departs", fmtDate(m.route.depart, { short: true })] : null,
          m.route ? ["Arrives", fmtDate(m.route.arrive, { short: true })] : null,
          r ? ["Status", r.phase === "transit" ? `in transit, ${Math.round(r.f * 100)}% of the way` : r.phase === "waiting" ? "not yet departed" : "arrived"] : null]),
        m.route ? h("p.map-fine", null, "Position projected along the reported route; the ship may have changed course since.") : null,
        h("div.map-rel", null, h("span", null, "Reliability"), h("span.map-bar", null, h("i", { style: { width: Math.round((m.reliability ?? 0) * 100) + "%" } })), h("b", null, reliabilityWord(m.reliability ?? 0)))));
    card.hidden = false;
  }
  function drawList() {
    if (!markers.length) { mount(listBox, h("p.map-empty", null, "You know of no ships or stations off-world yet. Convoys, tankers and fleets appear here as news and reports reach you.")); return; }
    mount(listBox, h("ul.map-list", null, [...markers].sort((a, b) => a.ageDays - b.ageDays).map((m) => {
      const [, col] = kindOf(m.kind); const v = s("svg", { viewBox: "-12 -12 24 24", width: 22, height: 22, "aria-hidden": "true" }); glyph(v, m.kind, 18, col);
      const where = m.route ? `${m.route.from} → ${m.route.to}` : m.body || "";
      return h("li", null, h("button.map-item" + (sel === m.id ? ".on" : ""), { type: "button", on: { click: () => { sel = m.id; const b = normBody(m.body); if (b && GROUP[b] === "Mars" && b !== "Mars") mode = "mars"; else if (b && (b === "Luna" || b === "Scar")) mode = "earth"; else mode = "system"; drawModes(); showCard(); redraw(); } } },
        v, h("span.map-item-main", null, h("span.map-item-label", null, m.label), h("span.map-item-meta", null, [m.ship?.class ? `${m.ship.class}${m.label.includes(m.ship.name) ? "" : " " + m.ship.name}${m.ship.owner ? ", " + m.ship.owner : ""}` : kindLabel(m.kind), where, ageText(m.ageDays)].filter(Boolean).join(" · ")))));
    })));
  }
  function update(ctx) {
    ctxRef = ctx;
    markers = ctx.intel ? ctx.intel.markers("system") : [];
    const nsig = JSON.stringify([markers.map((m) => [m.id, m.ageDays]), ctx.state?.time]);
    if (nsig !== sig) { sig = nsig; if (sel && !markers.some((m) => m.id === sel)) { sel = null; card.hidden = true; } drawList(); if (sel) showCard(); }
  }
  new ResizeObserver(() => { if (stage.isConnected && ctxRef) redraw(); }).observe(stage);
  card.addEventListener("keydown", (e) => { if (e.key === "Escape") { sel = null; card.hidden = true; redraw(); } });

  return {
    root,
    render(el, ctx) {
      el.classList.add("map-panel");
      el.appendChild(root);
      if (!modeBox.firstChild) drawModes();
      update(ctx);
      redraw();
    },
    _debug: () => ({ mode, offset, markers: markers.length, sel }),
  };
}
