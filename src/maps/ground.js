// Ground map ("Mars" tab): the published atlas (terrain, districts, regions, holdings, settlements,
// outposts: public geography) plus the player's intel and position. Fog of war: this module reads
// only ctx.intel.markers("ground"), ctx.state.player.location / time, ctx.canon.places[].coords and the
// public atlas file. It never reads state.world or the hidden colony stats.
// Pan/zoom/pinch and click handling are ported from canon/source/atlas_prototype.html.
import { h, mount, clear } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { s, stext, glyph, kindOf, kindLabel, shipRows, SOURCE, STYLE_WORD, ageText, reliabilityWord, ageFade } from "./marks.js";

const ZC = { "The Ice Belt": "#3fb8ff", "The Far North": "#dff1ff", Elysium: "#ff9a3c", Tharsis: "#ff4f4f", "The Equatorial Belt": "#ffd23f", Syrtis: "#7ed957", "The Southern Highlands": "#b9b2a5", Hellas: "#a66cff", Argyre: "#ff7ac0", "The Far South": "#f2f7fb" };
const LAYERS = [
  ["terrain", "Terrain", true], ["hold", "Holdings", true], ["zones", "Zones", false], ["dist", "Districts", true], ["reg", "Regions", true],
  ["rlab", "Region names", true], ["dlab", "District names", true], ["set", "Settlements", true], ["out", "Outposts", true],
  ["intel", "Intel", true], ["rumour", "Rumour areas", true], ["you", "You", true],
];
const STAR = "M0 -1L.29 -.4L.95 -.31L.48 .15L.59 .81L0 .5L-.59 .81L-.48 .15L-.95 -.31L-.29 -.4Z";
const KM_PER_DEG = (Math.PI * 3389.5) / 180; // ≈ 59.16 km per degree of latitude

let atlasP = null;
export function loadAtlas() {
  if (!atlasP) atlasP = fetch("data/atlas.json").then((r) => { if (!r.ok) throw new Error("atlas " + r.status); return r.json(); }).catch((e) => { atlasP = null; throw e; });
  return atlasP;
}

