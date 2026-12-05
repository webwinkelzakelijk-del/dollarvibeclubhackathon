/**
 * VIBE TRIBE pixel logotype — our own blocky letterforms drawn on a square grid, led by the
 * Vibe Tribe arch mark (a gate block with an arched window: the door into every room).
 *
 * Glyphs are bitmaps; their outlines are traced once at module load into SVG paths, so the
 * filled and outline variants share exact geometry. LOGO_CELLS exposes the raw cells for
 * pixel-by-pixel animations (loader / boot screen).
 */
import type { SVGProps } from "react";

const U = 10; // svg units per grid cell

/* 5-row glyphs ("#" = filled). The arch mark is drawn at half-cell resolution (10 rows).
 * Rule: no two filled cells may touch only at a corner (the outline tracer needs a manifold). */
const GLYPHS: Record<string, string[]> = {
  V: ["#...#", "#...#", "##.##", ".###.", "..#.."],
  I: ["#", "#", "#", "#", "#"],
  B: ["####.", "#..#.", "#####", "#...#", "#####"],
  E: ["####", "#...", "###.", "#...", "####"],
  T: ["#####", "..#..", "..#..", "..#..", "..#.."],
  R: ["####.", "#..#.", "####.", "#.##.", "#..##"],
};

/** The arch mark: a solid square block with a stepped round-arch window (half-cell grid). */
const ARCH_HALF: string[] = [
  "##########",
  "##########",
  "####..####",
  "###....###",
  "##......##",
  "##......##",
  "##......##",
  "##......##",
  "##########",
  "##########",
];

type Cell = { x: number; y: number; s: number }; // top-left in grid units, size in grid units

function cellsOf(rows: string[], ox: number, scale = 1): Cell[] {
  const out: Cell[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === "#") out.push({ x: ox + x * scale, y: y * scale, s: scale });
  });
  return out;
}

/** Trace a bitmap into closed outline loops (clockwise outer, counter-clockwise holes). */
function tracePath(rows: string[], ox: number, scale: number): string {
  const h = rows.length;
  const w = rows[0].length;
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rows[y][x] === "#";
  // a vertex can have two outgoing edges where pixels touch diagonally, so keep a list per vertex
  const out = new Map<string, [number, number][]>();
  const key = (x: number, y: number) => `${x},${y}`;
  const next = {
    set: (k: string, v: [number, number]) => (out.get(k) ?? out.set(k, []).get(k)!).push(v),
    get: (k: string) => out.get(k)?.[0],
    delete: (k: string) => {
      const l = out.get(k);
      l?.shift();
      if (!l?.length) out.delete(k);
    },
    keys: () => out.keys(),
    get size() {
      return out.size;
    },
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!filled(x, y)) continue;
      if (!filled(x, y - 1)) next.set(key(x, y), [x + 1, y]);
      if (!filled(x + 1, y)) next.set(key(x + 1, y), [x + 1, y + 1]);
      if (!filled(x, y + 1)) next.set(key(x + 1, y + 1), [x, y + 1]);
      if (!filled(x - 1, y)) next.set(key(x, y + 1), [x, y]);
    }
  let d = "";
  const f = (v: number) => +(v * scale * U).toFixed(2);
  while (next.size) {
    const [startKey] = next.keys();
    const [sx, sy] = startKey.split(",").map(Number);
    const pts: [number, number][] = [[sx, sy]];
    let cur = startKey;
    for (;;) {
      const n = next.get(cur);
      next.delete(cur);
      if (!n) break;
      const k = key(n[0], n[1]);
      if (k === startKey) break;
      pts.push(n);
      cur = k;
    }
    // drop collinear points
    const simple = pts.filter((p, i) => {
      const a = pts[(i - 1 + pts.length) % pts.length];
      const b = pts[(i + 1) % pts.length];
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    });
    if (simple.length < 3) continue;
    d += "M" + simple.map(([x, y]) => `${f(x) + ox * U} ${f(y)}`).join("L") + "Z";
  }
  return d;
}

