// Boot: capabilities, data, ctx, the tab registry. See src/README.md for the extension API.
import { createHooks } from "./core/bus.js";
import { createStore } from "./core/store.js";
import { registerTab, listTabs } from "./core/tabs.js";
import { esc, h, mount } from "./core/esc.js";
import { rng } from "./core/rng.js";
import * as rules from "./rules/index.js";
import { createSampler } from "./story/sampler.js";
import { createEngine, noSection } from "./story/engine.js";
import { createIntel } from "./state/intel.js";
import { createSaves } from "./state/saves.js";
import { createApp } from "./ui/app.js";
import { toast, modal, confirmBox } from "./ui/components.js";
import { storyTab } from "./ui/story.js";
import { characterTab } from "./ui/character.js";
import { peopleTab } from "./ui/people.js";
import { journalTab } from "./ui/journal.js";
import { savesTab } from "./ui/saves.js";
import { install as installWorld } from "./world/index.js"; // Phase 2
import { install as installMaps } from "./maps/index.js"; // Phase 3
import { installLife } from "./life/index.js"; // Phase 4
import { installLeader } from "./leader/index.js"; // Phase 5: leader mode (L1)
import { installCourt } from "./leader/court/index.js"; // Phase 5: leader mode (L2), the court
import { installLeaderLife } from "./leader/life/index.js"; // Phase 5: leader mode (L4): rise, fall, the title at death
import { installRealm } from "./leader/realm/index.js"; // Phase 5: leader mode L3 (territory and relations)
import { installVehicles } from "./vehicles/index.js"; // ground and air vehicles (leader panel, person "Your vehicle")
import { installAuthor } from "./author/index.js"; // the author's tools: Nudges and Ask

export const VERSION = "0.4.0";

async function use(name, ms = 12000) {
  if (!window.claude || typeof window.claude.use !== "function") return null;
  try { return await Promise.race([window.claude.use(name), new Promise((r) => setTimeout(() => r(null), ms))]); }
  catch { return null; }
}
async function loadData() {
  const get = async (n) => { const r = await fetch(`data/${n}.json`); if (!r.ok) throw new Error(`data/${n}.json: ${r.status}`); return r.json(); };
  const [canon, places, people, factions, ships, vehicles] = await Promise.all(["canon", "places", "people", "factions", "ships", "vehicles"].map(get));
  rules.ships.setCatalog(ships); // ctx.rules.ships works from here on
  rules.vehicles.setCatalog(vehicles); // ctx.rules.vehicles likewise
  return { digest: canon.digest, sections: canon.sections, startYear: canon.startYear, places, people, factions, ships, vehicles };
}

async function boot() {
  const root = document.getElementById("app");
  mount(root, h("div.boot", null, h("div.mark", null, "RED DUST"), h("div.boot-line", null, "Opening the registry…")));
  let canon;
  try { canon = await loadData(); }
  catch (e) { mount(root, h("div.boot", null, h("div.mark", null, "RED DUST"), h("p.notice.err", null, "The game data couldn't be loaded (" + (e.message || e) + "). Reload the page."))); return; }

  const [sampleCap, db, user, downloads] = await Promise.all([use("sample"), use("db"), use("user"), use("downloads")]);
  let uid = null;
  try { uid = user && typeof user.id === "function" ? await user.id() : null; } catch { uid = null; }
  if (uid && !/^[A-Za-z0-9_\-.~:@+]{1,200}$/.test(uid)) uid = null;

  const hooks = createHooks();
  const store = createStore(null);
  const saves = createSaves({ db, uid });
  let app;
  const sampler = createSampler(sampleCap, { onBusy: () => {} });
  const ctx = {
    version: VERSION,
    get state() { return store.get(); },        // read only: write through mutate()
    mutate: (fn) => store.mutate(fn),
    subscribe: (fn) => store.subscribe(fn),
    hooks, registerTab,
    sample: sampler,
    rules, canon, rng,
    intel: null,
    ui: { toast, modal, confirm: confirmBox, refresh: () => {}, showTab: () => {}, h, esc },
    addPromptSection: noSection,
    caps: { sample: !!sampleCap, db: !!db, user: !!user, downloads: !!downloads },
    saves,
  };
  ctx.intel = createIntel({ store, places: canon.places });
  const engine = createEngine({ store, hooks, sampler, canon, intel: ctx.intel, ctx });
  ctx.story = { turn: (a) => engine.turn(a), skip: (s, i) => engine.skip(s, i), condense: (o) => engine.condense(o) };
  app = createApp({ root, ctx, saves, engine, store, hooks, caps: { downloads } });

  registerTab(storyTab(app));
  registerTab(characterTab(app));
  registerTab(peopleTab(app));
  registerTab(journalTab(app));
  registerTab(savesTab(app));

  // Later phases register themselves here, e.g. import("./world/index.js").then(m => m.install(ctx)).
  for (const install of PHASES) { try { await install(ctx); } catch (e) { console.warn("phase install failed", e); } }
  if (window.__RED_DUST_TEST__) window.__ctx = ctx; // tests only: set by the Playwright init script
  app.showTitle();
}
// Phase installers: each is (ctx) => void|Promise. Phases 2-4 append to this list in main.js.
const PHASES = [
  installWorld, // Phase 2: a living world
  installMaps, // Phase 3: the maps
  installLife, // Phase 4: life, succession and the Forge
  installLeader, // Phase 5: leader mode (SPEC §14), stage L1; after the world (its game:started seeds first)
  installCourt, // Phase 5: leader mode stage L2, the court (needs ctx.leader)
  installLeaderLife, // Phase 5: leader mode stage L4 (one continuous life): after installLeader (uses ctx.leader)
  installRealm, // Phase 5: leader mode L3 (territory and relations); after the leader (uses ctx.leader)
  installVehicles, // vehicles: colony fleets (hidden), the leader's Vehicles panel and orders, "Your vehicle" (after the leader stages)
  installAuthor, // Nudges and Ask (SPEC §15)
];

boot().catch((e) => { console.error(e); const r = document.getElementById("app"); if (r) r.textContent = "Something went wrong while starting the game. Reload the page."; });
