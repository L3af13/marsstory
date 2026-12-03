// Tab registry. Phases add top-level tabs without touching each other's code.
// registerTab({id, label, order, render(el, ctx), visible(ctx)})
const tabs = new Map();
const listeners = new Set();
export function registerTab(def) {
  if (!def || !def.id || typeof def.render !== "function") throw new Error("registerTab needs {id, render}");
  tabs.set(def.id, { order: 100, label: def.id, visible: () => true, ...def });
  for (const fn of listeners) fn();
}
export const listTabs = (ctx) => [...tabs.values()].filter((t) => { try { return t.visible(ctx); } catch { return false; } }).sort((a, b) => a.order - b.order);
export const getTab = (id) => tabs.get(id);
export const onTabsChanged = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
