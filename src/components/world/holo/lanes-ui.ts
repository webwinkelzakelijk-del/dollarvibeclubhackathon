/**
 * H-1's entry + HUD components as the host mounts them (H-5 swaps the stand-ins for H-1's exports when they land):
 *   Boot  <- "@/features/holo/ui/boot"   HowTo <- "@/features/holo/ui/howto"   Hud <- "@/features/holo/ui/hud"
 */
export { StandinBoot as Boot, StandinHowTo as HowTo, StandinHud as Hud } from "./standins";
