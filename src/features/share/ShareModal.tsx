"use client";
import { useEffect, useState } from "react";
import { shareTargets, type ShareText } from "./links";
import { CopyButton, Icon, Modal, TargetGlyph, cx, styles as s, useCopy } from "./ui";

/** Share sheet: native share (when available) + intent links + copy link. */
export function ShareModal({
  open,
  onClose,
  share,
  kicker = "Share",
  title,
  preview,
  onCopied,
}: {
  open: boolean;
  onClose: () => void;
  share: ShareText;
  kicker?: string;
  title: string;
  /** e.g. the OG image, so people see what the link will look like */
  preview?: string;
  onCopied?: () => void;
}) {
  const [copy, copied] = useCopy();
  const [canNative, setCanNative] = useState(false);
  useEffect(() => setCanNative(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);

  const native = async () => {
    try {
      await navigator.share({ title: share.title, text: share.text, url: share.url });
      onClose();
    } catch {
      /* dismissed */
    }
  };

  return (
    <Modal open={open} onClose={onClose} kicker={kicker} title={title}>
      {preview && (
        <div style={{ borderRadius: 16, overflow: "hidden", border: "1.5px solid rgba(244,241,233,.14)", marginBottom: 14, aspectRatio: "1200 / 630", background: "#0c1117" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Link preview card" width={1200} height={630} style={{ width: "100%", height: "100%", display: "block", objectFit: "cover" }} />
        </div>
      )}
      <p className={s.hint} style={{ marginBottom: 14 }}>
        “{share.text}”
      </p>
      {canNative && (
        <button type="button" className={cx(s.btn, s.primary)} style={{ width: "100%", marginBottom: 12 }} onClick={native}>
          <Icon.share /> Share via…
        </button>
      )}
      <div className={s.targets}>
        {shareTargets(share).map((t, i) => (
          <a
            key={t.id}
            className={s.target}
            href={t.href}
            target={t.id === "email" ? undefined : "_blank"}
            rel="noopener noreferrer"
            style={{ animationDelay: `${i * 28}ms` }}
          >
            <span className={s.targetIcon}>
              <TargetGlyph id={t.id} />
            </span>
            {t.label}
          </a>
        ))}
      </div>
      <div className={s.label}>
        <Icon.link /> Link
      </div>
      <div className={s.field}>
        <input className={s.input} readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link" />
        <CopyButton
          id="link"
          text={share.url}
          copy={async (t, k) => {
            const ok = await copy(t, k);
            if (ok) onCopied?.();
            return ok;
          }}
          copied={copied}
          primary={!canNative}
        />
      </div>
    </Modal>
  );
}
