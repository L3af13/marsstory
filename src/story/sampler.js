// Wraps the `sample` capability: availability, busy state, friendly errors,
// and at most one repair retry for malformed or rule-breaking replies. Never loops.
export class StoryError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const FRIENDLY = {
  not_granted: "The storyteller isn't allowed in this view. You can still create a character and look around.",
  rate_limited: "The storyteller needs a breather (rate limited). Wait a minute, then try again.",
  unavailable: "The storyteller isn't available in this view.",
  malformed: "The storyteller's reply came back garbled twice. Try again, or rephrase your action.",
};
export const friendly = (e) => (e && FRIENDLY[e.code]) || (e && e.message) || "The storyteller stumbled. Try again.";

import { fixDeep, fixText } from "../core/text.js";

export function createSampler(raw, { onBusy } = {}) {
  let cap = raw || null;
  let busy = 0;
  const setBusy = (d, label) => { busy += d; onBusy && onBusy(busy > 0, label); };
  async function call(kind, input, opts = {}) {
    if (!cap) throw new StoryError("unavailable", FRIENDLY.unavailable);
    const { label, ...o } = opts;
    setBusy(1, label);
    try {
      const fn = kind === "json" ? cap.json : cap;
      const onText = o.onText ? (p) => o.onText({ ...p, text: fixText(p && p.text) }) : undefined;
      const r = await fn(input, { modelTier: "default", cache: false, ...o, ...(onText ? { onText } : {}) });
      return kind === "json" ? fixDeep(r) : r && typeof r.text === "string" ? { ...r, text: fixText(r.text) } : r;
    } catch (e) {
      const code = e && e.code;
      if (code === "not_granted") cap = null;
      if (code === "not_granted" || code === "rate_limited") throw new StoryError(code, FRIENDLY[code]);
      throw new StoryError(code || "malformed", (e && e.message) || "The storyteller's reply couldn't be read.");
    } finally { setBusy(-1); }
  }
  const api = {
    get available() { return !!cap; },
    get busy() { return busy > 0; },
    json: (input, opts) => call("json", input, opts),
    text: (input, opts) => call("text", input, opts),
    // Call for JSON, validate, and retry at most once with the problems listed.
    async jsonChecked(input, opts = {}, validate = () => []) {
      let out, errs = [], first = null;
      try { out = await api.json(input, opts); errs = validate(out); }
      catch (e) { if (e.code === "not_granted" || e.code === "rate_limited" || e.code === "unavailable") throw e; first = e; errs = ["The reply was not valid JSON matching the format."]; }
      if (!errs.length) return { out, warnings: [] };
      const turns = [
        { role: "user", content: typeof input === "string" ? input : input.map((t) => t.content).join("\n\n") },
        { role: "assistant", content: out === undefined ? "(unreadable reply)" : JSON.stringify(out) },
        { role: "user", content: "Your reply has these problems:\n- " + errs.join("\n- ") + "\nReturn the full corrected JSON only, in the same format." },
      ];
      try {
        const out2 = await api.json(turns, { ...opts, onText: undefined, label: opts.label });
        const errs2 = validate(out2);
        return { out: out2, warnings: errs2 };
      } catch (e) {
        if (out !== undefined && !first) return { out, warnings: errs }; // keep the first reply; checks will clamp it
        throw e.code === "rate_limited" || e.code === "not_granted" ? e : new StoryError("malformed", FRIENDLY.malformed);
      }
    },
  };
  return api;
}
