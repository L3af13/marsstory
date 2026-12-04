// Leader mode, stage L4: ONE CONTINUOUS LIFE (SPEC §14). Installer for the PHASES list in main.js (after
// installLeader, before installAuthor).
// - RISE: a person-mode turn may return "office" (prompt section via turn:before). A plausible claim (rules.js
//   risePlausible) moves the player into leader mode (transitions.js applyRise) and opens the transition screen;
//   "Take up the office" makes the first briefing call.
// - FALL: leader:resolve:after counts crisis months (removalCheck) and reads the storyteller's optional "removal";
//   a removal is stored in state.leader.removal (survives a reload), warned about on the Briefing, and played out
//   from the transition screen: ONE bridging call (prompts.js fallPrompt), then applyFall: private citizen, the
//   office archived, a new NPC leader installed in world.offices and the power's leaders.
// - DEATH IN OFFICE: Phase 4's bridging call gets a section saying whether the TITLE passes (titleDecision) and,
//   if not, who takes the office; on succession:done the title passes (leader mode continues, the funeral is a
//   scene) or the heir carries only the name (person mode).
// Hooks emitted: leader:rose {office, state}, leader:fell {office, removal, holder, state},
//   leader:title {passed, heir, holder, decision, state}.
import { StoryError } from "../../story/sampler.js";
import { mulberry32 } from "../../core/rng.js";
import { monthsCrossed } from "../../core/dates.js";
import { hashStr } from "../../world/seed.js";
import { kinClass } from "../../life/rules.js";
import { knownSettlement } from "../../story/check.js";
import * as rules from "./rules.js";
import { normalizeOffice, risePlausible, removalCheck, storyRemoval, removalAuthor, chooseSuccessor, titleDecision, REMOVAL_HOWS } from "./rules.js";
import { applyRise, applyFall, applyTitlePassed, applyTitleLost, materializeSuccessor } from "./transitions.js";
import { officeSection, removalSection, titleSection, fallPrompt, fallProblems, normalizeFall } from "./prompts.js";
import { createTransitionScreen } from "./screens.js";
import { L4_CSS } from "./styles.js";

const S = (v, n = 300) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
const O = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

