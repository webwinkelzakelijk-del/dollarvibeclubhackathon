/**
 * The Vibe Tribe room brief / art sheet (eligibility gate 3).
 *
 * A multi-page vector PDF built with pdf-lib, using only the built-in standard fonts
 * (Helvetica / Courier, WinAnsi) so it opens cleanly everywhere and every word is real,
 * extractable text an LLM can read. Personalised when a member is signed in.
 *
 * OWNER: Lane B.
 */
import { PDFDocument, PDFFont, PDFPage, PDFString, StandardFonts, rgb, type RGB } from "pdf-lib";
import { z } from "zod";
import { ART_RULES, FLOOR, PALETTE, ROOM_CANVAS } from "./room-template";
import { ProfileSchema } from "./profile";

export type BriefMember = {
  displayName: string;
  username: string;
  paid: boolean;
  connected: boolean;
  room: null | { slug: string; status: string; version: number; adminNote?: string | null; live: boolean };
};

export type BriefOptions = {
  /** Public origin, e.g. https://vibetribe.example — used for every URL in the brief. */
  origin: string;
  member?: BriefMember | null;
  now?: Date;
  /** JPEG bytes of the style reference (public/brief/style-reference.jpg). Page is skipped when absent. */
  styleImage?: Uint8Array | null;
};

export const EXAMPLE_AGENT_BRIEF =
  "Use our square template at its original size. Floor edges run 2 pixels across for every 1 pixel up. Light from the upper left. Add a play sign, a camera and a mainframe with a visible screen. Keep edges clear. For an image upload, export a transparent PNG.";

export const ROUTES = {
  mcp: "/api/mcp",
  api: "/api/v1/drafts",
  upload: "/dashboard/upload",
  dashboard: "/dashboard",
  login: "/login",
  templatePng: "/api/template/png",
  templateSvg: "/api/template/svg",
  brief: "/api/brief",
} as const;

/* ------------------------------------ basics ------------------------------------ */

const W = 595.28; // A4
const H = 841.89;
const M = 50;

const hex = (h: string): RGB => {
  const n = parseInt(h.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const C = {
  ink: hex(PALETTE.canvas),
  outline: hex(PALETTE.outline),
  signs: hex(PALETTE.signs),
  screens: hex(PALETTE.screens),
  shadows: hex(PALETTE.shadows),
  paper: hex("#FBF8F1"),
  card: hex("#F1ECDF"),
  rule: hex("#D8D1C0"),
  muted: hex("#5B6773"),
  mutedDark: hex("#9AA6B2"),
  signsInk: hex("#9A6A12"),
  screensInk: hex("#2D7F77"),
  panel: hex("#18202B"),
  danger: hex("#C2553F"),
};

/** WinAnsi-safe text: the standard PDF fonts can only encode Windows-1252. */
const WINANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACE: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "✓": "v", "✔": "v", "✗": "x", "≈": "~", "−": "-", " ": " ", "\t": "  " };
export function safe(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WINANSI_EXTRA.has(ch)) out += ch;
    else if (REPLACE[ch] !== undefined) out += REPLACE[ch];
    else if (ch === "\n") out += "\n";
    else {
      const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      out += [...base].every((b) => b.codePointAt(0)! >= 0x20 && b.codePointAt(0)! <= 0x7e) && base ? base : "?";
    }
  }
  return out;
}

function wrap(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of safe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/ +/)) {
      if (!word) continue;
      const t = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(t, size) <= maxW) {
        line = t;
        continue;
      }
      if (line) lines.push(line);
      if (font.widthOfTextAtSize(word, size) <= maxW) {
        line = word;
        continue;
      }
      // hard-break very long tokens (URLs)
      let chunk = "";
      for (const ch of word) {
        if (font.widthOfTextAtSize(chunk + ch, size) > maxW) {
          lines.push(chunk);
          chunk = "";
        }
        chunk += ch;
      }
      line = chunk;
    }
    lines.push(line);
  }
  return lines;
}

type Fonts = { reg: PDFFont; bold: PDFFont; ital: PDFFont; mono: PDFFont; monoBold: PDFFont };

function addLink(page: PDFPage, x: number, y: number, w: number, h: number, url: string) {
  const ctx = page.doc.context;
  const annot = ctx.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [x, y, x + w, y + h],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  });
  page.node.addAnnot(ctx.register(annot));
}

type TextOpts = { size?: number; font?: PDFFont; color?: RGB; opacity?: number };

/** Small flowing-layout writer with automatic page breaks. */
class Writer {
  page!: PDFPage;
  y = 0;
  dark = false;
  constructor(
    public pdf: PDFDocument,
    public f: Fonts,
  ) {}

  get fg() {
    return this.dark ? C.outline : C.ink;
  }
  get sub() {
    return this.dark ? C.mutedDark : C.muted;
  }
  get accent() {
    return this.dark ? C.signs : C.signsInk;
  }

