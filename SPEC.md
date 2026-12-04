# Mars Story: design spec

The working title is "Red Dust", a placeholder. This spec is the contract that every phase builds against. If code and spec disagree, change the spec first, with the owner's approval.

## 1. What it is

This is an in-depth, Claude-narrated story game set on Mars around 2110, during "the Settling".

- The player creates one character, who may be a nobody, such as a hand on a crawler crew.
- The story follows that character's life inside an existing colony.
- Across the 2110s and 2120s, the story covers:
  - the hardships of the early colony years;
  - a possible revolution against Earth's control, which is not inevitable;
  - tension with the other colonies.
- The tone mixes the grit of The Expanse with the houses, oaths and blades of Red Rising. The setting runs on hard science, with some leniency.
- Canon lives in `canon/`. Read `canon/bible.md` before you write any prompt.

### Core principles

- **The story follows the player.** The rings of the story widen as the character rises:
  - their circle: crew, family, boss and rival, about 6 to 10 people;
  - their colony;
  - Mars;
  - Earth and the rest of the system.
- **The world moves without the player.** Every colony and power has its own goals and makes its own moves. The player affects these moves indirectly, by changing the situations the powers react to.
- **Fog of war is strict.**
  - The player sees only what the character has seen, been told, heard as rumour, or read in the news. Every such item records its source and its date.
  - The storyteller narrates only what the character could perceive.
  - Maps draw the player's intel, never the true state.
- **The player sees only the numbers their character would know:**
  - marks and debt;
  - health and wellbeing;
  - standing in the colony and reputation across Mars;
  - five skills, plus blade skill and blade style;
  - how people appear to feel about them, as opposed to how they really feel.

  Everything else stays hidden: the colony's stats, Earth's grip, Mars sentiment, relations between colonies, NPCs' real agendas, and countdowns.
- **Input.** The player can act in their own words, pick a suggested action, or pick one and edit it.
- **Death and succession.** When the character dies, play continues as a child or other family member.
- **The forge is part of the game, not a separate tool.** Its rules create the player's circle and any new person the story needs. A Forge tab inside the game lets the player create people and add them to the world.

## 2. Runtime and hard constraints

- **Hosting.** The game runs as a claude.ai artifact page published from files. The owner, not the agents, publishes from `dist/`.
- **Files.**
  - `dist/index.html` is one HTML file with inlined JS and CSS.
  - Large data and images sit beside it and are loaded with `fetch()` by relative path. Examples are `dist/data/*.json` and `dist/mars.jpg`.
- **Content security policy.** Scripts must be inline or load from cdnjs.cloudflare.com or cdn.jsdelivr.net/npm. Fonts may come from fonts.googleapis.com. Fetches to any other host are blocked, so bundle everything and add no runtime CDN dependencies unless they are essential.
- **Capabilities.** The page reaches them through `await claude.use(name)`, which resolves to `null` when a capability is unavailable. Always handle `null`.
  - **`sample`**: the storyteller.
    - Call it as `sample(input, opts)`, which returns `{text}`, or as `sample.json(input, opts)`, which returns a value.
    - `input` is a string or a list of `[{role, content}]` turns that ends on a user turn.
    - Options: `modelTier: "quick" | "default" | "complex"`, `onText` for streaming, `signal`, and `cache: false`.
    - Rejections carry a `code`. Handle `not_granted` and `rate_limited`, and never retry in a loop.
    - It is memoryless: every call must carry all of its own context.
  - **`db`**: saves. Use `db.collection(path).doc(id)` with `get`, `set`, `update`, `delete` and `onSnapshot`.
    - Document bodies are at most 256 KiB. Split large state across several documents.
    - Data at `data/users/<id>/` is private to each user. Get `<id>` from `await (await claude.use("user")).id()`.
    - Store saves under `data/users/<uid>/saves/<slotId>` (the slot index) and its subcollections.
  - **`user`**: identity, via `id()`.
  - **`downloads`**: exporting a save or a CSV, via `downloads.save({filename, data})`.
