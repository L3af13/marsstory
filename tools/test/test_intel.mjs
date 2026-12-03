// Intel unit tests: merging by subject (intel.add), collapsing duplicates in old saves (migrate),
// map-worthy kinds vs talk & notes (intel.markers / intel.notes), the player's-own-spot rule, kind
// normalisation and the per-turn trim of the storyteller's intel.
// Run: node tools/test/test_intel.mjs (after node tools/gen-data.js).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createIntel, mergeIntel, collapseIntel, normAbout, normKind, sameSubject, trimTurnIntel, isMapKind } from "../../src/state/intel.js";
import { migrate } from "../../src/state/migrate.js";
import { normalizeIntel } from "../../src/story/check.js";
import { narrationRules } from "../../src/story/prompts.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const places = JSON.parse(fs.readFileSync(path.join(ROOT, "data/places.json"), "utf8"));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { console.log("  FAIL  " + m); fails++; } else if (process.env.VERBOSE) console.log("  ok    " + m); };
const mk = (time = "2110-05-02T10:00Z", location = "Corvane Arcadia, crawler yard") => {
  const st = { time, intel: [], player: { location } };
  const store = { get: () => st, mutate: (fn) => fn(st) };
  return { st, intel: createIntel({ store, places }) };
};

console.log("== subjects and kinds ==");
ok(normAbout("The Crawler Four!") === normAbout("crawler  four") && normAbout("Gaïa's Gate") === "gaia s gate", "normAbout ignores case, punctuation, accents and a leading article");
ok(normKind("crawler fleet") === "crawlerFleet" && normKind("Road Train") === "roadTrain" && normKind("people") === "person" && normKind("") === "note" && normKind("weird") === "note", "normKind maps storyteller spellings, unknown -> note");
ok(sameSubject({ about: "Crawler Four", kind: "note" }, { about: "crawler four", kind: "crawlerFleet" }), "a generic kind merges with a specific one");
ok(!sameSubject({ about: "Ash band", kind: "band" }, { about: "Ash band", kind: "garrison" }), "two specific kinds stay apart");
ok(!sameSubject({ about: "Accord squadron", kind: "fleet", ship: { name: "Resolute" } }, { about: "Accord squadron", kind: "fleet", ship: { name: "Steadfast" } }), "two named ships stay apart");
ok(normalizeIntel({ about: "x", text: "y", kind: "Crawler Fleet" }).kind === "crawlerFleet" && normalizeIntel({ about: "x", text: "y" }).kind === "note", "normalizeIntel normalises kind");
ok(isMapKind("convoy") && isMapKind("storm") && !isMapKind("person") && !isMapKind("colony") && !isMapKind("news") && !isMapKind("rumour") && !isMapKind("note"), "map-worthy kinds");

console.log("== merge ==");
{
  const a = { id: "i1", about: "Crawler Four", kind: "note", text: "Parked at the yard.", source: "told", reliability: 0.5, asOf: "2110-05-01T08:00Z", where: "Corvane Arcadia" };
  const b = { about: "crawler four", kind: "crawlerFleet", text: "Rolling north to Phlegra.", source: "seen", reliability: 0.9, asOf: "2110-05-02T08:00Z", where: "Phlegra survey camp" };
  const { item, changed } = mergeIntel(a, b);
  ok(changed && item.id === "i1" && item.text === b.text && item.source === "seen" && item.reliability === 0.9 && item.asOf === b.asOf && item.where === b.where, "a newer report wins and keeps the id");
  ok(item.kind === "crawlerFleet" && item.history === 2 && item.firstAsOf === a.asOf, "specific kind kept, history counted, first date kept");
  const old = mergeIntel(item, { ...a, text: "Old news.", asOf: "2110-04-01" });
  ok(!old.changed && old.item.text === b.text && old.item.history === 3 && old.item.firstAsOf === "2110-04-01", "an older report only counts in history");
  const same = mergeIntel(item, { ...b });
  ok(!same.changed && same.item.text === b.text, "the same text again changes nothing");
  const withMarker = mergeIntel({ ...a, kind: "convoy", marker: { view: "ground", lon: 1, lat: 2 } }, { ...b, kind: "convoy", marker: undefined });
  ok(!withMarker.item.marker, "a new place drops a stale explicit marker");
}

