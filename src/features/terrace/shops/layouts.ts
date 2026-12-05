/**
 * T-2 — interiors of the 10 brief stores (Kevin's list), dressed like the reference: dense props,
 * warm light, the room art as a framed back-wall display. Facts only: screens show generic visuals
 * (a play button, bars, a calendar grid, a 25:00 focus timer), never claims.
 *
 * Coordinates: fx 0..1 across the interior (left -> right as seen from the camera), fz 0..1 from the
 * back wall (0) to the glass (1), rot in degrees (0 = faces the glass / camera, 90 = faces right,
 * -90 = faces left), y = mount height in cells (wall-mounted items), s = scale.
 */
export type Item = { n: string; fx: number; fz: number; rot?: number; y?: number; s?: number };
export type ScreenKind = "play" | "dashboard" | "calendar" | "receptionist" | "timer";
export type Screen = { kind: ScreenKind; wall: "left" | "right" | "back"; at: number; y: number; w: number; h: number };
export type Layout = { floor: string; wall: string; items: Item[]; screens?: Screen[]; code?: { id: string; fx: number; fz: number; rot?: number }[] };

const L = 90;
const R = -90;

export const LAYOUTS: Record<string, Layout> = {
  tommyyipxyz: {
    floor: "#3a2a2a",
    wall: "#6a3c38",
    items: [
      { n: "interior__onair_box", fx: 0.5, fz: 0.02, y: 0.42 },
      { n: "interior__camera_rig", fx: 0.5, fz: 0.62, rot: 180 },
      { n: "interior__camera_rig", fx: 0.22, fz: 0.58, rot: 150 },
      { n: "interior__ring_light", fx: 0.32, fz: 0.3, rot: 170 },
      { n: "interior__ring_light", fx: 0.7, fz: 0.3, rot: 190 },
      { n: "interior__softbox", fx: 0.88, fz: 0.5, rot: R },
      { n: "interior__softbox", fx: 0.1, fz: 0.35, rot: L },
      { n: "interior__gaming_chair", fx: 0.5, fz: 0.22 },
      { n: "interior__desk_monitors", fx: 0.25, fz: 0.86 },
      { n: "interior__desk_monitors", fx: 0.72, fz: 0.86 },
      { n: "interior__sofa", fx: 0.82, fz: 0.15, s: 0.7 },
      { n: "interior__poster", fx: 0.97, fz: 0.3, rot: R, y: 0.18 },
      { n: "interior__poster", fx: 0.97, fz: 0.7, rot: R, y: 0.18 },
      { n: "interior__plant", fx: 0.06, fz: 0.1 },
      { n: "interior__plant", fx: 0.94, fz: 0.92 },
    ],
    screens: [{ kind: "play", wall: "left", at: 0.62, y: 0.14, w: 0.46, h: 0.28 }],
  },
  breezedeploy: {
    floor: "#1f2d3d",
    wall: "#2f4a63",
    items: [
      { n: "interior__desk_monitors", fx: 0.28, fz: 0.42 },
      { n: "interior__desk_monitors", fx: 0.68, fz: 0.42 },
      { n: "interior__desk_monitors", fx: 0.28, fz: 0.7 },
      { n: "interior__desk_monitors", fx: 0.68, fz: 0.7 },
      { n: "interior__server_rack", fx: 0.95, fz: 0.18, rot: R },
      { n: "interior__server_rack", fx: 0.95, fz: 0.36, rot: R },
      { n: "interior__server_rack", fx: 0.95, fz: 0.54, rot: R },
      { n: "interior__rocket_model", fx: 0.1, fz: 0.86 },
      { n: "interior__display_wall", fx: 0.5, fz: 0.05, s: 0.8 },
      { n: "interior__gaming_chair", fx: 0.5, fz: 0.9, rot: 180 },
      { n: "interior__poster", fx: 0.96, fz: 0.8, rot: R, y: 0.18 },
      { n: "interior__plant", fx: 0.06, fz: 0.12 },
      { n: "interior__plant", fx: 0.94, fz: 0.92 },
    ],
    screens: [{ kind: "dashboard", wall: "left", at: 0.45, y: 0.14, w: 0.52, h: 0.3 }],
  },
  vital: {
    floor: "#5a1f24",
    wall: "#3f5a45",
    items: [
      { n: "interior__treadmill", fx: 0.12, fz: 0.25, rot: L },
      { n: "interior__treadmill", fx: 0.12, fz: 0.5, rot: L },
      { n: "interior__treadmill", fx: 0.12, fz: 0.75, rot: L },
      { n: "interior__weight_rack", fx: 0.5, fz: 0.08 },
      { n: "interior__supplement_shelf", fx: 0.96, fz: 0.28, rot: R },
      { n: "interior__supplement_shelf", fx: 0.96, fz: 0.58, rot: R },
      { n: "interior__gym_bench", fx: 0.42, fz: 0.42 },
      { n: "interior__gym_bench", fx: 0.62, fz: 0.42 },
      { n: "interior__rower", fx: 0.5, fz: 0.68, rot: L },
      { n: "interior__counter", fx: 0.78, fz: 0.84 },
      { n: "interior__display_table", fx: 0.45, fz: 0.88, s: 0.8 },
      { n: "interior__poster", fx: 0.03, fz: 0.95, rot: L, y: 0.2 },
      { n: "interior__plant", fx: 0.94, fz: 0.94 },
      { n: "interior__plant", fx: 0.92, fz: 0.06 },
    ],
  },
  colateral: {
    floor: "#3a3633",
    wall: "#3f5d5a",
    items: [
      { n: "interior__workbench", fx: 0.35, fz: 0.22 },
      { n: "interior__workbench", fx: 0.72, fz: 0.22 },
      { n: "interior__card_board", fx: 0.06, fz: 0.5, rot: L },
      { n: "interior__card_board", fx: 0.06, fz: 0.82, rot: L },
      { n: "interior__camera_rig", fx: 0.82, fz: 0.62, rot: 225 },
      { n: "interior__softbox", fx: 0.92, fz: 0.42, rot: R },
      { n: "interior__laptop_desk", fx: 0.45, fz: 0.62 },
      { n: "interior__gaming_chair", fx: 0.35, fz: 0.42, rot: 180 },
      { n: "interior__gaming_chair", fx: 0.72, fz: 0.42, rot: 180 },
      { n: "interior__wall_shelf", fx: 0.96, fz: 0.82, rot: R },
      { n: "interior__poster", fx: 0.96, fz: 0.2, rot: R, y: 0.18 },
      { n: "interior__plant", fx: 0.08, fz: 0.12 },
      { n: "interior__plant", fx: 0.6, fz: 0.92 },
    ],
  },
  novafront: {
    floor: "#e4e0ee",
    wall: "#5d5278",
    items: [
      { n: "interior__portfolio_wall", fx: 0.96, fz: 0.32, rot: R },
      { n: "interior__portfolio_wall", fx: 0.96, fz: 0.7, rot: R },
      { n: "interior__laptop_desk", fx: 0.45, fz: 0.45 },
      { n: "interior__laptop_desk", fx: 0.45, fz: 0.72 },
      { n: "interior__armchair", fx: 0.15, fz: 0.85, rot: 30 },
      { n: "interior__armchair", fx: 0.75, fz: 0.9, rot: -30 },
      { n: "interior__coffee_table", fx: 0.45, fz: 0.92, s: 0.8 },
      { n: "interior__wall_shelf", fx: 0.5, fz: 0.04, s: 0.9 },
      { n: "interior__plant", fx: 0.08, fz: 0.1 },
      { n: "interior__plant", fx: 0.9, fz: 0.06 },
      { n: "interior__poster", fx: 0.03, fz: 0.9, rot: L, y: 0.2 },
    ],
    code: [
      { id: "easel", fx: 0.18, fz: 0.28, rot: 20 },
      { id: "easel", fx: 0.75, fz: 0.2, rot: -20 },
      { id: "easel", fx: 0.2, fz: 0.6, rot: 10 },
    ],
    screens: [{ kind: "calendar", wall: "left", at: 0.42, y: 0.14, w: 0.46, h: 0.3 }],
  },
  "hey-quad": {
    floor: "#b99a78",
    wall: "#7a5a44",
    items: [
      { n: "interior__counter", fx: 0.45, fz: 0.3 },
      { n: "interior__counter", fx: 0.68, fz: 0.3 },
      { n: "interior__retro_phone", fx: 0.5, fz: 0.3, y: 0.235, s: 0.8 },
      { n: "interior__retro_phone", fx: 0.72, fz: 0.3, y: 0.235, s: 0.8 },
      { n: "interior__waiting_chairs", fx: 0.35, fz: 0.75, rot: 180 },
      { n: "interior__waiting_chairs", fx: 0.75, fz: 0.75, rot: 180 },
      { n: "interior__coffee_table", fx: 0.55, fz: 0.92, s: 0.8 },
      { n: "interior__desk_monitors", fx: 0.5, fz: 0.08, s: 0.9 },
      { n: "interior__wall_shelf", fx: 0.96, fz: 0.45, rot: R },
      { n: "interior__poster", fx: 0.97, fz: 0.85, rot: R, y: 0.2 },
      { n: "interior__plant", fx: 0.06, fz: 0.1 },
      { n: "interior__plant", fx: 0.06, fz: 0.92 },
      { n: "interior__plant", fx: 0.94, fz: 0.12 },
    ],
    screens: [{ kind: "receptionist", wall: "left", at: 0.45, y: 0.14, w: 0.46, h: 0.3 }],
  },
  dollarvibeclub: {
    floor: "#2c2440",
    wall: "#4a3a66",
    items: [
      { n: "interior__small_stage", fx: 0.5, fz: 0.14 },
      { n: "interior__string_lights", fx: 0.5, fz: 0.38 },
      { n: "interior__string_lights", fx: 0.5, fz: 0.72 },
      { n: "interior__sofa", fx: 0.28, fz: 0.55, rot: 180 },
      { n: "interior__sofa", fx: 0.72, fz: 0.55, rot: 180 },
      { n: "interior__sofa", fx: 0.5, fz: 0.88, rot: 180, s: 0.9 },
      { n: "interior__armchair", fx: 0.1, fz: 0.4, rot: L },
      { n: "interior__armchair", fx: 0.1, fz: 0.75, rot: L },
      { n: "interior__coffee_table", fx: 0.28, fz: 0.72, s: 0.8 },
      { n: "interior__coffee_table", fx: 0.72, fz: 0.72, s: 0.8 },
      { n: "interior__community_board", fx: 0.96, fz: 0.4, rot: R },
      { n: "interior__arcade_cabinet", fx: 0.95, fz: 0.75, rot: R },
      { n: "interior__plant", fx: 0.94, fz: 0.94 },
      { n: "interior__plant", fx: 0.06, fz: 0.1 },
    ],
  },
  "b2g-pomodoro": {
    floor: "#9b7550",
    wall: "#8a6a4c",
    items: [
      { n: "interior__cafe_counter", fx: 0.62, fz: 0.12 },
      { n: "interior__vending", fx: 0.06, fz: 0.18, rot: L },
      { n: "interior__cafe_set", fx: 0.25, fz: 0.42 },
      { n: "interior__cafe_set", fx: 0.62, fz: 0.42 },
      { n: "interior__cafe_set", fx: 0.25, fz: 0.68 },
      { n: "interior__cafe_set", fx: 0.62, fz: 0.68 },
      { n: "interior__cafe_set", fx: 0.42, fz: 0.9 },
      { n: "interior__landscape_poster", fx: 0.97, fz: 0.3, rot: R, y: 0.22 },
      { n: "interior__landscape_poster", fx: 0.97, fz: 0.6, rot: R, y: 0.22 },
      { n: "interior__landscape_poster", fx: 0.97, fz: 0.88, rot: R, y: 0.22 },
      { n: "interior__bookshelf", fx: 0.92, fz: 0.08, s: 0.6 },
      { n: "interior__plant", fx: 0.08, fz: 0.92 },
      { n: "interior__plant", fx: 0.85, fz: 0.94 },
    ],
    screens: [{ kind: "timer", wall: "left", at: 0.55, y: 0.16, w: 0.4, h: 0.24 }],
  },
  yiplabs: {
    floor: "#c9ccd1",
    wall: "#3f5878",
    items: [
      { n: "interior__laptop_desk", fx: 0.3, fz: 0.32 },
      { n: "interior__laptop_desk", fx: 0.7, fz: 0.32 },
      { n: "interior__laptop_desk", fx: 0.3, fz: 0.58 },
      { n: "interior__laptop_desk", fx: 0.7, fz: 0.58 },
      { n: "interior__wireframe_board", fx: 0.05, fz: 0.4, rot: L },
      { n: "interior__wireframe_board", fx: 0.05, fz: 0.75, rot: L },
      { n: "interior__meeting_table", fx: 0.55, fz: 0.86, s: 0.85 },
      { n: "interior__wall_shelf", fx: 0.5, fz: 0.04, s: 0.9 },
      { n: "interior__poster", fx: 0.97, fz: 0.45, rot: R, y: 0.2 },
      { n: "interior__plant", fx: 0.08, fz: 0.1 },
      { n: "interior__plant", fx: 0.94, fz: 0.12 },
      { n: "interior__plant", fx: 0.94, fz: 0.92 },
    ],
  },
  vestige: {
    floor: "#6e5038",
    wall: "#6a4e36",
    items: [
      { n: "interior__bookshelf", fx: 0.05, fz: 0.22, rot: L },
      { n: "interior__bookshelf", fx: 0.05, fz: 0.52, rot: L },
      { n: "interior__bookshelf", fx: 0.05, fz: 0.82, rot: L },
      { n: "interior__bookshelf", fx: 0.32, fz: 0.04 },
      { n: "interior__bookshelf", fx: 0.68, fz: 0.04 },
      { n: "interior__display_case", fx: 0.42, fz: 0.42 },
      { n: "interior__display_case", fx: 0.72, fz: 0.42 },
      { n: "interior__display_case", fx: 0.57, fz: 0.68 },
      { n: "interior__pillar", fx: 0.92, fz: 0.25 },
      { n: "interior__pillar", fx: 0.92, fz: 0.62 },
      { n: "interior__audio_guide", fx: 0.9, fz: 0.88, rot: R },
      { n: "interior__reading_table", fx: 0.32, fz: 0.85, s: 0.8 },
      { n: "interior__plant", fx: 0.2, fz: 0.94 },
    ],
  },
};

