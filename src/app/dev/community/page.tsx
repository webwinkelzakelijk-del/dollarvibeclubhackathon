import { DevHarness } from "./harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · community plugin" };

/** Dev-only harness for Lane J until/alongside the real world host (Lane C). */
export default function Page() {
  return <DevHarness />;
}
