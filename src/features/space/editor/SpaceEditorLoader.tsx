"use client";
import dynamic from "next/dynamic";
import type { EditorState } from "../server/state";

/** The editor (UI + three.js) is one lazy chunk: nothing of it ships with the rest of the console. */
const SpaceEditor = dynamic(() => import("./SpaceEditor"), {
  ssr: false,
  loading: () => (
    <div className="vts-boot" aria-busy="true">
      <div className="vts-boot-orb" />
      <p>Opening your space…</p>
    </div>
  ),
});

export function SpaceEditorLoader({ initial }: { initial: EditorState }) {
  return <SpaceEditor initial={initial} />;
}
