/**
 * C-2 — rooftop sign atlas (Canvas2D, drawn on room changes only): per brand a 4:1 slot with a dark Canvas plate,
 * a Signs-gold frame with chamfered corners, the logo in a square on the left and the brand name in gold caps,
 * a thin brand-colour underline, and two short legs down to the roof. Drawn at 2x for crisp close-ups.
 */
export type SignGrid = { cols: number; rows: number; sw: number; sh: number };

export function signGrid(cap: number): SignGrid {
  // <= 32 signs: 1024 x 256 slots in a 2048-wide atlas; more: 512 x 128 slots, 4 columns (max 4096 tall)
  if (cap <= 32) return { cols: 2, rows: Math.ceil(cap / 2), sw: 1024, sh: 256 };
  const cols = 4;
  return { cols, rows: Math.min(32, Math.ceil(cap / cols)), sw: 512, sh: 128 };
}

export type SignItem = { slot: number; name: string; gold: boolean; logo: HTMLImageElement | null; brand: string | null };

function chamfer(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number) {
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x, y + h);
  g.lineTo(x, y + c);
  g.closePath();
}

export function drawSignAtlas(canvas: HTMLCanvasElement, grid: SignGrid, items: SignItem[]) {
  const { cols, rows, sw, sh } = grid;
  canvas.width = cols * sw;
  canvas.height = rows * sh;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const css = getComputedStyle(document.documentElement);
  const mono = (css.getPropertyValue("--font-holo-mono") || "").trim();
  const fam = `${mono ? mono + ", " : ""}"JetBrains Mono", ui-monospace, monospace`;
  const k = sw / 1024;
  for (const it of items) {
    if (it.slot >= cols * rows) continue;
    const ox = (it.slot % cols) * sw;
    const oy = Math.floor(it.slot / cols) * sh;
    const legH = 34 * k;
    const px = ox + 10 * k;
    const py = oy + 8 * k;
    const pw = sw - 20 * k;
    const ph = sh - 16 * k - legH;
    // legs
    g.fillStyle = "rgba(242,192,107,0.75)";
    g.fillRect(px + pw * 0.2, py + ph, 6 * k, legH);
    g.fillRect(px + pw * 0.8 - 6 * k, py + ph, 6 * k, legH);
    // plate
    chamfer(g, px, py, pw, ph, 22 * k);
    g.fillStyle = "rgba(16,21,29,0.94)";
    g.fill();
    g.lineWidth = 6 * k;
    g.strokeStyle = it.gold ? "#F2C06B" : "rgba(242,192,107,0.85)";
    g.stroke();
    // logo square
    const ls = ph - 36 * k;
    const lx = px + 22 * k;
    const ly = py + 18 * k;
    if (it.logo) {
      g.save();
      g.beginPath();
      g.rect(lx, ly, ls, ls);
      g.clip();
      g.fillStyle = "#F4F1E9";
      g.fillRect(lx, ly, ls, ls);
      const r = Math.min(ls / (it.logo.naturalWidth || ls), ls / (it.logo.naturalHeight || ls));
      const iw = (it.logo.naturalWidth || ls) * r;
      const ih = (it.logo.naturalHeight || ls) * r;
      g.drawImage(it.logo, lx + (ls - iw) / 2, ly + (ls - ih) / 2, iw, ih);
      g.restore();
    } else {
      // monogram tile
      g.strokeStyle = "#F2C06B";
      g.lineWidth = 4 * k;
      g.strokeRect(lx + 2 * k, ly + 2 * k, ls - 4 * k, ls - 4 * k);
      g.fillStyle = "#F2C06B";
      g.font = `800 ${Math.round(ls * 0.62)}px ${fam}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(it.name.trim().charAt(0).toUpperCase() || "·", lx + ls / 2, ly + ls / 2 + 2 * k);
    }
    // name
    const tx = lx + ls + 26 * k;
    const maxW = px + pw - 24 * k - tx;
    const name = it.name.toUpperCase();
    let size = Math.round(ph * 0.5);
    g.font = `800 ${size}px ${fam}`;
    while (g.measureText(name).width > maxW && size > 18 * k) g.font = `800 ${(size -= 2)}px ${fam}`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = "#F2C06B";
    g.fillText(name, tx, py + ph * 0.46);
    // brand-colour underline + premium tick
    const tw = Math.min(maxW, g.measureText(name).width);
    if (it.brand && /^#[0-9a-f]{6}$/i.test(it.brand)) {
      g.fillStyle = it.brand;
      g.fillRect(tx, py + ph * 0.76, tw, 6 * k);
    }
    if (it.gold) {
      g.fillStyle = "#F2C06B";
      g.fillRect(px + pw - 30 * k, py + 14 * k, 12 * k, 12 * k);
    }
  }
}
