# Working in marsstory

- Read `SPEC.md` before you change anything. It is the contract between the phases.
- Canon comes first. The world lives in `canon/`; `canon/bible.md` is the world bible. Never contradict it in prompts or in rules. If the game needs something the bible doesn't cover, add a note to `canon/OPEN_QUESTIONS.md`, don't invent canon in code.
- The owner (Cody) wants to see a plan before any large construction, and wants updates after long stretches of work. If you think he is wrong, say so.
- Fog of war is sacred. Hidden state must never appear in the UI, and the storyteller must never be prompted in a way that reveals it to the player.
- All model and save text is untrusted. Insert it with `textContent` or `esc()`, never as markup.
- Build with `node tools/build.js`. Test with the Playwright tests under `tools/test/`, using the mocked capabilities.
- Keep `dist/` built and committed.