- **Things the page cannot use:** `alert`, `confirm`, `prompt`, `window.open`, downloads through `<a download>`, and remote images.
- **Escaping.** All text from the model or from saves must be inserted with `textContent` or escaped. Never inject it as markup.
- **Graceful degradation.** Without `sample`, show a clear message and still let the player create a character and look around. Without `db`, keep state in memory and offer a save export.

## 3. Repository layout

```
canon/            source of truth for the world (bible.md, people.json, colonies.json, holdings.json, source/)
src/
  main.js         boot: capabilities, routing, the tab registry
  core/           event bus, state store, ids, rng, dates, escaping helpers
  rules/          deterministic rules: names, ages, traits, skills, backgrounds, jobs, places, forge
  story/          storyteller prompts, calls, parsing, canon checks, memory condensing
  state/          save schema, migrations, saving and loading (db and memory), export and import
  world/          (Phase 2) powers, agendas, the monthly world turn, pressures, events, news and rumour to intel
  maps/           (Phase 3) ground map and solar-system map, intel markers, orbital mechanics, the Silence
  life/           (Phase 4) death, succession, inheritance
  ui/             screens and components; each phase adds its tabs through the registry
  styles.css
data/             build-time data generated from canon/ and copied to dist/data
tools/            build scripts (build.js, gen-data.js), tests (test/*.py or *.mjs)
dist/             the built page (committed, so the owner can publish it)
```

The build is `node tools/build.js`. It bundles `src/main.js` with esbuild, an npm devDependency, into one inline script inside `dist/index.html`, and copies `data/` and images into `dist/`.

## 4. Extension points

Phase 1 must provide these so that Phases 2 to 4 can plug in without editing each other's code:

- `registerTab({id, label, order, render(el, ctx), visible(ctx)})` adds a top-level tab. The core tabs are Story, Character, People, Journal, Saves, and later Map, System and Forge.
- `hooks.on(name, fn)` and `hooks.emit(name, payload)`. Phase 1 emits:
  - `turn:before`: lets a phase add prompt context, using `ctx.addPromptSection(title, text)`;
  - `turn:after`: fires after the storyteller's reply has been applied;
  - `time:advanced`: carries `{from, to}` in game time;
  - `save:loaded`;
  - `character:died`.
- `ctx` gives access to:
  - `state` (read);
  - `mutate(fn)` (writes);
  - `sample`, wrapped;
  - `rules`;
  - `canon` (the loaded data);
  - `intel` (the API below);
  - `ui` (toast, modal and confirm components built into the page).
- The world turn (Phase 2) runs when `time:advanced` crosses a month boundary, once per month crossed. Each month is handled by a single storyteller call.

## 5. Game time and the calendar

- `state.time` is an ISO date string, starting at 2110-03-01 unless the opening chooses otherwise. Use Earth dates; the Mars sol may be shown as flavour.
- Every storyteller turn returns `elapsed` as `{minutes|hours|days|weeks|months: n}`.
- **Skip ahead** offers a week, a month or a season. It produces one summary call and runs the world turns for every month it crosses.
- Earth–Mars transfer windows come roughly every 26 months. The Silence, a solar conjunction blackout of about two weeks, happens about every 26 months, offset from the windows. Phase 3 computes both from orbital positions. Until then, Phase 1 keeps a simple table of the next window and the next Silence in `rules/calendar.js`.

## 6. Save state (schema v1)

