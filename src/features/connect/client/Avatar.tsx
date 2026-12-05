/** Code-made avatar: initials on a tinted disc (hue derived from the handle), optional presence dot. */
const HUES = [36, 170, 205, 12, 262, 140, 320, 48];
function hue(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
}

export function Avatar({ name, seed, size = 36, online, group = false }: { name: string; seed: string; size?: number; online?: boolean; group?: boolean }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  const h = hue(seed || name);
  return (
    <span
      className={`vtm-avatar${group ? " is-group" : ""}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), "--vtm-h": h } as React.CSSProperties}
      aria-hidden
    >
      {initials}
      {online !== undefined && <span className={`vtm-dot${online ? " is-on" : ""}`} />}
    </span>
  );
}
