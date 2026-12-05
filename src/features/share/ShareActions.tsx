"use client";
import { useCallback, useState } from "react";
import type { RoomProps } from "@/extensions/types";
import { useWorld } from "@/extensions/world-context";
import { EmbedModal } from "./EmbedModal";
import { roomShareText, worldShareText } from "./links";
import { QrModal } from "./QrModal";
import { ShareModal } from "./ShareModal";
import { SnapshotModal, type SnapshotView } from "./SnapshotModal";
import { Icon, styles as s, useOrigin } from "./ui";

/** Profile action row: Share · QR · Embed. */
export function ProfileShareActions({ room }: RoomProps) {
  const world = useWorld();
  const origin = useOrigin();
  const [open, setOpen] = useState<null | "share" | "qr" | "embed">(null);
  const close = useCallback(() => setOpen(null), []);
  const share = roomShareText(origin, room);

  return (
    <>
      <div className={s.actions}>
        <button type="button" className={s.btn} data-share="share" onClick={() => setOpen("share")} aria-haspopup="dialog">
          <Icon.share /> Share
        </button>
        <button type="button" className={s.btn} data-share="qr" onClick={() => setOpen("qr")} aria-haspopup="dialog">
          <Icon.qr /> QR
        </button>
        <button type="button" className={s.btn} data-share="embed" onClick={() => setOpen("embed")} aria-haspopup="dialog">
          <Icon.code /> Embed
        </button>
      </div>
      <ShareModal
        open={open === "share"}
        onClose={close}
        share={share}
        kicker="Share this room"
        title={room.profile.name}
        preview={`/api/og/${encodeURIComponent(room.slug)}`}
        onCopied={() => world.toast("Link copied", { tone: "success" })}
      />
      <QrModal open={open === "qr"} onClose={close} url={share.url} slug={room.slug} name={room.profile.name} />
      <EmbedModal open={open === "embed"} onClose={close} origin={origin} slug={room.slug} name={room.profile.name} />
    </>
  );
}

/** HUD: camera (map snapshot) + world share. */
export function ShareHud() {
  const world = useWorld();
  const origin = useOrigin();
  const [open, setOpen] = useState<null | "snap" | "share">(null);
  const [snap, setSnap] = useState<{ n: number; view: SnapshotView | null }>({ n: 0, view: null });
  const close = useCallback(() => setOpen(null), []);

  const getView = useCallback((): SnapshotView | null => {
    try {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // screenToWorld is unambiguous regardless of how the host stores its camera
      const a = world.camera.screenToWorld(0, h / 2);
      const b = world.camera.screenToWorld(w, h / 2);
      const c = world.camera.screenToWorld(w / 2, h / 2);
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      const zoom = span > 0 ? w / span : world.camera.get().zoom;
      if (![c.x, c.y, zoom].every(Number.isFinite)) return null;
      return { cx: c.x, cy: c.y, zoom, w, h };
    } catch {
      return null;
    }
  }, [world.camera]);

  return (
    <>
      <div className={s.hud}>
        <button type="button" className={s.hudBtn} data-share="snap"
          onClick={() => {
            setSnap((p) => ({ n: p.n + 1, view: getView() }));
            setOpen("snap");
          }} aria-label="Share a snapshot of the map" aria-haspopup="dialog">
          <Icon.camera className={s.shutter} />
          <span className={s.tip}>Snapshot</span>
        </button>
        <button type="button" className={s.hudBtn} data-share="world" onClick={() => setOpen("share")} aria-label="Share Vibe Tribe" aria-haspopup="dialog">
          <Icon.share />
          <span className={s.tip}>Share the world</span>
        </button>
      </div>
      <SnapshotModal key={snap.n} open={open === "snap"} onClose={close} view={snap.view} shareUrl={`${origin}/`} toast={(m) => world.toast(m)} />
      <ShareModal
        open={open === "share"}
        onClose={close}
        share={worldShareText(origin, world.rooms.length)}
        kicker="Share the world"
        title="Invite people to Vibe Tribe"
        preview="/api/og/world"
        onCopied={() => world.toast("Link copied", { tone: "success" })}
      />
    </>
  );
}
