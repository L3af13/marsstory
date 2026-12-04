// Leader mode screens (SPEC §14): the setup flow and the Briefing, Orders and Colony tabs.
// Every model and save string goes in through h() children (text nodes) only. Council members are shown
// through visibleCouncil() (seat, name, apparent manner): never their hidden court numbers or secrets.
import { h, mount, prose } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { renderWizard } from "../ui/wizard.js";
import { meter, fmtMarks } from "../ui/components.js";
import { attClass } from "../ui/story.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m) => { const [y, mo] = String(m || "").split("-").map(Number); return y && mo ? `${MONTHS[mo - 1]} ${y}` : ""; };
const STATUS_WORD = { done: "Done", partial: "Partial", failed: "Failed", ongoing: "Ongoing" };
const STATUS_CLS = { done: "good", partial: "mid", failed: "bad", ongoing: "acc" };
const STATE_WORD = { ok: "Sound", strained: "Strained", failing: "Failing" };
const lvl = (v) => (v >= 55 ? "good" : v >= 35 ? "mid" : "bad");

// ---------------- setup: colony, then leader ----------------
export function renderSetup(root, ctx, api) {
  const ui = { colony: "", leader: "" };
  const cols = api.colonies();
  function draw() {
    const c = cols.find((x) => x.name === ui.colony);
    const stepTwo = !!c;
    const opt = (name, value, cur, onPick, title, blurb, meta) => h("label.opt" + (cur === value ? ".sel" : ""), null,
      h("input", { type: "radio", name, value, checked: cur === value, on: { change: () => { onPick(value); draw(); } } }),
      h("span.opt-title", null, title), blurb ? h("span.opt-blurb", null, blurb) : null, meta ? h("span.opt-meta", null, meta) : null);
    const body = !stepTwo
      ? [h("p.note", null, "Choose the colony you will lead. Its numbers become yours to see; everything beyond its walls reaches you only through your council, envoys and rumour."),
        h("div.opts.ld-colonies", null, cols.map((x) => opt("colony", x.name, ui.colony, (v) => { ui.colony = v; ui.leader = ""; }, x.name,
          `${x.place?.public?.["Run by"] || ""}`, `${x.place?.holder || ""} · about ${fmtMarks(x.place?.population || 0)} people · answers to ${x.backer.name}`)))]
      : [h("p.note", null, `Who leads ${c.name}? Play the canon figure who holds it, or a leader of your own making.`),
        h("div.opts", null,
          c.options.map((p) => opt("leader", p.name, ui.leader, (v) => (ui.leader = v), `${p.name}, ${p.title}`, p.notes || "", `${p.age} · ${p.born}-born · ${(p.traits || []).join(", ")}`)),
          opt("leader", "__custom", ui.leader, (v) => (ui.leader = v), "Create your own leader", "Make your own leader for this colony with the registration wizard: how you came to lead, your traits, your trouble.", "The canon holder of the office steps aside in this game"))];
    mount(root, h("div.wiz.ld-setup", null,
      h("header.wiz-head", null,
        h("div.wiz-brand", null, h("span.mark", null, "RED DUST"), h("span.sep", null, "/"), h("span", null, "Leader registration")),
        h("button.btn.ghost", { type: "button", on: { click: () => ctx.game.showTitle() } }, "Cancel")),
      h("nav.steps", { "aria-label": "Steps" },
        h("button.step" + (!stepTwo ? ".cur" : ".done"), { type: "button", "aria-current": !stepTwo ? "step" : null, on: { click: () => { ui.colony = ""; draw(); } } }, h("span.step-n", null, "01"), h("span.step-l", null, "Colony")),
        h("button.step" + (stepTwo ? ".cur" : ""), { type: "button", disabled: !c, "aria-current": stepTwo ? "step" : null }, h("span.step-n", null, "02"), h("span.step-l", null, "Leader"))),
      h("section.wiz-body", null,
        h("div.wiz-titlebar", null, h("h1.wiz-title", { tabindex: "-1" }, stepTwo ? `Who leads ${c.name}?` : "Which colony will you lead?")),
        h("div.wiz-content", null, body)),
      h("footer.wiz-foot", null,
        h("button.btn", { type: "button", disabled: !stepTwo, on: { click: () => { ui.colony = ""; ui.leader = ""; draw(); } } }, "Back"),
        !stepTwo ? h("button.btn.go", { type: "button", disabled: true }, "Next")
          : ui.leader === "__custom" ? h("button.btn.go", { type: "button", on: { click: () => custom(c.name) } }, "Next")
          : h("button.btn.go", { type: "button", disabled: !ui.leader, on: { click: () => api.start({ colony: c.name, notableName: ui.leader }) } }, "Take office"))));
  }
  function custom(colony) {
    renderWizard(root, { variant: api.wizardVariant(colony), onCancel: () => draw(), onDone: (player, draft) => api.start({ colony, draft }) });
    window.scrollTo(0, 0);
  }
  draw();
}

