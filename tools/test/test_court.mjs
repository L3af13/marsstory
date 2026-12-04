// Unit tests for the court (Leader mode L2, src/leader/court/rules.js): the record and its sanitising,
// the visible view's fog, actions and their effects by outcome, investigations, hidden drift, plots and
// betrayals, figures the leader can check, duels. Run: node tools/test/test_court.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedWorld } from "../../src/world/seed.js";
import { setCatalog } from "../../src/rules/ships.js";
import { newGame } from "../../src/state/schema.js";
import { makeLeader, ensureColonyEconomy, seatCouncil, councilList, notablePlayer, leaderOptions, sanitizeLeader } from "../../src/leader/state.js";
import { mulberry32 } from "../../src/core/rng.js";
import {
  makeCourt, sanitizeCourt, ensureCourt, visibleCourt, reliabilityLine, actionText, actionProblems, courtPrompt, normalizeCourt, resolveActions, applyCourtReply,
  driftMonth, betrayalText, checkFigures, challenge, decline, household, investigationRoll, allSeats, seat, vacate,
} from "../../src/leader/court/rules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const places = J("data/places.json"), people = J("data/people.json");
const canon = { places, people, digest: J("data/canon.json").digest };
setCatalog(J("data/ships.json"));
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok    " : "  FAIL  ") + m); if (!c) fails++; };
const H = "HIDDEN-CANARY";
let n = 0; const uid = (p) => `${p}-${++n}`;

function game(colony = "Corvane Arcadia", leader = "Julian Corvane") {
  const np = leaderOptions(colony, people).find((x) => x.name === leader);
  const s = newGame(notablePlayer(np, colony, np.title), { time: "2110-03-01T08:00Z" });
  s.mode = "leader";
  s.leader = makeLeader({ colony, title: np.title, time: s.time, notable: leader });
  s.world = seedWorld({ canon, time: s.time, seed: 7 });
  ensureColonyEconomy(s.world.colonies[colony], colony, places.find((p) => p.name === colony));
  seatCouncil(s, { canonPeople: people, rand: mulberry32(3), env: { people, year: 2110 } });
  ensureCourt(s.leader);
  return s;
}
const member = (s, sid) => s.people[s.leader.council[sid]];
const order = (s, a, status = "done") => { const o = { id: uid("o"), text: actionText(a, s), from: "decree" }; a.orderId = o.id; s.leader.orders.push(o); s.leader.court.actions.push(a); return { id: o.id, text: o.text, status, reason: "R" }; };
const act = (x) => ({ id: uid("ca"), status: "pending", month: "2110-03", seat: "", personId: "", name: "", target: "", marks: 0, depth: "", a: null, b: null, ...x });

console.log("== record and fog ==");
{
  const s = game();
  const c = s.leader.court;
  ok(c.v === 1 && Array.isArray(c.actions) && c.hidden && Array.isArray(c.hidden.plots), "ensureCourt makes a court record");
  for (const id of Object.values(s.leader.council)) { const q = s.people[id]; q.trueAttitude = H + "-true"; q.agenda = H + "-agenda"; q.secrets = H + "-secret"; q.personality = H + "-pers"; q.court.loyalty = 13; }
  c.hidden.plots.push({ id: "p1", personId: member(s, "treasury").id, kind: "embezzle", clock: 1, max: 3, power: "", started: "2110-03", exposed: false });
  c.hidden.suborned[member(s, "security").id] = "compact";
  const v = visibleCourt(s);
  const js = JSON.stringify(v);
  ok(!js.includes(H) && !/competence|loyalty|ambition|suborned|plots|embezzle/i.test(js) && !js.includes("compact"), "visibleCourt carries no hidden fields");
  ok(v.seats.filter((x) => !x.vacant).length === 5 && v.seats.some((x) => x.seat === "spymaster" && x.vacant && x.optional), "five seats held; optional spymaster vacant");
  ok(v.seats.find((x) => x.seat === "treasury").tenure === "New this month", "tenure from the leader's start");
  const back = sanitizeCourt(JSON.parse(JSON.stringify(c)));
  ok(back.hidden.plots.length === 1 && back.hidden.suborned[member(s, "security").id] === "compact", "sanitizeCourt keeps the hidden record");
  ok(sanitizeCourt({ actions: [{ id: "x", type: "evil" }], hidden: { plots: [{ kind: "nope", personId: "a" }] } }).actions.length === 0, "sanitizeCourt drops unknown actions and plots");
  const L2 = sanitizeLeader(JSON.parse(JSON.stringify(s.leader)));
  ok(L2.court && L2.court.hidden.plots.length === 1, "the court survives sanitizeLeader (later-stage fields)");
}

