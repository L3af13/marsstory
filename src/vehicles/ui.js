// Vehicle screens: the Vehicles panel on the leader's Colony dashboard (own colony only: fleetView) with a
// small order builder, and the "Your vehicle" card on the Character tab in person mode (visibleVehicle).
// Everything from saves or the storyteller goes in as text through h().
import { h } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { attClass } from "../ui/story.js";
import * as V from "../rules/vehicles.js";
import { fleetView, orderEnv } from "./leader.js";
import { visibleVehicle } from "./person.js";

const A = (v) => (Array.isArray(v) ? v : []);
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const COND_WORD = { new: "New", worn: "Worn", patched: "Patched", broken: "Broken" };
const ACT_WORD = { move: "Reassign", repair: "Repair", buy: "Buy", build: "Build", lend: "Lend", rent: "Rent out", sell: "Sell" };

function condBar(c, count) {
  return h("div.vh-bar", { role: "img", "aria-label": V.CONDS.filter((k) => c[k]).map((k) => `${c[k]} ${k}`).join(", ") || "none" },
    V.CONDS.filter((k) => c[k]).map((k) => h("i.vh-seg." + k, { style: { flexGrow: String(c[k]) }, title: `${c[k]} ${k}` })));
}
const chip = (k, v, cls = "") => h("span.vh-chip" + (cls ? "." + cls : ""), null, h("span.vh-chip-k", null, k), h("b", null, v));
const ratioCls = (r) => (r == null ? "" : r >= 0.9 ? "good" : r >= 0.7 ? "mid" : "bad");

