"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, Modal, cx, downloadBlob, styles as s, useCanShare } from "./ui";

export type SnapshotView = { cx: number; cy: number; zoom: number; w: number; h: number };

type Shot = { blob: Blob; url: string; w: number; h: number; canShareFiles: boolean };
type Result = { src: string; shot?: Shot; err?: string };

export function snapshotUrl(v: SnapshotView | null): string {
  if (!v) return `/api/share/snapshot.png?fit=1&w=1600&h=900`;
  const r = (n: number, d = 1) => Math.round(n * d) / d;
  return `/api/share/snapshot.png?cx=${r(v.cx)}&cy=${r(v.cy)}&zoom=${r(v.zoom, 1000)}&w=${r(v.w)}&h=${r(v.h)}`;
}

/**
 * Map snapshot sheet. `view` is the camera view captured when the HUD button was pressed;
 * the parent re-keys this component per press so state starts fresh.
 */
export function SnapshotModal({
  open,
  onClose,
  view,
  shareUrl,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  view: SnapshotView | null;
  shareUrl: string;
  toast?: (m: string) => void;
}) {
  const [mode, setMode] = useState<"view" | "world">(view ? "view" : "world");
  const [res, setRes] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);
  const canShare = useCanShare();
  const lastUrl = useRef<string | null>(null);
  const src = snapshotUrl(mode === "world" ? null : view);
  const current = res?.src === src ? res : null;
  const shot = current?.shot ?? null;
  const err = current?.err ?? null;

  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    fetch(src, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const blob = await r.blob();
        const bmp = await createImageBitmap(blob).catch(() => null);
        let canShareFiles = false;
        try {
          const f = new File([blob], "vibetribe-snapshot.png", { type: "image/png" });
          canShareFiles = typeof navigator.canShare === "function" && navigator.canShare({ files: [f] });
        } catch {}
        if (ctl.signal.aborted) return;
        // Revoke only the URL this one replaces (an unmount cleanup would also fire on StrictMode's dev remount).
        if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
        const url = URL.createObjectURL(blob);
        lastUrl.current = url;
        setRes({ src, shot: { blob, url, w: bmp?.width ?? 16, h: bmp?.height ?? 10, canShareFiles } });
        bmp?.close();
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setRes({ src, err: "Could not render the snapshot. Try again." });
      });
    return () => ctl.abort();
  }, [open, src]);

  const copyImage = async () => {
    if (!shot) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": shot.blob })]);
      setCopied(true);
      toast?.("Snapshot copied to clipboard");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast?.("Your browser blocked image copy. Use Download instead.");
    }
  };

  const share = async () => {
    if (!shot) return;
    const text = "A snapshot of the Vibe Tribe world";
    try {
      if (shot.canShareFiles) {
        await navigator.share({ files: [new File([shot.blob], "vibetribe-snapshot.png", { type: "image/png" })], title: "Vibe Tribe", text, url: shareUrl });
      } else {
        await navigator.share({ title: "Vibe Tribe", text, url: shareUrl });
      }
    } catch {
      /* dismissed */
    }
  };

  const ar = shot ? `${shot.w} / ${shot.h}` : view && mode === "view" ? `${view.w} / ${view.h}` : "16 / 9";
  const ratio = shot ? shot.w / shot.h : view && mode === "view" ? view.w / view.h : 16 / 9;

  return (
    <>
      {open && <div className={s.flash} aria-hidden />}
      <Modal open={open} onClose={onClose} kicker="Snapshot" title="Share a snapshot of the map" wide>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
          <span className={s.seg} role="group" aria-label="Snapshot area">
            <button type="button" aria-pressed={mode === "view"} onClick={() => setMode("view")} disabled={!view}>
              This view
            </button>
            <button type="button" aria-pressed={mode === "world"} onClick={() => setMode("world")}>
              Whole world
            </button>
          </span>
        </div>
        <div className={s.shot} style={{ ["--ar" as string]: ar, maxWidth: `calc(56dvh * ${ratio})` }}>
          {shot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shot.url} alt="Snapshot of the Vibe Tribe map" />
          ) : (
            <>
              <div className={s.shimmer} />
              <div className={s.shotLabel} role="status">
                {err ?? (
                  <>
                    <Icon.spinner className={s.spin} /> Developing…
                  </>
                )}
              </div>
            </>
          )}
        </div>
        <div className={s.row} style={{ marginTop: 14 }}>
          <button type="button" className={cx(s.btn, s.primary)} disabled={!shot} onClick={() => shot && downloadBlob(shot.blob, `vibetribe-${mode === "world" ? "world" : "snapshot"}.png`)}>
            <Icon.download /> Download
          </button>
          <button type="button" className={cx(s.btn, copied && s.ok)} disabled={!shot} onClick={copyImage}>
            {copied ? <Icon.check /> : <Icon.image />} {copied ? "Copied" : "Copy image"}
          </button>
          {canShare && (
            <button type="button" className={s.btn} disabled={!shot} onClick={share}>
              <Icon.share /> Share
            </button>
          )}
        </div>
        {shot && (
          <p className={s.hint} style={{ marginTop: 10, textAlign: "center" }}>
            {shot.w} × {shot.h} PNG · {(shot.blob.size / 1024).toFixed(0)} KB
          </p>
        )}
      </Modal>
    </>
  );
}
