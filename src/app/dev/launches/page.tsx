import Harness from "./Harness";

export const metadata = { title: "Lane G dev harness - launches" };

/** Dev-only stand-in for the world host (Lane C) to exercise the launches plugin. */
export default function Page() {
  return <Harness />;
}
