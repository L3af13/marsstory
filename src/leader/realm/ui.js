// Leader mode L3 screens: the Realm layer on the Mars tab (an overlay of src/maps/ground.js) and the
// Relations tab. Fog: other powers are drawn from the public record only (realmView); the leader's own
// surveys and plans are theirs to see; true attitudes (state.world.attitudes) are never read here: only the
// envoys' reading (state.leader.relations[p].attitude: a word and a level 0-4). All text goes in with h().
import { h, mount } from "../../core/esc.js";
import { fmtDate } from "../../core/dates.js";
import { POWERS } from "../../world/data.js";
import { distanceKm } from "../../world/geo.js";
import { REGISTRIES, STAGE_WORD, CONTEST_METHODS, TREATY_TYPES, COSTS, REACH, ATTITUDE_LEVELS } from "./data.js";
import { realmView, recOf, stageFor, centre } from "./territory.js";
import { checkOrder, orderText, decreeOf, parseRealm, powerName, TERRITORY } from "./orders.js";
import { dealPowers, GROUPS } from "./relations.js";

const OWNER_OF_POWER = { compact: "Compact", zhurong: "Compact", qilian: "Compact", corvane: "Accord/Corvane", "corvane-fleet": "Accord/Corvane", federation: "Federation", league: "League", bustani: "Bustani", concord: "Concord", "khatri-mansour": "Concord", "gaias-gate": "Independent", noctis: "Independent", accord: "Accord", saints: "Saints" };
const ACC = "#ff8a4c";
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const A = (v) => (Array.isArray(v) ? v : []);
const MINE_WORD = { settled: "Settled", held: "Held", claimed: "Claimed", claimant: "Claim filed (contested)", surveyed: "Surveyed" };
const MINE_OP = { settled: 0.62, held: 0.44, claimed: 0.24 };

