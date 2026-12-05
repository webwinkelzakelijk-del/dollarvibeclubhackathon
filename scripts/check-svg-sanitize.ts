/**
 * Unit-style checks for src/lib/svg-sanitize.ts.
 * Run: npx tsx scripts/check-svg-sanitize.ts
 */
import { sanitizeSvg, SvgRejected } from "../src/lib/svg-sanitize";
import { placeholderArt } from "../src/db/seed-art";

let failed = 0;
const ok = (name: string) => console.log(`  PASS  ${name}`);
const bad = (name: string, why: string) => {
  failed++;
  console.log(`  FAIL  ${name}: ${why}`);
};

function expectReject(name: string, svg: string, match?: RegExp) {
  try {
    const out = sanitizeSvg(svg);
    bad(name, `was accepted -> ${out.slice(0, 160)}`);
  } catch (e) {
    if (!(e instanceof SvgRejected)) return bad(name, `threw non-SvgRejected: ${e}`);
    if (match && !match.test(e.message)) return bad(name, `wrong message: ${e.message}`);
    ok(`${name}  (rejected: ${e.message})`);
  }
}

function expectKeep(name: string, svg: string, mustContain: (string | RegExp)[] = [], mustNotContain: (string | RegExp)[] = []) {
  try {
    const out = sanitizeSvg(svg);
    for (const m of mustContain) if (!(typeof m === "string" ? out.includes(m) : m.test(out))) return bad(name, `output lost ${m}\n${out}`);
    for (const m of mustNotContain) if (typeof m === "string" ? out.includes(m) : m.test(out)) return bad(name, `output still has ${m}\n${out}`);
    ok(name);
    return out;
  } catch (e) {
    bad(name, `rejected: ${(e as Error).message}`);
  }
}

