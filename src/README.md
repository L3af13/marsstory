# src: how the game is put together (Phase 1)

Build: `npm install && node tools/build.js` (runs `tools/gen-data.js`, bundles `src/main.js` with esbuild into one inline script in `dist/index.html`, inlines `src/styles.css`, copies `data/*.json` to `dist/data/`).
Test: `npm test` (build, `tools/test/test_rules.mjs`, then `tools/test/test_phase1.py` with Playwright and mocked capabilities; screenshots land in `tools/test/shots/`).

## Modules

| Folder | What |
| --- | --- |
| `core/` | `bus.js` hooks, `store.js` state store, `tabs.js` tab registry, `esc.js` escaping and safe DOM builder `h()`, `rng.js`, `ids.js`, `dates.js` |
| `rules/` | deterministic rules ported from `canon/source/forge_prototype.html`: `names`, `factions`, `places`, `roles`, `traits`, `skills`, `forge` (skeleton, family, circle, forge prompt/check), `backgrounds`, `jobs`, `complications`, `player` (wizard validation, build), `calendar` |
| `story/` | `sampler.js` (capability wrapper, one repair retry), `prompts.js`, `check.js` (structure, canon checks, clamps), `engine.js` (opening, turn, skip, memory condensing, applying replies) |
| `state/` | `schema.js` (v1), `migrate.js` (migrations + sanitising), `saves.js` (db/memory slots, split documents), `intel.js` (intel API) |
| `ui/` | `app.js` (screens, header, actions), `wizard.js`, tabs `story.js`, `character.js`, `people.js`, `journal.js`, `saves.js`, `components.js` (toast, modal, confirm, meter, drawer) |
| `author/` | the author's tools (SPEC §15): `nudges.js` (validation, prompt sections, reply statuses; pure), `ask.js` (the character-knowledge prompt; pure), `panels.js` (the Nudges and Ask drawers), `index.js` (installer, hooks, `ctx.author`) |

## Extension API for Phases 2-4

A phase is an installer `(ctx) => void | Promise<void>`. Add it to the `PHASES` array in `main.js`; it runs after the core tabs are registered and before the title screen shows. Do not edit other phases' files.

### `ctx`

| Member | Type | Notes |
| --- | --- | --- |
| `ctx.state` | getter | The live save object (schema v1, SPEC §6) or `null` before a game is loaded. Treat it as read-only. |
| `ctx.mutate(fn)` | `(draft) => any` | The only way to write state. `fn` receives the live state; subscribers (and the UI) are notified once afterwards. Nested calls notify once. |
| `ctx.subscribe(fn)` | returns unsubscribe | Called after every mutate and when a save is loaded/replaced. |
| `ctx.hooks` | `{on(name, fn) -> off, off(name, fn), emit(name, payload)}` | Handlers may be async; `emit` awaits them in order. A throwing handler is logged and skipped. |
| `ctx.registerTab(def)` | | `{id, label, order, render(el, ctx), visible(ctx)}`. Core orders: Story 10, Character 20, People 30, Journal 40, Saves 90. Suggested: Map 50, System 60, Forge 70. `render` gets an empty element and must build it with `h()`/`textContent` only. |
| `ctx.sample` | wrapped sampler | `available` (bool), `busy`, `json(input, opts)`, `text(input, opts)`, `jsonChecked(input, opts, validate)` → `{out, warnings}` (validate returns a list of problems; at most one repair retry). Defaults: `modelTier: "default"`, `cache: false`. Rejections are `StoryError` with `.code` (`not_granted`, `rate_limited`, `unavailable`, `malformed`, `busy`). Never loop on errors. |
| `ctx.addPromptSection(title, text)` | | Valid only inside a `turn:before` handler (also passed as `payload.addPromptSection`). Sections appear in the prompt after the intel section, before the player's action. Title ≤ 80 chars, text ≤ 6000. |
| `ctx.rules` | namespace | `factions, places, roles, traits, skills, names, forge, backgrounds, jobs, complications, player, calendar, ships`. |
| `ctx.canon` | object | `{digest, sections: {bibleHeading: text}, startYear, places, people, factions, ships}` from `data/*.json` (`ships` = `canon/ships.json`). `places[i].hidden` holds colony stats that must never be shown in the UI. |
| `ctx.intel` | intel API | `add({about, kind, text, source, reliability, asOf, where, marker, ship?: {name, class, owner}})` (merges into the item about the same subject, normalised `about` + compatible kind: the newer report wins, `history` counts merges; returns the new or changed item, or null), `notes()` (talk & notes items: people, colonies, news, rumours, no positions), `query({about, kind, near, source, since, limit})`, `markers(view)` → `[{id, pos:{lon,lat}, style:"solid"|"point"|"fuzzy", ageDays, reliability, label, text, kind, asOf, layer:"map"|"notes", history?}]`. Only map-worthy kinds (`MAP_KINDS`: fleet, convoy, garrison, band, crawlerFleet, roadTrain, storm, incident, station, tanker, ship) resolve `where` against `canon.places` coords, and never onto the player's own place unless `source: "seen"`; people, colonies, news and rumours appear only with an explicit `marker` (layer "notes"). Set `marker: {pos, view, kind}` for anything else (e.g. `view: "system"`). |
| `ctx.ui` | | `toast(text, {kind:"info"|"err", ms})`, `modal({title, body, actions:[{label, kind, onClick, close}], wide})`, `confirm(text, {title, ok, cancel, danger})` → Promise<bool>, `refresh()`, `showTab(id)`, `h`, `esc`. |
| `ctx.story` | | `turn(action)`, `skip("week"|"month"|"season", intent)`, `condense({force})`. |
| `ctx.saves` | | `{mode: "db"|"memory", list(), save(state, slotId?), load(slotId), remove(slotId)}`. |
| `ctx.caps` | | `{sample, db, user, downloads}` booleans. |
| `ctx.rng` | | `seed(n)`, `next()`, `int(a,b)`, `pick(arr)`, `chance(p)`, `shuffle(arr)`, `weighted(list, wFn)`. |

