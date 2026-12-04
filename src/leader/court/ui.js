// The Court tab (Leader mode L2). Reads ONLY ctx.court.view() (rules.js visibleCourt) and the public
// lists the court API builds (known people, household, candidates' public face). Every model and save
// string goes in through h() children (text nodes). Never the hidden court numbers, attitudes, agendas,
// secrets or plots.
import { h, mount } from "../../core/esc.js";
import { fmtDate } from "../../core/dates.js";
import { fmtMarks } from "../../ui/components.js";
import { attClass } from "../../ui/story.js";
import { monthName } from "../ui.js";
import { REWARDS, INQUIRIES, DUEL_TERMS } from "./rules.js";

const TYPE_WORD = { appoint: "Appoint", dismiss: "Dismiss", reward: "Reward", oath: "Oath", investigate: "Investigate", marriage: "Marriage", champion: "Champion" };
const short = (d) => (d ? fmtDate(d, { short: true }) : "");

function statusBlock(ctx) {
  const g = ctx.game;
  if (g.busy) return h("div.ld-busy", { role: "status" }, h("span.dots", null, h("i"), h("i"), h("i")), h("span", null, g.busyLabel || "The storyteller is writing"));
  if (g.lastError) return h("div.notice.err", { role: "alert" }, g.lastError);
  return null;
}

// A modal with a radio list (people, seats) and a form error line; onOk returns an error string or nothing.
function choose(ctx, { title, intro, options, extra, okLabel, onOk, wide = false, pre = "" }) {
  let pick = pre || (options.length === 1 ? options[0].value : "");
  const err = h("p.form-err", { role: "alert" });
  const list = h("div.opts.ct-opts", { role: "radiogroup", "aria-label": title });
  const draw = () => mount(list, options.length ? options.map((o) => h("label.opt" + (pick === o.value ? ".sel" : "") + (o.disabled ? ".dis" : ""), null,
    h("input", { type: "radio", name: "ct-pick", value: o.value, checked: pick === o.value, disabled: !!o.disabled, on: { change: () => { pick = o.value; draw(); } } }),
    h("span.opt-title", null, o.title), o.blurb ? h("span.opt-blurb", null, o.blurb) : null, o.meta ? h("span.opt-meta", null, o.meta) : null)) : h("p.muted", null, "No one to choose from yet."));
  draw();
  const m = ctx.ui.modal({ title, wide, body: h("div.stack.ct-modal", null, intro ? h("p.note", null, intro) : null, list, extra || null, err), actions: [
    { label: "Cancel" },
    { label: okLabel, kind: "go", close: false, onClick: async () => { const e = await onOk(pick); if (e) err.textContent = e; else m.close(); } },
  ] });
  return m;
}
const done = (ctx, r, msg) => { if (r && r.error) return r.error; ctx.ui.toast(msg); return ""; };