console.log("== reliability as the leader sees it ==");
{
  const her = { gender: "Woman" }, him = { gender: "Man" };
  ok(reliabilityLine(null, her).text === "Too early to judge her reports.", "no checks: too early");
  ok(reliabilityLine({ matched: 2, wrong: 0 }, her).text === "Her reports have matched what you saw.", "matched: her reports matched");
  ok(reliabilityLine({ matched: 0, wrong: 2 }, him).text === "Two of his figures were later wrong.", "two wrong: his figures");
  ok(reliabilityLine({ matched: 1, wrong: 1 }, him).tone === "mid", "one wrong: middling");
}

console.log("== actions: text and problems ==");
{
  const s = game();
  const tr = member(s, "treasury");
  ok(actionText(act({ type: "reward", personId: tr.id, name: tr.name, marks: 2000 }), s) === `Court: reward ${tr.name} with 2,000 marks from the treasury.`, "reward order text");
  ok(actionProblems(act({ type: "reward", personId: tr.id, marks: 5000 }), s, { treasury: 1000 })[0].includes("can't cover"), "a reward beyond the treasury is refused");
  ok(actionProblems(act({ type: "appoint", personId: tr.id, seat: "spymaster" }), s, { treasury: 0 }).some((p) => p.includes("already sits")), "a seated member can't be appointed again");
  const sb = game("Bountiful", "Samuel Ashby");
  ok(actionProblems(act({ type: "champion", personId: member(sb, "security").id }), sb, {}).some((p) => /Saints/.test(p)), "Saint leaders keep no champions");
}

console.log("== the hidden prompt and order context ==");
{
  const s = game();
  const tr = member(s, "treasury"); tr.secrets = "skims a little from the store accounts"; tr.court = { competence: 3, loyalty: 30, ambition: 70 };
  const a = act({ type: "investigate", personId: tr.id, name: tr.name, marks: 3000, depth: "thorough" });
  order(s, a);
  const r = courtPrompt(s, s.leader.orders, { rand: () => 0 });
  ok(r.section.includes(`${tr.name} (seat treasury,`) && /muddles figures/.test(r.section) && /shades the truth/.test(r.section), "per-member bias instructions from the hidden numbers");
  ok(r.section.includes('"court"') && r.section.length <= 6000, "the reply format for court changes; section within 6000 chars");
  ok(r.contexts.length === 1 && r.contexts[0].includes(`court action [${a.id}] investigate (order 1)`) && r.contexts[0].includes("skims a little"), "order context carries the hidden facts");
  ok(r.rolls[a.id] === "secret", "the rules pre-roll the finding (secret)");
}

