import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/styles/holo.css";
import "@/components/ui/holo-profile.css";
import "@/features/holo/grain/grain.css";
import { holoFontVars } from "@/features/holo/fonts";
import { LiveInboxMount } from "@/features/live/ui/LiveInboxMount";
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
  // C-9: absolute share images for every page (pages with their own og:image, like /p/<slug>, override it)
  metadataBase: new URL(process.env.PUBLIC_URL || process.env.PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || "https://vibetribe.apps.breezedeploy.dev"),
  title: "Vibe Tribe",
  description: "A world where any business can open a room.",
  applicationName: "Vibe Tribe",
  openGraph: {
    siteName: "Vibe Tribe",
    type: "website",
    images: [{ url: "/api/og/world", width: 1200, height: 630, alt: "The Vibe Tribe business district" }],
  },
  twitter: { card: "summary_large_image", images: ["/api/og/world"] },
};

/**
 * C-9 (a11y, WCAG 1.4.4): content pages can be pinch-zoomed. Only the world routes (/ and /p/<slug>) lock the
 * page zoom, because the map handles pinch itself (see WORLD_VIEWPORT in those pages).
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#10151d",
  colorScheme: "dark",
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
      // C-6: Canvas before any stylesheet arrives (no white first frame on a cold load)
      style={{ backgroundColor: "#10151d", colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-[#10151d] text-[#F4F1E9]">
        {children}
        {/* R-3: doorbell pop-ups for room owners / co-owners, anywhere on the site */}
        <LiveInboxMount />
        {/* H-TV: site-wide film grain (CSS only; the map carries it in its own output pass instead) */}
        <div className="vt-grain" aria-hidden />
        <SeasonSync />
      </body>
    </html>
  );
}
