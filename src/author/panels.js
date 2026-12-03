// The Nudges and Ask panels (drawers on the Story screen). All player and model text goes in as text
// nodes through h(); nothing here parses markup. The Nudges panel is the ONLY place nudges are shown.
import { h, mount } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { friendly } from "../story/sampler.js";
import { LABELS, NUDGE_MAX_LEN, NUDGE_MAX_ACTIVE, activeNudges } from "./nudges.js";
import { ASK_MAX_LEN } from "./ask.js";

const EXPLAIN = {
  timing: { soon: "Within a few scenes.", eventually: "Over weeks or months of story time." },
  strength: { hint: "May happen, if it fits the story.", firm: "Will happen, in a way that fits canon." },
  scope: { story: "Your scenes only.", world: "Your scenes, and the powers' own moves each month." },
};
const EXAMPLES = ["I want a dust storm to hit the colony soon", "Someone close should turn out to be hiding something", "Give me a reason to go to Phobos", "Corvane should make a move on Phlegra"];

function seg(label, key, ui, onPick) {
  const opts = Object.entries(LABELS[key]);
  const explain = h("p.nd-explain", { id: `nd-${key}-x` }, EXPLAIN[key][ui[key]]);
  const group = h("div.seg.nd-seg", { role: "group", "aria-label": label, "aria-describedby": `nd-${key}-x` }, opts.map(([v, l]) =>
    h("button", { type: "button", "aria-pressed": String(ui[key] === v), dataset: { v }, on: { click: () => { ui[key] = v; for (const b of group.children) b.setAttribute("aria-pressed", String(b.dataset.v === v)); explain.textContent = EXPLAIN[key][v]; onPick && onPick(); } } }, l)));
  return h("div.nd-opt", null, h("div.nd-opt-k", null, label), group, explain);
}

const statusOf = (n) => (n.status === "fulfilled" ? ["Fulfilled", "good"] : n.status === "cancelled" ? ["Cancelled", "off"] : n.bent ? ["Bent", "mid"] : n.progress ? ["In motion", "acc"] : ["Waiting", "mute"]);

export function nudgePanel(ctx, { add, cancel }) {
  const ui = { text: "", timing: "soon", strength: "hint", scope: "story", filter: "active", error: "" };
  let refs = null;
  function build(body) {
    const ta = h("textarea#nudge-text", { rows: 3, maxlength: NUDGE_MAX_LEN, value: ui.text, "aria-label": "Your nudge", placeholder: `e.g. "${EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]}"`,
      on: { input: (e) => { ui.text = e.target.value; refs.count.textContent = `${ui.text.length}/${NUDGE_MAX_LEN}`; }, keydown: (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } } } });
    const count = h("span.nd-count", { "aria-live": "off" }, `${ui.text.length}/${NUDGE_MAX_LEN}`);
    const err = h("p.form-err", { role: "alert" });
    const submit = () => {
      const r = add({ text: ta.value, timing: ui.timing, strength: ui.strength, scope: ui.scope });
      if (r.error) { ui.error = r.error; err.textContent = r.error; return; }
      ui.text = ""; ui.error = ""; ta.value = ""; count.textContent = `0/${NUDGE_MAX_LEN}`; err.textContent = ""; ui.filter = "active"; update();
      ta.focus({ preventScroll: true });
    };
    const filter = h("div.seg.nd-filter", { role: "group", "aria-label": "Show" });
    const list = h("div.nd-list", { "aria-live": "polite" });
    mount(body,
      h("p.drawer-intro", null, "Out of character: tell the storyteller what you'd like to happen. Your character never learns of these, and they are never shown anywhere but here."),
      h("form.nd-form", { on: { submit: (e) => { e.preventDefault(); submit(); } } },
        h("label.nd-label", { for: "nudge-text" }, "What should happen?"), ta,
        h("div.nd-under", null, count),
        seg("Timing", "timing", ui), seg("Strength", "strength", ui), seg("Scope", "scope", ui),
        err,
        h("button.btn.go.nd-add", { type: "submit" }, "Add nudge")),
      h("div.nd-listhead", null, h("div.kicker", null, "Your nudges"), filter),
      list);
    refs = { ta, count, err, filter, list };
  }
  function update() {
    const s = ctx.state; if (!s || !refs) return;
    const all = Array.isArray(s.nudges) ? s.nudges : [];
    const act = all.filter((n) => n.status === "active"), done = all.filter((n) => n.status !== "active");
    mount(refs.filter, [["active", `Active (${act.length})`], ["done", `Done (${done.length})`]].map(([k, l]) =>
      h("button", { type: "button", "aria-pressed": String(ui.filter === k), on: { click: () => { ui.filter = k; update(); } } }, l)));
    const shown = (ui.filter === "active" ? act : done).slice().reverse();
    mount(refs.list, shown.length ? shown.map((n) => {
      const [st, cls] = statusOf(n);
      return h("article.nudge" + (n.status !== "active" ? ".done" : ""), { dataset: { id: n.id } },
        h("p.nudge-text", null, n.text),
        h("div.nudge-meta", null, h("span.nst." + cls, null, st), h("span", null, [LABELS.timing[n.timing], LABELS.strength[n.strength], LABELS.scope[n.scope]].join(" · ")), n.created ? h("span.nudge-date", null, "added " + fmtDate(n.created, { short: true })) : null),
        n.note ? h("p.nudge-note", null, h("span.nn-k", null, n.noteFrom === "world" ? "World" : "Storyteller"), " ", n.note) : null,
        n.status === "active" ? h("div.nudge-acts", null, h("button.btn.ghost.nd-cancel", { type: "button", "aria-label": `Cancel nudge: ${n.text}`, on: { click: () => cancel(n.id) } }, "Cancel")) : null);
    }) : h("p.muted.nd-empty", null, ui.filter === "active" ? `No active nudges. You can have up to ${NUDGE_MAX_ACTIVE}.` : "Nothing fulfilled or cancelled yet."));
    refs.ta.disabled = !s.player || activeNudges(s).length >= NUDGE_MAX_ACTIVE ? true : false;
    if (refs.ta.disabled) refs.err.textContent = `You have ${NUDGE_MAX_ACTIVE} active nudges. Cancel one to add another.`;
    else if (!ui.error) refs.err.textContent = "";
  }
  return { render(body) { if (!refs || !body.contains(refs.ta)) build(body); update(); }, reset() { refs = null; } };
}