// ---------------- leader: the Vehicles panel ----------------
export function vehiclesPanel(ctx) {
  const ui = { action: "move", type: "", n: 1, from: "idle", to: "", yard: "", power: "", open: false };
  return {
    id: "vehicles", title: "Vehicles", order: 30,
    render(el, c, view) {
      const s = c.state, v = fleetView(s);
      if (!v) { el.appendChild(h("p.muted.small", null, "The motor pool's ledgers aren't open yet.")); return; }
      const a = v.assess;
      const top = a.lines[0], rest = a.lines.slice(1, 3);
      const dropships = (view?.garrison?.forces || []).reduce((n, f) => n + (f.dropships || 0), 0);
      el.appendChild(h("p.vh-summary." + (top.sev >= 2 ? "bad" : top.sev === 1 ? "mid" : "good"), null, top.text));
      if (rest.length) el.appendChild(h("ul.vh-notes", null, rest.map((l) => h("li", null, l.text))));
      el.appendChild(h("div.vh-caps", null,
        a.ratio.ice != null ? chip("Ice", `${Math.round(a.ratio.ice * 100)}%`, ratioCls(a.ratio.ice)) : null,
        a.ratio.hauling != null ? chip("Hauling", `${Math.round(a.ratio.hauling * 100)}%`, ratioCls(a.ratio.hauling)) : null,
        a.ratio.patrol != null ? chip("Patrol", `${Math.round(a.ratio.patrol * 100)}%`, ratioCls(a.ratio.patrol)) : null,
        chip("Shop", `${v.shop.used}/${v.shop.slots}`),
        v.storm ? chip("Season", "storms", "mid") : null));
      el.appendChild(h("div.vh-list", { role: "list" }, v.list.map((e) => h("article.vh-row", { role: "listitem", dataset: { type: e.type } },
        h("div.vh-head", null, h("h4.vh-name", null, e.count === 1 ? e.name : e.plural.replace(/^./, (x) => x.toUpperCase())), h("span.vh-count", null, String(e.count)), e.stormRated ? h("span.tag.vh-tag", null, "Storm-rated") : null),
        h("div.vh-cond", null, condBar(e.condition, e.count), h("div.vh-legend", null, V.CONDS.filter((k) => e.condition[k]).map((k) => h("span.vh-lg." + k, null, `${e.condition[k]} ${k}`)))),
        h("div.vh-jobs", null, V.ASSIGN.filter((k) => e.assigned[k]).map((k) => h("span.vh-job" + (k === "idle" || k === "repair" ? ".quiet" : ""), { dataset: { job: k } }, `${V.assignBy(k)?.label} ${e.assigned[k]}`)))))));
      const under = [
        ...v.repairs.map((j) => `${j.n} ${V.label(j.type, j.n)} in the shop, back about ${V.monthLabel(j.done)}`),
        ...v.deliveries.map((j) => `${j.n} ${V.label(j.type, j.n)} on order from ${j.from}, due about ${V.monthLabel(j.arrive)}`),
        ...v.builds.map((b) => `${b.n} ${V.label(b.type, b.n)} on the slip in our yard (${b.progress} of ${b.months} months)`),
        ...v.lent.map((j) => `${j.n} ${V.label(j.type, j.n)} ${j.kind === "rent" ? "rented" : "lent"} to ${j.powerName || j.power} until ${V.monthLabel(j.back)}`),
      ];
      if (under.length) el.appendChild(h("div.vh-under", null, h("h3.ld-h3", null, "Under way"), h("ul.vh-ul", null, under.map((t) => h("li", null, t)))));
      el.appendChild(h("p.hint", null, `Landers and dropships are spacecraft: see Security${dropships ? ` (${dropships} dropship${dropships > 1 ? "s" : ""} answer to you)` : ""}.`));
      el.appendChild(builder(c, v));
      if (v.log.length) el.appendChild(h("details.vh-log", null, h("summary", null, "Motor pool log"), h("ul.vh-ul", null, v.log.slice().reverse().map((l) => h("li", null, h("span.vh-when", null, V.monthLabel(l.month)), " ", l.text)))));
    },
  };

  function builder(c, v) {
    const s = c.state, env = orderEnv(s);
    const types = V.classes().filter((cl) => ui.action === "buy" ? true : ui.action === "build" ? A(cl.yards).includes(s.leader.colony) : v.list.some((e) => e.type === cl.id));
    if (!types.some((t) => t.id === ui.type)) ui.type = types[0]?.id || "";
    const e = v.list.find((x) => x.type === ui.type);
    const jobs = V.ASSIGN.filter((k) => k !== "repair" && V.canDo(ui.type, k));
    if (!jobs.includes(ui.from)) ui.from = e ? jobs.find((k) => e.assigned[k] > 0) || "idle" : "idle";
    if (!jobs.includes(ui.to) || ui.to === ui.from) ui.to = jobs.find((k) => k !== ui.from) || "idle";
    const yards = Object.keys(V.YARDS).filter((y) => y === "earth" || A(V.classBy(ui.type)?.yards).includes(V.YARDS[y].name));
    if (!yards.includes(ui.yard)) ui.yard = yards.find((y) => V.YARDS[y].name === s.leader.colony) || yards[0];
    const powers = env.powers.filter((p) => !p.earth && p.group !== "bands");
    if (!powers.some((p) => p.id === ui.power)) ui.power = powers[0]?.id || "";
    const spec = { action: ui.action, type: ui.type, n: Math.max(1, Math.min(99, Math.round(+ui.n) || 1)), from: ui.from, to: ui.to, yard: ui.yard, power: ui.power };
    const why = ui.type ? V.checkOrder(spec, env) : "no vehicles";
    const text = !why ? V.orderText(spec, env) : "";
    const redraw = () => c.ui.refresh();
    const sel = (id, label, cur, opts, set) => h("label.vh-field", { for: id }, h("span.vh-fl", null, label),
      h("select.rl-sel#" + id, { on: { change: (ev) => { set(ev.target.value); redraw(); } } }, opts.map(([val, lab]) => h("option", { value: val, selected: val === cur }, lab))));
    const busy = c.game?.busy;
    const fields = [
      sel("vh-action", "Order", ui.action, Object.entries(ACT_WORD).filter(([k]) => k !== "build" || v.yard).filter(([k]) => !["lend", "rent", "sell"].includes(k) || powers.length), (x) => (ui.action = x)),
      sel("vh-type", "Vehicle", ui.type, types.map((cl) => [cl.id, cl.class]), (x) => (ui.type = x)),
      h("label.vh-field", { for: "vh-n" }, h("span.vh-fl", null, "How many"), h("input.rl-in#vh-n", { type: "number", min: "1", max: "99", value: String(spec.n), on: { change: (ev) => { ui.n = ev.target.value; redraw(); } } })),
      ui.action === "move" ? [sel("vh-from", "From", ui.from, jobs.map((k) => [k, `${V.assignBy(k).label} (${e ? e.assigned[k] : 0})`]), (x) => (ui.from = x)), sel("vh-to", "To", ui.to, jobs.filter((k) => k !== ui.from).map((k) => [k, V.assignBy(k).label]), (x) => (ui.to = x))] : null,
      ui.action === "buy" ? sel("vh-yard", "From", ui.yard, yards.map((y) => [y, y === "earth" ? "Earth (next convoy)" : V.YARDS[y].name]), (x) => (ui.yard = x)) : null,
      ["lend", "rent", "sell"].includes(ui.action) ? sel("vh-power", "To", ui.power, powers.map((p) => [p.id, p.name]), (x) => (ui.power = x)) : null,
    ];
    const add = () => { const r = ctx.leader.addOrder(text, { from: "decree", decree: V.decreeOf(spec) }); if (r?.error) ctx.ui.toast(r.error, { kind: "err" }); else ctx.ui.toast("Order added. It goes out with the month's orders."); };
    return h("details.vh-order", { open: ui.open || null, on: { toggle: (ev) => (ui.open = ev.target.open) } },
      h("summary", null, "Give a vehicle order"),
      h("div.vh-form", null, fields),
      h("p.vh-why" + (why ? "" : ".ok"), { role: "status" }, why ? `Not now: ${why}.` : text),
      h("button.btn.go.vh-add", { type: "button", disabled: !!why || busy, on: { click: add } }, "Add to orders"));
  }
}

