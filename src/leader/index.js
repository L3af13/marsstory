// Leader mode, stage L1 (SPEC §14): installer for the PHASES list in main.js.
// - New game "Lead a colony": choose a major colony and a leader (a canon notable, or your own through
//   the wizard's leader variant); the council is seated; the first briefing is written.
// - Monthly loop: Briefing (council reports = the main intel), Orders (unlimited free text + decrees),
//   End month = ONE combined storyteller call that resolves the orders AND the world turn for every other
//   power (prompts.js + apply.js), then one month passes. Scenes are played in the Story tab.
// - Fog: the Colony tab shows only the leader's own colony (state.js colonyView); council members show
//   seat, name and apparent manner only; the hidden court numbers never reach the UI.
// Extension points for L2-L4 (ctx.leader registries and the leader:* hooks): see src/README.md.
import { StoryError } from "../story/sampler.js";
import { mulberry32 } from "../core/rng.js";
import { uid } from "../core/ids.js";
import { monthsCrossed } from "../core/dates.js";
import { hashStr, monthRand } from "../world/seed.js";
import { calendarNote } from "../world/turn.js";
import { COLONIES, COLONY_NAMES, LEADER_LIMITS, LEADER_BACKGROUNDS, CUSTOM_LEADER, leaderBackgroundBy, leaderBackgroundFits, LEADER_AGE_MIN } from "./data.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, colonyView, leaderOptions, notablePlayer, buildLeaderPlayer, leaderTitle, nextMonth, monthOf } from "./state.js";
import { resolvePrompt, resolveProblems, normalizeResolution, briefingPrompt, briefingProblems, rulesBriefing } from "./prompts.js";
import { applyResolution, makeBriefing, reportIntel, queueLetters, deliverLetters } from "./apply.js";
import { suggestDecrees } from "./decrees.js";
import { visibleCouncil } from "./knowledge.js";
import { leaderTabs, renderSetup, sceneBanner } from "./ui.js";
import { LEADER_CSS } from "./styles.js";
import { validateDraft } from "../rules/player.js";
import { randomDraft } from "../rules/player.js";

