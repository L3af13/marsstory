// Leader mode L3 styles (injected by the realm installer; kept apart so stages don't collide).
export const REALM_CSS = `
.rl-card { border-top: 1px solid var(--line2); margin-top: 12px; padding-top: 10px; }
.rl-card .kicker { color: var(--acc); }
.rl-dl dd.rl-stage { font-weight: 700; color: var(--acc); }
.rl-contested { color: #ffd23f; font-weight: 600; }
.rl-log { list-style: none; margin: 6px 0; padding: 0; font-size: 13px; color: var(--ink2); }
.rl-log li { border-left: 2px solid var(--line2); padding-left: 8px; margin: 3px 0; }
.rl-acts { display: grid; gap: 8px; margin: 10px 0 6px; }
.rl-act { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 4px 8px; align-items: center; }
.rl-act .rl-btn { min-height: 44px; justify-content: center; }
.rl-act .rl-sel { grid-column: 2; }
.rl-act .rl-why { grid-column: 2; font-size: 12.5px; color: var(--mute); line-height: 1.3; }
.rl-act .rl-sel + .rl-why { grid-column: 2; }
.rl-act .rl-why.ok { color: var(--ink2); }
.rl-sel, .rl-in { min-height: 44px; width: 100%; background: var(--panel2); color: var(--ink); border: 1px solid var(--line2); border-radius: var(--r); padding: 6px 10px; font: inherit; }
.rl-pending-note { font-size: 13px; color: var(--acc); margin: 6px 0; }
.rl-legend { margin-top: 10px; }
.rl-leg-h { font-size: 15px; margin: 6px 0; }
.map-owner i.rl-sw { width: 14px; height: 14px; border: 2px solid #ff8a4c; background: none; }
.map-owner i.rl-sw.settled { background: rgba(255,138,76,.62); } .map-owner i.rl-sw.held { background: rgba(255,138,76,.44); } .map-owner i.rl-sw.claimed { background: rgba(255,138,76,.24); }
.map-owner i.rl-sw.claimant { border-style: dashed; } .map-owner i.rl-sw.surveyed { border-style: dotted; background: none; } .map-owner i.rl-sw.pending { border-color: #fff; border-style: dashed; }
.rl-pending { animation: rl-pulse 1.6s ease-in-out infinite; }
@keyframes rl-pulse { 50% { stroke-opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .rl-pending { animation: none; } }

.rl-cols { display: grid; grid-template-columns: minmax(250px, 340px) minmax(0, 1fr); gap: 18px; align-items: start; }
.rl-list { display: grid; gap: 14px; }
.rl-gh { font: 600 12px var(--fh); letter-spacing: .16em; text-transform: uppercase; color: var(--mute); margin: 0 0 6px; }
.rl-group { display: grid; gap: 6px; }
.rl-pw { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 52px; text-align: left; background: var(--panel); color: var(--ink); border: 1px solid var(--line2); border-left: 3px solid transparent; border-radius: var(--r); padding: 8px 12px; cursor: pointer; font: inherit; }
.rl-pw:hover, .rl-pw:focus-visible { border-color: var(--acc); }
.rl-pw.on { border-left-color: var(--acc); background: var(--panel2); }
.rl-pw-main { display: grid; gap: 2px; min-width: 0; }
.rl-pw-name { font: 700 16px/1.15 var(--fh); letter-spacing: .02em; }
.rl-pw-meta { font-size: 12.5px; color: var(--mute); }
.rl-bar { display: inline-flex; gap: 3px; flex: none; }
.rl-bar i { width: 9px; height: 14px; border-radius: 1px; background: var(--line2); }
.rl-bar i.on.l0 { background: var(--bad); } .rl-bar i.on.l1 { background: #e0703c; } .rl-bar i.on.l2 { background: var(--mid); } .rl-bar i.on.l3, .rl-bar i.on.l4 { background: var(--good); }
.rl-detail { display: grid; gap: 14px; align-content: start; position: sticky; top: 12px; }
.rl-name { font: 700 26px/1.1 var(--fh); margin: 2px 0 4px; letter-spacing: .02em; }
.rl-att { display: flex; align-items: center; gap: 12px; margin-top: 10px; }
.rl-att-word { font: 700 22px/1 var(--fh); text-transform: uppercase; letter-spacing: .06em; }
.rl-note { border-left: 2px solid var(--acc); padding-left: 10px; font-size: 14px; color: var(--ink2); }
.rl-tlist { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
.rl-treaty, .rl-letter { border-top: 1px solid var(--line); padding-top: 8px; }
.rl-treaty:first-child, .rl-letter:first-child { border-top: 0; padding-top: 0; }
.rl-t-head { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.rl-tbtn { min-height: 44px; }
.rl-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin: 8px 0 12px; }
.rl-field { display: grid; gap: 4px; }
.rl-why { font-size: 13px; color: var(--mute); }
.rl-heard { margin-top: 12px; }
@media (max-width: 760px) { .rl-cols { grid-template-columns: 1fr; } .rl-detail { order: -1; position: static; } .rl-list { border-top: 1px solid var(--line); padding-top: 12px; } }
.rl-list-h { font: 700 20px var(--fh); text-transform: uppercase; letter-spacing: .05em; margin: 0; }
`;
