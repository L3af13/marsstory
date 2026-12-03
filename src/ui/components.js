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

// drawer({title, kicker, label, render(body, api), onClose}) -> {close, el, refresh}
// A side panel (a bottom sheet on phones) for out-of-character tools. Lives on document.body, outside
// the app root, so story redraws don't touch it; render() rebuilds the body (call refresh() to redraw).
export function drawer({ title, kicker = "", cls = "", render, onClose } = {}) {
  const prev = document.activeElement;
  const overlay = h("div.drawer-overlay");
  const body = h("div.drawer-body");
  const box = h("aside.drawer" + (cls ? "." + cls : ""), { role: "dialog", "aria-modal": "true", "aria-label": title || "Panel" });
  let closed = false;
  const close = () => { if (closed) return; closed = true; overlay.remove(); document.removeEventListener("keydown", onKey); onClose && onClose(); if (prev && prev.isConnected && prev.focus) prev.focus(); };
  const onKey = (e) => { if (e.key === "Escape" && !document.querySelector(".overlay")) { e.preventDefault(); close(); } };
  const api = { close, el: box, refresh: () => { if (!closed) render(body, api); }, get closed() { return closed; } };
  mount(box,
    h("header.drawer-head", null,
      h("div", null, kicker ? h("div.kicker", null, kicker) : null, h("h2.drawer-title", null, title)),
      h("button.btn.icon.ghost.drawer-x", { type: "button", "aria-label": "Close " + (title || "panel"), title: "Close (Esc)", on: { click: close } }, "✕")),
    body);
  overlay.appendChild(box);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  render(body, api);
  (box.querySelector("textarea, input") || box.querySelector(".drawer-x")).focus({ preventScroll: true });
  return api;
}
