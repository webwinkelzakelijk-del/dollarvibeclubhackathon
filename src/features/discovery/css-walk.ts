/** Lane H styles (walk); loaded with the module that needs them. */
export const walkCss = String.raw`
/* ---------- walkways ---------- */
.vtd-flow { animation: vtd-flow 1.6s linear infinite; }
@keyframes vtd-flow { to { stroke-dashoffset: -40; } }
.vtd-node { transform-box: fill-box; transform-origin: center; animation: vtd-node 3s ease-in-out infinite; }
@keyframes vtd-node { 0%,100% { transform: scale(.8); opacity: .2 } 50% { transform: scale(1.1); opacity: .45 } }
.vtd-label { position: absolute; pointer-events: none; transform-origin: 50% 100%; }
.vtd-label-below { transform-origin: 50% 0; animation: vtd-pop .32s ease-out both; }
@keyframes vtd-pop { from { opacity: 0; translate: 0 4px; } to { opacity: 1; translate: 0 0; } }
.vtd-label-card { width: max-content; max-width: 280px; background: rgba(16,22,40,.95); border: 1px solid rgba(242,192,107,.55); border-radius: 14px; padding: 8px 12px 9px; color: var(--vtd-ink); font-size: 12.5px; line-height: 1.35; box-shadow: 0 10px 28px rgba(4,8,20,.45); }
.vtd-label-row { margin-top: 5px; display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.vtd-label-row i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.vtd-label-row em { font-style: normal; opacity: .62; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
.vtd-label-row span { color: var(--vtd-ink); font-weight: 700; }
.vtd-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px; border-radius: 999px; background: rgba(16,22,40,.95); border: 1px solid rgba(244,241,233,.22); color: var(--vtd-ink); font-size: 12px; font-weight: 650; white-space: nowrap; box-shadow: 0 6px 18px rgba(4,8,20,.5);  }
.vtd-pill i { width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 8px currentColor; }
.vtd-label-card b { color: rgba(244,241,233,.6); font-weight: 650; display: block; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 2px; }
`;
