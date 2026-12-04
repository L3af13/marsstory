// Vehicles (bible "Industry and vehicles"): installer for the PHASES list in main.js, after the leader
// stages (it uses ctx.leader and, when present, L3's relations). Owns:
// - state.world.colonies[c].vehicles / .fleet for every colony (HIDDEN; seeded from canon/colonies.json's
//   "Vehicles" strings, old saves on load). Only a leader's own colony is ever shown (fleetView).
// - Leader mode: the Vehicles panel on the Colony tab (with an order builder), structured vehicle orders
//   (decree ids veh:*), the combined call's section and order context, the month's consequences, decrees,
//   and "seen" map markers for the leader's own road trains, crawlers and patrols.
// - Person mode: state.player.vehicle ("Your vehicle" on the Character tab) for jobs that crew a machine;
//   a short turn section and the optional "vehicle" reply field. Other colonies' fleets wear (hidden) with
//   every world turn. See src/README.md "Vehicles".
import * as V from "../rules/vehicles.js";
import { hashStr, monthRand } from "../world/seed.js";
import { orderEnv, leaderSection, vehicleActions, contextLine, applyVehicleMonth, worldWear, vehicleDecrees, ownMarkers, MARKER_ABOUT, fleetView } from "./leader.js";
import { jobVehicle, makeVehicle, sanitizeVehicle, storyMentions, personSection, applyTurnVehicle, visibleVehicle } from "./person.js";
import { vehiclesPanel } from "./ui.js";
import { VEHICLES_CSS } from "./styles.js";
import { mulberry32 } from "../core/rng.js";