// ---------------- shared pieces ----------------
function statusBlock(ctx) {
  const g = ctx.game;
  if (g.busy) return h("div.ld-busy", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, g.busyLabel || "The storyteller is writing"));
  if (g.lastError) return h("div.notice.err", { role: "alert" }, g.lastError, " ", g.retry ? h("button.linkish", { type: "button", on: { click: () => g.retry() } }, "Try again") : null);
  return null;
}
function head(ctx, kicker, extra) {
  const s = ctx.state, L = s.leader, v = ctx.leader.view();
  return h("header.ld-head", null,
    h("div", null, h("div.kicker", null, kicker), h("h2.ld-month", null, monthName(L.month)), h("div.ld-sub", null, `${s.player.name} · ${L.title}`)),
    v ? h("div.ld-legit-mini", { title: "Legitimacy" },
      h("span.ld-lm-k", null, "Legitimacy"), h("b.ld-lm-v." + lvl(v.legitimacy.overall), null, String(v.legitimacy.overall)),
      h("span.ld-lm-parts", null, `People ${v.legitimacy.people} · Backer ${v.legitimacy.backer}`)) : null,
    extra || null);
}
function authorCard(ctx) {
  const a = ctx.author; if (!a) return null;
  return h("section.card.ld-author", null,
    h("div.kicker", null, "The author's hand"),
    h("p.muted.small", null, "Out of character. Nudges are private wishes for what should happen; Ask checks what your leader knows."),
    h("div.row", null,
      h("button.btn.nudges-btn", { type: "button", "aria-haspopup": "dialog", on: { click: () => a.openNudges() } }, "Nudges", a.activeCount() ? h("span.nd-badge", { "aria-label": `${a.activeCount()} active` }, String(a.activeCount())) : null),
      h("button.btn.ask", { type: "button", title: "Ask what your leader knows (out of character, no time passes). Ctrl+/", on: { click: () => a.openAsk() } }, "Ask")));
}
const outcomeList = (outcomes) => h("ol.ld-outcomes", null, outcomes.map((o) => h("li.ld-outcome", null,
  h("span.nst.ld-st." + (STATUS_CLS[o.status] || "mute"), null, STATUS_WORD[o.status] || o.status),
  h("div.ld-oc-main", null, h("div.ld-oc-text", null, o.text), o.reason ? h("div.ld-oc-why", null, o.reason) : null))));

