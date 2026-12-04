// Leader mode, stage L3: territory and relations (SPEC §14 "Territory", "Relations"). Installer for the
// PHASES list in main.js, after installLeader. Owns:
// - state.world.districts / state.world.roads (exist in every mode: seeded from the canon holdings),
//   state.world.attitudes (HIDDEN true attitudes toward the leader's power);
// - state.leader.relations (as the envoys read them) and state.leader.realm (outbox, duels, rejected).
// Plugs in through L1's hooks (leader:resolve:before/after), decrees, the maps' overlay registry (Realm
// layer on the Mars tab) and a Relations tab. Person-mode world turns may carry district changes too
// (world:before section, world:after apply). See src/README.md "Leader mode, stage L3".
import { mulberry32 } from "../../core/rng.js";
import { hashStr } from "../../world/seed.js";
import { loadAtlas } from "../../maps/ground.js";
import { districtIndex, seedDistricts, sanitizeDistricts, realmView, applyWorldDistricts, recOf, stageFor, reachOf } from "./territory.js";
import { ensureRelations, sanitizeRelations, dealPowers } from "./relations.js";
import { realmOrders, checkOrder, orderText, decreeOf, powerName } from "./orders.js";
import { worldTerritorySection, leaderSections, applyRealmMonth, finishProjects } from "./month.js";
import { realmOverlay, relationsTab } from "./ui.js";
import { REALM_CSS } from "./styles.js";
import { SEED_CLAIMANTS } from "./data.js";

