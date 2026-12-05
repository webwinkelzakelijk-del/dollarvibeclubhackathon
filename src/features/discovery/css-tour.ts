/** Lane H styles (tour); loaded with the module that needs them. */
export const tourCss = String.raw`
/* ---------- tour ---------- */
.vtd-tour { position: fixed; z-index: 80; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); translate: -50% 0; width: min(560px, calc(100vw - 24px)); pointer-events: auto; color: var(--vtd-ink); animation: vtd-rise .4s ease-out both; }
@keyframes vtd-rise { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
.vtd-tour-card { background: rgba(16,22,40,.96);  border: 1px solid rgba(242,192,107,.45); border-radius: 22px; box-shadow: 0 18px 50px rgba(4,8,20,.6), 0 0 30px rgba(242,192,107,.12); overflow: hidden; }
.vtd-tour-head { display: flex; align-items: center; gap: 10px; padding: 12px 14px 0; }
.vtd-tour-head img { width: 52px; height: 52px; object-fit: contain; object-position: 50% 80%; flex: none; }
.vtd-tour-head .k { font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--vtd-sign); font-weight: 700; }
.vtd-tour-head .n { font-size: 18px; font-weight: 750; line-height: 1.15; }
.vtd-tour-text { padding: 8px 16px 12px; font-size: 15px; line-height: 1.5; max-height: 30vh; overflow: auto; margin: 0; }
@media (max-width: 480px) { .vtd-tour-text { font-size: 14px; max-height: 24vh; } .vtd-tour-head img { width: 40px; height: 40px; } }
.vtd-tour-text .w { transition: color .2s ease; }
.vtd-tour-text .w.on { color: var(--vtd-sign); }
.vtd-tour-foot { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-top: 1px solid rgba(244,241,233,.14); }
.vtd-dots { display: flex; gap: 5px; flex: 1; flex-wrap: wrap; }
.vtd-dot { appearance: none; border: 0; padding: 0; width: 8px; height: 8px; border-radius: 4px; background: rgba(244,241,233,.3); cursor: pointer; transition: width .25s ease, background-color .25s ease; }
.vtd-dot.on { width: 22px; background: var(--vtd-sign); }
.vtd-dot.done { background: var(--vtd-screen); }
.vtd-wave { display: inline-flex; gap: 2px; align-items: center; height: 14px; }
.vtd-wave i { width: 3px; height: 100%; background: var(--vtd-screen); border-radius: 2px; transform-origin: 50% 100%; animation: vtd-wave .9s ease-in-out infinite; }
.vtd-wave i:nth-child(2) { animation-delay: .15s } .vtd-wave i:nth-child(3) { animation-delay: .3s } .vtd-wave i:nth-child(4) { animation-delay: .45s }
@keyframes vtd-wave { 0%,100% { transform: scaleY(.3) } 50% { transform: scaleY(1) } }
.vtd-wave.off i { animation: none; transform: scaleY(.3); }
.vtd-progress { height: 3px; background: rgba(244,241,233,.1); }
@keyframes vtd-bar { from { transform: scaleX(0) } to { transform: scaleX(1) } }
.vtd-progress i { display: block; height: 100%; background: var(--vtd-sign); transform-origin: 0 50%; transform: scaleX(0); }
.vtd-vignette { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(16,21,29,.55) 100%); animation: vtd-fade .6s ease both; }
@keyframes vtd-fade { from { opacity: 0 } to { opacity: 1 } }
`;
