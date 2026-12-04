// Vehicle styles (injected by the installer, like the leader stages'). Colony-terminal look: rust field,
// bone ink, one orange accent; condition colours run good -> mid -> bad.
export const VEHICLES_CSS = `
.ld-panel[data-panel=vehicles] { grid-column: 1 / -1; }
.vh-summary { margin: 8px 0 4px; font: 600 17px/1.35 var(--fb); padding-left: 10px; border-left: 3px solid var(--good); }
.vh-summary.mid { border-left-color: var(--mid); } .vh-summary.bad { border-left-color: var(--bad); }
.vh-notes { margin: 4px 0 0; padding-left: 28px; font-size: 14px; color: var(--ink2); }
.vh-caps { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 6px; }
.vh-chip { display: inline-flex; align-items: baseline; gap: 6px; border: 1px solid var(--line2); border-radius: var(--r); padding: 4px 10px; background: var(--panel2); font-size: 14px; }
.vh-chip-k { font: 600 11px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.vh-chip b { font: 700 17px var(--fh); }
.vh-chip.good b { color: var(--good); } .vh-chip.mid b { color: var(--mid); } .vh-chip.bad b { color: var(--bad); }
.vh-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; margin-top: 10px; }
.vh-row { border: 1px solid var(--line2); border-radius: var(--r); background: var(--panel2); padding: 10px 12px; display: grid; gap: 8px; align-content: start; }
.vh-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.vh-name { font: 700 19px/1.1 var(--fh); letter-spacing: .03em; text-transform: uppercase; margin: 0; }
.vh-count { font: 700 24px/1 var(--fh); color: var(--acc); margin-left: auto; }
.vh-tag { margin: 0; }
.vh-bar { display: flex; height: 10px; border-radius: 2px; overflow: hidden; background: var(--line); gap: 1px; }
.vh-seg { display: block; min-width: 4px; }
.vh-seg.new { background: var(--good); } .vh-seg.worn { background: var(--mid); } .vh-seg.patched { background: #e0703c; } .vh-seg.broken { background: var(--bad); }
.vh-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12.5px; color: var(--ink2); margin-top: 4px; }
.vh-lg::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 1px; margin-right: 4px; vertical-align: 0; }
.vh-lg.new::before { background: var(--good); } .vh-lg.worn::before { background: var(--mid); } .vh-lg.patched::before { background: #e0703c; } .vh-lg.broken::before { background: var(--bad); }
.vh-lg.broken { color: var(--bad); font-weight: 600; }
.vh-jobs { display: flex; flex-wrap: wrap; gap: 4px; }
.vh-job { font: 600 12px var(--fh); letter-spacing: .08em; text-transform: uppercase; border: 1px solid var(--acc); color: var(--acc); border-radius: 2px; padding: 2px 7px; }
.vh-job.quiet { border-color: var(--line2); color: var(--mute); }
.vh-under { margin-top: 12px; }
.vh-ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 4px; font-size: 14px; }
.vh-ul li { border-left: 2px solid var(--line2); padding-left: 8px; }
.vh-when { font: 600 11px var(--fh); letter-spacing: .12em; text-transform: uppercase; color: var(--mute); }
.vh-order { margin-top: 12px; border-top: 1px dashed var(--line); padding-top: 4px; }
.vh-order summary, .vh-log summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--acc); font-weight: 600; }
.vh-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 6px 0 8px; }
.vh-field { display: grid; gap: 4px; }
.vh-fl { font: 600 11px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.vh-why { font-size: 14px; color: var(--mute); margin: 4px 0 10px; }
.vh-why.ok { color: var(--ink); border-left: 2px solid var(--acc); padding-left: 8px; }
.vh-add { min-height: 44px; }
.vh-log { margin-top: 8px; }

.vh-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.vh-vname { font: 700 28px/1.05 var(--fh); letter-spacing: .03em; margin: 2px 0 2px; }
.vh-stamp { flex: none; font: 700 13px var(--fh); letter-spacing: .18em; text-transform: uppercase; border: 2px solid currentColor; padding: 3px 9px; border-radius: 2px; transform: rotate(-3deg); margin-top: 6px; }
.vh-stamp.new { color: var(--good); } .vh-stamp.worn { color: var(--mid); } .vh-stamp.patched { color: #e0703c; } .vh-stamp.broken { color: var(--bad); }
.vh-crew { list-style: none; margin: 6px 0 0; padding: 0; }
.vh-crew li { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 44px; padding: 6px 0; border-top: 1px solid var(--line); }
.vh-crew li:first-child { border-top: 0; }
.vh-cname { font: 700 17px/1.15 var(--fh); }
.vh-crel { font-size: 12.5px; color: var(--mute); }
.vh-hist { margin-top: 10px; }
@media (max-width: 640px) {
  .vh-list { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .vh-row { padding: 8px 10px; gap: 6px; }
  .vh-summary { font-size: 16px; }
  .vh-form { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .vh-add { width: 100%; }
}
`;
