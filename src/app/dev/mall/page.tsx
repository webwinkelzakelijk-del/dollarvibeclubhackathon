import { MallHarness } from "./harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · mall (hi-bit 640)" };

/** MALL-1 dev shell: /dev/mall[?n=40][&day=1][&q=low|medium|high][&level=0..4][&zoom=1] */
export default function Page() {
  return <MallHarness />;
}