const S = (body: string, rootAttrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 512 512"${rootAttrs}>${body}</svg>`;
// A real 1x1 transparent webp/png as base64.
const WEBP_1PX = "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

console.log("\nMalicious samples (must be rejected):");
expectReject("script element", S(`<script>alert(1)</script>`), /script/);
expectReject("script in namespace", S(`<svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script>`), /script/);
expectReject("onload handler", S(`<rect onload="alert(1)" width="10" height="10"/>`), /Event handler/);
expectReject("ONCLICK uppercase", S(`<g ONCLICK="alert(1)"/>`), /Event handler/);
expectReject("foreignObject", S(`<foreignObject><iframe src="https://evil"/></foreignObject>`), /foreignObject/);
expectReject("javascript: href on use", S(`<use href="javascript:alert(1)"/>`), /javascript/);
expectReject("entity-obfuscated javascript:", S(`<use xlink:href="&#106;avascript:alert(1)"/>`), /javascript/);
expectReject("tab-obfuscated javascript:", S(`<use href="java&#x09;script:alert(1)"/>`), /javascript/);
expectReject("external href on use", S(`<use href="https://evil.example/sprite.svg#a"/>`), /External href/);
expectReject("external image", S(`<image href="https://evil.example/x.png" width="10" height="10"/>`), /data:image/);
expectReject("svg+xml data image", S(`<image href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" width="10" height="10"/>`), /data:image/);
expectReject("animate href to javascript", S(`<a><animate attributeName="href" to="javascript:alert(1)"/></a>`), /javascript|Animating/);
expectReject("set xlink:href", S(`<set attributeName="xlink:href" to="#x"/>`), /Animating/);
expectReject("iframe", S(`<iframe src="https://evil"/>`), /frames/);
expectReject("DOCTYPE entity bomb", `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><svg>&b;</svg>`, /DOCTYPE/);
expectReject("non-svg root", `<html><body>hi</body></html>`, /HTML|Root/);
expectReject("malformed XML", `<svg><g></svg>`, /well-formed/);
expectReject("escaped @import in CSS", S(`<style>\\40 import "https://evil/x.css";</style>`), /Obfuscated/);
expectReject("escaped url() in CSS", S(`<style>rect{fill:\\75 rl(https://evil/x)}</style>`), /Obfuscated/);
expectReject("over 2 MB", S(`<path d="${"M0 0 L1 1 ".repeat(220_000)}"/>`), /larger/);

console.log("\nStripped but accepted:");
expectKeep(
  "CSS @import + external url() + expression() stripped",
  S(`<style>@import url(https://evil/x.css); rect{fill:url(https://evil/p.png);width:expression(alert(1))} .ok{fill:url(#g)}</style><rect class="ok" width="5" height="5"/>`),
  ["url(#g)"],
  ["@import", "evil", "expression"],
);
expectKeep(
  "style attribute external url stripped",
  S(`<rect style="fill:url('https://evil/x');stroke:#F4F1E9" width="5" height="5"/>`),
  ["stroke:#F4F1E9"],
  ["evil"],
);
expectKeep("fill=url(http) attribute dropped", S(`<rect fill="url(http://evil/x)" width="5" height="5"/>`), ["<rect"], ["evil"]);
expectKeep(
  "editor junk + comments dropped",
  S(`<!-- hi --><metadata><rdf:RDF/></metadata><sodipodi:namedview xmlns:sodipodi="x"/><rect inkscape:label="a" width="5" height="5"/>`),
  ["<rect"],
  ["metadata", "sodipodi", "inkscape", "<!--"],
);
expectKeep("root size forced to 512", `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="5" height="5"/></svg>`, [
  'width="512" height="512" viewBox="0 0 512 512"',
], ['width="100"']);

console.log("\nGood art (must be kept):");
expectKeep(
  "animated room: CSS @keyframes + SMIL + gradients + use",
  S(`<defs><linearGradient id="g"><stop offset="0" stop-color="#72C6BD"/><stop offset="1" stop-color="#10151D"/></linearGradient>
  <g id="spark"><circle r="3" fill="#F2C06B"/></g></defs>
  <style><![CDATA[@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}} .on-air{animation:blink 1.2s steps(2) infinite} g > .scr{fill:url(#g)}]]></style>
  <polygon points="256,256 512,384 256,512 0,384" fill="#10151D" stroke="#F4F1E9" stroke-width="3"/>
  <rect class="on-air" x="200" y="100" width="90" height="30" rx="4" fill="#F2C06B"/>
  <text x="245" y="121" text-anchor="middle" font-family="sans-serif">ON AIR &amp; LIVE</text>
  <rect class="scr" x="330" y="300" width="64" height="42"><animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite"/></rect>
  <use href="#spark" x="40" y="40"><animateTransform attributeName="transform" type="translate" values="0 0;10 0;0 0" dur="3s" repeatCount="indefinite"/></use>
  <path id="p" d="M10 10 L100 100" fill="none"/><circle r="2"><animateMotion dur="4s" repeatCount="indefinite"><mpath xlink:href="#p"/></animateMotion></circle>`),
  ["@keyframes blink", "animation:blink", "<animate ", "<animateTransform", "<animateMotion", "<mpath", 'href="#spark"', "ON AIR &amp; LIVE", "url(#g)", "g &gt; .scr"],
);
expectKeep(
  "hybrid room: embedded data:image/webp base layer + animated overlay",
  S(`<style>@keyframes scan{from{transform:translateX(0)}to{transform:translateX(40px)}} .scan{animation:scan 2s linear infinite alternate}</style>
  <image href="data:image/webp;base64,${WEBP_1PX}" x="0" y="0" width="512" height="512"/>
  <image xlink:href="data:image/png;base64,${PNG_1PX}" x="10" y="10" width="20" height="20"/>
  <rect class="scan" x="330" y="300" width="8" height="42" fill="#72C6BD" opacity=".7"/>`),
  [`data:image/webp;base64,${WEBP_1PX}`, `data:image/png;base64,${PNG_1PX}`, "@keyframes scan", 'class="scan"'],
);
const seed = expectKeep("seed placeholder art round-trips", placeholderArt("Tom & Jerry <Co>"), ["@keyframes blink", "Tom &amp; Jerry &lt;Co&gt;"]);
if (seed) {
  const again = sanitizeSvg(seed);
  if (again === seed) ok("sanitizer is idempotent");
  else bad("sanitizer is idempotent", `\n${seed}\n---\n${again}`);
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll sanitizer checks passed.");
process.exit(failed ? 1 : 0);
