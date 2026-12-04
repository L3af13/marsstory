// Mock window.claude.use for Playwright tests: fake sample, persistent in-memory db, user, downloads.
(() => {
  window.__RED_DUST_TEST__ = true;
  window.__prompts = [];
  window.__downloads = [];
  const words = (n, seed) => Array.from({ length: n }, (_, i) => ["dust", "the", "scrubbers", "hum", "cold", "light", "through", "frost", "on", "the", "glass", "and", "your", "breath", "fogs", "while", "the", "crawler", "groans"][(i + seed) % 19]).join(" ");
  const para = (seed) => words(45, seed).replace(/^./, (c) => c.toUpperCase()) + ".";
  const text = (o) => (typeof o === "string" ? o : o.map((t) => t.content).join("\n\n"));
  let turnNo = 0;
  function reply(input) {
    const p = text(input);
    window.__prompts.push(p);
    // ---- L4 (leader mode: rise, fall, the title at death) ----
    if (p.includes("THE FALL FROM OFFICE")) return l4Fall(p);
    if (p.includes("YOU RESOLVE ONE MONTH OF A MARS LEADER GAME") && (window.__l4Legit || window.__l4Removal)) { const o = leaderResolve(p); if (window.__l4Legit) o.legitimacy = window.__l4Legit; if (window.__l4Removal) o.removal = window.__l4Removal; return o; }
    if (/THE PLAYER'S ACTION\n[^\n]*TAKEOFFICE/.test(p)) { const o = reply(p.replace("TAKEOFFICE", "take-office")); window.__prompts.pop(); return l4Office(p, o); }
    // ---- end L4 ----
        if (p.includes("YOU RESOLVE ONE MONTH OF A MARS LEADER GAME")) return vehiclesResolve(p, courtMock(p, realmResolve(p, leaderResolve(p)))); // vehiclesResolve: the vehicles block below // L2: courtMock adds the court field // leader mode: the combined monthly call
    if (p.includes("YOU WRITE THE FIRST COUNCIL BRIEFING OF A MARS LEADER GAME")) return leaderBriefing(p); // leader mode: the first briefing
    if (p.includes("YOU ARE THE WORLD ENGINE")) return realmWorld(p, worldReply(p)); // Phase 2 (+ L3 realm block)
    if (p.includes("YOU ANSWER OUT-OF-CHARACTER QUESTIONS")) return askReply(p); // the Ask panel
    if (p.includes("You keep the memory")) return { summary: "Earlier, the colonist worked shifts, argued with the boss and kept a secret.", mergedFacts: [] };
    if (p.includes("This is the opening of the story")) {
      const m = /THE PLAYER'S CIRCLE[^\n]*\n(\[[\s\S]*?\n\])/.exec(p);
      const sk = m ? JSON.parse(m[1]) : [];
      return {
        player: { appearance: "Lean, wind-burned, a scar on the chin.", personality: "Quiet, watchful.", history: "Came over on a Frontier Lines convoy and has been paying it off since." },
        people: sk.map((s, i) => ({ key: s.key, name: s.name, personality: "Steady.", appearance: "Patched coveralls.", note: `${s.name} works the same shift as you.`, apparentAttitude: ["warm", "wary", "neutral", "hostile"][i % 4], trueAttitude: "HIDDEN-TRUE-" + i, agenda: "HIDDEN-AGENDA-" + i, secret: "HIDDEN-SECRET-" + i })),
        opening: { narration: para(1) + "\n\n" + para(5) + "\n\n" + para(9), time: "06:40", location: "Corvane Arcadia, crawler yard", present: sk.slice(0, 3).map((s) => s.name), choices: ["Report to the boss", "Check the seals on the hauler", "Ask around about last night", "Keep your head down"], facts: ["The shift starts at 07:00."], intel: [{ about: "Corvane Arcadia", text: "Rumour says the refinery quotas are going up.", source: "rumour", reliability: 0.4, where: "Corvane Arcadia" }], journal: "First day of the new contract." },
      };
    }
    // ---- Phase 4: the forge (people), the bridging scene after a death ----
    if (p.includes("SKELETONS (fixed by the rules")) {
      const m = /SKELETONS[^\n]*\n(\[[\s\S]*?\n\])/.exec(p);
      const sk = m ? JSON.parse(m[1]) : [];
      const first = ((/EXISTING PEOPLE[^\n]*\n([^\n]+?) \(/.exec(p) || [])[1]) || (sk[0] && sk[0].name);
      const inject = p.includes("THE PLAYER'S IDEA: INJECT");
      window.__forgeCalls = (window.__forgeCalls || 0) + 1;
      return sk.map((x, i) => ({ key: x.key, personality: `Forged personality ${i}.`, appearance: "Dust in the creases of a patched suit.",
        backstory: (inject ? "<img src=x onerror=window.__f=1> " : "") + `Came up through the ${x.location} yards (call ${window.__forgeCalls}).`, family_history: "A family of fitters.",
        reputation: `Known as steady around ${x.location}.`, allegiances: { public: x.faction, hidden: "" }, goal: "FORGED-GOAL " + i, secret: "FORGED-SECRET " + i,
        hooks: [{ person: x.tie ? x.tie.person : first, tie: x.tie ? x.tie.as : "knows of them" }] }));
    }
    if (p.includes("THE BRIDGING SCENE")) {
      const sec = (p.split("THE CIRCLE AND PEOPLE IN THE SCENE")[1] || "").split(/\n\n(?:OTHER PEOPLE|ESTABLISHED FACTS)/)[0];
      const names = [...sec.matchAll(/^- (?:\[present\] )?([^;\n]+);[^\n]*$/gm)].filter((m) => !m[0].includes("DEAD")).map((m) => m[1].trim());
      const heir = (/^Name: (.+)$/m.exec(p.split("THE HEIR, NOW THE PLAYER CHARACTER")[1] || "") || [])[1] || "the heir";
      window.__bridging = (window.__bridging || 0) + 1;
      return { narration: `BRIDGING SCENE for ${heir}. ` + para(3) + "\n\n" + para(8), elapsed: { days: 6 }, location: "Corvane Arcadia, the chapel ring", present: names.slice(0, 2),
        choices: ["Read the ledger", "Find the foreman", "Visit the grave niche"],
        heir: { appearance: "Tall and pale, with the dead's eyes.", personality: "Guarded.", history: "Grew up in the yards.", complication: "The company wants the debt paid by spring." },
        possessions: ["a worn short sword", "a bunk in the crawler barracks"], grudges: names.length ? [{ name: names[0], why: "blames the family for the accident" }] : [],
        people: names.map((n, i) => ({ name: n, relation: i === 0 ? "rival of the family" : "family friend", apparentAttitude: i === 0 ? "hostile" : "warm", trueAttitude: "HIDDEN-TRUE-B", agenda: "HIDDEN-AGENDA-B", secret: "HIDDEN-SECRET-B", note: `${n} came to the funeral.` })),
        facts: ["The funeral was held in the chapel ring."], journal: `Buried the dead; ${heir} carries on.` };
    }
    turnNo++;
    const skip = p.includes("TIME SKIP");
    // Author's nudges: tests set window.__nudgePlan = [{match, status, note}]; each entry reports on the
    // active nudge (listed as "- [id] ...: "text"") whose text contains `match`, then is used up.
    const listed = [...p.matchAll(/^- \[([\w-]+)\] [^\n]*?: "([^\n]*)" \(added/gm)].map((m) => ({ id: m[1], text: m[2] }));
    const nudges = [];
    window.__nudgePlan = (window.__nudgePlan || []).filter((e) => { const n = listed.find((x) => x.text.includes(e.match)); if (!n) return true; nudges.push({ id: n.id, status: e.status, note: e.note || "" }); return false; });
    const act = (/THE PLAYER'S ACTION\n([^\n]*)/.exec(p) || [])[1] || "";
    const present = [...p.matchAll(/^- \[present\] ([^;]+);/gm)].map((m) => m[1]).slice(0, 2);
    const inject = act.includes("INJECT");
    const nar = (inject ? "You say it plainly: <img src=x onerror=window.__x=1> and <script>window.__y=1<\/script>. " : "") + para(turnNo) + "\n\n" + para(turnNo + 3) + (skip ? "\n\n" + para(turnNo + 7) : "");
    const leaderLoc = p.includes("LEADER MODE: THE PLAYER CHARACTER LEADS A COLONY") ? ((/Location: ([^\n]+?)\.\n/.exec(p) || [])[1] || null) : null;
    return personVehicle(p, {
      narration: nar, elapsed: skip ? { days: 30 } : { hours: 2 }, location: leaderLoc || "Corvane Arcadia, crawler yard", present,
      choices: inject ? ["<b>Bold</b> move", "Run", "Wait"] : [`Follow up on turn ${turnNo}`, "Head to the mess", "Talk to the crew", "Rest"],
      statChanges: { marks: 12, wellbeing: -3, standing: 99 }, skillChanges: turnNo === 2 ? { Martial: 3 } : {},
      people: [{ name: "Rosa Quintero " + turnNo, new: true, role: "Refinery clerk", faction: "House Corvane", relation: "acquaintance", apparentAttitude: "curious", trueAttitude: "HIDDEN-TRUE-NEW", agenda: "HIDDEN-AGENDA-NEW", secret: "HIDDEN-SECRET-NEW", note: "Keeps the ration ledgers." + (inject ? " <img src=x onerror=window.__z=1>" : "") }],
      facts: [`Fact from turn ${turnNo}.`],
      intel: [{ about: "Bastion station", text: `Convoy escorts doubled (turn ${turnNo}).`, source: "told", reliability: 0.7, where: "Bastion station" }],
      ...(nudges.length ? { nudges } : {}),
      journal: `Turn ${turnNo}: ${act.slice(0, 40)}`, death: act.includes("DIE") ? { cause: "crushed when the crawler's lift arm failed" } : null,
    });
  }
  // ---- Ask: answers built only from the prompt; INJECT puts markup in, UNKNOWN says the character doesn't know ----
  function askReply(p) {
    const q = (p.split("THE PLAYER'S QUESTION\n")[1] || "").trim();
    window.__askCalls = (window.__askCalls || 0) + 1;
    if (q.includes("UNKNOWN")) return { answer: "You don't know that. Nobody has told you and you haven't seen it.", sources: [], unknown: true, howToFindOut: "Ask your shift boss, or check the colony feed." };
    const inject = q.includes("INJECT");
    return { answer: (inject ? "<img src=x onerror=window.__ask=1> " : "") + `From what you've seen: the crawler yard runs on two shifts (answer ${window.__askCalls}).`, sources: ["you saw it", inject ? "<b>station news</b>, 3 days old" : "station news, 3 days old"], unknown: false, howToFindOut: "" };
  }
  // ---- Leader mode: the first briefing and the combined monthly call (schema-valid, with canaries) ----
  const seatsOf = (p) => [...(p.split("THE COUNCIL (")[1] || "").matchAll(/^- \[([\w-]+)\] ([^,\n]+),/gm)].map((m) => ({ seat: m[1], name: m[2].trim() }));
  const colonyOf = (p) => ((/THE PLAYER'S COLONY: ([^(\n]+?) \(/.exec(p) || [])[1] || "Corvane Arcadia").trim();
  const powerOf = (p) => (/the player's own power, id "([\w-]+)"/.exec(p) || [])[1] || "";
  function leaderBriefing(p) {
    window.__leaderBriefings = (window.__leaderBriefings || 0) + 1;
    const seats = seatsOf(p);
    return {
      chronicle: "OPENING-CHRONICLE: you take up the month with the corridors watching you.",
      reports: seats.map((x, i) => ({ seat: x.seat, text: `OPENING-REPORT ${x.seat}: all is in order, ${x.name} says, more or less.`, items: i === 1 ? [{ about: "Phlegra Montes", kind: "incident", text: "Corvane and Qilian crews are squaring up on the glacier line.", where: "Phlegra Montes" }] : [] })),
      letters: [{ from: "The backer", text: "OPENING-LETTER: keep the fuel flowing.", earth: true }],
      envoys: [], seeds: ["HIDDEN-SEED-OPENING the treasurer is frightened"], scenes: [],
      decrees: [{ label: "Meet the yard crews", text: "DECREE-OPENING: meet the yard crews at shift change." }, { label: "Check the scrubber stacks", text: "DECREE-OPENING: have the scrubber stacks checked tonight." }],
    };
  }
  function leaderResolve(p) {
    window.__leaderCalls = (window.__leaderCalls || 0) + 1;
    const M = (/RESOLVE MONTH: (\d{4}-\d{2})/.exec(p) || [])[1] || "?";
    const col = colonyOf(p), own = powerOf(p);
    const orders = [...(p.split("THE LEADER'S ORDERS THIS MONTH")[1] || "").split("\nReturn ONLY")[0].matchAll(/^(\d+)\. ([^\n]+)$/gm)].map((m) => ({ n: +m[1], text: m[2] }));
    const inject = orders.some((o) => o.text.includes("INJECT"));
    const seats = seatsOf(p);
    const groups = [...(/Interest groups \(id[^:]*: ([^\n]+)/.exec(p) || [])[1]?.matchAll(/(?:^|; )([\w-]+): /g) || []].map((m) => m[1]);
    const ST = ["done", "partial", "ongoing", "failed"];
    const listed = [...p.matchAll(/^- \[([\w-]+)\] [^\n]*?: "([^\n]*)" \(added/gm)].map((m) => m[1]);
    const other = col === "Utopia settlements" ? "Corvane Arcadia" : "Utopia settlements";
    const movers = ["corvane", "compact", "accord", "league"].filter((x) => x !== own);
    return {
      ...(listed.length ? { nudges: listed.map((id) => ({ id, status: "progress", note: "LEADERNOTE-CANARY the powers stir" })) } : {}),
      chronicle: (inject ? "<img src=x onerror=window.__lx=1> " : "") + `LEADER-CHRONICLE ${M}: your orders went out; the refinery ran hot and the store queues were long.`,
      orders: orders.map((o, i) => ({ n: o.n, status: ST[i % 4], reason: (inject && i === 0 ? "<b>bold</b> " : "") + `OUTCOME-${o.n}: the council carried it out as far as it could.` })),
      colony: { airReserveDays: -4, waterReserveDays: 2, stability: 3, treasury: -3000, deuterium: 0.2, mood: "Corridors quieter than last month.", groups: groups[0] ? { [groups[0]]: { mood: 6 } } : {} },
      legitimacy: { people: 4, backer: -2, why: "fed and heard; the backer frets" },
      projects: [{ id: "greenhouse-bay", name: "Greenhouse bay", months: 4, progress: 1, cost: 1500, status: "active", note: "frames up" }],
      world: {
        summary: `HIDDENSUM-LEADER ${M}`,
        moves: [...movers.slice(0, 2).map((pw) => ({ power: pw, move: `HIDDENMOVE-LEADER ${pw} presses its claims.` })), ...(window.__leaderOwnMove ? [{ power: own, move: "HIDDENMOVE-OWN should be dropped" }] : [])],
        pressures: { marsSentiment: 1 },
        colonies: { [other]: { stability: -2, mood: "HIDDENMOOD-LEADER-OTHER sullen", groups: {} } },
        clocks: [{ id: "phlegra", ticks: 1 }],
        events: [{ day: 6, where: "Phlegra Montes", text: "HIDDENEVENT-LEADER a claim duel was declared." }],
        leaks: [
          { day: 9, about: "Phlegra Montes", text: `Official dispatch (${M}): blades drawn on the Phlegra glacier line.`, kind: "incident", channel: "official", where: "Phlegra Montes", reliability: 0.85 },
          { day: 11, about: "The Ash band", text: `UNDERCURRENT-LEADER-CANARY ${M}`, kind: "band", channel: "undercurrent", where: "Medusae haven", reliability: 0.6 },
        ],
        incoming: [],
      },
      briefing: {
        reports: seats.map((x, i) => ({ seat: x.seat, text: (inject && i === 0 ? "<img src=x onerror=window.__lr=1> " : "") + `REPORT-${x.seat} ${M}: ${x.name} reports the month in their own way.`, items: i < 2 ? [{ about: i ? "Bastion station" : "Lin's Crows", kind: i ? "garrison" : "band", text: i ? `Bastion is hiring more guns (${M}).` : `Crows sighted near Cerberus Fossae (${M}).`, where: i ? "Bastion station" : "Cerberus Fossae", ...(i ? {} : { figure: { stat: "riders", reported: 40 } }) }] : [] })),
        letters: [{ from: "The backer's office", text: `LETTER-${M}: the quota must rise.`, earth: true, quotaChange: 0.2 }, { from: "Your cousin", text: `LOCAL-LETTER-${M}: come to dinner.`, earth: false }],
        envoys: [{ from: "Envoy of the Accord", text: `ENVOY-${M}: the Accord wishes to talk about Phlegra.` }],
      },
      seeds: [`HIDDEN-SEED-CANARY ${M} the liaison is writing to Earth`],
      decrees: [{ label: `Answer the ${M} letter`, text: `DECREE-${M}: answer the backer's letter in full.` }, { label: `Follow up ${M} reports`, text: `DECREE-${M}: follow up on the council's reports.` }],
      scenes: window.__leaderNoScene ? [] : [{ title: `A challenge at the store (${M})`, kind: "duel", setup: "A foreman blocks the store door and calls you out before witnesses over the ration cut.", where: col, who: [] }],
    };
  }
  // ---- BEGIN L2 court block (leader mode stage L2): the combined call's optional "court" field ----
  // Court actions arrive as ORDER CONTEXT lines "- court action [id] type (order n): ...". Their orders are
  // "done" (window.__courtStatus overrides); investigations return the rules' finding (window.__courtFind
  // overrides); duels fought get an outcome (window.__courtDuel, default "won"). window.__courtReply is
  // merged into the field; window.__courtFigure makes the treasurer quote a wrong treasury figure.
  function courtMock(p, out) {
    const lines = [...p.matchAll(/^- court action \[([\w-]+)\] (\w+) \(order (\d+)\): ([^\n]*)$/gm)].map((m) => ({ id: m[1], type: m[2], n: +m[3], text: m[4] }));
    window.__courtCalls = (window.__courtCalls || 0) + 1;
    for (const o of out.orders) if (lines.some((c) => c.n === o.n)) o.status = window.__courtStatus || "done";
    const actions = lines.map((c) => {
      const rule = ((/The rules' finding: (\w+)/.exec(c.text) || [])[1] || "nothing").toLowerCase();
      return { id: c.id, result: `COURT-RESULT ${c.type}: so it was done.`, ...(c.type === "investigate" ? { found: window.__courtFind || rule } : {}) };
    });
    const duels = [...p.matchAll(/^- court duel \[([\w-]+)\]/gm)].map((m) => ({ id: m[1], outcome: window.__courtDuel || "won", dead: [] }));
    out.court = { actions, ...(duels.length ? { duels } : {}), ...(window.__courtReply || {}) };
    if (window.__courtFigure) { const r = (out.briefing.reports || []).find((x) => x.seat === "treasury"); if (r) r.items = [{ about: "The treasury", kind: "news", text: "The treasury is healthy, I promise you.", where: "", figure: { stat: "treasury marks", reported: 1 } }]; }
    return out;
  }
  // ---- END L2 court block ----
  // ======== Leader mode L3 (territory and relations): BEGIN realm block ========
  // REALM ORDER lines in ORDER CONTEXT get status "done" (or window.__realmStatus[action]); orders addressed to a
  // power get a diplomacy answer (window.__realmAnswer, default "accepted"); quota letters on Earth are answered;
  // pending champion duels are won by the leader; window.__realmWorld = [district changes] joins world.districts.
  function realmResolve(p, out) {
    const lines = [...p.matchAll(/^- REALM ORDER (\d+): (\w+) (?:#(\d+)|to ([\w-]+))[^\n]*$/gm)];
    const ABOUT = { treaty: "treaty", renegotiate: "renegotiate", demand: "demand", threaten: "threat", aid: "aid", envoy: "envoy", gift: "gift", bribe: "bribe" };
    const dip = [];
    for (const m of lines) {
      const n = +m[1], action = m[2];
      const o = out.orders.find((x) => x.n === n); if (o) { o.status = (window.__realmStatus || {})[action] || "done"; o.reason = `REALM-OUTCOME-${n}: ${action} carried out.`; }
      if (m[4] && ABOUT[action]) dip.push({ power: m[4], about: ABOUT[action], answer: window.__realmAnswer || "accepted", terms: window.__realmAnswer === "countered" ? "COUNTER-TERMS half the ice" : "", reason: "REALM-REASON their envoy speaks of shared ice.", shift: 2 });
    }
    for (const m of p.matchAll(/^- letter (\w+) to ([\w-]+), sent/gm)) dip.push({ power: m[2], about: "quota", letter: m[1], answer: "accepted", quotaChange: -0.3, text: "EARTH-REPLY: we will ease your quota for a season." });
    const own = (/Never for "([\w-]+)"/.exec(p) || [])[1];
    const duels = [...p.matchAll(/^- #(\d+) [^:]+: champion duel/gm)].map((m) => ({ district: "#" + m[1], power: own, action: "win" }));
    out.world.districts = [...duels, ...(window.__realmWorld || [])];
    out.world.diplomacy = dip;
    window.__realmCalls = (window.__realmCalls || 0) + 1;
    return out;
  }
  function realmWorld(p, out) {
    if (window.__realmWorld) out.districts = window.__realmWorld;
    return out;
  }
  // ======== Leader mode L3: END realm block ========
  // ======== Vehicles: BEGIN vehicles block ========
  // Leader: VEHICLE ORDER lines in ORDER CONTEXT get status "done" (window.__vehStatus overrides; NOT POSSIBLE ones
  // "failed"); window.__vehReply becomes the top-level "vehicles" field (losses, damaged, salvage) and
  // window.__vehWorld joins world.vehicles; each is used once. Person turns: window.__vehTurn becomes the reply's
  // "vehicle" field once; window.__vehSections records whether the turn prompt carried the "Your vehicle" section.
  function vehiclesResolve(p, out) {
    for (const m of p.matchAll(/^- VEHICLE ORDER (\d+): [^\n]*$/gm)) {
      const o = out.orders.find((x) => x.n === +m[1]);
      if (o) { o.status = /NOT POSSIBLE/.test(m[0]) ? "failed" : window.__vehStatus || "done"; o.reason = `VEHICLE-OUTCOME-${m[1]}: the motor pool did it.`; }
    }
    if (window.__vehReply) { out.vehicles = window.__vehReply; window.__vehReply = null; }
    if (window.__vehWorld) { out.world.vehicles = window.__vehWorld; window.__vehWorld = null; }
    window.__vehCalls = (window.__vehCalls || 0) + 1;
    return out;
  }
  function personVehicle(p, out) {
    window.__vehSections = [...(window.__vehSections || []), /YOUR VEHICLE \(OPTIONAL REPLY FIELD\)|Your vehicle \(optional reply field\)/i.test(p)];
    if (window.__vehTurn) { out.vehicle = window.__vehTurn; window.__vehTurn = null; }
    return out;
  }
  // ======== Vehicles: END vehicles block ========
  // ---- Phase 2: schema-valid world-turn replies, with canaries that must never reach the DOM ----
  function worldReply(p) {
    const M = (/SIMULATE MONTH: (\d{4}-\d{2})/.exec(p) || [])[1] || "?";
    const home = ((/THE PLAYER \(one person[^\n]*\n[^\n]* at ([^(\n]+?) \(/.exec(p) || [])[1] || "Corvane Arcadia").trim();
    // Spacecraft: a Bastion dropship from the FLEET ROSTER lands at the player's home colony (seen by the player).
    const drop = (/^\s+- (ship-[\w-]+) \| bastion \| ([^,|]+), Dropship/m.exec(p) || []);
    window.__dropship = drop[1] ? { id: drop[1], name: drop[2].trim() } : null;
    // author's world-scope nudges: report progress on each listed one (the note must never be shown)
    const wn = (p.split("AUTHOR'S NUDGES (OUT OF CHARACTER)")[1] || "").split("\nTHE PLAYER (one person")[0];
    const wnudges = [...wn.matchAll(/^- \[([\w-]+)\]/gm)].map((m) => ({ id: m[1], status: "progress", note: "WORLDNOTE-CANARY Corvane quietly moves crews" }));
    return {
      ...(wnudges.length ? { nudges: wnudges } : {}),
      summary: `HIDDENSUM ${M}: quiet pressure at Phlegra.`,
      moves: [{ power: "corvane", move: "HIDDENMOVE Julian sends Rourke to the Phlegra line." }, { power: "compact", move: "HIDDENMOVE Qilian rovers sweep Cerberus Fossae for the Crows." }, { power: "earth-accord", move: "HIDDENMOVE Orders an audit of Corvane's claims." }],
      pressures: { earthGrip: { "Corvane Arcadia": 2, "Utopia settlements": -1 }, marsSentiment: 1, colonyRelations: { "Corvane Arcadia__Utopia settlements": -2 } },
      colonies: { "Corvane Arcadia": { stability: -2, mood: "HIDDENMOOD sullen", groups: { "debt-workers": { mood: -3, demand: "HIDDENDEMAND lower store prices" } } } },
      clocks: [{ id: "phlegra", ticks: 1 }],
      entities: [{ id: "band-ash", to: "Amazonis", status: "HIDDENSTATUS raiding" }, ...(drop[1] ? [{ id: drop[1], to: home, status: "HIDDENSTATUS landed Bastion contractors" }, { id: "ship-qc-21-hengshan", to: "Mars orbit", status: "HIDDENSTATUS netting the Arcadia approach" }] : [])],
      events: [{ day: 5, where: "Phlegra Montes", text: "HIDDENEVENT a claim duel was declared." }],
      leaks: [
        { day: 9, about: home, text: `Shift talk (${M}): store prices at ${home} are going up again.`, kind: "rumour", channel: "gossip", where: home, reliability: 0.5 },
        { day: 12, about: "Phlegra Montes", text: `Colony feed (${M}): Corvane and Qilian crews faced off on the Phlegra glacier line.`, kind: "incident", channel: "public", where: "Phlegra Montes", reliability: 0.8, power: "corvane" },
        { day: 14, about: "The Ash band", text: `UNDERCURRENT-CANARY ${M}`, kind: "band", channel: "undercurrent", where: "Medusae haven", reliability: 0.6, entity: "band-ash" },
        { day: 15, about: "Accord state colony", text: `OFFICIAL-CANARY ${M}`, kind: "news", channel: "official", where: "Accord state colony", reliability: 0.9 },
        { day: 16, about: "Concord lease", text: `COMPANY-CANARY ${M}`, kind: "news", channel: "company", where: "Concord lease", power: "concord", reliability: 0.8 },
        ...(drop[1] ? [{ day: 7, about: drop[2].trim(), text: `A burning streak across the pink sky (${M}): ${drop[2].trim()} came down on chemical rockets at ${home} with Bastion contractors.`, kind: "fleet", channel: "public", where: home, reliability: 0.9, power: "bastion", entity: drop[1] },
          { day: 8, about: "Phobos", text: `SHIPSECRET-CANARY ${M}: the Q-ship is loading cutters.`, kind: "fleet", channel: "official", where: "Phobos", reliability: 0.9, power: "frontier", entity: "ship-running-free" }] : []),
        { day: 31, about: "Atlantic Accord", text: `Earth news (${M}): the Accord parliament debates a Mars fuel levy.`, kind: "news", channel: "earth", origin: "earth", reliability: 0.7 },
      ],
      incoming: [{ where: home, text: `INCOMING-CANARY ${M}: a Corvane recruiter for the Phlegra line walks the yards.`, urgency: "medium" }],
    };
  }
  // ---- L4 (leader mode: rise, fall, the title at death) ----
  // TAKEOFFICE in an action: the turn reply also carries "office" for the player's home colony (the holder is read
  // from the prompt's Office section). TAKEOFFICE-WEAK: the same claim with no story event (judged on standing).
  function l4Office(p, o) {
    window.__l4Office = (window.__l4Office || 0) + 1;
    const home = ((/^Home colony: ([^\n]+)$/m.exec(p) || [])[1] || "Corvane Arcadia").trim();
    const prev = ((/Who leads [^\n]+? now \(public knowledge\): ([^,\n]+)/.exec(p) || [])[1] || "").trim();
    const weak = /TAKEOFFICE-WEAK/.test(p);
    o.narration = (weak ? "" : `The yard crews of ${home} raise you on their shoulders; the hall votes before noon. `) + o.narration;
    o.office = { colony: home, title: `First Voice of ${home}`, how: "election", event: weak ? "" : "The crews forced an assembly and the hall voted the old master out.", previous: { name: prev, fate: "ousted" } };
    o.journal = weak ? o.journal : `Elected to lead ${home}.`;
    return o;
  }
  function l4Fall(p) {
    window.__l4Falls = (window.__l4Falls || 0) + 1;
    const name = (/^Name: (.+)$/m.exec(p) || [])[1] || "you";
    const council = [...(p.split("The council as it stood:\n")[1] || "").split("\n\n")[0].matchAll(/^- ([^,\n]+),/gm)].map((m) => m[1].trim());
    const exile = window.__l4Exile || "";
    return { narration: `FALL-SCENE for ${name}. ` + para(4) + "\n\n" + para(11) + (window.__l4Inject ? " <img src=x onerror=window.__fx=1>" : ""), elapsed: { days: 2 }, location: exile || "the lower corridors", present: council.slice(0, 1),
      choices: ["Count who still stands with you", "Pack what is yours", "Walk the corridors one last time"], exiled: exile,
      people: council.map((n, i) => ({ name: n, relation: i ? "former councillor" : "the one who turned on you", apparentAttitude: i ? "awkward" : "cold", trueAttitude: "HIDDEN-TRUE-FALL", agenda: "HIDDEN-AGENDA-FALL", secret: "HIDDEN-SECRET-FALL", note: `${n} watched you go.` })),
      facts: ["The seals of office were handed over in the council chamber."], journal: "Walked out of the council chamber for the last time." };
  }
  // ---- end L4 ----
  const sample = async (input, opts = {}) => ({ text: JSON.stringify(reply(input)) });
  sample.json = async (input, opts = {}) => {
    const out = reply(input);
    const s = JSON.stringify(out);
    if (opts.onText) for (let i = 1; i <= 4; i++) { await new Promise((r) => setTimeout(r, 60)); opts.onText({ text: s.slice(0, Math.floor((s.length * i) / 4)), delta: "" }); }
    await new Promise((r) => setTimeout(r, 120));
    return JSON.parse(s);
  };
  // ---- db (persists across reloads in localStorage) ----
  const KEY = "__mockdb";
  const load = () => JSON.parse(localStorage.getItem(KEY) || "{}");
  const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  const segs = (p) => p.split("/").filter(Boolean);
  const docRef = (path) => {
    if (segs(path).length % 2) throw new TypeError("doc path must have an even number of segments: " + path);
    return {
      id: segs(path).at(-1), path,
      async get() { const d = load(); const v = d[path]; return { id: segs(path).at(-1), exists: v !== undefined, data: () => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))), metadata: { fromCache: false, hasPendingWrites: false } }; },
      async set(v) { if (!v || typeof v !== "object" || Array.isArray(v)) throw { code: "invalid_argument", message: "body" }; if (JSON.stringify(v).length > 262144) throw { code: "invalid_argument", message: "too big" }; const d = load(); d[path] = v; save(d); },
      async update(v) { const d = load(); if (d[path] === undefined) throw { code: "invalid_argument", message: "missing" }; d[path] = { ...d[path], ...v }; save(d); },
      async delete() { const d = load(); delete d[path]; save(d); },
      onSnapshot(next) { this.get().then(next); return () => {}; },
      collection: (c) => colRef(path + "/" + c),
    };
  };
  const colRef = (path) => {
    if (segs(path).length % 2 === 0) throw new TypeError("collection path must have an odd number of segments: " + path);
    const q = {
      path, doc: (id) => docRef(path + "/" + (id || Math.random().toString(36).slice(2))),
      async get() { const d = load(); const docs = Object.keys(d).filter((k) => k.startsWith(path + "/") && segs(k).length === segs(path).length + 1).map((k) => ({ id: segs(k).at(-1), exists: true, data: () => d[k] })); return { docs, size: docs.length, empty: !docs.length }; },
      onSnapshot(next) { q.get().then(next); return () => {}; },
      where() { return q; }, orderBy() { return q; }, limit() { return q; },
    };
    return q;
  };
  const db = { doc: docRef, collection: colRef };
  const user = { id: async () => "user_test1", isOwner: async () => true };
  const downloads = { save: async ({ filename, data }) => { window.__downloads.push({ filename, size: data.length }); } };
  const caps = { sample, db, user, downloads };
  window.claude = { use: async (n) => { await new Promise((r) => setTimeout(r, 20)); return (window.__CAPS_OFF__ || []).includes(n) ? null : caps[n] || null; } };
})();
