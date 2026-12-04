// Suggested decrees (SPEC §14 "Orders"): contextual one-click order lines. A generator is
// (view, state) => [{id, label, text, weight?}], where view is colonyView(state) (own colony only).
// Later stages register more with ctx.leader.registerDecrees(fn). Pure.
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

export function coreDecrees(v) {
  const out = [];
  const link = Object.fromEntries(v.chain.map((c) => [c.id, c]));
  if (link.power.state !== "ok") out.push({ id: "power", weight: 9, label: "Put every engineer on the power plant", text: "Put every spare engineer on the power plant until it carries full demand again; cut non-essential loads at night." });
  if (link.air.state !== "ok") out.push({ id: "air", weight: 9, label: "Trim the air allowance", text: "Trim the personal air allowance by a tenth and post the reason at every store; my household takes the same cut." });
  if (link.water.state !== "ok") out.push({ id: "water", weight: 8, label: "Send crawlers for more ice", text: "Send the crawlers out for more ice and run the melt plant on double shifts until the water reserve is back above sixty days." });
  if (link.food.state !== "ok") out.push({ id: "food", weight: 6, label: "Expand the greenhouses", text: "Start expanding the greenhouses: one new bay a month, paid from the treasury." });
  if (v.deuterium.quota > 0 && v.deuterium.pct != null && v.deuterium.pct < 100) out.push({ id: "quota", weight: 7, label: "Double refinery shifts for the quota", text: `Double the refinery shifts until we meet ${v.backer}'s quota.` });
  if (v.deuterium.quota > 0 && v.deuterium.pct != null && v.deuterium.pct >= 100) out.push({ id: "surplus", weight: 3, label: "Sell the surplus at Phobos", text: "Sell whatever deuterium we make above the quota on the Phobos market, quietly." });
  if (v.treasury.net < 0 || v.treasury.marks < v.treasury.spending * 2) out.push({ id: "money", weight: 7, label: "Raise store prices", text: "Raise store prices a little to cover the shortfall, except on air and water." });
  if (v.treasury.debt > v.treasury.marks) out.push({ id: "debt", weight: 4, label: "Pay down the debt", text: `Pay ${fmt(Math.min(v.treasury.marks / 4, v.treasury.debt))} marks against the colony's debt this month.` });
  const angry = v.groups.filter((g) => g.mood < 45).sort((a, b) => a.mood - b.mood)[0];
  if (angry) out.push({ id: "group-" + angry.id, weight: 8, label: `Hear the ${angry.label.toLowerCase()}`, text: `Hold an open hearing with the ${angry.label.toLowerCase()} and answer their demand (${angry.demand}) as far as the treasury allows.` });
  if (v.legitimacy.people < 50) out.push({ id: "hearing", weight: 6, label: "Walk the corridors", text: "Walk the corridors and the mess halls every week this month; be seen, listen, promise nothing you can't keep." });
  if (v.legitimacy.backer < 50) out.push({ id: "backer", weight: 6, label: "Write to the backer", text: `Send ${v.backer} a full and humble report, with figures, by the next relay window.` });
  if (v.stability.value < 50) out.push({ id: "watch", weight: 6, label: "Double the gate watch", text: "Double the watch at the gates, the stores and the air plant; no blades drawn without my word." });
  out.push({ id: "survey", weight: 2, label: "Survey for new ice", text: "Send a survey team to map the ice beyond our perimeter and mark it for a claim." });
  out.push({ id: "audit", weight: 2, label: "Audit the store accounts", text: "Have the store and ration accounts audited by someone outside the treasurer's office." });
  out.push({ id: "inspect", weight: 1.5, label: "Inspect the air plant in person", text: "Walk the air plant and the scrubber stacks in person with the life-support chief, and hear the night crew out." });
  out.push({ id: "accounts", weight: 1.2, label: "Post the accounts publicly", text: "Post the month's accounts (stores, air, water and the quota) where everyone can read them." });
  out.push({ id: "feast", weight: 1, label: "Hold a founders' day", text: "Hold a founders' day: extra rations for one shift and a reading of the colony's names." });
  return out;
}

/** 4-6 decrees: the storyteller's fresh suggestions for this month first (written from this month's
 * reports, letters and events), then urgent rule-based ones and those from later stages; the generic
 * fillers only top the list up. Decrees already ordered this month or last month are left out. */
export function suggestDecrees(view, state, generators = [], { have = [], recent = [], haveText = [] } = {}) {
  const all = [];
  const L = (state && state.leader) || {};
  const sug = L.suggested && L.suggested.month === L.month ? L.suggested.items || [] : [];
  sug.forEach((d, i) => { if (d && d.label && d.text) all.push({ id: `story-${L.month}-${i}`, label: d.label, text: d.text, weight: 20 - i, story: true }); });
  for (const g of [coreDecrees, ...generators]) { try { for (const d of g(view, state) || []) if (d && d.id && d.label && d.text) all.push(d); } catch (e) { console.warn("decree generator failed", e); } }
  const seen = new Set(), used = new Set(have), last = new Set(recent);
  const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const texts = new Set(haveText.map(norm));
  const pool = all.filter((d) => !seen.has(d.id) && seen.add(d.id) && !used.has(d.id) && !texts.has(norm(d.text)) && (d.story || !last.has(d.id)))
    .sort((a, b) => (b.weight || 1) - (a.weight || 1));
  const strong = pool.filter((d) => d.story || (d.weight || 1) >= 3);
  const fill = pool.filter((d) => !(d.story || (d.weight || 1) >= 3));
  const picked = strong.slice(0, 6);
  // rotate the generic fillers by month so they change even in quiet months
  const m = Number(String(L.month || "").replace("-", "")) || 0;
  for (let k = 0; picked.length < 4 && k < fill.length; k++) picked.push(fill[(m + k) % fill.length]);
  return picked;
}