  addPage(dark: boolean) {
    this.dark = dark;
    this.page = this.pdf.addPage([W, H]);
    this.page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: dark ? C.ink : C.paper });
    this.y = H - M;
    return this.page;
  }

  ensure(h: number) {
    if (this.y - h < M + 28) {
      this.addPage(this.dark);
      this.kicker("continued");
    }
  }

  text(s: string, x: number, y: number, o: TextOpts = {}) {
    this.page.drawText(safe(s), { x, y, size: o.size ?? 10, font: o.font ?? this.f.reg, color: o.color ?? this.fg, opacity: o.opacity });
  }

  width(s: string, size: number, font = this.f.reg) {
    return font.widthOfTextAtSize(safe(s), size);
  }

  para(s: string, o: TextOpts & { x?: number; width?: number; lead?: number; gap?: number } = {}) {
    const size = o.size ?? 10.5;
    const font = o.font ?? this.f.reg;
    const x = o.x ?? M;
    const lead = size * (o.lead ?? 1.42);
    for (const line of wrap(s, font, size, o.width ?? W - 2 * M)) {
      this.ensure(lead);
      this.text(line, x, this.y - size, { size, font, color: o.color ?? this.fg, opacity: o.opacity });
      this.y -= lead;
    }
    this.y -= o.gap ?? 6;
  }

  kicker(s: string) {
    this.text(s.toUpperCase(), M, this.y - 8, { size: 8, font: this.f.bold, color: this.accent });
    this.y -= 18;
  }

  h1(s: string, kicker?: string) {
    if (kicker) this.kicker(kicker);
    this.text(s, M, this.y - 24, { size: 24, font: this.f.bold });
    this.y -= 34;
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: M + 46, y: this.y }, thickness: 3, color: C.signs });
    this.y -= 18;
  }

  h2(s: string) {
    this.ensure(40);
    this.y -= 4;
    this.text(s, M, this.y - 14, { size: 13.5, font: this.f.bold });
    this.y -= 22;
  }

  /** A URL written in mono and made clickable. */
  url(url: string, o: { x?: number; size?: number; color?: RGB; label?: string } = {}) {
    const size = o.size ?? 10;
    const x = o.x ?? M;
    this.ensure(size * 1.6);
    const label = o.label ?? url;
    this.text(label, x, this.y - size, { size, font: this.f.monoBold, color: o.color ?? (this.dark ? C.screens : C.screensInk) });
    addLink(this.page, x, this.y - size - 2, this.width(label, size, this.f.monoBold), size + 4, url);
    this.y -= size * 1.6;
  }

  bullet(s: string, o: { marker?: string; size?: number; indent?: number; bold?: string } = {}) {
    const size = o.size ?? 10.5;
    const indent = o.indent ?? 16;
    this.ensure(size * 1.5);
    const marker = o.marker ?? "•";
    this.text(marker, M, this.y - size, { size, font: this.f.bold, color: this.accent });
    let body = s;
    if (o.bold) {
      this.text(o.bold, M + indent, this.y - size, { size, font: this.f.bold });
      const bw = this.width(o.bold + " ", size, this.f.bold);
      const lines = wrap(s, this.f.reg, size, W - 2 * M - indent - bw);
      this.text(lines[0] ?? "", M + indent + bw, this.y - size, { size });
      this.y -= size * 1.42;
      body = lines.slice(1).join(" ");
      if (!body) {
        this.y -= 3;
        return;
      }
    }
    this.para(body, { x: M + indent, width: W - 2 * M - indent, size, gap: 3 });
  }

  rect(x: number, y: number, w: number, h: number, o: { fill?: RGB; border?: RGB; bw?: number; opacity?: number; dash?: number[] } = {}) {
    this.page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: o.fill,
      borderColor: o.border,
      borderWidth: o.border ? (o.bw ?? 1) : 0,
      opacity: o.opacity,
      borderDashArray: o.dash,
    });
  }
}

/* ------------------------------------ pages ------------------------------------- */

function statusLabel(s: string): string {
  return (
    {
      draft: "Private draft (not yet submitted)",
      submitted: "Submitted — waiting for admin review",
      approved: "Approved — live on the map",
      changes_requested: "Changes requested by an admin",
      superseded: "Superseded",
    }[s] ?? s
  );
}

/** Tiny isometric world used as the cover illustration. */
function drawCoverWorld(w: Writer, cx: number, cy: number) {
  const tw = 64;
  const th = 32;
  const d = 10;
  const cells: { gx: number; gy: number; kind: "plaza" | "room"; prop?: number }[] = [
    { gx: 0, gy: 0, kind: "plaza" },
    { gx: 1, gy: 0, kind: "plaza" },
    { gx: 0, gy: 1, kind: "plaza" },
    { gx: 1, gy: 1, kind: "plaza" },
    { gx: -1, gy: -1, kind: "room", prop: 0 },
    { gx: 0, gy: -1, kind: "room", prop: 1 },
    { gx: 1, gy: -1, kind: "room", prop: 2 },
    { gx: -1, gy: 0, kind: "room", prop: 3 },
    { gx: 2, gy: 0, kind: "room", prop: 1 },
    { gx: -1, gy: 1, kind: "room", prop: 2 },
    { gx: 2, gy: 1, kind: "room", prop: 0 },
    { gx: 0, gy: 2, kind: "room", prop: 3 },
    { gx: 1, gy: 2, kind: "room", prop: 1 },
    { gx: 2, gy: 2, kind: "room", prop: 2 },
  ];
  cells.sort((a, b) => a.gx + a.gy - (b.gx + b.gy) || a.gx - b.gx);
  const p = w.page;
  for (const c of cells) {
    const sx = (c.gx - c.gy) * (tw / 2);
    const sy = (c.gx + c.gy) * (th / 2);
    const top = `${sx} ${sy}`;
    const right = `${sx + tw / 2} ${sy + th / 2}`;
    const bottom = `${sx} ${sy + th}`;
    const left = `${sx - tw / 2} ${sy + th / 2}`;
    const o = { x: cx, y: cy, scale: 0.78 };
    // slab sides
    p.drawSvgPath(`M${left} L${bottom} L${sx} ${sy + th + d} L${sx - tw / 2} ${sy + th / 2 + d} Z`, { ...o, color: C.panel, borderColor: C.outline, borderWidth: 0.8 });
    p.drawSvgPath(`M${bottom} L${right} L${sx + tw / 2} ${sy + th / 2 + d} L${sx} ${sy + th + d} Z`, { ...o, color: hex("#202A36"), borderColor: C.outline, borderWidth: 0.8 });
    p.drawSvgPath(`M${top} L${right} L${bottom} L${left} Z`, {
      ...o,
      color: c.kind === "plaza" ? hex("#2A3542") : C.ink,
      borderColor: C.outline,
      borderWidth: 1,
    });
    if (c.kind === "plaza") continue;
    // props: a mainframe (box + screen) and sometimes a sign
    const bx = sx - 6;
    const by = sy + th / 2 - 4;
    p.drawSvgPath(`M${bx - 8} ${by} L${bx} ${by + 4} L${bx} ${by - 14} L${bx - 8} ${by - 18} Z`, { ...o, color: C.panel, borderColor: C.outline, borderWidth: 0.8 });
    p.drawSvgPath(`M${bx} ${by + 4} L${bx + 10} ${by - 1} L${bx + 10} ${by - 19} L${bx} ${by - 14} Z`, { ...o, color: C.ink, borderColor: C.outline, borderWidth: 0.8 });
    p.drawSvgPath(`M${bx + 2} ${by - 3} L${bx + 8} ${by - 6} L${bx + 8} ${by - 15} L${bx + 2} ${by - 12} Z`, { ...o, color: C.screens });
    if (c.prop === 1 || c.prop === 2) {
      const gx = sx + 12;
      const gy = sy + th / 2 - 2;
      p.drawSvgPath(`M${gx} ${gy} L${gx} ${gy - 22}`, { ...o, borderColor: C.outline, borderWidth: 0.8 });
      p.drawSvgPath(`M${gx - 7} ${gy - 30} L${gx + 9} ${gy - 22} L${gx + 9} ${gy - 15} L${gx - 7} ${gy - 23} Z`, { ...o, color: C.signs, borderColor: C.outline, borderWidth: 0.6 });
    }
    if (c.prop === 3) {
      const gx = sx + 10;
      const gy = sy + th / 2;
      p.drawSvgPath(`M${gx} ${gy} m-5 0 a5 2.5 0 1 0 10 0 a5 2.5 0 1 0 -10 0 M${gx} ${gy} L${gx} ${gy - 14} M${gx - 7} ${gy - 14} a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0`, {
        ...o,
        color: hex("#3C7A54"),
        borderColor: C.outline,
        borderWidth: 0.7,
      });
    }
  }
}

