// Mall entry point for the host (?engine=mall): MALL-1's mall (render/) with MALL-2's shop units (shops/).
// The host shell (src/components/world/engine3d/shell.ts) adapts MALL-1's self-driven handle
// (resize / setCamera / render) and wires MALL-2's construction (triggerConstruction / onMovedIn).
import { registerUnitRenderer } from "./render/units";
import { renderUnit } from "./shops";

registerUnitRenderer(renderUnit);

export { mountMall } from "./render";
export { triggerConstruction, onMovedIn } from "./shops";
