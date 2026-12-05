"use client";
import { useEffect, useRef, useState } from "react";
import { embedSnippets } from "./targets";
import { CopyButton, Icon, Modal, cx, styles as s, useCopy } from "./ui";

export const EMBED_MESSAGE = "vibetribe:embed-size";

export function EmbedModal({ open, onClose, origin, slug, name }: { open: boolean; onClose: () => void; origin: string; slug: string; name: string }) {
  const [copy, copied] = useCopy();
  const [mode, setMode] = useState<"script" | "iframe">("script");
  const [height, setHeight] = useState(220);
  const frame = useRef<HTMLIFrameElement>(null);
  const snip = embedSnippets(origin, slug);

  useEffect(() => {
    if (!open) return;
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; height?: number };
      if (d?.type === EMBED_MESSAGE && typeof d.height === "number") setHeight(Math.min(900, Math.max(120, Math.ceil(d.height))));
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} kicker="Embed" title={`Put ${name} on any website`} wide>
      <div className={s.preview}>
        <iframe ref={frame} src={`/embed/${encodeURIComponent(slug)}`} title={`${name} on Vibe Tribe (preview)`} style={{ height }} loading="lazy" />
      </div>
      <div className={s.label} style={{ justifyContent: "space-between" }}>
        <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
          <Icon.code /> Snippet
        </span>
        <span className={s.seg} role="group" aria-label="Snippet type">
          <button type="button" aria-pressed={mode === "script"} onClick={() => setMode("script")}>
            Script (auto-resize)
          </button>
          <button type="button" aria-pressed={mode === "iframe"} onClick={() => setMode("iframe")}>
            iframe
          </button>
        </span>
      </div>
      <textarea className={s.code} readOnly rows={mode === "script" ? 2 : 4} value={snip[mode]} onFocus={(e) => e.currentTarget.select()} aria-label="Embed code" />
      <div className={s.row} style={{ marginTop: 10 }}>
        <CopyButton id={mode} text={snip[mode]} label={mode === "script" ? "Copy script" : "Copy iframe"} copy={copy} copied={copied} primary />
        <a className={cx(s.btn)} href={`/embed/${encodeURIComponent(slug)}`} target="_blank" rel="noopener">
          <Icon.external /> Open widget
        </a>
      </div>
      <p className={s.hint} style={{ marginTop: 12 }}>
        The card shows your room art (animated), tagline, upvotes and a “Visit in Vibe Tribe” link. The script version sizes itself to fit (Webflow, Framer, WordPress, plain HTML); use the iframe where scripts are not allowed.
      </p>
    </Modal>
  );
}
