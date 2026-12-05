/**
 * EARLY 3D START — runs when World's module is evaluated, i.e. BEFORE React hydrates the page.
 *
 * The inline boot script (components/world/boot.ts) already computed the camera, daylight and the
 * engine choice and left them on `window.__VT_BOOT` together with a tiny room list (slug, cell,
 * floors, brand). Here we create the canvas (outside React's tree, behind the transparent world),
 * load the shell and draw the massing city from that data. React's Engine3DHost later ADOPTS the
 * running engine (camera sync, full rooms, picking) instead of creating a second one.
 */
import type { LiveRoom } from "@/lib/rooms";
import type { CityModule, Quality } from "./types";
import type { Engine } from "./shell";

type BootRoom = { slug: string; x: number; y: number; netVotes: number; floors: number; brand: string };
export type Boot = {
  cam: { x: number; y: number; z: number };
  d: number;
  e3d: boolean;
  rooms: BootRoom[];
};

export type Early = {
  canvas: HTMLCanvasElement;
  engine: Promise<Engine>;
  /** hand the full rooms to the engine; the detailed city waits for them */
  provideRooms: (rooms: LiveRoom[]) => void;
  adopted: boolean;
  dispose: () => void;
};

function earlyQuality(): Quality {
  try {
    const v = localStorage.getItem("vt_quality");
    if (v === "low" || v === "medium" || v === "high") return v;
  } catch {}
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = n.deviceMemory ?? 8;
  const cores = n.hardwareConcurrency ?? 8;
  if (n.connection?.saveData || mem <= 2 || cores <= 2) return "low";
  if (mem <= 4 || cores <= 4) return "medium";
  return "high";
}

let early: Early | null = null;
let tried = false;

export function getEarly(): Early | null {
  return early;
}

/** React adopts the early engine exactly once (returns null if there is none or it was taken). */
export function takeEarly(): Early | null {
  if (!early || early.adopted) return null;
  early.adopted = true;
  return early;
}

export function startEarly3d(): Early | null {
  if (tried || typeof window === "undefined") return early;
  const w = window as unknown as { __VT_BOOT?: Boot; __vtStartEarly?: () => void };
  const boot = w.__VT_BOOT;
  if (!boot) {
    // the module ran before the inline boot script: let the boot script call us when it has run
    w.__vtStartEarly = () => void startEarly3d();
    return null;
  }
  tried = true;
  if (!boot.e3d) return null;
  performance.mark("vt3d:early-start");

  const canvas = document.createElement("canvas");
  canvas.className = "vt-canvas3d vt-canvas3d-early";
  canvas.setAttribute("aria-hidden", "true");
  // cheap placeholder until the first frame: the district's sky gradient (night / day)
  canvas.style.background =
    boot.d >= 0.5 ? "radial-gradient(ellipse 120% 90% at 50% 40%, #f1ece2, #d8d0c2)" : "radial-gradient(ellipse 120% 90% at 50% 40%, #18233a, #0a0f17)";
  document.body.appendChild(canvas);
  document.documentElement.classList.add("vt-early3d");

  let giveRooms: (r: LiveRoom[]) => void = () => {};
  const roomsReady = new Promise<LiveRoom[]>((res) => (giveRooms = res));

  // minimal LiveRoom-shaped objects: enough for the massing city (cell, floors, brand, votes)
  const rooms = boot.rooms.map(
    (r) =>
      ({
        id: r.slug,
        slug: r.slug,
        x: r.x,
        y: r.y,
        netVotes: r.netVotes,
        profile: { name: r.slug, brand: { primary: r.brand }, building: { floors: r.floors } },
      }) as unknown as LiveRoom,
  );

  const engine = import("./shell").then(async ({ createEngine }) => {
    performance.mark("vt3d:early-shell");
    const e = await createEngine(canvas, {
      width: window.innerWidth,
      height: window.innerHeight,
      quality: earlyQuality(),
      daylight: boot.d,
      rooms,
      // the detailed city needs full profiles: it waits for React to hand them over
      loadCity: async () => {
        await roomsReady;
        return (await import("@/features/city3d")) as CityModule;
      },
    });
    e.setCamera(boot.cam.x, boot.cam.y, boot.cam.z);
    e.renderNow();
    canvas.style.background = "";
    canvas.classList.add("is-ready");
    performance.mark("vt3d:early-frame");
    return e;
  });

  early = {
    canvas,
    engine,
    adopted: false,
    provideRooms: (r) => giveRooms(r),
    dispose: () => {
      void engine.then((e) => e.dispose()).catch(() => {});
      canvas.remove();
      document.documentElement.classList.remove("vt-early3d");
      early = null;
    },
  };
  engine.catch(() => early?.dispose());
  return early;
}