// ---------------- Briefing ----------------
function briefingTab(api) {
  return {
    id: "briefing", label: "Briefing", order: 5, visible: (ctx) => ctx.state?.mode === "leader" && !!ctx.state.leader,
    render(el, ctx) {
      const s = ctx.state, L = s.leader, b = L.briefing;
      const last = L.history[L.history.length - 1];
      const council = new Map(api.council().map((c) => [c.personId, c]));
      const monthStart = `${L.month}-01`;
      const letters = L.letters.filter((l) => l.arrived >= monthStart || L.letters.indexOf(l) >= L.letters.length - 2).slice(-4);
      const offered = L.scenes.filter((x) => x.status === "offered");
      const fromReports = (s.intel || []).filter((i) => i.source === "report" && i.by).slice(-8).reverse();
      const main = h("section.ld-main", null,
        statusBlock(ctx),
        last ? h("section.card.ld-last", null,
          h("div.kicker", null, `${monthName(last.month)}: the reckoning`),
          prose(last.chronicle),
          last.outcomes.length ? [h("h3.ld-h3", null, "Your orders"), outcomeList(last.outcomes)] : null,
          last.notes?.length ? h("ul.ld-notes", null, last.notes.map((n) => h("li", null, n))) : null) : null,
        b && b.chronicle ? h("section.card.ld-opening", null, h("div.kicker", null, "Taking up the month"), prose(b.chronicle)) : null,
        h("section.ld-reports", { "aria-label": "Council reports" },
          h("h3.ld-h3", null, "Council reports", b ? h("span.ld-count", null, b.source === "rules" ? "from the ledgers" : monthName(b.month)) : null),
          b && b.reports.length ? b.reports.map((r) => {
            const m = council.get(r.personId);
            return h("article.card.ld-report", { dataset: { seat: r.seat } },
              h("div.ld-rep-head", null, h("div", null, h("div.kicker", null, r.title), h("h4.ld-rep-name", null, r.name)), m ? h("span.att." + attClass(m.manner), { title: "How they seem" }, m.manner || "—") : null),
              h("p.ld-rep-text", null, r.text),
              r.items ? h("div.ld-rep-foot", null, `${r.items} item${r.items === 1 ? "" : "s"} noted as intel`) : null);
          }) : h("p.muted", null, "No reports yet.")),
        b && b.extra?.length ? b.extra.map((x) => h("section.card.ld-extra", null, h("div.kicker", null, x.title), x.by ? h("div.ld-rep-name", null, x.by) : null, h("p", null, x.text))) : null);
      const side = h("aside.ld-side", null,
        h("section.card.ld-letters", null, h("div.kicker", null, "Letters and envoys"),
          letters.length || b?.envoys?.length ? [
            ...letters.map((l) => h("article.ld-letter", null, h("div.ld-letter-from", null, l.from), h("div.ld-letter-meta", null, `${l.earth ? "From Earth · sent " + fmtDate(l.sent, { short: true }) + " · " : ""}arrived ${fmtDate(l.arrived, { short: true })}`), h("p", null, l.text))),
            ...(b?.envoys || []).map((e) => h("article.ld-letter.envoy", null, h("div.ld-letter-from", null, `Envoy: ${e.from}`), h("p", null, e.text)))]
            : h("p.muted.small", null, L.backer.earth ? "Nothing has come through. Earth's letters take weeks, and nothing comes during the Silence." : "Nothing this month.")),
        offered.length || L.scene ? h("section.card.ld-scenes", null, h("div.kicker", null, "Personal matters"),
          L.scene ? h("p.small", null, "You are in the middle of a scene. ", h("button.linkish", { type: "button", on: { click: () => ctx.ui.showTab("story") } }, "Return to it")) : null,
          offered.map((sc) => h("article.ld-scene", { dataset: { id: sc.id } },
            h("div.ld-scene-t", null, sc.title), h("div.ld-letter-meta", null, [sc.kind, sc.where].filter(Boolean).join(" · ")), h("p.small", null, sc.setup),
            h("div.row", null,
              h("button.btn.go.ld-play", { type: "button", disabled: ctx.game.busy || !ctx.sample.available || !!L.scene, on: { click: () => api.playScene(sc.id) } }, "Play scene"),
              h("button.btn.ghost", { type: "button", disabled: ctx.game.busy, on: { click: () => api.setAside(sc.id) } }, "Leave it to others"))))) : null,
        h("section.card.ld-intel", null, h("div.kicker", null, "Noted from reports"),
          fromReports.length ? h("ul.ld-intel-list", null, fromReports.map((i) => h("li", null, h("div.ld-intel-about", null, i.about), h("div.small", null, i.text), h("div.ld-letter-meta", null, `${i.by} · ${fmtDate(i.asOf, { short: true })} · ${i.reliability >= 0.75 ? "solid" : i.reliability >= 0.55 ? "fair" : "shaky"}`))))
            : h("p.muted.small", null, "Items your council reports beyond the colony's walls land here and on the Mars tab.")),
        authorCard(ctx),
        h("button.btn.go.ld-to-orders", { type: "button", on: { click: () => ctx.ui.showTab("orders") } }, "Give orders"));
      mount(el, h("div.ld-screen.ld-briefing", null, head(ctx, "Council briefing"), h("div.ld-cols", null, main, side)));
    },
  };
}