export function createGroundMap() {
  const layers = Object.fromEntries(LAYERS.map(([id, , on]) => [id, on]));
  let vb = { x: 0, y: 0, w: 360, h: 180 }, DATA = null, G = {}, ctxRef = null, markers = [], you = null, sel = null, sig = "", homed = false, loadErr = "";

  // ---------- DOM skeleton (built once; re-attached on every tab render) ----------
  const svg = s("svg", { class: "gm-svg", role: "img", "aria-label": "Map of Mars: districts, settlements and your intel" });
  const tip = h("div.map-tip", { "aria-hidden": "true" });
  const coord = h("span.map-coord");
  const load = h("div.map-load", null, "Loading the survey chart…");
  const card = h("div.map-card", { hidden: true, role: "region", "aria-label": "Selected", "aria-live": "polite" });
  const btn = (label, aria, fn) => h("button.map-btn", { type: "button", "aria-label": aria, title: aria, on: { click: fn } }, label);
  const ctrls = h("div.map-ctrls", null,
    btn("+", "Zoom in", () => zoomAt(0.6, ...mid())), btn("−", "Zoom out", () => zoomAt(1 / 0.6, ...mid())),
    btn("⌂", "Whole planet", () => { home(); }), btn("◎", "Find me", () => { if (you) { centerOn(you.x, you.y, 40); } else ctxRef?.ui.toast("Your position isn't on the surface chart."); }));
  const stage = h("div.map-stage.gm-stage", null, svg, load,
    h("div.map-hud", null, h("span.kicker", null, "Surface chart · Mars"), coord), ctrls, tip, card);
  const layerBox = h("div.map-layers");
  const intelBox = h("div.map-intel");
  const legendBox = h("div.map-legend");
  const side = h("aside.map-side", null,
    h("section.map-sec", null, h("h3.map-h", null, "What you know"), intelBox),
    h("section.map-sec", null, h("h3.map-h", null, "Layers"), layerBox),
    h("section.map-sec", null, h("h3.map-h", null, "Legend"), legendBox,
      h("p.map-fine", null, "Settlements, outposts and holdings are public record. Everything else on this chart is what you have seen, been told or heard, as of the date shown. Old news fades.")));
  const root = h("div.map-shell", null, stage, side);

  // ---------- view maths ----------
  const W = () => stage.clientWidth || 1, H = () => stage.clientHeight || 1;
  const K = () => vb.w / W();
  const mid = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  function clamp() {
    vb.w = Math.min(vb.w, Math.max(360, (180 * W()) / H())); vb.h = (vb.w * H()) / W();
    const mx = Math.max(0, 360 - vb.w), my = Math.max(0, 180 - vb.h);
    vb.x = vb.w > 360 ? (360 - vb.w) / 2 : Math.min(Math.max(vb.x, 0), mx);
    vb.y = vb.h > 180 ? (180 - vb.h) / 2 : Math.min(Math.max(vb.y, 0), my);
  }
  let raf = 0;
  function apply(now) {
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    if (!DATA) return;
    if (now) overlays(); else { cancelAnimationFrame(raf); raf = requestAnimationFrame(overlays); }
  }
  function home() {
    const ar = W() / H();
    if (ar < 1.6) { const w = 180 * ar; const cx = you ? you.x : 180; vb = { x: cx - w / 2, y: 0, w, h: 180 }; }
    else vb = { x: 0, y: 0, w: 360, h: 180 };
    fit();
  }
  function fit() { const ar = W() / H(); if (vb.w / vb.h > ar) vb.h = vb.w / ar; else vb.w = vb.h * ar; clamp(); apply(); }
  function zoomAt(f, px, py) {
    const r = stage.getBoundingClientRect();
    const ux = vb.x + ((px - r.left) / r.width) * vb.w, uy = vb.y + ((py - r.top) / r.height) * vb.h;
    const nw = Math.min(Math.max(vb.w * f, 4), 400), k = nw / vb.w;
    vb.x = ux - (ux - vb.x) * k; vb.y = uy - (uy - vb.y) * k; vb.w = nw; vb.h = (nw * r.height) / r.width; clamp(); apply();
  }
  function centerOn(x, y, w) { vb.w = Math.min(w, vb.w); vb.h = (vb.w * H()) / W(); vb.x = x - vb.w / 2; vb.y = y - vb.h / 2; clamp(); apply(true); }

  // ---------- base layers ----------
  function build() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const defs = s("defs", {}, svg);
    const p1 = s("pattern", { id: "gm-hc", patternUnits: "userSpaceOnUse", width: ".9", height: ".9", patternTransform: "rotate(45)" }, defs); s("rect", { width: ".4", height: ".9", fill: "#ffd23f", opacity: ".85" }, p1);
    const p2 = s("pattern", { id: "gm-hl", patternUnits: "userSpaceOnUse", width: ".9", height: ".9", patternTransform: "rotate(-45)" }, defs); s("rect", { width: ".4", height: ".9", fill: "#111", opacity: ".7" }, p2);
    G.terrain = s("g", {}, svg);
    s("rect", { x: 0, y: 0, width: 360, height: 180, fill: "#3a2219" }, G.terrain);
    s("image", { href: "mars.jpg", x: 0, y: 0, width: 360, height: 180, preserveAspectRatio: "none" }, G.terrain);
    for (const id of ["zones", "hold", "dist", "reg", "grid", "rlab", "dlab", "set", "out", "rumour", "intel", "you"]) G[id] = s("g", { class: "gm-" + id }, svg);
    G.hov = s("g", { "pointer-events": "none" }, svg); G.hl = s("g", { "pointer-events": "none" }, svg);
    svg.insertBefore(G.hov, G.rlab); svg.insertBefore(G.hl, G.rlab);
    for (const d of DATA.districts) {
      s("path", { d: d.p, fill: ZC[d.z], opacity: ".42" }, G.zones);
      if (d.o && DATA.owners[d.o]) s("path", { d: d.p, fill: DATA.owners[d.o].color, "fill-opacity": ".55", stroke: DATA.owners[d.o].color, "stroke-width": "2", "vector-effect": "non-scaling-stroke" }, G.hold);
      if (d.c) s("path", { d: d.p, fill: d.c == 1 ? "url(#gm-hc)" : "url(#gm-hl)" }, G.hold);
      s("path", { d: d.p, fill: "transparent", stroke: "#fff", "stroke-opacity": ".32", "stroke-width": ".6", "vector-effect": "non-scaling-stroke", "data-i": d.id }, G.dist);
    }
    for (const r of DATA.regions) s("path", { d: r.p, fill: "none", stroke: "#120c0a", "stroke-opacity": ".8", "stroke-width": "1.6", "vector-effect": "non-scaling-stroke" }, G.reg);
    // survey graticule every 30°
    for (let x = 30; x < 360; x += 30) s("line", { x1: x, y1: 0, x2: x, y2: 180, stroke: "#ffd9c4", "stroke-opacity": ".12", "stroke-width": ".6", "vector-effect": "non-scaling-stroke", "stroke-dasharray": "2 4" }, G.grid);
    for (let y = 30; y < 180; y += 30) s("line", { x1: 0, y1: y, x2: 360, y2: y, stroke: "#ffd9c4", "stroke-opacity": y === 90 ? ".22" : ".12", "stroke-width": ".6", "vector-effect": "non-scaling-stroke", "stroke-dasharray": "2 4" }, G.grid);
    for (const id of ["zones", "hold", "reg", "grid", "rlab", "dlab"]) G[id].setAttribute("pointer-events", "none");
    vis();
  }
  function txt(g, x, y, str, size, weight, base = "middle") {
    return stext(g, x, y, str, { "font-size": size, "font-weight": weight, "text-anchor": "middle", "dominant-baseline": base, fill: "#fff", stroke: "#000", "stroke-width": size * 0.24, "paint-order": "stroke", "font-family": "Barlow, sans-serif", "pointer-events": "none" });
  }
  const inView = (x, y, m = 2) => x >= vb.x - m && x <= vb.x + vb.w + m && y >= vb.y - m && y <= vb.y + vb.h + m;
  function asButton(g, label, fn) {
    g.setAttribute("tabindex", "0"); g.setAttribute("role", "button"); g.setAttribute("aria-label", label);
    g.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
  }
  function overlays() {
    if (!DATA) return;
    const k = K();
    for (const id of ["rlab", "dlab", "set", "out", "rumour", "intel", "you"]) while (G[id].firstChild) G[id].removeChild(G[id].firstChild);
    if (vb.w > 70) for (const r of DATA.regions) { const y = 90 - r.y; if (inView(r.x, y)) txt(G.rlab, Math.min(Math.max(r.x, 8), 352), y, r.n, (vb.w > 200 ? 10.5 : 12) * k, 400).setAttribute("fill-opacity", ".75"); }
    if (vb.w <= 70) for (const d of DATA.districts) { const y = 90 - d.y; if (inView(d.x, y)) txt(G.dlab, d.x, y, d.n, 11.5 * k, 400); }
    for (const st of DATA.settlements) {
      const y = 90 - st.y; if (!inView(st.x, y, 20)) continue;
      const g = s("g", { class: "gm-pt" }, G.set);
      s("circle", { cx: st.x, cy: y, r: 16 * k, fill: "transparent" }, g);
      s("path", { d: STAR, transform: `translate(${st.x} ${y}) scale(${9 * k})`, fill: "#fff", stroke: "#000", "stroke-width": 1.4 / 9 }, g);
      if (vb.w < 300 || W() > 700) txt(g, st.x, y + 12 * k, st.n, 12 * k, 600, "hanging");
      asButton(g, st.n + ", settlement", () => select({ type: "place", place: st, kind: "Settlement" }));
    }
    for (const st of DATA.outposts) {
      const y = 90 - st.y; if (!inView(st.x, y, 20)) continue;
      const g = s("g", { class: "gm-pt" }, G.out); const c = st.o && DATA.owners[st.o] ? DATA.owners[st.o].color : "#ddd";
      s("circle", { cx: st.x, cy: y, r: 14 * k, fill: "transparent" }, g);
      if (st.k === "ruin") s("path", { d: `M${st.x - 4 * k} ${y - 4 * k}L${st.x + 4 * k} ${y + 4 * k}M${st.x + 4 * k} ${y - 4 * k}L${st.x - 4 * k} ${y + 4 * k}`, stroke: "#ddd", "stroke-width": 3 * k }, g);
      else if (st.k === "haven") s("path", { d: `M${st.x - 5 * k} ${y - 4 * k}L${st.x + 5 * k} ${y - 4 * k}L${st.x} ${y + 5 * k}Z`, fill: "#ddd", stroke: "#000", "stroke-width": 1.2 * k }, g);
      else s("circle", { cx: st.x, cy: y, r: 5 * k, fill: c, stroke: "#000", "stroke-width": 1.3 * k }, g);
      if (vb.w < 200) txt(g, st.x, y - 9 * k, st.n, 11 * k, 400, "auto");
      asButton(g, st.n + ", " + (st.k === "ruin" ? "ruin" : "outpost"), () => select({ type: "place", place: st, kind: st.k === "ruin" ? "Ruin" : st.k === "haven" ? "Haven" : "Outpost" }));
    }
    drawIntel(k);
    drawYou(k);
    vis();
  }
  // Markers that share a spot fan out around it so each stays clickable.
  function spread(list, k) {
    const groups = new Map();
    for (const m of list) { const key = Math.round(m.x / (14 * k)) + ":" + Math.round(m.y / (14 * k)); (groups.get(key) || groups.set(key, []).get(key)).push(m); }
    for (const g of groups.values()) if (g.length > 1) g.forEach((m, i) => { const a = (i / g.length) * Math.PI * 2 - Math.PI / 2; m.dx = Math.cos(a) * 24 * k; m.dy = Math.sin(a) * 24 * k; });
    return list;
  }
  function drawIntel(k) {
    const list = spread(markers.map((m) => ({ m, x: m.pos.lon, y: 90 - m.pos.lat, dx: 0, dy: 0 })), k);
    // a lone marker on the player's own spot steps aside so the reticle stays readable
    if (you) for (const it of list) if (!it.dx && !it.dy && Math.hypot(it.x - you.x, it.y - you.y) < 10 * k) { it.dx = 24 * k * Math.cos(-0.6); it.dy = 24 * k * Math.sin(-0.6); }
    const zoomed = vb.w < 140;
    for (const { m, x, y } of list) if (m.style === "fuzzy") {
      const rKm = m.radiusKm || 80 + (1 - (m.reliability ?? 0.5)) * 320;
      const ry = rKm / KM_PER_DEG, rx = ry / Math.max(0.2, Math.cos((m.pos.lat * Math.PI) / 180));
      const col = kindOf(m.kind)[1];
      s("ellipse", { cx: x, cy: y, rx, ry, fill: col, "fill-opacity": 0.14 * ageFade(m.ageDays), stroke: col, "stroke-opacity": 0.75 * ageFade(m.ageDays), "stroke-width": 1.4, "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke", "pointer-events": "none", class: "gm-fuzz" }, G.rumour);
    }
    for (const { m, x: x0, y: y0, dx, dy } of list) {
      const x = x0 + dx, y = y0 + dy;
      if (!inView(x, y, 30 * k)) continue;
      const [, col] = kindOf(m.kind), on = sel && sel.type === "intel" && sel.id === m.id;
      const g = s("g", { class: `gm-mk gm-${m.style}${on ? " on" : ""}`, opacity: ageFade(m.ageDays), "data-id": m.id }, G.intel);
      if (dx || dy) s("line", { x1: x0, y1: y0, x2: x, y2: y, stroke: col, "stroke-width": 1.2 * k, "stroke-opacity": ".7" }, g);
      s("circle", { cx: x, cy: y, r: 22 * k, fill: "transparent" }, g); // 44 px target
      if (on) s("circle", { cx: x, cy: y, r: 17 * k, fill: "none", stroke: "#ff8a4c", "stroke-width": 2.5 * k }, g);
      const solid = m.style === "solid";
      s("circle", { cx: x, cy: y, r: 11.5 * k, fill: solid ? col : "#120c0ae6", stroke: solid ? "#120c0a" : col, "stroke-width": (solid ? 1.5 : 2) * k, "stroke-dasharray": m.style === "fuzzy" ? `${3 * k} ${2.4 * k}` : null }, g);
      const gg = s("g", { transform: `translate(${x} ${y})` }, g); glyph(gg, m.kind, 15 * k, solid ? "#120c0a" : col);
      const tag = m.style === "point" ? shortDate(m.asOf) : ageShort(m.ageDays);
      const lab = zoomed ? `${m.label} · ${tag}` : tag;
      const left = dx < -0.01 * k;
      stext(g, x + (left ? -15 : 15) * k, y + 1 * k, lab, { "text-anchor": left ? "end" : "start", "font-size": 11 * k, "font-weight": 600, "dominant-baseline": "middle", fill: "#f3e9e2", stroke: "#0c0806", "stroke-width": 3 * k, "paint-order": "stroke", "font-family": "Barlow Condensed, Barlow, sans-serif", "pointer-events": "none", "letter-spacing": ".04em" });
      asButton(g, `${kindLabel(m.kind)}: ${m.label}, ${STYLE_WORD[m.style] || ""} ${ageText(m.ageDays)}`, () => select({ type: "intel", id: m.id }));
    }
  }
  function drawYou(k) {
    if (!you) return;
    const g = s("g", { class: "gm-you", "pointer-events": "none" }, G.you);
    s("circle", { cx: you.x, cy: you.y, r: 15 * k, fill: "none", stroke: "#ff8a4c", "stroke-width": 2 * k, class: "gm-pulse" }, g);
    s("circle", { cx: you.x, cy: you.y, r: 6 * k, fill: "#ff8a4c", stroke: "#120c0a", "stroke-width": 2 * k }, g);
    for (const [a, b] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) s("line", { x1: you.x + a * 9 * k, y1: you.y + b * 9 * k, x2: you.x + a * 21 * k, y2: you.y + b * 21 * k, stroke: "#ff8a4c", "stroke-width": 2 * k }, g);
    stext(g, you.x - 24 * k, you.y + 1 * k, "YOU", { "font-size": 12 * k, "font-weight": 700, "text-anchor": "end", "dominant-baseline": "middle", fill: "#ff8a4c", stroke: "#0c0806", "stroke-width": 3 * k, "paint-order": "stroke", "font-family": "Barlow Condensed, sans-serif", "letter-spacing": ".16em" });
  }
  function vis() {
    for (const [id] of LAYERS) {
      if (!G[id]) continue;
      if (id === "dist") G[id].style.strokeOpacity = layers[id] ? "" : "0";
      else G[id].style.display = layers[id] ? "" : "none";
    }
  }

  // ---------- selection and the info card ----------
  const ownerName = (o) => (o && DATA.owners[o] ? DATA.owners[o].label : "Unclaimed");
  function highlight(d) { while (G.hl.firstChild) G.hl.removeChild(G.hl.firstChild); if (d) s("path", { d: d.p, fill: "none", stroke: "#ff8a4c", "stroke-width": "3", "vector-effect": "non-scaling-stroke" }, G.hl); }
  function select(x) { sel = x; showCard(); overlays(); }
  function closeCard() { sel = null; card.hidden = true; highlight(null); overlays(); }
  const dl = (rows) => h("dl.map-dl", null, rows.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== "").map(([k, v]) => [h("dt", null, k), h("dd", null, String(v))]));
  const bar = (label, v, max = 5, bad) => h("div.map-rate", null, h("span", null, label), h("span.map-bar" + (bad ? ".bad" : ""), null, h("i", { style: { width: Math.max(0, Math.min(100, (v / max) * 100)) + "%" } })), h("span", null, String(v)));
  function showCard() {
    if (!sel || !DATA) { card.hidden = true; return; }
    let body;
    highlight(null);
    if (sel.type === "intel") {
      const m = markers.find((x) => x.id === sel.id);
      if (!m) { card.hidden = true; return; }
      const [, col] = kindOf(m.kind);
      const ico = s("svg", { viewBox: "-12 -12 24 24", width: 28, height: 28, "aria-hidden": "true" }); glyph(ico, m.kind, 20, col);
      body = [
        h("div.map-card-kind", null, ico, h("span", null, m.ship?.class || kindLabel(m.kind)), h("span.map-stamp." + m.style, null, STYLE_WORD[m.style] || m.style)),
        h("h2.map-card-title", null, m.label),
        h("p.map-card-text", null, m.text),
        dl([...shipRows(m), ["Source", SOURCE[m.source] || m.source || "—"], ["As of", `${fmtDate(m.asOf, { short: true })} (${ageText(m.ageDays)})`], ["Where", m.where || `${fmtLat(m.pos.lat)}, ${fmtLon(m.pos.lon)}`], m.radiusKm ? ["Area", `about ${Math.round(m.radiusKm)} km across`] : null]),
        h("div.map-rel", null, h("span", null, "Reliability"), h("span.map-bar", null, h("i", { style: { width: Math.round((m.reliability ?? 0) * 100) + "%" } })), h("b", null, reliabilityWord(m.reliability ?? 0))),
      ];
    } else if (sel.type === "dist") {
      const d = DATA.districts[sel.i], p = d.pf || {};
      highlight(d);
      const hold = d.o ? ownerName(d.o) : d.c == 1 ? "Contested" : d.c == 2 ? "Lawless (dustriders)" : "Unclaimed";
      const here = [...DATA.settlements.map((x) => ({ ...x, t: "Settlement" })), ...DATA.outposts.map((x) => ({ ...x, t: "Outpost" }))].filter((x) => hitAt(x.x, 90 - x.y) === d);
      const rg = DATA.regions.find((r) => r.n === d.r), rp = rg?.pf;
      body = [
        h("div.map-card-kind", null, h("span", null, "District"), h("span.map-stamp.public", null, "Public survey")),
        h("h2.map-card-title", null, d.n),
        dl([["Region", d.r], ["Zone", d.z], ["Held by", hold], ["Terrain", d.t], ["Altitude", `${p.alt_mean} km (${p.alt_low} to ${p.alt_high})`], ["Air pressure", `≈${p.pressure} mbar`], ["Temperature", p.temp], ["Steep ground", `${p.steep}%`], ["Area", `${Number(d.a).toLocaleString("en-US")} km²`], ["Centre", `${fmtLat(d.y)}, ${fmtLon(d.x)}`]]),
        h("div.map-rates", null, bar("Ice access", p.ice), bar("Ease of travel", p.travel), bar("Landing", p.landing), bar("Building", p.building), bar("Sunlight", p.solar), bar("Hostility", p.hostility, 5, true)),
        h("div.map-kv", null, h("b", null, "Resources"), h("p", null, p.resources), h("b", null, "Difficulties"), h("p", null, p.difficulties)),
        here.length ? h("p.map-here", null, here.map((x) => `${x.t}: ${x.n}`).join(" · ")) : null,
        rp ? h("details.map-details", null, h("summary", null, `Region: ${d.r}`), h("div.map-kv", null, h("b", null, "Terrain"), h("p", null, rp.terrain), h("b", null, "Water ice"), h("p", null, rp.ice), h("b", null, "Resources"), h("p", null, rp.res), h("b", null, "Difficulties"), h("p", null, rp.diff), h("b", null, "Dust exposure"), h("p", null, `${rp.dust} of 5`), h("b", null, "Notes"), h("p", null, rp.notes))) : null,
      ];
    } else if (sel.type === "place") {
      const x = sel.place, t = x.st || {}, d = hitAt(x.x, 90 - x.y);
      body = [
        h("div.map-card-kind", null, h("span", null, sel.kind), h("span.map-stamp.public", null, "Public record")),
        h("h2.map-card-title", null, x.n),
        x.note ? h("p.map-card-text", null, x.note) : null,
        dl([["Type", t.Type], ["Holder", x.o ? ownerName(x.o) : t.Holder || "None"], ["Founded", t.Founded], ["Population", typeof t.Population === "number" ? t.Population.toLocaleString("en-US") : t.Population], ["District", d?.n], ["Region", d?.r], ["Power", t.Power], ["Landing pad", t["Landing pad"]], ["Relay link", t["Relay link"]], ["Firearms", t.Firearms]]),
        h("div.map-kv", null, ...["Run by", "Main industry", "Infrastructure", "Vehicles", "Security"].filter((k) => t[k]).flatMap((k) => [h("b", null, k), h("p", null, String(t[k]))])),
      ];
    }
    mount(card, h("button.map-close", { type: "button", "aria-label": "Close", on: { click: closeCard } }, "×"), h("div.map-card-body", null, body));
    card.hidden = false;
    card.scrollTop = 0;
  }

  // ---------- hit tests, pan, zoom, pinch ----------
  const ptCache = new Map();
  function hitAt(x, y) {
    const key = x + "," + y; if (ptCache.has(key)) return ptCache.get(key);
    const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; let f = null;
    for (const p of G.dist.children) if (p.isPointInFill(pt)) { f = DATA.districts[+p.dataset.i]; break; }
    ptCache.set(key, f); return f;
  }
  function pick(e) {
    if (!DATA) return null;
    const t = e.target && e.target.dataset ? e.target.dataset.i : undefined; if (t !== undefined) return DATA.districts[+t];
    const u = toUser(e); if (!u) return null;
    for (const q of G.dist.children) if (q.isPointInFill(u)) return DATA.districts[+q.dataset.i];
    return null;
  }
  function toUser(e) { const m = svg.getScreenCTM(); if (!m) return null; const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(m.inverse()); }
  let hovD = null;
  function hover(d) { if (d === hovD) return; hovD = d; while (G.hov.firstChild) G.hov.removeChild(G.hov.firstChild); if (d) s("path", { d: d.p, fill: "#fff", "fill-opacity": ".1", stroke: "#fff", "stroke-opacity": ".9", "stroke-width": "1.6", "vector-effect": "non-scaling-stroke" }, G.hov); }
  const ptrs = new Map(); let start = null, moved = false;
  svg.addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("g[role=button]")) return;
    svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false;
    start = { x: e.clientX, y: e.clientY, vb: { ...vb }, d: pick(e), th: e.pointerType === "touch" ? 12 : 8 }; svg.classList.add("drag");
  });
  svg.addEventListener("pointermove", (e) => {
    const u = toUser(e);
    if (u) coord.textContent = `${fmtLat(90 - u.y)} ${fmtLon(u.x)}`;
    if (!ptrs.has(e.pointerId)) {
      const d = e.pointerType === "mouse" && !(e.target.closest && e.target.closest("g[role=button]")) ? pick(e) : null; hover(d);
      const mk = e.target.closest && e.target.closest("g[role=button]");
      const label = mk ? mk.getAttribute("aria-label") : d ? d.n + (d.o ? " · " + ownerName(d.o) : "") : "";
      if (label && e.pointerType === "mouse") {
        const r = stage.getBoundingClientRect(); tip.textContent = label; tip.style.display = "block";
        tip.style.left = Math.max(6, Math.min(e.clientX - r.left + 14, r.width - tip.offsetWidth - 6)) + "px"; tip.style.top = e.clientY - r.top + 16 + "px";
      } else tip.style.display = "none";
      return;
    }
    const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(a.x - b.x, a.y - b.y);
      if (d0 > 0 && d1 > 0) zoomAt(d0 / d1, (a.x + b.x) / 2, (a.y + b.y) / 2); moved = true; return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y; if (Math.hypot(dx, dy) > (start.th || 8)) moved = true;
    if (moved) { vb.x = start.vb.x - dx * K(); vb.y = start.vb.y - dy * K(); clamp(); svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); }
  });
  const end = (e) => {
    ptrs.delete(e.pointerId); svg.classList.remove("drag");
    if (ptrs.size === 0 && moved) apply();
    if (!moved && e.type === "pointerup" && start && start.d) select({ type: "dist", i: start.d.id });
    start = ptrs.size ? { ...[...ptrs.values()][0], vb: { ...vb } } : null;
  };
  svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  svg.addEventListener("pointerleave", () => { tip.style.display = "none"; hover(null); });
  svg.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener("dblclick", (e) => zoomAt(0.5, e.clientX, e.clientY));
  card.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCard(); });
  new ResizeObserver(() => { if (!stage.isConnected) return; if (!homed && DATA && W() > 10) { homed = true; home(); } else fit(); }).observe(stage);

  // ---------- side panel ----------
  function drawLayers() {
    mount(layerBox, LAYERS.map(([id, label]) => h("button.map-chip", { type: "button", "aria-pressed": String(!!layers[id]), on: { click: (e) => { layers[id] = !layers[id]; e.currentTarget.setAttribute("aria-pressed", String(layers[id])); vis(); } } }, label)));
  }
  function drawLegend() {
    const kinds = [...new Set(markers.map((m) => m.kind))];
    const sw = (kind, style) => { const v = s("svg", { viewBox: "-13 -13 26 26", width: 26, height: 26, "aria-hidden": "true" }); const [, col] = kindOf(kind); s("circle", { r: 11.5, fill: style === "solid" ? col : "#120c0a", stroke: style === "solid" ? "#120c0a" : col, "stroke-width": 2, "stroke-dasharray": style === "fuzzy" ? "3 2.4" : null }, v); glyph(v, kind, 15, style === "solid" ? "#120c0a" : col); return v; };
    mount(legendBox,
      h("div.map-leg-row", null, sw("incident", "solid"), h("span", null, "Seen: solid")),
      h("div.map-leg-row", null, sw("incident", "point"), h("span", null, "Reported: point, with its date")),
      h("div.map-leg-row", null, sw("incident", "fuzzy"), h("span", null, "Rumoured: dashed, with a rough area")),
      kinds.length ? h("div.map-leg-kinds", null, kinds.map((k) => h("span.map-leg-kind", null, sw(k, "point"), kindLabel(k)))) : null,
      DATA ? h("div.map-owners", null, Object.values(DATA.owners).map((o) => h("span.map-owner", null, h("i", { style: { background: o.color } }), o.label)),
        h("span.map-owner", null, h("i.contested"), "Contested"), h("span.map-owner", null, h("i.lawless"), "Lawless")) : null);
  }
  function drawIntelList() {
    if (!markers.length) { mount(intelBox, h("p.map-empty", null, "Nothing on the chart yet. Intel you pick up (sightings, reports, rumours) will appear here with its date.")); return; }
    const list = [...markers].sort((a, b) => a.ageDays - b.ageDays);
    mount(intelBox, h("ul.map-list", null, list.map((m) => {
      const [, col] = kindOf(m.kind); const v = s("svg", { viewBox: "-12 -12 24 24", width: 22, height: 22, "aria-hidden": "true" }); glyph(v, m.kind, 18, col);
      return h("li", null, h("button.map-item" + (sel?.id === m.id ? ".on" : ""), { type: "button", on: { click: () => { centerOn(m.pos.lon, 90 - m.pos.lat, Math.min(vb.w, 90)); select({ type: "intel", id: m.id }); const r = stage.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight + 40) stage.scrollIntoView({ block: "start", behavior: "instant" }); } } },
        v, h("span.map-item-main", null, h("span.map-item-label", null, m.label), h("span.map-item-meta", null, `${m.ship?.class ? m.ship.class + (m.label.includes(m.ship.name) ? "" : " " + m.ship.name) : kindLabel(m.kind)} · ${STYLE_WORD[m.style] || ""} · ${ageText(m.ageDays)}`))));
    })));
  }

  // ---------- data from ctx (intel + player only) ----------
  function locate(ctx) {
    const loc = String(ctx.state?.player?.location || "");
    if (!loc) return null;
    const cands = [...(DATA ? [...DATA.settlements, ...DATA.outposts].map((x) => ({ name: x.n, lon: x.x, lat: x.y })) : []), ...(ctx.canon?.places || []).filter((p) => p.coords).map((p) => ({ name: p.name, lon: p.coords.lon, lat: p.coords.lat }))];
    const l = loc.toLowerCase();
    const hit = cands.find((c) => l === c.name.toLowerCase()) || cands.sort((a, b) => b.name.length - a.name.length).find((c) => l.includes(c.name.toLowerCase()) || l.includes(c.name.toLowerCase().replace(/ \(.*\)$/, "")));
    return hit ? { x: hit.lon, y: 90 - hit.lat, name: hit.name, loc } : null;
  }
  function update(ctx) {
    ctxRef = ctx;
    const all = ctx.intel ? ctx.intel.markers("ground") : [];
    markers = all.filter((m) => m.pos && Number.isFinite(m.pos.lon) && Number.isFinite(m.pos.lat));
    const nsig = JSON.stringify([markers.map((m) => [m.id, m.ageDays]), ctx.state?.player?.location, !!DATA]);
    if (nsig === sig) return;
    sig = nsig;
    you = DATA ? locate(ctx) : null;
    if (sel?.type === "intel" && !markers.some((m) => m.id === sel.id)) sel = null;
    drawIntelList(); drawLegend();
    if (DATA) { overlays(); if (sel) showCard(); }
  }

  return {
    root,
    render(el, ctx) {
      el.classList.add("map-panel");
      el.appendChild(root);
      if (!layerBox.firstChild) drawLayers();
      update(ctx);
      if (!DATA && !loadErr) {
        loadAtlas().then((j) => { DATA = j; load.remove(); build(); sig = ""; update(ctxRef); if (W() > 10) { homed = true; home(); } })
          .catch((e) => { loadErr = String(e.message || e); load.textContent = "The survey chart couldn't be loaded. Reload the page."; });
      } else if (DATA) requestAnimationFrame(() => fit());
    },
    // for tests
    _debug: () => ({ vb: { ...vb }, markers: markers.length, you, sel }),
  };
}

const fmtLat = (lat) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? "N" : "S"}`;
const fmtLon = (lon) => `${(((lon % 360) + 360) % 360).toFixed(1)}°E`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(iso) { const d = new Date(/T/.test(iso) ? iso : String(iso).slice(0, 10) + "T12:00:00Z"); return isNaN(d) ? "" : `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; }
function ageShort(days) { if (days == null) return ""; if (days < 1) return "now"; if (days < 14) return `${days}d`; if (days < 60) return `${Math.round(days / 7)}w`; if (days < 730) return `${Math.round(days / 30.4)}mo`; return `${Math.round(days / 365)}y`; }
