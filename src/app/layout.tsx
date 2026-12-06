import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/styles/holo.css";
import "@/components/ui/holo-profile.css";
import "@/features/holo/grain/grain.css";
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
  title: "Vibe Tribe",
  description: "A world where any business can open a room.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#10151d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${holoFontVars} h-full antialiased`}
      // C-6: Canvas before any stylesheet arrives (no white first frame on a cold load)
      style={{ backgroundColor: "#10151d", colorScheme: "dark" }}
    >
      <body className="min-h-full bg-[#10151d] text-[#F4F1E9]">
        {children}
        {/* H-TV: site-wide film grain (CSS only; the map carries it in its own output pass instead) */}
        <div className="vt-grain" aria-hidden />
      </body>
    </html>
  );
}
