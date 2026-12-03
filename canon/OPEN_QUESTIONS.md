# Open questions raised by the game build

Things the game needed that the bible doesn't settle. Phase 1 uses the placeholder noted; change it here first if canon decides otherwise.

- **Transfer windows.** Phase 1 dates windows from the real Earth-Mars synodic cycle: departures open ~100 days and close ~30 days before opposition (first in play: 9 Mar to 18 May 2110). The Silence is placed at conjunction ±7 days (first: 5 to 19 Jul 2111). Fusion drives might make windows wider; Phase 3 replaces this with orbital positions.
- **Starting date.** 1 March 2110 for every new game.
- **The sol count** shown in the header counts from 1 Jan 2097 (the First Convoys landing year). Flavour only.
- **Mars-born limit.** Oldest Mars-born = year − 2092 (so 18 in 2110), and never older than their home colony. Bustani (2109), Concord lease (2105), Bountiful (2103) and Sol Nascente (2102) therefore have no playable Mars-born at the start.
- **Player's faction** follows the home colony's holder (Utopia → Qilian Corps, Arcadia → House Corvane, Sol Nascente → Sol Nascente, Concord lease → Khatri-Mansour, Bustani → Bustani consortium, Bountiful → the Church, Gaia's Gate → Gaia's Gate, others → the bloc state).
- **Backgrounds** (debt-worker, Rush orphan, disgraced child of a house, Qilian soldier-builder, Phobos dockhand, runaway Saint, ex-dustrider, Steward pilgrim, failed claimant's child): their starting marks, debt and skills are game rules, not canon. A "disgraced child of a house" is told to be a cadet branch or lesser house, never a hidden child of a canon notable.

## Phase 2 (the living world) placeholders

Game rules in `src/world/`, not canon. Change them here first if canon decides otherwise.

- **Frontier convoys.** One per transfer window, leaving Luna three weeks after the window opens and reaching Phobos about 160 days later (the bible only says "months"). The first in play leaves on about 30 Mar 2110 and arrives about 6 Sep 2110.
- **Earth news delay.** Earth news reaches Mars colonists about 5 days after the event (relay plus bloc curation). Anything due during the Silence waits until the day after it ends. Earth powers act only through orders that reach Mars 2 to 4 months later.
- **Dust storm season.** Regional storms cluster at Ls 180–330. Ls is approximated as uniform from the start of Mars Year 37 (26 Dec 2022).
- **Hidden starting numbers.** Each settlement's Earth grip (for example Zhurong 84, Arcadia 45, Gaia's Gate 4), colony relations by bloc pair (Compact–Corvane 18, League–Bustani 85, and so on), interest groups and their moods, and the slow clocks (the Corvane succession, Arcadia labour, Phlegra, the hunt for the Crows, Bustani's money, and others) are derived from the bible's prose, not stated in it.
- **Ground speeds** used to check world moves: crawlers about 60 km a day; road trains about 450 km a day; rovers, bands and garrisons about 350 km a day.

## Phase 4 (life) placeholders

- **Death and inheritance (Phase 4 game rules, not canon).** The bible says nothing about how debts, money and name pass on. Phase 4 uses: funeral costs up to 20 marks; creditors seize up to half the remaining purse against the debt; then by kinship the heir takes estate/debt/renown/standing-weight of child 100%/100%/50%/0.5, spouse 100%/100%/40%/0.5, sibling 75%/50%/40%/0.4, other kin 75%/50%/30%/0.3, oath-bound non-kin 50%/25%/25%/0.3 (standing = 25 + (dead's standing − 25) × weight; renown at least 3), plus 10 marks of the heir's own. Whether passage debt legally follows children, and what Mars funerals look like (body and water reclamation?), are open: the bridging prompt tells the storyteller to follow the dead's faction and colony customs and invents nothing in code.
- **Heir age.** An heir must be at least 14 (the player minimum). Younger children are listed but cannot carry the story; a later version could skip ahead until they come of age.