function coverPage(w: Writer, o: BriefOptions) {
  const { f } = w;
  const p = w.addPage(true);
  const origin = o.origin;
  // header band
  w.text("VIBE TRIBE  ·  ROOM BRIEF  ·  ART SHEET", M, H - M - 8, { size: 8, font: f.bold, color: C.signs });
  w.text((o.now ?? new Date()).toISOString().slice(0, 10), W - M - 50, H - M - 8, { size: 8, font: f.mono, color: C.mutedDark });
  w.y = H - M - 30;
  w.text("Vibe Tribe — Room brief", M, w.y - 32, { size: 34, font: f.bold });
  w.y -= 46;
  w.para("A world where any business can open a room. This sheet is everything you — or your AI agent — need to build a room that lines up with its neighbours.", {
    size: 12.5,
    width: 300,
    color: C.outline,
    opacity: 0.85,
    gap: 10,
  });

  drawCoverWorld(w, W - M - 76, 660);

  // what is it
  w.y = Math.min(w.y, 566);
  w.kicker("What Vibe Tribe is");
  w.para(
    "Vibe Tribe is a full-screen isometric map. The Tribe Center plaza sits in the middle; every business gets one square room that grows the world outward. Visitors pan and zoom, step into a room and tap its mainframe — a computer, terminal or screen — to meet the owner: their story, audience, price, a dated user or sales count, featured work and how to get in touch. Members vote; every 10 net votes stacks another tile under the room.",
    { size: 10.5, width: W - 2 * M, color: C.outline, opacity: 0.9, gap: 14 },
  );

  // personal box
  const boxTop = w.y;
  const boxH = o.member ? 112 : 70;
  w.rect(M, boxTop - boxH, W - 2 * M, boxH, { fill: C.panel, border: C.signs, bw: 1.2 });
  let y = boxTop - 20;
  const ix = M + 16;
  if (o.member) {
    const m = o.member;
    w.text(`Prepared for ${m.displayName} (@${m.username})`, ix, y, { size: 12, font: f.bold, color: C.signs });
    y -= 20;
    const rows: [string, string, boolean][] = [
      ["Membership ($10, simulated)", m.paid ? "Paid" : "Not paid yet — complete it in your dashboard", m.paid],
      ["Agent connection (MCP or API key)", m.connected ? "Connected" : "Not connected yet — connect an agent once to unlock uploads", m.connected],
      ["Your room", m.room ? `${m.room.slug} · v${m.room.version} · ${statusLabel(m.room.status)}${m.room.live ? " · live" : ""}` : "No room yet — this brief is your starting point", !!m.room],
    ];
    for (const [k, v, good] of rows) {
      p.drawCircle({ x: ix + 3, y: y + 3.2, size: 3, color: good ? C.screens : C.signs });
      w.text(k, ix + 12, y, { size: 9.5, font: f.bold, color: C.outline });
      w.text(v, ix + 200, y, { size: 9.5, color: C.outline, opacity: 0.85 });
      y -= 15;
    }
    if (m.room?.adminNote && m.room.status === "changes_requested") {
      w.text(`Admin note: ${m.room.adminNote}`.slice(0, 110), ix + 12, y, { size: 9, font: f.ital, color: C.signs });
      y -= 14;
    }
    w.text("Upload page:", ix, y - 2, { size: 9.5, font: f.bold, color: C.outline });
    const up = origin + ROUTES.upload;
    w.text(up, ix + 70, y - 2, { size: 9.5, font: f.monoBold, color: C.screens });
    addLink(p, ix + 70, y - 5, w.width(up, 9.5, f.monoBold), 13, up);
  } else {
    w.text("Generic copy", ix, y, { size: 12, font: f.bold, color: C.signs });
    y -= 18;
    w.text("Sign in, then download this brief again for a personalised copy with your room status and links:", ix, y, { size: 9.5, color: C.outline, opacity: 0.85 });
    y -= 15;
    const li = origin + ROUTES.login;
    w.text(li, ix, y, { size: 9.5, font: f.monoBold, color: C.screens });
    addLink(p, ix, y - 3, w.width(li, 9.5, f.monoBold), 13, li);
  }
  w.y = boxTop - boxH - 18;

  // three routes
  w.kicker("Three ways to build — pick one");
  const cardW = (W - 2 * M - 20) / 3;
  const cardH = 124;
  const top = w.y;
  const cards = [
    {
      n: "1",
      title: "MCP server",
      body: "Paste the URL into Claude Code, Codex or Gemini CLI, link your account, then ask it to build your room.",
      code: origin + ROUTES.mcp,
    },
    {
      n: "2",
      title: "API key",
      body: "Create a key in your dashboard. Your agent POSTs the art + profile with Authorization: Bearer vt_live_...",
      code: origin + ROUTES.api,
    },
    {
      n: "3",
      title: "PDF + PNG",
      body: "Hand this PDF to any agent or designer, export a transparent 512 x 512 PNG and upload it.",
      code: origin + ROUTES.upload,
    },
  ];
  cards.forEach((c, i) => {
    const x = M + i * (cardW + 10);
    w.rect(x, top - cardH, cardW, cardH, { border: C.outline, bw: 1, fill: C.panel });
    p.drawCircle({ x: x + 18, y: top - 20, size: 10, color: C.signs });
    w.text(c.n, x + 15.2, top - 24, { size: 11, font: f.bold, color: C.ink });
    w.text(c.title, x + 34, top - 24, { size: 12, font: f.bold, color: C.outline });
    let yy = top - 46;
    for (const line of wrap(c.body, f.reg, 9, cardW - 20)) {
      w.text(line, x + 10, yy, { size: 9, color: C.outline, opacity: 0.88 });
      yy -= 12.5;
    }
    yy = top - cardH + 24;
    for (const line of wrap(c.code, f.mono, 7.4, cardW - 20)) {
      w.text(line, x + 10, yy, { size: 7.4, font: f.mono, color: C.screens });
      yy -= 10;
    }
    addLink(p, x, top - cardH, cardW, 40, c.code);
  });
  w.y = top - cardH - 26;

  // flow strip
  const steps = ["Any route", "Private draft", "You submit", "Admin review", "Live on the map"];
  const stepW = (W - 2 * M - 4 * 16) / 5;
  steps.forEach((s, i) => {
    const x = M + i * (stepW + 16);
    const hi = i === 1;
    w.rect(x, w.y - 26, stepW, 26, { fill: hi ? C.signs : undefined, border: hi ? C.signs : C.outline, bw: 1 });
    const tw = w.width(s, 9, f.bold);
    w.text(s, x + (stepW - tw) / 2, w.y - 16.5, { size: 9, font: f.bold, color: hi ? C.ink : C.outline });
    if (i < steps.length - 1) {
      const ax = x + stepW + 3;
      p.drawLine({ start: { x: ax, y: w.y - 13 }, end: { x: ax + 10, y: w.y - 13 }, thickness: 1.2, color: C.signs });
      p.drawSvgPath("M0 -3 L4 0 L0 3", { x: ax + 7, y: w.y - 13, borderColor: C.signs, borderWidth: 1.2 });
    }
  });
  w.y -= 38;
  w.para(
    "Every route creates a PRIVATE DRAFT only you and the admins can see. You submit it; an admin approves it (your room is placed on the map) or sends it back with a note. Visitors only see approved rooms.",
    { size: 9.5, color: C.outline, opacity: 0.8 },
  );
}

