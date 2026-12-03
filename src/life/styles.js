// Phase 4 styles, injected by the installer (kept out of src/styles.css so phases don't collide).
export const LIFE_CSS = `
body.life-open { overflow: hidden; }
.life-screen { position: fixed; inset: 0; z-index: 40; overflow-y: auto; overscroll-behavior: contain;
  background: radial-gradient(120% 70% at 50% 0%, light-dark(#efe2d6, #241914) 0%, light-dark(#f2e8e0, #120d0b) 60%) fixed, var(--bg);
  padding: clamp(28px, 7vw, 84px) max(5vw, 16px) 72px; animation: life-in .5s ease-out; }
@keyframes life-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .life-screen { animation: none; } }
.life-inner { max-width: 820px; margin: 0 auto; display: grid; gap: 18px; }
.obit { text-align: center; display: grid; justify-items: center; gap: 6px; }
.obit .kicker { color: var(--mute); }
.obit-name { font-size: clamp(44px, 9vw, 92px); text-transform: uppercase; letter-spacing: .05em; line-height: .95; margin-top: 10px; outline: none; overflow-wrap: anywhere; }
.obit-years { font: 600 clamp(18px, 2.6vw, 24px) var(--fh); letter-spacing: .3em; color: var(--acc); display: flex; align-items: center; gap: 14px; }
.obit-years::before, .obit-years::after { content: ""; width: clamp(28px, 8vw, 80px); height: 1px; background: var(--line2); }
.obit-cause { font-style: italic; font-size: clamp(18px, 2.3vw, 22px); color: var(--ink2); max-width: 52ch; margin: 14px 0 4px; }
.obit-facts { display: flex; flex-wrap: wrap; justify-content: center; gap: 0; margin: 14px 0 6px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); width: 100%; }
.obit-facts > div { padding: 12px 20px; display: grid; gap: 2px; }
.obit-facts > div + div { border-left: 1px dashed var(--line); }
.obit-facts dt { font: 600 11px var(--fh); letter-spacing: .18em; text-transform: uppercase; color: var(--mute); }
.obit-facts dd { margin: 0; font: 600 18px var(--fh); letter-spacing: .03em; }
.obit-sec { width: 100%; text-align: left; margin-top: 18px; }
.obit-h { font-size: 15px; letter-spacing: .2em; text-transform: uppercase; color: var(--acc); margin-bottom: 10px; display: flex; gap: 12px; align-items: center; }
.obit-h::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.obit-deeds { margin: 0; padding-left: 22px; display: grid; gap: 6px; color: var(--ink2); }
.obit-left { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px 18px; }
.obit-left li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; padding: 6px 0; border-bottom: 1px dashed var(--line); }
.obit-purse { color: var(--mute); margin-top: 12px; }
.life-acts { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 26px; }
.life-title { font-size: clamp(30px, 5vw, 48px); text-transform: uppercase; letter-spacing: .03em; margin: 6px 0 8px; outline: none; }
.heir-group { margin-top: 14px; }
.heir-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
.heir-card { background: var(--panel); border: 1px solid var(--line2); border-radius: var(--r); padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; }
.heir-card.off { opacity: .6; }
.heir-rel { font: 600 14px var(--fh); letter-spacing: .1em; text-transform: uppercase; color: var(--acc); }
.heir-card .known { flex: 1; margin-bottom: 8px; }
.heir-pick { margin-top: auto; width: 100%; }
.inherit { margin: 4px 0 8px; padding-left: 20px; display: grid; gap: 6px; color: var(--ink2); }
.inherit-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 6px 0 4px; }
.inherit-stats > div { background: var(--panel); border: 1px solid var(--line); border-radius: var(--r); padding: 10px 12px; display: grid; gap: 2px; }
.inherit-stats .cap { font: 600 11px var(--fh); letter-spacing: .16em; text-transform: uppercase; color: var(--mute); }
.inherit-stats b { font: 700 24px/1 var(--fh); }
.life-writing { border-left: 2px solid var(--acc); padding: 8px 0 4px 14px; margin: 10px 0; }
.life-writing .prose p { font-size: 17px; line-height: 1.6; }
.confirm .life-acts, .heirs .life-acts { justify-content: flex-start; }
.lineage-line { font: 600 13px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); margin-top: 6px; }
.lineage-line b { color: var(--acc); font-weight: 700; }

/* ---------- forge ---------- */
.forge-intro { margin-bottom: 18px; max-width: 760px; }
.forge-wrap { display: grid; grid-template-columns: 330px minmax(0, 1fr); gap: 24px; align-items: start; }
.forge-form { position: sticky; top: 108px; max-height: calc(100vh - 124px); overflow: auto; display: grid; gap: 0; }
.forge-form .seg { margin-bottom: 16px; width: 100%; }
.forge-form .field { margin-bottom: 12px; }
.forge-form select, .ring-pick select { width: 100%; min-height: 44px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.forge-status { min-height: 22px; font-size: 14px; color: var(--mute); margin: 10px 0 0; }
.forge-status.err { color: var(--bad); }
.fcards { display: grid; gap: 14px; margin-bottom: 26px; }
.fgroup { border: 1px dashed var(--line2); border-radius: var(--r); padding: 12px; display: grid; gap: 12px; }
.fgroup-title { font-size: 22px; text-transform: uppercase; letter-spacing: .04em; }
.fcard { background: var(--panel); border: 1px solid var(--line); border-left: 3px solid var(--line2); border-radius: var(--r); padding: 14px 16px; display: grid; gap: 8px; }
.fcard.kept { border-left-color: var(--acc); align-content: start; }
.fcard-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 12px; }
.fname { font-size: 24px; }
.ftags { display: flex; flex-wrap: wrap; gap: 6px; }
.ftag { font-size: 13px; background: var(--panel2); border: 1px solid var(--line); border-radius: 2px; padding: 2px 8px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.ftag.t { background: transparent; border-color: var(--acc); color: var(--acc); }
.ftag.in { border-color: var(--good); color: var(--good); }
.fcols { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 20px; }
.ff { margin: 0 0 10px; }
.ff b { display: block; font: 600 12px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--mute); }
.ff div { white-space: pre-wrap; overflow-wrap: anywhere; }
[contenteditable=true] { background: var(--bg); border-radius: 2px; padding: 4px 6px; outline: 1px dashed var(--line2); min-height: 1.5em; }
.fhooks { margin: 2px 0 0; padding-left: 18px; }
.fskills .meter:first-child { margin-top: 0; }
.facts-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
.ring-pick { display: grid; gap: 4px; min-width: 170px; }
.forge-kept { margin-top: 10px; }
.forge-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 12px; }
.kept-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.dossier-more summary { cursor: pointer; font: 600 13px var(--fh); letter-spacing: .14em; text-transform: uppercase; color: var(--acc); min-height: 32px; display: flex; align-items: center; }
.tag.forged { margin-left: 6px; color: var(--mid); border-color: var(--mid); }
@media (max-width: 900px) {
  .forge-wrap { grid-template-columns: minmax(0, 1fr); }
  .forge-form { position: static; max-height: none; }
}
@media (max-width: 640px) {
  .fcols { grid-template-columns: minmax(0, 1fr); }
  .inherit-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .obit-facts > div { padding: 10px 12px; }
  .obit-facts > div + div { border-left: 0; }
  .facts-row .btn, .ring-pick { flex: 1 1 140px; }
  .life-acts .btn { flex: 1 1 100%; }
}
`;
