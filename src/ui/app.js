// App shell: screens (title, create, game), header, tab bar, and the player's actions.
import { h, mount } from "../core/esc.js";
import { fmtDate, fmtTime, sol } from "../core/dates.js";
import { listTabs, getTab } from "../core/tabs.js";
import { friendly } from "../story/sampler.js";
import { migrate } from "../state/migrate.js";
import { uid } from "../core/ids.js";
import { renderWizard } from "./wizard.js";
import { slotList, importDialog } from "./saves.js";
import { toast, confirmBox, modal } from "./components.js";
import { nextWindow, nextSilence, inSilence } from "../rules/calendar.js";

export function createApp({ root, ctx, saves, engine, store, hooks, caps }) {
  const app = {
    ctx, saves, engine, caps, screen: "title", tab: "story",
    busy: false, busyLabel: "", streamText: "", pendingAction: "", draftAction: "", lastError: "", retry: null,
  };
  let raf = 0;
  app.refresh = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

  function header() {
    const s = ctx.state;
    const tabs = listTabs(ctx);
    if (!tabs.find((t) => t.id === app.tab)) app.tab = tabs[0]?.id;
    const silence = inSilence(s.time);
    return h("header.top", null,
      h("div.top-row", null,
        h("button.brand", { type: "button", title: "Title screen", on: { click: () => app.showTitle() } }, h("span.mark", null, "RED DUST"), h("span.brand-sub", null, "Mars · the Settling")),
        h("div.readout", { "aria-label": "Date and place" },
          h("span.ro-date", null, fmtDate(s.time, { short: true })), h("span.ro-sep", null, "·"), h("span", null, fmtTime(s.time)), h("span.ro-sep", null, "·"), h("span.ro-sol", null, `Sol ${sol(s.time).toLocaleString("en-US")}`),
          h("span.ro-loc", null, s.player.location),
          silence ? h("span.ro-flag", null, "The Silence") : null),
        h("span.cap-dot" + (ctx.sample.available ? ".on" : ""), { title: ctx.sample.available ? "Storyteller online" : "Storyteller offline" }, ctx.sample.available ? "Storyteller online" : "Storyteller offline")),
      h("nav.tabs", { role: "tablist", "aria-label": "Sections" }, tabs.map((t) => h("button.tab", { type: "button", role: "tab", "aria-selected": String(t.id === app.tab), id: "tab-" + t.id, on: { click: () => { app.tab = t.id; draw(); } } }, t.label))));
  }

  function draw() {
    if (app.screen !== "game" || !ctx.state) return;
    const active = document.activeElement; const aid = active && active.id; const sel = aid && active.setSelectionRange ? [active.selectionStart, active.selectionEnd] : null;
    const panel = h("main.panel", { role: "tabpanel", "aria-labelledby": "tab-" + app.tab });
    mount(root, h("div.game", null, header(), panel));
    const t = getTab(app.tab);
    try { t.render(panel, ctx); } catch (e) { console.error(e); mount(panel, h("p.notice.err", null, "This section failed to draw.")); }
    if (aid) { const n = document.getElementById(aid); if (n) { n.focus({ preventScroll: true }); if (sel && sel[0] != null && n.setSelectionRange) { try { n.setSelectionRange(...sel); } catch { /* number inputs have no selection */ } } } }
  }
  store.subscribe(() => { if (app.screen === "game") app.refresh(); });
  ctx.ui.refresh = app.refresh;
  ctx.ui.showTab = (id) => { app.tab = id; app.showGame(); };

  app.showGame = (tab) => { app.screen = "game"; if (tab) app.tab = tab; document.title = `${ctx.state.player.name} · Red Dust`; draw(); window.scrollTo(0, 0); };

  app.showTitle = () => {
    app.screen = "title"; document.title = "Red Dust";
    const s = ctx.state;
    const w = nextWindow("2110-03-01"), sil = nextSilence("2110-03-01");
    mount(root, h("div.title-screen", null,
      h("div.title-inner", null,
        h("div.kicker", null, "Settlement registry · Mars · 2110"),
        h("h1.title", null, "Red Dust"),
        h("p.lede", null, "The Rush is over. The best ice is claimed, the lines are hardening, and most of the twenty-two thousand people on Mars owe someone for the air they breathe. You are one of them."),
        s ? h("div.row", null, h("button.btn.go", { type: "button", on: { click: () => app.showGame() } }, `Continue as ${s.player.name}`)) : null,
        h("section.mode-choice", { "aria-label": "New game" },
          h("div.kicker", null, "New game"),
          h("div.mode-grid", null, app.modes.map((m, i) => h("div.mode-card", { dataset: { mode: m.id } },
            h("div.mode-k", null, m.kicker),
            h("p.mode-blurb", null, m.blurb),
            h("button.btn" + (!s && i === 0 ? ".go" : ""), { type: "button", on: { click: () => m.start() } }, m.label))))),
        h("div.row", null, h("button.btn.ghost", { type: "button", on: { click: () => importDialog(app) } }, "Import a save")),
        h("div.status-lines", null,
          h("div", null, h("span.cap-dot" + (ctx.sample.available ? ".on" : ""), null, ""), ctx.sample.available ? "Storyteller online." : "Storyteller offline: you can create a character and look around, but not play scenes."),
          h("div", null, h("span.cap-dot" + (saves.mode === "db" ? ".on" : ""), null, ""), saves.mode === "db" ? "Saves go to your account." : "Saves last only this session. Export to keep them.")),
        h("section.title-saves", null, h("div.kicker", null, "Saved lives"), slotList(app, { compact: true })),
        h("p.fine", null, `Next transfer window ${w ? fmtDate(w.opens, { short: true }) : "?"}. Next Silence ${sil ? fmtDate(sil.starts, { short: true }) : "?"}.`))));
  };

  app.showCreate = () => {
    app.screen = "create"; document.title = "New life · Red Dust";
    renderWizard(root, { onCancel: () => app.showTitle(), onDone: (player) => app.startGame(player) });
    window.scrollTo(0, 0);
  };

  async function run(label, fn, retry) {
    app.busy = true; app.busyLabel = label; app.streamText = ""; app.lastError = ""; app.retry = null; draw();
    try { await fn(); app.pendingAction = ""; }
    catch (e) {
      console.warn(e);
      app.lastError = friendly(e);
      app.retry = e.code === "not_granted" || e.code === "busy" ? null : retry;
    } finally { app.busy = false; app.streamText = ""; draw(); }
  }
  const onText = ({ text }) => {
    const t = engine.partialNarration(text);
    if (!t || t === app.streamText) return;
    app.streamText = t;
    const box = root.querySelector(".turn.writing");
    if (box) { const old = box.querySelector(".stream"); const p = h("div.prose.stream", null, t.split(/\n{2,}/).map((x) => h("p", null, x))); old ? old.replaceWith(p) : box.appendChild(p); }
  };
  async function autosave() {
    try { await saves.save(ctx.state); } catch (e) { toast("Autosave failed: " + (e.message || e.code), { kind: "err" }); }
  }
  hooks.on("turn:after", autosave);

  // opts (leader mode and later modes): {setup(state), circle: false, tab, opening: async () => {...}, openingLabel}
  app.startGame = async (player, opts = {}) => {
    await engine.startGame(player, opts);
    app.tab = opts.tab || "story"; app.showGame();
    await autosave();
    if (!ctx.sample.available) return;
    if (opts.opening) await run(opts.openingLabel || "Setting the scene", opts.opening, () => run(opts.openingLabel || "Setting the scene", opts.opening));
    else await app.opening();
  };
  // New-game modes on the title screen. Person mode is the core; leader mode adds itself (ctx.game.addMode).
  app.modes = [{ id: "person", kicker: "Person", label: "Begin a new life", blurb: "Live one life inside a colony: a crew hand, a clerk, a fugitive. The world moves around you.", start: () => app.showCreate() }];
  // A full-screen flow outside the game (e.g. leader setup): render(root) draws it.
  app.showScreen = (render, title = "Red Dust") => { app.screen = "create"; document.title = title; render(root); window.scrollTo(0, 0); };
  ctx.game = {
    start: (player, opts) => app.startGame(player, opts),
    run: (label, fn, retry) => run(label, fn, retry),
    get busy() { return app.busy; }, get busyLabel() { return app.busyLabel; }, get lastError() { return app.lastError; }, get retry() { return app.retry; },
    clearError: () => { app.lastError = ""; app.retry = null; },
    autosave: () => autosave(),
    showTitle: () => app.showTitle(), showGame: (tab) => app.showGame(tab), showScreen: (render, title) => app.showScreen(render, title),
    addMode: (m) => { if (m && m.id && !app.modes.some((x) => x.id === m.id)) app.modes.push(m); },
    act: (text) => app.act(text),
  };
  app.opening = () => run("Setting the scene", () => engine.opening({ onText }), () => app.opening());
  app.act = (text) => {
    if (app.busy) return;
    app.pendingAction = text; app.draftAction = "";
    return run("The storyteller is writing", () => engine.turn(text, { onText }), () => app.act(text));
  };
  app.skip = (span) => run(`Skipping ahead a ${span}`, () => engine.skip(span, "", { onText }), () => app.skip(span));
  app.saveNow = async () => { try { await saves.save(ctx.state); toast("Saved."); app.refresh(); } catch (e) { toast("Couldn't save: " + (e.message || e.code), { kind: "err" }); } };
  app.saveCopy = async () => {
    const copy = JSON.parse(JSON.stringify(ctx.state)); copy.id = uid("g"); copy.title = `${copy.title} (copy, ${fmtDate(copy.time, { short: true })})`;
    try { await saves.save(copy); toast("Saved to a new slot."); app.refresh(); } catch (e) { toast("Couldn't save: " + (e.message || e.code), { kind: "err" }); }
  };
  app.loadSlot = async (id) => {
    if (ctx.state && ctx.state.id !== id && app.screen === "game" && !(await confirmBox("Load this save? Your current game is autosaved, so nothing is lost.", { ok: "Load" }))) return;
    try {
      const s = await saves.load(id);
      store.replace(s); app.lastError = ""; app.pendingAction = ""; app.draftAction = "";
      await hooks.emit("save:loaded", { state: s, slotId: id });
      app.showGame("story"); toast(`Loaded ${s.player.name}.`);
    } catch (e) { toast("Couldn't load: " + (e.message || e.code), { kind: "err" }); }
  };
  app.exportGame = async () => {
    const data = JSON.stringify(ctx.state, null, 1);
    const filename = `red-dust-${ctx.state.player.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-${ctx.state.time.slice(0, 10)}.json`;
    if (caps.downloads) {
      try { await caps.downloads.save({ filename, data }); toast("Export saved."); return; } catch (e) { console.info("download declined", e); }
    }
    try { await navigator.clipboard.writeText(data); toast("Downloads aren't available, so the save was copied to your clipboard."); }
    catch { modal({ title: "Copy your save", wide: true, body: h("div.stack", null, h("p", null, "Select all and copy this text to keep your game."), h("textarea.code", { rows: 10, readonly: true, value: data })) }); }
  };
  app.importJSON = async (text) => {
    try {
      const s = migrate(String(text || "").trim());
      s.id = s.id || uid("g");
      store.replace(s);
      await saves.save(s);
      await hooks.emit("save:loaded", { state: s, slotId: s.id, imported: true });
      app.showGame("story"); toast(`Imported ${s.player.name}.`);
    } catch (e) { toast("Couldn't import: " + (e.message || "not a valid save"), { kind: "err", ms: 6000 }); }
  };
  app.newLife = async () => {
    if (ctx.state && ctx.state.player.alive && !(await confirmBox("Start a new character? Your current game stays in its save slot.", { ok: "New life" }))) return;
    app.showCreate();
  };
  return app;
}