/** Page 2: the 512 x 512 template drawn to scale. */
function templatePage(w: Writer, origin: string) {
  const { f } = w;
  const p = w.addPage(true);
  w.h1("The template — 512 x 512 px, to scale", "The art sheet");
  const s = 0.82;
  const size = ROOM_CANVAS.width * s;
  const ox = (W - size) / 2;
  const oy = w.y - 14; // top edge of the canvas in PDF coords
  const P = (x: number, y: number) => ({ x: ox + x * s, y: oy - y * s });
  const svg = (d: string, o: Parameters<PDFPage["drawSvgPath"]>[1] = {}) => p.drawSvgPath(d, { x: ox, y: oy, scale: s, ...o });
  const { top, right, bottom, left } = FLOOR;
  const diamond = `M${top.x} ${top.y} L${right.x} ${right.y} L${bottom.x} ${bottom.y} L${left.x} ${left.y} Z`;

  // canvas + checker hint
  w.rect(ox, oy - size, size, size, { fill: C.panel });
  // prop zone (above the floor, up to y=0)
  svg(`M0 0 L512 0 L512 ${right.y} L${top.x} ${top.y} L0 ${left.y} Z`, { color: C.screens, opacity: 0.07 });
  // keep-transparent corners under the diamond
  svg(`M0 ${left.y} L${bottom.x} ${bottom.y} L0 512 Z M512 ${right.y} L512 512 L${bottom.x} ${bottom.y} Z`, { color: C.danger, opacity: 0.16 });

  // pixel grid
  for (let v = 0; v <= 512; v += 32) {
    const strong = v % 128 === 0;
    const op = strong ? 0.28 : 0.1;
    p.drawLine({ start: P(v, 0), end: P(v, 512), thickness: strong ? 0.6 : 0.4, color: C.outline, opacity: op });
    p.drawLine({ start: P(0, v), end: P(512, v), thickness: strong ? 0.6 : 0.4, color: C.outline, opacity: op });
  }
  for (let v = 0; v <= 512; v += 64) {
    const lbl = String(v);
    const tw = w.width(lbl, 6.5, f.mono);
    w.text(lbl, P(v, 0).x - tw / 2, oy + 5, { size: 6.5, font: f.mono, color: C.mutedDark });
    w.text(lbl, ox - tw - 5, P(0, v).y - 2.2, { size: 6.5, font: f.mono, color: C.mutedDark });
  }
  w.text("x", ox + size + 12, oy + 5, { size: 6.5, font: f.mono, color: C.mutedDark });
  w.text("y", ox - 10, oy - size - 10, { size: 6.5, font: f.mono, color: C.mutedDark });

  // floor + iso grid
  svg(diamond, { color: C.outline, opacity: 0.07 });
  const n = 8;
  const fp = (u: number, v: number) => ({ x: top.x + (right.x - top.x) * u + (left.x - top.x) * v, y: top.y + (right.y - top.y) * u + (left.y - top.y) * v });
  let grid = "";
  for (let i = 1; i < n; i++) {
    const a1 = fp(i / n, 0), a2 = fp(i / n, 1), b1 = fp(0, i / n), b2 = fp(1, i / n);
    grid += `M${a1.x} ${a1.y} L${a2.x} ${a2.y} M${b1.x} ${b1.y} L${b2.x} ${b2.y} `;
  }
  svg(grid, { borderColor: C.outline, borderWidth: 0.5, borderOpacity: 0.25 });
  // keep edges clear: inset diamond
  const inset = (k: number) => {
    const c = { x: 256, y: 384 };
    const sc = 1 - k / 256;
    return [top, right, bottom, left].map((q) => `${c.x + (q.x - c.x) * sc} ${c.y + (q.y - c.y) * sc}`);
  };
  const ins = inset(16);
  svg(`M${ins[0]} L${ins[1]} L${ins[2]} L${ins[3]} Z`, { borderColor: C.signs, borderWidth: 1, borderDashArray: [4, 3], borderOpacity: 0.9 });
  svg(diamond, { borderColor: C.outline, borderWidth: 2.2 / s });
  // verticals: props rise to y=0
  for (const q of [left, top, right]) {
    p.drawLine({ start: P(Math.min(Math.max(q.x, 1), 511), q.y), end: P(Math.min(Math.max(q.x, 1), 511), 0), thickness: 0.8, color: C.shadows, dashArray: [3, 3] });
  }

  // example mainframe: a desk with a monitor (light from upper left, shadow down-right)
  svg("M356 354 L430 318 L470 338 L396 374 Z", { color: hex("#0B0F15"), opacity: 0.7 }); // shadow
  svg("M304 328 L356 302 L408 328 L356 354 Z", { color: hex("#24303D"), borderColor: C.outline, borderWidth: 1.6 / s });
  svg("M304 328 L356 354 L356 378 L304 352 Z", { color: C.panel, borderColor: C.outline, borderWidth: 1.6 / s });
  svg("M356 354 L408 328 L408 352 L356 378 Z", { color: hex("#0E131A"), borderColor: C.outline, borderWidth: 1.6 / s });
  svg("M352 318 L352 300 M362 318 L362 300 M340 322 L374 322", { borderColor: C.outline, borderWidth: 1.6 / s });
  svg("M322 250 L392 250 L392 302 L322 302 Z", { color: C.ink, borderColor: C.outline, borderWidth: 1.8 / s });
  svg("M329 257 L385 257 L385 295 L329 295 Z", { color: C.screens });
  svg("M335 268 L360 268 M335 276 L372 276 M335 284 L352 284", { borderColor: C.ink, borderWidth: 2 / s });
  // the declared box
  const mb = { x: 300, y: 244, w: 112, h: 136 };
  svg(`M${mb.x} ${mb.y} h${mb.w} v${mb.h} h${-mb.w} Z`, { borderColor: C.signs, borderWidth: 1.2 / s, borderDashArray: [5, 3] });
  w.text("mainframe box", P(mb.x, 0).x, P(0, mb.y).y + 4, { size: 7.5, font: f.bold, color: C.signs });
  w.text(`{ x: ${mb.x}, y: ${mb.y}, w: ${mb.w}, h: ${mb.h} }`, P(mb.x, 0).x, P(0, mb.y + mb.h).y - 9, { size: 7, font: f.mono, color: C.signs });

  // light from upper left
  const sun = P(34, 34);
  p.drawCircle({ x: sun.x, y: sun.y, size: 9, color: C.signs });
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    p.drawLine({ start: { x: sun.x + Math.cos(ang) * 12, y: sun.y + Math.sin(ang) * 12 }, end: { x: sun.x + Math.cos(ang) * 16, y: sun.y + Math.sin(ang) * 16 }, thickness: 1, color: C.signs });
  }
  const a0 = P(58, 58), a1 = P(120, 120);
  p.drawLine({ start: a0, end: a1, thickness: 1.6, color: C.signs });
  svg("M112 120 L120 120 L120 112", { borderColor: C.signs, borderWidth: 1.6 / s });
  w.text("light from the upper left", P(128, 0).x, P(0, 70).y, { size: 7.5, font: f.bold, color: C.signs });
  w.text("shadows fall down-right", P(128, 0).x, P(0, 70).y - 10, { size: 7, color: C.outline, opacity: 0.7 });

  // labels
  w.text("PROP ZONE", P(170, 0).x, P(0, 150).y, { size: 9, font: f.bold, color: C.screens });
  w.text("props stand on the floor and may rise up to y = 0", P(170, 0).x, P(0, 150).y - 11, { size: 7.5, color: C.outline, opacity: 0.8 });
  w.text("keep transparent", P(8, 0).x, P(0, 492).y, { size: 7, font: f.bold, color: hex("#E58A75") });
  w.text("keep transparent", P(430, 0).x, P(0, 492).y, { size: 7, font: f.bold, color: hex("#E58A75") });
  w.text("keep edges clear (16 px)", P(150, 0).x, P(0, 446).y, { size: 7, font: f.bold, color: C.signs });
  w.text("FLOOR  2:1 diamond", P(190, 0).x, P(0, 420).y, { size: 8.5, font: f.bold, color: C.outline });
  // slope helper on the bottom-left edge: 2 across, 1 up
  svg("M32 368 L96 368 L96 336", { borderColor: C.screens, borderWidth: 1.2 / s, borderDashArray: [3, 2] });
  w.text("64 across", P(40, 0).x, P(0, 380).y, { size: 7, font: f.monoBold, color: C.screens });
  w.text("32 up  =  2 : 1", P(100, 0).x, P(0, 354).y, { size: 7, font: f.monoBold, color: C.screens });

  // vertices
  const vtx: [string, { x: number; y: number }, number, number][] = [
    ["top (256, 256)", top, -30, 10],
    ["right (512, 384)", right, 8, -3],
    ["bottom (256, 512)", bottom, -32, -12],
    ["left (0, 384)", left, -60, -3],
  ];
  for (const [lbl, q, dx, dy] of vtx) {
    const pt = P(q.x, q.y);
    p.drawCircle({ x: pt.x, y: pt.y, size: 3.4, color: C.signs, borderColor: C.ink, borderWidth: 0.8 });
    w.text(lbl, pt.x + dx, pt.y + dy, { size: 8, font: f.monoBold, color: C.signs });
  }

  // border
  w.rect(ox, oy - size, size, size, { border: C.outline, bw: 0.8 });

  // legend below
  w.y = oy - size - 26;
  w.para(
    `Scale: 1 canvas pixel = ${s} pt (the canvas is ${size.toFixed(0)} pt wide on this page). Every room uses this exact canvas and camera so rooms snap together on the map. Draw the floor surface inside the diamond and stand props on it; nothing below the diamond — the world draws the slab and tower under your floor.`,
    { size: 9.5, color: C.outline, opacity: 0.9, gap: 4 },
  );
  w.para(
    `Download the empty template to draw on top of: ${origin}${ROUTES.templatePng} (transparent PNG) or ${origin}${ROUTES.templateSvg} (SVG). The mainframe box is the clickable hotspot, declared separately as { x, y, w, h } in canvas pixels (w and h between 24 and 256).`,
    { size: 9.5, color: C.outline, opacity: 0.9 },
  );
}

