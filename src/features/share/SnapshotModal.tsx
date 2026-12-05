"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, Modal, cx, downloadBlob, styles as s } from "./ui";

export type SnapshotView = { cx: number; cy: number; zoom: number; w: number; h: number };

type Shot = { blob: Blob; url: string; w: number; h: number };

export function snapshotUrl(v: SnapshotView | null): string {
  if (!v) return `/api/share/snapshot.png?fit=1&w=1600&h=900`;
  const r = (n: number, d = 1) => Math.round(n * d) / d;
  return `/api/share/snapshot.png?cx=${r(v.cx)}&cy=${r(v.cy)}&zoom=${r(v.zoom, 1000)}&w=${r(v.w)}&h=${r(v.h)}`;
}

export function SnapshotModal({
  open,
  onClose,
  getView,
  shareUrl,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  /** Current camera view, read when the modal opens. */
  getView: () => SnapshotView | null;
  shareUrl: string;
  toast?: (m: string) => void;
}) {
  const [mode, setMode] = useState<"view" | "world">("view");
  const [shot, setShot] = useState<Shot | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState(0);
  const [copied, setCopied] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const view = useRef<SnapshotView | null>(null);

  // capture the view at the moment the button was pressed
  useEffect(() => {
    if (open) {
      view.current = getView();
      setMode("view");
      setFlash((f) => f + 1);
    }
  }, [open, getView]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const ctl = new AbortController();
    setShot(null);
    setErr(null);
    const url = snapshotUrl(mode === "world" ? null : view.current);
    fetch(url, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const blob = await r.blob();
        const bmp = await createImageBitmap(blob).catch(() => null);
        if (!alive) return;
        setShot({ blob, url: URL.createObjectURL(blob), w: bmp?.width ?? 16, h: bmp?.height ?? 10 });
        bmp?.close();
        try {
          const f = new File([blob], "vibetribe-snapshot.png", { type: "image/png" });
          setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }));
        } catch {
          setCanShareFiles(false);
        }
      })
      .catch((e) => alive && e.name !== "AbortError" && setErr("Could not render the snapshot. Try again."));
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [open, mode]);

  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot]);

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
    const file = new File([shot.blob], "vibetribe-snapshot.png", { type: "image/png" });
    try {
      if (canShareFiles) await navigator.share({ files: [file], title: "Vibe Tribe", text: "A snapshot of the Vibe Tribe world", url: shareUrl });
      else if (navigator.share) await navigator.share({ title: "Vibe Tribe", text: "A snapshot of the Vibe Tribe world", url: shareUrl });
    } catch {
      /* dismissed */
    }
  };

  const ar = shot ? `${shot.w} / ${shot.h}` : view.current && mode === "view" ? `${view.current.w} / ${view.current.h}` : "16 / 9";

  return (
    <>
      {open && <div key={flash} className={s.flash} aria-hidden />}
      <Modal open={open} onClose={onClose} kicker="Snapshot" title="Share a snapshot of the map" wide>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
          <span className={s.seg} role="group" aria-label="Snapshot area">
            <button type="button" aria-pressed={mode === "view"} onClick={() => setMode("view")} disabled={!view.current}>
              This view
            </button>
            <button type="button" aria-pressed={mode === "world"} onClick={() => setMode("world")}>
              Whole world
            </button>
          </span>
        </div>
        <div className={s.shot} style={{ ["--ar" as string]: ar, maxWidth: `calc(56dvh * ${shot ? shot.w / shot.h : 1.6})` }}>
          {shot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shot.url} alt="Snapshot of the Vibe Tribe map" />
          ) : (
            <>
              <div className={s.shimmer} />
              <div className={s.shotLabel}>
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
          {(canShareFiles || (typeof navigator !== "undefined" && "share" in navigator)) && (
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
