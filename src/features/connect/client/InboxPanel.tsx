"use client";
import type { RefObject } from "react";
import { useWorld } from "@/extensions/world-context";
import { InboxView } from "./InboxView";
import { PanelShell } from "./PanelShell";
import { closePanel, useConnect } from "./store";

/** Hud panel wrapper around the shared InboxView (lazy chunk). */
export function InboxPanel({ anchor }: { anchor: RefObject<HTMLDivElement | null> }) {
  const world = useWorld();
  const { target, targetNonce } = useConnect();
  const here = world.enteredSlug ?? world.profileSlug;
  const room = here ? world.roomBySlug(here) : undefined;
  return (
    <PanelShell anchor={anchor} label="Inbox" wide>
      <InboxView
        mode="panel"
        target={target}
        targetNonce={targetNonce}
        onClose={closePanel}
        rooms={world.rooms.map((r) => ({ slug: r.slug, name: r.profile.name }))}
        currentRoom={room ? { slug: room.slug, name: room.profile.name } : null}
        onGoToRoom={(slug) => {
          const r = world.roomBySlug(slug);
          if (!r) return;
          if (window.innerWidth < 640) closePanel();
          world.enterRoom(slug);
        }}
      />
    </PanelShell>
  );
}
