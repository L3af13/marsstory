// Event bus / hooks. Handlers may be async; emit awaits them in order.
// A failing handler is logged and skipped so one phase can't break another.
export function createHooks() {
  const map = new Map();
  return {
    on(name, fn) {
      if (!map.has(name)) map.set(name, new Set());
      map.get(name).add(fn);
      return () => map.get(name)?.delete(fn);
    },
    off(name, fn) { map.get(name)?.delete(fn); },
    async emit(name, payload) {
      const fns = [...(map.get(name) || [])];
      for (const fn of fns) {
        try { await fn(payload); }
        catch (e) { console.warn(`[hooks] ${name} handler failed:`, e); }
      }
    },
    count(name) { return map.get(name)?.size || 0; },
  };
}
