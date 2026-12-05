"use client";
import "./base.css";
import "./hud.css";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import { loadWallet, useCommunityBridge } from "../store";
import dynamic from "next/dynamic";
import { GoalBar } from "./GoalBar";

/** Chat is its own chunk: only downloaded once the visitor is inside a room. */
const ChatPanel = dynamic(() => import("./ChatPanel").then((m) => m.ChatPanel), { ssr: false });

/** Bottom-left HUD stack: live room chat (when inside a room) above the community goal bar. */
export function CommunityHud() {
  const world = useWorld();
  const viewerId = world.viewer?.id ?? null;
  const [chatOpen, setChatOpen] = useState(false);
  useCommunityBridge(world);
  useEffect(
    () =>
      world.onWorldEvent((e) => {
        if (e.type === "community.thanked" && viewerId && e.payload.donorId === viewerId) {
          world.toast(`${String(e.payload.ownerName ?? "The owner")} of ${String(e.payload.roomName ?? "a room")} thanked you: “${String(e.payload.message ?? "")}”`, {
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
