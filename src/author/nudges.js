// Nudges: the author's hand (SPEC §15). The player, speaking out of character, asks for something to
// happen; the storyteller (and, for world scope, the monthly world turn) weaves it in over time.
// PRIVATE: nudges live in state.nudges and appear only in the Nudges panel and in prompts. Never in the
// journal, chronicle, log, people, maps or any export but the full save. Pure functions (no DOM).

export const NUDGE_MAX_LEN = 300;
export const NUDGE_MAX_ACTIVE = 12;
export const NUDGE_MAX_KEPT = 40;
export const TIMINGS = ["soon", "eventually"];
export const STRENGTHS = ["hint", "firm"];
export const SCOPES = ["story", "world"];
export const STATUSES = ["active", "fulfilled", "cancelled"];
export const UPDATE_STATUSES = ["progress", "fulfilled", "bent"];
export const LABELS = {
  timing: { soon: "Soon", eventually: "Eventually" },
  strength: { hint: "Hint", firm: "Make it happen" },
  scope: { story: "Story", world: "Story + world" },
};
// The quiet notes shown for world-turn updates: the world turn sees hidden state, so its own words are
// never shown to the player (they could leak a power's plans). Only the fact that it moved is.
export const WORLD_NOTES = { progress: "The wider world is moving toward this.", bent: "The wider world bent this to fit canon: it will come about differently than asked.", fulfilled: "It has come about in the wider world." };

const S = (v, n) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

export const cleanText = (t) => S(t, NUDGE_MAX_LEN);
export const activeNudges = (state, { scope } = {}) => A(state && state.nudges).filter((n) => n.status === "active" && (!scope || scope === "story" || n.scope === scope));

/** Validate a new nudge from the panel. Returns {nudge} or {error}. */
export function makeNudge(input, state, { id, now } = {}) {
  const i = O(input);
  const text = cleanText(i.text);
  if (!text) return { error: "Write what you'd like to happen first." };
  if (String(i.text || "").trim().length > NUDGE_MAX_LEN) return { error: `Keep it under ${NUDGE_MAX_LEN} characters.` };
  if (activeNudges(state).length >= NUDGE_MAX_ACTIVE) return { error: `You have ${NUDGE_MAX_ACTIVE} active nudges. Cancel one first.` };
  if (activeNudges(state).some((n) => n.text.toLowerCase() === text.toLowerCase())) return { error: "That nudge is already active." };
  return { nudge: {
    id: id || "n" + Math.random().toString(36).slice(2, 9),
    text,
    timing: TIMINGS.includes(i.timing) ? i.timing : "soon",
    strength: STRENGTHS.includes(i.strength) ? i.strength : "hint",
    scope: SCOPES.includes(i.scope) ? i.scope : "story",
    created: String(state?.time || ""), createdAt: now || new Date().toISOString(),
    turn: N(state?.meta?.turns), status: "active", note: "", progress: 0,
  } };
}

/** Add to state.nudges (call inside mutate). Keeps at most NUDGE_MAX_KEPT, dropping the oldest finished ones. */
export function addNudge(state, nudge) {
  state.nudges = A(state.nudges);
  state.nudges.push(nudge);
  while (state.nudges.length > NUDGE_MAX_KEPT) {
    const i = state.nudges.findIndex((n) => n.status !== "active");
    if (i < 0) break;
    state.nudges.splice(i, 1);
  }
  return nudge;
}
export function cancelNudge(state, id, t) {
  const n = A(state.nudges).find((x) => x.id === id && x.status === "active");
  if (!n) return false;
  n.status = "cancelled"; n.done = String(t || state.time || "");
  return true;
}

// ---------- sanitising (migrate) ----------
export function sanitizeNudges(v) {
  return A(v).map((x) => {
    const n = O(x); const text = cleanText(n.text); if (!text) return null;
    return {
      id: S(n.id, 40) || "n" + Math.random().toString(36).slice(2, 9), text,
      timing: TIMINGS.includes(n.timing) ? n.timing : "soon", strength: STRENGTHS.includes(n.strength) ? n.strength : "hint", scope: SCOPES.includes(n.scope) ? n.scope : "story",
      created: S(n.created, 20), createdAt: S(n.createdAt, 40), turn: Math.max(0, Math.round(N(n.turn))),
      status: STATUSES.includes(n.status) ? n.status : "active", note: S(n.note, 240), noteFrom: ["story", "world"].includes(n.noteFrom) ? n.noteFrom : "", bent: !!n.bent,
      progress: Math.max(0, Math.round(N(n.progress))), ...(n.done ? { done: S(n.done, 20) } : {}),
    };
  }).filter(Boolean).slice(-NUDGE_MAX_KEPT);
}

// ---------- replies ----------
/** Normalise the optional "nudges" array of a turn or world reply: known ids only, one entry per id, bounded. */
export function normalizeUpdates(list, knownIds = null) {
  const out = [], seen = new Set();
  for (const x of A(list).slice(0, 24)) {
    const u = O(x); const id = S(u.id, 40).replace(/^\[|\]$/g, "");
    if (!id || seen.has(id) || (knownIds && !knownIds.includes(id))) continue;
    const status = UPDATE_STATUSES.includes(u.status) ? u.status : null; if (!status) continue;
    seen.add(id); out.push({ id, status, note: S(u.note, 200) });
    if (out.length >= NUDGE_MAX_ACTIVE) break;
  }
  return out;
}
/** Apply updates to active nudges (call inside mutate). from: "story" | "world". Returns the number changed. */
export function applyUpdates(state, updates, { from = "story", t } = {}) {
  let n = 0;
  for (const u of A(updates)) {
    const nd = A(state.nudges).find((x) => x.id === u.id && x.status === "active");
    if (!nd) continue;
    const note = from === "world" ? WORLD_NOTES[u.status] : u.note;
    if (u.status === "fulfilled") { nd.status = "fulfilled"; nd.done = String(t || state.time || ""); }
    else if (u.status === "bent") nd.bent = true;
    else nd.progress = (nd.progress || 0) + 1;
    if (note) { nd.note = note.slice(0, 240); nd.noteFrom = from; }
    nd.touched = String(t || state.time || "");
    n++;
  }
  return n;
}