### Hooks emitted by Phase 1

| Hook | Payload | When |
| --- | --- | --- |
| `game:started` | `{state}` | A new character was created and the circle forged, before the opening call. |
| `turn:before` | `{kind: "opening"|"turn"|"skip", action, span?, state, addPromptSection}` | Before every storyteller call that advances the story. Add context; do not mutate time here. |
| `turn:after` | `{kind, action, reply, state}` | After the reply has been applied (state already updated). `reply` is the normalised turn (`narration, elapsed, location, present, choices, statChanges, skillChanges, people, facts, intel, nudges, journal, death`; `nudges` is `[{id, status: "progress"|"fulfilled"|"bent", note}]`, `[]` when absent). The core autosaves on this hook. |
| `time:advanced` | `{from, to, months: ["YYYY-MM", ...], reason: "opening"|"turn"|"skip"}` | After any change of `state.time`, before `turn:after`. `months` lists month boundaries crossed: Phase 2 runs one world turn per entry. |
| `save:loaded` | `{state, slotId, imported?}` | After a save is loaded from a slot or imported. |
| `succession:done` (Phase 4) | `{from, to, state}` | After an heir took over: `from` is the dead player's sheet, `to` the new player; the bridging scene is applied (it also emits `turn:before`/`time:advanced`/`turn:after` with `kind`/`reason` `"succession"`). |
| `forge:kept` (Phase 4) | `{people, state}` | People kept in the Forge tab were added to `state.people` (`forged: true`, `introduced: false` until the story names them). |
| `world:before` (Phase 2) | `{month, key, state, addPromptSection}` | Before each model world turn (`world/index.js` `runMonth`). Sections go into the world-turn prompt before THE PLAYER (title ≤ 80, text ≤ 6000). Used by the author's world-scope nudges. |
| `world:after` (Phase 2) | `{month, key, source: "model"|"drift", reply, state}` | After a world turn was applied. `reply` is the raw reply (validated, not normalised): read optional fields defensively. |
| `character:died` | `{cause, player, state}` | After a turn in which the storyteller returned `death` or health reached 0. `state.player.alive` is already false. Phase 4 handles succession; with no handler the Story tab shows an end notice. |

### Rules for every phase

- Fog of war: never render `trueAttitude`, `agenda`, `secrets`, `state.world`, `facts`, colony `hidden` stats or clock values. `state.nudges` is shown only in the Nudges panel (never in the journal, chronicle, log, people, maps or any export but the full save). The People tab reads people only through `visiblePerson()` in `ui/people.js`.
- All model and save text goes in with `textContent` / `h()` children / `esc()`. `h()` never parses markup.
- Hidden state lives in `state.world` (schema v1 placeholders exist: `pressures`, `colonies`, `powers`, `clocks`, `entities`, `events`).
- New people go through `rules/forge.js` (`skeleton()`), then the storyteller's text is merged in; names must not collide (`env.people` + `names.uniqueName`).

## Phase 3: maps (`src/maps/`)

| File | What |
| --- | --- |
| `index.js` | installer: tabs `map` ("Mars", order 50) and `system` ("System", order 55); sets `ctx.maps = {orbits, preload}` |
| `orbits.js` | pure orbital maths (JPL mean elements, J2000): `positions(date)`, `bodyAt`, `phaseAngle`, `elongation`, `earthMarsDistance(date)` → `{au, km, lightMin, lightSec}`, `nextTransferWindow(date)` / `nextReturnWindow(date)` → `{opens, optimum, closes, arrive, transitDays, open}`, `isSilence(date)`, `nextSilence(date)` → `{starts, ends, conjunction, days, now}`, `nextOpposition`, `oppositions(from, n)`, `conjunctions(from, n)`, `orbitPath` |
| `ground.js` | the survey chart: atlas (from `dist/data/atlas.json` + `dist/mars.jpg`), intel markers, player position, district/settlement cards, layers |
| `system.js` | the heliocentric plot, Mars and Earth–Luna close-ups, route arcs, display-only time scrubber |
| `marks.js` | marker glyphs and colours per intel kind, age/source/reliability wording |