// ---------------- the Realm overlay (ground map) ----------------
export function realmOverlay(ctx, api) {
  const color = (DATA, power) => DATA.owners?.[OWNER_OF_POWER[power]]?.color || "#c9b8ad";
  const pendingByDistrict = () => {
    const m = new Map();
    ctx.state.leader.orders.forEach((o, i) => { const x = parseRealm(o.decree); if (x && TERRITORY.includes(x.action)) { const k = String(x.district); (m.get(k) || m.set(k, []).get(k)).push({ n: i + 1, x }); } });
    return m;
  };
  return {
    id: "realm", label: "Realm", on: true, replaces: "hold",
    visible: (c) => c.state?.mode === "leader" && !!c.state.leader && !!api.index(),
    sig: (c) => { const v = api.view(); return JSON.stringify([v?.districts, v?.roads, c.state.leader.orders.map((o) => o.decree || "")]); },
    tip(d) {
      const v = api.view(); const x = v?.districts.find((y) => y.id === String(d.id));
      if (!x) return `${d.n} · unclaimed`;
      return `${d.n} · ${x.mine && x.mine !== "surveyed" ? "yours: " + MINE_WORD[x.mine].toLowerCase() : x.lawless ? "lawless" : x.holder ? powerName(x.holder) : x.claimants.length ? "contested claims" : x.mine === "surveyed" ? "surveyed by you" : "unclaimed"}`;
    },
    paint(g, { DATA, s, k }) {
      const v = api.view(); if (!v) return;
      const pend = pendingByDistrict();
      for (const x of v.districts) {
        const d = DATA.districts[+x.id]; if (!d) continue;
        const mine = x.mine;
        const base = { d: d.p, "vector-effect": "non-scaling-stroke", "data-d": x.id };
        if (mine && MINE_OP[mine]) s("path", { ...base, fill: ACC, "fill-opacity": MINE_OP[mine], stroke: ACC, "stroke-width": mine === "settled" ? 2.6 : 2, "data-realm": "own-" + mine }, g);
        else if (mine === "claimant") s("path", { ...base, fill: ACC, "fill-opacity": 0.1, stroke: ACC, "stroke-width": 2, "stroke-dasharray": "6 3", "data-realm": "own-claimant" }, g);
        else if (mine === "surveyed" && !x.holder && !x.claimants.length) s("path", { ...base, fill: "none", stroke: ACC, "stroke-width": 1.6, "stroke-dasharray": "2 3", "data-realm": "own-surveyed" }, g);
        if (!(mine && MINE_OP[mine]) && x.holder) s("path", { ...base, fill: color(DATA, x.holder), "fill-opacity": x.stage === "settled" ? 0.55 : x.stage === "held" ? 0.4 : 0.22, stroke: color(DATA, x.holder), "stroke-width": 1.8, "data-realm": "other-" + (x.stage || "claimed"), "data-holder": x.holder }, g);
        if (x.contested) s("path", { d: d.p, fill: "url(#gm-hc)", "data-realm": "contested", "data-d": x.id }, g);
        if (x.lawless) s("path", { d: d.p, fill: "url(#gm-hl)", "data-realm": "lawless", "data-d": x.id }, g);
        if (mine === "surveyed" && (x.holder || x.claimants.length)) s("path", { ...base, fill: "none", stroke: ACC, "stroke-width": 1.4, "stroke-dasharray": "2 3", "data-realm": "own-surveyed" }, g);
      }
      for (const [id, list] of pend) {
        const d = DATA.districts[+id]; if (!d) continue;
        s("path", { d: d.p, fill: "#fff", "fill-opacity": 0.08, stroke: "#fff", "stroke-width": 2.6, "stroke-dasharray": "7 4", "vector-effect": "non-scaling-stroke", class: "rl-pending", "data-realm": "pending", "data-d": id, "data-orders": list.map((o) => o.x.action).join(" ") }, g);
      }
      for (const r of v.roads) {
        const a = DATA.districts[+r.a], b = DATA.districts[+r.b]; if (!a || !b) continue;
        s("line", { x1: a.x, y1: 90 - a.y, x2: b.x, y2: 90 - b.y, stroke: r.power === ctx.state.leader.power ? ACC : "#e9dcd2", "stroke-width": 3, "stroke-dasharray": "8 3", "vector-effect": "non-scaling-stroke", "data-realm": "road" }, g);
      }
    },
    legend() {
      const sw = (cls, label) => h("span.map-owner", null, h("i.rl-sw." + cls), label);
      return h("div.rl-legend", null, h("div.map-h.rl-leg-h", null, "Realm"),
        h("div.map-owners", null, sw("settled", "Your settled ground"), sw("held", "Held (outpost)"), sw("claimed", "Claimed"), sw("claimant", "Your claim, contested"), sw("surveyed", "Surveyed by you"), sw("pending", "Ordered this month")),
        h("p.map-fine", null, "Other powers are shown as the claims registries record them. What others have surveyed or plan in secret is not on your chart."));
    },
    card(d, { refresh }) { return districtCard(ctx, api, d, refresh); },
  };
}

