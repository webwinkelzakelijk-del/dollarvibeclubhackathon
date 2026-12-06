/**
 * HOLO fonts (all SIL Open Font License, self-hosted by next/font at build time):
 *  - Inter Tight     -> headings + body      (--font-holo-sans)
 *  - JetBrains Mono  -> HUD labels, numbers  (--font-holo-mono)
 *  - VT323           -> CRT boot screen text (--font-holo-dos)
 *  - Playfair Display -> CRT boot wordmark, 900 (slanted in canvas) (--font-holo-serif), not preloaded
 *
 * The root layout puts `holoFontVars` on <html>, so every page can use the CSS variables
 * (see src/styles/holo.css). Only the weights we use are requested.
 */
import { Inter_Tight, JetBrains_Mono, Playfair_Display, VT323 } from "next/font/google";

export const holoSans = Inter_Tight({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-holo-sans",
  display: "swap",
});

export const holoMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-holo-mono",
  display: "swap",
});

export const holoDos = VT323({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-holo-dos",
  display: "block",
  preload: false,
});

export const holoSerif = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "900"],
  style: "normal",
  variable: "--font-holo-serif",
  display: "block",
  preload: false,
});

export const holoFontVars = `${holoSans.variable} ${holoMono.variable} ${holoDos.variable} ${holoSerif.variable}`;
