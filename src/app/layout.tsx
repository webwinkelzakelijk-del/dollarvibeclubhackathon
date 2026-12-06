import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/styles/holo.css";
import "@/components/ui/holo-profile.css";
import { holoFontVars } from "@/features/holo/fonts";
import { LiveInboxMount } from "@/features/live/ui/LiveInboxMount";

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${holoFontVars} h-full antialiased`}>
      <body className="min-h-full bg-[#10151d] text-[#F4F1E9]">
        {children}
        {/* R-3: doorbell pop-ups for room owners / co-owners, anywhere on the site */}
        <LiveInboxMount />
      </body>
    </html>
  );
}
