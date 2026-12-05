"use client";
import { AVATAR_COLORS, type EmoteId, type Hat, type Look } from "./looks";
import s from "./game.module.css";

/* Avatars stand on cream paver floors AND the navy void: navy line-art with cream/colour fills reads on both. */
const OUT = "#141A24";
const CREAM = "#F4F1E9";
const INK = "#2B3443";
const HEAD = "#F3E2CA";

/** Hat drawn on a head centred at (32, 30) r=15. */
function HatArt({ hat, color, back }: { hat: Hat; color: string; back: boolean }) {
  switch (hat) {
    case "beanie":
      return (
        <g>
          <path d="M17 27 C18 12 46 12 47 27 Z" fill={color} stroke={OUT} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M16 27 H48" stroke={OUT} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M16 27 H48" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="32" cy="12" r="3.6" fill={CREAM} stroke={OUT} strokeWidth="1.6" />
        </g>
      );
    case "cap":
      return (
        <g>
          <path d="M18 26 C19 13 45 13 46 26 Z" fill={color} stroke={OUT} strokeWidth="2.4" strokeLinejoin="round" />
          {!back && <path d="M40 25 Q52 24 55 28 L42 28 Z" fill={color} stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />}
          <circle cx="32" cy="14.5" r="1.6" fill={OUT} />
        </g>
      );
    case "crown":
      return (
        <path
          d="M20 22 L20 10 L26 16 L32 7 L38 16 L44 10 L44 22 Z"
          fill="#F2C06B"
          stroke={OUT}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      );
    case "party":
      return (
        <g>
          <path d="M23 19 L33 -2 L41 19 Z" fill={color} stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M26 13 L38 11 M29 6 L36 5" stroke={OUT} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="33" cy="-3" r="3" fill="#F2C06B" stroke={OUT} strokeWidth="1.4" />
        </g>
      );
    case "headphones":
      return (
        <g fill="none" stroke={OUT} strokeWidth="2.4" strokeLinecap="round">
          <path d="M15 31 C14 9 50 9 49 31" />
          <rect x="11" y="27" width="7" height="11" rx="3" fill={color} />
          <rect x="46" y="27" width="7" height="11" rx="3" fill={color} />
        </g>
      );
    case "antenna":
      return (
        <g>
          <path d="M32 16 L32 4" stroke={OUT} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="3" r="3.6" fill={color} stroke={OUT} strokeWidth="1.8" />
        </g>
      );
    case "tophat":
      return (
        <g stroke={OUT} strokeWidth="2.2" strokeLinejoin="round">
          <rect x="23" y="2" width="18" height="17" rx="2" fill={INK} />
          <path d="M23 14 H41" stroke={color} strokeWidth="3.2" />
          <path d="M17 20 H47" strokeLinecap="round" strokeWidth="3.2" />
        </g>
      );
    default:
      return back ? null : <path d="M22 21 Q28 15 34 19 Q38 15 42 21" fill="none" stroke={OUT} strokeWidth="2" strokeLinecap="round" />;
  }
}

/** Tiny line-art visitor. Feet at the bottom centre of a 64x92 box. */
export function AvatarArt({ look, back = false, npc = false, size = 1, headOnly = false }: { look: Look; back?: boolean; npc?: boolean; size?: number; headOnly?: boolean }) {
  const color = AVATAR_COLORS[look.color] ?? AVATAR_COLORS[0];
  const outline = npc ? "#566675" : OUT;
  return (
    <svg
      className={s.avatarSvg}
      width={(headOnly ? 40 : 52) * size}
      height={(headOnly ? 40 : 75) * size}
      viewBox={headOnly ? "6 -4 52 52" : "0 -6 64 98"}
      aria-hidden
    >
      <ellipse className={s.shadow} cx="32" cy="88" rx="15" ry="5" fill="#000" opacity="0.38" />
      <g className={s.bob}>
        <g className={s.flip}>
          {/* legs */}
          <rect className={s.legL} x="24" y="66" width="7" height="20" rx="3.5" fill={INK} stroke={outline} strokeWidth="2.2" />
          <rect className={s.legR} x="33" y="66" width="7" height="20" rx="3.5" fill={INK} stroke={outline} strokeWidth="2.2" />
          {/* arms (behind body on the far side) */}
          <rect className={s.armL} x="14" y="49" width="6.5" height="17" rx="3.2" fill={color} stroke={outline} strokeWidth="2.2" />
          {/* body */}
          <path
            d="M20 50 Q32 42 44 50 L46 70 Q32 76 18 70 Z"
            fill={color}
            stroke={outline}
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeDasharray={npc ? "4 3" : undefined}
          />
          {!back && <path d="M27 52 Q32 56 37 52" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />}
          <rect className={s.armR} x="43.5" y="49" width="6.5" height="17" rx="3.2" fill={color} stroke={outline} strokeWidth="2.2" />
          {/* head */}
          <circle cx="32" cy="30" r="15" fill={HEAD} stroke={outline} strokeWidth="2.4" />
          {!back ? (
            <g>
              <circle cx="31" cy="31" r="2.1" fill={OUT} />
              <circle cx="40" cy="31" r="2.1" fill={OUT} />
              <path d="M32.5 37 Q35.5 39.5 38.5 37" fill="none" stroke={OUT} strokeWidth="1.8" strokeLinecap="round" />
              <ellipse cx="27" cy="36" rx="2.6" ry="1.6" fill={color} opacity="0.55" />
              <ellipse cx="43.5" cy="36" rx="2.4" ry="1.5" fill={color} opacity="0.55" />
            </g>
          ) : (
            <path d="M17.5 32 C16 14 48 14 46.5 32 C42 28 22 28 17.5 32 Z" fill="#5A3E2B" stroke={outline} strokeWidth="2" strokeLinejoin="round" />
          )}
          <HatArt hat={look.hat} color={color} back={back} />
        </g>
      </g>
    </svg>
  );
}