console.log("== resolving court business by outcome ==");
{
  const s = game();
  const L = s.leader, ec = s.world.colonies[L.colony].economy;
  const tr = member(s, "treasury"), sec = member(s, "security"), fa = member(s, "faith");
  const out = [];
  // a known person to appoint as spymaster
  const pid = "n-new"; s.people[pid] = { id: pid, name: "Ilse Marrow", gender: "Woman", status: "alive", ring: "colony", relation: "", knownFacts: [], met: true };
  out.push(order(s, act({ type: "appoint", seat: "spymaster", personId: pid, name: "Ilse Marrow" })));
  out.push(order(s, act({ type: "reward", personId: tr.id, name: tr.name, marks: 2000 })));
  out.push(order(s, act({ type: "oath", personId: sec.id, name: sec.name })));
  out.push(order(s, act({ type: "dismiss", personId: fa.id, name: fa.name })));
  out.push(order(s, act({ type: "marriage", a: { personId: "player", name: s.player.name }, b: { personId: "", name: "Asha Khatri", house: "Khatri-Mansour" } })));
  out.push(order(s, act({ type: "champion", personId: sec.id, name: sec.name })));
  const failed = order(s, act({ type: "reward", personId: sec.id, name: sec.name, marks: 500 }), "failed");
  out.push(failed);
  const ong = order(s, act({ type: "investigate", personId: tr.id, name: tr.name, marks: 1000, depth: "quiet" }), "ongoing");
  out.push(ong);
  const t0 = ec.treasury, loy0 = tr.court.loyalty;
  const carried = [{ id: "o-carried", text: ong.text, from: "carried" }];
  const res = resolveActions(s, out, normalizeCourt({ actions: [{ id: L.court.actions[1].id, result: "He bowed low." }] }, s), { uid, month: "2110-04", today: "2110-04-01", rand: mulberry32(1), carried });
  const c = L.court;
  ok(L.council.spymaster === pid && s.people[pid].court && s.people[pid].ring === "circle" && c.tenure[pid] === "2110-04-01", "appoint: seated with hidden numbers and tenure");
  ok(ec.treasury === t0 - 2000 && res.spent === 2000 && c.rewards[tr.id] === 2000 && tr.court.loyalty > loy0 - 3, "reward: marks paid from the treasury, loyalty up, recorded");
  ok(c.oaths[sec.id] === "2110-04-01" && sec.knownFacts.some((f) => /Swore an oath/.test(f)), "oath recorded and known");
  ok(!L.council.faith && /former council/.test(fa.relation) && fa.court.loyalty < 40, "dismiss: seat vacated, bitterness");
  ok(c.marriages.length === 1 && c.marriages[0].b.house === "Khatri-Mansour", "marriage recorded (for relations, L3)");
  ok(c.champion && c.champion.personId === sec.id, "champion named");
  ok(!c.rewards[sec.id], "a failed order has no effect and costs nothing");
  ok(c.actions.length === 1 && c.actions[0].orderId === "o-carried", "an ongoing action stays pending on the carried order");
  ok(c.done.some((d) => d.line.includes("He bowed low.")), "the storyteller's line is kept in settled business");
  ok(res.journal.length >= 6, "journal lines for the business");
}