/** Style reference: the Blender-rendered seed district (code-made, no AI imagery), embedded as a JPEG. */
async function stylePage(w: Writer, jpg: Uint8Array) {
  const { f } = w;
  const img = await w.pdf.embedJpg(jpg);
  w.addPage(true);
  w.h1("Style reference", "The target look");
  const iw = W - 2 * M;
  const ih = (iw * img.height) / img.width;
  w.rect(M - 3, w.y - ih - 3, iw + 6, ih + 6, { border: C.outline, bw: 0.8, opacity: 1 });
  w.page.drawImage(img, { x: M, y: w.y - ih, width: iw, height: ih });
  w.y -= ih + 18;
  w.text("Target look: a branded storefront interior in a premium business district", M, w.y - 11, { size: 11, font: f.bold, color: C.signs });
  w.y -= 26;
  const notes: [string, string][] = [
    ["Room = interior:", "on the city map every brand has its own building; your room art is what visitors see when they step inside it."],
    ["Brand:", "one or two accent walls in your brand colour with a clean sign (logo + name); the rest neutral (white walls, light floor, glass)."],
    ["Floor:", "fills the 2:1 diamond exactly (wood, light concrete or tiles). Do not draw plinth or slab sides: the world adds those."],
    ["Furniture:", "fits your industry (studio, office, shop, cafe, clinic, workshop) with clear silhouettes, plus a kiosk or screen as the mainframe visitors tap."],
    ["Light:", "key light from the upper left, soft shadows down and to the right; screens and signs may glow."],
    ["Colour:", "navy #10151D world, cream #F4F1E9 highlights, gold #F2C06B, teal #72C6BD, plus your brand colours."],
  ];
  for (const [k, v] of notes) w.bullet(v, { bold: k, size: 9.8, indent: 14 });
  w.y -= 4;
  w.para("This reference is the seed district rendered in Blender from code: match its materials, lighting and level of detail, not its exact objects. Fastest route: a room kit (list_room_kits / create_room_from_kit).", {
    size: 9,
    font: f.ital,
    color: C.mutedDark,
  });
}

