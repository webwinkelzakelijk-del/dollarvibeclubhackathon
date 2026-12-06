import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/styles/holo.css";
import "@/components/ui/holo-profile.css";
import { holoFontVars } from "@/features/holo/fonts";
import "@/features/holo/season/season.css";
import { SeasonSync } from "@/features/holo/season/SeasonSync";
import { getSeasonSafe } from "@/features/holo/season/server";
import { seasonClass } from "@/features/holo/season/types";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Vibe Tribe",
  description: "A world where any business can open a room.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#10151d",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // F-2 seasons: the active season as ONE class on <html> (none = no class, no seasonal trace)
  const season = await getSeasonSafe();
  const build = process.env.NEXT_PHASE === "phase-production-build";
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${holoFontVars} h-full antialiased ${seasonClass(season)}`.trimEnd()}
      data-season={season === "none" ? undefined : season}
      data-season-src={build ? undefined : "ssr"}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#10151d] text-[#F4F1E9]">
        {children}
        <SeasonSync />
      </body>
    </html>
  );
}
