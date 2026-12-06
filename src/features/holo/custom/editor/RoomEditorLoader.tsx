"use client";
import dynamic from "next/dynamic";
import type { RoomEditorInitial } from "./RoomEditor";

/** The brand space editor (UI + three.js) is one lazy chunk. */
const RoomEditor = dynamic(() => import("./RoomEditor"), {
  ssr: false,
  loading: () => (
    <div className="vts-boot" aria-busy="true">
      <div className="vts-boot-orb" />
      <p>Opening your brand space…</p>
    </div>
  ),
});

export function RoomEditorLoader({ initial }: { initial: RoomEditorInitial }) {
  return <RoomEditor initial={initial} />;
}
