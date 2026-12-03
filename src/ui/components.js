// Built-in UI components: toast, modal, confirm (no alert/confirm/prompt allowed).
import { h, mount } from "../core/esc.js";

let toastBox = null;
export function toast(text, { kind = "info", ms = 4200 } = {}) {
  if (!toastBox) { toastBox = h("div.toasts", { role: "status", "aria-live": "polite" }); document.body.appendChild(toastBox); }
  const t = h("div.toast." + kind, null, text);
  toastBox.appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
  return t;
}

// modal({title, body: Node|string, actions: [{label, kind, onClick, close=true}]}) -> {close, el}
export function modal({ title, body, actions = [{ label: "Close" }], wide = false, onClose } = {}) {
  const prev = document.activeElement;
  const overlay = h("div.overlay");
  const box = h("div.modal" + (wide ? ".wide" : ""), { role: "dialog", "aria-modal": "true", "aria-label": title || "Dialog" });
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); onClose && onClose(); if (prev && prev.focus) prev.focus(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const acts = h("div.modal-actions", null, actions.map((a) => h("button.btn" + (a.kind ? "." + a.kind : ""), { type: "button", on: { click: async () => { if (a.onClick) await a.onClick(); if (a.close !== false) close(); } } }, a.label)));
  mount(box, title ? h("h2.modal-title", null, title) : null, typeof body === "string" ? h("p", null, body) : body, acts);
  overlay.appendChild(box);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  (box.querySelector("textarea, input, .btn.go, .btn") || box).focus();
  return { close, el: box };
}
export function confirmBox(text, { title = "Are you sure?", ok = "Confirm", cancel = "Cancel", danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({ title, body: text, actions: [
      { label: cancel, onClick: () => { done = true; resolve(false); } },
      { label: ok, kind: danger ? "danger" : "go", onClick: () => { done = true; resolve(true); } },
    ], onClose: () => { if (!done) resolve(false); } });
    m.el.querySelector(".btn").focus();
  });
}
export function meter(label, value, max = 100, { note, cls = "" } = {}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return h("div.meter" + (cls ? "." + cls : ""), null,
    h("div.meter-top", null, h("span.meter-label", null, label), h("span.meter-val", null, String(value), max === 100 ? h("small", null, "/100") : null)),
    h("div.meter-bar", { role: "meter", "aria-label": label, "aria-valuenow": String(value), "aria-valuemin": "0", "aria-valuemax": String(max) }, h("span", { style: { width: pct + "%" } })),
    note ? h("div.meter-note", null, note) : null);
}
export const pip = (n, max = 20) => h("span.pips", { "aria-hidden": "true" }, Array.from({ length: 10 }, (_, i) => h("i" + (i < Math.round((n / max) * 10) ? ".on" : ""))));
export const fmtMarks = (n) => Number(n || 0).toLocaleString("en-US");
