import { CityHarness } from "./harness";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev · city" };

/** Dev harness for Lane K: /dev/city (live rooms) or /dev/city?n=100 (synthetic district). ?day=1, ?q=low|medium|high */
export default function Page() {
  return <CityHarness />;
}