export function courtTab(ctx, api) {
  // ---------------- actions ----------------
  function appoint(seat) {
    const cands = api.candidates().filter((c) => !c.for || c.for === seat.seat);
    const known = api.known().filter((p) => !cands.some((c) => c.personId === p.personId));
    const options = [
      ...cands.map((c) => ({ value: c.personId, title: c.name, blurb: c.reputation || c.backstory || "", meta: `Found for the seat · ${c.age ?? "?"} · ${c.role}` })),
      ...known.map((p) => ({ value: p.personId, title: p.name, blurb: [p.relation, p.role].filter(Boolean).join(" · "), meta: [p.location, p.manner].filter(Boolean).join(" · ") })),
    ];
    const find = h("button.btn.ct-find", { type: "button", disabled: ctx.game.busy, on: { click: () => findFor(seat.seat, () => appoint(seat)) } }, "Find someone new");
    choose(ctx, { title: `Appoint: ${seat.title}`, intro: "Choose someone you know, or have someone found. The appointment is settled when the month ends.", options, wide: true, pre: cands[cands.length - 1]?.personId || "",
      extra: h("div.row.ct-find-row", null, find, h("span.hint", null, ctx.sample.available ? "The forge finds a candidate who fits canon; no time passes." : "The storyteller is offline: a rule-built candidate only.")),
      okLabel: "Appoint", onOk: (pid) => (pid ? done(ctx, api.queue({ type: "appoint", seat: seat.seat, personId: pid }), "Appointment added to this month's orders.") : "Choose someone.") });
  }
  async function findFor(seatId, reopen) {
    document.querySelector(".overlay")?.remove();
    let id = null;
    await ctx.game.run("Finding someone", async () => { id = await api.findCandidate(seatId); });
    if (id) reopen();
  }
  function reward(s) {
    choose(ctx, { title: `Reward ${s.name}`, intro: "Marks from the colony's treasury, paid when the month is settled.", options: REWARDS.map((m) => ({ value: String(m), title: `${fmtMarks(m)} marks`, blurb: m >= 5000 ? "A fortune: it will be talked about." : m >= 2000 ? "A handsome reward." : "A token of thanks." })),
      okLabel: "Add to orders", onOk: (v) => (v ? done(ctx, api.queue({ type: "reward", personId: s.personId, marks: +v }), "Reward added to this month's orders.") : "Choose an amount.") });
  }
  function investigate(s) {
    const by = api.investigator(s.personId);
    choose(ctx, { title: `Investigate ${s.name}`, intro: `${by ? `${by} will look into it.` : "Outside auditors will look into it."} Whatever is found reaches you as a report.`, options: INQUIRIES.map((q) => ({ value: q.id, title: q.label, meta: `${fmtMarks(q.marks)} marks` })),
      okLabel: "Add to orders", onOk: (v) => { const q = INQUIRIES.find((x) => x.id === v); return q ? done(ctx, api.queue({ type: "investigate", personId: s.personId, marks: q.marks, depth: q.id }), "Investigation added to this month's orders.") : "Choose how far to dig."; } });
  }
  async function simple(type, s, question, okMsg, danger = false) {
    if (!(await ctx.ui.confirm(question, { ok: TYPE_WORD[type], danger }))) return;
    const r = api.queue({ type, personId: s.personId });
    if (r.error) ctx.ui.toast(r.error, { kind: "err" }); else ctx.ui.toast(okMsg);
  }
  function challengeModal(s) {
    const st = { to: "first blood", stakes: "", champions: true };
    const err = h("p.form-err", { role: "alert" });
    const seg = (k, vals) => h("div.seg", { role: "group", "aria-label": k === "to" ? "Terms" : "Champions" }, vals.map(([v, l]) => h("button" + (st[k] === v ? ".on" : ""), { type: "button", "aria-pressed": String(st[k] === v), on: { click: (e) => { st[k] = v; e.currentTarget.parentNode.querySelectorAll("button").forEach((b) => { const on = b === e.currentTarget; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }); } } }, l)));
    const stakes = h("input#ct-stakes", { type: "text", maxlength: 200, placeholder: "What is at stake: a grievance, a debt, a claim…" });
    const m = ctx.ui.modal({ title: `Challenge ${s.name}`, body: h("div.stack.ct-modal", null,
      h("p.note", null, "A duel is declared before witnesses, with terms. Once declared, custom binds everyone to the result."),
      h("div.field-label", null, "To"), seg("to", DUEL_TERMS.map((t) => [t, t[0].toUpperCase() + t.slice(1)])),
      h("label.field-label", { for: "ct-stakes" }, "Stakes"), stakes,
      h("div.field-label", null, "Champions"), seg("champions", [[true, "Allowed"], [false, "Not allowed"]]), err),
    actions: [{ label: "Cancel" }, { label: "Declare the challenge", kind: "go", close: false, onClick: () => { const r = api.challenge(s.personId, { ...st, stakes: stakes.value }); if (r.error) { err.textContent = r.error; return; } m.close(); ctx.ui.toast(r.duel.status === "declined" ? r.duel.outcome : "The challenge is declared. Fight it from the court or the briefing."); } }] });
  }
  function marriage() {
    const v = api.view(); const hh = api.household();
    const sides = [...(v.household.some((x) => x.rel === "Spouse") ? [] : [{ value: "player", title: "Yourself", blurb: "Your own hand: the strongest bond you can offer." }]), ...hh.filter((x) => x.rel !== "Spouse").map((x) => ({ value: x.personId, title: x.name, blurb: `${x.rel}${x.age ? " · " + x.age : ""}` }))];
    let a = "";
    const known = api.known({}).filter((p) => !hh.some((x) => x.personId === p.personId));
    const partner = h("select#ct-partner", { "aria-label": "A person you know" }, h("option", { value: "" }, "Someone you know…"), known.map((p) => h("option", { value: p.personId }, `${p.name}${p.role ? " (" + p.role + ")" : ""}`)));
    const other = h("input#ct-pname", { type: "text", maxlength: 80, placeholder: "Or a name: “a daughter of House Khatri-Mansour”" });
    const house = h("input#ct-house", { type: "text", maxlength: 80, placeholder: "House or power (optional)" });
    choose(ctx, { title: "Arrange a marriage", intro: "Marriages bind houses. The other side must agree; it is settled when the month ends.", options: sides, wide: true,
      extra: h("div.stack", null, h("label.field-label", { for: "ct-partner" }, "With"), partner, other, house),
      okLabel: "Add to orders", onOk: (pick) => {
        a = pick; if (!a) return "Choose who marries.";
        const pid = partner.value; const pq = pid ? known.find((p) => p.personId === pid) : null;
        const name = pq ? pq.name : other.value.trim();
        if (!name) return "Choose or name the other side.";
        const side = a === "player" ? { personId: "player", name: ctx.state.player.name } : { personId: a, name: hh.find((x) => x.personId === a)?.name || "" };
        return done(ctx, api.queue({ type: "marriage", personId: "", a: side, b: { personId: pq ? pq.personId : "", name, house: house.value.trim() } }), "Marriage added to this month's orders.");
      } });
  }
  function champion() {
    const v = api.view();
    const council = v.seats.filter((s) => !s.vacant && !s.saint).map((s) => ({ value: s.personId, title: s.name, blurb: s.title, meta: "On your council" }));
    const cands = api.candidates().filter((c) => c.for === "champion").map((c) => ({ value: c.personId, title: c.name, blurb: c.reputation || c.backstory || "", meta: `Found as a duelist · ${c.age ?? "?"}` }));
    const canon = api.canonChampions().map((c) => ({ value: "canon:" + c.key, title: c.name, blurb: c.notes || c.role, meta: `${c.role} · known across Mars` }));
    const known = api.known().filter((p) => !p.saint && !council.some((c) => c.value === p.personId) && !cands.some((c) => c.value === p.personId)).map((p) => ({ value: p.personId, title: p.name, blurb: [p.relation, p.role].filter(Boolean).join(" · ") }));
    const find = h("button.btn.ct-find", { type: "button", disabled: ctx.game.busy, on: { click: () => findFor("champion", champion) } }, "Find a duelist");
    choose(ctx, { title: "Name a champion", intro: "A champion fights in your name when the terms allow. A famous blade is worth a fleet in an honour dispute.", options: [...cands, ...canon, ...council, ...known], wide: true, pre: cands[cands.length - 1]?.value || "",
      extra: h("div.row.ct-find-row", null, find), okLabel: "Add to orders",
      onOk: (val) => { if (!val) return "Choose someone."; const pid = val.startsWith("canon:") ? api.adoptCanon(val.slice(6)) : val; return done(ctx, api.queue({ type: "champion", personId: pid }), "Champion added to this month's orders."); } });
  }

  // ---------------- pieces ----------------
  function seatCard(s, busy) {
    if (s.vacant) return h("article.card.ct-seat.vacant", { dataset: { seat: s.seat } },
      h("div.kicker", null, s.title), h("div.ct-vacant", null, "Vacant"),
      s.pending.length ? h("p.small.ct-pend", null, `Appointing ${s.pending.join(", ")} this month.`) : h("p.small.muted", null, s.optional ? "An optional seat: fill it if you want the extra eyes." : "No one reports for this seat."),
      h("div.ct-acts", null, h("button.btn.go.ct-appoint", { type: "button", disabled: busy, on: { click: () => appoint(s) } }, "Appoint")));
    const pend = s.pending.map((t) => TYPE_WORD[t] || t);
    return h("article.card.ct-seat", { dataset: { seat: s.seat, person: s.personId } },
      h("div.ct-seat-head", null, h("div", null, h("div.kicker", null, s.title), h("h4.ct-name", null, s.name)), h("span.att." + attClass(s.manner), { title: "How they seem" }, s.manner || "—")),
      h("div.ct-meta", null, `${s.tenure}${s.age ? ` · ${s.age}` : ""} · since ${short(s.since)}`),
      h("p.ct-rel." + s.reliability.tone, null, s.reliability.text),
      s.oath || s.rewarded || s.champion ? h("div.ct-tags", null, s.oath ? h("span.tag", null, `Sworn ${short(s.oath)}`) : null, s.rewarded ? h("span.tag", null, `Rewarded ${fmtMarks(s.rewarded)}`) : null, s.champion ? h("span.tag", null, "Your champion") : null) : null,
      s.facts.length ? h("ul.ct-facts", null, s.facts.map((f) => h("li", null, f))) : null,
      pend.length ? h("p.small.ct-pend", null, `This month: ${pend.join(", ").toLowerCase()}.`) : null,
      h("div.ct-acts", null,
        h("button.btn.ct-reward", { type: "button", disabled: busy, on: { click: () => reward(s) } }, "Reward"),
        h("button.btn.ct-oath", { type: "button", disabled: busy || !!s.oath, title: s.oath ? "Already sworn" : "Demand an oath before witnesses", on: { click: () => simple("oath", s, `Demand that ${s.name} swear an oath of loyalty to you before witnesses?`, "Oath added to this month's orders.") } }, "Oath"),
        h("button.btn.ct-investigate", { type: "button", disabled: busy, on: { click: () => investigate(s) } }, "Investigate"),
        h("button.btn.ct-dismiss", { type: "button", disabled: busy, on: { click: () => simple("dismiss", s, `Dismiss ${s.name} from the ${s.title} seat? A dismissed member remembers.`, "Dismissal added to this month's orders.", true) } }, "Dismiss"),
        !s.family ? h("button.btn.ghost.ct-challenge", { type: "button", disabled: busy || s.saint || api.view().saint, title: s.saint || api.view().saint ? "Saints refuse duels" : "Challenge to a duel", on: { click: () => challengeModal(s) } }, "Challenge") : null));
  }
  function duelCard(d, v, busy, ctx2) {
    const champ = v.champion;
    const canChamp = champ && d.terms.champions && champ.status !== "dead";
    return h("article.card.ct-duel", { dataset: { duel: d.id } },
      h("div.kicker", null, d.toward === "leader" ? "A challenge to you" : "Your challenge"),
      h("h4.ct-name", null, d.toward === "leader" ? d.by : d.against),
      h("dl.ct-terms", null, h("dt", null, "To"), h("dd", null, d.terms.to), h("dt", null, "Stakes"), h("dd", null, d.terms.stakes), h("dt", null, "Champions"), h("dd", null, d.terms.champions ? "allowed" : "not allowed")),
      d.status === "fighting" ? h("p.small", null, "The duel is being fought. ", h("button.linkish", { type: "button", on: { click: () => ctx2.ui.showTab("story") } }, "Return to it")) :
        h("div.ct-acts", null,
          h("button.btn.go.ct-fight", { type: "button", disabled: busy || !ctx2.sample.available || !!ctx2.state.leader.scene, on: { click: () => api.fight(d.id, "leader") } }, "Fight it yourself"),
          canChamp ? h("button.btn.go.ct-send", { type: "button", disabled: busy || !ctx2.sample.available || !!ctx2.state.leader.scene, on: { click: () => api.fight(d.id, "champion") } }, `Send ${champ.name}`) : null,
          h("button.btn.ghost.ct-decline", { type: "button", disabled: busy, on: { click: async () => { if (await ctx2.ui.confirm(d.toward === "leader" ? "Refuse the challenge? Refusing a challenge is a kind of dishonour; the corridors will talk." : "Withdraw your challenge?", { ok: d.toward === "leader" ? "Refuse" : "Withdraw", danger: d.toward === "leader" })) api.decline(d.id); } } }, d.toward === "leader" ? "Refuse" : "Withdraw")),
      d.status === "pending" && !canChamp && d.toward === "leader" ? h("p.hint", null, d.terms.champions ? "Name a champion to have someone fight in your name." : "The terms allow no champions: you fight, or refuse.") : null);
  }

  return {
    id: "court", label: "Court", order: 8, visible: (c) => c.state?.mode === "leader" && !!c.state.leader,
    render(el, ctx2) {
      const v = api.view(); const s = ctx2.state, L = s.leader;
      if (!v) { mount(el, h("p.notice", null, "The court hasn't gathered yet.")); return; }
      const busy = ctx2.game.busy;
      const seated = v.seats.filter((x) => !x.vacant), vacant = v.seats.filter((x) => x.vacant && !x.optional), optional = v.seats.filter((x) => x.vacant && x.optional);
      const decrees = api.decrees();
      const main = h("section.ld-main", null,
        statusBlock(ctx2),
        v.business.length ? h("section.card.ct-business", null, h("div.kicker", null, `Court business this month (${v.business.length})`),
          h("ul.ct-biz", null, v.business.map((b) => h("li", { dataset: { action: b.id, type: b.type } }, h("span.nst.ld-st.acc", null, TYPE_WORD[b.type]), h("span.ct-biz-t", null, b.text),
            h("button.btn.icon.ghost.ct-cancel", { type: "button", disabled: busy, "aria-label": `Cancel: ${b.text}`, title: "Cancel", on: { click: () => api.cancel(b.id) } }, "✕")))),
          h("p.hint", null, "Each item is also an order. It is settled with the rest when the month ends.")) : null,
        v.duels.length ? h("section.ct-duels", { "aria-label": "Challenges" }, v.duels.map((d) => duelCard(d, v, busy, ctx2))) : null,
        h("h3.ld-h3", null, "The council", h("span.ld-count", null, `${seated.length} seated${vacant.length ? ` · ${vacant.length} vacant` : ""}`)),
        h("div.ct-seats", null, [...seated, ...vacant].map((x) => seatCard(x, busy))),
        optional.length ? [h("h3.ld-h3", null, "Optional seats"), h("div.ct-seats.ct-optional", null, optional.map((x) => seatCard(x, busy)))] : null,
        decrees.length ? h("section.card.ct-decrees", null, h("div.kicker", null, "Suggested court business"),
          h("div.ld-decree-grid", null, decrees.map((d) => h("button.btn.ld-decree.ct-decree", { type: "button", disabled: busy, title: d.text, dataset: { decree: d.id }, on: { click: () => { const r = api.queueDecree(d.id); if (r.error) ctx2.ui.toast(r.error, { kind: "err" }); } } }, d.label)))) : null,
        h("p.hint", null, "Manners are how people seem. What they really think, and what they hide, you learn only from what they do, from scandal, or from an investigation."));
      const side = h("aside.ld-side", null,
        h("section.card.ct-household", null, h("div.kicker", null, "Household"),
          v.household.length ? h("ul.ct-list", null, v.household.map((x) => h("li", { dataset: { person: x.personId } }, h("div", null, h("div.ct-rel-k", null, x.rel), h("div.ct-cname", null, x.name, x.age ? h("span.muted", null, ` · ${x.age}`) : null)), h("span.att." + attClass(x.manner), null, x.manner || "—"))))
            : h("p.muted.small", null, "No spouse or children at court."),
          v.marriages.length ? [h("div.kicker.ct-sub", null, "Marriages arranged"), h("ul.ct-mar", null, v.marriages.slice(-4).reverse().map((m) => h("li", null, `${m.a.personId === "player" ? "You" : m.a.name} and ${m.b.name}${m.b.house ? ` of ${m.b.house}` : ""}`, h("span.ld-letter-meta", null, ` · ${monthName(m.month)}`))))] : null,
          h("button.btn.ct-marry", { type: "button", disabled: busy, on: { click: marriage } }, "Arrange a marriage")),
        h("section.card.ct-champion", null, h("div.kicker", null, "Champion"),
          v.saint ? h("p.small", null, "Saints refuse duels, and keep no champions.")
            : v.champion ? [h("div.ct-cname.ct-champ-name", null, v.champion.name), h("p.small", null, `${v.champion.blade[0].toUpperCase()}${v.champion.blade.slice(1)}, ${v.champion.style || "short sword"}. Named ${short(v.champion.since)}.`)]
              : h("p.muted.small", null, "No champion named. A challenge must then be met in person, or refused."),
          !v.saint ? h("button.btn.ct-name-champ", { type: "button", disabled: busy, on: { click: champion } }, v.champion ? "Name another" : "Name a champion") : null),
        h("section.card.ct-record", null, h("div.kicker", null, "Court record"),
          v.events.length ? h("ul.ct-events", null, v.events.map((e) => h("li.ct-ev", { dataset: { kind: e.kind } }, h("div.ct-ev-t", null, e.title), h("div.small", null, e.text), h("div.ld-letter-meta", null, short(e.t) || monthName(e.month)))))
            : h("p.muted.small", null, "Appointments, revelations and scandals at court are kept here."),
          v.done.length ? h("details.ct-done", null, h("summary", null, "Settled business"), h("ul", null, v.done.map((d) => h("li.small", null, `${monthName(d.month)}: ${d.status}. ${d.line}`)))) : null));
      mount(el, h("div.ld-screen.ct-screen", null,
        h("header.ld-head", null, h("div", null, h("div.kicker", null, "The court"), h("h2.ld-month", null, monthName(L.month)), h("div.ld-sub", null, `${s.player.name} · ${L.title}`))),
        h("div.ld-cols", null, main, side)));
    },
  };
}