type Piece = { d: string; cells: Cell[]; mark?: boolean };

const LETTER_GAP = 1;
const WORD_GAP = 2.5;
const MARK_GAP = 3;

function build(): { pieces: Piece[]; width: number } {
  const pieces: Piece[] = [];
  let x = 0;
  const word = (w: string) => {
    [...w].forEach((ch, i) => {
      const g = GLYPHS[ch];
      pieces.push({ d: tracePath(g, x, 1), cells: cellsOf(g, x) });
      x += g[0].length + (i < w.length - 1 ? LETTER_GAP : 0);
    });
  };
  // the mark leads, then VIBE <space> TRIBE (a mark between the words read as a letter)
  pieces.push({ d: tracePath(ARCH_HALF, x, 0.5), cells: cellsOf(ARCH_HALF, x, 0.5), mark: true });
  x += 5 + MARK_GAP;
  word("VIBE");
  x += WORD_GAP;
  word("TRIBE");
  return { pieces, width: x };
}

const LOGO = build();
const MARK = { d: tracePath(ARCH_HALF, 0, 0.5), cells: cellsOf(ARCH_HALF, 0, 0.5) };

/** Grid size of the full logotype (cells). Height is 5. */
export const LOGO_GRID = { w: LOGO.width, h: 5 } as const;
/** Every filled cell of the logotype, left-to-right, for pixel-by-pixel animations. */
export const LOGO_CELLS: ReadonlyArray<Cell & { mark: boolean }> = LOGO.pieces
  .flatMap((p) => p.cells.map((c) => ({ ...c, mark: !!p.mark })))
  .sort((a, b) => a.x - b.x || a.y - b.y);
/** Cells of the arch mark alone (5x5 grid, half-cell resolution). */
export const MARK_CELLS: ReadonlyArray<Cell> = MARK.cells;
/** SVG path data (viewBox units, 10 per cell) for the arch mark, origin 0,0, size 50x50. */
export const MARK_PATH = MARK.d;

export type HoloLogoProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  /** "filled" (default) or "outline" (hairline strokes around every glyph). */
  variant?: "filled" | "outline";
  /** Paint the arch mark gold (premium accent); otherwise it follows currentColor. */
  goldMark?: boolean;
  /** Accessible name; set to "" to hide from assistive tech. */
  title?: string;
};

/**
 * The full VIBE TRIBE logotype. Size it with height (width follows, ratio ~10:1).
 * Colour = currentColor.
 */
export function HoloLogo({ variant = "filled", goldMark = false, title = "Vibe Tribe", className, ...rest }: HoloLogoProps) {
  const outline = variant === "outline";
  const pad = outline ? 1 : 0;
  const vw = LOGO.width * U + pad * 2;
  const vh = 5 * U + pad * 2;
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${vw} ${vh}`}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      shapeRendering="crispEdges"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {LOGO.pieces.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={outline ? "none" : p.mark && goldMark ? "var(--holo-gold, #F2C06B)" : "currentColor"}
          stroke={outline ? (p.mark && goldMark ? "var(--holo-gold, #F2C06B)" : "currentColor") : undefined}
          strokeWidth={outline ? 1.6 : undefined}
          strokeLinejoin="miter"
          vectorEffect={outline ? "non-scaling-stroke" : undefined}
          fillRule="nonzero"
        />
      ))}
    </svg>
  );
}

/** The arch mark alone (square). */
export function HoloMark({ variant = "filled", title = "Vibe Tribe", className, ...rest }: Omit<HoloLogoProps, "goldMark">) {
  const outline = variant === "outline";
  return (
    <svg
      viewBox={outline ? "-1 -1 52 52" : "0 0 50 50"}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      shapeRendering="crispEdges"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <path
        d={MARK.d}
        fill={outline ? "none" : "currentColor"}
        stroke={outline ? "currentColor" : undefined}
        strokeWidth={outline ? 1.6 : undefined}
        vectorEffect={outline ? "non-scaling-stroke" : undefined}
      />
    </svg>
  );
}