export function installLeader(ctx) {
  const style = document.createElement("style");
  style.textContent = LEADER_CSS;
  document.head.appendChild(style);

  const registry = { decrees: [], panels: [], seats: [] };
  const isLeader = () => ctx.state?.mode === "leader" && !!ctx.state?.leader;
  const extraSeats = () => registry.seats.slice();
  let pendingStart = null; // {colony, notable, background, title, displaced} until game:started seats the council

  // ---------------- new game ----------------
  ctx.game?.addMode({ id: "leader", kicker: "Leader", label: "Lead a colony", blurb: "Govern one of the ten colonies as its leader: council briefings, orders, the month's reckoning. Pax Historia style.", start: () => openSetup() });
  function openSetup() { ctx.game.showScreen((root) => renderSetup(root, ctx, api), "Lead a colony · Red Dust"); }

  async function start({ colony, notableName = "", draft = null }) {
    const info = COLONIES[colony]; if (!info) throw new Error("Unknown colony");
    let player, title, background = "";
    const displaced = [];
    if (notableName) {
      const np = leaderOptions(colony, ctx.canon.people).find((x) => x.name === notableName);
      if (!np) throw new Error("Unknown leader");
      title = np.title; player = notablePlayer(np, colony, title);
    } else {
      background = draft.background; title = leaderTitle(background, colony);
      player = buildLeaderPlayer(draft, colony);
      // the canon holder of the same office is displaced in this game (sidelined, recalled, serving elsewhere)
      for (const l of info.leaders) if (l.title === title || info.leaders.length === 1) displaced.push(l.name);
    }
    pendingStart = { colony, notable: notableName, background, title, displaced };
    await ctx.game.start(player, {
      circle: false, tab: "briefing",
      setup: (s) => { s.mode = "leader"; s.title = `${player.name}, ${title}`; s.leader = makeLeader({ colony, title, time: s.time, notable: notableName, background, displaced }); },
      openingLabel: "The council gathers", opening: () => openingBriefing(),
    });
  }
  // game:started: Phase 2 has seeded the world (it installs first); now the colony economy and the council.
  ctx.hooks.on("game:started", () => {
    if (!isLeader() || ctx.state.leader.seeded) return;
    const s = ctx.state; const L = s.leader;
    const rand = mulberry32(hashStr(`${s.id}:council`));
    const place = (ctx.canon.places || []).find((p) => p.name === L.colony);
    ctx.mutate((st) => {
      const col = st.world.colonies[L.colony];
      if (col) ensureColonyEconomy(col, L.colony, place);
      seatCouncil(st, { canonPeople: ctx.canon.people, rand, env: { people: [...ctx.canon.people, ...Object.values(st.people)], year: +String(st.time).slice(0, 4) }, extraSeats: extraSeats() });
      const rb = rulesBriefing(st, { rand, extraSeats: extraSeats() });
      st.leader.briefing = makeBriefing(st, { month: st.leader.month, reports: rb.reports, source: "rules" });
      st.leader.truth.push(...rb.truth.map((t) => ({ month: st.leader.month, apparent: 1, reliability: 1, ...t })));
      st.leader.seeded = true;
      st.journal.push({ t: st.time, text: `Took up the month as ${L.title}.` });
    });
    pendingStart = null;
  });

  // The first briefing: one call (the storyteller writes each member's report in their own voice).
  async function openingBriefing() {
    const s = ctx.state; if (!isLeader()) return;
    const { out } = await ctx.sample.jsonChecked(briefingPrompt({ state: s, canon: ctx.canon, extraSeats: extraSeats() }), { modelTier: "default", label: "The council gathers" }, (o) => briefingProblems(o, { state: ctx.state, extraSeats: extraSeats() }));
    if (!out || !Array.isArray(out.reports)) throw new StoryError("malformed", "The council's briefing came back garbled. Try again.");
    const r = normalizeResolution({ chronicle: out.chronicle, briefing: { reports: out.reports, letters: out.letters, envoys: out.envoys }, seeds: out.seeds, scenes: out.scenes, decrees: out.decrees }, { orders: [], state: ctx.state, extraSeats: extraSeats() });
    let intel = [];
    ctx.mutate((st) => {
      const L = st.leader;
      L.briefing = makeBriefing(st, { month: L.month, reports: r.reports, envoys: r.envoys, chronicle: r.chronicle, source: "model" });
      L.suggested = { month: L.month, items: r.decrees };
      queueLetters(st, r.letters.map((l) => ({ ...l, earth: false })), { month: L.month });
      for (const l of L.pendingLetters) l.deliverAt = String(st.time).slice(0, 10);
      deliverLetters(st);
      L.seeds = r.seeds;
      for (const sc of r.scenes) L.scenes.push({ id: uid("s"), month: L.month, title: sc.title, kind: sc.kind, setup: sc.setup, where: sc.where, who: sc.who, status: "offered", outcome: "", fed: false });
      const ri = reportIntel(r.reports, st, { asOf: String(st.time).slice(0, 10), month: L.month });
      L.truth.push(...ri.truth); intel = ri.intel;
    });
    for (const i of intel) ctx.intel.add(i);
    await emitBriefing();
    await ctx.game.autosave();
  }
  async function emitBriefing() {
    const s = ctx.state; if (!isLeader() || !s.leader.briefing) return;
    const extra = [];
    await ctx.hooks.emit("leader:briefing", { month: s.leader.month, state: s, briefing: s.leader.briefing, addSection: (x) => { if (x && x.title && x.text) extra.push({ title: String(x.title).slice(0, 80), by: String(x.by || "").slice(0, 80), text: String(x.text).slice(0, 1500) }); } });
    if (extra.length) ctx.mutate((st) => { st.leader.briefing.extra = [...(st.leader.briefing.extra || []), ...extra].slice(0, 8); });
  }

  // ---------------- orders ----------------
  function addOrder(text, { from = "player", decree = "" } = {}) {
    const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, LEADER_LIMITS.orderLen);
    if (!t || !isLeader()) return { error: "Write an order first." };
    if (ctx.state.leader.orders.length >= LEADER_LIMITS.orders) return { error: `That's ${LEADER_LIMITS.orders} orders already: end the month first.` };
    const o = { id: uid("o"), text: t, from, ...(decree ? { decree } : {}) };
    ctx.mutate((s) => { s.leader.orders.push(o); });
    return { order: o };
  }
  const updateOrder = (id, text) => { const t = String(text || "").replace(/\s+/g, " ").trim().slice(0, LEADER_LIMITS.orderLen); ctx.mutate((s) => { const o = s.leader.orders.find((x) => x.id === id); if (o && t) o.text = t; }); };
  const removeOrder = (id) => ctx.mutate((s) => { s.leader.orders = s.leader.orders.filter((x) => x.id !== id); });
  const decrees = () => { const v = colonyView(ctx.state); return v ? suggestDecrees(v, ctx.state, registry.decrees, { have: ctx.state.leader.orders.map((o) => o.decree).filter(Boolean), recent: ctx.state.leader.recentDecrees || [], haveText: ctx.state.leader.orders.map((o) => o.text) }) : []; };

  // ---------------- the month: ONE combined call ----------------
  let ending = false;
  async function endMonth() {
    if (!isLeader()) return;
    if (!ctx.sample.available) throw new StoryError("unavailable", "The storyteller is offline, so the month can't be resolved here.");
    if (ending) throw new StoryError("busy", "The month is already being resolved.");
    if (ctx.state.leader.scene) throw new StoryError("busy", "Finish the scene you're playing first.");
    ending = true;
    try {
      const s = ctx.state, L = s.leader;
      const month = L.month, key = nextMonth(month);
      const orders = L.orders.slice(0, LEADER_LIMITS.orders);
      const sections = [], orderContext = [];
      const addPromptSection = (title, text) => { if (title && text) sections.push({ title: String(title).slice(0, 80), text: String(text).slice(0, 6000) }); };
      const addOrderContext = (text) => { if (text) orderContext.push(String(text).slice(0, 600)); };
      await ctx.hooks.emit("leader:resolve:before", { month, key, state: s, orders, addPromptSection, addOrderContext });
      await ctx.hooks.emit("world:before", { month, key, state: s, addPromptSection, leader: true });
      const geo = ctx.world?.geo;
      const prompt = resolvePrompt({ state: s, canon: ctx.canon, month, orders, calendarNote: calendarNote(month, s.world), sections, orderContext, extraSeats: extraSeats() });
      const { out } = await ctx.sample.jsonChecked(prompt, { modelTier: s.settings?.tier || "default", label: "The month is reckoned" }, (o) => resolveProblems(o, { state: ctx.state, orders, geo, extraSeats: extraSeats() }));
      if (!out || typeof out !== "object" || !Array.isArray(out.orders)) throw new StoryError("malformed", "The month's reckoning came back garbled. Try again.");
      const r = normalizeResolution(out, { orders, state: ctx.state, extraSeats: extraSeats() });
      const rand = monthRand(s.world.seed || 1, key);
      let applied;
      ctx.mutate((st) => { applied = applyResolution(st, r, { month, key, geo, rand }); });
      for (const i of applied.intel) ctx.intel.add(i);
      await ctx.hooks.emit("world:after", { month, key, source: "leader", reply: r.world, state: ctx.state });
      await ctx.hooks.emit("leader:resolve:after", { month, key, result: r, state: ctx.state });
      await ctx.hooks.emit("time:advanced", { from: applied.from, to: applied.to, months: monthsCrossed(applied.from, applied.to), reason: "leader" });
      await emitBriefing();
      await ctx.hooks.emit("leader:month", { month, key, state: ctx.state, legitimacy: { ...ctx.state.leader.legitimacy }, notes: applied.notes });
      await ctx.game.autosave();
      return r;
    } finally { ending = false; }
  }

  // ---------------- scenes (played in the Story tab with the person-mode engine) ----------------
  function playScene(id) {
    const s = ctx.state; if (!isLeader() || ctx.game.busy || s.leader.scene) return;
    const sc = s.leader.scenes.find((x) => x.id === id); if (!sc || sc.status !== "offered") return;
    ctx.mutate((st) => { const x = st.leader.scenes.find((y) => y.id === id); x.status = "playing"; st.leader.scene = { id, logStart: st.log.length, startedAt: st.time }; if (x.where && COLONY_NAMES.concat(Object.keys(st.world.colonies || {})).some((n) => x.where.includes(n))) st.player.location = x.where; });
    ctx.game.showGame("story");
    return ctx.game.act(`I step in myself: ${sc.title}.`);
  }
  function setAside(id) { ctx.mutate((s) => { const x = s.leader.scenes.find((y) => y.id === id); if (x && x.status === "offered") x.status = "set aside"; }); }
  async function endScene() {
    const s = ctx.state; if (!isLeader() || !s.leader.scene || ctx.game.busy) return;
    const { id, logStart } = s.leader.scene;
    const entries = s.log.slice(logStart);
    const story = entries.filter((e) => e.kind === "story").map((e) => e.text);
    const acts = entries.filter((e) => e.kind === "player").map((e) => e.text);
    const outcome = [acts.length ? "The leader: " + acts.slice(-4).join(" / ") : "", story.length ? "How it ended: " + story[story.length - 1] : ""].filter(Boolean).join("\n").slice(0, 1400);
    ctx.mutate((st) => { const x = st.leader.scenes.find((y) => y.id === id); if (x) { x.status = "played"; x.outcome = outcome; } st.leader.scene = null; st.player.location = st.leader.colony; });
    await ctx.game.autosave();
    ctx.game.showGame("briefing");
  }
  // The storyteller plays a scene up close: who the player is now, and what the scene is.
  ctx.hooks.on("turn:before", (p) => {
    const s = ctx.state; if (!isLeader()) return;
    const L = s.leader; const sc = L.scene ? L.scenes.find((x) => x.id === L.scene.id) : null;
    const v = colonyView(s);
    p.addPromptSection("Leader mode: the player character leads a colony", `${s.player.name} is ${L.title} (${L.colony}), answering to ${L.backer.name}. People treat them as the colony's leader: guards, aides, petitioners, rivals. Legitimacy with the people: ${v ? v.legitimacy.peopleWord : "?"}; with the backer: ${v ? v.legitimacy.backerWord : "?"}. Council: ${visibleCouncil(s, extraSeats()).map((c) => `${c.name} (${c.title})`).join("; ")}. Keep the scene personal and close; the colony-wide consequences are settled at the month's end, not here. Do not move time by more than a day or two.`);
    if (sc) p.addPromptSection("The scene to play now", `${sc.title} (${sc.kind}) at ${sc.where || L.colony}. ${sc.setup}${sc.who.length ? ` Present: ${sc.who.join(", ")}.` : ""} Open the scene at this moment; the player's first action is to step in.`);
  });

  // ---------------- loading ----------------
  ctx.hooks.on("save:loaded", () => { if (isLeader()) ctx.mutate((s) => { deliverLetters(s); }); });

  // ---------------- the API (also for L2-L4) ----------------
  const api = {
    get active() { return isLeader(); },
    colonies: () => COLONY_NAMES.map((n) => ({ name: n, ...COLONIES[n], place: (ctx.canon.places || []).find((p) => p.name === n) || null, options: leaderOptions(n, ctx.canon.people) })),
    backgrounds: { list: LEADER_BACKGROUNDS, custom: CUSTOM_LEADER, by: leaderBackgroundBy, fits: leaderBackgroundFits, ageMin: LEADER_AGE_MIN },
    wizardVariant(colony) { return leaderVariant(colony); },
    start, openSetup,
    firstBriefing: () => openingBriefing(), // L4: the first briefing after a rise to office
    view: () => (isLeader() ? colonyView(ctx.state) : null),
    council: () => (isLeader() ? visibleCouncil(ctx.state, extraSeats()) : []),
    addOrder, updateOrder, removeOrder, decrees,
    endMonth: () => ctx.game.run("The month is reckoned", async () => { await endMonth(); ctx.ui.showTab("briefing"); }, () => api.endMonth()),
    resolveMonth: endMonth, // without the busy wrapper (tests, later stages)
    playScene, setAside, endScene, sceneBanner: () => sceneBanner(ctx, api),
    panels: () => registry.panels.slice().sort((a, b) => (a.order || 50) - (b.order || 50)),
    registerDecrees: (fn) => { if (typeof fn === "function") registry.decrees.push(fn); },
    registerPanel: (p) => { if (p && p.id && typeof p.render === "function") { registry.panels = registry.panels.filter((x) => x.id !== p.id); registry.panels.push(p); } },
    registerSeat: (seat) => { if (seat && seat.id && seat.title && !registry.seats.some((x) => x.id === seat.id)) registry.seats.push({ short: seat.title, role: "official", focus: "", ...seat }); },
    extraSeats,
  };
  ctx.leader = api;
  for (const t of leaderTabs(api)) ctx.registerTab(t);

  // The wizard's leader variant: same screens, leader backgrounds, no home or job step.
  function leaderVariant(colony) {
    return {
      heading: `Leader registration · ${colony}`, steps: ["who", "background", "traits", "complication", "review"], fixed: { homeColony: colony, job: "leader", age: 42 },
      backgrounds: LEADER_BACKGROUNDS, customBackground: CUSTOM_LEADER,
      bgReason: (b) => (leaderBackgroundFits(b, colony) ? "" : `Doesn't fit ${colony}`),
      bgMeta: (b) => `${b.marks} marks · ${Object.entries(b.skills || {}).map(([k, v]) => `+${v} ${k}`).join(" · ")} · starts ${b.legit.people >= b.legit.backer ? "closer to the people" : "closer to the backer"}${b.family ? " · family on the council" : ""}`,
      validate: (d, year) => {
        const e = validateDraft({ ...d, homeColony: colony, job: "leader" }, year);
        delete e.home;
        const add = (k, m) => (e[k] = e[k] || []).push(m);
        const b = leaderBackgroundBy(d.background);
        if (b && !leaderBackgroundFits(b, colony)) add("background", `${b.label} doesn't fit ${colony}.`);
        if (Number.isInteger(+d.age) && +d.age < LEADER_AGE_MIN) add("who", `A colony's leader is at least ${LEADER_AGE_MIN}.`);
        return e;
      },
      build: (d) => buildLeaderPlayer(d, colony),
      random: (year, part, d) => {
        const pickBg = () => { const ok = LEADER_BACKGROUNDS.filter((b) => leaderBackgroundFits(b, colony)); return (ok[Math.floor(Math.random() * ok.length)] || CUSTOM_LEADER).id; };
        if (part === "background") return { ...d, background: pickBg() };
        const r = randomDraft(year, part || null, { ...d, homeColony: colony });
        r.homeColony = colony; r.job = "leader";
        if (!part) r.background = pickBg();
        if (!part || part === "who") { r.born = "Earth"; r.age = Math.max(30, Math.min(64, +r.age + 8)); }
        return r;
      },
      reviewNote: "Your council (life support, security, treasury, liaison, faith) is seated when you take office. Anything you wrote yourself goes to the storyteller, who fits it into canon.",
      beginLabel: "Take office",
    };
  }
}
