/** Lane H styles (panel); loaded with the module that needs them. */
export const panelCss = String.raw`
.vtd-panel { background: var(--vtd-glass); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); border: 1px solid var(--vtd-glass-b); border-radius: 20px; box-shadow: 0 14px 40px rgba(4,8,20,.55), inset 0 1px 0 rgba(255,255,255,.05); max-height: min(58vh, 520px); overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
@keyframes vtd-drop { from { opacity: 0; transform: translateY(-4px) } to { opacity: 1; transform: none } }
.vtd-panel h3 { margin: 0; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--vtd-sign); font-weight: 700; }
.vtd-sec { padding: 12px 16px; border-bottom: 1px solid rgba(244,241,233,.08); }
.vtd-sec:last-child { border-bottom: 0; }
.vtd-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.vtd-chip { appearance: none; border: 1px solid rgba(244,241,233,.22); background: rgba(244,241,233,.05); color: var(--vtd-ink); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 12.5px; cursor: pointer; min-height: 30px; }
.vtd-chip[aria-pressed="true"] { background: var(--vtd-screen); border-color: var(--vtd-screen); color: var(--vtd-bg); font-weight: 650; }
.vtd-chip small { opacity: .6; margin-left: 4px; }
.vtd-row { appearance: none; width: 100%; display: flex; gap: 10px; align-items: center; padding: 8px 16px; background: transparent; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; min-height: 52px; }
.vtd-row:hover { background: rgba(242,192,107,.08); }
.vtd-thumb { width: 44px; height: 44px; flex: none; object-fit: contain; object-position: 50% 80%; border-radius: 10px; background: radial-gradient(circle at 50% 75%, rgba(114,198,189,.16), transparent 70%); }
.vtd-row .t { font-weight: 650; font-size: 14px; display: block; }
.vtd-row .s { font-size: 12px; opacity: .7; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vtd-row .m { min-width: 0; flex: 1; }
.vtd-tag { font-size: 10.5px; font-weight: 800; letter-spacing: .08em; padding: 2px 6px; border-radius: 6px; background: var(--vtd-sign); color: var(--vtd-bg); }
.vtd-empty { padding: 18px 14px; font-size: 13px; opacity: .75; line-height: 1.45; }
.vtd-empty a, .vtd-link { color: var(--vtd-screen); font-weight: 650; }
`;
