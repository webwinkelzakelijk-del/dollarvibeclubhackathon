"use client";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { applyWorldEvent, loadWallet } from "../store";
import { ChatPanel } from "./ChatPanel";
import { GoalBar } from "./GoalBar";

/** Bottom-left HUD stack: live room chat (when inside a room) above the community goal bar. */
export function CommunityHud() {
  const world = useWorld();
  const viewerId = world.viewer?.id ?? null;
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(
    () =>
      world.onWorldEvent((e) => {
        applyWorldEvent(e);
        if (e.type === "community.thanked" && viewerId && e.payload.donorId === viewerId) {
          world.toast(`💛 ${String(e.payload.ownerName ?? "The owner")} of ${String(e.payload.roomName ?? "a room")} thanked you: “${String(e.payload.message ?? "")}”`, {
            tone: "celebrate",
            durationMs: 8000,
          });
          void loadWallet(viewerId, true);
        }
      }),
    [world, viewerId],
  );
  return (
    <div className={`vtc-root vtc-hud${chatOpen ? " vtc-chat-open" : ""}`}>
      {world.enteredSlug && <ChatPanel key={world.enteredSlug} slug={world.enteredSlug} onOpenChange={setChatOpen} />}
      <GoalBar />
    </div>
  );
}
