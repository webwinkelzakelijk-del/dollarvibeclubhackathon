/**
 * Agent-submitted SVG sanitizer.
 *
 * Defence in depth: room art is ALWAYS rendered through <img src="..."> (never inlined),
 * so scripts cannot execute there anyway. This sanitizer additionally parses the SVG into a
 * real XML tree and rebuilds it from an element + attribute allowlist, so the stored SVG is
 * safe to serve with image/svg+xml.
 *
 *  - Hostile constructs are REJECTED with a clear message (agents get actionable feedback):
 *    <script>, <foreignObject>, frames/media, on* handlers, javascript: anywhere, external
 *    href, animating href/handlers, DOCTYPE internal subsets (entity bombs).
 *  - Harmless-but-unknown things are STRIPPED silently (editor metadata, unknown attributes,
 *    comments, processing instructions).
 *  - CSS (<style> and style="") keeps @keyframes / animation working; @import, external url()
 *    and expression() are stripped.
 *  - <image> may embed a raster base layer as data:image/png|jpeg|webp;base64 (hybrid rooms:
 *    a rendered base image + animated SVG/CSS layers on top).
 *
 * OWNER: Lane B. Keep the signature: sanitizeSvg(input: string): string, throws SvgRejected.
 */
import { XMLParser, XMLValidator } from "fast-xml-parser";

export class SvgRejected extends Error {}

/** Embedded base64 raster layers are big; 2 MB keeps a 512px webp/png base comfortably. */
const MAX_BYTES = 2_000_000;

/* --------------------------------- allowlists --------------------------------- */

const ALLOWED_ELEMENTS = new Set([
  "svg", "g", "defs", "symbol", "use", "title", "desc", "style",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "textPath",
  "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask", "marker",
  "image",
  "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix",
  "feDiffuseLighting", "feDisplacementMap", "feDistantLight", "feDropShadow", "feFlood",
  "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur", "feImage", "feMerge", "feMergeNode",
  "feMorphology", "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence",
  "animate", "animateTransform", "animateMotion", "mpath", "set",
]);

/** Containers we drop but whose (allowed) children we keep. */
const UNWRAP_ELEMENTS = new Set(["a", "switch"]);

/** Elements that are never acceptable — reject the whole SVG with a reason. */
const FORBIDDEN_ELEMENTS: Record<string, string> = {
  script: "<script> is not allowed",
  foreignobject: "<foreignObject> is not allowed",
  iframe: "Embedded frames are not allowed",
  frame: "Embedded frames are not allowed",
  embed: "<embed> is not allowed",
  object: "<object> is not allowed",
  audio: "Audio/video elements are not allowed",
  video: "Audio/video elements are not allowed",
  canvas: "<canvas> is not allowed",
  handler: "<handler> is not allowed",
  listener: "<listener> is not allowed",
  html: "HTML content is not allowed",
  body: "HTML content is not allowed",
  link: "<link> is not allowed",
  meta: "<meta> is not allowed",
  base: "<base> is not allowed",
};

