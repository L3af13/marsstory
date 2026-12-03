// Forge tab (Phase 4): create people with the forge rules and the storyteller, keep them in the world.
// The forge is an authoring tool: it shows everything about people the player forges, but only the
// visible fields of people who already exist (ties use name, age and faction only).
import { h, mount } from "../core/esc.js";
import { FAC } from "../rules/factions.js";
import { ROLES } from "../rules/roles.js";
import { PL } from "../rules/places.js";
import { RELS, skeleton, family } from "../rules/forge.js";
import { surnameOf } from "../rules/names.js";
import { SKILLS } from "../rules/skills.js";
import { meter } from "./components.js";
import { visiblePerson } from "./people.js";
import { friendly } from "../story/sampler.js";
import { tell, envFor, defaultRing, toPerson, toCSV, FAMILY_RELS } from "../life/forged.js";

const RINGS = [["circle", "Your circle"], ["colony", "Your colony"], ["mars", "Across Mars"], ["earth", "Earth and beyond"]];
const FIELDS = [["personality", "Personality"], ["appearance", "Appearance"], ["backstory", "Backstory"], ["family_history", "Family history"], ["reputation", "Reputation"], ["allegiances.public", "Openly serves"], ["allegiances.hidden", "Secret loyalty"], ["goal", "Goal"], ["secret", "Secret"]];
const getF = (d, k) => (k.startsWith("allegiances.") ? d.allegiances?.[k.split(".")[1]] : d[k]) || "";
const setF = (d, k, v) => { if (k.startsWith("allegiances.")) { d.allegiances = d.allegiances || {}; d.allegiances[k.split(".")[1]] = v; } else d[k] = v; };