console.log("== investigations ==");
{
  const s = game(); const L = s.leader;
  const tr = member(s, "treasury"); tr.secrets = "took a bribe to look away from a smuggler's pad";
  const o = order(s, act({ type: "investigate", personId: tr.id, name: tr.name, marks: 1000, depth: "quiet" }));
  const res = resolveActions(s, [o], normalizeCourt({ actions: [{ id: L.court.actions[0].id, result: "The ledgers spoke.", found: "secret" }] }, s), { uid, month: "2110-04", today: "2110-04-01", rand: mulberry32(2) });
  ok(res.intel.length === 1 && res.intel[0].text.includes("smuggler's pad") && res.intel[0].kind === "person", "a found secret becomes intel");
  ok(tr.knownFacts.some((f) => f.includes("Revealed by investigation") && f.includes("smuggler")) && tr.secretRevealed, "and a known fact about the member");
  ok(L.court.events.some((e) => e.kind === "revelation" && e.brief), "and a court record entry for the briefing");
  // nothing there: the model can't invent a secret
  const s2 = game(); const t2 = member(s2, "treasury"); t2.secrets = "nothing worse than pride";
  const o2 = order(s2, act({ type: "investigate", personId: t2.id, name: t2.name, marks: 1000 }));
  const r2 = resolveActions(s2, [o2], normalizeCourt({ actions: [{ id: s2.leader.court.actions[0].id, found: "secret" }] }, s2), { uid, month: "2110-04", today: "2110-04-01", rand: mulberry32(2) });
  ok(r2.intel.length === 0 && s2.leader.court.events.at(-1).kind === "inquiry", "no secret to find: the inquiry finds nothing");
  // a discrepancy between report and truth
  const s3 = game(); const t3 = member(s3, "treasury"); t3.secrets = "nothing worse than pride";
  s3.leader.truth.push({ month: "2110-03", by: t3.name, about: "treasury", apparent: 0.8, reliability: 0.5, figure: { stat: "treasury marks", reported: 300000, true: 210000 } });
  const roll = investigationRoll(s3, act({ type: "investigate", personId: t3.id, marks: 3000 }), { rand: () => 0 });
  ok(roll.found === "discrepancy" && roll.text.includes("300,000"), "a bent figure is found as a discrepancy");
  const o3 = order(s3, act({ type: "investigate", personId: t3.id, name: t3.name, marks: 3000 }));
  resolveActions(s3, [o3], normalizeCourt({}, s3), { uid, month: "2110-04", today: "2110-04-01", rolls: { [s3.leader.court.actions[0].id]: "discrepancy" } });
  ok(s3.leader.court.perceived[t3.id]?.wrong === 1 && reliabilityLine(s3.leader.court.perceived[t3.id], t3).text.includes("later wrong"), "an exposed discrepancy changes the perceived reliability");
}

console.log("== the model's court reply ==");
{
  const s = game(); const L = s.leader;
  const r = normalizeCourt({ actions: [{ id: "a1", result: "Her loyalty is 12 now." }], members: [{ seat: "security", loyalty: -50, ambition: 4 }, { seat: "nope", loyalty: 5 }], bent: [{ seat: "treasury", about: "the store losses", reported: "none", true: "4,000 marks", omitted: true }], suborned: [{ seat: "liaison", by: "compact" }], betrayals: [{ seat: "faith", kind: "leak", text: "Talk." }] }, s);
  ok(r.actions[0].result === "", "a line naming a hidden number is dropped");
  ok(r.members.length === 1 && r.members[0].loyalty === -10, "member changes clamped to ±10, unknown seats dropped");
  const sec = member(s, "security"), l0 = sec.court.loyalty;
  applyCourtReply(s, r, { month: "2110-04" });
  ok(sec.court.loyalty === Math.max(0, l0 - 10), "member changes applied");
  ok(L.court.hidden.suborned[member(s, "liaison").id] === "compact", "subornation recorded (hidden)");
  ok(L.truth.some((t) => t.bent && t.bent.omitted && t.about === "the store losses"), "bent reports recorded in truth for investigations");
}

