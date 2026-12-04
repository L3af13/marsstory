// The author's tools (SPEC §15): Nudges (private out-of-character wishes woven into the story and,
// for world scope, the monthly world turn) and Ask (out-of-character questions about what the
// character knows). Installer for the PHASES list in main.js; exposes ctx.author for the Story tab.
import { drawer, toast } from "../ui/components.js";
import { uid } from "../core/ids.js";
import { makeNudge, addNudge, cancelNudge, storySection, worldSection, normalizeUpdates, applyUpdates, activeNudges } from "./nudges.js";
import { askPrompt, askProblems, normalizeAnswer, cleanQuestion, pinText, ASKS_KEPT } from "./ask.js";
import { nudgePanel, askPanel } from "./panels.js";

export function installAuthor(ctx) {
  // ---- persistence: nudges and asks change outside turns, so save them soon after (debounced) ----
  let saveT = 0;
  const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { const s = ctx.state; if (s) ctx.saves.save(s).catch((e) => console.info("author save skipped:", e && e.message)); }, 400); };

  // ---- storyteller ----
  ctx.hooks.on("turn:before", (p) => {
    const s = ctx.state; if (!s) return;
    const sec = storySection(s, { mode: p.kind });
    if (sec) for (const part of sec.parts) p.addPromptSection(part.title, part.text);
  });
  ctx.hooks.on("turn:after", ({ reply } = {}) => {
    const s = ctx.state; if (!s || !reply || !Array.isArray(reply.nudges) || !reply.nudges.length) return;
    const ids = activeNudges(s).map((n) => n.id);
    const ups = normalizeUpdates(reply.nudges, ids);
    if (!ups.length) return;
    ctx.mutate((st) => applyUpdates(st, ups, { from: "story", t: st.time }));
    persist();
  });
  // ---- the monthly world turn (world/index.js emits these) ----
  ctx.hooks.on("world:before", (p) => {
    const s = ctx.state; if (!s) return;
    const sec = worldSection(s);
    if (sec) for (const part of sec.parts) p.addPromptSection(part.title, part.text);
  });
  // ---- leader mode (SPEC §14): the one combined monthly call ----
  // world:before above adds world-scope nudges to it; story-scope ones are added here. The combined call sees
  // hidden state, so its notes are replaced by the generic line, as for the world turn.
  ctx.hooks.on("leader:resolve:before", (p) => {
    const s = ctx.state; if (!s) return;
    const sec = storySection(s, { mode: "skip" });
    if (sec) for (const part of sec.parts) p.addPromptSection(part.title, part.text.replace(/\bscenes?\b/g, "months").replace("Not every scene needs one", "Not every month needs one"));
  });
  ctx.hooks.on("leader:resolve:after", ({ result } = {}) => {
    const s = ctx.state; if (!s || !result || !Array.isArray(result.nudges) || !result.nudges.length) return;
    const ups = normalizeUpdates(result.nudges, activeNudges(s).map((n) => n.id));
    if (!ups.length) return;
    ctx.mutate((st) => applyUpdates(st, ups, { from: "world", t: st.time }));
    persist();
  });
  ctx.hooks.on("world:after", ({ reply, source } = {}) => {
    const s = ctx.state; if (!s || source !== "model" || !reply || !Array.isArray(reply.nudges)) return;
    const ups = normalizeUpdates(reply.nudges, activeNudges(s, { scope: "world" }).map((n) => n.id));
    if (!ups.length) return;
    ctx.mutate((st) => applyUpdates(st, ups, { from: "world", t: st.time }));
    persist();
  });

  // ---- actions ----
  function add(input) {
    const s = ctx.state; if (!s) return { error: "No game is loaded." };
    const r = makeNudge(input, s, { id: uid("n") });
    if (r.error) return r;
    ctx.mutate((st) => addNudge(st, r.nudge));
    persist();
    return r;
  }
  function cancel(id) {
    ctx.mutate((st) => cancelNudge(st, id, st.time));
    persist();
  }
  let asking = false;
  async function ask(question) {
    const s = ctx.state; if (!s) return { error: "No game is loaded." };
    const q = cleanQuestion(question);
    if (!q) return { error: "Write a question first." };
    if (!ctx.sample.available) return { error: "The storyteller is offline, so questions can't be answered here." };
    if (asking) return { error: "Still answering your last question." };
    asking = true;
    try {
      const { out } = await ctx.sample.jsonChecked(askPrompt({ state: s, canon: ctx.canon, question: q }), { modelTier: "quick", label: "Checking what you know" }, askProblems);
      const a = { id: uid("a"), t: ctx.state.time, q, ...normalizeAnswer(out), pinned: false };
      ctx.mutate((st) => { st.asks = Array.isArray(st.asks) ? st.asks : []; st.asks.push(a); if (st.asks.length > ASKS_KEPT) st.asks.splice(0, st.asks.length - ASKS_KEPT); });
      persist();
      return a;
    } finally { asking = false; }
  }
  function pin(id) {
    const a = (ctx.state?.asks || []).find((x) => x.id === id); if (!a || a.pinned) return;
    ctx.mutate((st) => { const x = st.asks.find((y) => y.id === id); x.pinned = true; st.journal.push({ t: st.time, text: pinText(x) }); });
    persist();
    toast("Pinned to your journal.");
  }

  // ---- panels ----
  const panels = { nudges: nudgePanel(ctx, { add, cancel }), ask: askPanel(ctx, { ask, pin }) };
  let open = null; // {key, api}
  function openPanel(key) {
    if (open && open.key === key && !open.api.closed) { open.api.el.querySelector("textarea")?.focus(); return open.api; }
    if (open) open.api.close();
    panels[key].reset();
    const api = drawer({
      title: key === "ask" ? "Ask" : "Nudges", kicker: key === "ask" ? "Out of character · no time passes" : "Out of character · private", cls: "dr-" + key,
      render: (body) => panels[key].render(body), onClose: () => { if (open && open.api === api) open = null; ctx.ui.refresh(); },
    });
    open = { key, api };
    return api;
  }
  // Ctrl+/ (Cmd+/) opens Ask from anywhere on the Story screen
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || !(e.ctrlKey || e.metaKey) || !ctx.state || !document.querySelector(".story, .ld-screen") || document.querySelector(".overlay")) return;
    e.preventDefault(); openPanel("ask");
  });
  ctx.subscribe(() => { if (open && !open.api.closed) { if (!ctx.state) open.api.close(); else open.api.refresh(); } });
  ctx.hooks.on("save:loaded", () => { if (open) open.api.close(); });

  ctx.author = {
    openNudges: () => openPanel("nudges"), openAsk: () => openPanel("ask"),
    activeCount: () => activeNudges(ctx.state).length,
    add, cancel, ask, pin,
  };
}