/** Draw a screen's content into a canvas region (generic visuals only). */
export function drawScreen(x: CanvasRenderingContext2D, kind: ScreenKind, X: number, Y: number, W: number, H: number, brand: string) {
  x.save();
  x.fillStyle = "#0c1119";
  x.fillRect(X, Y, W, H);
  x.strokeStyle = "rgba(255,255,255,0.12)";
  x.strokeRect(X + 1, Y + 1, W - 2, H - 2);
  const cx = X + W / 2;
  const cy = Y + H / 2;
  if (kind === "play") {
    const g = x.createLinearGradient(X, Y, X + W, Y + H);
    g.addColorStop(0, "#202733");
    g.addColorStop(1, "#0c1119");
    x.fillStyle = g;
    x.fillRect(X + 4, Y + 4, W - 8, H - 8);
    x.fillStyle = brand;
    x.beginPath();
    x.roundRect(cx - 34, cy - 24, 68, 48, 12);
    x.fill();
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.moveTo(cx - 10, cy - 14);
    x.lineTo(cx + 16, cy);
    x.lineTo(cx - 10, cy + 14);
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.25)";
    x.fillRect(X + 12, Y + H - 16, W - 24, 4);
    x.fillStyle = brand;
    x.fillRect(X + 12, Y + H - 16, (W - 24) * 0.35, 4);
  } else if (kind === "dashboard") {
    x.fillStyle = brand;
    x.fillRect(X + 10, Y + 10, 60, 8);
    for (let i = 0; i < 4; i++) {
      x.fillStyle = i === 3 ? "#F2C06B" : "#72C6BD";
      x.fillRect(X + 10, Y + 30 + i * 18, 10, 10);
      x.fillStyle = "rgba(255,255,255,0.75)";
      x.fillRect(X + 26, Y + 32 + i * 18, W * (0.35 + 0.12 * ((i * 7) % 3)), 6);
    }
    for (let i = 0; i < 8; i++) {
      const h = 10 + ((i * 13) % 34);
      x.fillStyle = i % 3 ? "#72C6BD" : brand;
      x.fillRect(X + W - 110 + i * 12, Y + H - 14 - h, 8, h);
    }
  } else if (kind === "calendar") {
    x.fillStyle = brand;
    x.fillRect(X + 8, Y + 8, W - 16, 16);
    const cw = (W - 16) / 7;
    const ch = (H - 34) / 4;
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 7; c++) {
        x.fillStyle = (r * 7 + c) % 5 === 1 ? brand : (r * 7 + c) % 4 === 2 ? "#72C6BD" : "#1d2430";
        x.fillRect(X + 8 + c * cw + 1, Y + 28 + r * ch + 1, cw - 2, ch - 2);
      }
  } else if (kind === "receptionist") {
    x.strokeStyle = "#72C6BD";
    x.lineWidth = 3;
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const px = X + 16 + ((W - 32) * i) / 40;
      const py = cy + Math.sin(i * 0.9) * (6 + 14 * Math.abs(Math.sin(i * 0.31)));
      if (i) x.lineTo(px, py);
      else x.moveTo(px, py);
    }
    x.stroke();
    x.fillStyle = brand;
    x.beginPath();
    x.arc(X + 26, Y + 22, 10, 0, Math.PI * 2);
    x.fill();
  } else {
    x.fillStyle = brand;
    x.beginPath();
    x.arc(cx, cy, Math.min(W, H) * 0.42, -Math.PI / 2, Math.PI * 1.1);
    x.lineWidth = 8;
    x.strokeStyle = brand;
    x.stroke();
    x.fillStyle = "#ffffff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `800 ${Math.round(H * 0.32)}px 'Geist', 'Segoe UI', Arial, sans-serif`;
    x.fillText("25:00", cx, cy + 2);
  }
  x.restore();
}