export function installLeaderLife(ctx) {
  const style = document.createElement("style");
  style.textContent = L4_CSS;
  document.head.appendChild(style);

  const isLeader = () => ctx.state?.mode === "leader" && !!ctx.state?.leader;
  const extraSeats = () => (ctx.leader?.extraSeats ? ctx.leader.extraSeats() : []);
  const randFor = (tag) => mulberry32(hashStr(`${ctx.state?.id}:${ctx.state?.time}:${tag}`));
  const canonPeople = () => ctx.canon.people || [];
  const screen = createTransitionScreen(ctx, { fall: () => fall(), firstBriefing: () => (ctx.leader?.firstBriefing ? ctx.leader.firstBriefing() : null) });
  const later = (fn) => setTimeout(fn, 0); // never hold an engine turn or the month open

  // ---------------- RISE (person -> leader) ----------------
  ctx.hooks.on("turn:before", (p) => {
    const s = p.state || ctx.state;
    if (!s || s.mode === "leader" || !["turn", "skip"].includes(p.kind)) return;
    const sec = officeSection(s); if (sec) p.addPromptSection("Office (optional reply field)", sec);
  });
  ctx.hooks.on("turn:after", async ({ kind, reply } = {}) => {
    const s = ctx.state;
    if (!s || s.mode === "leader" || !["turn", "skip"].includes(kind) || !reply?.office) return;
    const office = normalizeOffice(reply.office);
    const judge = risePlausible(s, office, reply);
    if (!judge.ok) { console.info("office claim not taken:", judge.why); return; }
    await rise(office);
  });
  async function rise(office) {
    let res;
    ctx.mutate((st) => { res = applyRise(st, office, { canonPeople: canonPeople(), places: ctx.canon.places || [], rand: randFor("rise"), extraSeats: extraSeats() }); });
    await ctx.hooks.emit("leader:rose", { office, state: ctx.state });
    await ctx.game.autosave();
    later(() => screen.open({ kind: "rise", office, previous: res.previous, seated: res.seated }));
    return res;
  }

  // ---------------- FALL (leader -> private citizen) ----------------
  ctx.hooks.on("leader:resolve:before", ({ addPromptSection }) => { if (isLeader()) addPromptSection("How this office ends", removalSection(ctx.state)); });
  ctx.hooks.on("leader:resolve:after", ({ key, result }) => {
    if (!isLeader()) return;
    const s = ctx.state, L = s.leader;
    if (L.removal) return;
    const stability = N(s.world.colonies?.[L.colony]?.stats?.stability, 50);
    const chk = removalCheck(L, { stability, rand: randFor("removal") });
    const told = storyRemoval(result?.removal, L);
    const removal = told || chk.removal;
    ctx.mutate((st) => {
      st.leader.crisis = chk.crisis;
      st.leader.warning = chk.warning;
      if (removal) st.leader.removal = plan(st, removal, key);
    });
  });
  // the removal's author and the successor are decided by the rules before the bridging call
  function plan(st, removal, month) {
    const by = removal.by || removalAuthor(st, removal.how);
    const succ = materializeSuccessor(st, chooseSuccessor(st, { by }), { canonPeople: canonPeople(), colony: st.leader.colony });
    return { how: removal.how, side: removal.side, why: S(removal.why, 240), by: S(by, 80), month, source: removal.source || "rules", successor: succ };
  }
  ctx.hooks.on("leader:briefing", ({ addSection }) => {
    const L = ctx.state?.leader; if (!isLeader()) return;
    if (L.removal) addSection({ title: "Removed from office", by: "", text: L.removal.why });
    else if (L.warning) addSection({ title: "Your hold on office", by: "", text: L.warning });
  });
  ctx.hooks.on("leader:month", () => { if (isLeader() && ctx.state.leader.removal) later(() => screen.open({ kind: "fall" })); });

  async function fall() {
    const s = ctx.state; if (!isLeader() || !s.leader.removal) return;
    const removal = s.leader.removal;
    let out = null;
    if (ctx.sample.available) {
      const sections = [];
      const add = (title, text) => { if (title && text) sections.push({ title: String(title).slice(0, 80), text: String(text).slice(0, 6000) }); };
      const prev = ctx.addPromptSection; ctx.addPromptSection = add;
      try { await ctx.hooks.emit("turn:before", { kind: "fall", action: "", state: ctx.state, addPromptSection: add }); } finally { ctx.addPromptSection = prev; }
      ({ out } = await ctx.sample.jsonChecked(fallPrompt({ state: ctx.state, canon: ctx.canon, removal, sections }), { modelTier: s.settings?.tier || "default", label: "The office is lost" }, fallProblems));
      if (!out || typeof out.narration !== "string" || !out.narration.trim()) throw new StoryError("malformed", "The storyteller's reply came back garbled. Try again.");
    }
    const r = out ? normalizeFall(out) : null;
    let res;
    ctx.mutate((st) => { res = applyFall(st, { removal, reply: r, canonPeople: canonPeople(), knownPlace: (n) => knownSettlement(n) || (ctx.canon.places || []).some((p) => p.name === n) }); });
    if (res.from !== res.to) await ctx.hooks.emit("time:advanced", { from: res.from, to: res.to, months: monthsCrossed(res.from, res.to), reason: "fall" });
    const t = { narration: ctx.state.scene.text, elapsed: { days: r?.elapsedDays || 3 }, location: ctx.state.player.location, present: [], choices: ctx.state.scene.choices.map((c) => c.label), statChanges: {}, skillChanges: {}, people: [], facts: [], intel: [], journal: "", nudges: [], death: null };
    await ctx.hooks.emit("turn:after", { kind: "fall", action: "", reply: t, state: ctx.state });
    await ctx.hooks.emit("leader:fell", { office: res.office, removal, holder: res.holder, state: ctx.state });
    await ctx.game.autosave();
    return res;
  }

  // ---------------- DEATH IN OFFICE: the title ----------------
  let pendingTitle = null; // {heirName, decision, successor} between the bridging call's prompt and succession:done
  function decide(s, person) {
    const cand = { person, klass: kinClass(person, s.player) || "bonded" };
    const decision = titleDecision(s, cand);
    const successor = decision.passes ? null : materializeSuccessor(s, chooseSuccessor(s, { exclude: [person.name] }), { canonPeople: canonPeople(), colony: s.leader.colony });
    return { heirName: person.name, decision, successor };
  }
  ctx.hooks.on("turn:before", (p) => {
    if (p.kind !== "succession" || !isLeader()) return;
    const s = ctx.state;
    const person = Object.values(s.people).find((q) => q.name === p.heir && (!q.status || q.status === "alive"));
    if (!person) { pendingTitle = null; return; }
    pendingTitle = decide(s, person);
    p.addPromptSection("The office (leader mode)", titleSection(s, pendingTitle));
  });
  ctx.hooks.on("succession:done", async ({ from: dead, to: heir }) => {
    if (!isLeader()) return;
    // the storyteller was offline (no turn:before): decide now, from the state as it stands
    const pt = pendingTitle && pendingTitle.heirName === heir.name ? pendingTitle : { heirName: heir.name, ...decideAfter(heir) };
    pendingTitle = null;
    const died = dead.lineage?.died || ctx.state.meta?.lineage?.at(-1)?.to || ctx.state.time;
    let holder = "";
    const colony = ctx.state.leader.colony, title = ctx.state.leader.title;
    ctx.mutate((st) => {
      if (pt.decision.passes) applyTitlePassed(st, { dead, decision: pt.decision, canonPeople: canonPeople(), rand: randFor("title"), extraSeats: extraSeats(), died });
      else holder = applyTitleLost(st, { dead, decision: pt.decision, successor: pt.successor, canonPeople: canonPeople(), died }).holder;
    });
    await ctx.hooks.emit("leader:title", { passed: pt.decision.passes, heir: ctx.state.player.name, holder: holder || ctx.state.player.name, decision: pt.decision, state: ctx.state });
    await ctx.game.autosave();
    later(() => screen.open({ kind: pt.decision.passes ? "title" : "name", dead: dead.name, heir: heir.name, colony, title, holder, successorTitle: pt.successor?.title || "", reason: pt.decision.reason }));
  });
  // After Phase 4 replaced the player: judge the title with the dead leader's legitimacy (still in state.leader).
  function decideAfter(heir) {
    const s = ctx.state;
    const klass = /child|son|daughter|heir/i.test(heir.lineage?.predecessor?.relation || "") ? "child" : heir.background?.text && /sworn|apprentice|oath/i.test(heir.background.text) ? "bonded" : "kin";
    const decision = titleDecision({ ...s, player: { ...s.player, name: heir.lineage?.predecessor?.name || "" } }, { person: heir, klass });
    const successor = decision.passes ? null : materializeSuccessor(s, chooseSuccessor(s, { exclude: [heir.name, heir.lineage?.predecessor?.name] }), { canonPeople: canonPeople(), colony: s.leader.colony });
    return { decision, successor };
  }

  // ---------------- loading ----------------
  ctx.hooks.on("save:loaded", () => {
    screen.close();
    if (!isLeader()) return;
    ctx.mutate((st) => sanitizeL4(st.leader));
    if (ctx.state.leader.removal) later(() => screen.open({ kind: "fall" }));
  });
  ctx.hooks.on("game:started", () => screen.close());

  // ---------------- API (tests, later stages) ----------------
  ctx.leaderLife = {
    rules,
    screen,
    rise: (office) => rise(normalizeOffice(office)),
    fall,
    /** Force a removal (tests, an author's tool later). */
    remove: (how = "recall", why = "") => { if (!isLeader() || !REMOVAL_HOWS.includes(how)) return null; ctx.mutate((st) => { st.leader.removal = plan(st, { how, side: how === "recall" ? "backer" : "people", why: why || `You were ${rules.END_WORD[how]}.`, source: "forced" }, st.leader.month); }); later(() => screen.open({ kind: "fall" })); return ctx.state.leader.removal; },
    /** The death screen's note on the office for a heir candidate (Phase 4 confirm view). */
    titleNote: (cand) => (isLeader() && cand?.person ? decide(ctx.state, cand.person) : null),
  };
}