export function forgeTab() {
  const form = { mode: "single", count: "1", kids: "r", faction: "", role: "", location: "", gender: "", born: "", ageMin: "", ageMax: "", tie: "", rel: "friend", idea: "" };
  let drafts = [], busy = false, status = "", statusErr = false, lastIdea = "", dl;
  let el0, ctx0;
  const redraw = () => { if (el0 && el0.isConnected) render(el0, ctx0); };
  const say = (t, err = false) => { status = t; statusErr = err; const n = el0?.querySelector(".forge-status"); if (n) { n.textContent = t; n.classList.toggle("err", err); } };

  function tieOf(ctx, v) {
    const s = ctx.state; if (!v) return null;
    if (v === "@player") return { name: s.player.name, age: s.player.age, faction: s.player.faction };
    if (v.startsWith("p:")) { const q = s.people[v.slice(2)]; if (!q) return null; const vq = visiblePerson(q); return { name: vq.name, age: vq.age, faction: vq.faction }; }
    if (v.startsWith("n:")) { const n = (ctx.canon.people || [])[+v.slice(2)]; return n ? { name: n.name, age: n.age, faction: n.faction } : null; }
    return null;
  }
  function opts(ctx) {
    const o = {};
    for (const k of ["faction", "role", "location", "gender", "born"]) if (form[k]) o[k] = form[k];
    if (form.ageMin !== "" && Number.isFinite(+form.ageMin)) o.ageMin = Math.max(0, Math.min(90, +form.ageMin));
    if (form.ageMax !== "" && Number.isFinite(+form.ageMax)) o.ageMax = Math.max(0, Math.min(90, +form.ageMax));
    const tie = tieOf(ctx, form.tie); if (tie) { o.tie = tie; o.rel = form.rel; }
    return o;
  }

  async function generate(ctx) {
    if (busy) return;
    busy = true; say(""); redraw();
    try {
      const env = envFor(ctx); env._used = new Set(env.people.map((p) => p.name));
      const o = opts(ctx);
      const sk = form.mode === "family" ? family({ ...o, kids: form.kids === "r" ? null : +form.kids }, env) : Array.from({ length: Math.max(1, Math.min(5, +form.count || 1)) }, () => skeleton(o, env));
      const notes = [...new Set(sk.flatMap((s) => s.issues || []))];
      say(`Rules done. The storyteller is writing ${sk.length === 1 ? "one person" : sk.length + " people"}…`);
      lastIdea = form.idea.trim();
      const out = await tell(ctx, sk, lastIdea, { label: "Forging people" });
      for (const d of out) d.ring = defaultRing(d, ctx.state.player);
      drafts = [...out, ...drafts];
      say((notes.length ? notes.join(". ") + ". " : "") + "Done. Keep the ones you like.");
    } catch (e) { console.warn(e); say("The forge stalled: " + friendly(e), true); }
    finally { busy = false; redraw(); }
  }

  function keep(ctx, list, head) {
    const s = ctx.state; const added = [];
    ctx.mutate((st) => {
      for (const d of list) {
        const p = toPerson(d, st, { ring: d.ring, head, idea: lastIdea });
        st.people[p.id] = p; added.push(p);
        if (d.tie && d.tie.person === st.player.name && FAMILY_RELS.includes(d.tie.as)) st.player.dynasty.members = [...new Set([...(st.player.dynasty.members || []), p.id])];
      }
    });
    drafts = drafts.filter((d) => !list.includes(d));
    ctx.hooks.emit("forge:kept", { people: added, state: s });
    say(added.length === 1 ? `${added[0].name} kept. The storyteller may bring them in when it fits.` : `${added.length} people kept.`);
    redraw();
  }
  async function rewrite(ctx, d) {
    if (d._busy) return; d._busy = true; redraw();
    try { const [n] = await tell(ctx, [d], lastIdea, { label: "Rewriting" }); Object.assign(d, { ...n, ring: d.ring, _edit: false }); say(`${d.name} rewritten.`); }
    catch (e) { say("Couldn't rewrite: " + friendly(e), true); }
    finally { d._busy = false; redraw(); }
  }
  async function exportCSV(ctx, copy) {
    const list = Object.values(ctx.state.people).filter((p) => p.forged);
    if (!list.length) { say("Nothing kept yet."); return; }
    const data = toCSV(list);
    if (!copy && ctx.caps.downloads) {
      try { dl = dl || (window.claude && (await window.claude.use("downloads"))); if (dl) { await dl.save({ filename: `red-dust-forged-${ctx.state.time.slice(0, 10)}.csv`, data }); say("CSV saved."); return; } } catch (e) { console.info("download declined", e); }
    }
    try { await navigator.clipboard.writeText(data); say("CSV copied to the clipboard."); }
    catch { ctx.ui.modal({ title: "Copy the CSV", wide: true, body: h("div.stack", null, h("p", null, "Select all and copy."), h("textarea.code", { rows: 10, readonly: true, value: data })) }); }
  }

  // ---------- view ----------
  function sel(id, label, options, key, onChange) {
    const s = h("select#" + id, { on: { change: (e) => { form[key] = e.target.value; onChange ? onChange() : null; } } },
      options.map((o) => Array.isArray(o) && Array.isArray(o[1]) ? h("optgroup", { label: o[0] }, o[1].map(([v, t]) => h("option", { value: v }, t))) : h("option", { value: o[0] }, o[1])));
    s.value = form[key];
    if (s.value !== form[key]) { form[key] = ""; s.value = ""; }
    return h("label.field", { for: id }, h("span.field-label", null, label), s);
  }
  function formView(ctx) {
    const s = ctx.state;
    const known = Object.values(s.people).filter((q) => q.status !== "gone").map((q) => [`p:${q.id}`, (() => { const v = visiblePerson(q); return `${v.name}${v.relation ? " (" + v.relation + ")" : v.role ? " (" + v.role + ")" : ""}${v.status === "dead" ? " †" : ""}`; })()]);
    const nb = (ctx.canon.people || []).map((n, i) => [`n:${i}`, `${n.name} (${n.faction})`]);
    const num = (id, key, label) => h("label.field", { for: id }, h("span.field-label", null, label), h("input#" + id, { type: "number", min: "0", max: "90", inputmode: "numeric", placeholder: "auto", value: form[key], on: { input: (e) => (form[key] = e.target.value) } }));
    return h("form.card.forge-form", { autocomplete: "off", on: { submit: (e) => { e.preventDefault(); generate(ctx); } } },
      h("div.seg", { role: "group", "aria-label": "Forge mode" },
        [["single", "Single"], ["family", "Family"]].map(([m, l]) => h("button", { type: "button", "aria-pressed": String(form.mode === m), on: { click: () => { form.mode = m; redraw(); } } }, l))),
      form.mode === "single" ? sel("fg-count", "How many", ["1", "2", "3", "4", "5"].map((n) => [n, n]), "count")
        : sel("fg-kids", "Children", [["r", "Random (1 to 3)"], ...["0", "1", "2", "3", "4"].map((n) => [n, n])], "kids"),
      sel("fg-fac", "Faction", [["", "Any"], ...FAC.map((f) => [f[0], f[0]])], "faction"),
      sel("fg-role", "Role", [["", "Any"], ...ROLES.map((r) => [r[0], r[1]])], "role"),
      sel("fg-loc", "Location", [["", "Any"], ...PL.map((p) => [p[0], p[0]])], "location"),
      h("div.two", null, sel("fg-gen", "Gender", [["", "Any"], ["Woman", "Woman"], ["Man", "Man"]], "gender"), sel("fg-born", "Born", [["", "Either"], ["Earth", "Earth"], ["Mars", "Mars"]], "born")),
      h("div.two", null, num("fg-amin", "ageMin", "Age from"), num("fg-amax", "ageMax", "to")),
      sel("fg-tie", "Tie to someone", [["", "No one"], ["@player", `You (${s.player.name})`], ["People you know", known], ["Known figures", nb]], "tie", redraw),
      form.tie ? sel("fg-rel", "As their", RELS.map((r) => [r, r]), "rel") : null,
      h("label.field", { for: "fg-idea" }, h("span.field-label", null, "Idea (optional)"), h("textarea#fg-idea", { rows: 3, maxlength: 500, placeholder: "e.g. a disgraced duelist looking for redemption", value: form.idea, on: { input: (e) => (form.idea = e.target.value) } })),
      h("button.btn.go", { type: "submit", disabled: busy }, busy ? "Forging…" : "Generate"),
      h("p.forge-status" + (statusErr ? ".err" : ""), { role: "status", "aria-live": "polite" }, status),
      h("p.hint", null, ctx.sample.available ? "Blank fields are chosen for you, within the rules." : "The storyteller is offline: you'll get rule-built skeletons only."));
  }

  function tags(d) {
    return [h("div.ftags", null, d.family ? h("span.ftag", null, d.family.rel) : null, h("span.ftag", null, d.gender), h("span.ftag", null, String(d.age)), h("span.ftag", null, `${d.born}-born`)),
      h("div.ftags", null, h("span.ftag", null, d.faction), h("span.ftag", null, d.role), h("span.ftag", null, d.location), (d.traits || []).map((t) => h("span.ftag.t", null, t)))];
  }
  function skillsBox(d) {
    return h("div.fskills", null, SKILLS.map((k) => meter(k, d.skills?.[k] ?? 0, 20, { cls: "skill" })), meter("Blade", d.blade ?? 0, 20, { cls: "skill", note: `Style: ${d.bladeStyle || "none"}` }));
  }
  function draftCard(ctx, d, inFamily) {
    const ed = !!d._edit;
    const field = (k, label) => {
      const v = getF(d, k);
      if (!ed && !v) return null;
      return h("div.ff", null, h("b", null, label), h("div", ed ? { contenteditable: "true", "data-k": k, role: "textbox", "aria-label": label, on: { input: (e) => setF(d, k, e.target.textContent.slice(0, 900)) } } : null, v));
    };
    return h("article.fcard", { dataset: { key: d.key } },
      h("div.fcard-top", null, h("h3.fname", ed ? { contenteditable: "true", role: "textbox", "aria-label": "Name", on: { input: (e) => { const t = e.target.textContent.replace(/\s+/g, " ").trim().slice(0, 80); if (t) d.name = t; } } } : null, d.name)),
      tags(d),
      d.tie ? h("p.small.muted", null, `Tied to ${d.tie.person} as ${d.tie.as || "an acquaintance"}.`) : null,
      h("div.fcols", null,
        h("div", null, FIELDS.map(([k, l]) => field(k, l)),
          d.hooks?.length ? h("div.ff", null, h("b", null, "Hooks"), h("ul.fhooks", null, d.hooks.map((x) => h("li", null, `${x.person}: ${x.tie}`)))) : null,
          d.warn?.length ? h("p.small.warn", null, "Check: " + d.warn.join("; ")) : null),
        skillsBox(d)),
      h("div.facts-row", null,
        !inFamily ? h("label.ring-pick", null, h("span.field-label", null, "Add to"), (() => { const s = h("select", { "aria-label": `Ring for ${d.name}`, on: { change: (e) => (d.ring = e.target.value) } }, RINGS.map(([v, l]) => h("option", { value: v }, l))); s.value = d.ring; return s; })()) : null,
        !inFamily ? h("button.btn.go", { type: "button", disabled: busy || d._busy, on: { click: () => keep(ctx, [d]) } }, "Keep") : null,
        h("button.btn", { type: "button", disabled: busy || d._busy || !ctx.sample.available, on: { click: () => rewrite(ctx, d) } }, d._busy ? "Rewriting…" : "Rewrite story"),
        h("button.btn", { type: "button", "aria-pressed": String(ed), on: { click: () => { d._edit = !ed; redraw(); } } }, ed ? "Done editing" : "Edit"),
        h("button.btn.ghost", { type: "button", on: { click: () => { drafts = drafts.filter((x) => x !== d); redraw(); } } }, "Discard")));
  }
  function draftsView(ctx) {
    if (!drafts.length) return h("div.empty", null, "Set what you want and press Generate. Everything is optional.");
    const groups = [];
    for (const d of drafts) { const g = d.family ? groups.find((x) => x.id === d.family.id) : null; if (g) g.items.push(d); else groups.push({ id: d.family ? d.family.id : d.key, fam: !!d.family, items: [d] }); }
    return h("div.fcards", null, groups.map((g) => {
      if (!g.fam) return draftCard(ctx, g.items[0], false);
      const head = g.items.find((x) => x.family.rel === "head") || g.items[0];
      return h("section.fgroup", null, h("h3.fgroup-title", null, `The ${surnameOf(head.name)} family`), g.items.map((d) => draftCard(ctx, d, true)),
        h("div.facts-row", null,
          h("label.ring-pick", null, h("span.field-label", null, "Add to"), (() => { const s = h("select", { "aria-label": "Ring for the family", on: { change: (e) => g.items.forEach((x) => (x.ring = e.target.value)) } }, RINGS.map(([v, l]) => h("option", { value: v }, l))); s.value = head.ring; return s; })()),
          h("button.btn.go", { type: "button", disabled: busy, on: { click: () => keep(ctx, g.items, head) } }, "Keep whole family")));
    }));
  }
  function keptView(ctx) {
    const list = Object.values(ctx.state.people).filter((p) => p.forged).reverse();
    return h("section.forge-kept", null,
      h("div.forge-head", null, h("h2.ring-title", null, "Kept", h("span.count", null, String(list.length))),
        h("div.row", null, h("button.btn", { type: "button", on: { click: () => exportCSV(ctx, false) } }, "Download CSV"), h("button.btn.ghost", { type: "button", on: { click: () => exportCSV(ctx, true) } }, "Copy CSV"))),
      list.length ? h("div.kept-grid", null, list.map((p) => {
        const f = p.forge || {};
        return h("article.fcard.kept", null,
          h("div.fcard-top", null, h("h3.fname", null, p.name), h("span.ftag" + (p.introduced ? ".in" : ""), null, p.status !== "alive" ? p.status : p.introduced ? "In the story" : p.met ? "Known · not yet in the story" : "Not yet met")),
          h("div.person-meta", null, [RINGS.find((r) => r[0] === p.ring)?.[1], p.relation, `${p.age}`, p.role, p.faction, p.location].filter(Boolean).join(" · ")),
          h("details.dossier-more", null, h("summary", null, "Dossier"),
            [["Personality", p.personality], ["Appearance", p.appearance], ["Backstory", f.backstory], ["Reputation", f.reputation], ["Goal", f.goal], ["Secret", f.secret]].filter(([, v]) => v).map(([k, v]) => h("div.ff", null, h("b", null, k), h("div", null, v)))),
          !p.introduced ? h("div.facts-row", null, h("button.btn.ghost.danger", { type: "button", on: { click: async () => {
            if (!(await ctx.ui.confirm(`Remove ${p.name} from the world? They haven't appeared in the story yet.`, { ok: "Remove", danger: true }))) return;
            ctx.mutate((st) => { delete st.people[p.id]; st.player.dynasty.members = (st.player.dynasty.members || []).filter((x) => x !== p.id); });
          } } }, "Remove")) : null);
      })) : h("p.muted", null, "No one kept yet. Kept people join the world at the ring you choose, and the storyteller may bring them in."));
  }

  function render(el, ctx) {
    el0 = el; ctx0 = ctx;
    mount(el, h("div.forge", null,
      h("div.forge-intro", null, h("div.kicker", null, "The Forge"), h("h2.life-title", null, "New people for Mars"),
        h("p.note", null, "The rules keep each person in canon (names, ages, places, traits); the storyteller writes who they are. Keep someone and they join the world: the story may bring them in when it fits.")),
      h("div.forge-wrap", null, formView(ctx), h("section.forge-drafts", { "aria-label": "Drafts" }, h("h2.ring-title", null, "Drafts", drafts.length ? h("span.count", null, String(drafts.length)) : null), draftsView(ctx), keptView(ctx)))));
  }
  return { id: "forge", label: "Forge", order: 65, render, visible: (ctx) => !!ctx.state };
}
