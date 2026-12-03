// Saves tab (and the title screen's load list): slots, export, import.
import { h, mount } from "../core/esc.js";
import { fmtDate } from "../core/dates.js";
import { confirmBox, modal, toast } from "./components.js";

export function slotList(app, { compact = false } = {}) {
  const box = h("div.slots", null, h("p.muted", null, "Reading saves…"));
  app.saves.list().then((slots) => {
    if (!slots.length) { mount(box, h("p.muted", null, "No saved games yet.")); return; }
    const cur = app.ctx.state?.id;
    mount(box, h("ul.slot-list", null, slots.map((s) => h("li.slot" + (s.id === cur ? ".cur" : ""), null,
      h("div.slot-main", null, h("div.slot-title", null, s.title || s.name), h("div.slot-meta", null, [s.time ? fmtDate(s.time, { short: true }) : "", s.location, `${s.turns || 0} turns`, s.alive === false ? "deceased" : "", s.id === cur ? "playing now" : ""].filter(Boolean).join(" · "))),
      h("div.slot-acts", null,
        h("button.btn", { type: "button", on: { click: () => app.loadSlot(s.id) } }, "Load"),
        compact ? null : h("button.btn.ghost.danger", { type: "button", "aria-label": `Delete ${s.title}`, on: { click: async () => { if (await confirmBox(`Delete “${s.title}”? This can't be undone.`, { ok: "Delete", danger: true })) { try { await app.saves.remove(s.id); toast("Save deleted."); app.refresh(); } catch (e) { toast("Couldn't delete: " + (e.message || e.code), { kind: "err" }); } } } } }, "Delete"))))));
  }).catch((e) => mount(box, h("p.notice.err", null, "Couldn't read saves: " + (e.message || e.code))));
  return box;
}

export function importDialog(app) {
  const ta = h("textarea.code", { rows: 8, placeholder: "Paste an exported save (JSON) here…", "aria-label": "Save JSON" });
  const file = h("input", { type: "file", accept: "application/json,.json", "aria-label": "Choose a save file", on: { change: async (e) => { const f = e.target.files[0]; if (f) ta.value = await f.text(); } } });
  modal({ title: "Import a save", wide: true, body: h("div.stack", null, h("label.field", null, h("span.field-label", null, "From a file"), file), h("label.field", null, h("span.field-label", null, "Or paste"), ta)),
    actions: [{ label: "Cancel" }, { label: "Import", kind: "go", onClick: async () => { await app.importJSON(ta.value); } }] });
}

export function savesTab(app) {
  return {
    id: "saves", label: "Saves", order: 90,
    render(el, ctx) {
      const s = ctx.state;
      mount(el, h("div.saves", null,
        h("section.card", null,
          h("div.kicker", null, "This game"),
          h("p", null, s.title, h("span.muted", null, ` · autosaves after every turn${app.saves.mode === "memory" ? " (this session only)" : ""}`)),
          app.saves.mode === "memory" ? h("p.notice", null, "Saving to your account isn't available here, so saves last only until you close the page. Export your game to keep it.") : null,
          h("div.row", null,
            h("button.btn.go", { type: "button", on: { click: () => app.saveNow() } }, "Save now"),
            h("button.btn", { type: "button", on: { click: () => app.saveCopy() } }, "Save as new slot"),
            h("button.btn", { type: "button", on: { click: () => app.exportGame() } }, "Export"),
            h("button.btn", { type: "button", on: { click: () => importDialog(app) } }, "Import"),
            h("button.btn.ghost", { type: "button", on: { click: () => app.newLife() } }, "New life"))),
        h("section.card", null, h("div.kicker", null, "Saved games"), slotList(app))));
    },
  };
}