// state.leader fields this stage adds (sanitizeLeader keeps unknown fields raw): clean them after a load.
export function sanitizeL4(L) {
  if (!L) return L;
  const c = O(L.crisis); L.crisis = { people: Math.max(0, Math.round(N(c.people))), backer: Math.max(0, Math.round(N(c.backer))) };
  L.warning = S(L.warning, 300);
  if (L.rise) { const r = O(L.rise); L.rise = { how: S(r.how, 30), event: S(r.event, 300), from: S(r.from, 80), month: S(r.month, 7) }; }
  if (L.removal) {
    const r = O(L.removal), sc = O(r.successor);
    if (!REMOVAL_HOWS.includes(r.how) || !S(sc.name, 80)) L.removal = null;
    else L.removal = { how: r.how, side: r.side === "backer" ? "backer" : "people", why: S(r.why, 240), by: S(r.by, 80), month: S(r.month, 7), source: S(r.source, 20),
      successor: { name: S(sc.name, 80), title: S(sc.title, 120), canon: !!sc.canon, how: S(sc.how, 80), ...(S(sc.personId, 40) ? { personId: S(sc.personId, 40) } : {}), ...(sc.forged && typeof sc.forged === "object" ? { forged: { ...sc.forged, name: S(sc.name, 80) } } : {}) } };
  }
  return L;
}
