/** Lane H styles (core); loaded with the module that needs them. */
export const coreCss = String.raw`
.vtd { --vtd-glass: rgba(18,26,48,.78); --vtd-glass-b: rgba(244,241,233,.16); --vtd-gold: linear-gradient(180deg,#F7D68F 0%,#F2C06B 45%,#D99A3E 100%); --vtd-bg:#10151D; --vtd-ink:#F4F1E9; --vtd-sign:#F2C06B; --vtd-screen:#72C6BD; --vtd-shadow:#566675; font-family: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif; }
.vtd *, .vtd *::before, .vtd *::after { box-sizing: border-box; }
.vtd img { max-width: none; }
/* ---------- tile overlays ---------- */
.vtd-new { position: absolute; pointer-events: none; }
.vtd-newtag { position: absolute; transform: translate(-50%, -50%); transform-origin: center; display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px 3px 7px; border-radius: 999px; background: rgba(16,22,40,.9); border: 1px solid rgba(242,192,107,.75); color: #F4F1E9; font: 700 10.5px/1.2 var(--font-geist-sans), system-ui, sans-serif; letter-spacing: .08em; white-space: nowrap; box-shadow: 0 4px 14px rgba(4,8,20,.45); }
.vtd-newtag i { width: 6px; height: 6px; border-radius: 50%; background: #F2C06B; box-shadow: 0 0 6px #F2C06B; }
.vtd-newtag span { font-weight: 500; letter-spacing: 0; opacity: .65; }
.vtd-shimmer { animation: vtd-shimmer 3.6s ease-in-out infinite; }
@keyframes vtd-shimmer { 0% { transform: translateX(-340px); opacity: 0 } 15% { opacity: 1 } 60% { opacity: 1 } 75%,100% { transform: translateX(340px); opacity: 0 } }
.vtd-ring { animation: vtd-ring 2.2s ease-in-out infinite; }
@keyframes vtd-ring { 0%,100% { opacity: .45 } 50% { opacity: 1 } }

/* ---------- HUD ---------- */
.vtd-hud { pointer-events: auto; display: flex; flex-direction: column; gap: 8px; width: min(360px, calc(100vw - 24px)); color: var(--vtd-ink); }
.vtd-bar { display: flex; gap: 6px; align-items: center; }
.vtd-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 42px; min-width: 42px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--vtd-glass-b); background: var(--vtd-glass); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); color: var(--vtd-ink); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; box-shadow: 0 6px 20px rgba(4,8,20,.45), inset 0 1px 0 rgba(255,255,255,.06); transition: transform .12s ease, background-color .15s ease, border-color .15s ease; -webkit-tap-highlight-color: transparent; position: relative; white-space: nowrap; }
.vtd-btn:hover { background: rgba(30,42,72,.86); border-color: rgba(244,241,233,.32); }
.vtd-btn:active { transform: scale(.96); }
.vtd-btn:focus-visible, .vtd-input:focus-visible, .vtd-chip:focus-visible, .vtd-row:focus-visible { outline: 2px solid var(--vtd-screen); outline-offset: 2px; }
.vtd-btn[aria-pressed="true"], .vtd-btn[aria-expanded="true"] { border-color: var(--vtd-sign); color: var(--vtd-sign); }
.vtd-btn.icon { padding: 0; width: 42px; }
.vtd-btn.primary { background: var(--vtd-gold); color: #1b1407; border-color: rgba(255,236,190,.7); font-weight: 750; box-shadow: 0 6px 18px rgba(242,192,107,.28), inset 0 1px 0 rgba(255,255,255,.45), inset 0 -2px 0 rgba(120,70,10,.25); }
.vtd-btn.primary:hover { filter: brightness(1.06); background: var(--vtd-gold); }
.vtd-btn.ghost { box-shadow: none; background: rgba(244,241,233,.05); -webkit-backdrop-filter: none; backdrop-filter: none; border-color: rgba(244,241,233,.22); }
.vtd-btn.sm { height: 34px; min-width: 34px; font-size: 12.5px; padding: 0 12px; }
.vtd-badge { position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--vtd-sign); color: var(--vtd-bg); font-size: 11px; font-weight: 800; display: grid; place-items: center; border: 1.5px solid var(--vtd-bg); }
.vtd-search { flex: 1; min-width: 0; position: relative; }
.vtd-input { width: 100%; height: 42px; border-radius: 999px; border: 1px solid rgba(244,241,233,.28); background: var(--vtd-glass); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); color: var(--vtd-ink); font: inherit; font-size: 14.5px; padding: 0 14px 0 40px; box-shadow: 0 6px 20px rgba(4,8,20,.45); }
.vtd-input:focus { border-color: rgba(242,192,107,.7); outline: none; }
.vtd-input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.vtd-input::placeholder { color: rgba(244,241,233,.55); }
.vtd-search svg { position: absolute; z-index: 1; left: 14px; top: 50%; translate: 0 -50%; pointer-events: none; opacity: .8; }
.vtd-chipbar { display: inline-flex; align-items: center; gap: 8px; padding: 5px 5px 5px 14px; border-radius: 999px; border: 1px solid rgba(242,192,107,.6); background: rgba(16,22,40,.94);  box-shadow: 0 6px 20px rgba(4,8,20,.45); font-size: 12.5px; max-width: 100%; animation: vtd-drop .22s ease both; }
.vtd-chipbar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vtd-hide-sm { }
.vtd-show-sm { display: none; }
/* an open discovery panel sits above the other docks (they are later in the DOM) */
.vt-dock:has(.vtd-panel) { z-index: 45; }
.vtd-icons { display: inline-flex; gap: 6px; }
.vtd-panel-skeleton { height: 120px; border-radius: 20px; background: rgba(16,22,40,.6); border: 1px solid rgba(244,241,233,.1); }
.vtd-icons-bottom { display: none; }
@media (max-width: 480px) {
  .vtd-hide-sm { display: none; }
  .vtd-panel { max-height: 46vh; }
  /* stay inside the left column: the host's top-right dock (sign in, presence, launch card) owns the right side */
  .vtd-hud { width: min(224px, calc(100vw - 24px)); }
  .vtd-icons-top { display: none; }
  .vtd-icons-bottom { display: inline-flex; gap: 5px; }
  .vtd-bar { gap: 5px; }
  .vtd-icons-bottom .vtd-btn.icon { width: 38px; min-width: 38px; height: 38px; }
  .vtd-bar .vtd-btn.primary { height: 38px; padding: 0 12px; }
  .vtd-show-sm { display: inline; }
  .vtd-panel { width: calc(100vw - 24px); }
}
.vtd-spin { animation: vtd-spin .9s linear infinite; }
@keyframes vtd-spin { to { transform: rotate(360deg) } }
.vtd-roll { animation: vtd-roll .5s ease-out both; }
@keyframes vtd-roll { from { transform: rotate(-120deg); opacity: .4 } to { transform: none; opacity: 1 } }

@media (prefers-reduced-motion: reduce) {
  .vtd-net, .vtd-flow, .vtd-node, .vtd-shimmer, .vtd-ring, .vtd-wave i, .vtd-roll, .vtd-spin, .vtd-label, .vtd-panel, .vtd-tour, .vtd-vignette, .vtd-chipbar { animation: none !important; }
  .vtd-shimmer { opacity: 0; }
  .vtd-btn, .vtd-dot { transition: none; }
}
/* quality tiers: low = static (no sweeps, rings, pulses, filters); medium = CSS motion only */
html[data-vtd-q="low"] .vtd-shimmer { display: none; }
html[data-vtd-q="low"] .vtd-ring, html[data-vtd-q="low"] .vtd-flow, html[data-vtd-q="low"] .vtd-node, html[data-vtd-q="low"] .vtd-wave i, html[data-vtd-q="low"] .vtd-label-below, html[data-vtd-q="low"] .vtd-roll { animation: none !important; }
html[data-vtd-q="low"] .vtd-ringglow { filter: none !important; }
html[data-vtd-q="low"] .vtd-vignette { display: none; }
html[data-vtd-q="low"] .vtd-btn, html[data-vtd-q="low"] .vtd-input, html[data-vtd-q="low"] .vtd-panel { -webkit-backdrop-filter: none; backdrop-filter: none; background-color: rgba(16,22,40,.95); }
/* paused when the tab is hidden or the map is zoomed far out (set once on <html> by the HUD) */
html[data-vtd-paused] .vtd-shimmer, html[data-vtd-paused] .vtd-ring, html[data-vtd-paused] .vtd-flow, html[data-vtd-paused] .vtd-node { animation-play-state: paused; }
`;