export function askPanel(ctx, { ask, pin }) {
  const ui = { q: "", pending: false, error: "" };
  let refs = null;
  function build(body) {
    const ta = h("textarea#ask-q", { rows: 2, maxlength: ASK_MAX_LEN, value: ui.q, "aria-label": "Your question", placeholder: "e.g. When is the next convoy due?",
      on: { input: (e) => (ui.q = e.target.value), keydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } } } });
    const go = h("button.btn.go.ask-go", { type: "submit" }, "Ask");
    const status = h("div.ask-status", { role: "status", "aria-live": "polite" });
    const list = h("div.qa-list");
    const off = h("div.ask-off");
    const submit = async () => {
      if (ui.pending) return;
      ui.pending = true; ui.error = ""; update();
      try { const r = await ask(ta.value); if (r && r.error) ui.error = r.error; else { ui.q = ""; ta.value = ""; } }
      catch (e) { ui.error = friendly(e); }
      finally { ui.pending = false; update(); if (ta.isConnected) ta.focus({ preventScroll: true }); }
    };
    mount(body,
      h("p.drawer-intro", null, "Ask what your character knows, in plain words. Answers come only from what they have seen, been told or read. No time passes."),
      off,
      h("form.ask-form", { on: { submit: (e) => { e.preventDefault(); submit(); } } }, ta, go),
      h("p.hint", null, "Enter asks · Shift+Enter for a new line · Esc closes"),
      status,
      h("div.kicker.qa-k", null, "Recent questions"),
      list);
    refs = { ta, go, status, list, off };
  }
  function update() {
    const s = ctx.state; if (!s || !refs) return;
    mount(refs.off, ctx.sample.available ? null : h("div.notice", null, h("strong", null, "The storyteller is offline in this view."), " Questions can't be answered here; your earlier answers are below."));
    refs.go.disabled = ui.pending || !ctx.sample.available; refs.ta.disabled = !ctx.sample.available;
    mount(refs.status, ui.pending ? h("div.writing", null, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, "Checking what you know")) : ui.error ? h("div.notice.err", null, ui.error) : null);
    const asks = (Array.isArray(s.asks) ? s.asks : []).slice().reverse();
    mount(refs.list, asks.length ? asks.map((a) => h("article.qa" + (a.unknown ? ".unknown" : ""), { dataset: { id: a.id } },
      h("div.qa-q", null, h("span.qa-qk", null, "You asked"), h("span.qa-qt", null, a.q)),
      h("p.qa-a", null, a.answer),
      a.unknown ? h("span.nst.mid.qa-unk", null, "Not known") : null,
      a.sources.length ? h("div.qa-src", null, h("span.qa-sk", null, "From"), h("ul", null, a.sources.map((x) => h("li", null, x)))) : null,
      a.howToFindOut ? h("p.qa-how", null, h("span.qa-sk", null, "To find out"), " ", a.howToFindOut) : null,
      h("div.qa-foot", null, h("span.qa-date", null, a.t ? fmtDate(a.t, { short: true }) : ""),
        h("button.btn.ghost.qa-pin", { type: "button", disabled: !!a.pinned, "aria-label": a.pinned ? "Pinned to journal" : `Pin to journal: ${a.q}`, on: { click: () => pin(a.id) } }, a.pinned ? "Pinned ✓" : "Pin to journal")))) : h("p.muted.nd-empty", null, "No questions yet."));
  }
  return { render(body) { if (!refs || !body.contains(refs.ta)) build(body); update(); }, reset() { refs = null; } };
}
