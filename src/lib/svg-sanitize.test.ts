/**
 * Lane S regression tests for the SVG sanitizer + the resvg external-reference guard.
 * Run: npx tsx --test src/lib/svg-sanitize.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeSvg, svgHasExternalRefs, SvgRejected } from "./svg-sanitize";

const wrap = (inner: string, rootAttrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${rootAttrs} viewBox="0 0 512 512">${inner}</svg>`;

/** Output must never contain an executable / external construct, whether it was rejected or stripped. */
function assertSafe(svg: string, label: string) {
  let out: string;
  try {
    out = sanitizeSvg(svg);
  } catch (e) {
    assert.ok(e instanceof SvgRejected, `${label}: unexpected error ${e}`);
    return;
  }
  const lower = out.toLowerCase();
  assert.ok(!/<script|<foreignobject|<iframe|\son[a-z]+=|javascript:|vbscript:/.test(lower), `${label}: dangerous output ${out}`);
  for (const m of out.matchAll(/(?:xlink:)?href="([^"]*)"/g)) {
    assert.ok(m[1].startsWith("#") || /^data:image\/(png|jpe?g|webp);base64,/i.test(m[1]), `${label}: external href survived: ${m[1]}`);
  }
  for (const m of out.matchAll(/url\(([^)]*)\)/gi)) {
    const u = m[1].trim().replace(/^['"]|['"]$/g, "");
    assert.ok(u.startsWith("#") || u.startsWith("data:image/") || u.startsWith("data:font") || u.startsWith("data:application"), `${label}: external url() survived: ${u}`);
  }
}

const VECTORS: Record<string, string> = {
  script: wrap(`<script>alert(1)</script>`),
  scriptNs: wrap(`<svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script>`),
  onload: wrap(`<rect onload="alert(1)" width="10" height="10"/>`),
  onloadRoot: `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`,
  useExternal: wrap(`<use href="https://evil.example/x.svg#a"/>`),
  useXlinkExternal: wrap(`<use xlink:href="//evil.example/x.svg#a"/>`),
  useDataSvg: wrap(`<use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=#a"/>`),
  imageExternal: wrap(`<image href="https://evil.example/track.png" width="10" height="10"/>`),
  imageFile: wrap(`<image href="/etc/passwd" width="10" height="10"/>`),
  aJs: wrap(`<a href="javascript:alert(1)"><rect width="9" height="9"/></a>`),
  aJsEntity: wrap(`<a href="&#106;avascript:alert(1)"><rect width="9" height="9"/></a>`),
  aJsTab: wrap(`<a xlink:href="java&#x09;script:alert(1)"><rect width="9" height="9"/></a>`),
  animateHref: wrap(`<a><animate attributeName="href" to="javascript:alert(1)"/><rect width="9" height="9"/></a>`),
  setXlinkHref: wrap(`<a><set attributeName="xlink:href" to="javascript:alert(1)"/></a>`),
  animateValuesJs: wrap(`<rect width="9" height="9"><animate attributeName="fill" values="red;javascript:alert(1)"/></rect>`),
  cssUrl: wrap(`<style>rect{fill:url(https://evil.example/x)}</style><rect width="9" height="9"/>`),
  cssImport: wrap(`<style>@import url(https://evil.example/x.css);</style>`),
  cssEscapedImport: wrap(`<style>@\\69mport "https://evil.example/x.css";</style>`),
  cssEscapedUrl: wrap(`<style>rect{background:\\75rl(https://evil.example/x)}</style>`),
  styleAttrUrl: wrap(`<rect style="fill:url('https://evil.example/x')" width="9" height="9"/>`),
  fillUrlExternal: wrap(`<rect fill="url(https://evil.example/x#g)" width="9" height="9"/>`),
  entityBomb: `<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;">]>` + wrap(`<text>&b;</text>`),
  externalEntity: `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>` + wrap(`<text>&x;</text>`),
  foreignObject: wrap(`<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(1)></body></foreignObject>`),
  iframe: wrap(`<iframe src="https://evil.example"/>`),
  feImageExternal: wrap(`<filter id="f"><feImage href="https://evil.example/x.png"/></filter>`),
  dataHtml: wrap(`<a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;"><rect width="9" height="9"/></a>`),
  cdataScript: wrap(`<style><![CDATA[</style><script>alert(1)</script>]]></style>`),
  textPathExternal: wrap(`<text><textPath href="https://evil.example/p#p">x</textPath></text>`),
  mpathExternal: wrap(`<circle r="2"><animateMotion dur="1s"><mpath href="https://evil.example/p#p"/></animateMotion></circle>`),
  xhtmlNamespace: wrap(`<g xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></g>`),
};

for (const [name, svg] of Object.entries(VECTORS)) {
  test(`sanitizeSvg neutralises: ${name}`, () => assertSafe(svg, name));
}

test("sanitizeSvg keeps legitimate art", () => {
  const out = sanitizeSvg(
    wrap(
      `<defs><linearGradient id="g"><stop offset="0" stop-color="#F2C06B"/></linearGradient></defs><style>@keyframes p{50%{opacity:.5}}.s{animation:p 2s infinite}</style><rect class="s" fill="url(#g)" width="40" height="40"/><use href="#g"/><image href="data:image/png;base64,iVBORw0KGgo=" width="4" height="4"/>`,
    ),
  );
  assert.match(out, /url\(#g\)/);
  assert.match(out, /@keyframes/);
  assert.match(out, /href="#g"/);
  assert.match(out, /data:image\/png;base64/);
});

test("svgHasExternalRefs blocks local-file and remote refs (resvg reads local paths)", () => {
  const bad = [
    `<svg xmlns="http://www.w3.org/2000/svg"><image href="/dev/zero"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image xlink:href='C:/Windows/x.png'/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:l="http://www.w3.org/1999/xlink"><image l:href="file:///etc/x.png"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image href=" /etc/x.png"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image href="&#47;dev/zero"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><use href="other.svg#a"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/svg+xml;base64,PHN2Zy8+"/></svg>`,
    `<!DOCTYPE svg [<!ENTITY p "/dev/zero">]><svg xmlns="http://www.w3.org/2000/svg"><image href="&p;"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><filter id="f"><feImage href="/etc/x.png"/></filter></svg>`,
  ];
  for (const s of bad) assert.equal(svgHasExternalRefs(s), true, s);
  const ok = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/><rect fill="url(#g)"/></svg>`,
    `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,iVBORw0KGgo="/></svg>`,
  ];
  for (const s of ok) assert.equal(svgHasExternalRefs(s), false, s);
});
