import { HoloMapHarness } from "./harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · holo map" };

/** H-2 dev harness for the holo map engine: /dev/holo-map[?tier=0..4][&blocks=0][&noreveal=1][&zoom=1..30][&cx=&cz=] */
export default function Page() {
  return <HoloMapHarness />;
}
