// Dev-only spoiler view of the hidden world. The tab exists only when the URL hash contains
// "debug" (e.g. index.html#debug); it is never visible in normal play.
export const debugOn = () => typeof location !== "undefined" && /(^#|[#&?/])debug\b/.test(location.hash || "");

export function registerDebugTab(ctx) {
  const { h } = ctx.ui;
  ctx.registerTab({
    id: "world-debug", label: "World (debug)", order: 99,
    visible: () => debugOn(),
    render(el) {
      if (!debugOn()) return;
      const w = ctx.state?.world || {};
      el.append(
        h("h2", null, "SPOILERS: hidden world state"),
        h("p.notice", null, "Debug view, shown only because the address ends in #debug. Everything here is hidden from the player in normal play."),
        h("pre", { style: "white-space:pre-wrap;font-size:12px;max-height:75vh;overflow:auto" }, JSON.stringify(w, null, 1)),
      );
    },
  });
}
