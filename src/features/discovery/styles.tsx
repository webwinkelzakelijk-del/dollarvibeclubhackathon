/**
 * Lane H styles: each module renders its own <StyleTag>; React 19 hoists + dedupes <style href precedence>
 * into <head>, so a style lands once and only when the module that needs it has loaded.
 * All motion is transform/opacity (+ SVG dash/motion on <= 3 active walkways), off under prefers-reduced-motion.
 */
export function StyleTag({ id, css }: { id: string; css: string }) {
  return (
    <style href={`vt-discovery-${id}`} precedence="default">
      {css}
    </style>
  );
}
