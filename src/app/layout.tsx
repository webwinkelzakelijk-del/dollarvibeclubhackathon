import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/styles/holo.css";
import "@/components/ui/holo-profile.css";
import { holoFontVars } from "@/features/holo/fonts";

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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#10151d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${holoFontVars} h-full antialiased`}>
      <body className="min-h-full bg-[#10151d] text-[#F4F1E9]">{children}</body>
    </html>
  );
}
