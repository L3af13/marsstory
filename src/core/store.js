// Single state store. Read with get(); write only through mutate(fn).
// mutate gives fn a draft (the live object) and notifies subscribers once.
export function createStore(initial = null) {
  let state = initial;
  const subs = new Set();
  let depth = 0;
  const notify = () => { for (const fn of [...subs]) { try { fn(state); } catch (e) { console.warn("[store] subscriber failed", e); } } };
  return {
    get: () => state,
    replace(next) { state = next; notify(); },
    mutate(fn) {
      if (!state) throw new Error("No game loaded");
      depth++;
      let out;
      try { out = fn(state); } finally { depth--; }
      if (state) state.updated = new Date().toISOString();
      if (!depth) notify();
      return out;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
