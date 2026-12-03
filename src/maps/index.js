// Phase 3 installer: the ground map ("Mars") and the solar-system map ("System") tabs.
// Maps draw public geography and the player's intel only (SPEC §8, §9). See src/maps/README section in src/README.md.
import { createGroundMap, loadAtlas } from "./ground.js";
import { createSystemMap } from "./system.js";
import * as orbits from "./orbits.js";

export function install(ctx) {
  let ground = null, system = null;
  ctx.registerTab({
    id: "map", label: "Mars", order: 50, visible: (c) => !!c.state,
    render(el, c) { (ground ||= createGroundMap()).render(el, c); },
  });
  ctx.registerTab({
    id: "system", label: "System", order: 55, visible: (c) => !!c.state,
    render(el, c) { (system ||= createSystemMap()).render(el, c); },
  });
  ctx.maps = { orbits, preload: () => loadAtlas().catch(() => null) };
}
