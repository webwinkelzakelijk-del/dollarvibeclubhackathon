/**
 * MALL-2 -> MALL-1: importing this module registers the shop/office unit renderer with the mall
 * (`import "@/features/mall/shops/register"` once, e.g. from src/features/mall/index.ts or mountMall).
 * MALL-1's fallback units stay in use if this module is not loaded or renderUnit throws.
 */
import { registerUnitRenderer } from "../render/units";
import { renderUnit } from "./unit";

registerUnitRenderer(renderUnit);
export { renderUnit };
