/** Lane H styles (profile); loaded with the module that needs them. */
export const profileCss = String.raw`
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
`;
