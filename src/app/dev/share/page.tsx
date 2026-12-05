import { Harness } from "./Harness";

export const metadata = { title: "Dev · share lane harness", robots: { index: false } };

/** Dev-only harness for Lane I until the world host (Lane C) lands. */
export default function Page() {
  return <Harness />;
}