export function installRealm(ctx) {
  const style = document.createElement("style");
  style.textContent = REALM_CSS;
  document.head.appendChild(style);

  let IDX = null;
  const ready = loadAtlas().then((a) => (IDX = districtIndex(a))).catch(() => null);
  const getIdx = async () => IDX || (await ready) || (IDX = districtIndex(await loadAtlas()));
  const isLeader = () => ctx.state?.mode === "leader" && !!ctx.state?.leader;
  const seeded = (w) => !!(w && w.powers && Object.keys(w.powers).length);
  const rand = (tag) => mulberry32(hashStr(`${ctx.state?.id || "game"}:${tag}`));

  async function ensure() {
    const s = ctx.state; if (!s || !seeded(s.world)) return;
    const idx = await getIdx(); if (!idx) return;
    const needWorld = !s.world.districts || !s.world.districtsSeeded;
    const needLeader = isLeader() && (!s.leader.relations || !s.leader.realm);
    if (!needWorld && !needLeader) return;
    ctx.mutate((st) => {
      if (!st.world.districts || !st.world.districtsSeeded) { st.world.districts = sanitizeDistricts(st.world.districts, idx); seedDistricts(st.world, idx); st.world.districtsSeeded = 1; }
      if (st.mode === "leader" && st.leader) { st.leader.relations = sanitizeRelations(st.leader.relations); ensureRelations(st, rand("relations")); }
    });
  }
  ctx.hooks.on("game:started", ensure);
  ctx.hooks.on("save:loaded", async () => {
    const idx = await getIdx();
    if (ctx.state?.world?.districts && idx) ctx.mutate((st) => { st.world.districts = sanitizeDistricts(st.world.districts, idx); st.world.roads = (st.world.roads || []).filter((r) => r && idx.byId.has(String(r.a)) && idx.byId.has(String(r.b))); });
    await ensure();
  });
  ctx.hooks.on("leader:briefing", ensure); // also covers a person who rises to lead (L4)

  // ---------------- person mode: other powers claim and contest in the world turn ----------------
  ctx.hooks.on("world:before", async (p) => {
    if (p.leader) return; // the leader's combined call gets the realm section instead
    await ensure();
    const s = ctx.state; if (!s?.world?.districts || !IDX) return;
    p.addPromptSection("Territory", worldTerritorySection(s.world, IDX));
  });
  ctx.hooks.on("world:after", ({ source, reply, key } = {}) => {
    if (source !== "model" || !reply || !IDX || !ctx.state?.world?.districts) return;
    let res;
    ctx.mutate((st) => { res = applyWorldDistricts(st.world, IDX, reply.districts, { month: key, date: `${key}-01` }); });
    for (const a of res.applied) if (a.public) ctx.intel.add(notice(a, `${key}-01`));
  });
  const notice = (a, date) => ({ about: a.d.n, kind: "news", source: "news", reliability: 0.9, asOf: date, where: a.d.n,
    text: `Registry notice: ${powerName(a.ch.power)} ${{ claim: "filed a claim on", contest: "contests the claim on", hold: "planted an outpost on", settle: "settled", win: "now holds", withdraw: "gave up its claim on" }[a.ch.action] || "acted on"} ${a.d.n}.` });

  // ---------------- leader mode: the combined monthly call ----------------
  let actions = [];
  ctx.hooks.on("leader:resolve:before", async (p) => {
    await ensure();
    const idx = await getIdx(); if (!idx || !isLeader()) { actions = []; return; }
    const s = ctx.state;
    actions = realmOrders(p.orders).map((x) => ({ n: x.n, orderId: x.order.id, spec: x.spec, text: x.order.text }));
    const sec = leaderSections(s, idx, p.orders);
    p.addPromptSection("The leader's realm (districts)", sec.realm);
    p.addPromptSection("Relations (hidden)", sec.relations);
    for (const c of sec.context) p.addOrderContext(c);
  });
  ctx.hooks.on("leader:resolve:after", async ({ month, key, result }) => {
    const idx = await getIdx(); if (!idx || !isLeader() || !result) return;
    let out = null;
    ctx.mutate((st) => {
      out = applyRealmMonth(st, idx, { actions, r: result, month, key, rand: rand(`month:${key}`) });
      out.notes.push(...finishProjects(st, idx, { key }));
      const h = st.leader.history[st.leader.history.length - 1];
      if (h && h.month === month) h.notes = [...(h.notes || []), ...out.notes, ...out.rejected].slice(0, 16);
    });
    actions = [];
    for (const i of out.intel) ctx.intel.add(i);
  });

  // ---------------- decrees ----------------
  ctx.leader?.registerDecrees((view, s) => {
    const idx = IDX; if (!idx || !s.leader?.relations) return [];
    const own = s.leader.power, out = [], pend = s.leader.orders;
    const offer = (spec, label, weight) => { if (!checkOrder(s, idx, spec, { pending: pend })) out.push({ id: decreeOf(spec), label, text: orderText(s, idx, spec), weight }); };
    // the front lines first (bible: Phlegra, Deuteronilus, Medusae), then the nearest open ground
    const fronts = Object.keys(SEED_CLAIMANTS).concat(["Deuteronilus Mensae"]).map((n) => idx.byName.get(n.toLowerCase())).filter(Boolean);
    for (const d of fronts) { const short = d.n.split(" ")[0]; offer({ action: "survey", district: d.id }, `Survey the ${short} glaciers`, 4.5); offer({ action: "claim", district: d.id, registry: "federation" }, `Claim ${d.n} at Jezero`, 4); }
    const near = idx.list.filter((d) => !recOf(s.world, d.id)).map((d) => ({ d, km: reachOf(s.world, idx, own, d).firm })).filter((x) => x.km <= 950).sort((a, b) => a.km - b.km);
    if (near[0]) offer({ action: "survey", district: near[0].d.id }, `Survey ${near[0].d.n}`, 3);
    for (const [id, r] of Object.entries(s.world.districts || {})) {
      const d = idx.byId.get(id); if (!d) continue;
      if (stageFor(r, own) === "surveyed" && !r.holder && !(r.claimants || []).length) offer({ action: "claim", district: id, registry: "federation" }, `Claim ${d.n}`, 5);
      if (r.holder === own && r.stage === "claimed") offer({ action: "outpost", district: id }, `Plant an outpost on ${d.n}`, 5);
    }
    // relations: an envoy where nobody speaks for you; the backer's quota when it pinches
    const council = Object.values(s.leader.council || {}).map((pid) => s.people[pid]).filter(Boolean);
    const liaison = s.people[s.leader.council?.liaison] || council[0];
    const quiet = dealPowers(s).filter((p) => p.group === "colonies" && !s.leader.relations[p.id]?.envoy).sort((a, b) => s.leader.relations[a.id].attitude.level - s.leader.relations[b.id].attitude.level);
    if (liaison && quiet[0]) offer({ action: "envoy", power: quiet[0].id, person: liaison.id }, `Send an envoy to ${quiet[0].name.replace(/ \(.*\)$/, "")}`, 3.5);
    if (s.leader.backer.earth && view.deuterium.quota > 0 && view.deuterium.pct != null && view.deuterium.pct < 100) offer({ action: "quota", power: s.leader.backer.id, ask: "ease" }, "Write to Earth about the quota", 5.5);
    return out;
  });

  // ---------------- the API, the map layer and the Relations tab ----------------
  const api = {
    index: () => IDX,
    ui: {},
    ensure: () => { ensure(); },
    view: () => (isLeader() && IDX && ctx.state.world?.districts ? realmView(ctx.state.world, IDX, ctx.state.leader.power) : null),
    check: (spec) => (IDX && isLeader() ? checkOrder(ctx.state, IDX, spec, { pending: ctx.state.leader.orders }) : "not ready"),
    order: (spec, terms = "") => { const why = api.check(spec); if (why) return { error: why }; return ctx.leader.addOrder(orderText(ctx.state, IDX, spec, { terms }), { from: "decree", decree: decreeOf(spec) }); },
    relations: () => (isLeader() ? ctx.state.leader.relations || null : null),
  };
  ctx.leader.realm = api;
  ctx.maps?.addOverlay?.(realmOverlay(ctx, api));
  ctx.registerTab(relationsTab(api));
}
