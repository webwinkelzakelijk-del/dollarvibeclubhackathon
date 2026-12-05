import { City3dHarness } from "./harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · city 3D" };

/** Lane K dev shell for the 3D city: /dev/city3d[?n=100][&day=1][&q=low|medium|high][&zoom=0.6] */
export default function Page() {
  return <City3dHarness />;
}