```js
{
  v: 1, id, title, created, updated,
  time: "2110-03-01",
  player: {
    id, name, gender, age, born: "Earth"|"Mars", background, homeColony, location, job, faction,
    traits: [3], skills: {Diplomacy, Martial, Stewardship, Intrigue, Learning}, blade, bladeStyle,
    complication, appearance, personality, history,
    stats: { marks, debt, health, wellbeing, standing, renown },   // 0-100 except marks and debt
    alive: true, dynasty: { surname, members: [personId] }
  },
  people: { [id]: { id, name, gender, age, born, faction, role, location, traits, skills, blade,
                    relation, apparentAttitude,          // what the player sees, e.g. "warm", "wary"
                    trueAttitude, agenda, secrets,       // hidden: never shown in the UI
                    knownFacts: [], status: "alive"|"dead"|"gone", ring: "circle"|"colony"|"mars"|"earth",
                    notable: boolean } },               // notable means from canon/people.json
  scene: { text, choices: [ {label, action} ], location, present: [personId] },
  log: [ { t, kind: "player"|"story"|"system", text } ],  // full recent turns
  chronicle: [ { from, to, text } ],                      // condensed older turns
  facts: [ { id, text, t, secret: false } ],              // established story facts, kept short
  journal: [ { t, text } ],                               // shown to the player
  intel: [ { id, about, kind, text, source: "seen"|"told"|"rumour"|"news"|"report"|"undercurrent",
             reliability: 0-1, asOf, where, marker?: {...} } ],
  world: {                                                // hidden (Phase 2 fills it out)
    pressures: { earthGrip: {colony: n}, marsSentiment: n, colonyRelations: {a__b: n} },
    colonies: { [name]: { stats, mood, groups } },
    powers: { [id]: { goals, resources, plan, lastMoves } },
    clocks: [ { id, label, ticks, max, hidden: true } ],
    entities: { [id]: { kind: "fleet"|"convoy"|"garrison"|"band"|"crawlerFleet"|"storm"|"ship"|..., owner, pos, route, eta, ship? } },  // ship = makeShip() record (rules/ships.js)
    events: []
  },
  nudges: [ { id, text, timing: "soon"|"eventually", strength: "hint"|"firm", scope: "story"|"world",
              created, turn, status: "active"|"fulfilled"|"cancelled", note, bent, progress } ],   // private (§15)
  asks: [ { id, t, q, answer, sources: [], unknown, howToFindOut, pinned } ],                     // last 30 (§15)
  mode: "person"|"leader", leader: null | { ... },             // SPEC §14; shape in src/README.md "Leader mode"
  settings: { tier: "default", showSuggestions: true }
}
```

- If a save outgrows one db document, split it into `meta`, `log`, `world` and `intel` documents.
- Migrations live in `state/migrate.js`.

## 7. Storyteller contract

### Phase 1: the turn call

The input includes, in order:

1. the system rules (canon summary plus the narration rules);
2. the player sheet;
3. the circle and every person present in the scene;
4. the most recent facts;
5. the chronicle;
6. the last N turns of the log;
7. the intel the player holds that is relevant;
8. sections added by hooks;
9. the player's action.

The model returns JSON:

```json
{ "narration": "prose, second person, present tense, 120-350 words",
  "elapsed": {"hours": 3},
  "location": "where the player is now",
  "present": ["names in the scene"],
  "choices": ["3-4 short suggested actions in the player's voice"],
  "statChanges": {"marks": -20, "wellbeing": -5},
  "skillChanges": {"Martial": 1},
  "people": [ {"name": "...", "new": true, "role": "...", "faction": "...", "relation": "...",
               "apparentAttitude": "...", "trueAttitude": "...", "agenda": "...", "note": "..."} ],
  "facts": ["new established facts"],
  "intel": [ {"about": "...", "text": "...", "source": "told", "reliability": 0.7, "where": "..."} ],
  "journal": "one line for the journal, or empty",
  "nudges": [ {"id": "...", "status": "progress|fulfilled|bent", "note": "..."} ],   // optional, only with active nudges (§15)
  "death": null }
```

- **New people** go through `rules/forge.js`, which fills in age, traits, skills and so on, then the storyteller's text is merged in. Names must not collide with existing people.
- **Checks** in `story/check.js`:
  - a character may hear only about people they could know of;
  - no gunfights as routine;
  - the Air Rule, travel times and honour customs are respected;
  - stat changes are clamped;
  - a malformed reply is retried once with an error note, and is never retried in a loop.
- **Memory.** Keep the last 8 turns in full. Every 6 turns, condense the oldest into the chronicle with a quick-tier call. Keep at most about 60 facts, merging the oldest ones.
- **Voice.** Grounded, sensory and specific. Mars is cold, thin and dusty. Air is money. Blades matter. The player is never told the hidden numbers.

