/**
 * Lane H styles. Rendered by every slot through <DiscoveryStyles/>; React 19 hoists + dedupes
 * <style href precedence> so it lands in <head> exactly once. All motion is transform/opacity
 * (plus SVG dash/motion on a handful of active walkways) and is switched off under prefers-reduced-motion.
 */
const css = String.raw`
.vtd { --vtd-glass: rgba(18,26,48,.78); --vtd-glass-b: rgba(244,241,233,.16); --vtd-gold: linear-gradient(180deg,#F7D68F 0%,#F2C06B 45%,#D99A3E 100%); --vtd-bg:#10151D; --vtd-ink:#F4F1E9; --vtd-sign:#F2C06B; --vtd-screen:#72C6BD; --vtd-shadow:#566675; font-family: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif; }
.vtd *, .vtd *::before, .vtd *::after { box-sizing: border-box; }
.vtd img { max-width: none; }

/* ---------- walkways ---------- */
.vtd-net { animation: vtd-breathe 6s ease-in-out infinite; }
@keyframes vtd-breathe { 0%,100% { opacity: .55 } 50% { opacity: 1 } }
.vtd-flow { animation: vtd-flow 1.6s linear infinite; }
@keyframes vtd-flow { to { stroke-dashoffset: -40; } }
.vtd-node { transform-box: fill-box; transform-origin: center; animation: vtd-node 3s ease-in-out infinite; }
@keyframes vtd-node { 0%,100% { transform: scale(.8); opacity: .2 } 50% { transform: scale(1.1); opacity: .45 } }
.vtd-label { position: absolute; pointer-events: none; transform-origin: 50% 100%; animation: vtd-pop .32s ease-out both; }
@keyframes vtd-pop { from { opacity: 0; translate: 0 4px; } to { opacity: 1; translate: 0 0; } }
.vtd-label-card { width: 300px; background: rgba(18,26,48,.9); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); border: 1px solid rgba(242,192,107,.55); border-radius: 14px; padding: 7px 11px 8px; color: var(--vtd-ink); font-size: 12px; line-height: 1.36; box-shadow: 0 8px 24px rgba(4,8,20,.55), 0 0 18px rgba(242,192,107,.18); }
.vtd-label-row { margin-top: 5px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.vtd-label-row span { color: var(--vtd-ink); font-weight: 700; }
.vtd-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px; border-radius: 999px; background: rgba(18,26,48,.88); border: 1px solid rgba(244,241,233,.22); color: var(--vtd-ink); font-size: 12px; font-weight: 650; white-space: nowrap; box-shadow: 0 6px 18px rgba(4,8,20,.5); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
.vtd-pill i { width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 8px currentColor; }
.vtd-label-card b { color: rgba(244,241,233,.6); font-weight: 650; display: block; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 2px; }

/* ---------- tile overlays ---------- */
.vtd-new { position: absolute; pointer-events: none; }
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
.vtd-panel { background: var(--vtd-glass); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); border: 1px solid var(--vtd-glass-b); border-radius: 20px; box-shadow: 0 14px 40px rgba(4,8,20,.55), inset 0 1px 0 rgba(255,255,255,.05); max-height: min(58vh, 520px); overflow: auto; overscroll-behavior: contain; animation: vtd-drop .22s cubic-bezier(.2,.9,.3,1.15) both; -webkit-overflow-scrolling: touch; }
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
.vtd-chipbar { display: inline-flex; align-items: center; gap: 8px; padding: 5px 5px 5px 14px; border-radius: 999px; border: 1px solid rgba(242,192,107,.6); background: var(--vtd-glass); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: 0 6px 20px rgba(4,8,20,.45); font-size: 12.5px; max-width: 100%; animation: vtd-drop .22s ease both; }
.vtd-chipbar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vtd-hide-sm { }
.vtd-icons { display: inline-flex; gap: 6px; }
.vtd-icons-bottom { display: none; }
@media (max-width: 480px) {
  .vtd-hide-sm { display: none; }
  .vtd-panel { max-height: 46vh; }
  .vtd-hud { width: calc(100vw - 24px); }
  .vtd-icons-top { display: none; }
  .vtd-icons-bottom { display: inline-flex; }
  .vtd-bar-top { width: calc(100% - 104px); }
}

/* ---------- tour ---------- */
.vtd-tour { position: fixed; z-index: 80; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); translate: -50% 0; width: min(560px, calc(100vw - 24px)); pointer-events: auto; color: var(--vtd-ink); animation: vtd-rise .4s ease-out both; }
@keyframes vtd-rise { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
.vtd-tour-card { background: rgba(18,26,48,.86); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); border: 1px solid rgba(242,192,107,.45); border-radius: 22px; box-shadow: 0 18px 50px rgba(4,8,20,.6), 0 0 30px rgba(242,192,107,.12); overflow: hidden; }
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

/* ---------- profile ---------- */
.vtd-nb { display: grid; gap: 12px; }
.vtd-nb-card { display: grid; grid-template-columns: 96px 1fr; gap: 14px; align-items: center; padding: 12px 14px; border-radius: 18px; border: 1px solid rgba(127,127,127,.28); background: rgba(127,127,127,.06); }
.vtd-nb-card img { width: 96px; height: 96px; object-fit: contain; object-position: 50% 80%; }
.vtd-nb-card h4 { margin: 0; font-size: 17px; font-weight: 750; }
.vtd-nb-card .c { font-size: 12px; opacity: .7; margin-top: 1px; }
.vtd-nb-card p { margin: 8px 0 10px; font-size: 14px; line-height: 1.5; }
.vtd-nb-card .why { font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: color-mix(in srgb, #F2C06B 62%, currentColor); font-weight: 700; }
.vtd-reasons { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.vtd-reasons span { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid color-mix(in srgb, #72C6BD 55%, transparent); color: color-mix(in srgb, #72C6BD 60%, currentColor); }
@media (max-width: 480px) { .vtd-nb-card { grid-template-columns: 64px 1fr; } .vtd-nb-card img { width: 64px; height: 64px; } }
.vtd-pop { position: absolute; z-index: 50; top: calc(100% + 8px); left: 0; width: min(300px, calc(100vw - 32px)); }

.vtd-spin { animation: vtd-spin .9s linear infinite; }
@keyframes vtd-spin { to { transform: rotate(360deg) } }
.vtd-roll { animation: vtd-roll .5s ease-out both; }
@keyframes vtd-roll { from { transform: rotate(-120deg); opacity: .4 } to { transform: none; opacity: 1 } }

@media (prefers-reduced-motion: reduce) {
  .vtd-net, .vtd-flow, .vtd-node, .vtd-shimmer, .vtd-ring, .vtd-wave i, .vtd-roll, .vtd-spin, .vtd-label, .vtd-panel, .vtd-tour, .vtd-vignette, .vtd-chipbar { animation: none !important; }
  .vtd-shimmer { opacity: 0; }
  .vtd-btn, .vtd-dot { transition: none; }
}
`;

export function DiscoveryStyles() {
  return (
    <style href="vt-discovery-styles" precedence="default">
      {css}
    </style>
  );
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
