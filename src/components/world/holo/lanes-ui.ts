/**
 * H-1's entry + HUD components as the host mounts them (stand-ins in ./standins.tsx stay as a fallback):
 *   Boot  <- "@/features/holo/ui/boot"   HowTo <- "@/features/holo/ui/howto"   Hud <- "@/features/holo/ui/hud"
 */
export { HoloBoot as Boot } from "@/features/holo/ui/boot";
export { HoloHowTo as HowTo } from "@/features/holo/ui/howto";
export { HoloHud as Hud } from "@/features/holo/ui/hud";
export { holoToast } from "@/features/holo/ui/panels";
