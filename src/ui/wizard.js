// Character creation: its own screen, six steps.
import { h, mount, clear } from "../core/esc.js";
import { BACKGROUNDS, backgroundBy, backgroundFitsHome, CUSTOM_BACKGROUND } from "../rules/backgrounds.js";
import { JOBS } from "../rules/jobs.js";
import { COMPLICATIONS } from "../rules/complications.js";
import { SETTLEMENTS, settlementBy } from "../rules/places.js";
import { TRAITS, SOLO, opposite } from "../rules/traits.js";
import { validateDraft, randomDraft, buildPlayer, ageLimits, marsBornMax, AGE_MIN } from "../rules/player.js";
import { pickName } from "../rules/names.js";
import { facBy } from "../rules/factions.js";
import { rng } from "../core/rng.js";
import { meter, fmtMarks } from "./components.js";

const ALL_STEPS = [
  { id: "who", n: "01", label: "Who", title: "Who are you?" },
  { id: "background", n: "02", label: "Past", title: "Where did you come from?" },
  { id: "home", n: "03", label: "Home & work", title: "Where do you live, and what do you do?" },
  { id: "traits", n: "04", label: "Traits", title: "What are you like?" },
  { id: "complication", n: "05", label: "Trouble", title: "What's already going wrong?" },
  { id: "review", n: "06", label: "Review", title: "Registry entry" },
];