console.log("== hidden drift, plots and betrayals ==");
{
  const s = game(); const L = s.leader;
  L.legitimacy = { people: 30, backer: 30 };
  const sec = member(s, "security"); sec.court = { competence: 6, loyalty: 30, ambition: 80 }; sec.secrets = "nothing worse than pride";
  for (const sid of ["lifeSupport", "treasury", "liaison", "faith"]) member(s, sid).court = { competence: 6, loyalty: 90, ambition: 10 };
  let started = null, betrayed = null, m = "2110-04";
  const rand = mulberry32(11);
  for (let i = 0; i < 18 && !betrayed; i++) {
    const r = driftMonth(s, { rand, month: m });
    if (!started && L.court.hidden.plots.length) started = { ...L.court.hidden.plots[0] };
    betrayed = r.betrayals.find((b) => b.personId === sec.id) || null;
    m = m.slice(0, 5) + String(+m.slice(5) + 1).padStart(2, "0"); if (+m.slice(5) > 12) m = `${+m.slice(0, 4) + 1}-01`;
  }
  ok(started && ["conspire", "leak", "defect"].includes(started.kind), `a disloyal, ambitious member starts a plot (${started && started.kind})`);
  ok(!!betrayed, `the plot ripens into a betrayal (${betrayed && betrayed.kind})`);
  ok(member(s, "lifeSupport").court.loyalty >= 70 && !L.court.hidden.plots.some((p) => p.personId === member(s, "lifeSupport").id), "loyal members don't plot");
  const v = betrayalText({ kind: "conspire", name: sec.name }, {});
  ok(v.title.includes("challenges you"), "a conspiracy surfaces as a challenge");
  // a won-back member drops the plot
  const s2 = game(); const q = member(s2, "treasury"); q.court = { competence: 5, loyalty: 80, ambition: 60 };
  s2.leader.court.hidden.plots.push({ id: "px", personId: q.id, kind: "embezzle", clock: 2, max: 3, power: "", started: "2110-03", exposed: false });
  driftMonth(s2, { rand: () => 0.5, month: "2110-04" });
  ok(!s2.leader.court.hidden.plots.length, "a member won back abandons the plot");
  // embezzlement takes marks and leaves a truth record
  const s3 = game(); const t = member(s3, "treasury"); t.court = { competence: 5, loyalty: 20, ambition: 70 };
  const ec = s3.world.colonies[s3.leader.colony].economy; const t0 = ec.treasury;
  s3.leader.court.hidden.plots.push({ id: "pe", personId: t.id, kind: "embezzle", clock: 2, max: 3, power: "", started: "2110-03", exposed: false });
  const r3 = driftMonth(s3, { rand: () => 0.9, month: "2110-04" });
  const emb = r3.betrayals.find((b) => b.kind === "embezzle");
  ok(emb && ec.treasury < t0 && ec.treasury === t0 - emb.amount, "embezzlement takes marks from the treasury");
  ok(s3.leader.truth.some((x) => x.by === t.name && x.figure && x.figure.true < x.figure.reported), "and leaves a bent treasury figure for investigators");
  // an oath sworn this month holds the clock
  const s4 = game(); const q4 = member(s4, "liaison"); q4.court = { competence: 5, loyalty: 20, ambition: 70 };
  s4.leader.court.hidden.plots.push({ id: "po", personId: q4.id, kind: "conspire", clock: 3, max: 4, power: "", started: "2110-03", exposed: false });
  s4.leader.court.oaths[q4.id] = "2110-04-01";
  const r4 = driftMonth(s4, { rand: () => 0.9, month: "2110-04" });
  ok(!r4.betrayals.length && s4.leader.court.hidden.plots[0].clock === 3, "a fresh oath holds a plot for the month");
  // defection vacates the seat
  const s5 = game(); const q5 = member(s5, "liaison"); q5.court = { competence: 5, loyalty: 10, ambition: 70 };
  s5.leader.court.hidden.plots.push({ id: "pd", personId: q5.id, kind: "defect", clock: 2, max: 3, power: "compact", started: "2110-03", exposed: false });
  const r5 = driftMonth(s5, { rand: () => 0.9, month: "2110-04" });
  ok(r5.betrayals.some((b) => b.kind === "defect") && !s5.leader.council.liaison && q5.relation === "fled your council", "a defector leaves the seat empty");
  // determinism
  const a1 = game(), a2 = game();
  for (const g of [a1, a2]) { g.leader.legitimacy = { people: 25, backer: 25 }; for (const id of Object.values(g.leader.council)) g.people[id].court = { competence: 5, loyalty: 30, ambition: 75 }; }
  const d1 = driftMonth(a1, { rand: mulberry32(5), month: "2110-04" }), d2 = driftMonth(a2, { rand: mulberry32(5), month: "2110-04" });
  ok(JSON.stringify(d1.notes.map((x) => x.replace(/[\w-]+$/, ""))) === JSON.stringify(d2.notes.map((x) => x.replace(/[\w-]+$/, ""))), "drift is deterministic for a seed");
}