function districtCard(ctx, api, d, refresh) {
  const s = ctx.state, L = s.leader, own = L.power, idx = api.index();
  const id = String(d.id);
  const rec = recOf(s.world, id);
  const x = api.view()?.districts.find((y) => y.id === id) || null;
  const mine = rec ? stageFor(rec, own) : null;
  const pending = L.orders.map((o, i) => ({ o, i, x: parseRealm(o.decree) })).filter((p) => p.x && TERRITORY.includes(p.x.action) && String(p.x.district) === id);
  const busy = ctx.game?.busy;
  const add = (spec) => { const why = checkOrder(s, idx, spec, { pending: L.orders }); if (why) { ctx.ui.toast(why, { kind: "err" }); return; } const r = ctx.leader.addOrder(orderText(s, idx, spec), { from: "decree", decree: decreeOf(spec) }); if (r.error) ctx.ui.toast(r.error, { kind: "err" }); else { ctx.ui.toast("Order added for this month."); refresh(); } };
  const row = (label, spec, extra) => {
    const why = checkOrder(s, idx, spec, { pending: L.orders });
    return h("div.rl-act", { dataset: { act: spec.action } },
      h("button.btn.rl-btn", { type: "button", disabled: !!why || busy, "aria-describedby": why ? `rl-why-${spec.action}` : null, on: { click: () => add(spec) } }, label),
      extra || null,
      why ? h("span.rl-why", { id: `rl-why-${spec.action}` }, why) : h("span.rl-why.ok", null, costLine(spec)));
  };
  // claim: pick the registry; contest: pick the method; road: pick the other end
  const st = api.ui;
  st.registry = REGISTRIES[st.registry] ? st.registry : "federation";
  st.method = CONTEST_METHODS[st.method] ? st.method : "registry";
  if (x?.lawless) st.method = "force";
  const roadTargets = idx.list.filter((y) => y.id !== id && recOf(s.world, y.id)?.holder === own && distanceKm(centre(y), centre(idx.byId.get(id))) <= REACH.road);
  if (!roadTargets.some((y) => y.id === st.roadTo)) st.roadTo = roadTargets[0]?.id || "";
  const sel = (label, value, opts, onChange) => h("select.rl-sel", { "aria-label": label, on: { change: (e) => { onChange(e.target.value); refresh(); } } }, opts.map(([v, t]) => h("option", { value: v, selected: v === value || null }, t)));
  const holderTxt = x?.lawless ? "Nobody (lawless: dustrider ground)" : x?.holder ? (x.holder === own ? "You" : powerName(x.holder)) : "Nobody";
  const claimTxt = x ? x.claimants.map((c) => (c === own ? "you" : powerName(c))).join(", ") + (x.camps ? (x.claimants.length ? "; " : "") + "rival prospectors' camps" : "") : "";
  return h("section.rl-card", { "aria-label": "Realm" },
    h("div.kicker", null, "Your realm"),
    h("dl.map-dl.rl-dl", null,
      h("dt", null, "Your standing"), h("dd.rl-stage", { dataset: { stage: mine || "none" } }, mine ? MINE_WORD[mine] : "No claim of yours"),
      h("dt", null, "Holder"), h("dd", null, holderTxt + (x?.stage && x.holder ? ` (${STAGE_WORD[x.stage].toLowerCase()})` : "")),
      claimTxt ? [h("dt", null, "Claimants"), h("dd", null, claimTxt)] : null,
      h("dt", null, "Registry"), h("dd", null, x?.registry ? REGISTRIES[x.registry].name : x?.holder ? "held by possession (before the registries)" : "nothing filed"),
      x?.contested ? [h("dt", null, "Status"), h("dd.rl-contested", null, "Contested")] : null,
      x?.since ? [h("dt", null, "On record since"), h("dd", null, fmtDate(x.since, { short: true }))] : null),
    x?.log?.length ? h("ul.rl-log", { "aria-label": "Registry record" }, x.log.slice(-3).reverse().map((e) => h("li", null, `${e.month}: ${e.power === own ? "you" : powerName(e.power)} ${{ claim: "filed a claim", contest: "contested", hold: "planted an outpost", settle: "settled", win: "took it", withdraw: "withdrew" }[e.action] || e.action}${e.registry ? ` (${REGISTRIES[e.registry]?.short || e.registry})` : ""}`))) : null,
    pending.length ? h("p.rl-pending-note", null, "Ordered this month: ", pending.map((p) => `order ${p.i + 1} (${p.x.action})`).join(", ")) : null,
    h("div.rl-acts", null,
      row("Survey", { action: "survey", district: id }),
      row("Claim", { action: "claim", district: id, registry: st.registry }, !x?.holder && !x?.lawless && mine !== "claimant" ? sel("Registry", st.registry, [["federation", "at Jezero (Federation)"], ["accord", "at Chryse (Accord)"]], (v) => (st.registry = v)) : null),
      row("Outpost", { action: "outpost", district: id }),
      row("Road", { action: "road", district: id, to: st.roadTo || "none" }, rec?.holder === own && roadTargets.length ? sel("Road to", st.roadTo, roadTargets.map((y) => [y.id, `to ${y.n}`]), (v) => (st.roadTo = v)) : null),
      row("Contest", { action: "contest", district: id, method: st.method }, x && (x.contested || x.lawless || (x.holder && x.holder !== own)) ? sel("How", st.method, Object.entries(CONTEST_METHODS).filter(([k]) => !x.lawless || k === "force").map(([k, t]) => [k, `by ${t}`]), (v) => (st.method = v)) : null)),
    h("p.map-fine", null, "Orders go into this month's orders and are settled when the month ends. Force breaks the honour customs of the claim unless the cause is just."));
}
function costLine(x) {
  return { survey: `about ${fmt(COSTS.survey)} marks`, claim: `filing fee ${fmt(REGISTRIES[x.registry]?.fee)} marks`, outpost: `${fmt(COSTS.outpost)} marks, then ${COSTS.outpostMonths} months at ${fmt(COSTS.outpostMonthly)}`, road: `a project of a few months at ${fmt(COSTS.roadMonthly)} a month`,
    contest: x.method === "money" ? `an offer of up to ${fmt(COSTS.buyout)} marks` : x.method === "force" ? "costs honour and goodwill" : x.method === "duel" ? "a champion duel you can watch" : `${fmt(COSTS.contestRegistry)} marks in fees` }[x.action] || "";
}