function rulesPage(w: Writer) {
  const { f } = w;
  w.addPage(false);
  w.h1("Art rules", "How every room is drawn");
  ART_RULES.forEach((r, i) => w.bullet(r, { marker: `${i + 1}.`, indent: 20, size: 9.8 }));
  w.bullet("Keep the floor diamond's outline and the 16 px band inside its edges free of props, so the room's edges meet its neighbours cleanly.", {
    marker: `${ART_RULES.length + 1}.`,
    indent: 20,
    size: 9.8,
  });

  w.h2("Palette");
  const sw = (W - 2 * M - 4 * 10) / 5;
  const entries: [string, string, string][] = [
    ["World canvas", PALETTE.canvas, "dark fills, background of the map"],
    ["Outline", PALETTE.outline, "hand-drawn line art"],
    ["Signs", PALETTE.signs, "signs, lamps, highlights"],
    ["Screens", PALETTE.screens, "active screens, the mainframe"],
    ["Shadows", PALETTE.shadows, "shadows, falling down-right"],
  ];
  w.ensure(110);
  const top = w.y;
  entries.forEach(([name, hx, use], i) => {
    const x = M + i * (sw + 10);
    w.rect(x, top - 54, sw, 54, { fill: hex(hx), border: C.ink, bw: 1 });
    w.text(name, x, top - 68, { size: 9.5, font: f.bold });
    w.text(hx, x, top - 80, { size: 9.5, font: f.monoBold, color: C.muted });
    const lines = wrap(use, f.reg, 7.5, sw);
    lines.forEach((l, j) => w.text(l, x, top - 92 - j * 9.5, { size: 7.5, color: C.muted }));
  });
  w.y = top - 112;

  w.h2("Example agent brief");
  w.para("Copy this into your agent (or give it to a designer) together with this PDF:", { size: 10, color: C.muted });
  const lines = wrap(`“${EXAMPLE_AGENT_BRIEF}”`, f.ital, 11.5, W - 2 * M - 36);
  const boxH = lines.length * 16.5 + 24;
  w.ensure(boxH + 10);
  w.rect(M, w.y - boxH, W - 2 * M, boxH, { fill: C.card });
  w.rect(M, w.y - boxH, 4, boxH, { fill: C.signs });
  let y = w.y - 26;
  for (const l of lines) {
    w.text(l, M + 20, y, { size: 11.5, font: f.ital });
    y -= 16.5;
  }
  w.y -= boxH + 14;

  w.h2("Make it yours");
  w.para(
    "Same footprint, camera and light for everyone; you choose textures, furniture and branding. Good rooms read at a glance: a sign with your name, a prop or two that says what you do and a mainframe with a lit screen. In SVG, a blinking ON AIR sign or a signal running across the screen brings it to life.",
    { size: 9.8 },
  );
}