console.log("== intel.add ==");
{
  const { st, intel } = mk();
  const r1 = intel.add({ about: "Crawler Four", kind: "crawlerFleet", text: "At the yard.", source: "seen", reliability: 0.9, asOf: "2110-05-01T08:00Z", where: "Corvane Arcadia" });
  const r2 = intel.add({ about: "Crawler Four", kind: "crawlerFleet", text: "At the yard.", source: "seen", reliability: 0.9, asOf: "2110-05-01T09:00Z", where: "Corvane Arcadia" });
  const r3 = intel.add({ about: "crawler four", text: "Heading out tonight.", source: "told", reliability: 0.6, asOf: "2110-05-02T08:00Z" });
  ok(r1 && !r2 && r3 && st.intel.length === 1, "three reports about one subject -> one item");
  ok(st.intel[0].id === r1.id && st.intel[0].text === "Heading out tonight." && st.intel[0].kind === "crawlerFleet" && st.intel[0].history === 3, "merged item: newest text, specific kind, history 3");
  intel.add({ about: "Lauren Carter", kind: "person", text: "A medic who stitched you up.", source: "seen", reliability: 1, where: "Corvane Arcadia" });
  intel.add({ about: "Accord state colony", kind: "colony", text: "Prices are up.", source: "told", reliability: 0.5, where: "Accord state colony" });
  intel.add({ about: "Accord state colony", kind: "colony", text: "Prices are up again.", source: "told", reliability: 0.5, where: "Accord state colony" });
  intel.add({ about: "Storm over Arcadia", kind: "storm", text: "A local storm is coming.", source: "told", reliability: 0.6, where: "Corvane Arcadia" });
  intel.add({ about: "Garrison at Phlegra", kind: "garrison", text: "Forty more troops.", source: "report", reliability: 0.7, where: "Phlegra survey camp" });
  intel.add({ about: "Rumour of a raid", kind: "rumour", text: "Raiders near Bastion.", source: "rumour", reliability: 0.3, marker: { view: "ground", lon: 197, lat: 18, radiusKm: 200 } });
  ok(st.intel.length === 6, "colony duplicate merged (6 items)");
  const g = intel.markers("ground");
  ok(!g.some((m) => m.kind === "person" || m.kind === "colony"), "people and colonies without a marker get no ground marker");
  ok(g.some((m) => m.label === "Crawler Four" && m.layer === "map"), "a map-worthy item at the player's own place is still placed (clustering keeps it readable)");
  ok(g.some((m) => m.label === "Storm over Arcadia"), "a told map-worthy report about the player's own place is listed on the map");
  const n0 = st.intel.length;
  intel.add({ about: "Mars", kind: "news", text: "Corvane quota rises.", source: "news", reliability: 0.8 });
  intel.add({ about: "Mars", kind: "news", text: "Bustani roof section sealed.", source: "news", reliability: 0.8 });
  ok(st.intel.length === n0 + 2, "two different news reports about a broad subject stay separate");
  ok(g.some((m) => m.label === "Garrison at Phlegra" && m.layer === "map"), "a map-worthy report elsewhere is placed");
  const rum = g.find((m) => m.label === "Rumour of a raid");
  ok(rum && rum.layer === "notes", "a rumour with an explicit marker goes on the notes layer");
  const notes = intel.notes();
  ok(notes.length === 5 && notes.every((m) => !m.pos) && notes.some((m) => m.label === "Lauren Carter"), "notes() lists people, colonies and rumours without positions");
  const seen = intel.add({ about: "Seal breach", kind: "incident", text: "Medics carried two out.", source: "seen", reliability: 1, where: "Corvane Arcadia" });
  ok(seen && intel.markers("ground").some((m) => m.id === seen.id), "a map-worthy item seen at the player's place is placed");
  const hist = intel.markers("ground").concat(intel.notes()).find((m) => m.label === "Accord state colony");
  ok(hist && hist.history === 2, "history passed to the maps");
}

console.log("== migration collapses old duplicates ==");
{
  const base = { v: 1, player: { name: "Ines", location: "Corvane Arcadia" }, time: "2110-05-02T10:00Z" };
  const dup = (id, about, kind, text, asOf) => ({ id, about, kind, text, source: "told", reliability: 0.5, asOf, where: "Corvane Arcadia" });
  const s = migrate({ ...base, intel: [
    dup("i1", "Crawler Four", "note", "Parked.", "2110-05-01T08:00Z"), dup("i2", "Lauren Carter", "note", "Medic.", "2110-05-01T08:00Z"),
    dup("i3", "Crawler Four", "note", "Still parked.", "2110-05-01T12:00Z"), dup("i4", "Lauren Carter", "note", "Medic, tired.", "2110-05-01T12:00Z"),
    dup("i5", "crawler four", "note", "Leaving.", "2110-05-02T08:00Z"), dup("i6", "Lauren Carter", "note", "Medic, tired.", "2110-05-02T08:00Z"),
    dup("i7", "Ash band", "band", "Raiders.", "2110-04-01"),
  ] });
  ok(s.intel.length === 3, `3 subjects after migration (${s.intel.length})`);
  const c4 = s.intel.find((i) => normAbout(i.about) === "crawler four");
  ok(c4.id === "i1" && c4.text === "Leaving." && c4.history === 3, "kept the first id, the newest text and a history of 3");
  ok(JSON.stringify(migrate(s).intel) === JSON.stringify(s.intel), "migration is idempotent");
  ok(collapseIntel([]).length === 0, "empty list");
}

console.log("== storyteller trim ==");
{
  const turn = [
    { about: "Lauren Carter", kind: "person", text: "She is here." },
    { about: "Accord state colony", kind: "colony", text: "This place is busy." },
    { about: "Frontier convoy", kind: "convoy", text: "Two days out." },
    { about: "frontier convoy", kind: "convoy", text: "Two days out, again." },
    { about: "Ash band", kind: "band", text: "Raided a camp." },
    { about: "Storm", kind: "storm", text: "Coming." },
    { about: "Old news", kind: "news", text: "Known." },
  ];
  const out = trimTurnIntel(turn, { present: ["Lauren Carter"], people: [], location: "Accord state colony, market", playerName: "Ines", known: [{ about: "Old news", kind: "news", text: "Known." }], cap: 2 });
  ok(out.length === 2 && out[0].about === "Frontier convoy" && out[1].about === "Ash band", `at most 2, scene people/place/dupes/known dropped (${out.map((x) => x.about)})`);
  ok(trimTurnIntel([{ about: "Rosa", kind: "person", text: "Left for Phobos." }], { present: [], people: [] }).length === 1, "news of someone not in the scene is allowed");
  ok(/at most 2/i.test(narrationRules()) && /"kind"/.test(narrationRules()), "turn prompt limits intel and asks for a kind");
}

console.log(fails ? `\nFAILED: ${fails} of ${n}` : `test_intel: ${n} checks passed\nALL PASSED`);
process.exit(fails ? 1 : 0);
