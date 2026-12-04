// Save schema v1 (SPEC §6).
import { uid } from "../core/ids.js";
export const SCHEMA_VERSION = 1;
export const START_TIME = "2110-03-01T08:00Z";

export function emptyWorld() {
  return { pressures: { earthGrip: {}, marsSentiment: 0, colonyRelations: {} }, colonies: {}, powers: {}, clocks: [], entities: {}, events: [] };
}
export function newGame(player, { time = START_TIME } = {}) {
  const now = new Date().toISOString();
  return {
    v: SCHEMA_VERSION, id: uid("g"), title: `${player.name} of ${player.homeColony}`, created: now, updated: now,
    time, player, people: {},
    mode: "person", leader: null, // "person" | "leader" (SPEC §14); state.leader is src/leader/state.js makeLeader()
    scene: { text: "", choices: [], location: player.location, present: [] },
    log: [], chronicle: [], facts: [], journal: [], intel: [],
    world: emptyWorld(),
    nudges: [], asks: [], // private author's tools (SPEC §15): shown only in their panels
    settings: { tier: "default", showSuggestions: true },
    meta: { turns: 0, lastCondense: 0, opened: false },
  };
}
// Fields of a person the UI may show. Anything else (trueAttitude, agenda, secrets) is hidden.
export const PERSON_VISIBLE = ["id", "name", "gender", "age", "born", "faction", "role", "location", "traits", "relation", "apparentAttitude", "knownFacts", "status", "ring", "notable", "appearance"];
export const PERSON_HIDDEN = ["trueAttitude", "agenda", "secrets", "skills", "blade", "bladeStyle", "personality"];
