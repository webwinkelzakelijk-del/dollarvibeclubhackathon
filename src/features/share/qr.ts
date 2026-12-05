import QRCode from "qrcode";

/**
 * Styled QR code as an SVG string (server + client safe).
 * Rounded "ink dot" modules, soft-cornered finder eyes, and the vibetribe tile badge in the
 * middle (error correction H keeps it scannable with ~8% covered).
 */
export type QrStyle = {
  /** module colour */
  ink?: string;
  /** background */
  paper?: string;
  /** finder-eye pupil accent */
  accent?: string;
  /** quiet zone in modules */
  margin?: number;
  /** pixel size of the SVG (viewBox is in modules) */
  size?: number;
  logo?: boolean;
};

export function qrSvg(text: string, style: QrStyle = {}): string {
  const ink = style.ink ?? "#10151D";
  const paper = style.paper ?? "#F4F1E9";
  const accent = style.accent ?? ink;
  const margin = style.margin ?? 2;
  const logo = style.logo ?? true;
  const qr = QRCode.create(text, { errorCorrectionLevel: logo ? "H" : "M" });
  const n = qr.modules.size;
  const total = n + margin * 2;
  const size = style.size ?? total * 10;
  const isFinder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const lc = logo ? Math.ceil(n * 0.22) | 1 : 0; // odd number of modules cleared for the badge
  const l0 = (n - lc) / 2;
  const inLogo = (r: number, c: number) => logo && r >= l0 - 0.5 && r < l0 + lc - 0.5 && c >= l0 - 0.5 && c < l0 + lc - 0.5;

  let dots = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || isFinder(r, c) || inLogo(r, c)) continue;
      // connect horizontally adjacent modules for a smoother, hand-inked look
      const right = c + 1 < n && qr.modules.get(r, c + 1) && !isFinder(r, c + 1) && !inLogo(r, c + 1);
      const x = c + margin;
      const y = r + margin;
      dots += right ? `M${x + 0.5} ${y + 0.08}h1v0.84h-1z` : "";
      dots += `M${x + 0.5} ${y + 0.08}a0.42 0.42 0 1 1 0 0.84a0.42 0.42 0 1 1 0-0.84z`;
    }
  }
  const eye = (r: number, c: number) => {
    const x = c + margin;
    const y = r + margin;
    return `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${ink}" stroke-width="1"/>
      <rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.9" fill="${accent}"/>`;
  };
  let badge = "";
  if (logo) {
    const cx = margin + n / 2;
    const cy = margin + n / 2;
    const s = lc * 0.78;
    // tile badge drawn in a 40x40 box, centered
    badge = `<g transform="translate(${cx - s / 2} ${cy - s / 2}) scale(${s / 40})">
      <rect x="0" y="0" width="40" height="40" rx="10" fill="${ink}"/>
      <path d="M20 9 L33 15.5 L20 22 L7 15.5 Z" fill="${ink}" stroke="${paper}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M7 15.5 L7 21 L20 27.5 L20 22 Z" fill="${paper}" fill-opacity="0.18" stroke="${paper}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M33 15.5 L33 21 L20 27.5 L20 22 Z" fill="${paper}" fill-opacity="0.06" stroke="${paper}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="16" y="10" width="8" height="5.6" rx="1.2" fill="#72C6BD"/>
    </g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision">
  <rect width="${total}" height="${total}" rx="${margin * 0.9}" fill="${paper}"/>
  <path d="${dots}" fill="${ink}"/>
  ${eye(0, 0)}${eye(0, n - 7)}${eye(n - 7, 0)}
  ${badge}
</svg>`;
}
