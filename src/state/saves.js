// Saves: db when available, memory otherwise (SPEC §2, §6).
// db layout (path parity: even = document, odd = collection):
//   data/users/<uid>/saves               document: the slot index {slots: {<slotId>: summary}}
//   data/users/<uid>/saves/<slotId>      collection: the slot's parts
//     meta, people, log, world, intel    documents {part, n, i, data: "<json chunk>"}; a part over
//     ~200 KB continues in "<part>.1", "<part>.2", ... (bodies are capped at 256 KiB)
import { migrate } from "./migrate.js";

const CHUNK = 190_000; // characters; JSON is mostly ASCII, keep well under 256 KiB
const PARTS = { people: ["people"], log: ["log", "chronicle", "journal", "facts"], world: ["world"], intel: ["intel"] };
const bytes = (s) => new TextEncoder().encode(s).length;

export function splitState(state) {
  const parts = {}; const meta = { ...state };
  for (const [name, keys] of Object.entries(PARTS)) { parts[name] = {}; for (const k of keys) { parts[name][k] = state[k]; delete meta[k]; } }
  parts.meta = meta;
  const docs = {};
  for (const [name, obj] of Object.entries(parts)) {
    const json = JSON.stringify(obj);
    const n = Math.max(1, Math.ceil(json.length / CHUNK));
    for (let i = 0; i < n; i++) {
      let piece = json.slice(i * CHUNK, (i + 1) * CHUNK);
      docs[i ? `${name}.${i}` : name] = { part: name, n, i, data: piece };
    }
  }
  return docs;
}
export function joinState(docs) {
  const out = {};
  for (const name of ["meta", ...Object.keys(PARTS)]) {
    const first = docs[name]; if (!first) { if (name === "meta") throw new Error("Save is missing its main part."); continue; }
    let json = ""; for (let i = 0; i < first.n; i++) { const d = docs[i ? `${name}.${i}` : name]; if (!d) throw new Error(`Save part ${name}.${i} is missing.`); json += d.data; }
    Object.assign(out, JSON.parse(json));
  }
  return out;
}
export function summary(state) {
  return { id: state.id, title: state.title || state.player?.name || "Untitled", name: state.player?.name || "", home: state.player?.homeColony || "", location: state.player?.location || "", time: state.time, updated: new Date().toISOString(), turns: state.meta?.turns || 0, alive: state.player?.alive !== false };
}

export function createSaves({ db = null, uid = null } = {}) {
  const useDb = !!(db && uid);
  const mem = new Map(); // slotId -> {summary, json}
  let queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn));
  const indexRef = () => db.collection(`data/users/${uid}`).doc("saves");
  const partsCol = (slot) => db.collection(`data/users/${uid}/saves/${slot}`);
  const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) || "slot";

  async function readIndex() {
    const snap = await indexRef().get();
    const d = snap && snap.exists ? snap.data() : null;
    return d && d.slots && typeof d.slots === "object" ? { ...d.slots } : {};
  }
  return {
    mode: useDb ? "db" : "memory",
    async list() {
      if (!useDb) return [...mem.values()].map((m) => m.summary).sort((a, b) => (b.updated > a.updated ? 1 : -1));
      const slots = await readIndex();
      return Object.values(slots).filter((s) => s && s.id).sort((a, b) => (b.updated > a.updated ? 1 : -1));
    },
    save(state, slotId = state.id) {
      return serial(async () => {
        const id = safeId(slotId); const sum = { ...summary(state), id };
        if (!useDb) { mem.set(id, { summary: sum, json: JSON.stringify(state) }); return sum; }
        const docs = splitState(state);
        for (const [name, body] of Object.entries(docs)) {
          if (bytes(JSON.stringify(body)) > 250_000) throw new Error("A save part is too large to store.");
          await partsCol(id).doc(name).set(body);
        }
        // remove leftover chunks from an older, larger save
        const prev = (await readIndex())[id];
        for (const old of prev?.docs || []) if (!docs[old]) { try { await partsCol(id).doc(old).delete(); } catch {} }
        const slots = await readIndex();
        slots[id] = { ...sum, docs: Object.keys(docs) };
        await indexRef().set({ v: 1, slots });
        return sum;
      });
    },
    async load(slotId) {
      const id = safeId(slotId);
      if (!useDb) { const m = mem.get(id); if (!m) throw new Error("That save no longer exists."); return migrate(JSON.parse(m.json)); }
      const idx = (await readIndex())[id]; if (!idx) throw new Error("That save no longer exists.");
      const docs = {};
      for (const name of idx.docs || ["meta", "people", "log", "world", "intel"]) {
        const snap = await partsCol(id).doc(name).get();
        if (snap && snap.exists) docs[name] = snap.data();
      }
      return migrate(joinState(docs));
    },
    remove(slotId) {
      return serial(async () => {
        const id = safeId(slotId);
        if (!useDb) { mem.delete(id); return; }
        const slots = await readIndex(); const idx = slots[id];
        for (const name of idx?.docs || []) { try { await partsCol(id).doc(name).delete(); } catch {} }
        delete slots[id];
        await indexRef().set({ v: 1, slots });
      });
    },
  };
}