// ---------------- the Relations tab ----------------
const bar = (level, label) => h("span.rl-bar", { role: "img", "aria-label": `${label}: ${ATTITUDE_LEVELS[level]?.word || "unknown"}` }, [0, 1, 2, 3, 4].map((i) => h("i" + (i <= level ? ".on.l" + level : ""))));
const SOURCE_WORD = { reputation: "by reputation only", envoy: "as your envoy reads them", answer: "from their last answer", letter: "from their letters" };
const STATUS_CLS = { active: "good", "awaiting answer": "acc", countered: "mid", refused: "bad", broken: "bad", ended: "mute" };

export function relationsTab(api) {
  return {
    id: "relations", label: "Relations", order: 9, visible: (ctx) => ctx.state?.mode === "leader" && !!ctx.state.leader,
    render(el, ctx) {
      const s = ctx.state, L = s.leader;
      if (!L.relations) { el.appendChild(h("p.notice", null, "Your envoys are still being briefed.")); api.ensure(); return; }
      const powers = dealPowers(s);
      const ui = api.ui;
      if (!powers.some((p) => p.id === ui.power)) ui.power = (powers.find((p) => p.backer) || powers[0])?.id;
      const list = h("nav.rl-list", { "aria-label": "Powers" }, h("h3.rl-list-h", null, "All powers"), GROUPS.map(([g, label]) => {
        const ps = powers.filter((p) => p.group === g); if (!ps.length) return null;
        return h("section.rl-group", null, h("h3.rl-gh", null, label), ps.map((p) => {
          const r = L.relations[p.id]; if (!r) return null;
          const act = r.treaties.filter((t) => t.status === "active").length;
          return h("button.rl-pw" + (ui.power === p.id ? ".on" : ""), { type: "button", "aria-pressed": String(ui.power === p.id), dataset: { power: p.id }, on: { click: () => { ui.power = p.id; ctx.ui.refresh(); if (window.innerWidth <= 760) requestAnimationFrame(() => document.querySelector(".rl-detail")?.scrollIntoView({ block: "start" })); } } },
            h("span.rl-pw-main", null, h("span.rl-pw-name", null, p.name), h("span.rl-pw-meta", null, [r.attitude.word, act ? `${act} treat${act > 1 ? "ies" : "y"}` : "", r.envoy ? "envoy posted" : ""].filter(Boolean).join(" · "))),
            bar(r.attitude.level, p.name));
        }));
      }));
      const p = powers.find((x) => x.id === ui.power);
      mount(el, h("div.ld-screen.rl-screen", null,
        h("header.ld-head", null, h("div", null, h("div.kicker", null, "Relations"), h("h2.ld-month", null, "Powers of Mars and Earth"), h("div.ld-sub", null, `${s.player.name} · ${L.title}`))),
        h("div.rl-cols", null, list, p ? detail(ctx, api, p) : h("p.muted", null, "Pick a power."))));
    },
  };
}

