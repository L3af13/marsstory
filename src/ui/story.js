// Story tab: scene narration, choices, free text, skip ahead.
import { h, mount, prose } from "../core/esc.js";
import { fmtDate, fmtTime } from "../core/dates.js";
import { friendly } from "../story/sampler.js";
import { fmtMarks } from "./components.js";

const ATT = { warm: "good", friendly: "good", loyal: "good", fond: "good", trusting: "good", respectful: "good", grateful: "good", wary: "mid", guarded: "mid", neutral: "mid", curious: "mid", cool: "mid", distant: "mid", hostile: "bad", cold: "bad", contemptuous: "bad", resentful: "bad", angry: "bad", suspicious: "bad" };
export const attClass = (a) => { const w = String(a || "").toLowerCase(); for (const [k, v] of Object.entries(ATT)) if (w.includes(k)) return v; return "mid"; };

export function storyTab(app) {
  return {
    id: "story", label: "Story", order: 10,
    // Leader mode plays scenes here: the tab shows only while one is being played (ctx.leader.sceneBanner).
    visible: (ctx) => ctx.state?.mode !== "leader" || !!ctx.state?.leader?.scene,
    render(el, ctx) {
      const s = ctx.state; const busy = app.busy; const author = ctx.author || null;
      const feed = h("div.feed", { "aria-live": "polite" });
      const entries = s.log.slice(-7);
      // show recent turns; the latest story entry is the current scene
      entries.forEach((e, i) => {
        const last = i === entries.length - 1;
        if (e.kind === "player") feed.appendChild(h("div.act", null, h("span.act-k", null, "You"), h("span.act-t", null, e.text)));
        else if (e.kind === "system") feed.appendChild(h("div.sys", null, e.text));
        else feed.appendChild(h("article.turn" + (last ? ".now" : ""), null, last ? h("div.turn-stamp", null, `${fmtDate(e.t)} · ${fmtTime(e.t)}`) : null, prose(e.text)));
      });
      if (app.pendingAction) feed.appendChild(h("div.act.pending", null, h("span.act-k", null, "You"), h("span.act-t", null, app.pendingAction)));
      if (busy) feed.appendChild(h("article.turn.writing", null, h("div.writing", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, app.busyLabel || "The storyteller is writing")), app.streamText ? prose(app.streamText, "prose stream") : null));

      const input = h("textarea#action", { rows: 2, maxlength: 1000, placeholder: s.player.alive ? "What do you do? Write it in your own words…" : "This story has ended.", disabled: busy || !ctx.sample.available || !s.player.alive, value: app.draftAction || "", "aria-label": "Your action",
        on: { input: (e) => (app.draftAction = e.target.value), keydown: (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } } } });
      const send = () => { const v = input.value.trim(); if (v) app.act(v); };
      const choices = (s.scene.choices || []).map((c, i) => h("div.choice", null,
        h("button.choice-go", { type: "button", disabled: busy || !ctx.sample.available || !s.player.alive, on: { click: () => app.act(c.action) } }, h("span.choice-n", null, String(i + 1)), h("span.choice-t", null, c.label)),
        h("button.choice-edit", { type: "button", title: "Edit this action", "aria-label": `Edit: ${c.label}`, disabled: busy || !s.player.alive, on: { click: () => { app.draftAction = c.action; input.value = c.action; input.focus(); input.setSelectionRange(c.action.length, c.action.length); } } }, "✎")));

      const nudgesBtn = () => h("button.btn.nudges-btn", { type: "button", "aria-haspopup": "dialog", on: { click: () => author.openNudges() } }, "Nudges", author.activeCount() ? h("span.nd-badge", { "aria-label": `${author.activeCount()} active` }, String(author.activeCount())) : null);
      const notice = !ctx.sample.available
        ? h("div.notice", null, h("strong", null, "The storyteller is offline in this view."), " You can look through your character, people and saves, and export your game. Open the page where Claude can write to keep playing.")
        : null;
      const openingNeeded = !s.meta.opened && ctx.sample.available && !busy;
      const ended = !s.player.alive;

      const main = h("section.story-main", null,
        ctx.leader && s.mode === "leader" ? ctx.leader.sceneBanner() : null,
        notice,
        !s.log.length && !busy ? h("div.empty", null, h("p", null, ctx.sample.available ? "Your circle is drawn up. The opening scene hasn't been written yet." : "Your character and circle are ready. The opening scene needs the storyteller."),
          openingNeeded ? h("button.btn.go", { type: "button", on: { click: () => app.opening() } }, "Write the opening") : null) : null,
        feed,
        ended && ctx.life ? ctx.life.endedNotice() : ended ? h("div.notice.dead", null, h("strong", null, "Your story ends here."), ` ${s.meta.deathCause ? "Cause: " + s.meta.deathCause + ". " : ""}Succession to an heir arrives in a later version. You can start a new life or load a save.`, h("div.row", null, h("button.btn.go", { type: "button", on: { click: () => app.newLife() } }, "New life"))) : null,
        app.lastError ? h("div.notice.err", { role: "alert" }, app.lastError, " ", app.retry ? h("button.linkish", { type: "button", on: { click: () => app.retry() } }, "Try again") : null) : null,
        s.log.length && s.player.alive ? h("div.choices", { role: "group", "aria-label": "Suggested actions" }, choices) : null,
        s.log.length && s.player.alive ? h("div.composer", null, input, h("div.composer-acts", null,
          h("button.btn.go.send", { type: "button", disabled: busy || !ctx.sample.available, on: { click: send } }, "Send"),
          author ? h("button.btn.ask", { type: "button", title: "Ask what your character knows (out of character, no time passes). Ctrl+/", "aria-keyshortcuts": "Control+/", on: { click: () => author.openAsk() } }, "Ask") : null)) : null,
        author && s.log.length ? h("div.story-tools", null, nudgesBtn()) : null,
        s.log.length && s.player.alive ? h("p.hint", null, "Click a suggestion to act, ✎ to edit it first, or write your own. Ctrl+Enter sends.", author ? " Ask (Ctrl+/) checks what you know without spending time." : "") : null);

      const present = (s.scene.present || []).map((id) => s.people[id]).filter(Boolean);
      const st = s.player.stats;
      const side = h("aside.story-side", null,
        h("section.card.scene-card", null,
          h("div.kicker", null, "Scene"),
          h("div.scene-loc", null, s.player.location),
          h("div.scene-time", null, `${fmtDate(s.time)} · ${fmtTime(s.time)}`),
          h("div.kicker.mt", null, "With you"),
          present.length ? h("ul.present", null, present.map((p) => h("li", null, h("span.pname", null, p.name), h("span.att." + attClass(p.apparentAttitude), null, p.apparentAttitude || "—"), p.role ? h("span.prole", null, p.role) : null))) : h("p.muted", null, "No one you know.")),
        h("section.card.vitals", null,
          h("div.kicker", null, "On your person"),
          h("div.vital-row", null, h("span", null, "Marks"), h("b", null, fmtMarks(st.marks))),
          h("div.vital-row", null, h("span", null, "Debt"), h("b.warn", null, fmtMarks(st.debt))),
          h("div.vital-row", null, h("span", null, "Health"), h("b", null, String(st.health))),
          h("div.vital-row", null, h("span", null, "Wellbeing"), h("b", null, String(st.wellbeing)))),
        s.mode === "leader" ? null : h("section.card.skip", null,
          h("div.kicker", null, "Skip ahead"),
          h("p.muted.small", null, "Let time pass in one summary."),
          h("div.seg.three", null, [["week", "Week"], ["month", "Month"], ["season", "Season"]].map(([k, l]) => h("button", { type: "button", disabled: busy || !ctx.sample.available || !s.log.length || !s.player.alive, on: { click: () => app.skip(k) } }, l)))),
        author ? h("section.card.author-card", null,
          h("div.kicker", null, "The author's hand"),
          h("p.muted.small", null, "Out of character: ask for things to happen. Private to you; your character never knows."),
          nudgesBtn()) : null);
      mount(el, h("div.story", null, main, side));
      const fe = el.querySelector(".turn.writing, .act.pending");
      if (fe) fe.scrollIntoView({ block: "nearest" });
    },
  };
}
