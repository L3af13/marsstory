// Phase 2: a living world. Installer for the PHASES list in main.js.
// Seeds hidden state.world, runs one world turn per game month crossed, routes leaks into intel
// through the fog of war, and feeds the storyteller background it may only show through effects.
// Nothing here renders world state, except the debug tab, which exists only with #debug in the URL.
import { seedWorld, syncScheduled, monthRand, hashStr } from "./seed.js";
import { createGeo } from "./geo.js";
import { prevMonth } from "./schedule.js";
import { worldTurnPrompt, worldTurnProblems, applyWorldTurn, driftTurn, calendarNote, arriveOrders, scheduledLeaks } from "./turn.js";
import { sourceProfile, routeLeak, duePending } from "./leaks.js";
import { playerSummary, notePlayerEffects, storytellerSection } from "./story.js";
import { registerDebugTab } from "./debug.js";
import { publicShipIntel } from "./fleet.js";

export function install(ctx) {
  const geo = createGeo(ctx.canon.places);
  const seeded = (w) => !!(w && w.v && w.powers && Object.keys(w.powers).length);
  const seedNow = (seed) => ctx.mutate((s) => { s.world = seedWorld({ canon: ctx.canon, time: s.time, seed }); });
  let blocked = false; // a rate limit or refusal stops model world turns for the rest of this batch

  async function runMonth(key, { useModel = true } = {}) {
    const s = ctx.state; if (!s || !/^\d{4}-\d{2}$/.test(key)) return null;
    if (!seeded(s.world)) seedNow(hashStr(s.id || "game"));
    const w = ctx.state.world;
    if (w.lastTurn && key <= w.lastTurn) return null;
    const month = prevMonth(key); // the month that just ended at this boundary
    const rand = monthRand(w.seed, key);
    let reply = null, source = "drift";
    if (useModel && !blocked && ctx.sample.available) {
      try {
        // world:before lets other modules add prompt sections (e.g. the author's world-scope nudges)
        const sections = [];
        const addPromptSection = (title, text) => { if (title && text) sections.push({ title: String(title).slice(0, 80), text: String(text).slice(0, 6000) }); };
        await ctx.hooks.emit("world:before", { month, key, state: ctx.state, addPromptSection });
        const prompt = worldTurnPrompt({ world: w, canonDigest: ctx.canon.digest, month, player: playerSummary(s, w), calendarNote: calendarNote(month, w), sections });
        const { out } = await ctx.sample.jsonChecked(prompt, { modelTier: "default", label: "The world turns" }, (o) => worldTurnProblems(o, ctx.state.world, { geo }));
        if (out && typeof out === "object" && !Array.isArray(out)) { reply = out; source = "model"; }
      } catch (e) {
        if (e && (e.code === "rate_limited" || e.code === "not_granted" || e.code === "unavailable")) blocked = true;
        console.info("world turn: using drift for " + month + " (" + ((e && e.message) || e) + ")");
      }
    }
    if (!reply) reply = driftTurn(ctx.state.world, month, rand, { geo });
    let routed = 0;
    ctx.mutate((st) => {
      const W = st.world;
      if (W.lastTurn && key <= W.lastTurn) return;
      arriveOrders(W, month);
      const res = applyWorldTurn(W, reply, { month, key, geo, rand, source });
      syncScheduled(W, `${key}-01`);
      const prof = sourceProfile(st, geo);
      for (const l of [...res.leaks, ...scheduledLeaks(W, month)]) {
        const r = routeLeak(l, prof, { geo, rand });
        if (r) { W.pending.push({ ...r.item, deliverAt: r.deliverAt, earth: r.earth }); routed++; }
      }
      if (W.pending.length > 60) W.pending.splice(0, W.pending.length - 60);
      const today = String(st.time).slice(0, 10);
      W.incoming = (W.incoming || []).filter((i) => i.expires >= today);
      W.lastTurn = key; W.turns = (W.turns || 0) + 1; W.lastRunTime = st.time;
    });
    await ctx.hooks.emit("world:after", { month, key, source, reply, state: ctx.state });
    return { month, source, routed };
  }

  // Hand over intel whose time has come (Earth news waits out the Silence).
  function deliver() {
    const s = ctx.state; if (!s || !seeded(s.world)) return 0;
    const { due, keep } = duePending(s.world.pending, s.time);
    if (!due.length) return 0;
    ctx.mutate((st) => { st.world.pending = keep; });
    let n = 0;
    for (const d of due) { const { deliverAt, earth, ...item } = d; if (ctx.intel.add(item)) n++; }
    return n;
  }

  ctx.hooks.on("game:started", () => { seedNow(ctx.rng.int(1, 2147483646)); knownAtStart(); });
  // Common knowledge on day one: everyone on Mars knows when the next convoy is due, and which famous
  // warships sit at Phobos or ride with the convoy (public facts only; world/fleet.js publicShipIntel).
  function knownAtStart() {
    const s = ctx.state; if (!s || !s.world) return;
    const t = String(s.time).slice(0, 10);
    for (const item of publicShipIntel(s.world, t)) ctx.intel.add(item);
    for (const e of Object.values(s.world.entities || {})) {
      if (e.kind !== "convoy" || !e.route || e.route.arrive < t) continue;
      const moving = e.route.depart <= t;
      ctx.intel.add({ about: "Frontier Lines convoy", kind: "convoy", source: "news", reliability: 0.85, asOf: moving ? e.route.depart : t, where: moving ? "In transit to Mars" : "Luna",
        text: moving ? `The Frontier Lines convoy left lunar orbit on ${e.route.depart}. Frontier day, when it reaches Phobos, is expected about ${e.route.arrive}.` : `The next Frontier Lines convoy is loading at Luna; it should leave about ${e.route.depart} and reach Phobos about ${e.route.arrive}.`,
        marker: { view: "system", route: { from: "Luna", to: "Phobos", depart: e.route.depart, arrive: e.route.arrive } } });
      break;
    }
  }
  ctx.hooks.on("save:loaded", () => { if (!seeded(ctx.state?.world)) seedNow(hashStr(ctx.state?.id || "game")); deliver(); });
  ctx.hooks.on("time:advanced", async ({ months } = {}) => {
    blocked = false;
    // Leader mode (SPEC §14) runs the world turn inside its one combined monthly call (src/leader/),
    // which sets world.lastTurn first; a scene that crosses a month boundary must not start a second one.
    if (ctx.state?.mode === "leader") { deliver(); return; }
    for (const key of months || []) await runMonth(key);
    deliver();
  });
  ctx.hooks.on("turn:before", (p) => {
    const s = ctx.state; if (!s || !seeded(s.world)) return;
    const sec = storytellerSection(s, s.world, geo, { mode: p.kind, prof: sourceProfile(s, geo) });
    if (!sec) return;
    p.addPromptSection(sec.title, sec.text);
    if (sec.offered.length) ctx.mutate((st) => { for (const i of st.world.incoming || []) if (sec.offered.includes(i.id)) i.offered = (i.offered || 0) + 1; });
  });
  ctx.hooks.on("turn:after", ({ action, reply, kind } = {}) => {
    const s = ctx.state; if (!s || !seeded(s.world) || !reply || kind === "opening") return;
    ctx.mutate((st) => { notePlayerEffects(st.world, st, { action, reply, geo }); });
  });

  // Programmatic access for tests and later phases. Reads hidden state: never render it.
  ctx.world = { runMonth, deliver, profile: () => (ctx.state ? sourceProfile(ctx.state, geo) : null), geo };
  registerDebugTab(ctx);
}
