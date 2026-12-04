// Leader mode styles, injected by the installer (kept out of src/styles.css so stages don't collide).
// Same colony-terminal look: Mars-rust dark field, bone ink, one hot orange accent, Barlow.
export const LEADER_CSS = `
.mode-choice { margin: 22px 0 8px; }
.mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-top: 10px; }
.mode-card { display: grid; gap: 8px; align-content: start; background: var(--panel); border: 1px solid var(--line2); border-left: 3px solid var(--acc); border-radius: var(--r); padding: 14px 16px; }
.mode-card .btn { justify-self: start; }
.mode-k { font: 700 22px/1 var(--fh); letter-spacing: .06em; text-transform: uppercase; }
.mode-blurb { color: var(--ink2); margin: 0; font-size: 15px; }

.ld-screen { display: grid; gap: 18px; }
.ld-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px; border-bottom: 1px solid var(--line); padding-bottom: 14px; }
.ld-month { font-size: clamp(30px, 5vw, 44px); text-transform: uppercase; letter-spacing: .04em; margin-top: 4px; }
.ld-sub { color: var(--mute); font-size: 14px; margin-top: 4px; }
.ld-legit-mini { display: grid; grid-template-columns: auto auto; column-gap: 10px; align-items: baseline; border: 1px solid var(--line2); border-radius: var(--r); padding: 8px 12px; background: var(--panel); }
.ld-lm-k { font: 600 11px var(--fh); letter-spacing: .16em; text-transform: uppercase; color: var(--mute); }
.ld-lm-v { font: 700 28px/1 var(--fh); grid-row: span 2; }
.ld-lm-parts { font-size: 12px; color: var(--ink2); }
.ld-screen .good { color: var(--good); } .ld-screen .mid { color: var(--mid); } .ld-screen .bad { color: var(--bad); }
.ld-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 360px); gap: 18px; align-items: start; }
.ld-main, .ld-side { display: grid; gap: 14px; align-content: start; }
.ld-h3 { font-size: 20px; text-transform: uppercase; letter-spacing: .05em; margin: 6px 0 10px; display: flex; align-items: baseline; gap: 10px; }
.ld-count { font: 600 12px var(--fh); letter-spacing: .14em; color: var(--mute); text-transform: uppercase; }
.ld-busy { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border: 1px dashed var(--acc); border-radius: var(--r); color: var(--acc); background: var(--acc-soft); font-weight: 600; }
.ld-reports { display: grid; gap: 12px; }
.ld-report { display: grid; gap: 8px; }
.ld-rep-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.ld-rep-name { font: 700 22px/1.05 var(--fh); letter-spacing: .02em; margin: 2px 0 0; }
.ld-rep-text { margin: 0; color: var(--ink); line-height: 1.55; }
.ld-rep-foot { font: 600 12px var(--fh); letter-spacing: .12em; text-transform: uppercase; color: var(--mute); border-top: 1px dashed var(--line); padding-top: 8px; }
.ld-outcomes { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ld-outcome { display: grid; grid-template-columns: 86px minmax(0, 1fr); gap: 10px; align-items: start; padding: 8px 0; border-top: 1px solid var(--line); }
.ld-st { text-align: center; margin-top: 2px; }
.nst.bad { color: var(--bad); }
.ld-oc-text { font-weight: 600; }
.ld-oc-why { color: var(--ink2); font-size: 14px; margin-top: 2px; }
.ld-notes { margin: 10px 0 0; padding-left: 18px; color: var(--mid); font-size: 14px; }
.ld-letter { border-top: 1px solid var(--line); padding: 10px 0 2px; }
.ld-letter:first-of-type { border-top: 0; }
.ld-letter-from, .ld-scene-t, .ld-intel-about { font: 700 17px/1.2 var(--fh); letter-spacing: .02em; }
.ld-letter-meta { font-size: 12px; color: var(--mute); margin: 2px 0 6px; }
.ld-letter p { margin: 0 0 6px; font-size: 15px; }
.ld-letter.envoy .ld-letter-from { color: var(--acc); }
.ld-scene { border: 1px solid var(--line2); border-left: 3px solid var(--acc); border-radius: var(--r); padding: 10px 12px; margin-top: 10px; background: var(--panel2); }
.ld-scene p { margin: 4px 0 10px; }
.ld-intel-list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
.ld-intel-list li { border-left: 2px solid var(--line2); padding-left: 10px; }
.ld-to-orders { width: 100%; }
.ld-author .row { margin-top: 8px; }

.ld-compose textarea { margin-top: 8px; }
.ld-compose-row { margin-top: 10px; }
.ld-compose-row .hint { margin: 0; flex: 1 1 220px; }
.ld-decree-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; margin-top: 10px; }
.ld-decree { justify-content: flex-start; text-align: left; padding: 8px 12px; line-height: 1.25; border-style: dashed; }
.ld-decree::before { content: "+"; color: var(--acc); font: 700 20px/1 var(--fh); margin-right: 2px; }
.ld-order-list { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 8px; }
.ld-order { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 8px; align-items: start; }
.ld-order-n { font: 700 22px/44px var(--fh); color: var(--acc); text-align: center; }
.ld-order .tag { grid-column: 2; margin: -2px 0 0; justify-self: start; }
.ld-order-x { grid-column: 3; grid-row: 1; }
.ld-order-text { min-height: 44px; field-sizing: content; max-height: 220px; }
.ld-endmonth { width: 100%; min-height: 52px; font-size: 22px; }
.ld-end .notice { margin: 8px 0 12px; }

.ld-dash { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px; align-items: start; }
.ld-legit-top { display: flex; align-items: baseline; gap: 8px; margin: 6px 0 2px; }
.ld-big { font: 700 52px/1 var(--fh); }
.ld-legit-top .cap { font: 600 12px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.ld-stab { border-top: 1px dashed var(--line); margin-top: 14px; }
.ld-chain { grid-column: 1 / -1; }
.ld-chain-row { display: flex; align-items: stretch; gap: 6px; margin-top: 10px; }
.ld-chain-arrow { align-self: center; color: var(--mute); font: 700 20px var(--fh); }
.ld-link { flex: 1 1 0; border: 1px solid var(--line2); border-top: 4px solid var(--good); border-radius: var(--r); padding: 10px 12px; background: var(--panel2); display: grid; gap: 2px; }
.ld-link.strained { border-top-color: var(--mid); }
.ld-link.failing { border-top-color: var(--bad); background: light-dark(rgba(179, 38, 30, .06), rgba(255, 122, 102, .07)); }
.ld-link-k { font: 600 12px var(--fh); letter-spacing: .16em; text-transform: uppercase; color: var(--mute); }
.ld-link-v { font: 700 32px/1 var(--fh); }
.ld-link-u { font-size: 12px; color: var(--ink2); }
.ld-link-s { font: 600 12px var(--fh); letter-spacing: .12em; text-transform: uppercase; margin-top: 4px; }
.ld-link.ok .ld-link-s { color: var(--good); } .ld-link.strained .ld-link-s { color: var(--mid); } .ld-link.failing .ld-link-s { color: var(--bad); }
.ld-link-d { font-size: 12px; color: var(--bad); }
.ld-books { display: grid; grid-template-columns: auto auto; justify-content: space-between; gap: 4px 16px; margin: 12px 0 0; font-size: 15px; }
.ld-books dt { color: var(--ink2); } .ld-books dd { margin: 0; font: 700 17px var(--fh); text-align: right; }
.ld-lines { margin-top: 10px; font-size: 14px; color: var(--ink2); }
.ld-lines summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--acc); font-weight: 600; }
.ld-lines ul { margin: 0; padding-left: 18px; }
.ld-mood { color: var(--ink2); font-style: italic; margin-top: 8px; }
.ld-forces { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 6px; font-size: 15px; }
.ld-council-list { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 0; }
.ld-council-list li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line); min-height: 44px; }
.ld-council-list li:first-child { border-top: 0; }
.ld-seat { font: 600 11px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.ld-cname { font: 700 18px/1.15 var(--fh); }
.ld-proj + .ld-proj { margin-top: 4px; }
.ld-pct.short .meter-bar span { background: var(--bad); } .ld-pct.near .meter-bar span { background: var(--mid); } .ld-pct.full .meter-bar span { background: var(--good); }

.ld-scene-banner { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; border: 1px solid var(--acc); border-radius: var(--r); background: var(--acc-soft); padding: 10px 14px; margin-bottom: 14px; }
.ld-scene-banner .ld-scene-t { font-size: 20px; }

@media (max-width: 980px) {
  .ld-cols { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .ld-dash { grid-template-columns: minmax(0, 1fr); }
  .ld-chain-row { display: grid; grid-template-columns: 1fr 1fr; }
  .ld-chain-arrow { display: none; }
  .ld-outcome { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .ld-st { justify-self: start; }
  .ld-legit-mini { width: 100%; grid-template-columns: 1fr auto; }
  .ld-order { grid-template-columns: 24px minmax(0, 1fr) auto; gap: 6px; }
  .ld-big { font-size: 44px; }
  .ld-decree-grid { grid-template-columns: minmax(0, 1fr); }
}
`;
