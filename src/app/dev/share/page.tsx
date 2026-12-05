import { notFound } from "next/navigation";
import { Harness } from "./Harness";

export const metadata = { title: "Dev · share lane harness", robots: { index: false } };

/** Dev-only harness for Lane I (minimal WorldContext host). Not served in production. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Harness />;
}
