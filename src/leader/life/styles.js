// Leader mode, stage L4 styles (injected by the installer; kept out of src/styles.css so stages don't collide).
// The transition screen reads as a registry certificate: a stamped card on the dark rust field.
export const L4_CSS = `
body.tr-open { overflow: hidden; }
.tr-screen { position: fixed; inset: 0; z-index: 41; overflow-y: auto; overscroll-behavior: contain;
  background: radial-gradient(110% 70% at 50% 0%, light-dark(#f0e0d2, #2a1b13) 0%, light-dark(#f2e8e0, #120d0b) 62%) fixed, var(--bg);
  padding: clamp(24px, 6vw, 72px) max(4vw, 14px) 64px; animation: tr-in .45s ease-out; }
@keyframes tr-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .tr-screen { animation: none; } }
.tr-inner { max-width: 760px; margin: 0 auto; display: grid; gap: 16px; }
.tr-card { position: relative; background: var(--panel); border: 1px solid var(--line2); border-top: 4px solid var(--acc); border-radius: var(--r);
  padding: clamp(22px, 4vw, 40px) clamp(18px, 4vw, 40px) 28px; display: grid; gap: 10px; box-shadow: 0 18px 60px rgba(0, 0, 0, .35); }
.tr-card.tr-fall { border-top-color: var(--bad); }
.tr-stamp { justify-self: start; font: 700 13px var(--fh); letter-spacing: .24em; text-transform: uppercase; color: var(--acc); border: 2px solid currentColor;
  padding: 5px 12px 4px; border-radius: 3px; transform: rotate(-2deg); opacity: .9; }
.tr-stamp.bad { color: var(--bad); }
.tr-k { color: var(--mute); margin-top: 6px; }
.tr-title { font-size: clamp(34px, 7vw, 64px); text-transform: uppercase; letter-spacing: .03em; line-height: .98; outline: none; overflow-wrap: anywhere; }
.tr-sub { font: 600 clamp(16px, 2.4vw, 20px) var(--fh); letter-spacing: .06em; color: var(--acc); margin: 0; }
.tr-fall .tr-sub { color: var(--ink2); }
.tr-event { font-style: italic; font-size: clamp(16px, 2vw, 19px); color: var(--ink2); margin: 6px 0 0; max-width: 60ch; }
.tr-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin: 10px 0 4px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.tr-facts > div { padding: 10px 14px 10px 0; display: grid; gap: 2px; }
.tr-facts dt { font: 600 11px var(--fh); letter-spacing: .18em; text-transform: uppercase; color: var(--mute); }
.tr-facts dd { margin: 0; font: 600 17px var(--fh); letter-spacing: .02em; overflow-wrap: anywhere; }
.tr-sec { margin-top: 8px; display: grid; gap: 8px; }
.tr-h { font-size: 14px; letter-spacing: .2em; text-transform: uppercase; color: var(--acc); display: flex; gap: 12px; align-items: center; }
.tr-h::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.tr-council { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 4px 18px; }
.tr-council li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 7px 0; border-bottom: 1px dashed var(--line); }
.tr-seat { font: 600 11px var(--fh); letter-spacing: .16em; text-transform: uppercase; color: var(--mute); flex-basis: 100%; }
.tr-tag { font: 600 11px var(--fh); letter-spacing: .12em; text-transform: uppercase; color: var(--good); border: 1px solid currentColor; border-radius: 3px; padding: 1px 6px; }
.tr-prose { border-left: 2px solid var(--line2); padding-left: 16px; margin: 6px 0; }
.tr-prose p { font-size: 17px; line-height: 1.6; }
.tr-writing { display: flex; gap: 10px; align-items: center; color: var(--mute); border-left: 2px solid var(--acc); padding: 8px 0 8px 14px; }
.tr-acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.tr-acts .btn { min-height: 48px; }
@media (max-width: 520px) { .tr-acts .btn { width: 100%; } }
.tr-note { border-left: 3px solid var(--acc); padding: 6px 0 6px 12px; margin: 6px 0; color: var(--ink2); }
.tr-note.good { border-left-color: var(--good); }
.tr-note.bad { border-left-color: var(--bad); }
.offices-line { font: 600 13px var(--fh); letter-spacing: .1em; text-transform: uppercase; color: var(--mute); margin-top: 4px; }
.offices-line b { color: var(--acc); font-weight: 700; }
.offices-list { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
`;