// ---------------- Orders ----------------
function ordersTab(api) {
  let draft = "";
  return {
    id: "orders", label: "Orders", order: 6, visible: (ctx) => ctx.state?.mode === "leader" && !!ctx.state.leader,
    render(el, ctx) {
      const s = ctx.state, L = s.leader, busy = ctx.game.busy;
      const err = h("p.form-err", { role: "alert" });
      const input = h("textarea#order-text", { rows: 3, maxlength: 600, value: draft, placeholder: "Write an order in your own words: what, who, how far…", "aria-label": "New order", disabled: busy,
        on: { input: (e) => (draft = e.target.value), keydown: (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } } } });
      const add = () => { const r = api.addOrder(input.value); if (r.error) { err.textContent = r.error; return; } draft = ""; };
      const decrees = api.decrees();
      const offline = !ctx.sample.available;
      const v = api.view();
      const main = h("section.ld-main", null,
        statusBlock(ctx),
        h("section.card.ld-compose", null,
          h("label.kicker", { for: "order-text" }, "New order"), input,
          h("div.row.ld-compose-row", null, h("button.btn.go", { type: "button", disabled: busy, on: { click: add } }, "Add order"), h("span.hint", null, "No limit on orders. Ambition is checked by marks, labour, time and consequences. Ctrl+Enter adds.")),
          err),
        decrees.length ? h("section.card.ld-decrees", null, h("div.kicker", null, "Suggested decrees"),
          h("div.ld-decree-grid", null, decrees.map((d) => h("button.btn.ld-decree", { type: "button", disabled: busy, title: d.text, dataset: { decree: d.id }, on: { click: () => api.addOrder(d.text, { from: "decree", decree: d.id }) } }, d.label)))) : null,
        h("section.card.ld-orders", null,
          h("div.kicker", null, `This month's orders (${L.orders.length})`),
          L.orders.length ? h("ol.ld-order-list", null, L.orders.map((o, i) => h("li.ld-order", { dataset: { id: o.id } },
            h("span.ld-order-n", null, String(i + 1)),
            h("textarea.ld-order-text", { id: "order-" + o.id, rows: 2, maxlength: 600, value: o.text, disabled: busy, "aria-label": `Order ${i + 1}`, on: { change: (e) => api.updateOrder(o.id, e.target.value) } }),
            o.from === "carried" ? h("span.tag.ld-carried", null, "Carried over") : o.from === "decree" ? h("span.tag", null, "Decree") : null,
            h("button.btn.icon.ghost.ld-order-x", { type: "button", disabled: busy, "aria-label": `Remove order ${i + 1}`, title: "Remove", on: { click: () => api.removeOrder(o.id) } }, "✕"))))
            : h("p.muted", null, "No orders yet. With none, the colony runs on as it is this month.")));
      const side = h("aside.ld-side", null,
        h("section.card.ld-end", null,
          h("div.kicker", null, `End ${monthName(L.month)}`),
          h("p.small", null, "One reckoning resolves your orders and what every other power did this month. Then a month passes and your council reports again."),
          offline ? h("p.notice", null, "The storyteller is offline in this view, so the month can't be resolved here.") : null,
          L.scene ? h("p.notice", null, "You are in the middle of a scene. Finish it first.") : null,
          h("button.btn.go.ld-endmonth", { type: "button", disabled: busy || offline || !!L.scene, on: { click: () => api.endMonth() } }, "End month")),
        v ? projectsCard(v) : null,
        authorCard(ctx));
      mount(el, h("div.ld-screen.ld-orders-screen", null, head(ctx, "Orders"), h("div.ld-cols", null, main, side)));
    },
  };
}
function pctMeter(label, pct, note) {
  const w = Math.max(0, Math.min(100, pct || 0));
  return h("div.meter.ld-pct" + (pct >= 100 ? ".full" : pct >= 85 ? ".near" : ".short"), null,
    h("div.meter-top", null, h("span.meter-label", null, label), h("span.meter-val", null, `${pct}%`)),
    h("div.meter-bar", { role: "meter", "aria-label": label, "aria-valuenow": String(pct), "aria-valuemin": "0", "aria-valuemax": "100" }, h("span", { style: { width: w + "%" } })),
    note ? h("div.meter-note", null, note) : null);
}
function projectsCard(v) {
  const act = v.projects.filter((p) => p.status !== "abandoned").slice(-8);
  return h("section.card.ld-projects", null, h("div.kicker", null, "Projects"),
    act.length ? act.map((p) => h("div.ld-proj", null,
      meter(p.name, p.progress, p.months, { note: `${p.progress} of ${p.months} months · ${p.status}${p.cost ? ` · ${fmtMarks(p.cost)} marks a month` : ""}${p.note ? " · " + p.note : ""}` }))) : h("p.muted.small", null, "No projects. Orders that take months become projects."));
}

