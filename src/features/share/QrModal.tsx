"use client";
import { useMemo } from "react";
import { qrSvg } from "./qr";
import { Icon, Modal, cx, downloadBlob, styles as s } from "./ui";

async function svgToPngBlob(svg: string, px: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, px, px);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function QrModal({ open, onClose, url, slug, name }: { open: boolean; onClose: () => void; url: string; slug: string; name: string }) {
  const svg = useMemo(() => (open ? qrSvg(url, { size: 1024 }) : ""), [open, url]);
  const file = `vibetribe-${slug}-qr`;

  return (
    <Modal open={open} onClose={onClose} kicker="QR code" title={`Scan to visit ${name}`}>
      <div className={s.qrWrap}>
        <div className={s.qr} role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <div className={s.hint} style={{ marginTop: 12, fontFamily: "var(--font-geist-mono), monospace", wordBreak: "break-all", textAlign: "center" }}>
          {url.replace(/^https?:\/\//, "")}
        </div>
      </div>
      <div className={s.row} style={{ marginTop: 14 }}>
        <button type="button" className={cx(s.btn, s.primary)} onClick={async () => downloadBlob(await svgToPngBlob(svg, 2048), `${file}.png`)}>
          <Icon.download /> PNG
        </button>
        <button type="button" className={s.btn} onClick={() => downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${file}.svg`)}>
          <Icon.download /> SVG
        </button>
        <a className={s.btn} href={`/share/${encodeURIComponent(slug)}/poster`} target="_blank" rel="noopener">
          <Icon.printer /> Printable poster
        </a>
      </div>
      <p className={s.hint} style={{ marginTop: 12 }}>
        Put it on your shop window, business card or slide. The poster page prints on A4 or US Letter.
      </p>
    </Modal>
  );
}
