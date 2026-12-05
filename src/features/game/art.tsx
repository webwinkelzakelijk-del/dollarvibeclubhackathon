"use client";
import { TONES, type Look, type ReactionId } from "./looks";
import s from "./game.module.css";

const CREAM = "#F4F1E9";

/** Lighten/darken a hex colour (k in -1..1). */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * A small, calm human silhouette (architectural-visualisation scale figure).
 * Feet at the bottom centre of a 40 x 92 box. A faint cream rim keeps it legible on night floors;
 * the key light comes from the upper left.
 */
export function Silhouette({ look, size = 1, muted = false }: { look: Look; size?: number; muted?: boolean }) {
  const tone = TONES[look.tone] ?? TONES[0];
  const light = look.tone === 7;
  const body = tone;
  const legs = light ? "#6B6459" : shade(tone, -0.35);
  const skin = light ? "#C9B59A" : shade(tone, 0.18);
  const rim = muted ? "rgba(244,241,233,0.18)" : "rgba(244,241,233,0.42)";
  let torso: React.ReactNode;
  switch (look.style) {
    case "coat":
      torso = <path d="M13.2 33 Q20 30.4 26.8 33 L28.6 63 Q20 65.5 11.4 63 Z" fill={body} />;
      break;
    case "dress":
      torso = <path d="M14.4 33 Q20 30.6 25.6 33 L26 44 L30 66 Q20 68.5 10 66 L14 44 Z" fill={body} />;
      break;
    case "casual":
      torso = (
        <>
          <path d="M13.4 33 Q20 30.4 26.6 33 L27.4 52 Q20 54 12.6 52 Z" fill={body} />
          <path d="M14 52 Q20 53.6 26 52 L25.6 55 Q20 56.4 14.4 55 Z" fill={shade(body, -0.25)} />
        </>
      );
      break;
    default: // suit
      torso = (
        <>
          <path d="M13.2 33 Q20 30.4 26.8 33 L27.6 55 Q20 57.4 12.4 55 Z" fill={body} />
          <path d="M18.6 32.2 L20 39 L21.4 32.2" fill="none" stroke={shade(body, 0.35)} strokeWidth="0.9" />
        </>
      );
  }
  const legTop = look.style === "coat" ? 60 : look.style === "dress" ? 64 : 52;
  return (
    <svg className={s.avatarSvg} width={30 * size} height={69 * size} viewBox="0 0 40 92" aria-hidden>
      <ellipse className={s.shadow} cx="21.5" cy="88.5" rx="9" ry="2.6" fill="#000" opacity="0.32" />
      <g className={s.flip}>
        <g stroke={rim} strokeWidth="1.1" strokeLinejoin="round">
          <rect className={s.legL} x="15" y={legTop} width="4.4" height={88 - legTop} rx="2.2" fill={legs} />
          <rect className={s.legR} x="20.6" y={legTop} width="4.4" height={88 - legTop} rx="2.2" fill={legs} />
          <rect className={s.armL} x="10.2" y="34" width="3.8" height="21" rx="1.9" fill={shade(body, -0.12)} />
          <g>{torso}</g>
          <rect className={s.armR} x="26" y="34" width="3.8" height="21" rx="1.9" fill={shade(body, -0.12)} />
          <rect x="18.2" y="27" width="3.6" height="5" fill={skin} stroke="none" />
          <circle cx="20" cy="21.5" r="6.4" fill={skin} />
        </g>
        {/* hair cap + key-light highlight */}
        <path d="M13.8 21 Q14.2 14.6 20 14.6 Q25.8 14.6 26.2 21 Q23 18.4 20 18.6 Q16.6 18.4 13.8 21 Z" fill={shade(tone, -0.45)} />
        <path d="M14.6 35 Q16 33.2 18 33" fill="none" stroke="rgba(244,241,233,0.35)" strokeWidth="1" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Refined line-icon reactions (cream strokes). viewBox 0 0 24 24. */
export function ReactionArt({ id, size = 20, color = CREAM }: { id: ReactionId; size?: number; color?: string }) {
  const p = { fill: "none", stroke: color, strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {id === "wave" ? (
        <g {...p}>
          <path d="M8 13V6.8a1.4 1.4 0 0 1 2.8 0V12m0-6.6V4.6a1.4 1.4 0 0 1 2.8 0V12m0-6a1.4 1.4 0 0 1 2.8 0v6.5m0-3.6a1.4 1.4 0 0 1 2.8 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L5 14.6a1.4 1.4 0 0 1 2.2-1.8L8 13.8" />
          <path d="M3.6 6.2Q3 8 3.8 9.8M20.6 3.6q1.4 1 1.6 2.8" />
        </g>
      ) : id === "applause" ? (
        <g {...p}>
          <path d="M9.4 9.6 7 7.2a1.3 1.3 0 0 0-1.9 1.9l4.4 4.4M7.6 10.4 5.6 8.4M11.6 7.8l-1.4-1.4a1.3 1.3 0 0 0-1.9 1.9l1 1" />
          <path d="M9.6 13.6 7.4 11.4a1.3 1.3 0 0 0-1.9 1.9l4.2 4.2a5.6 5.6 0 0 0 7.9 0 5.6 5.6 0 0 0 0-7.9L15 6.9a1.3 1.3 0 0 0-1.9 1.9l1.5 1.5" />
          <path d="M15.5 2.8 16 1.4M19 4.6l1.2-.8M20.4 8.2h1.4" />
        </g>
      ) : (
        <path {...p} d="M12 20.2S3.6 15.4 3.6 9.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8.4 2.1c0 6-8.4 10.8-8.4 10.8Z" />
      )}
    </svg>
  );
}

/** Line sun / moon glyph for the time-of-day control. */
export function SunMoon({ night, size = 18 }: { night: boolean; size?: number }) {
  return night ? (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M15.5 3.5 A8.5 8.5 0 1 0 20.5 15.5 A7 7 0 0 1 15.5 3.5 Z" fill="none" stroke={CREAM} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="#F2C06B" strokeWidth="1.6" />
      <g stroke={CREAM} strokeWidth="1.5" strokeLinecap="round">
        <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
      </g>
    </svg>
  );
}