const ALLOWED_ATTRS = new Set([
  // core
  "id", "class", "style", "lang", "xml:lang", "xml:space", "tabindex", "role", "focusable",
  "xmlns", "xmlns:xlink", "version", "href", "xlink:href", "xlink:title",
  // geometry
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr",
  "width", "height", "d", "points", "pathLength", "viewBox", "preserveAspectRatio", "transform",
  "transform-origin", "transform-box",
  // presentation
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity", "color",
  "display", "visibility", "overflow", "clip-path", "clip-rule", "mask", "filter", "cursor", "pointer-events",
  "mix-blend-mode", "isolation", "shape-rendering", "image-rendering", "text-rendering", "color-interpolation",
  "color-interpolation-filters", "vector-effect", "paint-order", "marker-start", "marker-mid", "marker-end",
  "stop-color", "stop-opacity", "flood-color", "flood-opacity", "lighting-color",
  // text
  "font-family", "font-size", "font-weight", "font-style", "font-variant", "font-stretch", "letter-spacing",
  "word-spacing", "text-anchor", "dominant-baseline", "alignment-baseline", "baseline-shift", "text-decoration",
  "writing-mode", "dx", "dy", "rotate", "textLength", "lengthAdjust", "startOffset", "method", "spacing", "side",
  // paint servers / containers
  "gradientUnits", "gradientTransform", "spreadMethod", "offset", "patternUnits", "patternContentUnits",
  "patternTransform", "clipPathUnits", "maskUnits", "maskContentUnits", "markerWidth", "markerHeight",
  "markerUnits", "refX", "refY", "orient",
  // filters
  "filterUnits", "primitiveUnits", "in", "in2", "result", "stdDeviation", "edgeMode", "mode", "operator",
  "k1", "k2", "k3", "k4", "values", "type", "tableValues", "slope", "intercept", "amplitude", "exponent",
  "kernelMatrix", "order", "divisor", "bias", "targetX", "targetY", "preserveAlpha", "surfaceScale",
  "diffuseConstant", "specularConstant", "specularExponent", "kernelUnitLength", "azimuth", "elevation",
  "pointsAtX", "pointsAtY", "pointsAtZ", "limitingConeAngle", "z", "scale", "xChannelSelector",
  "yChannelSelector", "radius", "baseFrequency", "numOctaves", "seed", "stitchTiles",
  // animation (SMIL)
  "attributeName", "attributeType", "begin", "dur", "end", "min", "max", "restart", "repeatCount", "repeatDur",
  "calcMode", "keyTimes", "keySplines", "keyPoints", "from", "to", "by", "additive", "accumulate", "path",
  // <style>
  "media",
]);

/** Elements whose href must point inside the document (#id). */
const RASTER_DATA_URI = /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i;

/* ----------------------------------- helpers ---------------------------------- */

type XNode = Record<string, unknown> & { ":@"?: Record<string, string | boolean> };