console.log("== figures the leader can check against the dashboard ==");
{
  const s = game(); const L = s.leader; const col = s.world.colonies[L.colony];
  const tr = member(s, "treasury"), ls = member(s, "lifeSupport");
  L.truth.push({ month: "2110-04", by: tr.name, about: "treasury", apparent: 0.8, reliability: 0.8, figure: { stat: "treasury marks", reported: 1, true: null } });
  L.truth.push({ month: "2110-04", by: ls.name, about: "air", apparent: 0.8, reliability: 0.8, figure: { stat: "air reserve days", reported: col.stats.airReserveDays, true: null } });
  L.truth.push({ month: "2110-04", by: ls.name, about: "Phlegra", apparent: 0.8, reliability: 0.8, figure: { stat: "Qilian crews", reported: 40, true: null } });
  const r = checkFigures(s, "2110-04");
  ok(r.length === 2 && r.find((x) => x.name === tr.name).wrong && !r.find((x) => x.name === ls.name).wrong, "own-colony figures compared; others ignored");
  ok(L.court.perceived[tr.id].wrong === 1 && L.court.perceived[ls.id].matched === 1, "perceived reliability updated");
  ok(checkFigures(s, "2110-04").length === 0, "each figure checked once");
}

console.log("== duels ==");
{
  const s = game(); const L = s.leader; const sec = member(s, "security");
  const d = challenge(s, { by: sec.name, byId: sec.id, against: s.player.name, toward: "leader", terms: { to: "death", stakes: "the leadership", champions: true } }, { uid, month: "2110-04", today: "2110-04-01" });
  const sc = L.scenes.find((x) => x.id === d.sceneId);
  ok(d.status === "pending" && sc && sc.kind === "duel" && sc.status === "offered" && sc.setup.includes("to death"), "a challenge becomes an offered duel scene with terms");
  const p0 = L.legitimacy.people;
  decline(s, d.id, { uid, month: "2110-04", today: "2110-04-01" });
  ok(d.status === "declined" && L.legitimacy.people === p0 - 4 && sc.status === "set aside", "refusing costs legitimacy");
  const sb = game("Bountiful", "Samuel Ashby"); const q = member(sb, "security");
  const d2 = challenge(sb, { by: q.name, byId: q.id, against: sb.player.name, toward: "leader", terms: {} }, { uid, month: "2110-04", today: "2110-04-01" });
  ok(d2.status === "declined" && !d2.sceneId && /Saint/.test(sb.leader.court.events.at(-1).text), "Saints decline duels (no scene, no cost)");
}

console.log("== household and seats ==");
{
  const s = game("Corvane Arcadia", "Julian Corvane");
  ok(household(s).length === 0, "a notable without family seats has no household at court");
  const kid = "n-kid"; s.people[kid] = { id: kid, name: "Tam Corvane", relation: "son", status: "alive", age: 12 };
  ok(household(s).some((x) => x.name === "Tam Corvane" && x.rel === "Son"), "kin by relation join the household");
  ok(allSeats(s.leader).map((x) => x.id).join(",") === "lifeSupport,security,treasury,liaison,faith,spymaster,undercurrent", "seats: five standing, two optional");
  const ls = member(s, "lifeSupport");
  seat(s, "spymaster", ls.id, { today: "2110-04-01" });
  ok(s.leader.council.spymaster === ls.id && !s.leader.council.lifeSupport, "moving a member to another seat vacates the old one");
  const v = visibleCourt(s);
  ok(v.seats.find((x) => x.seat === "lifeSupport").vacant && councilList(s).some((c) => c.seat === "spymaster" && c.title === "Spymaster"), "the optional seat is titled in the council list");
  vacate(s, "spymaster");
  ok(!s.leader.council.spymaster, "vacate");
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