// ---------------- Colony (the dashboard: own colony only) ----------------
function colonyTab(api) {
  return {
    id: "colony", label: "Colony", order: 7, visible: (ctx) => ctx.state?.mode === "leader" && !!ctx.state.leader,
    render(el, ctx) {
      const v = api.view();
      if (!v) { mount(el, h("p.notice", null, "The colony's ledgers aren't open yet.")); return; }
      const lg = v.legitimacy;
      const legit = h("section.card.ld-legit", null,
        h("div.kicker", null, "Legitimacy"),
        h("div.ld-legit-top", null, h("span.ld-big." + lvl(lg.overall), null, String(lg.overall)), h("span.cap", null, "/100 overall")),
        meter("With the people", lg.people, 100, { note: `You are ${lg.peopleWord}.` }),
        meter("With your backer", lg.backer, 100, { note: `${v.backer}: ${lg.backerWord}.` }),
        lg.danger ? h("p.notice.err", null, "One side is near breaking. A leader can be removed.") : null,
        h("div.ld-stab", null, meter("Stability", v.stability.value, 100, { note: `The colony is ${v.stability.word}.` })));
      const chainCard = h("section.card.ld-chain", null,
        h("div.kicker", null, "Life support"),
        h("div.ld-chain-row", { role: "list" }, v.chain.map((c, i) => [i ? h("span.ld-chain-arrow", { "aria-hidden": "true" }, c.id === "food" ? "→" : "→") : null,
          h("div.ld-link." + c.state, { role: "listitem", dataset: { link: c.id } },
            h("div.ld-link-k", null, c.label), h("div.ld-link-v", null, String(c.value)), h("div.ld-link-u", null, c.unit),
            h("div.ld-link-s", null, STATE_WORD[c.state]), c.dragged.length ? h("div.ld-link-d", null, `dragged by ${c.dragged.join(" and ")}`) : null)])),
        h("p.hint", null, "A chain: power feeds air and water, water feeds the greenhouses. One failing link drags the others."));
      const d = v.deuterium;
      const fuel = h("section.card.ld-fuel", null, h("div.kicker", null, "Deuterium"),
        d.quota > 0 ? pctMeter("Output against quota", d.pct, `Output ${d.output} · quota ${d.quota} (registry scale 0-5) · ${v.backer} expects the full quota`)
          : h("p.small", null, `Output ${d.output} on the registry scale (0-5). No Earth quota: what you make, you sell.`));
      const t = v.treasury;
      const money = h("section.card.ld-money", null, h("div.kicker", null, "Treasury"),
        h("div.money", null, h("div", null, h("span.big", null, fmtMarks(t.marks)), h("span.cap", null, "marks")), h("div", null, h("span.big.warn", null, fmtMarks(t.debt)), h("span.cap", null, "debt"))),
        h("dl.ld-books", null,
          h("dt", null, "Income a month"), h("dd", null, fmtMarks(t.income)),
          h("dt", null, "Spending a month"), h("dd", null, fmtMarks(t.spending)),
          h("dt", null, "Net"), h("dd." + (t.net >= 0 ? "good" : "bad"), null, (t.net >= 0 ? "+" : "") + fmtMarks(t.net))),
        h("details.ld-lines", null, h("summary", null, "The lines"),
          h("ul", null, [...t.lines.income.map((l) => h("li", null, `+ ${l[0]}: ${fmtMarks(l[1])}`)), ...t.lines.spending.filter((l) => l[1]).map((l) => h("li", null, `− ${l[0]}: ${fmtMarks(l[1])}`))])));
      const people = h("section.card.ld-people", null, h("div.kicker", null, "People"),
        h("div.money", null, h("div", null, h("span.big", null, fmtMarks(v.population)), h("span.cap", null, "people")), h("div", null, h("span.big", null, fmtMarks(v.marsBorn)), h("span.cap", null, "Mars-born"))),
        v.mood ? h("p.small.ld-mood", null, v.mood) : null,
        h("h3.ld-h3", null, "Interest groups"),
        v.groups.map((g) => h("div.ld-group", { dataset: { group: g.id } }, meter(g.label, g.mood, 100, { note: `${g.word} · want ${g.demand}` }))));
      const sec = h("section.card.ld-security", null, h("div.kicker", null, "Security"),
        h("div.money", null, h("div", null, h("span.big", null, fmtMarks(v.garrison.men)), h("span.cap", null, "garrison"))),
        v.garrison.forces.length ? h("ul.ld-forces", null, v.garrison.forces.map((f) => h("li", null, h("b", null, f.label), f.kind === "ship" ? ` · ${f.cls}${f.dropships ? ` · ${f.dropships} dropship${f.dropships > 1 ? "s" : ""}` : ""}` : "", h("span.ld-letter-meta", null, ` · ${f.where}`))))
          : h("p.muted.small", null, "No ships or outside detachments answer to you."));
      const council = h("section.card.ld-council", null, h("div.kicker", null, "Your council"),
        h("ul.ld-council-list", null, api.council().map((c) => h("li", { dataset: { seat: c.seat } }, h("div", null, h("div.ld-seat", null, c.title), h("div.ld-cname", null, c.name)), h("span.att." + attClass(c.manner), { title: "How they seem" }, c.manner || "—")))),
        h("p.hint", null, "Manners are how they seem. People can hide what they feel."));
      const panels = api.panels().map((p) => { const box = h("section.card.ld-panel", { dataset: { panel: p.id } }, p.title ? h("div.kicker", null, p.title) : null); try { p.render(box, ctx, v); } catch (e) { console.warn("panel failed", e); } return box; });
      mount(el, h("div.ld-screen.ld-colony", null,
        head(ctx, `${v.colony} · since ${fmtDate(v.since, { short: true })}`),
        h("div.ld-dash", null, legit, money, fuel, chainCard, people, sec, council, projectsCard(v), ...panels)));
    },
  };
}

export function leaderTabs(api) { return [briefingTab(api), ordersTab(api), colonyTab(api)]; }

/** The banner at the top of the Story tab while a leader plays a scene. */
export function sceneBanner(ctx, api) {
  const L = ctx.state?.leader; if (!L || !L.scene) return null;
  const sc = L.scenes.find((x) => x.id === L.scene.id);
  return h("div.ld-scene-banner", null,
    h("div", null, h("div.kicker", null, "Scene"), h("div.ld-scene-t", null, sc ? sc.title : "A personal matter")),
    h("button.btn.ld-endscene", { type: "button", disabled: ctx.game.busy, on: { click: () => api.endScene() } }, "Return to the council"));
}