// ---------------- person: "Your vehicle" on the Character tab ----------------
export function vehicleCard(ctx) {
  const s = ctx.state; if (!s || s.mode === "leader") return null;
  const v = visibleVehicle(s); if (!v) return null;
  return h("section.card.vh-card", { dataset: { vehicle: v.type } },
    h("div.vh-card-head", null,
      h("div", null, h("div.kicker", null, "Your vehicle"), h("h3.vh-vname", null, v.name), h("div.sub-id", null, `${v.className}${v.since ? ` · crewed since ${fmtDate(v.since, { short: true })}` : ""}`)),
      h("span.vh-stamp." + (v.lost ? "broken" : v.condition), null, v.lost ? "Lost" : COND_WORD[v.condition] || v.condition)),
    v.what ? h("p.small.muted", null, `${v.what} ${v.role}`) : null,
    h("div.kicker.mt", null, "Crew"),
    v.crew.length ? h("ul.vh-crew", null, v.crew.map((p) => h("li", { dataset: { person: p.id } }, h("div", null, h("div.vh-cname", null, p.name), p.relation ? h("div.vh-crel", null, p.status === "dead" ? `${p.relation} · dead` : p.relation) : null), p.manner ? h("span.att." + attClass(p.manner), { title: "How they seem toward you" }, p.manner) : null)))
      : h("p.muted.small", null, "No crew named yet."),
    v.notes ? [h("div.kicker.mt", null, "Notes"), h("p.small", null, v.notes)] : null,
    v.history.length ? h("ul.vh-ul.vh-hist", null, v.history.slice().reverse().map((x) => h("li", null, h("span.vh-when", null, x.t), " ", x.text))) : null);
}