/** Line-art emote icons (no emoji). viewBox 0 0 40 40. */
export function EmoteArt({ id, size = 40, animate = true }: { id: EmoteId; size?: number; animate?: boolean }) {
  const w = animate ? s.emoteWiggle : undefined;
  const common = { stroke: OUT, strokeWidth: 2.2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  let body: React.ReactNode;
  switch (id) {
    case "wave":
      body = (
        <g className={w}>
          <path
            d="M13 22 L13 12 Q13 9.5 15.2 9.5 Q17.4 9.5 17.4 12 L17.4 19 L17.4 8.5 Q17.4 6 19.6 6 Q21.8 6 21.8 8.5 L21.8 19 L21.8 9.5 Q21.8 7 24 7 Q26.2 7 26.2 9.5 L26.2 20 L26.2 13 Q26.2 10.8 28.3 10.8 Q30.4 10.8 30.4 13 L30.4 24 Q30.4 34 21 34 Q15 34 12 28 L8 21 Q7 18.6 9.2 17.8 Q11 17.2 12.2 19.2 Z"
            fill="#F2C06B"
            {...common}
          />
          <path d="M33 6 Q36 9 35 13 M5 9 Q4 13 6 16" fill="none" {...common} strokeWidth={1.8} />
        </g>
      );
      break;
    case "heart":
      body = (
        <path
          className={w}
          d="M20 34 C9 26 4 20 4 13.5 C4 8.5 8 5 12.5 5 C16 5 18.5 7 20 9.8 C21.5 7 24 5 27.5 5 C32 5 36 8.5 36 13.5 C36 20 31 26 20 34 Z"
          fill="#E58A7B"
          {...common}
        />
      );
      break;
    case "fire":
      body = (
        <g className={w}>
          <path
            d="M20 36 C11 36 7 30 7 23.5 C7 16 13 13 13.5 6 C18 9 19.5 13 19 17 C21.5 15 22.5 11.5 22 8.5 C29 13 33 18.5 33 24 C33 31 28 36 20 36 Z"
            fill="#F08A4B"
            {...common}
          />
          <path d="M20 35 C16 35 14 32 14 29 C14 25.5 17 24 17.5 20.5 C21 23 22 25 21.5 27.5 C23 26.5 23.6 25.4 23.8 24 C25.6 26 26 28 26 29.5 C26 32.5 23.5 35 20 35 Z" fill="#F2C06B" stroke="none" />
        </g>
      );
      break;
    case "clap":
      body = (
        <g className={w}>
          <path d="M10 30 L16 12 Q17 9.6 19.3 10.4 Q21.5 11.3 20.7 13.6 L23.5 8 Q24.6 5.8 26.8 6.8 Q29 7.9 28 10.1 L24 20 L29 13 Q30.4 11 32.4 12.4 Q34.3 13.8 33 15.8 L25 28 Q20 36 13 33 Z" fill="#F2C06B" {...common} />
          <path d="M6 10 L9 13 M11 5 L12 9 M3 17 L7 18" fill="none" {...common} strokeWidth={1.8} />
        </g>
      );
      break;
    case "party":
      body = (
        <g className={w}>
          <path d="M6 35 L14 13 L28 27 Z" fill="#A98BE0" {...common} />
          <path d="M9 27 L17 31 M11.5 20.5 L22 29" fill="none" {...common} strokeWidth={1.6} />
          <circle cx="27" cy="9" r="2.2" fill="#72C6BD" stroke="none" />
          <circle cx="34" cy="17" r="2" fill="#E58A7B" stroke="none" />
          <rect x="20" y="4" width="3.6" height="3.6" rx="0.8" transform="rotate(20 21.8 5.8)" fill="#F2C06B" stroke="none" />
          <path d="M30 4 Q32 7 30 10 M35 25 Q32 26 31 23" fill="none" {...common} strokeWidth={1.8} />
        </g>
      );
      break;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ overflow: "visible" }} aria-hidden>
      {body}
    </svg>
  );
}

/** Line-art sun / moon glyph for the clock button. */
export function SunMoon({ night, size = 22 }: { night: boolean; size?: number }) {
  return night ? (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M15.5 3.5 A8.5 8.5 0 1 0 20.5 15.5 A7 7 0 0 1 15.5 3.5 Z" fill="#F2C06B" stroke={CREAM} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="4.6" fill="#F2C06B" stroke={CREAM} strokeWidth="1.6" />
      <g stroke={CREAM} strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" />
      </g>
    </svg>
  );
}
