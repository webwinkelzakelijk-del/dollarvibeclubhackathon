import { EntranceHarness } from "@/features/terrace/dome/Harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · dome entrance" };

/** T-5 dev shell: /dev/terrace-dome[?day=1][&q=low|medium|high][&view=arrival|overview][&open=1][&reveal=0] */
export default function Page() {
  return <EntranceHarness />;
}
