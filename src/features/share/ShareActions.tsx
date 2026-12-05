"use client";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { RoomProps } from "@/extensions/types";
import { useWorld } from "@/extensions/world-context";
import b from "./buttons.module.css";
import { useOrigin } from "./hooks";
import { ButtonIcon as Icon } from "./icons";
import { roomShareText, worldShareText } from "./links";
import type { SnapshotView } from "./SnapshotModal";

/*
 * Initial chunk = these buttons only (~3 KB). Every sheet (and qrcode, the share-sheet CSS, the
 * snapshot/embed code) is a separate chunk fetched on first open, prefetched on hover/focus.
 */
const load = {
  share: () => import("./ShareModal"),
  qr: () => import("./QrModal"),
  embed: () => import("./EmbedModal"),
  snap: () => import("./SnapshotModal"),
};
const ShareModal = dynamic(() => load.share().then((m) => m.ShareModal), { ssr: false });
const QrModal = dynamic(() => load.qr().then((m) => m.QrModal), { ssr: false });
const EmbedModal = dynamic(() => load.embed().then((m) => m.EmbedModal), { ssr: false });
const SnapshotModal = dynamic(() => load.snap().then((m) => m.SnapshotModal), { ssr: false });

const prefetch = (k: keyof typeof load) => () => void load[k]().catch(() => {});

type RoomSheet = "share" | "qr" | "embed";

/** Profile action row: Share · QR · Embed. */
export function ProfileShareActions({ room }: RoomProps) {
  const world = useWorld();
  const origin = useOrigin();
  const [open, setOpen] = useState<RoomSheet | null>(null);
  // mount a sheet only after it was first requested (its chunk is fetched then)
  const [used, setUsed] = useState<Partial<Record<RoomSheet, true>>>({});
  const show = (k: RoomSheet) => {
    setUsed((u) => (u[k] ? u : { ...u, [k]: true }));
    setOpen(k);
  };
  const close = useCallback(() => setOpen(null), []);
  const share = roomShareText(origin, room);

  return (
    <>
      <div className={b.actions}>
        <button type="button" className={b.btn} data-share="share" onClick={() => show("share")} onPointerEnter={prefetch("share")} onFocus={prefetch("share")} aria-haspopup="dialog">
          <Icon.share /> Share
        </button>
        <button type="button" className={b.btn} data-share="qr" onClick={() => show("qr")} onPointerEnter={prefetch("qr")} onFocus={prefetch("qr")} aria-haspopup="dialog">
          <Icon.qr /> QR
        </button>
        <button type="button" className={b.btn} data-share="embed" onClick={() => show("embed")} onPointerEnter={prefetch("embed")} onFocus={prefetch("embed")} aria-haspopup="dialog">
          <Icon.code /> Embed
        </button>
      </div>
      {used.share && (
        <ShareModal
          open={open === "share"}
          onClose={close}
          share={share}
          kicker="Share this room"
          title={room.profile.name}
          preview={`/api/og/${encodeURIComponent(room.slug)}`}
          onCopied={() => world.toast("Link copied", { tone: "success" })}
        />
      )}
      {used.qr && <QrModal open={open === "qr"} onClose={close} url={share.url} slug={room.slug} name={room.profile.name} />}
      {used.embed && <EmbedModal open={open === "embed"} onClose={close} origin={origin} slug={room.slug} name={room.profile.name} />}
    </>
  );
}

/** HUD: camera (map snapshot) + world share. */
export function ShareHud() {
  const world = useWorld();
  const origin = useOrigin();
  const [open, setOpen] = useState<null | "snap" | "share">(null);
  const [snap, setSnap] = useState<{ n: number; view: SnapshotView | null }>({ n: 0, view: null });
  const [usedShare, setUsedShare] = useState(false);
  const close = useCallback(() => setOpen(null), []);

  const getView = useCallback((): SnapshotView | null => {
    try {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // screenToWorld is unambiguous regardless of how the host stores its camera
      const a = world.camera.screenToWorld(0, h / 2);
      const c2 = world.camera.screenToWorld(w, h / 2);
      const c = world.camera.screenToWorld(w / 2, h / 2);
      const span = Math.hypot(c2.x - a.x, c2.y - a.y);
      const zoom = span > 0 ? w / span : world.camera.get().zoom;
      if (![c.x, c.y, zoom].every(Number.isFinite)) return null;
      return { cx: c.x, cy: c.y, zoom, w, h };
    } catch {
      return null;
    }
  }, [world.camera]);

  return (
    <>
      <div className={b.hud}>
        <button
          type="button"
          className={b.hudBtn}
          data-share="snap"
          onPointerEnter={prefetch("snap")}
          onFocus={prefetch("snap")}
          onClick={() => {
            setSnap((p) => ({ n: p.n + 1, view: getView() }));
            setOpen("snap");
          }}
          aria-label="Share a snapshot of the map"
          aria-haspopup="dialog"
        >
          <Icon.camera />
          <span className={b.tip}>Snapshot</span>
        </button>
        <button
          type="button"
          className={b.hudBtn}
          data-share="world"
          onPointerEnter={prefetch("share")}
          onFocus={prefetch("share")}
          onClick={() => {
            setUsedShare(true);
            setOpen("share");
          }}
          aria-label="Share Vibe Tribe"
          aria-haspopup="dialog"
        >
          <Icon.share />
          <span className={b.tip}>Share the world</span>
        </button>
      </div>
      {snap.n > 0 && <SnapshotModal key={snap.n} open={open === "snap"} onClose={close} view={snap.view} shareUrl={`${origin}/`} toast={(m) => world.toast(m)} />}
      {usedShare && (
        <ShareModal
          open={open === "share"}
          onClose={close}
          share={worldShareText(origin, world.rooms.length)}
          kicker="Share the world"
          title="Invite people to Vibe Tribe"
          preview="/api/og/world"
          onCopied={() => world.toast("Link copied", { tone: "success" })}
        />
      )}
    </>
  );
}