export function installVehicles(ctx) {
  const style = document.createElement("style");
  style.textContent = VEHICLES_CSS;
  document.head.appendChild(style);

  const isLeader = () => ctx.state?.mode === "leader" && !!ctx.state?.leader;
  const hasWorld = (s) => !!(s?.world?.colonies && Object.keys(s.world.colonies).length);
  const places = () => ctx.canon.places || [];
  const rand = (tag) => mulberry32(hashStr(`${ctx.state?.id || "game"}:veh:${tag}`));

  function ensureFleets() {
    const s = ctx.state; if (!hasWorld(s)) return;
    if (Object.values(s.world.colonies).every((c) => Array.isArray(c.vehicles) && c.fleet?.base)) return;
    ctx.mutate((st) => { V.ensureFleets(st.world, places(), st.world.seed || 1); });
  }
  function ensurePerson({ force = false } = {}) {
    const s = ctx.state; if (!s?.player || s.mode === "leader" || !s.player.alive) return;
    if (s.player.vehicle || !jobVehicle(s.player)) return;
    if (!force && !storyMentions(s, jobVehicle(s.player))) return;
    ctx.mutate((st) => { st.player.vehicle = makeVehicle(st, { rand: rand(`person:${st.player.id}`) }); });
  }
  function syncMarkers() {
    const s = ctx.state; if (!s) return;
    const items = isLeader() ? ownMarkers(s, places()) : [];
    const keep = new Set(items.map((i) => i.about));
    if ((s.intel || []).some((i) => MARKER_ABOUT.test(String(i.about)) && !keep.has(i.about))) ctx.mutate((st) => { st.intel = st.intel.filter((i) => !MARKER_ABOUT.test(String(i.about)) || keep.has(i.about)); });
    for (const i of items) ctx.intel.add(i);
  }

  ctx.hooks.on("game:started", () => { ensureFleets(); ensurePerson({ force: true }); });
  ctx.hooks.on("save:loaded", () => {
    const s = ctx.state; if (!s) return;
    if (hasWorld(s)) ctx.mutate((st) => { for (const c of Object.values(st.world.colonies)) if (Array.isArray(c.vehicles)) V.sanitizeFleet(c); });
    ensureFleets();
    if (s.player?.vehicle) ctx.mutate((st) => { st.player.vehicle = sanitizeVehicle(st.player.vehicle, st.people); if (!st.player.vehicle) delete st.player.vehicle; });
    ensurePerson({ force: false }); // old saves: now if the story already mentions the machine, else on the next turn
  });

  // ---------------- leader mode: the combined monthly call ----------------
  let actions = [];
  ctx.hooks.on("leader:resolve:before", (p) => {
    ensureFleets();
    if (!isLeader()) { actions = []; return; }
    actions = vehicleActions(p.orders);
    const sec = leaderSection(ctx.state);
    if (sec) p.addPromptSection("Vehicles (the leader's own fleet)", sec);
    for (const a of actions) p.addOrderContext(contextLine(ctx.state, a));
  });
  ctx.hooks.on("leader:resolve:after", ({ month, key, result }) => {
    if (!isLeader() || !result) return;
    let out = null;
    ctx.mutate((st) => {
      out = applyVehicleMonth(st, { actions, r: result, month, key, rand: monthRand(st.world.seed || 1, `veh:${key}`) });
      const h = st.leader.history[st.leader.history.length - 1];
      if (h && h.month === month && (out.notes.length || out.rejected.length)) h.notes = [...(h.notes || []), ...out.notes.slice(0, 6), ...out.rejected].slice(0, 20);
      // structured orders carried as "ongoing" are already scheduled by the game: don't resolve them twice
      const done = new Set(out.applied.map((a) => a.text));
      st.leader.orders = st.leader.orders.filter((o) => !(o.from === "carried" && done.has(o.text)));
    });
    actions = [];
    syncMarkers();
  });
  ctx.hooks.on("leader:briefing", () => { ensureFleets(); syncMarkers(); });

  // ---------------- person mode: the world turn (hidden fleets) ----------------
  ctx.hooks.on("world:before", (p) => {
    if (p.leader) return;
    ensureFleets();
    p.addPromptSection("Vehicles (hidden)", `Colony fleets (crawlers, road trains, rovers, flyers) change rarely. Optionally add "vehicles": [{"colony": "major colony name", "type": "crawler|roadtrain|rover|thrummer|tiltrotor|skyhook|hopper|borer", "n": -1, "why": "short"}] (|n| <= 2) for losses (raids, storms, wrecks) or purchases.`);
  });
  ctx.hooks.on("world:after", ({ source, reply, month } = {}) => {
    if (source === "leader" || !hasWorld(ctx.state)) return;
    ensureFleets();
    ctx.mutate((st) => {
      if (source === "model" && reply) V.applyWorld(st.world, reply.vehicles, { own: st.mode === "leader" ? st.leader?.colony : "" });
      worldWear(st.world, { month, rand: monthRand(st.world.seed || 1, `veh:${month}`) });
    });
  });

  // ---------------- person mode: your vehicle ----------------
  ctx.hooks.on("turn:before", (p) => {
    const s = ctx.state; if (!s || s.mode === "leader") return;
    if (["turn", "skip", "opening"].includes(p.kind)) ensurePerson({ force: true });
    const sec = personSection(ctx.state);
    if (sec) p.addPromptSection("Your vehicle (optional reply field)", sec);
  });
  ctx.hooks.on("turn:after", ({ reply, kind } = {}) => {
    const s = ctx.state; if (!s || s.mode === "leader" || !reply?.vehicle || !s.player.vehicle && !reply.vehicle.replacement) return;
    ctx.mutate((st) => { const r = applyTurnVehicle(st, reply.vehicle, { t: st.time }); if (r.notes.some((n) => /was lost|New posting/.test(n))) st.journal.push({ t: st.time, text: r.notes.join(" ") }); });
  });

  // ---------------- registries and API ----------------
  ctx.leader?.registerPanel(vehiclesPanel(ctx));
  ctx.leader?.registerDecrees((view, s) => vehicleDecrees(s));
  ctx.vehicles = {
    rules: V,
    view: () => (isLeader() ? fleetView(ctx.state) : null),
    person: () => visibleVehicle(ctx.state),
    order: (spec) => { if (!isLeader()) return { error: "not a leader" }; const env = orderEnv(ctx.state); const why = V.checkOrder(spec, env); if (why) return { error: why }; return ctx.leader.addOrder(V.orderText(spec, env), { from: "decree", decree: V.decreeOf(spec) }); },
    ensure: () => { ensureFleets(); ensurePerson({ force: true }); },
    syncMarkers,
  };
}