### Phase 2: the world turn

Once per game month, one call receives:

- the hidden world state;
- each power's goals;
- a summary of recent player actions.

It returns:

- moves for each power;
- pressure changes;
- clock ticks;
- entity movements;
- events;
- "leaks": news and rumours that become intel, according to the player's position and sources;
- optional incoming situations that the storyteller should bring into the next scenes.

## 8. Intel (fog of war)

- `intel.add({...})`, `intel.query({about|kind|near})`, and `intel.markers(view)` for the maps.
- Reliability and age shape how each item is shown:
  - a rumour appears as a fuzzy area;
  - a report appears as a point with its date;
  - something the character has seen appears as a solid marker.
- The player's sources grow with their position:
  - a crew hand: gossip on shift;
  - a boss: company reports;
  - an Undercurrent contact: the network's chatter;
  - council or governor level: official dispatches.
- News from Earth arrives late. During the Silence nothing comes through from Earth at all.
- One item per subject: a new report about the same thing (same `about`, compatible kind) updates the item instead of adding another; the newer report wins and the item counts how often it was heard. Saves are collapsed the same way on load.
- The storyteller adds intel rarely: only things beyond the current scene that are new or changed, at most two a turn. People met go in `people`, scene facts in `facts`.

## 9. Maps (Phase 3)

### The ground view

- Reuses the atlas data: `canon/source/atlas.json` and `mars.jpg`. Pan and zoom work as in the atlas prototype `canon/source/atlas_prototype.html`, including the fixed click handling and the fill-the-height layout on mobile.
- Markers come only from intel:
  - convoys and road trains;
  - garrisons and troop moves;
  - crawler fleets;
  - dustrider bands;
  - storms;
  - incidents;
  - the player's own position.
- People, colonies, news and rumours are not map markers; they are listed as talk & notes (an optional layer shows those with an explicit position).
- Markers close together on screen collapse into a cluster with a count. Names appear only when zoomed in, selected or hovered.
- Each marker shows how old the information is and how reliable it is (on its card and tooltip).

### The solar-system view

- Shows the Sun, Earth, Luna, Mars, Phobos, Deimos, the Belt (Ceres, Vesta) and the Scar (a debris field in lunar orbit).
- Positions come from simple Keplerian elements at `state.time`.
- It shows:
  - transfer windows;
  - the Silence, when the Sun lies between Earth and Mars;
  - convoys in transit along their arcs;
  - fleets and stations, drawn from intel.
- Time scrubbing is for display only and must never change the game state.

## 10. Life (Phase 4)

- **Death.** Death comes from the storyteller (`death: {cause}`) or from health reaching 0.
- **Heir selection.** The player picks the next character from the family and the close circle, preferring children and siblings. If there is no family, a crewmate who swore an oath may continue.
- **Inheritance.** The heir inherits debts, some renown, grudges and possessions as the story sees fit. One storyteller call writes the bridging scene.
- **The Forge tab** uses the rules from `rules/forge.js`, which comes from the old `forge_prototype.html`:
  - Single and Family modes.
  - Faction, role, location, gender, birthplace, age range, a tie to someone, and an idea.
  - The storyteller writes the details.
  - Keep, Rewrite, Edit and Discard.
  - A person who is kept is added to `state.people` at the chosen ring, and the storyteller may then bring them into the story.
  - Export to CSV.

## 11. Testing and quality

