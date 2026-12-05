/**
 * MALL-1 — engine=mall adapter: the host's MallModule contract (src/components/world/engine3d/types.ts)
 * on top of MALL-1's renderer (src/features/mall/render) + MALL-2's shop units (src/features/mall/shops).
 * The host shell owns renderer, scene, camera (MALL_CAMERA = src/lib/mall.ts) and the low-res canvas;
 * this module fills ctx.scene and renders each frame through the hi-bit 640 pipeline.
 */
import type { LiveRoom } from "@/lib/rooms";
import { MALL_LEVELS, levelOfFloor, levelY, mallOrthoForDomCamera, mallWorldToStagePx } from "@/lib/mall";
import type { CityOptions, MallHandle, Scene3D } from "@/components/world/engine3d/types";
import { mountMall as mountRenderer } from "./render";
import { registerUnitRenderer } from "./render/units";
import { renderUnit } from "./shops";
import { PALETTE } from "./pixel/palette";

registerUnitRenderer(renderUnit);

export async function mountMall(ctx: Scene3D, rooms: LiveRoom[], opts: CityOptions = {}): Promise<MallHandle> {
  const mall = await mountRenderer({ renderer: ctx.renderer, requestRender: ctx.requestRender, setAnimating: ctx.setAnimating, onFrame: ctx.onFrame }, rooms, {
    scene: ctx.scene,
    lights: false,
    daylight: ctx.daylight,
    quality: ctx.quality,
    sponsored: ["breezedeploy", "tommyyipxyz"],
  });
  const offSettings = ctx.onSettings((s) => {
    mall.setDaylight(s.daylight);
    mall.setQuality(s.quality);
  });
  if (opts.focused) mall.focus(opts.focused);

  const handle: MallHandle = {
    camera: { worldToStagePx: mallWorldToStagePx, orthoForDomCamera: (x, y, z, w, h) => mallOrthoForDomCamera(x, y, z, w, h) },
    hibit: false,
    palette: [...PALETTE],
    update: (next) => mall.update(next),
    pick: (x, y) => mall.pick(x, y),
    buildingTopY: (slug) => mall.buildingTopY(slug),
    hover: (slug) => mall.hover(slug),
    focus: (slug) => mall.focus(slug),
    unfocus: () => mall.unfocus(),
    setDaylight: (d) => mall.setDaylight(d),
    setQuality: (q) => mall.setQuality(q),
    anchorOf(slug) {
      const slot = mall.slotOf(slug);
      if (!slot) return null;
      return { sign: { x: slot.position.x, y: mall.buildingTopY(slug) + 0.02, z: slot.position.z }, floor: { ...slot.position } };
    },
    bounds: () => mall.bounds(),
    levels: () => MALL_LEVELS.map((l) => ({ id: l.id, label: l.label })),
    setLevel(id) {
      const l = MALL_LEVELS.find((x) => x.id === id);
      mall.setLevel(!l || l.id === "tower" ? null : l.floor);
    },
    levelOf(slug) {
      const slot = mall.slotOf(slug);
      return slot ? levelOfFloor(slot.floor).id : null;
    },
    levelFocus(id) {
      const l = MALL_LEVELS.find((x) => x.id === id);
      return l ? { x: 1, y: levelY(l.floor), z: 1 } : null;
    },
    render(_renderer, scene, camera, size) {
      mall.syncZoom((size.width * size.scale) / ((camera.right - camera.left) * 181.019));
      mall.renderWith(scene, camera, size);
    },
    construct(slug) {
      const o = mall.unitObject(slug);
      if (!o) return 0;
      const quick = ctx.quality === "low";
      const dur = quick ? 800 : 2200;
      let t = 0;
      o.scale.y = 0.02;
      ctx.setAnimating(true);
      const off = ctx.onFrame((dt) => {
        t += dt * 1000;
        const k = Math.min(1, t / dur);
        o.scale.y = 0.02 + (1 - Math.pow(1 - k, 3)) * 0.98;
        if (k >= 1) {
          o.scale.y = 1;
          off();
          ctx.setAnimating(false);
        }
      });
      return dur;
    },
    dispose() {
      offSettings();
      mall.dispose();
    },
  };
  return handle;
}
