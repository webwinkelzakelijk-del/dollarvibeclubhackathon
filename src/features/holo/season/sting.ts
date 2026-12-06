"use client";
import { holoSound } from "@/features/holo/ui/sound";

/**
 * F-2: a short festive sting — the HOLO "chime" (C-7's CC0 sample when that lands, the synthesized one before)
 * played as a rising bell arpeggio (root, third, fifth, octave). Silent while sound is OFF; at most once per 4 s.
 */
let last = 0;
export function playSeasonSting() {
  if (typeof window === "undefined" || !holoSound.isOn()) return;
  const now = performance.now();
  if (now - last < 4000) return;
  last = now;
  const notes = [1, 1.26, 1.5, 2];
  notes.forEach((pitch, i) => window.setTimeout(() => holoSound.play("chime", { pitch, gain: 0.55 - i * 0.06 }), i * 120));
}