function detail(ctx, api, p) {
  const s = ctx.state, L = s.leader, r = L.relations[p.id], idx = api.index(), ui = api.ui, busy = ctx.game?.busy;
  const heard = (s.intel || []).filter((i) => [p.name, ...p.leaders, p.seat].some((n) => n && (String(i.about).includes(n) || String(i.text).includes(n)))).slice(-4).reverse();
  const people = Object.values(s.people || {}).filter((q) => q.status === "alive" && (q.ring === "circle" || q.seat)).map((q) => [q.id, `${q.name}${q.seat ? ` (${q.relation?.replace("council: ", "") || q.seat})` : ""}`]);
  const actions = [["envoy", "Send an envoy"], ["treaty", "Propose a treaty"], ["gift", "Send a gift"], ["bribe", "A quiet payment"], ["demand", "Make a demand"], ["threaten", "Threaten"], ["aid", "Ask for aid"], ...(p.backer && L.backer.earth ? [["quota", "Write about the quota"]] : [])];
  if (!actions.some(([a]) => a === ui.action)) ui.action = "envoy";
  const spec = { action: ui.action, power: p.id, ...(ui.action === "envoy" ? { person: ui.person || people[0]?.[0] || "" } : ui.action === "treaty" ? { type: ui.type || "trade" } : ["gift", "bribe"].includes(ui.action) ? { amount: Math.max(0, Math.round(+ui.amount || 0)) } : ui.action === "quota" ? { ask: ui.ask || "ease" } : {}) };
  const why = checkOrder(s, idx, spec, { pending: L.orders });
  const field = (label, node) => h("label.rl-field", null, h("span.kicker", null, label), node);
  const add = (sp, terms = "") => { const w = checkOrder(s, idx, sp, { pending: L.orders }); if (w) { ctx.ui.toast(w, { kind: "err" }); return; } const res = ctx.leader.addOrder(orderText(s, idx, sp, { terms }), { from: "decree", decree: decreeOf(sp) }); if (res.error) ctx.ui.toast(res.error, { kind: "err" }); else { ctx.ui.toast("Order added for this month."); ui.terms = ""; } };
  const needsTerms = ["treaty", "bribe", "demand", "threaten", "aid"].includes(ui.action);
  const outbox = A(L.realm?.outbox).filter((l) => l.to === p.id);
  const pending = L.orders.map((o, i) => ({ i, x: parseRealm(o.decree) })).filter((x) => x.x && x.x.power === p.id);
  return h("section.rl-detail", { "aria-label": p.name, dataset: { power: p.id } },
    h("article.card.rl-who", null,
      h("div.kicker", null, { backer: "Your backer", earth: "Earth", colonies: "Colony", houses: "House or company", bands: "Dustrider band" }[p.group]),
      h("h3.rl-name", null, p.name),
      h("p.small.muted", null, [p.seat ? `Seat: ${p.seat}` : "", p.leaders.length ? `Known faces: ${p.leaders.join(", ")}` : ""].filter(Boolean).join(" · ")),
      h("div.rl-att", null, h("span.kicker", null, "How they seem"), h("b.rl-att-word", null, r.attitude.word), bar(r.attitude.level, "How they seem")),
      h("p.small.muted", null, `${SOURCE_WORD[r.attitude.source] || ""}${r.attitude.asOf ? `, as of ${fmtDate(r.attitude.asOf, { short: true })}` : ""}. Envoys read people; they can be wrong.`),
      r.attitude.note ? h("p.rl-note", null, r.attitude.note) : null,
      h("dl.ld-books.rl-facts", null,
        h("dt", null, "Envoy"), h("dd", null, r.envoy ? s.people?.[r.envoy]?.name || "—" : "none posted"),
        h("dt", null, "Last contact"), h("dd", null, r.lastContact ? fmtDate(r.lastContact, { short: true }) : "none yet"))),
    h("article.card.rl-treaties", null, h("div.kicker", null, "Treaties"),
      r.treaties.length ? h("ul.rl-tlist", null, r.treaties.slice().reverse().map((t) => h("li.rl-treaty", { dataset: { status: t.status, type: t.type } },
        h("div.rl-t-head", null, h("b", null, TREATY_TYPES[t.type]), h("span.nst." + (STATUS_CLS[t.status] || "mute"), null, t.status)),
        t.terms ? h("p.small", null, t.terms) : null, t.note ? h("p.small.muted", null, t.note) : null,
        t.since ? h("div.ld-letter-meta", null, `since ${fmtDate(t.since, { short: true })}`) : null,
        h("div.row", null,
          t.status === "countered" ? h("button.btn.rl-tbtn", { type: "button", disabled: busy, on: { click: () => add({ action: "accept", power: p.id, treaty: t.id }) } }, "Accept counter") : null,
          t.status === "active" ? h("button.btn.rl-tbtn", { type: "button", disabled: busy, on: { click: () => add({ action: "renegotiate", power: p.id, treaty: t.id }, ui.terms) } }, "Renegotiate") : null,
          ["active", "countered", "awaiting answer"].includes(t.status) ? h("button.btn.danger.rl-tbtn.rl-break", { type: "button", disabled: busy, title: "Breaking your word costs honour and legitimacy", on: { click: () => add({ action: "break", power: p.id, treaty: t.id }) } }, t.status === "active" ? "Break treaty" : "Withdraw") : null)))) : h("p.muted.small", null, "No treaties.")),
    h("article.card.rl-actions", null, h("div.kicker", null, "Act"),
      h("div.rl-form", null,
        field("Action", h("select.rl-sel#rl-action", { on: { change: (e) => { ui.action = e.target.value; ctx.ui.refresh(); } } }, actions.map(([v, t]) => h("option", { value: v, selected: v === ui.action || null }, t)))),
        ui.action === "envoy" ? field("Who goes", h("select.rl-sel#rl-person", { on: { change: (e) => { ui.person = e.target.value; ctx.ui.refresh(); } } }, people.map(([v, t]) => h("option", { value: v, selected: v === spec.person || null }, t)))) : null,
        ui.action === "treaty" ? field("Kind", h("select.rl-sel#rl-type", { on: { change: (e) => { ui.type = e.target.value; ctx.ui.refresh(); } } }, Object.entries(TREATY_TYPES).map(([v, t]) => h("option", { value: v, selected: v === spec.type || null }, t)))) : null,
        ["gift", "bribe"].includes(ui.action) ? field("Marks", h("input.rl-in#rl-amount", { type: "number", min: "0", step: "500", value: ui.amount || "", on: { change: (e) => { ui.amount = e.target.value; ctx.ui.refresh(); } } })) : null,
        ui.action === "quota" ? field("Ask", h("select.rl-sel#rl-ask", { on: { change: (e) => { ui.ask = e.target.value; ctx.ui.refresh(); } } }, [["ease", "to ease the quota"], ["hold", "to hold it where it is"]].map(([v, t]) => h("option", { value: v, selected: v === spec.ask || null }, t)))) : null,
        needsTerms || ui.action === "renegotiate" ? field("Terms, in your words", h("input.rl-in#rl-terms", { type: "text", maxlength: 300, value: ui.terms || "", placeholder: "what you offer or want", on: { input: (e) => (ui.terms = e.target.value) } })) : null),
      h("div.row", null, h("button.btn.go#rl-add", { type: "button", disabled: !!why || busy, on: { click: () => add(spec, ui.terms) } }, "Add order"), why ? h("span.rl-why", null, why) : null),
      p.earth || p.backer ? h("p.small.muted", null, "Letters to Earth take weeks each way, and nothing passes during the Silence. Earth answers on news months old.") : null,
      pending.length ? h("p.rl-pending-note", null, "Ordered this month: ", pending.map((x) => `order ${x.i + 1} (${x.x.action})`).join(", ")) : null),
    outbox.length ? h("article.card.rl-outbox", null, h("div.kicker", null, "Your letters to Earth"),
      h("ul.rl-tlist", null, outbox.slice().reverse().map((l) => h("li.rl-letter", { dataset: { status: l.status } },
        h("div.rl-t-head", null, h("b", null, l.ask === "ease" ? "Asking to ease the quota" : "Asking to hold the quota"), h("span.nst." + (l.status === "answered" ? "good" : "acc"), null, l.status)),
        h("div.ld-letter-meta", null, `written ${fmtDate(l.written, { short: true })} · ${l.held ? `${l.held}; ` : ""}left ${fmtDate(l.sent, { short: true })} · reaches Earth about ${fmtDate(l.reachesEarth, { short: true })} · an answer could arrive about ${fmtDate(l.replyBy, { short: true })}`))))) : null,
    h("article.card.rl-dealings", null, h("div.kicker", null, "Recent dealings"),
      r.dealings.length ? h("ul.rl-tlist", null, r.dealings.slice().reverse().map((x) => h("li.small", null, h("b", null, x.month + " "), x.text))) : h("p.muted.small", null, "Nothing yet."),
      heard.length ? [h("div.kicker.rl-heard", null, "What you've heard"), h("ul.rl-tlist", null, heard.map((i) => h("li.small", null, i.text, h("div.ld-letter-meta", null, `${i.by || i.source} · ${fmtDate(i.asOf, { short: true })}`))))] : null));
}
