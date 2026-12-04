// Leader mode, stage L4: the transition screen, a full-page overlay above the game (like Phase 4's death
// screen) so the game's redraws never touch it. Variants: rise, fall (removal, then the fall written),
// title (the heir takes the office), name (the heir keeps only the name). Text goes in through h() only;
// council members are shown through visibleCouncil() (name, seat, manner), never their hidden numbers.
import { h, mount, prose } from "../../core/esc.js";
import { fmtDate } from "../../core/dates.js";
import { friendly } from "../../story/sampler.js";
import { meter } from "../../ui/components.js";
import { visibleCouncil } from "../knowledge.js";
import { END_WORD, KIND_WORD, officeKind } from "./rules.js";

const HOW_WORD = { election: "Elected", appointment: "Appointed", coup: "Seized", succession: "Succeeded", founding: "Founded" };
const FALL_HEAD = { recall: "Recalled", vote: "Voted out", coup: "Overthrown", challenge: "Beaten", assassination: "Driven out" };

export function createTransitionScreen(ctx, { fall, firstBriefing }) {
  let root = null, view = null, busy = false, label = "", err = "", retry = null;
  const setInert = (on) => { const app = document.getElementById("app"); if (app) app.inert = on; };
  const close = () => { if (root) root.remove(); root = null; view = null; document.body.classList.remove("tr-open"); setInert(false); };
  const open = (v) => {
    if (!ctx.state) return;
    view = { ...v }; busy = false; err = ""; retry = null;
    if (!root) { root = h("div.tr-screen", { role: "dialog", "aria-modal": "true", "aria-label": "A change of office" }); document.body.appendChild(root); document.body.classList.add("tr-open"); setInert(true); }
    draw(); root.scrollTop = 0; root.querySelector("h1")?.focus({ preventScroll: true });
  };
  async function work(text, fn, again) {
    busy = true; label = text; err = ""; retry = null; draw();
    try { await fn(); }
    catch (e) { console.warn(e); err = friendly(e); retry = e.code === "not_granted" ? null : again; }
    finally { busy = false; if (root) draw(); }
  }
  const writing = () => (busy ? h("div.tr-writing", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, label)) : null);
  const goGame = (tab) => { close(); ctx.game.showGame(tab); };

  function draw() {
    if (!root || !view) return;
    const body = { rise: riseView, fall: fallView, fallen: fallenView, title: titleView, name: nameView }[view.kind]?.() || null;
    mount(root, h("div.tr-inner", null, body,
      err ? h("div.notice.err", { role: "alert" }, err, " ", retry ? h("button.linkish", { type: "button", on: { click: () => retry() } }, "Try again") : null) : null));
  }
  const stamp = (text, cls = "") => h("div.tr-stamp" + cls, null, text);
  const head = (kicker, title, sub) => [h("div.kicker.tr-k", null, kicker), h("h1.tr-title", { tabindex: "-1" }, title), sub ? h("p.tr-sub", null, sub) : null];

  function riseView() {
    const s = ctx.state, L = s.leader; if (!L) return null;
    const o = view.office || {};
    const council = visibleCouncil(s, ctx.leader?.extraSeats?.() || []);
    const fromCircle = new Set((view.seated || []).map((x) => x.name));
    const take = () => work("The council gathers", async () => { await firstBriefing(); goGame("briefing"); }, take);
    return h("article.tr-card.tr-rise", null,
      stamp(HOW_WORD[o.how] || "Took office"),
      ...head(`Settlement registry · ${L.colony} · ${fmtDate(s.time)}`, `You now lead ${L.colony}`, `${s.player.name}, ${L.title}`),
      o.event ? h("p.tr-event", null, o.event) : null,
      h("dl.tr-facts", null,
        h("div", null, h("dt", null, "Answers to"), h("dd", null, L.backer.name)),
        view.previous ? h("div", null, h("dt", null, "Before you"), h("dd", null, `${view.previous.name} (${view.previous.fate})`)) : null,
        h("div", null, h("dt", null, "Was"), h("dd", null, L.rise?.from || "—"))),
      h("section.tr-sec", null, h("h2.tr-h", null, "Your hold on the office"),
        meter("With the people", L.legitimacy.people), meter("With your backer", L.legitimacy.backer)),
      h("section.tr-sec", null, h("h2.tr-h", null, "Your council"),
        h("ul.tr-council", null, council.map((c) => h("li", null, h("span.tr-seat", null, c.title), h("span.pname", null, c.name), fromCircle.has(c.name) ? h("span.tr-tag", null, "from your circle") : null)))),
      h("p.small.muted", null, "From now on the story moves a month at a time: your council reports, you give orders, the month is reckoned. Personal moments are still played up close. Everything you knew stays in your journal and intel."),
      writing(),
      h("div.tr-acts", null,
        ctx.sample.available ? h("button.btn.go", { type: "button", disabled: busy, on: { click: take } }, "Take up the office") : h("button.btn.go", { type: "button", on: { click: () => goGame("briefing") } }, "Take up the office")));
  }

  function fallView() {
    const s = ctx.state, L = s.leader; if (!L || !L.removal) { close(); return null; }
    const r = L.removal;
    const face = () => work("The office is lost", async () => { await fall(); view = { kind: "fallen", how: r.how, holder: r.successor.name, title: L.title, colony: L.colony }; }, face);
    return h("article.tr-card.tr-fall", null,
      stamp(FALL_HEAD[r.how] || "Removed", ".bad"),
      ...head(`${L.colony} · ${fmtDate(s.time)}`, "Your time in office is over", `${s.player.name}, ${L.title} since ${fmtDate(L.since, { short: true })}`),
      h("p.tr-event", null, r.why),
      h("dl.tr-facts", null,
        h("div", null, h("dt", null, "How it ends"), h("dd", null, END_WORD[r.how] || r.how)),
        h("div", null, h("dt", null, "The office goes to"), h("dd", null, `${r.successor.name}`)),
        h("div", null, h("dt", null, "As"), h("dd", null, r.successor.title))),
      h("p.small.muted", null, "You will go on as a private citizen: no council, no ledgers, no orders. What your council told you becomes memory in your journal; your intel stays, dated. You can rise again."),
      writing(),
      h("div.tr-acts", null, h("button.btn.go", { type: "button", disabled: busy, on: { click: face } }, "Face it")));
  }
  function fallenView() {
    const s = ctx.state; const p = s.player;
    return h("article.tr-card.tr-fall", null,
      stamp("Private citizen", ".bad"),
      ...head(`${view.colony} · ${fmtDate(s.time)}`, `${p.name}, ${END_WORD[view.how] || "removed"}`, `${view.holder} holds ${view.colony} now.`),
      s.scene?.text ? h("div.tr-prose", null, prose(s.scene.text)) : null,
      h("dl.tr-facts", null,
        h("div", null, h("dt", null, "Now"), h("dd", null, p.job.label)),
        h("div", null, h("dt", null, "Where"), h("dd", null, p.location)),
        h("div", null, h("dt", null, "Standing"), h("dd", null, `${p.stats.standing}/100`))),
      h("div.tr-acts", null, h("button.btn.go", { type: "button", on: { click: () => goGame("story") } }, "Go on as a private citizen")));
  }
  function titleView() {
    const s = ctx.state, L = s.leader;
    return h("article.tr-card.tr-rise", null,
      stamp("The title passes"),
      ...head(`${view.colony} · succession · ${fmtDate(s.time)}`, `${view.heir} holds ${view.colony}`, `${view.title}, after ${view.dead}`),
      h("p.tr-event", null, view.reason),
      L ? h("section.tr-sec", null, h("h2.tr-h", null, "Your hold on the office"), meter("With the people", L.legitimacy.people), meter("With your backer", L.legitimacy.backer)) : null,
      h("p.small.muted", null, "The funeral is written in the Story tab. When you have read it, return to the council."),
      h("div.tr-acts", null, h("button.btn.go", { type: "button", on: { click: () => goGame("story") } }, "Read the funeral")));
  }
  function nameView() {
    const s = ctx.state;
    return h("article.tr-card.tr-fall", null,
      stamp("The name, not the title", ".bad"),
      ...head(`${view.colony} · succession · ${fmtDate(s.time)}`, `The office passes to ${view.holder}`, `${view.heir} carries the name of ${view.dead}, not the office of ${view.title}.`),
      h("p.tr-event", null, view.reason),
      h("dl.tr-facts", null, h("div", null, h("dt", null, "New holder"), h("dd", null, `${view.holder}, ${view.successorTitle}`)), h("div", null, h("dt", null, "You"), h("dd", null, s.player.job?.label || "a private citizen"))),
      h("p.small.muted", null, "You go on as a private citizen. The council's reports are memories in your journal now."),
      h("div.tr-acts", null, h("button.btn.go", { type: "button", on: { click: () => goGame("story") } }, "Go on")));
  }
  return { open, close, get isOpen() { return !!root; }, get kind() { return view?.kind || ""; } };
}

/** Phase 4's confirm view: whether the title would pass to this heir (leader mode only). */
export function titleNoteView(note, s) {
  if (!note) return null;
  const L = s.leader;
  return h("p.tr-note" + (note.decision.passes ? ".good" : ".bad"), null,
    h("b", null, note.decision.passes ? `The office of ${L.title} passes. ` : `The office of ${L.title} does not pass: ${note.successor.name} takes it. `),
    note.decision.reason, ` (${KIND_WORD[officeKind(L)]} decides.)`);
}
