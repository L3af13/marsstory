// The death screen and heir choice (Phase 4). A full-page overlay above the game; all text goes in through h().
import { h, mount, prose } from "../core/esc.js";
import { friendly } from "../story/sampler.js";
import { partialNarration } from "../story/engine.js";
import { visiblePerson } from "../ui/people.js";
import { attClass } from "../ui/story.js";
import { fmtMarks } from "../ui/components.js";
import { heirCandidates, lifeInBrief, describeSpan, CLASS_LABEL, CLASSES } from "./rules.js";
import { prepare, succeed, proposeHeirs } from "./succession.js";
import { titleNoteView } from "../leader/life/screens.js";

export function createDeathScreen(ctx) {
  let root = null, step = "death", chosen = null, busy = false, busyLabel = "", err = "", retry = null, stream = "", proposed = false;
  const setInert = (on) => { const app = document.getElementById("app"); if (app) app.inert = on; };
  const close = () => { if (root) root.remove(); root = null; document.body.classList.remove("life-open"); setInert(false); };
  const open = () => {
    if (!ctx.state || ctx.state.player.alive) return;
    if (!root) { root = h("div.life-screen", { role: "dialog", "aria-modal": "true", "aria-label": "Notice of death" }); document.body.appendChild(root); document.body.classList.add("life-open"); setInert(true); }
    step = "death"; chosen = null; err = ""; busy = false; proposed = false;
    draw(); root.scrollTop = 0; root.querySelector(".btn.go")?.focus({ preventScroll: true });
  };
  const go = (s) => { step = s; err = ""; draw(); if (root) root.scrollTop = 0; (root?.querySelector("h2, .btn.go") || root)?.focus?.({ preventScroll: true }); };

  async function work(label, fn, again) {
    busy = true; busyLabel = label; err = ""; retry = null; stream = ""; draw();
    try { await fn(); }
    catch (e) { console.warn(e); err = friendly(e); retry = e.code === "not_granted" ? null : again; }
    finally { busy = false; stream = ""; if (root) draw(); }
  }
  const onText = ({ text }) => {
    const t = partialNarration(text); if (!t || t === stream || !root) return; stream = t;
    const box = root.querySelector(".life-writing"); if (box) { box.querySelector(".prose")?.remove(); box.appendChild(prose(t, "prose stream")); }
  };

  function draw() {
    if (!root || !ctx.state) return;
    const s = ctx.state;
    const body = step === "death" ? deathView(s) : step === "heirs" ? heirsView(s) : confirmView(s);
    mount(root, h("div.life-inner", null, body,
      err ? h("div.notice.err", { role: "alert" }, err, " ", retry ? h("button.linkish", { type: "button", on: { click: () => retry() } }, "Try again") : null) : null));
  }

  function deathView(s) {
    const b = lifeInBrief(s, s.meta?.deathCause);
    return h("article.obit", null,
      h("div.kicker", null, `Settlement registry · ${b.home} · notice of death`),
      h("h1.obit-name", { tabindex: "-1" }, b.name),
      h("div.obit-years", null, `${b.born} – ${b.died}`),
      h("p.obit-cause", null, b.cause.replace(/^./, (c) => c.toUpperCase()).replace(/([^.])$/, "$1.")),
      h("dl.obit-facts", null,
        h("div", null, h("dt", null, "Age"), h("dd", null, String(b.age))),
        h("div", null, h("dt", null, "Born"), h("dd", null, b.origin === "Mars" ? "Mars (Dustborn)" : "Earth")),
        h("div", null, h("dt", null, "Work"), h("dd", null, b.job || "—")),
        h("div", null, h("dt", null, "In the story"), h("dd", null, describeSpan(b.days))),
        b.generation > 1 ? h("div", null, h("dt", null, "Generation"), h("dd", null, String(b.generation))) : null),
      h("section.obit-sec", null, h("h2.obit-h", null, "What they did"),
        b.deeds.length ? h("ol.obit-deeds", null, b.deeds.map((d) => h("li", null, d))) : h("p.muted", null, "Little was written down.")),
      h("section.obit-sec", null, h("h2.obit-h", null, "Left behind"),
        b.left.length ? h("ul.obit-left", null, b.left.map((q) => h("li", null, h("span.pname", null, q.name), h("span.muted", null, q.relation), q.attitude ? h("span.att." + attClass(q.attitude), null, q.attitude) : null))) : h("p.muted", null, "No one close."),
        h("p.obit-purse", null, `Left ${fmtMarks(b.stats.marks)} marks and ${fmtMarks(b.stats.debt)} marks of debt.`)),
      h("div.life-acts", null,
        h("button.btn.go", { type: "button", on: { click: () => go("heirs") } }, "Choose who carries on"),
        h("button.btn.ghost", { type: "button", on: { click: close } }, "Not now")));
  }

  function personCard(c) {
    const q = visiblePerson(c.person);
    return h("article.heir-card" + (c.eligible ? "" : ".off"), null,
      h("div.person-top", null, h("h3.person-name", null, q.name), q.apparentAttitude ? h("span.att." + attClass(q.apparentAttitude), null, q.apparentAttitude) : null),
      h("div.heir-rel", null, [q.relation || CLASS_LABEL[c.klass], q.age != null && q.age !== "" ? `${q.age}` : "", q.born ? `${q.born}-born` : ""].filter(Boolean).join(" · ")),
      h("div.person-meta", null, [q.role, q.faction, q.location].filter(Boolean).join(" · ")),
      q.knownFacts.length ? h("ul.known", null, q.knownFacts.slice(-2).map((t) => h("li", null, t))) : h("p.muted.small", null, "You know little about them."),
      c.eligible ? h("button.btn.go.heir-pick", { type: "button", disabled: busy, "aria-label": `Choose ${q.name}`, on: { click: () => { chosen = c; go("confirm"); } } }, "Choose")
        : h("p.small.warn", null, c.why));
  }

  const propose = () => work("The storyteller is looking for an heir", async () => { await proposeHeirs(ctx); proposed = true; }, propose);
  function heirsView(s) {
    const cands = heirCandidates(s);
    const groups = CLASSES.map((k) => [k, cands.filter((c) => c.klass === k)]).filter(([, l]) => l.length);
    const any = cands.some((c) => c.eligible);
    return h("div.heirs", null,
      h("div.kicker", null, `After ${s.player.name}`),
      h("h2.life-title", { tabindex: "-1" }, "Who carries the name?"),
      h("p.note", null, any ? "Family comes first: children, then siblings, a spouse, other kin. Failing family, someone bound to you by an oath. You see them as you knew them." : "No family or sworn companion can carry on. The storyteller can find someone who was at the edge of this life all along."),
      busy ? h("div.life-writing", null, h("div.writing", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, busyLabel))) : null,
      groups.map(([k, l]) => h("section.heir-group", null, h("h3.ring-title", null, k === "bonded" ? "Sworn to you" : CLASS_LABEL[k] === "Kin" ? "Other kin" : CLASS_LABEL[k] + (l.length > 1 ? (k === "child" ? "ren" : "s") : ""), h("span.count", null, String(l.length))), h("div.heir-grid", null, l.map(personCard)))),
      h("div.life-acts", null,
        !proposed ? h("button.btn" + (any ? "" : ".go"), { type: "button", disabled: busy, on: { click: propose } }, any ? "Someone else: ask the storyteller" : "Ask the storyteller to propose an heir") : null,
        h("button.btn.ghost", { type: "button", disabled: busy, on: { click: () => go("death") } }, "Back")));
  }

  function confirmView(s) {
    const c = chosen; const q = visiblePerson(c.person);
    const prep = prepare(s, c);
    const st = prep.inheritance.stats;
    const run = () => work(`Writing the funeral of ${s.player.name}`, async () => {
      const heir = await succeed(ctx, c, { onText });
      close();
      ctx.ui.showTab("story");
      ctx.ui.toast(`${heir.name} carries on. Generation ${heir.lineage.generation}.`);
    }, run);
    return h("div.confirm", null,
      h("div.kicker", null, `${CLASS_LABEL[c.klass]} of ${s.player.name}`),
      h("h2.life-title", { tabindex: "-1" }, `${q.name} takes up the story`),
      h("p.note", null, `${s.player.name} was their ${prep.heir.lineage.predecessor.relation.replace(/^late /, "")}. What passes to them:`),
      h("ul.inherit", null, prep.inheritance.lines.map((l) => h("li", null, l))),
      prep.notes.length ? h("p.small.muted", null, prep.notes.join(" ")) : null,
      ctx.leaderLife ? titleNoteView(ctx.leaderLife.titleNote(c), s) : null, // leader mode L4: does the title pass?
      h("div.inherit-stats", null,
        [["Marks", fmtMarks(st.marks)], ["Debt", fmtMarks(st.debt)], ["Standing", `${st.standing}/100`], ["Renown", `${st.renown}/100`]].map(([k, v]) => h("div", null, h("span.cap", null, k), h("b" + (k === "Debt" && st.debt ? ".warn" : ""), null, v)))),
      h("p.small.muted", null, "Their skills and manner become yours to see once you take them up. The storyteller writes the funeral and who now holds a grudge."),
      busy ? h("div.life-writing", null, h("div.writing", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, busyLabel)), stream ? prose(stream, "prose stream") : null) : null,
      h("div.life-acts", null,
        h("button.btn.go", { type: "button", disabled: busy, on: { click: run } }, `Carry on as ${q.name}`),
        h("button.btn.ghost", { type: "button", disabled: busy, on: { click: () => go("heirs") } }, "Choose someone else")));
  }

  return { open, close, get isOpen() { return !!root; } };
}

// The Story tab's notice when the character is dead (replaces the Phase 1 "arrives later" text).
export function endedNotice(ctx, screen) {
  const s = ctx.state;
  return h("div.notice.dead", null,
    h("strong", null, `${s.player.name} is dead.`), ` ${s.meta?.deathCause ? "Cause: " + s.meta.deathCause + ". " : ""}The story can go on through family, or someone sworn to them.`,
    h("div.row", null, h("button.btn.go", { type: "button", on: { click: () => screen.open() } }, "Choose who carries on")));
}
