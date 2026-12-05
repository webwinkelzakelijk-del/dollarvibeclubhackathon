/**
 * Lane N — example spaces for a few demo brands. Facts only from the brief / seed profiles
 * (names, taglines, CTA labels + URLs); everything else is neutral decoration.
 * Applied by an idempotent backfill (server/backfill.ts) to the seed rooms' approved version.
 */
import type { Space } from "@/lib/profile";

export const SEED_SPACES: Record<string, Space> = {
  tommyyipxyz: {
    placements: [
      { id: "seed-onair", asset: "sign.onair", anchor: "facade-left", x: 0.5, z: 0.5, y: 0.34, rotY: 0, scale: 1.1, tint: "#E5322D", label: "ON AIR" },
      { id: "seed-spot1", asset: "event.spot", anchor: "plot", x: 0.22, z: 0.95, y: 0, rotY: 0, scale: 1, tint: "#FFFFFF" },
      { id: "seed-spot2", asset: "event.spot", anchor: "plot", x: 0.95, z: 0.22, y: 0, rotY: 90, scale: 1, tint: "#FFFFFF" },
      { id: "seed-dish", asset: "tech.dish", anchor: "roof", x: 0.25, z: 0.3, y: 0, rotY: 30, scale: 1 },
      { id: "seed-beacon", asset: "light.beacon", anchor: "roof", x: 0.85, z: 0.15, y: 0, rotY: 0, scale: 1, tint: "#E5322D" },
      { id: "seed-pillar", asset: "light.pillar", anchor: "plot", x: 0.95, z: 0.95, y: 0, rotY: 0, scale: 1, tint: "#E5322D" },
    ],
    screens: [
      { id: "seed-bb", slot: "rooftop-billboard", kind: "text", title: "Watch the channel", body: "YouTube channel for people building with AI.", link: "https://youtube.com/@TOMMYYIPXYZ" },
      { id: "seed-led", slot: "facade-led", kind: "text", title: "TOMMYYIPXYZ", body: "YouTube channel for people building with AI.", link: "https://youtube.com/@TOMMYYIPXYZ" },
    ],
    hotspots: [
      { id: "seed-h1", kind: "link", x: 236, y: 286, label: "Watch the channel", url: "https://youtube.com/@TOMMYYIPXYZ" },
      { id: "seed-h2", kind: "info", x: 318, y: 312, label: "About the channel", body: "YouTube channel for people building with AI." },
    ],
    ambient: { effect: "sparkles", light: "#E5322D" },
  },
  breezedeploy: {
    placements: [
      { id: "seed-stage", asset: "event.stage", anchor: "plot", x: 0.5, z: 0.95, y: 0, rotY: 0, scale: 0.85, tint: "#38A3F1" },
      { id: "seed-pad", asset: "tech.pad", anchor: "roof", x: 0.5, z: 0.5, y: 0, rotY: 0, scale: 1, tint: "#38A3F1" },
      { id: "seed-pod", asset: "tech.pod", anchor: "roof", x: 0.5, z: 0.5, y: 0.1, rotY: 20, scale: 1, tint: "#38A3F1" },
      { id: "seed-pillar1", asset: "light.pillar", anchor: "plot", x: 0.96, z: 0.3, y: 0, rotY: 0, scale: 1, tint: "#38A3F1" },
      { id: "seed-pillar2", asset: "light.pillar", anchor: "plot", x: 0.96, z: 0.75, y: 0, rotY: 0, scale: 1, tint: "#38A3F1" },
      { id: "seed-neon", asset: "sign.neon", anchor: "facade-right", x: 0.5, z: 0.5, y: 0.36, rotY: 0, scale: 1, tint: "#38A3F1", label: "DEPLOY" },
    ],
    screens: [{ id: "seed-led", slot: "facade-led", kind: "product", title: "Deploy something", body: "Deploy a web app from a chat command.", link: "https://breezedeploy.dev" }],
    hotspots: [{ id: "seed-h1", kind: "link", x: 250, y: 290, label: "Deploy something", url: "https://breezedeploy.dev" }],
    ambient: { effect: "aurora", light: "#38A3F1" },
  },
  dollarvibeclub: {
    placements: [
      { id: "seed-stage", asset: "event.stage", anchor: "plot", x: 0.5, z: 0.95, y: 0, rotY: 0, scale: 0.85, tint: "#F2C06B" },
      { id: "seed-balloons", asset: "event.balloons", anchor: "plot", x: 0.95, z: 0.5, y: 0, rotY: 90, scale: 0.85, tint: "#F2C06B" },
      { id: "seed-string", asset: "light.string", anchor: "plot", x: 0.95, z: 0.9, y: 0, rotY: 90, scale: 0.6, tint: "#FFC978" },
      { id: "seed-laser", asset: "light.laser", anchor: "roof", x: 0.5, z: 0.5, y: 0, rotY: 0, scale: 1, tint: "#F2C06B" },
      { id: "seed-arch", asset: "art.arch", anchor: "plot", x: 0.06, z: 0.95, y: 0, rotY: 0, scale: 0.6, tint: "#F2C06B" },
    ],
    screens: [{ id: "seed-led", slot: "facade-led", kind: "text", title: "Vibe Club meetup", body: "A virtual square for the Vibe Club community.", link: "https://dollarvibeclub.com" }],
    hotspots: [
      { id: "seed-h1", kind: "link", x: 240, y: 290, label: "Join the club", url: "https://dollarvibeclub.com" },
      { id: "seed-h2", kind: "info", x: 320, y: 310, label: "Vibe Club meetup", body: "A virtual square for the Vibe Club community." },
    ],
    ambient: { effect: "confetti", light: "#F2C06B" },
  },
};