- Use Playwright from Python, which is installed, with a mocked `window.claude.use` that provides fake `sample`, `db`, `user` and `downloads`. Test at 1400 px and at 390 px.
- **No console errors.**
- **Escaping test:** inject `<img onerror>` into model text and confirm it is not executed.
- **Design.** Treat the page as a frontier registry or a colony terminal: worn, practical and immersive.
  - The background is a Mars-rust dark field (#16110f) with bone-coloured ink (#f3e9e2) and a hot orange accent (#ff8a4c).
  - Headings use Barlow Condensed and body text uses Barlow.
  - Prefer dark, but also support light and dark through `data-theme` and `light-dark()`.
  - Touch targets are at least 44 px.
  - The page must remain readable on a phone.

## 12. Git

- Work on your phase branch (`phase-1`, `phase-2`, ...) and commit in small steps.
- Push with `git -c push.negotiate=true push -u origin <branch>`.
- End commit messages with the attribution lines the session gives you.
- Do not publish artifacts and do not merge into `main`. The owner integrates the branches.

## 13. Spacecraft (added)

- The canon is `canon/ships.json` together with the "Spacecraft" section of the bible: ship classes in tiers, fit-outs, naming pools for each owner, famous ships, and the doctrine texts (Scar doctrine, the Torch Rule, travel speeds and dropships).
- `ctx.rules.ships.makeShip()` generates ships from a class, a fit-out, a condition and an owner. Names are unique, and owner rules apply, so monitors and assault carriers belong to blocs only.
- **Travel times.** Convoys fly the Hohmann transfer of their window, about 259 days. Couriers and warships take about 105 days.
- **Doctrine breaches** (Torch Rule and Scar doctrine) are flagged like breaches of the Air Rule. A breach that is deliberate and has a stated cause becomes a major public event.
- **Intel** may carry a public ship record, `ship {name, class, owner}`. Secret ships, such as Q-ships, exist only in `state.world` until their cover is leaked.

## 14. Phase 5: Leader mode (stage L1 built: setup, council, briefing, orders, the combined monthly call, Colony dashboard, scenes; stage L2 built: the court; see src/README.md)

This is a second way to play inside the same app, with the same saves and the same world engine. It stays centred on a person, but at the scale of a colony, in the style of Pax Historia. It is open-ended: there is no victory screen.

### One continuous life

- A person-mode character who rises to lead their colony moves into Leader mode.
- A leader who loses legitimacy, a challenge or a vote drops back into Person mode as a private citizen.
- At death, the heir inherits the title only if legitimacy and the colony's backer allow it. Otherwise the heir inherits only the name.
- A new game can also start straight in Leader mode. The player can lead as an existing notable (Julian Corvane, Zhao Ming, Wei Lanfang, Rook Hale, Samuel Ashby, Ana Clara Ferreira, Leila Mansour) or as a leader of their own, created for any existing colony. New colonies come later.

### The monthly turn

1. **Briefing.** Each council member reports in their own voice.
   - Reports are the main source of intel, and they are biased by the member's loyalty, competence and agenda. A disloyal security chief may leave things out. A frightened treasurer may round the numbers up.
   - The fog of war works through the people the leader trusts.
2. **Orders.** The player writes free-text orders, or picks suggested decrees. There is no limit on how many, as in Pax Historia. Ambition is checked by resources, labour, time and consequences.
3. **Resolution.** One combined call resolves the player's orders together with the world turn.
4. **Consequences.** The dashboard changes, the map updates, and letters and events arrive.
5. **Scenes.** Personal moments, such as a duel, a riot or a tense negotiation, are played up close in the Person-mode style.

### What the leader sees

- **Their own colony's real numbers:**
  - life support: air, water, food and power, as a chain where one failure drags the others;
  - deuterium output against Earth's quota;
  - treasury: marks, debt and monthly income and spending;
  - population and interest groups (debt-workers, Mars-born, Earthers, the faithful, company men), each with a mood and a demand;
  - security: garrison, ships and dropships;
  - **legitimacy**, a number of its own: acceptance by the people and by the backer, and the leader can be removed if either collapses;
  - projects lasting several months, each with progress.
- **Everything else** arrives as intel: council reports, envoys, spies and the Undercurrent.

### Territory

- Districts on the map move through four stages: surveyed, claimed, held, settled.
- Possible actions: survey, claim, plant an outpost, build a road, contest a claim.
- Disputes are settled through the registries, champion duels, money or force.
- The front lines are Phlegra, Deuteronilus and Medusae.

### The court

- **Seats:** life support, security, treasury, bloc liaison, faith or Steward. Optional seats are spymaster and an Undercurrent contact. Heir and spouse are part of the court too.
- **Each member has** competence, loyalty, ambition and a secret.
- **The leader can** appoint, dismiss, bribe, arrange marriages, demand oaths and name champions. Any member can betray the leader.

### Relations

- Other powers: attitudes as the envoys read them, treaties (trade, non-aggression, mutual aid, quota deals), envoys, and marriages.
- Earth: demands from the backer arrive months late, and the Silence opens windows when Earth cannot see.
- The revolution at a leader's scale: fund the Undercurrent, stall the quotas, seize tankers, or crush the unrest.

### Screens

Briefing, Orders (with projects), Colony (the dashboard), Realm (the map), Court, Relations and Chronicle. The Person-mode tabs are used for scenes.

### Stage L1 as built

- The colony's numbers live in `state.world.colonies[colony]` (with `economy` and `projects`); the ruler's state in `state.leader`. Only the own colony is ever shown.
- End month makes ONE call: orders + the world turn for every other power + next month's briefing, letters, envoys and scenes. It sets `world.lastTurn`, so Phase 2's monthly turn never runs twice; in leader mode Phase 2 runs no world turn of its own.
- Hooks `leader:resolve:before`, `leader:resolve:after`, `leader:briefing`, `leader:month`; registries for decrees, dashboard panels and seats (src/README.md).

### Stage L2 as built: the court

- A Court tab (after Colony): every seat with its holder, apparent manner, time in office and how reliable their reports have seemed (only from figures the leader could check against their own ledgers and discrepancies an investigation exposed); vacant seats; the optional spymaster and Undercurrent seats; the household (spouse, heir, children) and marriages; the champion; challenges; a court record.
- Court business (appoint, with "find someone" through the forge; dismiss; reward in marks; demand an oath; investigate; arrange a marriage; name a champion) is queued as ordinary order lines and settled by the month's one combined call, by each order's outcome.
- Hidden court life each month: loyalty and ambition drift, rival powers buy the discontented, plots (conspire, embezzle, leak, defect) tick on a hidden clock and betray when ripe. Betrayals that surface reach the briefing, the journal and intel. Each member's report bias is passed to the combined call; what they bend is kept in the hidden truth record, for investigations.
- Duels: a challenge (from a ripe conspiracy, the storyteller, or the leader) is a scene with its terms; the leader or the champion fights; refusing costs legitimacy, except for Saints, who decline duels.

### Stage L4 as built: one continuous life (`src/leader/life/`)

- **Rise.** Person-mode turns may return an optional `"office": {colony, title, how: election|appointment|coup|succession|founding, event, previous: {name, fate}}` (prompt section "Office"). The game takes it only for the player's own major colony and when standing or renown is high enough for that way to office (a coup also needs a hard hand), or when an explicit story event names the colony and the player has some standing. A transition screen ("You now lead …") follows; the council is seated from the circle where roles fit, canon fills and new faces; the previous holder stays in the world as a person; "Take up the office" makes the first briefing call. Same date, journal, people and intel.
- **Fall.** Either side of legitimacy under 20 counts a crisis month; 2 in a row remove the leader (3 for an Earth backer's recall), at once at 8 or below. The monthly call may also return `"removal"` when one side is under 35. The form follows the office (recall, vote, coup, challenge, an assassination attempt survived). The removal and the successor are fixed by the rules first (stored in `state.leader.removal`, survives a reload); ONE bridging call writes the fall; the player becomes a private citizen (standing down, renown up, maybe exiled), the office is archived to `state.meta.offices` / `meta.leaderArchive`, the council's last reports become journal memories, and the new NPC leader goes into `world.offices` and the power's `leaders`. They can rise again.
- **Death in office.** Phase 4's bridging call is told whether the TITLE passes: house (blood, backer ≥ 35, people ≥ 20), company (backer ≥ 60, people ≥ 30), bloc (backer ≥ 70, people ≥ 40), elected Gaia's Gate (people ≥ 60), the Church at Bountiful (family only, backer ≥ 75, people ≥ 50); never to an heir under 21. Passed: leader mode continues, the funeral is a scene. Not passed: the heir keeps the name in person mode; an NPC takes the office.
- Character and Journal show the offices held ("First Steward of Gaia's Gate 2110–2114, voted out").

### Stage L3 as built (territory and relations)

- Districts live in `state.world.districts` (seeded from `canon/holdings.json` / the atlas); the public registry record is shown, surveys and secret plans of other powers never. The Mars tab gains a Realm layer and district cards with Survey / Claim / Outpost / Road / Contest orders; a Relations tab lists every power as the envoys read them, with treaties, envoys, gifts, demands and letters to Earth.
- Orders are structured (decree ids) and settled by the game from the combined call's statuses; other powers act on districts through optional `world.districts` changes, validated for reach and canon. Treaty answers come in `world.diplomacy`. Details in src/README.md.

### Cost and prerequisite

- **Cost:** about one large call per month, plus scenes.
- **Prerequisite:** several real playthroughs of Person mode, to tune the world engine.

## 15. The author's tools (added): Nudges and Ask

Both are out of character. Neither changes what the character knows.

### Nudges: the author's hand (private)

- The player writes a wish ("I want a dust storm to hit the colony soon") with three options: timing (soon, within a few scenes | eventually, over weeks or months), strength (hint: may happen if it fits | make it happen: will happen, in a way that fits) and scope (story | story + world). At most 12 active, 300 characters each.
- Nudges are private. They appear only in the Nudges panel, never in the journal, chronicle, story log, people, maps or exports other than the full save.
- **Storyteller.** Every turn carries the active nudges under "Author's nudges (out of character; the character must never learn of these)": weave them in over time (foreshadowing, rumours, small signs, never instantly); canon always wins (Air Rule, Torch Rule, Scar doctrine, physics, rare guns, travel times, honour customs), so a nudge that cannot fit is bent to the nearest version that does; a nudge changes what happens, not what the character knows. The reply may report `nudges: [{id, status: progress|fulfilled|bent, note}]`: fulfilled closes the nudge; bent keeps it active with the note shown quietly in the panel.
- **World.** World-scope nudges also go into the monthly world-turn prompt, to be set up plausibly through the powers' own motives. The world reply may carry the same optional `nudges` field. Because the world turn sees hidden state, its notes are never shown; the panel shows a generic line instead.

### Ask: what does my character know?

- An Ask button beside Send opens a short Q&A panel. Answers are brief, in plain out-of-character language, cite where the knowledge comes from ("you saw it", "Marcus told you", "station news, 3 days old"), say plainly when the character doesn't know and may suggest how to find out, without inventing facts.
- The prompt holds only what the character knows: their sheet, journal, chronicle, recent scenes, people as they appear, intel with source and age, place and date, and common knowledge from the canon digest. Never the hidden world, the storyteller's facts, hidden person fields or nudges.
- Quick tier. No time passes and nothing changes except the question history (the last 30) and, on "Pin to journal", a journal line "Noted: …".

## 16. Vehicles (added)

- Ground and air vehicles from the bible (crawlers, tunnel borers, road trains, rovers, thrummers, tiltrotors, skyhooks, hoppers; landers and dropships remain spacecraft) are tracked per major colony in `state.world.colonies[c].vehicles` (hidden), seeded from each colony's canon "Vehicles" string.
- A leader sees their own fleet on the Colony tab (count, condition, jobs, a capacity summary) and gives structured orders: reassign, repair, buy (yards at Corvane Arcadia and Utopia, or Earth by convoy), build (own yard), lend, rent, sell. The fleet's ice and hauling capacity bounds deuterium, water and haulage costs; machines wear monthly, harder in storm season; the monthly call may report clamped losses and salvage. The leader's own road trains, crawlers and patrols appear on the Mars map as seen markers.
- In person mode a character whose job crews a machine has "Your vehicle" on the Character tab (name, condition, crew from the circle); turn replies may change it. Details in src/README.md "Vehicles".
