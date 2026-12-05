"use client";
import dynamic from "next/dynamic";

/** Lane F dev harness: /dev/game (stand-in world host until Lane C's map lands). */
const Harness = dynamic(() => import("./Harness"), { ssr: false });

export default function Page() {
  return <Harness />;
}