// variant (leader mode, SPEC §14): {heading, steps: [step ids], fixed: {draft fields}, backgrounds, customBackground,
//   bgReason(b, d) -> "" | why not, bgMeta(b), validate(d, year), build(d, year), random(year, part, d), reviewNote, beginLabel}
export function renderWizard(root, { onDone, onCancel, year = 2110, variant = null }) {
  const V = variant || {};
  const d = { name: "", gender: "", born: "Earth", age: 28, background: "", backgroundText: "", homeColony: "", job: "", jobText: "", traits: [], traitText: "", complication: "", complicationText: "", ...(V.fixed || {}) };
  let step = 0; let showErr = false;
  const STEPS = V.steps ? ALL_STEPS.filter((s) => V.steps.includes(s.id)).map((s, i) => ({ ...s, n: String(i + 1).padStart(2, "0") })) : ALL_STEPS;
  const validate = (dd) => (V.validate ? V.validate(dd, year) : validateDraft(dd, year));
  const build = (dd) => (V.build ? V.build(dd, year) : buildPlayer(dd, year));
  const random = (part, dd) => (V.random ? V.random(year, part, dd) : randomDraft(year, part, dd));

  const errFor = (id) => (validate(d)[id] || []);
  function go(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); showErr = false; draw(); root.querySelector(".wiz-body")?.scrollIntoView?.({ block: "start" }); const t = root.querySelector(".wiz-title"); t && t.focus({ preventScroll: true }); }
  function next() {
    const id = STEPS[step].id;
    if (id !== "review" && errFor(id).length) { showErr = true; draw(); return; }
    go(step + 1);
  }
  const radio = (name, value, current, onPick, { title, blurb, meta, disabled, reason } = {}) =>
    h("label.opt" + (current === value ? ".sel" : "") + (disabled ? ".dis" : ""), null,
      h("input", { type: "radio", name, value, checked: current === value, disabled: !!disabled, on: { change: () => { onPick(value); draw(); } } }),
      h("span.opt-title", null, title), blurb ? h("span.opt-blurb", null, blurb) : null, meta ? h("span.opt-meta", null, meta) : null, disabled && reason ? h("span.opt-reason", null, reason) : null);
  const field = (label, input, hint) => h("label.field", null, h("span.field-label", null, label), input, hint ? h("span.field-hint", null, hint) : null);
  const seg = (label, opts, cur, onPick) => h("div.field", { role: "group", "aria-label": label }, h("span.field-label", null, label),
    h("div.seg", null, opts.map((o) => h("button", { type: "button", "aria-pressed": String(cur === o), on: { click: () => { onPick(o); draw(); } } }, o))));
  const area = (value, onInput, placeholder, max = 600) => h("textarea", { rows: 3, maxlength: max, placeholder, value, on: { input: (e) => onInput(e.target.value) } });
  const statLine = (b) => [b.marks != null ? `${fmtMarks(b.marks)} marks` : "", b.debt ? `${fmtMarks(b.debt)} debt` : "no debt", ...Object.entries(b.skills || {}).map(([k, v]) => `+${v} ${k}`)].filter(Boolean).join(" · ");

  const views = {
    who() {
      const lim = ageLimits(d, year);
      const s = settlementBy(d.homeColony); const f = facBy(s?.faction || "Unaligned");
      return [
        field("Name", h("div.inline", null,
          h("input", { type: "text", maxlength: 60, autocomplete: "off", value: d.name, placeholder: "Your character's name", on: { input: (e) => (d.name = e.target.value) } }),
          h("button.btn.icon", { type: "button", title: "Suggest a name", "aria-label": "Suggest a name", on: { click: () => { d.name = pickName(rng.pick(f[2]), d.gender === "Man" ? "Man" : d.gender === "Woman" ? "Woman" : rng.pick(["Woman", "Man"]), d.born); draw(); } } }, "⟳"))),
        seg("Gender", ["Woman", "Man", "Other"], d.gender, (v) => (d.gender = v)),
        seg("Born", ["Earth", "Mars"], d.born, (v) => (d.born = v)),
        d.born === "Mars" ? h("p.note", null, "Mars-born (“Dustborn”): the first child was born on Mars around 2092, so you are 18 at most, and no older than your home colony. Tall, light-boned; Earth's gravity could kill you.") : null,
        field("Age", h("input", { type: "number", inputmode: "numeric", min: AGE_MIN, max: 70, value: d.age, on: { input: (e) => (d.age = e.target.value === "" ? "" : Math.round(+e.target.value)) } }),
          `${lim.lo} to ${lim.hi}${lim.why.length ? " · " + lim.why.join(" · ") : ""}`),
      ];
    },
    background() {
      if (V.backgrounds) {
        const vl = V.backgrounds.map((b) => { const reason = V.bgReason ? V.bgReason(b, d) : ""; return radio("bg", b.id, d.background, (v) => (d.background = v), { title: b.label, blurb: b.blurb, meta: V.bgMeta ? V.bgMeta(b) : "", disabled: !!reason, reason }); });
        const cb = V.customBackground || CUSTOM_BACKGROUND;
        vl.push(radio("bg", "custom", d.background, (v) => (d.background = v), { title: "Write my own", blurb: cb.blurb, meta: V.bgMeta ? V.bgMeta(cb) : "" }));
        return [h("div.opts", null, vl), d.background === "custom" ? field("How you came to lead, in your own words", area(d.backgroundText, (v) => (d.backgroundText = v), "e.g. The last governor died in a scrubber fire; the council chose me because I was the only one still standing.")) : null];
      }
      const list = BACKGROUNDS.map((b) => {
        let reason = "";
        if (b.born && b.born !== d.born) reason = `${b.born}-born only`;
        else if (b.ageMin && +d.age < b.ageMin) reason = `age ${b.ageMin}+`;
        else if (b.ageMax && +d.age > b.ageMax) reason = `age ${b.ageMax} or under`;
        return radio("bg", b.id, d.background, (v) => (d.background = v), { title: b.label, blurb: b.blurb, meta: statLine(b) + (b.homes ? ` · ${b.homes.join(" or ")} only` : ""), disabled: !!reason, reason });
      });
      list.push(radio("bg", "custom", d.background, (v) => (d.background = v), { title: "Write my own", blurb: CUSTOM_BACKGROUND.blurb, meta: statLine(CUSTOM_BACKGROUND) }));
      return [h("div.opts", null, list), d.background === "custom" ? field("Your past, in your own words", area(d.backgroundText, (v) => (d.backgroundText = v), "e.g. I was a relay technician at Varuna who saw too much traffic and walked away.")) : null];
    },
    home() {
      const b = backgroundBy(d.background);
      const homes = SETTLEMENTS.map((s) => {
        let reason = "";
        const mx = marsBornMax(s.name, year);
        if (d.born === "Mars" && mx < AGE_MIN) reason = `Founded ${s.founded}: no Mars-born old enough yet`;
        else if (d.born === "Mars" && +d.age > mx) reason = `Mars-born here are ${mx} at most`;
        else if (b && !backgroundFitsHome(b, s.name)) reason = `Doesn't fit: ${b.label}`;
        return radio("home", s.name, d.homeColony, (v) => (d.homeColony = v), { title: s.name, blurb: `${s.holder} · founded ${s.founded} · about ${fmtMarks(s.pop)} people`, disabled: !!reason, reason });
      });
      const jobs = JOBS.map((j) => radio("job", j.id, d.job, (v) => (d.job = v), { title: j.label, blurb: j.blurb, meta: Object.entries(j.skills).map(([k, v]) => `+${v} ${k}`).join(" · ") }));
      jobs.push(radio("job", "custom", d.job, (v) => (d.job = v), { title: "Write my own", blurb: "Any work the colony needs." }));
      const s = settlementBy(d.homeColony);
      return [
        h("h3.sub", null, "Home colony"),
        h("div.opts.compact", null, homes),
        s ? h("p.note", null, `You answer to ${facBy(s.faction)?.[0] || s.faction}, the colony's holder.`) : null,
        h("h3.sub", null, "Job"),
        h("div.opts.compact", null, jobs),
        d.job === "custom" ? field("Your job", area(d.jobText, (v) => (d.jobText = v), "e.g. I keep the colony's thrummers flying.", 300)) : null,
      ];
    },
    traits() {
      const pick = (t) => { if (d.traits.includes(t)) d.traits = d.traits.filter((x) => x !== t); else if (d.traits.length < 3 && !d.traits.includes(opposite(t))) d.traits = [...d.traits, t]; draw(); };
      const chip = (t) => { const on = d.traits.includes(t); const blocked = !on && (d.traits.length >= 3 || d.traits.includes(opposite(t))); return h("button.chip" + (on ? ".on" : ""), { type: "button", "aria-pressed": String(on), disabled: blocked, on: { click: () => pick(t) } }, t); };
      return [
        h("p.note", null, `Pick three (${d.traits.length}/3). Opposites can't be combined.`),
        h("div.trait-pairs", null, TRAITS.map((p) => h("div.pair", null, chip(p[0]), h("span.vs", { "aria-hidden": "true" }, "/"), chip(p[1])))),
        h("h3.sub", null, "Singular"),
        h("div.chips", null, SOLO.map(chip)),
        field("In your own words (optional)", area(d.traitText, (v) => (d.traitText = v), "e.g. quick to laugh, slow to forgive; hums old League songs on shift.", 300)),
      ];
    },
    complication() {
      const list = COMPLICATIONS.map((c) => radio("cx", c.id, d.complication, (v) => (d.complication = v), { title: c.label, blurb: c.blurb }));
      list.push(radio("cx", "custom", d.complication, (v) => (d.complication = v), { title: "Write my own", blurb: "Your own trouble; the storyteller fits it into canon." }));
      return [h("div.opts", null, list), d.complication === "custom" ? field("Your complication", area(d.complicationText, (v) => (d.complicationText = v), "e.g. my crew boss is skimming the ice tallies and I signed the logs.")) : null];
    },
    review() {
      const all = validate(d);
      const keys = Object.keys(all);
      if (keys.length) return [h("div.errors", { role: "alert" }, h("strong", null, "Some things don't fit yet:"), h("ul", null, keys.flatMap((k) => all[k].map((m) => h("li", null, m, " ", h("button.linkish", { type: "button", on: { click: () => go(STEPS.findIndex((s) => s.id === k)) } }, "Fix"))))))];
      const p = build(d);
      return [h("article.dossier", null,
        h("div.dossier-head", null,
          h("div", null, h("div.kicker", null, `Registry · ${p.homeColony}`), h("h2.dossier-name", null, p.name)),
          h("div.stamp", null, p.born === "Mars" ? "Dustborn" : "Earthborn")),
        h("dl.facts", null,
          ...[["Age", String(p.age)], ["Gender", p.gender], ["Answers to", p.faction], ["Background", p.background.label + (p.background.id === "custom" ? ": " + p.background.text : "")], ["Job", p.job.label + (p.job.id === "custom" ? ": " + p.job.text : "")], ["Traits", p.traits.join(", ") + (p.traitNote ? ` (${p.traitNote})` : "")], ["Complication", p.complication.label + (p.complication.id === "custom" ? ": " + p.complication.text : "")], ["Blade", `${p.blade} · ${p.bladeStyle}`]]
            .flatMap(([k, v]) => [h("dt", null, k), h("dd", null, v)])),
        h("div.dossier-grid", null,
          h("div", null, h("h3.sub", null, "Starting state"),
            h("div.money", null, h("div", null, h("span.big", null, fmtMarks(p.stats.marks)), h("span.cap", null, "marks")), h("div", null, h("span.big.warn", null, fmtMarks(p.stats.debt)), h("span.cap", null, "debt"))),
            meter("Health", p.stats.health), meter("Wellbeing", p.stats.wellbeing), meter("Standing", p.stats.standing)),
          h("div", null, h("h3.sub", null, "Skills"), ...Object.entries(p.skills).map(([k, v]) => meter(k, v, 20, { cls: "skill" })))),
        h("p.note", null, V.reviewNote || "Your circle (crew, family, boss, rival) is drawn up when the story opens. Anything you wrote yourself goes to the storyteller, who fits it into canon."))];
    },
  };

  function draw() {
    const cur = STEPS[step];
    const errs = showErr && cur.id !== "review" ? errFor(cur.id) : [];
    mount(root,
      h("div.wiz", null,
        h("header.wiz-head", null,
          h("div.wiz-brand", null, h("span.mark", null, "RED DUST"), h("span.sep", null, "/"), h("span", null, V.heading || "New colonist registration")),
          h("button.btn.ghost", { type: "button", on: { click: onCancel } }, "Cancel")),
        h("nav.steps", { "aria-label": "Steps" }, STEPS.map((s, i) => h("button.step" + (i === step ? ".cur" : i < step ? ".done" : ""), { type: "button", "aria-current": i === step ? "step" : null, on: { click: () => (i <= step ? go(i) : (STEPS.slice(step, i).every((x) => x.id === "review" || !errFor(x.id).length) ? go(i) : next())) } }, h("span.step-n", null, s.n), h("span.step-l", null, s.label)))),
        h("section.wiz-body", null,
          h("div.wiz-titlebar", null, h("h1.wiz-title", { tabindex: "-1" }, cur.title),
            cur.id !== "review" ? h("button.btn.ghost", { type: "button", on: { click: () => { Object.assign(d, random(cur.id, d)); if (cur.id === "home" || cur.id === "background") { const lim = ageLimits(d, year); if (+d.age > lim.hi || +d.age < lim.lo) d.age = Math.max(lim.lo, Math.min(lim.hi, +d.age)); } draw(); } } }, "⟳ Randomize") :
              h("button.btn.ghost", { type: "button", on: { click: () => { Object.assign(d, random(null, d)); draw(); } } }, "⟳ Randomize all")),
          errs.length ? h("div.errors", { role: "alert" }, errs.map((m) => h("div", null, m))) : null,
          h("div.wiz-content", null, views[cur.id]())),
        h("footer.wiz-foot", null,
          h("button.btn", { type: "button", disabled: step === 0, on: { click: () => go(step - 1) } }, "Back"),
          cur.id === "review"
            ? h("button.btn.go", { type: "button", disabled: Object.keys(validate(d)).length > 0, on: { click: () => onDone(build(d), { ...d }) } }, V.beginLabel || "Begin this life")
            : h("button.btn.go", { type: "button", on: { click: next } }, "Next"))));
  }
  draw();
  return { draft: d };
}
