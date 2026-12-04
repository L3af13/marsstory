// Court tab styles (Leader mode L2), injected by the installer. Same colony-terminal look as leader/styles.js.
export const COURT_CSS = `
.ct-seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; }
.ct-seat { display: grid; gap: 8px; align-content: start; border-left: 3px solid var(--line2); }
.ct-seat.vacant { border-style: dashed; border-left: 3px dashed var(--acc); background: transparent; }
.ct-seat-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.ct-name { font: 700 22px/1.05 var(--fh); letter-spacing: .02em; margin: 2px 0 0; }
.ct-vacant { font: 700 20px/1.1 var(--fh); letter-spacing: .06em; text-transform: uppercase; color: var(--acc); }
.ct-meta { font-size: 13px; color: var(--mute); }
.ct-rel { margin: 0; font-size: 14.5px; padding: 6px 10px; border-radius: var(--r); background: var(--bg2); border: 1px solid var(--line); }
.ct-rel.good { color: var(--good); } .ct-rel.mid { color: var(--mid); } .ct-rel.bad { color: var(--bad); } .ct-rel.mute { color: var(--ink2); }
.ct-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.ct-facts { margin: 0; padding-left: 18px; font-size: 13.5px; color: var(--ink2); display: grid; gap: 3px; }
.ct-pend { color: var(--acc); margin: 0; font-weight: 600; }
.ct-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.ct-acts .btn { padding: 0 12px; font-size: 14px; flex: 1 1 auto; }
.ct-biz { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 6px; }
.ct-biz li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; border-bottom: 1px dashed var(--line); padding-bottom: 6px; }
.ct-biz-t { font-size: 14.5px; }
.ct-duels { display: grid; gap: 12px; }
.ct-duel { display: grid; gap: 8px; border: 1px solid var(--acc); box-shadow: inset 3px 0 0 var(--acc); }
.ct-terms { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 0; font-size: 14.5px; }
.ct-terms dt { font: 600 12px var(--fh); letter-spacing: .12em; text-transform: uppercase; color: var(--mute); padding-top: 2px; }
.ct-terms dd { margin: 0; }
.ct-list, .ct-mar, .ct-events { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
.ct-list li { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.ct-rel-k { font: 600 11px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.ct-cname { font: 700 18px/1.15 var(--fh); letter-spacing: .02em; }
.ct-sub { margin-top: 14px; }
.ct-mar li { font-size: 14.5px; }
.ct-household .btn, .ct-champion .btn { margin-top: 12px; width: 100%; }
.ct-champ-name { margin-top: 6px; font-size: 22px; }
.ct-ev { border-left: 2px solid var(--line2); padding-left: 10px; display: grid; gap: 2px; }
.ct-ev[data-kind="betrayal"], .ct-ev[data-kind="revelation"] { border-left-color: var(--bad); }
.ct-ev[data-kind="duel"] { border-left-color: var(--acc); }
.ct-ev-t { font-weight: 700; font-size: 14.5px; }
.ct-done { margin-top: 12px; font-size: 13.5px; }
.ct-done summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--ink2); }
.ct-done ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; color: var(--ink2); }
.ct-opts { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); max-height: 46vh; overflow: auto; padding: 2px; margin-bottom: 0; }
.ct-find-row { align-items: center; gap: 12px; flex-wrap: wrap; }
.ct-modal input[type=text], .ct-modal select { width: 100%; }
@media (max-width: 640px) {
  .ct-seats { grid-template-columns: 1fr; }
  .ct-acts .btn { flex: 1 1 40%; }
  .ct-opts { grid-template-columns: 1fr; max-height: 40vh; }
}
`;