`rules/calendar.js` keeps its Phase 1 API (`nextWindow`, `nextSilence`, `inSilence`, `inWindow`, `CALENDAR`) and now computes from `orbits.js`; it adds `nextReturnWindow`, `earthMarsDistance`, `lightLagMinutes`, `nextOpposition`.

Intel markers (Phase 2 writes these in `intel.add({..., marker})`):
- ground: `{view: "ground", lon: 0-360 E, lat, radiusKm?}`; or no marker and a `where` naming a canon place.
- system: `{view: "system", body?: "Earth"|"Luna"|"Mars"|"Phobos"|"Deimos"|"Ceres"|"Vesta"|"Scar", route?: {from, to, depart: "YYYY-MM-DD", arrive: "YYYY-MM-DD"}}`.
- `kind` picks the icon: fleet, convoy, garrison, band, crawlerFleet, roadTrain, storm, incident, station, tanker, news, rumour, person, colony (anything else gets a plain dot).
- Map-worthy kinds go on the Intel layer; person, colony, news and rumour items (and unknown kinds) are "Talk & notes": no ground marker from `where`, an explicit marker only on the Talk & notes layer (off by default), and listed under "Talk & notes" in the side panel.
- The ground map clusters markers closer than 28 px on screen into a count badge: clicking it zooms in when that separates them, else lists them on the card. Names show only for the selected marker, on hover/focus, and for lone markers when well zoomed in; never at whole-planet zoom (only YOU). Ages live on the card and tooltip.
- `source` picks the style: seen → solid, report/news → point with date, told/rumour/undercurrent → fuzzy (a translucent area of `radiusKm`, or a size from reliability). Markers fade with age.

The maps never read `state.world`; `tools/build.js` strips the colony stats `places.json` keeps hidden from the atlas it ships.

## Spacecraft (`src/rules/ships.js`, `src/world/fleet.js`)

`tools/gen-data.js` copies `canon/ships.json` to `data/ships.json` (the page fetches it at boot and calls `ships.setCatalog()`) and adds a SPACECRAFT block (doctrine, travel, one entry per class; at most 1.2 KB) to the canon digest every prompt carries.