type JsonSchema = {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  maxLength?: number;
  maxItems?: number;
  pattern?: string;
  format?: string;
};

const FIELD_HINTS: Record<string, string> = {
  country: "Country the business is based in, e.g. 'Belgium'",
  "cta.url": "Where the primary button goes (https://...)",
  contact: "How visitors reach the owner (all optional)",
  "contact.email": "Public contact email",
  "contact.url": "Contact page or booking link (https://...)",
  featuredWork: "Up to 6 items to show off: products, videos, case studies",
  "featuredWork[].title": "Title of the piece of work",
  "featuredWork[].description": "One or two lines about it",
  "featuredWork[].url": "Link to it (https://...)",
  website: "Main website (https://...)",
  cta: "The main call-to-action button on the profile",
};

function questionnairePage(w: Writer) {
  const { f } = w;
  w.addPage(false);
  w.h1("Profile questionnaire", "Ask the owner these questions");
  w.para(
    "Visitors tap the mainframe to open this profile. Agents: ask the owner every question below (required ones first) and send the answers as the profile JSON. Use only facts the owner gives you — never invent numbers or contact details.",
    { size: 10.2, gap: 10 },
  );
  const schema = z.toJSONSchema(ProfileSchema, { io: "input" }) as JsonSchema;

  const row = (path: string, node: JsonSchema, required: boolean, depth: number) => {
    const desc = node.description ?? FIELD_HINTS[path] ?? "";
    const meta: string[] = [required ? "required" : "optional"];
    if (node.maxLength) meta.push(`max ${node.maxLength} chars`);
    if (node.format === "uri") meta.push("URL");
    if (node.format === "email") meta.push("email");
    if (path.endsWith("asOf")) meta.push("date, YYYY-MM-DD");
    if (node.type === "array") meta.push(`list, up to ${node.maxItems ?? "?"}`);
    const x = M + depth * 16;
    const dx = M + 196;
    const descLines = wrap(desc, f.reg, 9.2, W - M - dx);
    const h = Math.max(1, descLines.length) * 12 + 18;
    w.ensure(h);
    const y0 = w.y;
    w.text(path, x, y0 - 10, { size: 9.2, font: f.monoBold, color: required ? C.ink : C.muted });
    w.text(meta.join(" · "), x, y0 - 21, { size: 7.4, font: required ? f.bold : f.reg, color: required ? C.signsInk : C.muted });
    descLines.forEach((l, i) => w.text(l, dx, y0 - 10 - i * 12, { size: 9.2 }));
    let yy = y0 - 10 - (descLines.length - 1) * 12 - 8;
    yy = Math.min(yy, y0 - 23);
    if (node.type !== "object" && node.type !== "array") {
      // a blank answer line for humans filling it in on paper
      w.page.drawLine({ start: { x: dx, y: yy - 4 }, end: { x: W - M, y: yy - 4 }, thickness: 0.5, color: C.rule });
    }
    w.y = yy - 7;
  };

  const walk = (props: Record<string, JsonSchema>, req: string[], prefix: string, depth: number) => {
    const keys = Object.keys(props).sort((a, b) => Number(req.includes(b)) - Number(req.includes(a)));
    for (const k of keys) {
      const node = props[k];
      const path = prefix + k;
      row(path, node, req.includes(k), depth);
      if (node.type === "object" && node.properties) walk(node.properties, node.required ?? [], `${path}.`, depth + 1);
      if (node.type === "array" && node.items?.properties) walk(node.items.properties, node.items.required ?? [], `${path}[].`, depth + 1);
    }
  };
  walk(schema.properties ?? {}, schema.required ?? [], "", 0);

  w.h2("Plus: the mainframe box");
  w.para(
    "mainframe = { x, y, w, h } in canvas pixels — the clickable rectangle around the computer, terminal or screen in your art (w and h between 24 and 256). On the upload page you can simply drag a box over your preview.",
    { size: 10 },
  );
}

