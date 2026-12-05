"use client";
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import { REACTIONS, REACTION_LABELS } from "./looks";
import { ReactionArt, Silhouette } from "./art";
import { emote } from "./engine-lite";
import { game, setUi, useGame } from "./store";
import { HUD_BAR } from "./hud-shell";
import s from "./game.module.css";

// Panels load on first open; the minimap only when expanded.
const AppearancePanel = dynamic(() => import("./Appearance"), { ssr: false });
const PlacesPanel = dynamic(() => import("./PlacesPanel").then((m) => m.PlacesPanel), { ssr: false });
const Minimap = dynamic(() => import("./Minimap").then((m) => m.Minimap), { ssr: false });

const glass = "border border-[#F4F1E9]/12 bg-[#10151D]/78 shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-xl";
const iconBtn =
  "grid h-9 w-9 place-items-center rounded-lg text-[#F4F1E9]/85 transition-colors hover:bg-white/[0.07] hover:text-[#F4F1E9] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#F2C06B]";
type Panel = NonNullable<ReturnType<typeof game>["ui"]["panel"]>;
const toggle = (p: Panel) => setUi((u) => ({ panel: u.panel === p ? null : p }));

function ReactionsBar() {
  return (
    <div className={`${glass} ${s.popIn} flex items-center gap-1 rounded-xl p-1`}>
      {REACTIONS.map((id, i) => (
        <button
          key={id}
          type="button"
          title={`${REACTION_LABELS[id]} (${i + 1})`}
          aria-label={`${REACTION_LABELS[id]} (key ${i + 1})`}
          onClick={() => {
            emote(id);
            setUi({ panel: null });
          }}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-[#F4F1E9]/85 hover:bg-white/[0.07]"
        >
          <ReactionArt id={id} size={17} color={id === "heart" ? "#F2C06B" : "#F4F1E9"} />
          <span className="hidden sm:inline">{REACTION_LABELS[id]}</span>
        </button>
      ))}
    </div>
  );
}

/** Visitors HUD, docked bottom-right: one compact bar (reactions, appearance, follow, places, map). */
export function Hud() {
  const world = useWorld();
  const panel = useGame((u) => u.panel);
  const follow = useGame((u) => u.follow);
  const stamps = useGame((u) => u.stamps);
  const look = useGame((u) => u.look);
  const mapOpen = useGame((u) => u.minimapOpen);
  const visited = world.rooms.filter((r) => stamps[r.slug]).length;
  return (
    <div data-game-ui data-interactive className="pointer-events-auto flex flex-col items-end gap-2 text-[#F4F1E9]" onPointerDown={(e) => e.stopPropagation()}>
      {panel === "avatar" ? <AppearancePanel /> : null}
      {panel === "emote" ? <ReactionsBar /> : null}
      {mapOpen ? <Minimap /> : null}
      <div className={HUD_BAR}>
        <button type="button" onClick={() => toggle("emote")} aria-label="Reactions" title="Reactions (1–3)" className={`${iconBtn} ${panel === "emote" ? "bg-white/[0.08]" : ""}`}>
          <ReactionArt id="wave" size={18} />
        </button>
        <button type="button" onClick={() => toggle("avatar")} aria-label="Your appearance" title="Your appearance" className={`${iconBtn} overflow-hidden ${panel === "avatar" ? "bg-white/[0.08]" : ""}`}>
          <Silhouette look={look} size={0.46} />
        </button>
        <button
          type="button"
          onClick={() => setUi((u) => ({ follow: !u.follow }))}
          aria-pressed={follow}
          aria-label="Camera follows you"
          title="Camera follows you"
          className={`${iconBtn.replace("grid ", "hidden sm:grid ")} ${follow ? "bg-[#72C6BD]/20 text-[#72C6BD] hover:text-[#72C6BD]" : ""}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <circle cx="12" cy="12" r="7.5" />
            <path d="M12 1.8V4.5M12 19.5v2.7M1.8 12h2.7M19.5 12h2.7" />
          </svg>
        </button>
        <span className="mx-0.5 hidden h-5 w-px bg-[#F4F1E9]/12 sm:block" />
        <button
          type="button"
          onClick={() => toggle("passport")}
          className={`flex h-9 w-9 flex-col items-center justify-center gap-0 rounded-lg text-[10px] font-medium sm:w-auto sm:flex-1 sm:flex-row sm:gap-1.5 sm:px-1.5 sm:text-[12px] transition-colors hover:bg-white/[0.07] ${panel === "passport" ? "bg-white/[0.08]" : ""}`}
          aria-label={`Places you've been: ${visited} of ${world.rooms.length}`}
          title="Places you've been"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#F2C06B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 21s-7-6.1-7-11.2A7 7 0 0 1 19 9.8C19 14.9 12 21 12 21Z" />
            <circle cx="12" cy="9.8" r="2.4" />
          </svg>
          <span className="tabular-nums text-[#F4F1E9]/75">
            {visited}/{world.rooms.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setUi((u) => ({ minimapOpen: !u.minimapOpen }))}
          aria-pressed={mapOpen}
          aria-label={mapOpen ? "Hide minimap" : "Show minimap"}
          title="Minimap"
          className={`${iconBtn} ${mapOpen ? "bg-white/[0.08]" : ""}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 3 L21 8 L12 13 L3 8 Z M3 12 L12 17 L21 12 M3 16 L12 21 L21 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      {panel === "passport" ? <PlacesPanel /> : null}
    </div>
  );
}