const decodeNumericRefs = (s: string) =>
  s
    .replace(/&#x([0-9a-f]{1,6});/gi, (_m, h: string) => safeFromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_m, d: string) => safeFromCodePoint(parseInt(d, 10)));

function safeFromCodePoint(n: number): string {
  try {
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  } catch {
    return "";
  }
}

/** Strip control chars + whitespace so "java\tscript:" and friends are caught. */
const squash = (s: string) => s.replace(/[\u0000- \u007f-\u009f]+/g, "").toLowerCase();

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;");

/** Decode CSS escapes (\75 rl, \@import) so obfuscated payloads are visible to the checks. */
const decodeCssEscapes = (css: string) =>
  css.replace(/\\([0-9a-f]{1,6})\s?/gi, (_m, h: string) => safeFromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");

function isAllowedCssUrl(raw: string): boolean {
  const u = raw.trim().replace(/^['"]|['"]$/g, "").trim();
  return u.startsWith("#") || RASTER_DATA_URI.test(u) || /^data:(font\/|application\/(x-)?font)/i.test(u);
}

/**
 * Sanitize CSS from <style> or style="": keeps @keyframes/animation/@media/@font-face(data:),
 * strips @import, external url(...), expression(), behavior/-moz-binding, javascript:.
 */
export function sanitizeCss(input: string): string {
  let css = input.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--|-->/g, "");
  css = css.replace(/@import\b[^;]*;?/gi, "");
  css = css.replace(/url\(\s*([^)]*)\)/gi, (m, inner: string) => (isAllowedCssUrl(inner) ? m : "none"));
  css = css.replace(/expression\s*\(/gi, "(");
  css = css.replace(/(behavior|-moz-binding)\s*:[^;}]*/gi, "");
  css = css.replace(/javascript\s*:/gi, "");
  // Anything still dangerous after decoding escapes was obfuscated on purpose.
  const decoded = decodeCssEscapes(css).toLowerCase();
  if (/@import|expression\s*\(|javascript:|-moz-binding|behavior\s*:/.test(decoded)) {
    throw new SvgRejected("Obfuscated CSS (escaped @import / expression / javascript:) is not allowed");
  }
  for (const m of decoded.matchAll(/url\(\s*([^)]*)\)/g)) {
    if (!isAllowedCssUrl(m[1])) throw new SvgRejected("Obfuscated external url() in CSS is not allowed");
  }
  if (/<\/?\s*style/i.test(css)) throw new SvgRejected("Nested <style> tags inside CSS are not allowed");
  return css.trim();
}

function checkHref(tag: string, value: string): void {
  const v = value.trim();
  if (v.startsWith("#")) return;
  if ((tag === "image" || tag === "feImage") && RASTER_DATA_URI.test(v)) return;
  if (tag === "image" || tag === "feImage") {
    throw new SvgRejected(
      `<${tag}> may only embed data:image/png, data:image/jpeg or data:image/webp base64 URIs (or #id refs) — external or other images are not allowed`,
    );
  }
  throw new SvgRejected(`External href on <${tag}> is not allowed (use #id refs only)`);
}

/* ---------------------------------- the walk ---------------------------------- */

function sanitizeAttrs(tag: string, attrs: Record<string, string | boolean> | undefined): string {
  if (!attrs) return "";
  const out: string[] = [];
  for (const [name, rawValue] of Object.entries(attrs)) {
    if (typeof rawValue !== "string") continue; // boolean attributes: not valid SVG, drop
    const value = decodeNumericRefs(rawValue);
    const lname = name.toLowerCase();
    if (/^on/i.test(name)) throw new SvgRejected(`Event handler attributes (${name}) are not allowed`);
    if (squash(value).includes("javascript:") || squash(value).includes("vbscript:")) {
      throw new SvgRejected(`javascript: URLs are not allowed (attribute ${name})`);
    }
    if (/^data:text\/html/i.test(squash(value))) throw new SvgRejected(`data:text/html is not allowed (attribute ${name})`);

    const isData = lname.startsWith("data-") || lname.startsWith("aria-");
    if (!isData && !ALLOWED_ATTRS.has(name)) continue;
    // SECURITY (lane S): never let a subtree switch into another namespace (e.g. XHTML).
    if (lname === "xmlns" && value.trim() !== "http://www.w3.org/2000/svg") continue;
    if (lname === "xmlns:xlink" && value.trim() !== "http://www.w3.org/1999/xlink") continue;

    let v = value;
    if (lname === "href" || lname === "xlink:href") {
      checkHref(tag, v);
      v = v.trim().replace(/\s+/g, "");
    } else if (lname === "style") {
      v = sanitizeCss(v);
      if (!v) continue;
    } else if (lname === "attributename") {
      const target = v.trim().toLowerCase();
      if (/(^|:)href$/.test(target) || target.startsWith("on") || target === "style") {
        throw new SvgRejected(`Animating "${v}" is not allowed`);
      }
    } else if (/url\s*\(/i.test(v)) {
      // fill="url(#grad)" etc. — strip the attribute if it points anywhere else
      const urls = [...v.matchAll(/url\(\s*([^)]*)\)/gi)].map((m) => m[1]);
      if (!urls.every(isAllowedCssUrl)) continue;
    }
    if ((tag === "animate" || tag === "set") && ["to", "from", "values", "by"].includes(lname) && /url\s*\(\s*['"]?\s*(?!#)/i.test(v)) {
      continue;
    }
    out.push(` ${name}="${escAttr(v)}"`);
  }
  return out.join("");
}

function textOf(children: XNode[]): string {
  let s = "";
  for (const c of children) {
    if ("#text" in c) s += String(c["#text"]);
    else if ("#cdata" in c) s += textOf(c["#cdata"] as XNode[]);
  }
  return s;
}

function walk(nodes: XNode[], depth: number): string {
  if (depth > 64) throw new SvgRejected("SVG is nested too deeply");
  let out = "";
  for (const node of nodes) {
    if ("#text" in node) {
      out += escText(decodeNumericRefs(String(node["#text"])));
      continue;
    }
    if ("#cdata" in node) {
      out += escText(decodeNumericRefs(textOf(node["#cdata"] as XNode[])));
      continue;
    }
    if ("#comment" in node) continue;
    const tag = Object.keys(node).find((k) => k !== ":@");
    if (!tag || tag.startsWith("?")) continue;
    const local = tag.includes(":") ? tag.split(":").pop()! : tag;
    const forbidden = FORBIDDEN_ELEMENTS[local.toLowerCase()];
    if (forbidden) throw new SvgRejected(forbidden);
    const children = (node[tag] as XNode[]) ?? [];

    if (UNWRAP_ELEMENTS.has(tag)) {
      out += walk(children, depth + 1);
      continue;
    }
    if (!ALLOWED_ELEMENTS.has(tag)) continue; // editor metadata, sodipodi:*, inkscape:*, unknown — drop

    if (tag === "style") {
      const css = sanitizeCss(decodeNumericRefs(textOf(children)));
      if (css) out += `<style${sanitizeAttrs(tag, node[":@"])}>${escText(css)}</style>`;
      continue;
    }
    const attrs = sanitizeAttrs(tag, node[":@"]);
    const inner = walk(children, depth + 1);
    out += inner ? `<${tag}${attrs}>${inner}</${tag}>` : `<${tag}${attrs}/>`;
  }
  return out;
}

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "",
  allowBooleanAttributes: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
  htmlEntities: false,
  commentPropName: "#comment",
  cdataPropName: "#cdata",
  ignoreDeclaration: true,
  ignorePiTags: true,
});

export function sanitizeSvg(input: string): string {
  if (typeof input !== "string" || !input.trim()) throw new SvgRejected("SVG is empty");
  let svg = input.replace(/^﻿/, "").trim();
  if (Buffer.byteLength(svg, "utf8") > MAX_BYTES) throw new SvgRejected(`SVG is larger than ${MAX_BYTES / 1_000_000} MB`);

  if (/<!DOCTYPE[^>]*\[/i.test(svg) || /<!ENTITY/i.test(svg)) throw new SvgRejected("DOCTYPE entity declarations are not allowed");
  svg = svg
    .replace(/^<\?xml[^>]*\?>\s*/i, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .trim();

  const valid = XMLValidator.validate(svg, { allowBooleanAttributes: true });
  if (valid !== true) {
    const { msg, line, col } = valid.err;
    throw new SvgRejected(`SVG is not well-formed XML: ${msg} (line ${line}, col ${col})`);
  }

  const tree = parser.parse(svg) as XNode[];
  const roots = tree.filter((n) => !("#comment" in n) && !("#text" in n && !String(n["#text"]).trim()));
  const rootTag = roots[0] && Object.keys(roots[0]).find((k) => k !== ":@");
  if (roots.length !== 1 || rootTag !== "svg") throw new SvgRejected("Root element must be <svg>");

  const root = roots[0];
  const rootAttrs = { ...(root[":@"] ?? {}) };
  // Force the canonical canvas so every room lines up.
  for (const k of ["width", "height", "viewBox", "x", "y", "xmlns"]) delete rootAttrs[k];
  const attrs = sanitizeAttrs("svg", rootAttrs);
  const xlink = /\sxmlns:xlink=/.test(attrs) || !/xlink:/.test(svg) ? "" : ' xmlns:xlink="http://www.w3.org/1999/xlink"';
  const inner = walk((root.svg as XNode[]) ?? [], 1);
  return `<svg xmlns="http://www.w3.org/2000/svg"${xlink}${attrs} width="512" height="512" viewBox="0 0 512 512">${inner}</svg>`;
}

/* ------------------------- raster-only safety check -------------------------- */

/**
 * SECURITY (lane S): resvg resolves `<image href="/abs/path.png">` (and nested SVG/feImage
 * refs) against the LOCAL FILESYSTEM. Untrusted SVG that is rasterised without going through
 * sanitizeSvg() (brand logos from profiles, the public kit renderer, brand import) could read
 * image files from the server or point at `/dev/zero` / `/dev/urandom` and exhaust memory.
 *
 * True when the SVG references anything other than `#fragment` or an embedded raster
 * (`data:image/png|jpeg|gif|webp`), or declares a DOCTYPE/ENTITY (entity-expanded hrefs).
 * Callers must refuse to rasterise such SVG. Deliberately conservative: unknown == unsafe.
 */
export function svgHasExternalRefs(svg: string): boolean {
  if (/<!DOCTYPE|<!ENTITY/i.test(svg)) return true;
  // Any attribute whose local name is href (href, xlink:href, foo:href), quoted either way.
  const ATTR = /(?:^|[\s"'/])(?:[\w.-]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  for (const m of svg.matchAll(ATTR)) {
    const v = (m[1] ?? m[2] ?? "").trim();
    if (v.startsWith("#") && !/[&\\]/.test(v)) continue;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]*$/i.test(v)) continue;
    return true;
  }
  // Unquoted attribute values are not valid XML, but refuse them rather than guess.
  if (/(?:^|[\s"'/])(?:[\w.-]+:)?href\s*=\s*[^\s"']/i.test(svg)) return true;
  return false;
}