function exportPage(w: Writer, o: BriefOptions) {
  const { f } = w;
  const origin = o.origin;
  w.addPage(false);
  w.h1("Export + upload", "Ship the room");

  w.h2("Route 3 — PNG upload checklist");
  const checks: [string, string][] = [
    ["Size", "exactly 512 x 512 px (1024 x 1024 is accepted too). Use the template at its original size — no cropping, no padding."],
    ["Format", "PNG, RGBA (8-bit with alpha channel). Not JPEG, not WebP."],
    ["Background", "fully transparent. All four corners must be transparent and at least 15% of the image must be empty."],
    ["Floor", "the 2:1 diamond at top (256,256), right (512,384), bottom (256,512), left (0,384). Nothing below it."],
    ["File size", "up to 4 MB."],
  ];
  for (const [k, v] of checks) w.bullet(v, { marker: "[ ]", indent: 22, bold: `${k}:`, size: 9.6 });
  w.y -= 4;
  w.para("Upload it here: drop the file, drag a box over the mainframe, answer the profile questions. It checks the PNG instantly and shows it over the floor diamond.", { size: 9.8, gap: 3 });
  w.url(origin + ROUTES.upload, { size: 11 });

  w.h2("Route 1 — MCP (Claude Code, Codex, Gemini CLI)");
  w.para("Add this remote MCP server, link your Vibe Tribe account when the browser opens, then ask: “Build my Vibe Tribe room.”", { size: 10 });
  w.url(origin + ROUTES.mcp, { size: 11 });
  w.para(`Claude Code:  claude mcp add --transport http vibe-tribe ${origin}${ROUTES.mcp}`, { size: 8.6, font: f.mono, color: C.muted });

  w.h2("Route 2 — API key");
  w.para("Create a key in your dashboard, then POST the room as JSON: “svg” (animation welcome) or “pngBase64” (a transparent 512 x 512 PNG), plus “mainframe” and “profile”. Template: GET /api/v1/template.", { size: 10 });
  w.url(origin + ROUTES.api, { size: 11 });
  const sample = [
    `curl -X POST ${origin}${ROUTES.api} \\`,
    `  -H "Authorization: Bearer vt_live_..." \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{ "svg": "<svg ...>...</svg>",`,
    `        "mainframe": { "x": 300, "y": 244, "w": 112, "h": 136 },`,
    `        "profile": { "name": "...", "tagline": "...", "ownerName": "...",`,
    `          "category": "...", "country": "...", "story": "...",`,
    `          "cta": { "label": "...", "url": "https://..." } } }'`,
  ];
  const bh = sample.length * 11 + 16;
  w.ensure(bh + 8);
  w.rect(M, w.y - bh, W - 2 * M, bh, { fill: C.ink });
  let y = w.y - 16;
  for (const l of sample) {
    w.text(l, M + 12, y, { size: 7.8, font: f.mono, color: C.outline });
    y -= 11;
  }
  w.y -= bh + 12;

  // R-2: the walk-in brand space (2.0)
  w.h2("Then — furnish your walk-in brand space");
  w.para(
    "Behind your room is a bigger 3D brand space visitors step into. Your agent customises it with the same key or MCP link: pick an industry template (agency, creator, saas, cafe, gallery, game, shop, fintech), a theme (12, all in the district palette plus your brand colour), wall / floor / ceiling patterns, a lighting preset, signs, up to 120 of 62 procedural items on the grid, media on screens and posters (image, YouTube video, link, product card, download), particles, music and the door policy (open, doorbell, locked).",
    { size: 9.6 },
  );
  w.bullet("MCP: get_brand_space, list_room_items, apply_room_preset, add_room_item, update_room_item, remove_room_item, set_brand_space, then save_space_draft.", { marker: "-" });
  w.bullet(`API: GET / PUT ${origin}/api/space/room with "Authorization: Bearer vt_live_..." (PUT { spec, save: true } creates a draft for review).`, { marker: "-" });
  w.bullet(`By hand: ${origin}/dashboard/space/room (live 3D preview, drag to place, undo/redo).`, { marker: "-" });
  w.y -= 4;

  // F-4: links, files, hours, live build
  w.h2("Links, downloads and a live build");
  w.para(
    "Your agent can also add your socials, website and custom links (shown on your profile and as link objects in your room), upload files for the room's Downloads shelf (PDF, images, ZIP, Office files without macros, text; size limits per plan, served as downloads only) and set opening hours. While it works, watch every call land live in your dashboard (Live build); drafts stay private.",
    { size: 9.6 },
  );
  w.bullet("MCP: get_profile_extras, set_links / add_link / reorder_links, upload_file, set_downloads, set_opening_hours, then save_profile_draft. Also post_update, schedule_launch, create_poll, moderate_guestbook, get_live_build_link.", { marker: "-" });
  w.bullet(`API: GET ${origin}/api/v1/tools lists every tool; POST ${origin}/api/v1/tools/<name> runs it with your key (or POST /api/v1/files, PUT /api/v1/links, PUT /api/v1/hours, PUT /api/v1/downloads, POST /api/v1/profile/save).`, { marker: "-" });
  w.bullet(`By hand: ${origin}/dashboard/links and ${origin}/dashboard/agent-live.`, { marker: "-" });
  w.y -= 4;

  w.h2("What happens next");
  w.bullet("Every route creates a private draft — only you and the admins can see it.", { marker: "1." });
  w.bullet("Open your dashboard, preview the draft and submit it for review.", { marker: "2." });
  w.bullet("An admin approves it (your room is placed next to the plaza or a neighbour) or sends it back with a note.", { marker: "3." });
  w.bullet("Approved rooms appear live on the map; every 10 net votes stacks another tile under yours.", { marker: "4." });
  w.y -= 4;
  w.url(origin + ROUTES.dashboard, { size: 10.5 });
  w.para("Routes unlock after the simulated $10 membership and one real agent connection (MCP or API key).", { size: 9, color: C.muted });
}

/* ------------------------------------ build ------------------------------------- */

export async function buildBriefPdf(opts: BriefOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const now = opts.now ?? new Date();
  pdf.setTitle("Vibe Tribe — Room brief");
  pdf.setSubject("Room template, art rules, profile questionnaire and upload instructions for building a Vibe Tribe room");
  pdf.setAuthor("Vibe Tribe");
  pdf.setCreator("Vibe Tribe");
  pdf.setProducer("Vibe Tribe brief generator (pdf-lib)");
  pdf.setKeywords(["Vibe Tribe", "room brief", "art sheet", "isometric", "template", "512x512", "transparent PNG", "MCP"]);
  pdf.setLanguage("en");
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);

  const fonts: Fonts = {
    reg: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    ital: await pdf.embedFont(StandardFonts.HelveticaOblique),
    mono: await pdf.embedFont(StandardFonts.Courier),
    monoBold: await pdf.embedFont(StandardFonts.CourierBold),
  };
  const w = new Writer(pdf, fonts);
  const origin = opts.origin.replace(/\/+$/, "");
  const o = { ...opts, origin, now };

  coverPage(w, o);
  templatePage(w, origin);
  if (opts.styleImage?.length) await stylePage(w, opts.styleImage);
  rulesPage(w);
  questionnairePage(w);
  exportPage(w, o);

  // footers
  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    const dark = i < (opts.styleImage?.length ? 3 : 2);
    const col = dark ? C.mutedDark : C.muted;
    pg.drawLine({ start: { x: M, y: 34 }, end: { x: W - M, y: 34 }, thickness: 0.5, color: col, opacity: 0.5 });
    pg.drawText(safe("Vibe Tribe — Room brief"), { x: M, y: 22, size: 7.5, font: fonts.bold, color: col });
    const right = `${origin.replace(/^https?:\/\//, "")}  ·  ${i + 1} / ${pages.length}`;
    pg.drawText(safe(right), { x: W - M - fonts.reg.widthOfTextAtSize(safe(right), 7.5), y: 22, size: 7.5, font: fonts.reg, color: col });
  });
  return pdf.save();
}
