/**
 * Agent-submitted SVG sanitizer.
 *
 * Defence in depth: room art is ALWAYS rendered through <img src="..."> (never inlined),
 * so scripts cannot execute there anyway. This sanitizer additionally rejects anything
 * active or external so the stored SVG is safe to serve with image/svg+xml.
 *
 * OWNER: Lane B (gates) may harden this (e.g. a real XML-tree allowlist). Keep the signature.
 */
export class SvgRejected extends Error {}

const MAX_BYTES = 400_000;

export function sanitizeSvg(input: string): string {
  let svg = input.trim();
  if (Buffer.byteLength(svg, "utf8") > MAX_BYTES) throw new SvgRejected(`SVG is larger than ${MAX_BYTES / 1000} KB`);
  svg = svg.replace(/^<\?xml[^>]*\?>\s*/i, "").replace(/<!DOCTYPE[^>]*>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  if (!/^<svg[\s>]/i.test(svg)) throw new SvgRejected("Root element must be <svg>");

  const forbidden: [RegExp, string][] = [
    [/<\s*script/i, "<script> is not allowed"],
    [/<\s*foreignObject/i, "<foreignObject> is not allowed"],
    [/<\s*(iframe|embed|object|audio|video)\b/i, "Embedded media/frames are not allowed"],
    [/\son[a-z]+\s*=/i, "Event handler attributes (on*) are not allowed"],
    [/javascript\s*:/i, "javascript: URLs are not allowed"],
    [/(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/)/i, "External href is not allowed (use #id or data:image/ URIs)"],
    [/url\(\s*["']?\s*(?!#|data:)/i, "External url() is not allowed"],
    [/@import/i, "@import is not allowed"],
  ];
  for (const [re, msg] of forbidden) if (re.test(svg)) throw new SvgRejected(msg);

  // Force the canonical canvas so every room lines up.
  svg = svg.replace(/^<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const cleaned = attrs.replace(/\s(width|height|viewBox|x|y)\s*=\s*("[^"]*"|'[^']*')/gi, "");
    const ns = /xmlns=/.test(cleaned) ? "" : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg${ns}${cleaned} width="512" height="512" viewBox="0 0 512 512">`;
  });
  return svg;
}