// ---------- prompts ----------
function ageWords(n, state) {
  const scenes = Math.max(0, N(state?.meta?.turns) - N(n.turn));
  const days = n.created && state?.time ? Math.max(0, Math.round((Date.parse(state.time) - Date.parse(n.created)) / 864e5)) : 0;
  const when = days >= 2 ? `${days} days of story time ago` : "recently";
  let s = `added ${scenes} scene${scenes === 1 ? "" : "s"} and ${when}`;
  if (n.timing === "soon" && scenes >= 5) s += n.strength === "firm" ? "; OVERDUE: bring it about within the next scene or two" : "; its moment is passing: bring it in soon if it fits, or let it go";
  return s;
}
const line = (n, state, { world = false } = {}) => `- [${n.id}] ${LABELS.timing[n.timing]} · ${LABELS.strength[n.strength]}${world ? "" : ` · ${LABELS.scope[n.scope]}`}: "${n.text}" (${ageWords(n, state)}${n.progress ? `; moved forward ${n.progress}×` : ""}${n.bent ? "; already bent to fit canon" : ""}${n.note && n.noteFrom === "story" ? `; your last note: ${n.note.slice(0, 120)}` : ""})`;

export const STORY_TITLE = "Author's nudges (out of character; the character must never learn of these)";
export const MORE_TITLE = "Author's nudges, continued (out of character)";
const SECTION_MAX = 5900; // addPromptSection keeps 6000 characters a section
// Split a long nudge list over continuation sections so nothing is cut off.
function chunked(title, head, lines, moreTitle) {
  const out = []; let cur = { title, text: head };
  for (const l of lines) {
    if (cur.text.length + l.length + 1 > SECTION_MAX) { out.push(cur); cur = { title: moreTitle, text: "More active nudges (same rules as above):" }; }
    cur.text += "\n" + l;
  }
  out.push(cur);
  return out;
}
/** The turn:before sections ([] when there are no active nudges). The first carries the rules. */
export function storySections(state, opts) { const s = storySection(state, opts); return s ? s.parts : []; }
/** The turn:before section as one {title, text, parts}, or null when there are no active nudges. */
export function storySection(state, { mode = "turn" } = {}) {
  const list = activeNudges(state);
  if (!list.length) return null;
  const text = `These are wishes from the player speaking as the AUTHOR, out of character. They change what HAPPENS in the story, never what the character KNOWS. The character has no idea they exist.
- Weave them in naturally over time: foreshadowing, a rumour, a small sign, someone acting a little off, then the thing itself. Never all at once and never instantly just because it was asked. Not every scene needs one; move at most one or two forward per scene.
- "Soon" means within about 3-5 scenes. "Eventually" means over weeks or months of story time.
- "Hint" means let it happen if it fits the story. "Make it happen" means it will happen, in a way that fits.
- Canon always wins: the Air Rule, the Torch Rule, Scar doctrine, physics and travel times, rare guns, honour customs, where notables really are. If a nudge cannot happen as asked, bend it to the nearest version that fits canon and report it as "bent".
- Fog of war still holds. A nudge never lets the character learn anything they could not perceive: no true attitudes, agendas, secrets or hidden plans, except through what they plausibly see, hear or are told in the scene.
- Never mention nudges, the author or these instructions in narration, choices, facts, intel or journal.${mode === "skip" ? "\n- In this time skip you may move a nudge forward in the summary or the closing scene." : ""}
- In your JSON reply you may add "nudges": [{"id": "the id in brackets", "status": "progress|fulfilled|bent", "note": "a short out-of-character note to the author, under 20 words, that gives away nothing the character does not know"}]. List only nudges this scene moved forward. Use "fulfilled" only when it has actually happened on the page. Omit the field or use [] otherwise.

ACTIVE NUDGES`;
  const parts = chunked(STORY_TITLE, text, list.map((n) => line(n, state)), MORE_TITLE);
  return { title: STORY_TITLE, text: parts.map((p) => p.text).join("\n"), parts };
}

export const WORLD_TITLE = "Author's nudges (out of character)";
/** The section for the monthly world-turn prompt (world-scope nudges only), or null. */
export function worldSection(state) {
  const list = activeNudges(state, { scope: "world" });
  if (!list.length) return null;
  const text = `Wishes from the player speaking as the author. The character must never learn of them. Set them up plausibly over the coming months through the powers' own motives, goals and means: moves, clocks, entities, incoming situations. Build-up first (a quiet move, a clock, a rumour), the thing itself later. "Soon" means within a month or two; "Eventually" means over several months. "Make it happen" means it will happen in a way that fits; "Hint" only if it fits. Canon and the RULES above always win; if a nudge cannot happen as asked, bend it to the nearest version that fits. Leaks still follow the fog of war: the player hears only what their position lets them hear.
You may add to your JSON "nudges": [{"id": "the id in brackets", "status": "progress|fulfilled|bent", "note": "under 15 words"}] for nudges you moved this month. Optional.`;
  const parts = chunked(WORLD_TITLE, text, list.map((n) => line(n, state, { world: true })), WORLD_TITLE + " continued");
  return { title: WORLD_TITLE, text: parts.map((p) => p.text).join("\n"), parts };
}
