// Phase 4 installer: life, succession and the Forge.
// - character:died -> the death screen, heir choice, one bridging storyteller call (succession.js)
// - turn:before -> prompt sections for the lineage and for forged people not yet introduced
// - turn:after -> forged people named by the story count as introduced
// - the Forge tab (ui/forge.js)
// Hooks emitted: succession:done {from, to, state}; forge:kept {people, state}.
import { createDeathScreen, endedNotice } from "./screens.js";
import { forgedSection, lineageSection } from "./prompts.js";
import { markIntroduced } from "./forged.js";
import { forgeTab } from "../ui/forge.js";
import { LIFE_CSS } from "./styles.js";
import * as rules from "./rules.js";

export function installLife(ctx) {
  const style = document.createElement("style");
  style.textContent = LIFE_CSS;
  document.head.appendChild(style);

  const screen = createDeathScreen(ctx);
  ctx.life = { open: () => screen.open(), close: () => screen.close(), endedNotice: () => endedNotice(ctx, screen), rules };

  ctx.hooks.on("character:died", () => { setTimeout(() => screen.open(), 0); }); // don't hold the engine's turn open
  ctx.hooks.on("save:loaded", () => screen.close());
  ctx.hooks.on("game:started", () => screen.close());

  ctx.hooks.on("turn:before", (p) => {
    const s = p.state || ctx.state; if (!s) return;
    const lin = lineageSection(s); if (lin) p.addPromptSection("Lineage", lin);
    const forged = forgedSection(s); if (forged) p.addPromptSection("Newly forged people (the storyteller may introduce when it fits)", forged);
  });
  ctx.hooks.on("turn:after", ({ reply }) => {
    if (!ctx.state || !reply) return;
    const names = [...(reply.present || []), ...(reply.people || []).map((x) => x && x.name)];
    if (!Object.values(ctx.state.people).some((q) => q.forged && !q.introduced)) return;
    ctx.mutate((s) => { markIntroduced(s, names); });
  });

  ctx.registerTab(forgeTab());
}
