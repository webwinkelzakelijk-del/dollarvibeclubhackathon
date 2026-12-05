import "server-only";
import { createHash } from "node:crypto";
import { artUrls } from "@/lib/art";
import { brandTone } from "../brand";
import type { ShareRoom } from "./data";

const e = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Reports the document height to the embedding page (public/embed.js resizes the iframe). */
const SIZE_SCRIPT = `(function(){var s=document.documentElement.getAttribute("data-slug");var last=0;function post(){var h=Math.ceil(document.querySelector(".card").getBoundingClientRect().height)+2;if(h!==last){last=h;try{parent.postMessage({type:"vibetribe:embed-size",slug:s,height:h},"*")}catch(e){}}}if("ResizeObserver" in window){new ResizeObserver(post).observe(document.body)}window.addEventListener("load",post);post()})();`;
const SIZE_SCRIPT_HASH = createHash("sha256").update(SIZE_SCRIPT).digest("base64");

export const EMBED_CSP = [
  "default-src 'none'",
  "img-src 'self' data:",
  "style-src 'unsafe-inline'",
  `script-src 'sha256-${SIZE_SCRIPT_HASH}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors *",
].join("; ");

const CSS = `
*{box-sizing:border-box;margin:0}
html,body{background:transparent;color:#F4F1E9;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}
.card{position:relative;display:grid;grid-template-columns:minmax(120px,38%) 1fr;align-items:center;gap:4px 14px;padding:14px 16px 12px 8px;border-radius:18px;overflow:hidden;
  background:radial-gradient(80% 110% at 18% 70%,color-mix(in srgb,var(--brand) 26%,transparent),transparent 62%),linear-gradient(180deg,#141B25,#10151D);
  border:1.5px solid rgba(244,241,233,.16);box-shadow:inset 0 1px 0 rgba(244,241,233,.06)}
.art{position:relative;display:block;aspect-ratio:1;align-self:stretch;max-height:220px;margin:auto 0}
.art img{position:relative;width:100%;height:100%;object-fit:contain;animation:float 5s ease-in-out infinite;will-change:transform;filter:drop-shadow(0 10px 14px rgba(0,0,0,.45))}
.art:before{content:"";position:absolute;left:10%;right:10%;bottom:2%;height:18%;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--brand) 55%,transparent),transparent);animation:shadow 5s ease-in-out infinite}
.body{min-width:0;padding:4px 0}
.chip{display:inline-flex;gap:6px;align-items:center;font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--brand-dark);margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.chip i{width:6px;height:6px;border-radius:50%;background:var(--brand-dark);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand-dark) 25%,transparent);animation:pulse 2.8s ease-in-out infinite}
.logo{width:22px;height:22px;border-radius:6px;object-fit:contain;background:rgba(255,255,255,.06);padding:2px;margin-right:2px}
h1{font-size:clamp(18px,5.4vw,24px);line-height:1.1;font-weight:750;letter-spacing:-.02em;overflow-wrap:anywhere}
p{font-size:13.5px;line-height:1.4;color:rgba(244,241,233,.78);margin-top:5px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.meta{display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:9px;font-size:12px;color:rgba(244,241,233,.7)}
.meta b{color:#F2C06B;font-weight:700}
.votes{display:inline-flex;align-items:center;gap:5px}
.votes svg{width:11px;height:11px}
.ctas{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 13px;border-radius:11px;font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap;transition:transform .14s,background .14s,border-color .14s}
.btn:active{transform:scale(.97)}
.primary{background:var(--brand);color:var(--on-brand)}
.primary:hover{filter:brightness(1.08)}
.ghost{border:1.5px solid rgba(244,241,233,.28);color:#F4F1E9}
.ghost:hover{border-color:var(--brand-dark);color:var(--brand-dark)}
.ghost span{display:inline-block;transition:transform .18s}
.ghost:hover span{transform:translateX(3px)}
.brand{position:absolute;right:12px;top:10px;display:flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:rgba(244,241,233,.55);text-decoration:none}
.brand em{font-style:normal;color:rgba(242,192,107,.75)}
.brand svg{width:15px;height:15px}
@media (max-width:420px){
  .card{grid-template-columns:1fr;padding:12px 14px 14px;text-align:left}
  .art{max-height:170px;width:62%;margin:0 auto -4px}
  .brand{top:8px}
}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes shadow{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.92);opacity:.75}}
@keyframes pulse{50%{box-shadow:0 0 0 6px rgba(114,198,189,0)}}
@media (prefers-reduced-motion:reduce){.art img,.art:before,.chip i{animation:none}.btn,.ghost span{transition:none}}
`;

const MARK = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4 L38 13 L20 22 L2 13 Z" fill="#10151D" stroke="#F4F1E9" stroke-width="2.6" stroke-linejoin="round"/><path d="M2 13 L2 20 L20 29 L20 22 Z M38 13 L38 20 L20 29 L20 22 Z" fill="#566675" stroke="#F4F1E9" stroke-width="2.6" stroke-linejoin="round"/><rect x="15" y="5" width="10" height="7" rx="1.5" fill="#72C6BD"/></svg>`;

export function embedHtml(room: ShareRoom, origin: string): string {
  const p = room.profile;
  const tone = brandTone(p);
  const logo = tone.logo && /^data:image\/(png|webp|svg\+xml);base64,/.test(tone.logo) ? tone.logo : null;
  const profileUrl = `${origin}/p/${encodeURIComponent(room.slug)}`;
  // SECURITY (lane S): raw HTML, so never emit a non-http(s) CTA href (rooms approved before the
  // ProfileSchema tightening may still hold javascript:/data: URLs). Falls back to the profile.
  const where = [p.region, p.country].filter(Boolean).join(", ");
  const metric = p.metric ? `<span><b>${e(p.metric.value)}</b> ${e(p.metric.label)}</span>` : "";
  const votes = `<span class="votes"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5 L11 10 H1 Z" fill="#F2C06B"/></svg><b>${room.netVotes}</b> upvote${room.netVotes === 1 ? "" : "s"}</span>`;
  return `<!doctype html>
<html lang="en" data-slug="${e(room.slug)}" style="--brand:${tone.primary};--brand-dark:${tone.onDark};--on-brand:${tone.onPrimary}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(p.name)} on Vibe Tribe</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${e(profileUrl)}">
<style>${CSS}</style>
</head>
<body>
<article class="card">
  <a class="art" href="${e(profileUrl)}" target="_blank" rel="noopener" aria-label="Visit ${e(p.name)} in Vibe Tribe">
    <img src="${origin}${e(artUrls(room.versionId, room.artHash).artUrl)}" alt="${e(p.name)}'s room" width="512" height="512" decoding="async" fetchpriority="high">
  </a>
  <div class="body">
    <div class="chip">${logo ? `<img class="logo" src="${e(logo)}" alt="">` : "<i></i>"}${e(p.category)}${where ? ` · ${e(where)}` : ""}</div>
    <h1>${e(p.name)}</h1>
    <p>${e(p.tagline)}</p>
    <div class="meta">${votes}${metric}</div>
    <div class="ctas">
      <a class="btn primary" href="${e(/^https?:\/\//i.test(p.cta.url) ? p.cta.url : profileUrl)}" target="_blank" rel="noopener nofollow">${e(p.cta.label)}</a>
      <a class="btn ghost" href="${e(profileUrl)}" target="_blank" rel="noopener">Visit in Vibe Tribe&nbsp;<span>→</span></a>
    </div>
  </div>
  <a class="brand" href="${e(origin)}/" target="_blank" rel="noopener">${MARK}<span>vibe<em>tribe</em></span></a>
</article>
<script>${SIZE_SCRIPT}</script>
</body>
</html>`;
}

export function notFoundHtml(): string {
  return `<!doctype html><html lang="en" style="--brand:#F2C06B;--brand-dark:#F2C06B;--on-brand:#10151D"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Room not found</title><style>${CSS}</style></head><body><article class="card" style="grid-template-columns:1fr;padding:18px"><div class="body"><div class="chip"><i></i>Vibe Tribe</div><h1>This room isn’t open yet</h1><p>It may still be under review. Check back soon.</p></div></article><script>${SIZE_SCRIPT}</script></body></html>`;
}