`ctx.rules.ships`:
- `makeShip({owner, cls, variant?, condition?, rng, taken?, state?, name?})` → `{id, name, class, tier, variant, owner, drive, armor, modules[], craft{Cutter, Lancer, Dropship}, condition, crew, size, note, cover?}`. `owner` is a power id or a canon name; `ownerName(owner)` maps it to a naming pool (Accord, Compact, House Corvane, Federation, League, Concord, Frontier Lines, Bastion Defense, Varuna; else Independent). Names come from that pool, unique across `taken` and every ship in `state.world` (then "Name II", ...); famous names are reserved unless passed as `name`. Throws on an unknown class or one the owner can't own (`canOwn(owner, cls)`, `CLASS_OWNERS`).
- `publicShip(ship)` → `{name, class, owner}` as outsiders see it (a Q-ship's class is its cover, "Hauler"). `kindForClass(cls)` → map kind (`convoy`, `tanker`, `ship`, `fleet`); `transitDays(cls, hohmann)`; `GROUND_CLASSES` (only landers, dropships, drop pods land).
- Doctrine: `torchBreach(text)`, `scarBreach(text)`, `doctrineBreaches(texts)` → `[{rule: "torch"|"scar", text}]`, `deliberateBreach(item)` reads `item.breach = {rule, cause}`. Used by `story/check.js` (narration, one repair retry) and the world turn.

World (Phase 2): `world/fleet.js` seeds one `state.world.entities[ship.id]` per ship (`{kind, owner: powerId, label, group, ship, body|pos, route?, escort?, famous?, secret?}`), keeps the Frontier convoy escort with the current convoy, builds the compact FLEET ROSTER for the world-turn prompt, and `publicShipIntel()` gives the day-one public items (Taishan, the Accord squadron, Weather Gauge). World turns may move ships by id (dropship landings to a surface place, interdictions, boardings, courier runs), create ships with `entities[].ship = {class, variant?}`, and declare an infamous breach with `events[].breach`. Undeclared doctrine breaches and warships sent to the surface are flagged for the one repair retry, then dropped. Leaks about a ship carry `ship` (public face) and name it with its class; the maps show it from the intel only (`marker.ship` via `intel.markers()`).

## The author's tools (`src/author/`, SPEC §15)

Installed last in `PHASES` (`installAuthor`). State: `state.nudges` and `state.asks` (schema v1 fields, sanitised in `migrate.js`; saved in the `meta` part).

- **Nudges** `[{id, text ≤300, timing: "soon"|"eventually", strength: "hint"|"firm", scope: "story"|"world", created, createdAt, turn, status: "active"|"fulfilled"|"cancelled", note, noteFrom: "story"|"world", bent, progress, done?}]`, at most 12 active, 40 kept.
  - `turn:before`: `storySection()` adds "Author's nudges (out of character; the character must never learn of these)" (split into "…, continued" sections when the list is long, so nothing is cut at 6000 chars). Reply field `nudges` (see `turn:after`) is applied on `turn:after`: `fulfilled` closes the nudge, `bent` keeps it active with the note, `progress` counts.
  - `world:before`: world-scope nudges only, as "Author's nudges (out of character)". `world:after` (model turns only) applies statuses, but replaces the world turn's own note with a generic line (`WORLD_NOTES`): the world turn sees hidden state, so its words are never shown.
- **Ask** `state.asks` `[{id, t, q, answer, sources[], unknown, howToFindOut, pinned}]`, capped at 30. `askPrompt()` reads only: the player sheet (numbers the Character tab shows), journal, chronicle, the last 6 story entries, people through `visiblePerson()`, intel with source and age, place and date, and common knowledge (canon digest, public place data, public figures). Never `state.world`, `state.facts`, hidden person fields or nudges. Quick tier, `jsonChecked` with one repair retry; no hooks, no time; only `state.asks` changes (and the journal on "Pin to journal": `"Noted: …"`).
- `ctx.author`: `openNudges()`, `openAsk()`, `activeCount()`, `add({text, timing, strength, scope})` → `{nudge}|{error}`, `cancel(id)`, `ask(question)` → answer or `{error}`, `pin(askId)`. Ctrl+/ opens Ask on the Story screen.
- UI: `drawer()` in `ui/components.js` (side panel; bottom sheet under 640 px), appended to `document.body` so story redraws don't touch it.

## Leader mode, stage L1 (`src/leader/`, SPEC §14)

Installed after Phase 4 and before the author's tools (`installLeader`): its `game:started` handler runs after Phase 2 has seeded the world.

| File | What |
| --- | --- |
| `data.js` | the ten major colonies as a leader holds them (`COLONIES`: power id, forces, backer, canon leader options, canon seat fills, starting treasury/debt, quota share), `SEATS` / `FAMILY_SEATS`, `LEADER_BACKGROUNDS` (wizard variant), `LEADER_LIMITS` (monthly clamps) |
| `state.js` | pure: `makeLeader()`, `ensureColonyEconomy()`, `budget()`, `chain()` / `chainStep()`, clamps, `updateProjects()`, `seatCouncil()`, `councilList()`, `colonyView()` (the ONLY dashboard source), `sanitizeLeader()` |
| `prompts.js` | pure: `briefingPrompt()` (first briefing), `resolvePrompt()` (the combined monthly call), `RESOLVE_FORMAT`, `resolveProblems()` (one repair retry), `normalizeResolution()`, `rulesBriefing()` (no storyteller) |
| `apply.js` | pure: `applyResolution()` (world turn via `world/turn.js` `applyWorldTurn`, colony deltas, chain, books, projects, legitimacy, outcomes, briefing, letters, scenes, chronicle, +1 month), `leaderProfile()`, `reportIntel()`, `deliverLetters()` |
| `decrees.js`, `knowledge.js` | decree suggestions; `leaderKnowledge()` / `visibleCouncil()` (what the leader legitimately knows: used by Ask) |
| `ui.js`, `styles.js`, `index.js` | setup screen, Briefing (order 5) / Orders (6) / Colony (7) tabs, scene banner; injected CSS; installer and `ctx.leader` |

### Ownership of state

- `state.mode`: `"person"` (default; old saves) or `"leader"`. `state.leader` is `null` in person mode.
- The leader's colony numbers live in `state.world.colonies[colony]` (single source of truth; hidden for every other colony): Phase 2 `stats` plus `stats.waterReserveDays`, `stats.powerPct`, `economy {treasury, debt, quota, income, spending}`, `projects [{id, name, months, progress, cost, status: active|done|stalled|abandoned, started, finished?, note}]`. Only `colonyView(state)` reads them for the UI, and only for the leader's own colony.
- `state.leader` (ruler, not colony): `{v, colony, power, title, since, backer {id, name, earth}, notable, background, displaced[], month: "YYYY-MM" (being played), turns, seeded, legitimacy {people, backer}, council {seatId: personId}, orders [{id, text, from: player|decree|carried, decree?}], briefing {month, made, source: model|rules, chronicle, reports [{seat, personId, name, title, text, items}], envoys [{from, text}], extra [{title, by, text}]}, letters [{id, from, text, sent, arrived, earth}], history [{month, chronicle, outcomes [{n, text, status, reason}], legitimacy, deltas, notes}], scenes [{id, month, title, kind, setup, where, who, status: offered|playing|played|set aside, outcome, fed}], scene {id, logStart, startedAt}|null}` plus HIDDEN bookkeeping never rendered: `pendingLetters [{…, deliverAt, quotaChange}]`, `seeds []`, `truth [{month, by, about, apparent, reliability, figure?}]` (what a report bent: for later scandals). Unknown fields added by later stages survive `sanitizeLeader()`.
- Council members are ordinary `state.people` entries (`ring: "circle"`, `seat`, `relation: "council: …"`) with HIDDEN `court {competence 1-10, loyalty 0-100, ambition 0-100}`, `trueAttitude`, `agenda`, `secrets`. The UI shows them only through `visibleCouncil()` (seat, title, name, apparent manner) or `visiblePerson()`.
- Intel items may carry `by` (who reported it: the council member's name). Report items are `source: "report"` with reliability from competence only; disloyalty lowers only the hidden `truth` record.

### The monthly call (one per month)

`End month` → `leader:resolve:before` → `world:before` (with `leader: true`) → ONE `sample.jsonChecked(resolvePrompt(...))` (one repair retry) → `applyResolution` in one `mutate` (sets `world.lastTurn = key` first-class, so Phase 2 never runs that month) → intel → `world:after` (`source: "leader"`; the author's world handler ignores it) → `leader:resolve:after` → `time:advanced` (`reason: "leader"`; Phase 2's handler only delivers pending intel in leader mode) → `leader:briefing` → `leader:month` → autosave. Reply format: `RESOLVE_FORMAT` in `prompts.js` (`chronicle`, `orders [{n, status, reason}]`, `colony` deltas, `legitimacy {people, backer, why}`, `projects`, `world` = Phase 2 `WORLD_FORMAT` for every OTHER power, `briefing {reports, letters, envoys}`, `seeds`, `scenes`, optional `nudges`). The player's power never gets world moves and its colony is stripped from `world.colonies`. Prompt ≈ 47 KB with the full canon digest (powers trimmed to 3 goals, 160-char plans, 2 recent moves).

### Hooks (leader mode)

| Hook | Payload | When / use |
| --- | --- | --- |
| `leader:resolve:before` | `{month, key, state, orders, addPromptSection(title, text), addOrderContext(text)}` | Before the combined call. Sections go before the orders (≤ 6000 chars each); order context lines go under the orders. L2: court intrigues; L3: districts and relations sections. |
| `leader:resolve:after` | `{month, key, result, state}` | After the month was applied. `result` is the normalised reply (read extra fields from it defensively: later stages may ask for their own fields in their prompt sections). |
| `leader:briefing` | `{month, state, briefing, addSection({title, by, text})}` | After a new briefing is installed (first briefing and every month). Sections show on the Briefing tab (≤ 8). |
| `leader:month` | `{month, key, state, legitimacy, notes}` | Last, after the save is current. L4: removal when `legitDanger()`, mode transitions. |

### Registries (`ctx.leader`)

- `registerDecrees(fn)`: `fn(view, state) => [{id, label, text, weight?}]`; `suggestDecrees()` merges and shows the top 4-6.
- `registerPanel({id, title, order, render(el, ctx, view)})`: extra cards on the Colony tab (render with `h()` only; `view` is `colonyView()`).
- `registerSeat({id, title, short?, role?, focus?})`: an extra council seat (spymaster, Undercurrent contact). New games seat it; `councilList(state, extraSeats)` lists it; the prompts ask for its report. L2 also owns appoint/dismiss (write `state.leader.council` and the person's `court`).
- Also: `view()`, `council()`, `addOrder(text, {from, decree})`, `updateOrder`, `removeOrder`, `decrees()`, `endMonth()` (busy-wrapped), `resolveMonth()` (raw), `playScene(id)`, `setAside(id)`, `endScene()`, `start({colony, notableName | draft})`, `wizardVariant(colony)`, `extraSeats()`.

### Where later stages plug in

- **L2 court**: `registerSeat`, `leader:briefing` sections, `leader:resolve:before` for intrigue context, `state.leader.truth` for scandal reveals, people's `court` numbers.
- **L3 territory and relations**: districts belong in `state.world` (e.g. `world.districts {id: {stage: surveyed|claimed|held|settled, holder, …}}`) so they exist without a leader; the Realm view reads them through intel plus the leader's own holdings. Relations as the envoys read them go in `state.leader.relations` (visible) while the true attitudes stay in `world.pressures`. Prompt sections via `leader:resolve:before`; decrees (survey, claim, outpost, road) via `registerDecrees`; a Realm/Relations tab via `registerTab` with `visible: ctx.state?.mode === "leader"`.
- **L4 transitions**: switch `state.mode` and build or drop `state.leader` (`makeLeader`, `ensureColonyEconomy`, `seatCouncil`); `leader:month` for removal; `character:died` / `succession:done` for the title passing to an heir. The Story tab is visible in leader mode only while `state.leader.scene` is set; core `engine.startGame(player, {setup, circle: false})` and `ctx.game.start(player, {setup, circle, tab, opening})` start games in any mode; `ctx.game.addMode({id, kicker, label, blurb, start})` adds a title-screen choice.

Core changes for leader mode: `schema.js` (`mode`, `leader`), `migrate.js` (`sanitizeLeader`, intel `by`), `intel.js` (`by`), `engine.startGame` options, `app.js` (title modes, `ctx.game`), `story.js` (visibility, scene banner, no skip-ahead for leaders), `wizard.js` (`variant`), `world/index.js` (no world turn on `time:advanced` in leader mode), `author/` (leader hooks; Ask reads `leaderKnowledge()`; Ctrl+/ on leader screens).

## Leader mode, stage L2: the court (`src/leader/court/`, SPEC §14)

Installed right after `installLeader` (`installCourt` in `PHASES`; needs `ctx.leader`).

| File | What |
| --- | --- |
| `rules.js` | pure: the record (`makeCourt`, `sanitizeCourt`, `ensureCourt`), `visibleCourt()` (the ONLY source for the Court tab), action texts and checks, `courtPrompt()` (report bias, court rules, `COURT_FORMAT`, per-action order context, pre-rolled investigation findings), `normalizeCourt()`, `resolveActions()`, `applyCourtReply()`, `driftMonth()` (drift, subornation, plots, betrayals), `checkFigures()` (report figures vs the leader's own ledgers), `challenge()` / `decline()` / `duelSection()` |
| `index.js` | installer, hooks, `ctx.court` |
| `ui.js`, `styles.js` | the Court tab (order 8) and its dialogs; injected CSS |

### State

`state.leader.court` (survives `sanitizeLeader()`; re-sanitised on `save:loaded`): `{v, tenure {personId: date}, actions [pending business: {id, type: appoint|dismiss|reward|oath|investigate|marriage|champion, seat, personId, name, marks, depth, a, b, orderId, month}], done [{id, type, month, status, line}], events [court record: {id, month, t, kind, personId, title, text, brief}], perceived {personId: {matched, wrong}}, checked [], champion {personId, name, since}|null, marriages [{id, a, b {personId, name, house}, month, status}], oaths {personId: date}, rewards {personId: marks}, duels [{id, sceneId, by, byId, against, againstId, toward: leader|other, terms {to: first blood|yield|death, stakes, champions}, fighter: leader|champion, status: pending|fighting|fought|declined, outcome, month}], candidates [personId], hidden {plots [{id, personId, kind: conspire|embezzle|leak|defect, clock, max, power, started, exposed}], suborned {personId: powerId}}}`. Everything except `hidden` is what the leader knows. Members' hidden numbers stay on the person (`court`, `trueAttitude`, `agenda`, `secrets`); forged candidates are `forged: false` (never in the Forge tab, whose dossier shows secrets) with `courtCandidate`, and keep only their public face in `forge {backstory, reputation}`. `state.leader.truth` may now carry `bent {reported, true, omitted}`. Optional seats live in `leader/data.js` `OPTIONAL_SEATS` (never seated at the start; `councilList()` titles them).

### Flow

- Court business: `ctx.court.queue(action)` → an order line (`ctx.leader.addOrder`, `from: "decree"`, `decree: "court:<id>"`) + the structured action. Decrees `court-<reward|investigate|oath>-<seat>` (from `registerDecrees`) become actions at resolution.
- `leader:resolve:before`: unanswered challenges lapse (the champion fights off-stage, or it counts as refused), section "The court (hidden)" (`courtPrompt`), one order-context line per action (`- court action [id] type (order n): …`) and per duel (`- court duel [id] …`).
- The combined reply may carry `court` (`COURT_FORMAT`); L1's `normalizeResolution` now passes the whole reply as `result.raw`. `leader:resolve:after`: `applyCourtReply` → `resolveActions` (by each order's outcome; ongoing business follows the carried order) → the storyteller's duels, betrayals, challenges → `driftMonth` → events, journal, intel.
- `leader:briefing`: report figures about the leader's own colony are checked against the ledgers (perceived reliability; a mismatch is a court-record entry); this month's revelations, betrayals and challenges become briefing sections (`Court: …`).
- Duels: `ctx.court.fight(duelId, "leader"|"champion")` → `ctx.leader.playScene`; `turn:before` adds "The duel" (terms, fighters' blades); `ctx.leader.endScene` is wrapped to settle the duel. Saints decline (no scene).

`ctx.court`: `view()`, `queue(action)` → `{action}|{error}`, `cancel(id)`, `findCandidate(seatId|"champion")` → person id, `adoptCanon(name)`, `challenge(personId, terms)`, `fight(duelId, fighter)`, `decline(duelId)`, `decrees()`, `queueDecree(id)`, `known()`, `household()`, `canonChampions()`, `candidates()`, `investigator(personId)`, `seats()`.


## Leader mode, stage L4: one continuous life (`src/leader/life/`)

Installed right after `installLeader` (`installLeaderLife`; it uses `ctx.leader`).

| File | What |
| --- | --- |
| `rules.js` | pure: `officeKind()` (house/bloc/company/elected/church), `REMOVAL` thresholds, `removalCheck()`, `removalHow()`, `storyRemoval()`, `removalAuthor()`, `chooseSuccessor()`, `TITLE_RULES` + `titleDecision()`, `normalizeOffice()`, `RISE_MIN` + `risePlausible()`, `riseLegitimacy()`, `currentHolder()`, `officeLines()` |
| `transitions.js` | pure state changes inside `mutate`: `applyRise()`, `applyFall()`, `applyTitlePassed()`, `applyTitleLost()`, `archiveOffice()`, `seatFromCircle()`, `installHolder()`, `materializeSuccessor()` |
| `prompts.js` | `officeSection()` (person turn:before), `removalSection()` (leader:resolve:before), `titleSection()` (Phase 4 bridging call), `fallPrompt()` / `fallProblems()` / `normalizeFall()` (the fall's ONE bridging call, mark `THE FALL FROM OFFICE`) |
| `screens.js`, `styles.js`, `index.js` | the transition overlay (`.tr-screen`: rise, fall, fallen, title, name), CSS, installer and `ctx.leaderLife` |

State added (all survive save/load; `sanitizeL4()` cleans them on `save:loaded`):
- `state.leader.crisis {people, backer}` (consecutive months under the line), `warning` (shown on the Briefing), `rise {how, event, from, month}`, `removal {how, side, why, by, month, source, successor {name, title, canon, how, personId?, forged?}}|null` (pending fall: the screen reopens on load).
- `state.meta.offices [{name, title, colony, from, to, end, how, months}]` (visible history), `state.meta.leaderArchive [{name, colony, title, since, to, end, legitimacy, months [{month, chronicle}], council [{seat, name}]}]` (no hidden bookkeeping).
- `state.world.offices {colony: {holder, title, since, how}}` (who holds each office when it changed in this game; `currentHolder()` falls back to canon). `world.powers[id].leaders[0]` is kept in step.
- Reply fields: person turn `office` (passed through raw by `story/check.js normalizeTurn`), monthly `removal` (passed through raw by `leader/prompts.js normalizeResolution`).

Hooks emitted: `leader:rose {office, state}`, `leader:fell {office, removal, holder, state}`, `leader:title {passed, heir, holder, decision, state}`. The fall also emits `turn:before`/`time:advanced`/`turn:after` with kind/reason `"fall"`.

`ctx.leaderLife`: `rules`, `screen`, `rise(office)`, `fall()`, `remove(how, why)` (force a removal), `titleNote(cand)` (used by Phase 4's confirm view). `ctx.leader.firstBriefing()` was added to L1's API for the rise.

Edits outside the folder: `main.js` (PHASES), `story/check.js` (`office`), `leader/prompts.js` (`removal`), `leader/index.js` (`firstBriefing`), `ui/character.js` + `ui/journal.js` (office lines), `life/screens.js` (title note), `tools/test/mock_claude.js` (one delimited L4 block in `reply()`, one for `l4Office`/`l4Fall`).

## Leader mode, stage L3: territory and relations (`src/leader/realm/`, SPEC §14)

Installed right after `installLeader` (`installRealm`). Uses only L1's extension points plus one additive registry in the maps (`ctx.maps.addOverlay`).

| File | What |
| --- | --- |
| `data.js` | game rules: atlas owner → power, reach (km), costs, registries (accord = Chryse, federation = Jezero), treaty types, honour costs, attitude words |
| `territory.js` | pure: atlas `districtIndex()`, `seedDistricts()` (canon holdings; Phlegra contested by compact and corvane, Deuteronilus by rival camps, Medusae lawless), `anchorsFor`/`reachOf` (no teleporting), `validateChange()`, `applyChange()`, `applyWorldDistricts()`, `roadCheck()`, `realmView()` (the ONLY UI source: public record + the leader's own surveys/plans) |
| `relations.js` | pure: `dealPowers()`, hidden `seedAttitudes`/`shiftAttitude`, `readAttitude` (blurred word + level 0-4), `ensureRelations`, treaties (`proposeTreaty`, `answerTreaty`, `breakTreaty` with honour costs), Earth letters (`sendEarthLetter`: waits out the Silence, months each way), `cleanDiplomacy()` |
| `orders.js` | structured orders: decree ids `realm:<action>:<arg>[:<arg>]` (`parseRealm`, `decreeOf`), `checkOrder()` (why not), `orderText()`, `contextLine()` |
| `month.js` | the combined call's sections (`leaderSections`), person-mode `worldTerritorySection`, `applyRealmMonth()` (orders by status, other powers' district changes, diplomacy answers, costs, duels, letters), `finishProjects()` (finished outposts hold ground, roads open) |
| `ui.js`, `styles.js`, `index.js` | Realm overlay + district card, Relations tab (order 9), installer, `ctx.leader.realm` |

### State

- `state.world.districts {id: {holder, stage: claimed|held|settled|null, claimants[], since, contested, camps?, lawless?, registry, outpost?, log[] (public), surveys[] (HIDDEN), planned[] (HIDDEN)}}`, `state.world.districtsSeeded`, `state.world.roads [{a, b, power, since}]`. Exist in every mode. "surveyed" is the surveying power's own stage.
- `state.world.attitudes {from: {to: 0-100}}`: HIDDEN true attitudes toward the leader's power (colony pairs shift `colonyRelations` too).
- `state.leader.relations {powerId: {attitude {word, level, asOf, source, note}, treaties [{id, type, with, since, terms, status, note}], envoy, lastContact, dealings[]}}` (visible); `state.leader.realm {outbox [...letters to Earth], duels [...], rejected [...]}`.

### The month

- `leader:resolve:before`: sections "The leader's realm (districts)" and "Relations (hidden)" (true attitudes, letters due on Earth), and one `REALM ORDER n: …` order-context line per structured order (flagged `NOT POSSIBLE` when the game would refuse it).
- Reply: optional `world.districts [{district, power, action, registry, secret, justified}]` and `world.diplomacy [{power, about, answer, treaty, letter, terms, reason, text, quotaChange, shift}]` (inside `world`, so `normalizeResolution` keeps them).
- `leader:resolve:after`: the game applies the leader's own orders from their status (the model never moves the leader's ground, except a pending duel's `win`), validates other powers' changes (reach, Earth, home ground, lawless, one per district, at most 6), records answers, charges costs, applies honour costs (broken treaty: people −3, backer −3/−8, renown −5; force without just cause: people −2, backer −4), notes everything in the month's history notes, adds registry notices as intel.
- Person mode: `world:before` adds a Territory section; `world:after` (model turns) applies `reply.districts` the same way.

## Vehicles (`src/rules/vehicles.js`, `src/vehicles/`)

Installed after the leader stages, before the author's tools (`installVehicles`). Catalog: `canon/vehicles.json` → `data/vehicles.json` (classes from the bible's "Industry and vehicles", assignments, conditions, colony defaults, rules), loaded at boot into `ctx.rules.vehicles.setCatalog()`. Landers and dropships stay spacecraft.

| File | What |
| --- | --- |
| `rules/vehicles.js` | pure: `parseVehicles()` (canon strings), `seedColony()` / `ensureFleets()` / `sanitizeFleet()`, `settle()` (invariants), `capacities()`, `wear()`, `selfMaintain()`, `assess()` (ratios + summary lines), `applyEffects()` (the formula, OPEN_QUESTIONS "Vehicles"), structured orders (`parseOrder`, `decreeOf`, `checkOrder`, `orderText`, `quote`, `repairPlan`, `earthDelivery`), `cleanReply()` / `applyReply()` (the storyteller's clamps), `applyWorld()` (other colonies) |
| `vehicles/leader.js` | `fleetView()` (the ONLY UI source: the leader's own colony), `leaderSection()` (≈1.2 KB), `contextLine()`, `applyVehicleMonth()`, `progressJobs()`, `applyOrders()`, `worldWear()`, `vehicleDecrees()`, `ownMarkers()` |
| `vehicles/person.js` | `jobVehicle()`, `storyName()`, `makeVehicle()`, `personSection()` (≈0.4 KB), `applyTurnVehicle()`, `visibleVehicle()`, `sanitizeVehicle()` |
| `vehicles/ui.js`, `styles.js`, `index.js` | the Vehicles panel (Colony tab, `registerPanel`, with an order builder), "Your vehicle" (Character tab), CSS, installer and `ctx.vehicles` |

State:
- `state.world.colonies[c].vehicles [{type, count, condition {new, worn, patched, broken}, assigned {ice, hauling, patrol, construction, survey, lift, transport, idle, repair}, stormRated?}]` and `.fleet {v, base {ice, hauling, patrol, deuterium}, hired[], unparsed[], repairs[], deliveries[], builds[], lent[], log[]}` for every major colony, HIDDEN except the leader's own. Seeded on `game:started`, on load when missing.
- `state.player.vehicle {name, type, condition, crew [personId], notes, since, source, lost?, history[]}` (person mode).

Leader month: decree ids `veh:move|repair|buy|build|lend|rent|sell:<type>:<n>[:…]` (≤ 40 chars). `leader:resolve:before` adds "Vehicles (the leader's own fleet)" and one `VEHICLE ORDER n: …` context line per order (`NOT POSSIBLE` flagged). The reply may carry top-level `vehicles {losses, damaged, salvage}` (read from `result.raw`, clamped) and `world.vehicles [{colony, type, n, why}]` (|n| ≤ 2, never the leader's colony). `leader:resolve:after`: scheduled jobs → orders by status (partial = half) → the storyteller's changes → other colonies → wear (all fleets) → effects on the colony; notes go to the month's history; carried copies of applied orders are dropped; "seen" intel markers (`Your road train (…)`, `Your crawlers on the ice`, `Your patrol`) are refreshed.

Person mode: `world:before` adds a one-line "Vehicles (hidden)" section, `world:after` applies `reply.vehicles` and wear. `turn:before` creates the vehicle when the job implies one (old saves: on load if the story mentions the machine, else at the next turn) and adds "Your vehicle (optional reply field)"; the reply's `vehicle` (passed raw by `story/check.js normalizeTurn`) is applied on `turn:after`.

Edits outside the folders: `main.js` (data + PHASES), `rules/index.js`, `story/check.js` (`vehicle`), `ui/character.js` (the card), `ui/app.js` (refresh no longer throws restoring focus on a number input), `tools/gen-data.js`, `tools/test/mock_claude.js` (one delimited vehicles block).
